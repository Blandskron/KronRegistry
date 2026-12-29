// Package kronregistry provides a zero-dependency, read-only Go client
// for KronRegistry-compatible static registries (local directories or HTTPS mirrors).
package kronregistry

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Client reads static JSON projections and manifests from a local directory or HTTPS registry.
type Client struct {
	rootDir    string
	baseURL    string
	httpClient *http.Client
}

// SearchQuery defines multi-facet filters over registry/v1/search-index.json.
type SearchQuery struct {
	Query       string
	Capability  string
	Category    string
	Lifecycle   string
	License     string
	Installable *bool
	Limit       int
}

// SearchDocument mirrors the compact entry stored in registry/v1/search-index.json.
type SearchDocument struct {
	ID           string   `json:"id"`
	Namespace    string   `json:"namespace"`
	DisplayName  string   `json:"displayName"`
	Summary      string   `json:"summary"`
	Category     string   `json:"category"`
	Lifecycle    string   `json:"lifecycle"`
	Installable  bool     `json:"installable"`
	Latest       *string  `json:"latest"`
	License      string   `json:"license"`
	HasDigest    bool     `json:"hasDigest"`
	Capabilities []string `json:"capabilities"`
	Protocols    []string `json:"protocols"`
	Tokens       []string `json:"tokens"`
	ManifestPath string   `json:"manifestPath"`
}

// SearchIndex represents registry/v1/search-index.json.
type SearchIndex struct {
	SchemaVersion string              `json:"schemaVersion"`
	DocumentCount int                 `json:"documentCount"`
	Synonyms      map[string][]string `json:"synonyms"`
	Documents     []SearchDocument    `json:"documents"`
}

// SnapshotTarget records expected SHA-256 digest and byte size for a static target.
type SnapshotTarget struct {
	SHA256 string `json:"sha256"`
	Bytes  int    `json:"bytes"`
}

// Snapshot represents registry/v1/snapshot.json (TUF-lite integrity manifest).
type Snapshot struct {
	SchemaVersion string                    `json:"schemaVersion"`
	Spec          string                    `json:"spec"`
	RegistryID    string                    `json:"registryId"`
	CatalogDigest string                    `json:"catalogDigest"`
	TargetCount   int                       `json:"targetCount"`
	Targets       map[string]SnapshotTarget `json:"targets"`
}

// NewLocalClient constructs a read-only client targeting a local KronRegistry directory.
func NewLocalClient(rootDir string) (*Client, error) {
	abs, err := filepath.Abs(rootDir)
	if err != nil {
		return nil, err
	}
	return &Client{rootDir: abs}, nil
}

// NewRemoteClient constructs a read-only client targeting a static HTTPS KronRegistry mirror.
func NewRemoteClient(baseURL string, httpClient *http.Client) (*Client, error) {
	parsed, err := url.Parse(baseURL)
	if err != nil {
		return nil, err
	}
	host := strings.ToLower(parsed.Hostname())
	if parsed.Scheme != "https" && host != "127.0.0.1" && host != "localhost" {
		return nil, fmt.Errorf("remote baseURL must use https:// (got %q)", baseURL)
	}
	if !strings.HasSuffix(baseURL, "/") {
		baseURL += "/"
	}
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 10 * time.Second}
	}
	return &Client{baseURL: baseURL, httpClient: httpClient}, nil
}

func (c *Client) readBytes(ctx context.Context, relPath string) ([]byte, error) {
	clean := strings.TrimLeft(relPath, "/")
	if strings.Contains(clean, "..") || strings.Contains(clean, "://") {
		return nil, fmt.Errorf("unsafe relative path %q", relPath)
	}
	if c.rootDir != "" {
		target := filepath.Join(c.rootDir, filepath.FromSlash(clean))
		relCheck, err := filepath.Rel(c.rootDir, target)
		if err != nil || strings.HasPrefix(relCheck, "..") {
			return nil, fmt.Errorf("path %q escapes registry root", relPath)
		}
		return os.ReadFile(target)
	}

	targetURL := c.baseURL + clean
	if !strings.HasPrefix(targetURL, c.baseURL) {
		return nil, fmt.Errorf("path %q outside base URL prefix", relPath)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "KronRegistry-Go/1.0")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d fetching %s", resp.StatusCode, targetURL)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 10*1024*1024))
}

