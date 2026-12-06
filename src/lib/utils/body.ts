/**
 * @file src/lib/utils/body.ts
 * @desc Reads a request body with a size cap, stopping as soon as it is passed.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

/**
 * Read a request body as text, refusing it once it passes `max` bytes, declared or streamed.
 * @param req - the request
 * @param max - the cap in bytes
 * @returns the text, or "too_large"
 */
export const readBody = async (req: Request, max: number): Promise<string | "too_large"> => {
  if (Number(req.headers.get("content-length") ?? 0) > max) return "too_large";
  const reader = req.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return "too_large";
    }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
};
