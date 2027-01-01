# Smithplates

Generate HTTP clients, server routes and database code from [Smithy](https://smithy.io/) models.

Define `GET /health` once. Smithplates generates a FastAPI route, a Pydantic response model and a matching HTTPX client. Your application decides what counts as healthy.

In the [HTTP quickstart](smithplates:docs/tutorials/http.md), the generated route calls this method in your application:

```python
async def health_check(self) -> HealthCheckOutput:
    return HealthCheckOutput(status="ok")
```

Change the path in the model and regenerate the route and client together. Keep `health_check` in your application.

## Try it locally

The prebuilt CLI is an **unreleased preview** for x86-64 Linux with glibc.

- [Get started](/get-started/) with the checked-in Petstore example or set up a new project.
- [Test a FastAPI route](smithplates:docs/tutorials/http.md) in a single Python process.
- [Store a widget in SQLite](smithplates:docs/tutorials/sqlite.md), then read, rename and delete it.

Already have a model? [Add generation to your build](smithplates:docs/usage/README.md) or [compare supported targets](/reference/).
