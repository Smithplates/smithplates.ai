"""Refresh the website's public registry pin from a full, trusted clone."""

import argparse
import json
import os
import re
import shutil
import subprocess
from contextlib import chdir
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp

SITE = Path(__file__).resolve().parents[1]
ORIGIN = "https://github.com/Smithplates/rusty-smithy-plugin-registry.git"


def resolve_main() -> str:
    from registry_tools.registration import git

    if git("remote", "get-url", "origin").decode().strip() != ORIGIN:
        raise ValueError(f"expected a fresh clone of {ORIGIN}")
    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise ValueError("need full registry history")
    main = git("rev-parse", "--verify", "refs/remotes/origin/main^{commit}").decode().strip()
    if not re.fullmatch("[0-9a-f]{40}", main):
        raise ValueError("expected a full registry commit")
    return main


def load_schemas(main: str, root: Path) -> None:
    from registry_tools.registration import git

    expected = {
        f"schemas/v1/{name}.schema.json"
        for name in ("aliases", "common", "package", "release", "request", "search")
    }
    (root / "schemas/v1").mkdir(parents=True)
    for row in git("ls-tree", "-rz", main, "--", "schemas/v1").split(b"\0")[:-1]:
        info, name = row.decode("ascii").split("\t")
        mode, kind, oid = info.split()
        if (mode, kind) != ("100644", "blob") or name not in expected:
            raise ValueError(f"unexpected schema entry: {name}")
        expected.remove(name)
        (root / name).write_bytes(git("cat-file", "blob", oid))
    if expected:
        raise ValueError(f"missing schemas: {sorted(expected)}")


def replay(main: str, work: Path, current: dict[str, bytes], check: bool) -> dict[str, bytes]:
    from registry_tools import indexes, registration, validation

    previous = json.loads(current["metadata.json"])["registryCommit"] if current else None
    history = registration.git("rev-list", "--first-parent", "--reverse", main)
    revisions = history.decode().splitlines()
    if (current or check) and previous not in revisions:
        raise ValueError("previous pin is outside main's first-parent history")

    before = work / "empty"
    (before / "registry").mkdir(parents=True)
    indexes.update(before, check=False)
    approvals = {}
    packages = {}
    roots = []
    for revision in revisions:
        # Equal tree entries mean identical bytes, paths and modes, including aliases.
        entries = registration.git("ls-tree", "-z", revision).split(b"\0")[:-1]
        trees = []
        for entry in entries:
            name = entry.split(b"\t", 1)[1].decode(errors="surrogateescape")
            if validation.is_catalog_root(name):
                trees.append(entry)
        if roots != trees:
            after = work / revision
            registration.snapshot(revision, after)
            validation.validate_transition(before, after)
            packages, _ = validation.load_snapshot(after)
            for package in packages.values():
                for release in package["releases"]:
                    approvals.setdefault(
                        str(release["releaseId"]),
                        {"registryCommit": revision, "repository": package["repository"]},
                    )
            shutil.rmtree(before)
            before, roots = after, trees

        if revision in (previous, main):
            if not roots:
                raise ValueError(f"missing registry snapshot at {revision}")
            paths = ["plugin_db/search-index.json"]
            paths.extend(f"plugin_db/packages/{key}.json" for key in packages)
            if (before / "history/aliases.json").is_file():
                paths.append("history/aliases.json")
            files = {path: (before / path).read_bytes() for path in paths}
            files["metadata.json"] = indexes.encode(
                {"registryCommit": revision, "approvals": approvals}
            )
            if revision == previous and current != files:
                raise ValueError("site pin differs from its registry commit; restore it from Git")
            if check or revision == main:
                return files
    raise ValueError("incomplete registry history")


def replace(target: Path, files: dict[str, bytes]) -> None:
    # Stage on the same filesystem. Keep the backup if even restoration fails.
    work = Path(mkdtemp(dir=target.parent, prefix=".catalog-"))
    stage, backup = work / "new", work / "previous"
    try:
        for name, data in files.items():
            path = stage / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        subprocess.run(["node", SITE / "src/registry.mjs", stage], check=True)
        if target.exists():
            target.rename(backup)
        try:
            stage.rename(target)
        except BaseException:
            if backup.exists():
                backup.rename(target)
            raise
        if backup.exists():
            shutil.rmtree(backup)
    finally:
        if not backup.exists():
            shutil.rmtree(work)


def refresh(registry: Path, target: Path, check: bool) -> str:
    os.environ.update(GIT_NO_REPLACE_OBJECTS="1", GIT_NO_LAZY_FETCH="1", GIT_GRAFT_FILE=os.devnull)
    # registry_tools captures its trusted schema directory at import time.
    with TemporaryDirectory() as tmp, chdir(tmp):
        from registry_tools import indexes

        current = {}
        if os.path.lexists(target):
            current = {
                p.relative_to(target).as_posix(): p.read_bytes() for p in indexes.files(target)
            }
            if "metadata.json" not in current:
                raise ValueError("missing registry pin metadata")
        with chdir(registry):
            main = resolve_main()
            load_schemas(main, Path(tmp))
            files = replay(main, Path(tmp), current, check)
    if check:
        pin = json.loads(files["metadata.json"])["registryCommit"]
        return f"Verified {pin} (origin/main: {main})"
    if files != current:
        replace(target, files)
    return main


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("registry", type=Path, help="trusted full clone with origin/main fetched")
    parser.add_argument("--check", action="store_true", help="verify the existing pin read-only")
    args = parser.parse_args()
    try:
        print(refresh(args.registry.resolve(), SITE / "sources/registry", args.check))
    except (KeyError, ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.error(str(error))