func (c *Client) readJSON(ctx context.Context, relPath string, out any) error {
	raw, err := c.readBytes(ctx, relPath)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, out)
}

// Discovery fetches .well-known/kronregistry.json.
func (c *Client) Discovery(ctx context.Context) (map[string]any, error) {
	var out map[string]any
	err := c.readJSON(ctx, ".well-known/kronregistry.json", &out)
	return out, err
}

// Search queries registry/v1/search-index.json with multi-facet filters.
func (c *Client) Search(ctx context.Context, q SearchQuery) ([]SearchDocument, error) {
	var idx SearchIndex
	if err := c.readJSON(ctx, "registry/v1/search-index.json", &idx); err != nil {
		return nil, err
	}
	terms := strings.Fields(strings.ToLower(q.Query))
	limit := q.Limit
	if limit <= 0 {
		limit = 20
	}

	var matched []SearchDocument
	for _, doc := range idx.Documents {
		if q.Category != "" && doc.Category != q.Category {
			continue
		}
		if q.Capability != "" && !containsString(doc.Capabilities, q.Capability) {
			continue
		}
		if q.Lifecycle != "" && doc.Lifecycle != q.Lifecycle {
			continue
		}
		if q.License != "" && doc.License != q.License {
			continue
		}
		if q.Installable != nil && doc.Installable != *q.Installable {
			continue
		}
		if len(terms) > 0 && !matchesTerms(doc, terms, idx.Synonyms) {
			continue
		}
		matched = append(matched, doc)
		if len(matched) >= limit {
			break
		}
	}
	return matched, nil
}

// Component fetches a canonical manifest by "<namespace>/<name>" ID.
func (c *Client) Component(ctx context.Context, componentID string) (map[string]any, error) {
	var idx struct {
		Components []struct {
			ID           string `json:"id"`
			ManifestPath string `json:"manifestPath"`
		} `json:"components"`
	}
	if err := c.readJSON(ctx, "registry/v1/index.json", &idx); err != nil {
		return nil, err
	}
	for _, comp := range idx.Components {
		if comp.ID == componentID {
			var manifest map[string]any
			err := c.readJSON(ctx, comp.ManifestPath, &manifest)
			return manifest, err
		}
	}
	return nil, errors.New("component not found")
}

// VerifySnapshotTarget verifies a static file's SHA-256 hash against registry/v1/snapshot.json.
func (c *Client) VerifySnapshotTarget(ctx context.Context, relPath string) (bool, error) {
	var snap Snapshot
	if err := c.readJSON(ctx, "registry/v1/snapshot.json", &snap); err != nil {
		return false, err
	}
	entry, ok := snap.Targets[relPath]
	if !ok {
		return false, nil
	}
	raw, err := c.readBytes(ctx, relPath)
	if err != nil {
		return false, err
	}
	normalized := bytes.ReplaceAll(raw, []byte("\r\n"), []byte("\n"))
	sum := sha256.Sum256(normalized)
	return hex.EncodeToString(sum[:]) == entry.SHA256, nil
}

func containsString(list []string, target string) bool {
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}

func matchesTerms(doc SearchDocument, terms []string, synonyms map[string][]string) bool {
	hay := strings.ToLower(doc.ID + " " + doc.DisplayName + " " + doc.Summary)
	for _, term := range terms {
		candidates := append([]string{term}, synonyms[term]...)
		hit := false
		for _, cand := range candidates {
			lc := strings.ToLower(cand)
			if strings.Contains(hay, lc) || containsLower(doc.Tokens, lc) || containsLower(doc.Capabilities, lc) {
				hit = true
				break
			}
		}
		if !hit {
			return false
		}
	}
	return true
}

func containsLower(list []string, target string) bool {
	for _, item := range list {
		if strings.ToLower(item) == target {
			return true
		}
	}
	return false
}
