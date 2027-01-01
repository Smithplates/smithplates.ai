"""Run from the trusted registry root with its locked Python environment."""

import json
import os
import shutil
import sys
import unittest
from contextlib import chdir
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from registry_tools import ROOT, indexes, registration

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_catalog


def release(number):
    asset = {"asset": "tool", "sha256": "a" * 64}
    guide = {"path": "index.md", "size": 8, "sha256": "b" * 64}
    return {
        "releaseId": 200 + number,
        "tag": f"build-{number}",
        "publishedAt": f"2026-01-0{number}T00:00:00Z",
        "status": "active",
        "manifest": {
            "schemaVersion": 1,
            "name": "Tools",
            "description": "Test plugin.",
            "authors": ["Publisher"],
            "license": "MIT",
            "version": f"1.{number}.0",
            "plugins": [
                {
                    "name": "report",
                    "docsDir": "docs/",
                    "args": [],
                    "protocol": "smithy-run-v1",
                    "targets": {"x86_64-unknown-linux-gnu": asset},
                }
            ],
        },
        "assets": [{**asset, "assetId": 300 + number, "size": 32}],
        "metadata": {"commit": "c" * 40, "sha256": "d" * 64, "size": 40},
        "docs": {"sourceCommit": "c" * 40, "plugins": {"report": {"files": [guide]}}},
    }


class RefreshTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.target = root / "pin"
        self.clone = root / "registry"
        self.clone.mkdir()
        self.enterContext(chdir(self.clone))
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.enterContext(patch.dict(os.environ, env, clear=True))
        registration.git("init", "-q", "--template=")
        shutil.copytree(ROOT / "schemas/v1", self.clone / "schemas/v1")
        self.trees = []
        self.first = self.snapshot()
        self.refresh()

    def snapshot(self, name="Example/Tools", aliases=(), releases=None):
        shutil.rmtree("registry", ignore_errors=True)
        package = {
            "schemaVersion": 1,
            "repository": name,
            "repositoryId": 100,
            "releases": deepcopy(releases or [release(1)]),
        }
        for record in package["releases"]:
            for asset in record["assets"]:
                asset["url"] = (
                    f"https://api.github.com/repos/{name}/releases/assets/{asset['assetId']}"
                )
        path = Path(f"registry/{name.lower()}.json")
        path.parent.mkdir(parents=True)
        path.write_bytes(indexes.encode(package))
        if aliases:
            Path("history").mkdir(exist_ok=True)
            history = {"schemaVersion": 1, "aliases": {key: 100 for key in aliases}}
            Path("history/aliases.json").write_bytes(indexes.encode(history))
        indexes.update(self.clone, check=False)
        return self.tree()

    def tree(self):
        Path("README.md").write_text(str(len(self.trees)))
        registration.git("add", "-A")
        tree = registration.git("write-tree").decode().strip()
        self.trees.append(tree)
        return tree

    def refresh(self, check=False):
        # Supply a first-parent list of real Git trees without commits or remotes.
        git = registration.git
        tip = self.trees[-1]

        def local(*args):
            if args[0] == "rev-list":
                self.assertEqual(args, ("rev-list", "--first-parent", "--reverse", tip))
                return "\n".join(self.trees).encode()
            return git(*args)

        with patch.object(refresh_catalog, "resolve_main", return_value=tip) as resolve:
            with patch.object(registration, "git", local):
                result = refresh_catalog.refresh(self.clone, self.target, check)
            resolve.assert_called_once()
            return result

    def files(self):
        return {
            p.relative_to(self.target).as_posix(): p.read_bytes()
            for p in indexes.files(self.target)
        }

    def test_advisory_only_then_two_moves_and_a_withdrawal(self):
        before = self.files()
        old = {**release(1), "advisory": "Review output."}
        self.snapshot(releases=[old])
        self.assertIn(self.first, self.refresh(check=True))
        self.assertEqual(before, self.files())
        self.refresh()
        self.assertEqual(
            before["plugin_db/search-index.json"], self.files()["plugin_db/search-index.json"]
        )
        self.assertIn(b"Review output.", self.files()["plugin_db/packages/example/tools.json"])
        second = self.snapshot("Next/Tools", ["example/tools"], [old, release(2)])
        old.update(status="withdrawn", advisory="Stop using this release.")
        self.snapshot("Final/Tools", ["example/tools", "next/tools"], [old, release(2)])
        tip = self.tree()  # Only the README changed.
        self.assertEqual(self.refresh(), tip)
        files = self.files()
        self.assertEqual(
            json.loads(files["metadata.json"]),
            {
                "registryCommit": tip,
                "approvals": {
                    "201": {"registryCommit": self.first, "repository": "Example/Tools"},
                    "202": {"registryCommit": second, "repository": "Next/Tools"},
                },
            },
        )
        self.assertNotIn("plugin_db/packages/example/tools.json", files)
        self.assertEqual(files["history/aliases.json"], Path("history/aliases.json").read_bytes())
        self.assertIn(b"withdrawn", files["plugin_db/packages/final/tools.json"])
        self.refresh()
        self.assertEqual(files, self.files())

    def test_moves_without_an_intervening_approval_keep_all_names(self):
        self.snapshot("Next/Tools", ["example/tools"])
        self.snapshot("Final/Tools", ["example/tools", "next/tools"])
        self.refresh()
        aliases = self.target / "history/aliases.json"
        self.assertEqual(json.loads(aliases.read_bytes())["aliases"], {"example/tools": 100, "next/tools": 100})
        aliases.unlink()
        with self.assertRaisesRegex(ValueError, "site pin differs"):
            self.refresh(check=True)

    def test_stale_consumer_package_cannot_replace_existing_pin(self):
        before = self.files()
        Path("plugin_db/packages/example/tools.json").write_bytes(b"{}")
        self.tree()
        with self.assertRaisesRegex(ValueError, "stale plugin_db"):
            self.refresh()
        self.assertEqual(before, self.files())

    def test_intermediate_evidence_change_fails_even_if_later_reverted(self):
        before = self.files()
        changed = release(1)
        changed["docs"]["plugins"]["report"]["files"][0]["sha256"] = "e" * 64
        self.snapshot(releases=[changed])
        self.snapshot()
        with self.assertRaisesRegex(ValueError, "changed release evidence"):
            self.refresh()
        self.assertEqual(before, self.files())

    def test_unrecorded_move_fails(self):
        self.snapshot("Other/Tools")
        with self.assertRaisesRegex(ValueError, "aliases must preserve history"):
            self.refresh()

    def test_invalid_docs_opt_in_fails_before_installing_pin(self):
        path = Path("registry/example/tools.json")
        data = json.loads(path.read_bytes())
        data["releases"][0]["manifest"]["plugins"][0]["docsDir"] = None
        path.write_bytes(indexes.encode(data))
        self.tree()
        with self.assertRaisesRegex(ValueError, "docsDir"):
            self.refresh()

    def test_failed_directory_swap_restores_previous_pin(self):
        before = self.files()
        self.snapshot(releases=[release(1), release(2)])
        rename = Path.rename

        def interrupt(path, target):
            if path.name == "new" and target == self.target:
                raise OSError("interrupted rename")
            return rename(path, target)

        with (
            patch.object(Path, "rename", interrupt),
            self.assertRaisesRegex(OSError, "interrupted rename"),
        ):
            self.refresh()
        self.assertEqual(before, self.files())

    def test_unapproved_site_edits_fail(self):
        path = self.target / "metadata.json"
        data = json.loads(path.read_bytes())
        data["approvals"]["201"]["repository"] = "Other/Tools"
        path.write_bytes(indexes.encode(data))
        with self.assertRaisesRegex(ValueError, "site pin differs"):
            self.refresh()
        self.tree()
        self.trees.pop(0)
        with self.assertRaisesRegex(ValueError, "outside main's first-parent history"):
            self.refresh()


if __name__ == "__main__":
    unittest.main()
