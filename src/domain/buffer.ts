import { Refused, type Caller, type Waiting } from "./model";
import type { Ledger, PhotoStore } from "./ports";

/** The home counts as seen while the NAS has fetched within this time. */
const HOME_FRESH_MS = 10 * 60 * 1000;

/** A path on the NAS: plain folder names, never "..", never absolute. */
export function cleanPath(raw: string): string {
  const parts = raw.split("/").filter((p) => p.length > 0);
  if (parts.length < 2) throw new Refused(400, "The path needs a folder and a name.");
  for (const p of parts) {
    if (p === "." || p === ".." || p.includes("\\") || p.includes("\0")) throw new Refused(400, "The path is not allowed.");
  }
  return parts.join("/");
}

/** Squeaky's own folder in a person's home, where v2 puts everything. */
const SQUEAKY = "Squeaky";
const LIST_NAMES = ["saved.json", "cameras.json"];

/** v2: a path inside the person's Squeaky folder, "2026.11.17 Ronda/IMG_0001.JPG",
    made "homes/<nas user>/Squeaky/2026.11.17 Ronda/IMG_0001.JPG". Never
    absolute, never "..", never an empty folder name, never the lists' folder. */
export function squeakyPath(caller: Caller, raw: string): string {
  if (!caller.home) throw new Refused(400, "This key has no home folder.");
  const parts = raw.split("/");
  for (const p of parts) {
    if (p === "" || p === "." || p === ".." || p.includes("\\") || p.includes("\0")) throw new Refused(400, "The path is not allowed.");
  }
  if (parts[0] === "~Geotag") throw new Refused(400, "The path is not allowed.");
  return `homes/${caller.home}/${SQUEAKY}/${parts.join("/")}`;
}

/** v2: "saved.json" or "cameras.json", made the path v1 phones already use
    for them, "homes/<nas user>/Squeaky/~Geotag/saved.json". */
export function squeakyList(caller: Caller, name: string): string {
  if (!caller.home) throw new Refused(400, "This key has no home folder.");
  if (!LIST_NAMES.includes(name)) throw new Refused(400, "Only Geotag's sync lists are kept.");
  return `homes/${caller.home}/${SQUEAKY}/~Geotag/${name}`;
}

/** One id per destination: the same photo sent again replaces the waiting copy. */
export async function idFor(path: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class Buffer {
  constructor(
    private store: PhotoStore,
    private ledger: Ledger,
  ) {}

  private need(caller: Caller, role: Caller["role"]) {
    if (caller.role !== role) throw new Refused(403, "This key can't do that.");
  }

  async status(caller: Caller, ip: string | null) {
    const waiting = await this.store.list();
    const home = await this.store.home();
    const fresh = home !== null && Date.now() - Date.parse(home.seen) < HOME_FRESH_MS;
    return {
      role: caller.role,
      name: caller.name,
      waiting: waiting.length,
      waitingBytes: waiting.reduce((sum, w) => sum + w.size, 0),
      // At home when this call comes from the address the NAS fetches from.
      atHome: fresh && ip !== null && home!.ip === ip,
      homeSeen: home?.seen ?? null,
    };
  }

  async receive(
    caller: Caller,
    input: { path: string; sha256: string; modified?: string; update: boolean; size: number },
    body: ReadableStream,
  ): Promise<Waiting> {
    this.need(caller, "sender");
    let path = cleanPath(input.path);
    // The phone knows its folder as the logged-in user's "home": the key says whose.
    if (path.startsWith("home/")) {
      if (!caller.home) throw new Refused(400, "This key has no home folder.");
      path = `homes/${caller.home}/${path.slice("home/".length)}`;
    }
    const sha256 = input.sha256.toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Refused(400, "The fingerprint is missing.");
    if (!Number.isFinite(input.size) || input.size <= 0) throw new Refused(411, "The size is missing.");
    if (input.modified !== undefined && Number.isNaN(Date.parse(input.modified))) throw new Refused(400, "The date is not readable.");
    // Timed from here to the photo being stored: the body is still arriving
    // as it is written, so this is close to how long the upload took.
    const started = Date.now();
    const kept = await this.store.put(
      { id: await idFor(path), path, sha256, modified: input.modified, update: input.update, sender: caller.name, added: new Date().toISOString() },
      body,
      input.size,
    );
    const seconds = (Date.now() - started) / 1000;
    try {
      // The photo is kept: a failure to write the record down must not fail it.
      await this.ledger.uploaded({ size: kept.size, seconds: seconds > 0 ? seconds : null, sender: caller.name, at: new Date().toISOString() });
    } catch (error) {
      console.error("could not record the upload", error);
    }
    return kept;
  }

  async waiting(caller: Caller, ip: string | null): Promise<Waiting[]> {
    this.need(caller, "fetcher");
    if (ip) await this.store.sawHome(ip, new Date());
    return this.store.list();
  }

  async fetch(caller: Caller, id: string) {
    this.need(caller, "fetcher");
    const found = await this.store.get(id);
    if (!found) throw new Refused(404, "Not waiting here.");
    return found;
  }

  /** The NAS has it. `report` is what the NAS says about the fetch: how
      long it took and how big it was on arrival. */
  async done(caller: Caller, id: string, report: { seconds?: number; size?: number } = {}) {
    this.need(caller, "fetcher");
    const photo = await this.store.remove(id);
    if (!photo) throw new Refused(404, "Not waiting here.");
    const seconds = report.seconds !== undefined && Number.isFinite(report.seconds) && report.seconds >= 0 ? report.seconds : null;
    const size = report.size !== undefined && Number.isFinite(report.size) && report.size > 0 ? report.size : photo.size;
    try {
      // The photo is already off: a failure to write it down must not make
      // the NAS think it is still waiting.
      await this.ledger.fetched({ path: photo.path, size, seconds, sender: photo.sender, added: photo.added || null, at: new Date().toISOString() });
    } catch (error) {
      console.error("could not record the fetch", error);
    }
  }
}
