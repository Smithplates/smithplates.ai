# smithplates-jpa-java

Generate one [Jakarta Persistence 3.2](https://jakarta.ee/specifications/persistence/3.2/)
entity per projected `@sqlTable` per active `java.sql.outputs` entry.
An entity-only projection needs no service, SQL dialect or database connection.

## Standalone package prerequisites

A standalone release depends only on the SQL feature-core model package, not
the aggregate `Smithplates/Smithplates` package or CLI:

- Model package: `Smithplates/smithplates-sql-core:v0.1.0`
  (`smithplates-sql-models` 0.1.0), containing the two SQL trait models
  imported before Smithy projection:
  `smithplates.codegen.sql.smithy` and
  `smithplates.codegen.sql.service.smithy`.
- Runtime libraries stay separate application prerequisites: Java 17+,
  `jakarta.persistence:jakarta.persistence-api:3.2.0`, a Persistence 3.2
  provider and a JDBC driver. Building the standalone executable requires
  Rust 1.101.0.
- The package installs only the `smithplates-jpa-java` executable. It does
  not install or run the aggregate `smithplates` CLI and reads projected
  Smithy 2.0 JSON on stdin.

Keep the provider version, `Smithplates/smithplates-sql-core:v0.1.0` and
runtime pins aligned. To upgrade or roll back, replace the provider executable
and matching model package together, then regenerate into a fresh output
directory and compare before switching. Never mix model package versions or
depend on `Smithplates/Smithplates`. Releases use only the guarded `Release`
workflow after maintainer approval; do not tag or publish from a local branch.

## Run the CLI

Use Rust 1.101.0 to build the provider. Feed it a projected Smithy 2.0 JSON
AST and a settings file containing the language block. Try the
[example projection](tests/sql-entities/model.json):

```sh
cargo run --locked -- --settings tests/sql-entities/settings.json \
  --output target/example < tests/sql-entities/model.json
```

The example writes `Account.java`, `Profile.java` and `Membership.java`
under `target/example/src/generated/example/` and a PostgreSQL snapshot at
`target/example/db/v1_initial_schema.sql`. Use a clean output directory.
Review the snapshot before applying it to an empty database.

For entities alone, use these settings:

```json
{
  "java": {
    "sql": {
      "outputs": [
        {"sourceOutputDir": "src/main/java", "testOutputDir": "src/test/java"}
      ]
    }
  }
}
```

- Both output directories are required. The bundled deck writes Java source
  files only. Add the source directory to your build.
- By default each entry emits every table, including tables outside service
  operation inputs and outputs. `services` accepts service names or absolute
  shape IDs. One matching `@sqlService` activates the entire entry. An
  unmatched filter skips that entry and produces a warning. The CLI fails
  if there are no files to publish.
- Packages default to `generated.<table namespace>`. Set `java.sql.rootNamespace`
  to change the prefix, `java.sql.packageName` to replace the package, or
  `outputs[i].packageName` to override it for a single entry.
- For snapshots, set `java.sql.postgres` or `java.sql.sqlite` to
  `{"enable": true, "migrationLocation": "db"}`. Use separate directories
  when enabling both. The [SQL planner](https://github.com/Smithplates/smithplates-sql-core)
  validates the projection and emits `v1_initial_schema.sql` for each enabled
  dialect before filtering services. When composing providers, use the same
  migration location for the same dialect. Java has no migration runner or
  forward diff setting.

## Embed in Rust

The standalone reader validates every SQL block before it requires a single
`java.sql` target. For diagnostics it links the Rust validation crate
[`smithplates-sql-python-settings`](https://github.com/Smithplates/smithplates-sql-python/tree/main/settings).
The Python renderer, templates and runtime are unnecessary. When linking both
generators, pin the validator and Python SQL provider to the same Git revision.

Pass the same model and settings as `serde_json::Value`. The library returns
relative paths, file bytes and ordered warnings. Publish after generation
succeeds. For a composed plan use `smithplates_jpa_java::Generator` as the
SQL backend for Java. `Generator` implements the SQL backend hooks for Java
entity policy: the bundled classpath deck default, service-less entity
entries, `java.sql.entity` override guard, bundled strategy selection and
the `smithplates-jpa-java` CLI name.

```rust
let result = smithplates_jpa_java::generate(&model, &settings, project_root)?;
for warning in &result.warnings {
    eprintln!("{warning}");
}
for (path, bytes) in result.artifacts {
    println!("{}: {} bytes", path.display(), bytes.len());
}
```

## Mappings and limits

Use Java 17+, `jakarta.persistence:jakarta.persistence-api:3.2.0`, a
Persistence 3.2 provider and a JDBC driver. Register the generated packages
in your persistence unit. Supply repositories, data sources and transactions
in the application.

| Model | Entity mapping |
| --- | --- |
| Simple primary key | Assign the `@Id` unless it uses `@sqlAutoIncrement` (`IDENTITY`) or `@sqlAutoUuid` (`UUID`). |
| Composite primary key | Assign every scalar key. Use the nested `<Entity>Id` record with `@IdClass`. Generated IDs require a single key. Blob, JSON and `Instant` keys are unsupported. An epoch-seconds key must be a simple key. |
| Foreign key | Set the owning lazy `@ManyToOne` association, or `@OneToOne` for a unique index. A primary-key foreign key uses a writable scalar ID and a read-only `<field>Reference`. There are no cascades or inverse collections. |
| Managed values | `@PrePersist` sets non-ID auto UUIDs and creation and update timestamps. `@PreUpdate` refreshes update timestamps. Creation timestamps and non-ID auto UUIDs are insert-only. Use one generation trait per column and none on foreign keys. |
| Storage | UUIDs map to `java.util.UUID`, including chained references. Timestamps use `Instant` or `BigDecimal` for epoch seconds. Lifecycle callbacks use the application clock. |
| Enums and JSON | String enums use `@EnumeratedValue`; integer enums use a 32-bit converter. Enum keys use the stored `String` or `Integer`. Pass serialized JSON strings for `Document` and `@sqlJson`. |

Reference a single primary or unique column using its physical spelling.
References to one component of a composite primary key are unsupported.
PostgreSQL checks storage compatibility at each link. Enabling PostgreSQL
selects `jsonb` and native string enum definitions. Otherwise JSON uses
`text`. Test JDBC binding with your provider: `columnDefinition` alone
doesn't select a binder.

Keep entity names unique across packages. The generator checks class and
package conflicts across entries sharing a source directory. Reserved JPQL
names gain `_` in queries, for example `SELECT o FROM Order_ o`. The class
and table keep their own names.

## Custom output

Set `java.enableExternalTemplates` to `true` for filesystem decks. Resolve
relative paths from `SMITHY_ROOT_DIR` or the working directory in the CLI,
and from `project_root` in the library.

- `java.sql.additionalTemplatesDirectory` adds service-based jobs and
  verbatim copies from `outputs.json`. Use `--inspect RELATIVE_PATH` in
  place of `--output DIR` to inspect a custom template's bindings.
- The [bundled job](resources/java/src/db/outputs.json) `java.sql.entity`
  takes a physical table. It has no service inspection context and cannot
  be overridden by a service template. Its [Askama page](templates/jpa/entity.java.askama)
  compiles into the provider.
- A filesystem `java.sql.templateDirectory` replaces the deck. Supply
  `outputs.json`, [base_config.json](https://github.com/Smithplates/smithplates-codegen-core/blob/main/config/java/base_config.json)
  and a matching SQL service. Custom
  outputs can override other custom jobs by ID. Duplicate destinations
  within an entry fail. Across entries, identical writes coalesce and
  conflicting writes fail.

## Verify

```sh
cargo fmt --all --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cargo build --locked
tests/java/run-tests.sh
```

The last command compares fresh CLI output with the fixture, compiles the
generated classes with `javac --release 17` and runs the Java assertions.
It uses Bash, `diff`, `curl` and `sha256sum`. Set `JAKARTA_PERSISTENCE_API_JAR`
to the local 3.2.0 API jar to skip the Maven Central download. The script
checks the SHA-256 digest in either case.
