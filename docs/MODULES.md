# Adding modules to the VPS

The OCR service is the first module. The stack is laid out so the next one —
whatever open-source project you want to run — plugs in the same way instead of
becoming a second, unrelated deployment.

## The shape of a module

```
services/<name>/          the service itself (Dockerfile + app)
deploy/hetzner/           one compose file, one Caddyfile, one .env
assets/js/integrations/   a client module the PWA imports
docs/<NAME>_MODULE.md     what it does, how to deploy, how to call it
```

Three rules keep it manageable:

1. **Only Caddy publishes ports.** Every other container uses `expose` and is
   reachable at `http://<service>:<port>` on the `alfred-net` network. One TLS
   config, one firewall surface.
2. **Every module speaks HTTP + API key.** Then the PWA, n8n, Apps Script, and
   curl all work against it without per-module glue.
3. **Configuration is environment variables in one `.env`.** Never baked into
   an image, never committed.

## Adding one

**1. Vendor or wrap the upstream project.** For a project with a usable server
of its own, run its image directly. For a library — PaddleOCR is one — write a
thin FastAPI wrapper under `services/<name>/` that exposes only the operations
you actually need. Resist proxying the whole upstream API; a narrow surface is
the thing you can secure and reason about.

**2. Add the service to `deploy/hetzner/docker-compose.yml`:**

```yaml
  whisper:
    build:
      context: ../../services/whisper
    restart: unless-stopped
    expose:
      - "8080"
    environment:
      ALFRED_WHISPER_API_KEYS: ${ALFRED_WHISPER_API_KEYS:?set in .env}
    networks:
      - alfred-net
```

**3. Add a host block to the Caddyfile:**

```caddyfile
{$WHISPER_DOMAIN} {
	reverse_proxy whisper:8080
}
```

**4. Add its variables to `.env.example`,** point a DNS record at the VPS, and
`docker compose up -d --build`.

**5. Write the client** in `assets/js/integrations/` following
`OcrService.js`: URL and key in `StorageService`, an `isConfigured()` check,
explicit timeouts, and errors that name the likely cause rather than surfacing
a bare `TypeError: Failed to fetch`.

## Sizing before you add

Each module holds its models in RAM. Adding a second ML service to a 4 GB box
means both are competing, and the OOM killer picks whichever is mid-request.
Check `docker stats` under load before adding another, set a `memory` limit on
every service, and resize the Hetzner plan rather than hoping swap absorbs it —
swap keeps a build alive but makes inference painfully slow.

## Candidates that fit this pattern

| Project | Fills |
|---|---|
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Voice notes → transaction entries |
| [Gotenberg](https://github.com/gotenberg/gotenberg) | HTML/DOCX → PDF for statements and reports |
| [Stirling-PDF](https://github.com/Stirling-Tools/Stirling-PDF) | Split/merge/rotate statement PDFs before OCR |
| [n8n](https://github.com/n8n-io/n8n) | The automation layer that calls the others |
| [LibreTranslate](https://github.com/LibreTranslate/LibreTranslate) | Offline translation without a third-party API |

n8n is the one that changes how the rest are used: rather than the PWA calling
each module directly, n8n can watch an inbox, pull statement attachments, POST
them to the OCR module, and push the parsed rows wherever you want them. If you
plan to add it, add it early — it turns the other modules into steps rather
than one-off integrations.
