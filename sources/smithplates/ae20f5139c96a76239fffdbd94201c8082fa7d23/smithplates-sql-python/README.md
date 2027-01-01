# smithplates-sql-python

Generate Python dataclasses, enums, service protocols, async repositories and
SQL migrations from a projected Smithy 2.0 JSON model. The Rust library and
CLI use the same SQL planner. Generation needs no running database.

## Standalone package prerequisites

A standalone release depends only on the SQL feature-core model package, not
the aggregate `Smithplates/Smithplates` package or CLI:

- Model package: `Smithplates/smithplates-sql-core:v0.1.0`
  (`smithplates-sql-models` 0.1.0), containing the two SQL trait models
  imported before Smithy projection:
  `smithplates.codegen.sql.smithy` and
  `smithplates.codegen.sql.service.smithy`.
- Runtime libraries stay separate application prerequisites: Python 3.12+,
  `aiosqlite` for SQLite and `psycopg` 3 for PostgreSQL; `opentelemetry-api`
  for telemetry and PostgreSQL testing tools when those features are enabled.
  Building the standalone executable requires Rust 1.101.0.
- The package installs only the `smithplates-sql-python` executable. It does
  not install or run the aggregate `smithplates` CLI and reads projected
  Smithy 2.0 JSON on stdin.

Keep the provider version, `Smithplates/smithplates-sql-core:v0.1.0` and
runtime pins aligned. To upgrade or roll back, replace the provider executable
and matching model package together, then regenerate into a fresh output
directory and compare before switching. Never mix model package versions or
depend on `Smithplates/Smithplates`. Releases use only the guarded `Release`
workflow after maintainer approval; do not tag or publish from a local branch.

## Generate a package

