// The people who send photos (0.4.0, David, 1 December 2026). Each is a user
// on the NAS with a key of their own; bufr.cc alone decides where their
// photos land: that user's home, under Squeaky. Only the owner of the page
// adds, rekeys or removes them, and a key is shown once, when it is made.

import { Refused, type Person, type User } from "./model";
import type { Clock, PeopleStore, Random } from "./ports";
import { toBase64Url } from "./secrets";

/** As the NAS allows them: letters, digits, dot, dash and underscore. */
const NAS_USER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export async function keyHash(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class People {
  constructor(
    private store: PeopleStore,
    private random: Random,
    private clock: Clock,
  ) {}

  private owner(user: User) {
    if (user.role !== "owner") throw new Refused(403, "error.notAllowed");
  }

  /** 36 random bytes, 48 characters, like the keys made before. */
  private async mint(): Promise<{ key: string; hash: string }> {
    const key = toBase64Url(this.random.bytes(36));
    return { key, hash: await keyHash(key) };
  }

  async list(user: User): Promise<Person[]> {
    this.owner(user);
    return this.store.list();
  }

  async add(user: User, raw: unknown): Promise<{ person: Person; key: string }> {
    this.owner(user);
    const nasUser = typeof raw === "string" ? raw.trim() : "";
    if (!NAS_USER.test(nasUser)) throw new Refused(400, "error.nasUserInvalid");
    if (await this.store.byNasUser(nasUser)) throw new Refused(409, "error.nasUserTaken");
    const now = this.clock.now().toISOString();
    const person: Person = { id: crypto.randomUUID(), nasUser, createdAt: now, keyMadeAt: now };
    const { key, hash } = await this.mint();
    await this.store.add(person, hash);
    return { person, key };
  }

  async newKey(user: User, id: string): Promise<{ person: Person; key: string }> {
    this.owner(user);
    const person = await this.store.byId(id);
    if (!person) throw new Refused(404, "error.personGone");
    const now = this.clock.now().toISOString();
    const { key, hash } = await this.mint();
    await this.store.replaceKey(id, hash, now);
    return { person: { ...person, keyMadeAt: now }, key };
  }

  async remove(user: User, id: string): Promise<void> {
    this.owner(user);
    await this.store.remove(id);
  }
}
