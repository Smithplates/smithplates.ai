# Get Started

Run a request through the Petstore with its checked-in code, or generate your own route or repository. If you already use Smithy, [add Smithplates to your build](smithplates:docs/usage/README.md).

## Run the Petstore

You can run the [Petstore example](smithplates:example/README.md) before installing Smithplates. Use Bash 4+, [uv](https://docs.astral.sh/uv/) and Python 3.12 with SQLite 3.35+.

[Download the Smithplates source](smithplates:archive) and extract the archive. Open a terminal in the extracted folder containing `example/` and run:

```bash
./example/tests/run-tests.sh python python pet-crud-lifecycle
```

The test creates, reads, updates and deletes a pet. The final read should return 404. Look for `PASS pet-crud-lifecycle` and `failed: 0`.

## Generate your own code

The prebuilt CLI runs on [x86-64 Linux with glibc 2.34+](smithplates:docs/usage/rust-install.md#platform-support). Sign in to GitHub for the download. The tutorials use [Java Smithy CLI 1.71.0](https://github.com/smithy-lang/smithy/releases/tag/1.71.0) and Python 3.12+ with `venv` and `pip`.

[Set up a fresh project](smithplates:docs/usage/getting-started.md) for each quickstart. Use the CLI and all five trait definitions from the same archive.

- [HTTP quickstart](smithplates:docs/tutorials/http.md): generate a FastAPI route and HTTPX client. Check the status and JSON in one Python process. Expect `GET /health: 200 ok`.
- [SQLite quickstart](smithplates:docs/tutorials/sqlite.md): generate a Python repository and test it in memory. Python needs SQLite 3.35+. Expect `w1 created, read, renamed and deleted`.

## Check the build

If Smithy reports zero artifacts, check the exit status and [look for the files on disk](smithplates:docs/usage/troubleshooting.md#the-build-reports-zero-artifacts).
