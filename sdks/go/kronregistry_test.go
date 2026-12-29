package kronregistry

import (
	"context"
	"path/filepath"
	"testing"
)

func TestLocalClientSearchAndSnapshot(t *testing.T) {
	repoRoot, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	client, err := NewLocalClient(repoRoot)
	if err != nil {
		t.Fatal(err)
	}

	ctx := context.Background()
	installable := true
	results, err := client.Search(ctx, SearchQuery{
		Capability:  "identity.oidc.provider",
		Installable: &installable,
	})
	if err != nil {
		t.Fatalf("Search failed: %v", err)
	}
	if len(results) < 2 {
		t.Fatalf("Expected >= 2 OIDC providers, got %d", len(results))
	}

	ok, err := client.VerifySnapshotTarget(ctx, "registry/v1/index.json")
	if err != nil || !ok {
		t.Fatalf("Expected valid snapshot target hash for index.json, got ok=%v err=%v", ok, err)
	}
}
