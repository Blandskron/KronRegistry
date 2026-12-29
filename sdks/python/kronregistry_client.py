"""Zero-dependency Python 3 read-only client for KronRegistry-compatible static registries."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen


class KronRegistryClient:
    """Read-only client reading local or static HTTPS KronRegistry projections."""

    def __init__(
        self,
        *,
        root_dir: str | Path | None = None,
        base_url: str | None = None,
        timeout: float = 10.0,
    ) -> None:
        if bool(root_dir) == bool(base_url):
            raise ValueError("Provide exactly one of root_dir or base_url")
        self._root_dir = Path(root_dir).resolve() if root_dir else None
        self._timeout = timeout
        if base_url:
            parsed = urlparse(base_url)
            if parsed.scheme != "https" and parsed.hostname not in ("127.0.0.1", "localhost"):
                raise ValueError("Remote base_url must use https:// (or loopback for local tests)")
            self._base_url = base_url if base_url.endswith("/") else f"{base_url}/"
        else:
            self._base_url = None

    @classmethod
    def from_local(cls, root_dir: str | Path) -> "KronRegistryClient":
        return cls(root_dir=root_dir)

    @classmethod
    def from_remote(
        cls,
        base_url: str = "https://blandskron.github.io/KronRegistry/",
        *,
        timeout: float = 10.0,
    ) -> "KronRegistryClient":
        return cls(base_url=base_url, timeout=timeout)

    def _read_bytes(self, rel_path: str) -> bytes:
        clean = rel_path.lstrip("/")
        if ".." in Path(clean).parts or "://" in clean:
            raise ValueError(f"Unsafe relative path: {rel_path}")

        if self._root_dir is not None:
            target = (self._root_dir / clean).resolve()
            if not str(target).startswith(str(self._root_dir)):
                raise ValueError(f"Path escapes registry root: {rel_path}")
            return target.read_bytes()

        assert self._base_url is not None
        url = urljoin(self._base_url, clean)
        if not url.startswith(self._base_url):
            raise ValueError(f"Out-of-prefix remote path: {url}")
        req = Request(url, headers={"Accept": "application/json", "User-Agent": "KronRegistry-Python/1.0"})
        with urlopen(req, timeout=self._timeout) as resp:  # noqa: S310
            return resp.read()

    def _read_json(self, rel_path: str) -> dict[str, Any]:
        return json.loads(self._read_bytes(rel_path).decode("utf-8"))

    def discovery(self) -> dict[str, Any]:
        return self._read_json(".well-known/kronregistry.json")

    def index(self) -> dict[str, Any]:
        return self._read_json("registry/v1/index.json")

    def blueprints(self) -> dict[str, Any]:
        return self._read_json("registry/v1/blueprints.json")

    def graph(self) -> dict[str, Any]:
        return self._read_json("registry/v1/graph.json")

    def snapshot(self) -> dict[str, Any]:
        return self._read_json("registry/v1/snapshot.json")

    def get_component(self, component_id: str) -> dict[str, Any] | None:
        idx = self.index()
        for entry in idx.get("components", []):
            if entry.get("id") == component_id:
                return self._read_json(entry["manifestPath"])
        return None

    def search(
        self,
        *,
        q: str | None = None,
        capability: str | None = None,
        category: str | None = None,
        lifecycle: str | None = None,
        license_id: str | None = None,
        installable: bool | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        search_idx = self._read_json("registry/v1/search-index.json")
        synonyms: dict[str, list[str]] = search_idx.get("synonyms", {})
        results: list[dict[str, Any]] = []

        query_terms = [t.lower() for t in (q or "").split() if t.strip()]
        for doc in search_idx.get("documents", []):
            if category and doc.get("category") != category:
                continue
            if capability and capability not in doc.get("capabilities", []):
                continue
            if lifecycle and doc.get("lifecycle") != lifecycle:
                continue
            if license_id and doc.get("license") != license_id:
                continue
            if installable is not None and bool(doc.get("installable")) is not installable:
                continue

            if query_terms:
                tokens = {t.lower() for t in doc.get("tokens", [])}
                caps = {c.lower() for c in doc.get("capabilities", [])}
                hay = f"{doc.get('id', '')} {doc.get('displayName', '')} {doc.get('summary', '')}".lower()
                matched_all = True
                for term in query_terms:
                    expanded = [term, *(c.lower() for c in synonyms.get(term, []))]
                    if not any(cand in tokens or cand in caps or cand in hay for cand in expanded):
                        matched_all = False
                        break
                if not matched_all:
                    continue

            results.append(doc)

        results.sort(key=lambda d: (not d.get("installable"), d.get("id", "")))
        return results[: max(1, limit)]

    def verify_snapshot_target(self, rel_path: str) -> bool:
        snap = self.snapshot()
        entry = snap.get("targets", {}).get(rel_path)
        if not entry:
            return False
        raw = self._read_bytes(rel_path).replace(b"\r\n", b"\n")
        actual = hashlib.sha256(raw).hexdigest()
        return actual == entry.get("sha256")
