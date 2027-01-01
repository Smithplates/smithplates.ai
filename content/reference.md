# Reference

Use the [target matrix](smithplates:docs/usage/support.md) to compare supported languages, frameworks and databases. Check the [CLI platform requirements](smithplates:docs/usage/rust-install.md#platform-support) for the machine running the generator.

## Settings

Use language keys such as `python` or `typescript` at the top of [`settings.json`](smithplates:docs/usage/configuration.md#common-layouts). Keep model imports and commands in `smithy-build.json`.

| Setting | Where to look |
| --- | --- |
| `httpLibrary`, `mode` | [HTTP settings](smithplates:docs/usage/configuration.md#http-settings) |
| `sqlite`, `postgres`, `migrationLocation` | [SQL settings](smithplates:docs/usage/configuration.md#sql-settings) |
| `sourceOutputDir`, `testOutputDir`, `services` | [Output entries](smithplates:docs/usage/configuration.md#output-entry-fields) |
| `openTelemetry` | [Python traces and metrics](smithplates:docs/usage/python-opentelemetry.md) |

For TypeScript REST requests with modeled authentication, set `httpLibrary` to `fetch`. For Python traces and metrics, configure the OpenTelemetry providers in your application.

Updating a database? Check the [migration history and baseline](smithplates:docs/usage/sql/migrations.md#forward-migrations) before applying new SQL.

## CLI and templates

[Run the CLI](smithplates:docs/usage/rust-run.md) with Java Smithy or a projected JSON model. To customize output, [inspect the template inputs](smithplates:docs/usage/rust-inspect.md) and check the [template syntax](smithplates:docs/usage/rust-custom-templates.md).

## Troubleshooting

[Diagnose missing output, import errors and template failures](smithplates:docs/usage/troubleshooting.md).
