// The tests' own rows in the LOCAL database, put in and taken out through
// wrangler. Never --remote: nothing here ever touches the live database.
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export function sql(command) {
  const out = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", "bufr-db", "--local", "--persist-to", ".wrangler/state", "--json", "--command", command],
    { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? [];
}

/** The same, without holding up the event loop: a test that has already
    called the server must use this, or the connection fetch keeps open is
    closed by the server unnoticed and the next call fails (ECONNRESET). */
export async function sqlLater(command) {
  const { stdout } = await promisify(execFile)(
    "npx",
    ["wrangler", "d1", "execute", "bufr-db", "--local", "--persist-to", ".wrangler/state", "--json", "--command", command],
    { cwd: ROOT, encoding: "utf8" },
  );
  return JSON.parse(stdout.slice(stdout.indexOf("[")))[0]?.results ?? [];
}

/** Whatever the tests' photos left in the records of fetches and uploads.
    Uploads keep no path, so they are known by the test key's name. */
export const TEST_FOLDER = "2026.11.17 Test";
export function clearTestFetches() {
  sql(`DELETE FROM fetched WHERE path LIKE '%/${TEST_FOLDER}/%'`);
  sql(`DELETE FROM uploads WHERE sender = 'test sender'`);
}

/** The test sender key, as a person in D1 since 0.4.0: NAS user "testuser",
    the key keeping the name "test sender" as the carried-over keys do. */
export const TEST_PERSON = "test-person";
export async function addTestSender(key) {
  await removeTestSender();
  const hash = createHash("sha256").update(key).digest("hex");
  await sqlLater(
    `INSERT INTO people (id, nas_user, created_at, key_made_at) VALUES ('${TEST_PERSON}', 'testuser', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
     INSERT INTO person_keys (hash, person_id, label, created_at) VALUES ('${hash}', '${TEST_PERSON}', 'test sender', '2026-12-01T00:00:00Z')`,
  );
}
export async function removeTestSender() {
  await sqlLater(`DELETE FROM person_keys WHERE person_id = '${TEST_PERSON}'; DELETE FROM people WHERE id = '${TEST_PERSON}'`);
}

/** An object the tests wrote to the LOCAL bucket, taken back out. */
export async function removeLocalObject(key) {
  await promisify(execFile)(
    "npx",
    ["wrangler", "r2", "object", "delete", `bufr-photos/${key}`, "--local", "--persist-to", ".wrangler/state"],
    { cwd: ROOT, encoding: "utf8" },
  );
}
