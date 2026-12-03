import { createApp } from "./app";
import { openDb } from "./db";
import { sweep } from "./limits";

const originSecret = process.env.ORIGIN_SECRET ?? "";
const ipSalt = process.env.IP_SALT ?? "";
// Without these the API would trust any client's claimed IP, or store guessable IP hashes.
if (originSecret.length < 32 || ipSalt.length < 32) {
  console.error("ORIGIN_SECRET and IP_SALT must be set, 32 characters or more.");
  process.exit(1);
}

const db = openDb();
setInterval(() => sweep(db), 10 * 60_000).unref();
const fetch = createApp({ db, originSecret, ipSalt });

const server = Bun.serve({ port: Number(process.env.PORT ?? 3000), fetch, maxRequestBodySize: 300 * 1024 });
console.log(`listening on ${server.port}`);
