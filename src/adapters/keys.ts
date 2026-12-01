import { keyHash } from "../domain/people";
import type { KeyBook, PeopleStore } from "../domain/ports";

/**
 * Who a key belongs to. Since 0.4.0 the people who send photos are in D1,
 * and only the NAS's own key is read from the KEYS secret:
 * {"<sha256 of key>": {"name": "...", "role": "fetcher"}}. A sender still
 * listed there is not let in, so removing a person on the page is the end of
 * their key.
 */
export class KeyBookOf implements KeyBook {
  private book: Record<string, { name: string; role: "sender" | "fetcher" }>;

  constructor(
    json: string | undefined,
    private people: PeopleStore,
  ) {
    try {
      this.book = json ? JSON.parse(json) : {};
    } catch {
      this.book = {};
    }
  }

  async find(key: string) {
    if (key.length < 20) return null;
    const hash = await keyHash(key);
    const fetcher = this.book[hash];
    if (fetcher?.role === "fetcher") return { name: fetcher.name, role: "fetcher" as const };
    const found = await this.people.byKeyHash(hash);
    if (!found) return null;
    return { name: found.label ?? found.person.nasUser, role: "sender" as const, home: found.person.nasUser };
  }
}
