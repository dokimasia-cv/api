# AGENTS.md

The Dokimasia render API: a Bun HTTP service on David's Coolify server behind Cloudflare.

- `bun install`, `bun test`, `bun run typecheck`.
- `src/app.ts` is the whole request path (origin check, key, limits, body cap, render). `src/server.ts` only reads env and starts it.
- Never log request bodies or IPs. Never fetch URLs from the input.
- Never commit secrets, the server's IP, keys or `data/`.
- Keys are managed with `bun run keys` inside the container. There is no admin HTTP endpoint; don't add one.
- Rendering belongs in @dokimasia/render, not here.
