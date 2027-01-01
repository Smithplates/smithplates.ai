# Generate code from *Smithy models*

Smithplates generates HTTP clients, server routes and database code. You write the service logic.

[Get started](/get-started/) [Use an existing model](smithplates:docs/usage/README.md)

## Try it locally

- [HTTP quickstart](smithplates:docs/tutorials/http.md)
- [SQLite quickstart](smithplates:docs/tutorials/sqlite.md)
- [Petstore example](smithplates:example/README.md)

## A health check, file by file

[Smithy](https://smithy.io/) is an interface definition language. Describe `GET /health` once and Smithplates generates a FastAPI route, a Pydantic response model and an HTTPX client. Compare these three excerpts.

### Your Smithy model

`model/api.smithy`

```smithy
@readonly
@tags(["system"])
@http(method: "GET", uri: "/health", code: 200)
operation HealthCheck {
    output: HealthCheckOutput
}

structure HealthCheckOutput {
    status: String
}
```

### Generated HTTPX client

`system_client.py`

```python
    async def health_check(
        self,
    ) -> HealthCheckOutput:

        request_url = f"{self._base_url}/health"
        response = await self._client.request(
            "GET",
            request_url,
        )
        return _responses.health_check_binding.parse(response)
```

### Your application

`check_http.py`

```python
class SystemApi(SystemApiServiceProtocol):
    async def health_check(self) -> HealthCheckOutput:
        return HealthCheckOutput(status="ok")
```

### Expected result

`GET /health: 200 ok`

The generated route calls your `health_check` method. You decide what counts as healthy. Change the path in Smithy and regenerate both sides. The method stays in your application.

[Run the full HTTP quickstart](smithplates:docs/tutorials/http.md)

## Working on a project?

- [Compare supported targets and limits](smithplates:docs/usage/support.md)
- [Look up a setting](/reference/#settings)
- [Troubleshoot generation](smithplates:docs/usage/troubleshooting.md)
- [Browse plugins](/plugins/)

## Why Smithplates?

What if an AI assistant proposed a small change to your model and you could review it before generating the code? Smithplates lets you share a tested generator across projects. You can run it without AI.

[Read the project vision](smithplates:README.md#why-i-built-this) or [see the contributor guide](smithplates:CONTRIBUTING.md).
