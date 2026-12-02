import { Buffer, squeakyList, squeakyPath } from "./domain/buffer";
import type { Lists } from "./domain/lists";
import { Refused, type Caller } from "./domain/model";
import type { KeyBook } from "./domain/ports";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Nothing for anyone without a key: no hint of what this is. */
const nothing = () => new Response(null, { status: 404 });

/** A header sent URL-encoded; badly encoded is refused, not a failure. */
function decoded(request: Request, name: string): string {
  try {
    return decodeURIComponent(request.headers.get(name) ?? "");
  } catch {
    throw new Refused(400, "The path is not readable.");
  }
}

/** The photo's own headers, the same in v1 and v2 but for the path. */
function photoIn(request: Request, path: string) {
  return {
    path,
    sha256: request.headers.get("x-sha256") ?? "",
    modified: request.headers.get("x-modified") ?? undefined,
    update: request.headers.get("x-update") === "1",
    size: Number(request.headers.get("content-length") ?? "NaN"),
  };
}

async function listAnswer(
  request: Request,
  read: () => Promise<string | null>,
  write: (text: string) => Promise<void>,
): Promise<Response | null> {
  if (request.method === "GET") {
    const text = await read();
    if (text === null) return new Response(null, { status: 204 });
    return new Response(text, { headers: { "content-type": "application/json" } });
  }
  if (request.method === "PUT") {
    await write(await request.text());
    return new Response(null, { status: 204 });
  }
  return null;
}

/**
 * /v1/ and /v2/. v2 (0.4.0) is for Squeaky 1.0.6 on: it names no NAS folder,
 * bufr.cc puts everything in the person's home under Squeaky. v1 stays as it
 * was for the phones still on 1.0.5, for Geotag, and for the NAS.
 */
export async function handle(request: Request, buffer: Buffer, keys: KeyBook, lists: Lists): Promise<Response> {
  const url = new URL(request.url);
  const key = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const found = key ? await keys.find(key) : null;
  if (!found) return nothing();
  const caller: Caller = found;
  const ip = request.headers.get("cf-connecting-ip");

  try {
    const v2 = url.pathname.startsWith("/v2/");
    const route = url.pathname.slice("/v1/".length).split("/").filter(Boolean);

    if (v2) {
      if (route.length === 1 && route[0] === "status" && request.method === "GET") {
        // v2 adds the caller's user on the NAS (0.5.0, for Squeaky 1.0.7).
        return json({ ...(await buffer.status(caller, ip)), person: caller.home ?? null });
      }
      // Everything else in v2 is a sender's: the NAS stays on v1.
      if (caller.role !== "sender") throw new Refused(403, "This key can't do that.");
      if (route.length === 1 && route[0] === "photos" && (request.method === "PUT" || request.method === "POST")) {
        if (!request.body) throw new Refused(400, "No photo came with it.");
        const path = squeakyPath(caller, decoded(request, "x-path"));
        return json(await buffer.receive(caller, photoIn(request, path), request.body), 201);
      }
      if (route.length === 1 && route[0] === "lists") {
        const path = squeakyList(caller, decoded(request, "x-path"));
        const answer = await listAnswer(request, () => lists.read(caller, path), (text) => lists.write(caller, path, text));
        if (answer) return answer;
      }
      // Lists every sender shares (0.5.0): only "cameras.json".
      if (route.length === 1 && route[0] === "shared") {
        const name = decoded(request, "x-path");
        const answer = await listAnswer(request, () => lists.readShared(caller, name), (text) => lists.writeShared(caller, name, text));
        if (answer) return answer;
      }
      return nothing();
    }

    if (route.length === 1 && route[0] === "status" && request.method === "GET") {
      return json(await buffer.status(caller, ip));
    }

    if (route.length === 1 && route[0] === "photos") {
      if (request.method === "GET") return json({ photos: await buffer.waiting(caller, ip) });
      if (request.method === "PUT" || request.method === "POST") {
        if (!request.body) throw new Refused(400, "No photo came with it.");
        return json(await buffer.receive(caller, photoIn(request, decoded(request, "x-path")), request.body), 201);
      }
    }

    // Geotag's sync lists, by the path they have on the NAS (header X-Path).
    if (route.length === 1 && route[0] === "lists") {
      const path = decoded(request, "x-path");
      const answer = await listAnswer(request, () => lists.read(caller, path), (text) => lists.write(caller, path, text));
      if (answer) return answer;
    }

    if (route.length === 2 && route[0] === "photos") {
      const id = route[1];
      if (!/^[0-9a-f]{64}$/.test(id)) return nothing();
      if (request.method === "GET") {
        const { photo, body } = await buffer.fetch(caller, id);
        return new Response(body, {
          headers: {
            "content-type": "application/octet-stream",
            "content-length": String(photo.size),
            "x-sha256": photo.sha256,
          },
        });
      }
      if (request.method === "DELETE") {
        // What the NAS says about the fetch, for the overview: how long it
        // took and how big it was. Optional, so an older fetcher still clears.
        const seconds = request.headers.get("x-seconds");
        const size = request.headers.get("x-size");
        await buffer.done(caller, id, {
          seconds: seconds === null ? undefined : Number(seconds),
          size: size === null ? undefined : Number(size),
        });
        return new Response(null, { status: 204 });
      }
    }
    return nothing();
  } catch (error) {
    // An upload refused before it was read is read off first: answering in
    // the middle of it drops the connection, and Geotag would see a network
    // failure instead of the reason.
    if (request.body && !request.bodyUsed) await request.body.pipeTo(new WritableStream()).catch(() => {});
    if (error instanceof Refused) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong at bufr.cc." }, 500);
  }
}
