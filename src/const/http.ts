/**
 * @file src/const/http.ts
 * @desc Response headers, body caps and error codes the API answers with.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

/** Largest resume body accepted, in bytes. */
export const MAX_BODY = 256 * 1024;

/** Bun's own cap on a request body, a little above MAX_BODY so the API answers 413 itself. */
export const MAX_REQUEST = 300 * 1024;

/** Headers on every response. */
export const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

/** Error codes in the JSON body of a failed request. */
export type Fail =
  | "too_large"
  | "invalid_resume"
  | "invalid_template"
  | "rate_limited"
  | "unauthorized"
  | "busy"
  | "not_found"
  | "forbidden"
  | "bad_request"
  | "internal";
