/**
 * @file src/server.ts
 * @desc Entry point: checks the env, opens the database, sweeps old counters on a timer and
 *       serves the app.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { createApp } from "./app";
import { MAX_REQUEST } from "./const/http";
import { SECRET_MIN, SWEEP_EVERY_MS } from "./const/limits";
import { openDb } from "./lib/db";
import { sweep } from "./lib/limits";

const originSecret = process.env.ORIGIN_SECRET ?? "";
const ipSalt = process.env.IP_SALT ?? "";
// Without these the API would trust any client's claimed IP, or store guessable IP hashes.
if (originSecret.length < SECRET_MIN || ipSalt.length < SECRET_MIN) {
  console.error(`ORIGIN_SECRET and IP_SALT must be set, ${SECRET_MIN} characters or more.`);
  process.exit(1);
}

const db = openDb();
setInterval(() => sweep(db), SWEEP_EVERY_MS).unref();
const fetch = createApp({ db, originSecret, ipSalt });

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  fetch,
  maxRequestBodySize: MAX_REQUEST,
});
console.log(`listening on ${server.port}`);
