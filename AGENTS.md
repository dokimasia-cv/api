# AGENTS.md

The Dokimasia render API: a Bun HTTP service on David's Coolify server behind Cloudflare.

- `bun install`, then the gate: `bun run check` (Biome), `bun run typecheck`, `bun run test` (Vitest under the Bun runtime, for bun:sqlite; plain `bunx vitest` fails).
- `bun run bench` measures cold start, render latency, renders under load and the tests, and compares with `bench/baseline.json`; `--baseline` saves a new one.
- `src/app.ts` is the whole request path (origin check, key, limits, body cap, render). `src/server.ts` only reads env and starts it. `src/cli.ts` is the key admin.
- `src/const/` holds limits, pool sizes, headers and error codes; `src/lib/` the database, keys, rate counting and the render pool; `src/lib/utils/` small pure helpers. Tests in `tests/` mirror `src/`.
- Every file has a `@file` header, every function JSDoc, and functions are const arrows (Biome enforces it).
- Never log request bodies or IPs. Never fetch URLs from the input.
- Never commit secrets, the server's IP, keys or `data/`.
- Keys are managed with `bun run keys` inside the container. There is no admin HTTP endpoint; don't add one.
- Rendering belongs in @dokimasia/render, not here.
