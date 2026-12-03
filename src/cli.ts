// Key admin, run inside the container: bun run keys <command>
//   create --label "dvh.sh" [--per-minute 600] [--per-day 20000]
//   list
//   limit <id> [--per-minute N] [--per-day N]
//   revoke <id>
import { openDb } from "./db";
import { createKey, listKeys, revokeKey, setLimits } from "./keys";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const int = (v: string | undefined) => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 1_000_000) throw new Error(`not a whole number from 1 to 1000000: ${v}`);
  return n;
};
const db = openDb();

if (cmd === "create") {
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const { key, id } = await createKey(db, label.slice(0, 80), int(flag("per-minute")) ?? 600, int(flag("per-day")) ?? 20_000);
  console.log(`id ${id}\nkey ${key}\nThis is the only time the key is shown.`);
} else if (cmd === "list") {
  for (const k of listKeys(db))
    console.log(`${k.id}  ${k.label.padEnd(24)} ${k.per_minute}/min ${k.per_day}/day  ${k.revoked_at ? "revoked" : "live"}  ${new Date(k.created_at).toISOString().slice(0, 10)}`);
} else if (cmd === "limit") {
  console.log(setLimits(db, rest[0], int(flag("per-minute")), int(flag("per-day"))) ? "updated" : "no such key");
} else if (cmd === "revoke") {
  console.log(revokeKey(db, rest[0]) ? "revoked" : "no such live key");
} else {
  console.log("usage: bun run keys create --label <name> [--per-minute N] [--per-day N] | list | limit <id> [...] | revoke <id>");
  process.exit(cmd ? 1 : 0);
}
