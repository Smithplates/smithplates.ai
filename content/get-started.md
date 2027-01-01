# Get Started

## Run the Petstore

The [Petstore example](smithplates:example/README.md) includes generated code. With Bash 4+, Python 3.12 and `uv`, run this from the root of a Smithplates checkout:

```bash
./example/tests/run-tests.sh python python pet-crud-lifecycle
```

The test creates, reads, updates and deletes a pet. The final read should return 404. Look for `PASS pet-crud-lifecycle` and `failed: 0`.

## Generate your own code

The prebuilt CLI is an **unreleased preview**. For the Python tutorials, use x86-64 Linux with glibc, a GitHub account for the download, Java Smithy CLI 1.71.0 and Python 3.12+ with `venv` and `pip`.

[Set up a fresh project](smithplates:docs/usage/getting-started.md) for each tutorial. Use the CLI and all five trait definitions from the same archive.

- [HTTP quickstart](smithplates:docs/tutorials/http.md): generate a FastAPI route and HTTPX client. Check the route with FastAPI’s `TestClient`. Expect `GET /health: 200 ok`.
- [SQLite quickstart](smithplates:docs/tutorials/sqlite.md): generate a Python repository and test it in memory. Python needs SQLite 3.35+. Expect `w1 created, read, renamed and deleted`.

If Smithy reports zero artifacts, check the exit status and [look for the files on disk](smithplates:docs/usage/troubleshooting.md#the-build-reports-zero-artifacts).
