/**
 * @file src/lib/utils/crypto.ts
 * @desc Hashing, random ids and a constant-time string compare.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

/**
 * Hash a string with SHA-256.
 * @param s - the text
 * @returns the digest as lowercase hex
 */
export const sha256 = async (s: string): Promise<string> => {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
};

/**
 * Random bytes as base64url.
 * @param n - how many bytes
 * @returns the encoded bytes
 */
export const randomId = (n: number): string =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64url");

/**
 * Compare two strings in constant time, so a secret can't be guessed a byte at a time.
 * @param a - one string
 * @param b - the other
 * @returns whether they are equal
 */
export const same = (a: string, b: string): boolean => {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
};
