# Codex API Wrapper Usage

Base URL:

```text
http://localhost:3100
```

Authentication:

```text
Authorization: Bearer local-dev-token
```

## Health Check

```powershell
curl http://localhost:3100/health
```

Expected response:

```json
{"ok":true}
```

## Run Codex

Endpoint:

```text
POST /codex
```

Request fields:

- `prompt`: required. The instruction sent to Codex CLI.
- `user`: optional. User key for web-console grouping. Defaults to `default`.
- `sandbox`: optional. `read-only` or `workspace-write`. Defaults to `read-only`.
- `model`: optional. Passed to `codex exec --model`.
- `cwd`: optional. Working directory passed to `codex exec --cd`.
- `timeoutMs`: optional. Timeout in milliseconds.

PowerShell example:

```powershell
curl -X POST http://localhost:3100/codex `
  -H "Content-Type: application/json; charset=utf-8" `
  -H "Authorization: Bearer local-dev-token" `
  -d "{\"user\":\"alice\",\"prompt\":\"Reply with exactly: OK\",\"sandbox\":\"read-only\",\"timeoutMs\":180000}"
```

Python example:

```python
import requests

response = requests.post(
    "http://localhost:3100/codex",
    headers={"Authorization": "Bearer local-dev-token"},
    json={
        "user": "alice",
        "prompt": "Reply with exactly: OK",
        "sandbox": "read-only",
        "timeoutMs": 180000,
    },
    timeout=240,
)
response.raise_for_status()
print(response.json()["stdout"])
```

Successful response shape:

```json
{
  "stdout": "OK\n",
  "stderr": "...tokens used\n12345\n",
  "exitCode": 0,
  "timedOut": false
}
```

## Web Console Records

Open:

```text
http://localhost:3100/?token=local-dev-token
```

Records are grouped by:

```text
user -> half-hour session
```

Example:

```text
alice
  API Calls 2026-05-29 11:00

default
  API Calls 2026-05-29 10:30
```

If `user` is omitted in the API request, the record is stored under `default`.
Old records without a user are also shown under `default`.

Each assistant message shows its token count when available. Each session shows
the accumulated token total.

## Sandbox Notes

Use `read-only` for inspection, Q&A, summaries, and safe analysis.

Use `workspace-write` only when the caller intentionally wants Codex to create
or modify files in the target workspace.

Do not expose this local API directly to the public internet without stronger
authentication and network controls.
