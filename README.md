# Dokimasia API

JSON Resume in, PDF out, using the templates from [@dokimasia/render](https://github.com/dokimasia-cv/render). Runs at `https://api.dokimasia.cc`.

## Use

```sh
curl -X POST "https://api.dokimasia.cc/v1/render?template=modern" \
  -H "content-type: application/json" \
  --data @resume.json -o resume.pdf
```

| Method | Path | |
|---|---|---|
| `POST` | `/v1/render` | Body: a JSON Resume, up to 256 KB. Template: `?template=<id>`, else `meta.dokimasia.template` in the resume, else the default for its `docType`. Dates: `?lang=<code>` (en, es, fr, de, pt, it, nl), else `meta.dokimasia.language`, else English. Returns `application/pdf` and a `Dokimasia-Template-Hash` header. |
| `GET` | `/v1/templates` | Preset ids, names, whether each is for resumes or CVs, and hashes. |

Errors are JSON: `{ "error": "too_large" | "invalid_resume" | "invalid_template" | "rate_limited" | "unauthorized" | "not_found" | "bad_request" | "busy" }`.

## Limits

Without a key: 5 renders a minute and 50 a day per IP. A key raises this; open an issue to ask for one. Send it as `Authorization: Bearer dk_...`, from your server only, never from browser code. A wrong or revoked key gets `401`.

## Privacy

The API keeps nothing you send. It stores a count of requests per key, or per salted hash of your IP, and logs only the method, path, status, time and key name. Resume text and IPs are never logged or stored. Image URLs in a resume are never fetched.

If you can run JavaScript, [@dokimasia/render](https://github.com/dokimasia-cv/render) renders the same PDFs on your own machine, with no limits and nothing sent anywhere.

## Run it yourself

```sh
bun install
ORIGIN_SECRET=... IP_SALT=... bun run start   # both 32+ characters
bun run keys create --label "my site" --per-minute 600 --per-day 20000
```

`ORIGIN_SECRET` must match a header (`x-origin-auth`) that your proxy adds; requests without it get `403`, and only then is `CF-Connecting-IP` trusted. Data lives in `$DATA_DIR/api.db` (SQLite).

## Licence

MIT
