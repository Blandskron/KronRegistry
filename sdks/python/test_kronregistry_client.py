import unittest
from pathlib import Path

from kronregistry_client import KronRegistryClient


REPO_ROOT = Path(__file__).resolve().parents[2]


class TestKronRegistryPythonClient(unittest.TestCase):
    def setUp(self) -> None:
        self.client = KronRegistryClient.from_local(REPO_ROOT)

    def test_discovery_and_index(self) -> None:
        disc = self.client.discovery()
        self.assertEqual(disc["schemaVersion"], "1.0.0")
        idx = self.client.index()
        self.assertGreaterEqual(idx["componentCount"], 22)

    def test_provider_neutral_search_and_get_component(self) -> None:
        oidc = self.client.search(capability="identity.oidc.provider", installable=True)
        ids = {d["id"] for d in oidc}
        self.assertIn("org.keycloak/keycloak", ids)
        self.assertIn("cl.blandskron/kroniam", ids)

        manifest = self.client.get_component("org.keycloak/keycloak")
        self.assertIsNotNone(manifest)
        assert manifest is not None
        self.assertEqual(manifest["governance"]["license"], "Apache-2.0")

        self.assertIsNone(self.client.get_component("org.nonexistent/fake"))

    def test_graph_blueprints_and_snapshot_integrity(self) -> None:
        graph = self.client.graph()
        self.assertGreater(graph["nodeCount"], 50)
        bps = self.client.blueprints()
        self.assertGreaterEqual(bps["blueprintCount"], 8)
        self.assertTrue(self.client.verify_snapshot_target("registry/v1/index.json"))


if __name__ == "__main__":
    unittest.main()
