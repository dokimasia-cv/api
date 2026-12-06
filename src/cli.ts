/**
 * @file src/cli.ts
 * @desc Key admin, run inside the container: bun run keys <command>.
 *         create --label "dvh.sh" [--per-minute N] [--per-day N]
 *         list
 *         limit <id> [--per-minute N] [--per-day N]
 *         revoke <id>
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { KEY_DEFAULT, KEY_LIMIT_MAX } from "./const/limits";
import { openDb } from "./lib/db";
import { createKey, listKeys, revokeKey, setLimits } from "./lib/keys";

const USAGE =
  "usage: bun run keys create --label <name> [--per-minute N] [--per-day N] | list | limit <id> [...] | revoke <id>";

const [cmd, ...rest] = process.argv.slice(2);

/**
 * Read a --name value from the arguments.
 * @param name - the flag without dashes
 * @returns its value, or undefined
 */
const flag = (name: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};

/**
 * Parse a limit value.
 * @param v - the text
 * @returns the number, or undefined when not given
 * @throws when it is not a whole number in range
 */
const int = (v: string | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > KEY_LIMIT_MAX)
    throw new Error(`not a whole number from 1 to ${KEY_LIMIT_MAX}: ${v}`);
  return n;
};

/**
 * Format one key for `list`.
 * @param k - the key
 * @returns one line
 */
const line = (k: ReturnType<typeof listKeys>[number]): string =>
  [
    k.id,
    k.label.padEnd(24),
    `${k.per_minute}/min ${k.per_day}/day`,
    k.revoked_at ? "revoked" : "live",
    new Date(k.created_at).toISOString().slice(0, 10),
  ].join("  ");

const db = openDb();

if (cmd === "create") {
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const { key, id } = await createKey(
    db,
    label.slice(0, 80),
    int(flag("per-minute")) ?? KEY_DEFAULT.perMinute,
    int(flag("per-day")) ?? KEY_DEFAULT.perDay,
  );
  console.log(`id ${id}\nkey ${key}\nThis is the only time the key is shown.`);
} else if (cmd === "list") {
  for (const k of listKeys(db)) console.log(line(k));
} else if (cmd === "limit") {
  const ok = setLimits(db, rest[0] ?? "", int(flag("per-minute")), int(flag("per-day")));
  console.log(ok ? "updated" : "no such key");
} else if (cmd === "revoke") {
  console.log(revokeKey(db, rest[0] ?? "") ? "revoked" : "no such live key");
} else {
  console.log(USAGE);
  process.exit(cmd ? 1 : 0);
}
