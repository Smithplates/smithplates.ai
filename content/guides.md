# Guides

Start with the [Petstore](/get-started/#run-the-petstore) to follow a request from FastAPI to SQLite. For your own service, [set up a new project](smithplates:docs/usage/getting-started.md) or [connect an existing Smithy build](smithplates:docs/usage/README.md).

## HTTP

- [Generate and test a health check](smithplates:docs/tutorials/http.md) or [wire FastAPI routes to your service](smithplates:docs/usage/python-fastapi-routing.md).
- Generate a client for [Python](smithplates:docs/usage/python-client-bindings.md), [TypeScript](smithplates:docs/usage/typescript.md) or [Rust](smithplates:docs/usage/rust-http-client.md).
- [Choose authentication for your requests](smithplates:docs/usage/http/authentication.md).

## Databases

- [Create a SQLite repository](smithplates:docs/tutorials/sqlite.md) and exercise it with an in-memory database.
- [Model tables and keys](smithplates:docs/usage/sql-plugin.md) for SQLite or PostgreSQL.
- [Review and apply a forward migration](smithplates:docs/usage/sql/migrations.md#forward-migrations) to a database that already contains data.
- [Generate Jakarta Persistence entities](smithplates:docs/usage/java-jpa.md) for Java.
- [Connect HTTP routes to database operations](smithplates:docs/usage/integration.md).

## Working with generated files

Keep service implementations and custom queries outside the output directory. [Regenerate into a clean directory](smithplates:docs/usage/regeneration.md) so stale files cannot mask a missing output.

[Troubleshoot a build](smithplates:docs/usage/troubleshooting.md), [customize templates](smithplates:docs/usage/custom-templates.md) or [contribute to Smithplates](smithplates:CONTRIBUTING.md).