Use Rust 1.101.0. Cargo fetches the pinned revisions of
[smithplates-codegen-core](https://github.com/Smithplates/smithplates-codegen-core)
and [smithplates-sql-core](https://github.com/Smithplates/smithplates-sql-core).
Run from this repository's root:

```sh
cargo build --locked -j2
target/debug/smithplates-sql-python --settings tests/settings.json \
  --output target/tasks < tests/models/sql-enums.json
```

The [example projection](tests/models/sql-enums.json) declares `TaskRepository`
with a derived insert and a lookup by UUID. Inspect `target/tasks/src/generated/example/`
for the protocol, models, enums and driver packages. Each enabled dialect gets
a `v1_initial_schema.sql` snapshot under `target/tasks/db/migrations/`.

For your own model, project with the SQL traits from `smithplates-sql-core`.
Pass the projected JSON on stdin and the language settings directly in a file:

```json
{
  "python": {
    "sql": {
      "sqlite": {"enable": true, "migrationLocation": "db/migrations/sqlite"},
      "postgres": {"enable": true, "migrationLocation": "db/migrations/postgres"},
      "outputs": [{"sourceOutputDir": "src/generated", "testOutputDir": "test"}]
    }
  }
}
```

- Omit both dialects for models, enum modules and protocols. The bundled deck
  also supplies `test/conftest.py`. Enable a dialect for its driver, transactions,
  migration runner and tests for supported operation sequences.
- Keep at least one output with both directories. Add `"services": ["example#TaskRepository"]`
  to an entry to select repositories. All tables and queries are validated before
  filtering. The snapshot includes every table.
- `python.sql.rootNamespace` defaults to `generated`. Match it to the import
  root under `src`. Put `target/tasks/src` on `PYTHONPATH` for this example.
- Settings, template directories and migration baselines resolve from
  `SMITHY_ROOT_DIR` or the working directory. Use a fresh `--output` directory.
  Without it, the CLI uses `SMITHY_PLUGIN_DIR` or the working directory.
  Warnings and errors go to stderr.

## Use the generated code

Use Python 3.12+, `aiosqlite` for SQLite (3.35+ for `RETURNING`, 3.42+ for
managed epoch timestamps), or `psycopg` 3 for PostgreSQL. Save this example
as `tasks.py` and run `PYTHONPATH=target/tasks/src python tasks.py`:

```python
import asyncio
from pathlib import Path

import aiosqlite
from generated.example.sqlite.sqlite_migrations import SqliteMigrationService
from generated.example.sqlite.task_repository_aiosqlite import TaskRepositoryAiosqliteService
from generated.example.task_priority import TaskPriority
from generated.example.task_status import TaskStatus


async def main() -> None:
    async with aiosqlite.connect(":memory:") as db:
        await db.execute("PRAGMA foreign_keys = ON")
        await SqliteMigrationService(db, Path("target/tasks/db/migrations/sqlite")).migrate_all()
        await db.commit()
        repo = TaskRepositoryAiosqliteService(db)
        key = await repo.create_task("review", TaskStatus.OPEN, TaskPriority.HIGH)
        task = await repo.get_task(key)
        assert task is not None and task.status == TaskStatus.OPEN


asyncio.run(main())
```

Pass `uuid.UUID` for UUID fields. SQLite stores canonical text; PostgreSQL
uses native UUIDs. For a group of calls, pass the same `transaction=` handle
to each call: a SQLite connection with an open transaction or a Psycopg
transaction from `async with connection.transaction() as tx`.

Set `python.openTelemetry` to `{"enabled": true}` and install
`opentelemetry-api` to instrument repositories and transactions. Override
`traces` and `metrics` separately under `python.sql.openTelemetry`. The
application configures providers. This provider owns the runtime helpers in
`resources/python/src/db/telemetry/`; the shared `_otel.py` helper stays
byte-identical to the HTTP provider copy. Identical generated paths are
emitted once and conflicting content is rejected. Custom decks using
`classpath:python/src/telemetry` resolve the SQL helpers in this provider.

### Migrations

The default runner applies only `v1_initial_schema.sql`. For an empty database
that will receive later revisions, set `python.sql.migrationEngine` to
`{"enabled": true}` before the first deployment. Keep the original snapshot
and append reviewed revisions in the runner's directory. The ordered runner
requires the bundled deck and an enabled dialect.

To compare projections, add `migrationDiff` under `python.sql`:

```json
{"baseline": "schema/previous.json", "baselineStorage": "current",
 "version": 2, "outputDirectory": "upgrades"}
```

Use `current` for transitive UUID storage and `legacy` (the default) for
one-hop inheritance. Review `upgrades/<dialect>/v0000000002_model_diff.sql`
before use. An unchanged schema produces no upgrade. Keep upgrade and
snapshot directories separate. Never apply a rebuilt snapshot and its delta
to the same database.

## Inspect or customize templates

```sh
target/debug/smithplates-sql-python --settings tests/settings.json \
  --inspect src/generated/example/task_repository_protocol.py < tests/models/sql-enums.json
```

Inspection prints a JSON array of planned template contexts without writing
files. `values.sql_protocol.operations` contains the derived parameters and
response types. Static copies and standalone enum files have no deck context.

Set `python.enableExternalTemplates` to `true` for filesystem sources:

- Copy [templates/](templates/) and point `python.templateSourcesDirectory`
  at your copy to edit the typed pages. Keep the subdirectories and includes.
  The checker validates expressions in every branch on each generation.
- Use `python.sql.additionalTemplatesDirectory` to append artifacts or replace
  a bundled artifact by ID. See the [protocol override](templates/external/sql-additional-templates-override/).
- Use `python.sql.templateDirectory` with your own `outputs.json` to replace
  the [bundled deck](resources/python/src/db/outputs.json). Supply your own
  enum outputs. Enabled dialects still generate SQL snapshots.

## Embed the library

Use `smithplates-sql-python` and `serde_json` in the calling crate. This
example reads the same fixtures from the repository root:

```rust
use smithplates_sql_python::{generate, inspect};
use std::{fs, path::Path};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = Path::new(".");
    let model = serde_json::from_slice(&fs::read("tests/models/sql-enums.json")?)?;
    let settings = serde_json::from_slice(&fs::read("tests/settings.json")?)?;
    let output = generate(&model, &settings, root)?;
    let path = "src/generated/example/task_repository_protocol.py";
    assert!(output.artifacts.contains_key(Path::new(path)));
    let contexts = inspect(&model, &settings, root, path)?;
    assert_eq!(contexts[0]["types"]["sql_protocol"], "Protocol");
    Ok(())
}
```

`generate` returns a `Generation` with relative paths, file bytes and ordered
warnings. Both functions return a `Diagnostic` with `stage` and `message` on
failure. For composition, use one `Generator` per build with the matching
`smithplates_sql_core::Backend` API. Call `finish` after all providers have
added their files so enum shadow checks see the complete tree.

The standalone JPA provider can depend on [smithplates-sql-python-settings](settings/)
at compile time to diagnose Python SQL settings without linking the Python
renderer or its decks. It shares `VALIDATION` and `STANDALONE_SHARED_LANGUAGES`
with the Python `Generator`.

## Verify

CI uses uv 0.13.13 and Python 3.12.

```sh
cargo fmt --check
cargo clippy --locked --all-targets -j2 -- -D warnings
cargo test --locked -j2
cargo build --locked -j2
uv venv --python 3.12
uv pip sync --strict --preview-features pylock tests/pylock.toml
.venv/bin/python -B tests/verify.py
```

The harness checks the raw paths and SHA-256 digests for 27 cases with
compiled and filesystem pages, then runs mypy and pytest on fresh packages.
It also tests OpenTelemetry with in-memory providers. PostgreSQL tests use
Docker or `SMITHPLATES_TEST_POSTGRES_DSN` on an isolated test server.
The harness creates and drops disposable databases. Its migration test
disables foreign-key triggers and requires a PostgreSQL superuser.
Use `--dialect sqlite` to run without PostgreSQL.

[MIT license](LICENSE)
