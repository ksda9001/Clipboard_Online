import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { createServer } from "node:http";

const source = async path => readFile(new URL("../" + path, import.meta.url), "utf8");
const backendSource = await source("functions/api/book.js");
const backend = await import("data:text/javascript;base64," +
  Buffer.from(backendSource).toString("base64"));
const app = await source("public/app.js");

function store(raw) {
  let value = raw;
  const writes = [];
  return {
    get value() { return value; },
    writes,
    env: {
      CLIPBOARD: {
        async get(key) { assert.equal(key, "content"); return value; },
        async put(key, next) {
          assert.equal(key, "content");
          writes.push({ key, next });
          value = next;
        }
      }
    }
  };
}

async function put(env, body) {
  return backend.onRequestPut({
    env, request: new Request("https://example.test/api/book", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    })
  });
}

test("GET preserves existing structured and legacy text without writing", async () => {
  for (const [raw, expected] of [
    [JSON.stringify({ text: "已有留言\n🌿", version: 7, updatedAt: 42 }),
      { text: "已有留言\n🌿", version: 7 }],
    ["old\nplain text", { text: "old\nplain text", version: 0 }],
    ["42", { text: "42", version: 0 }],
    [null, { text: "", version: 0 }]
  ]) {
    const kv = store(raw);
    const r = await backend.onRequestGet({ env: kv.env });
    assert.deepEqual(await r.json(), expected);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.match(r.headers.get("x-robots-tag"), /noindex/);
    assert.equal(kv.value, raw);
    assert.equal(kv.writes.length, 0);
  }
});

test("stale or malformed saves never write to the existing KV key", async () => {
  const existing = JSON.stringify({ text: "existing", version: 4 });
  const kv = store(existing);
  for (const body of [null, [], {}, { text: "x" }, { text: "x", baseVersion: null },
    { text: "x", baseVersion: "" }, { text: "x", baseVersion: -1 },
    { text: "x", baseVersion: 1.5 }, { text: 4, baseVersion: 4 },
    { text: "x".repeat(500001), baseVersion: 4 }]) {
    assert.equal((await put(kv.env, body)).status, 400);
  }
  const conflict = await put(kv.env, { text: "local", baseVersion: 3 });
  assert.equal(conflict.status, 409);
  assert.deepEqual(await conflict.json(), { conflict: true, text: "existing", version: 4 });
  assert.equal(kv.value, existing);
  assert.equal(kv.writes.length, 0);
});

test("valid writes preserve key/schema/version and permit empty edits", async () => {
  const kv = store(JSON.stringify({ text: "old", version: 4 }));
  const r = await put(kv.env, { text: "new", baseVersion: "4" });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { text: "new", version: 5 });
  const next = JSON.parse(kv.value);
  assert.equal(next.text, "new");
  assert.equal(next.version, 5);
  assert.equal(typeof next.updatedAt, "number");
  const empty = await put(kv.env, { text: "", baseVersion: 5 });
  assert.equal(empty.status, 200);
  assert.equal(JSON.parse(kv.value).text, "");
});

test("KV failure returns a non-success response instead of pretending to save", async () => {
  const bad = { CLIPBOARD: { async get() { throw Error(); } } };
  assert.equal((await backend.onRequestGet({ env: bad })).status, 503);
  assert.equal((await put(bad, { text: "new", baseVersion: 0 })).status, 503);
});

function element(value = "") {
  return {
    value, textContent: "", style: {}, readOnly: false, hidden: false,
    scrollHeight: 10, listeners: {},
    addEventListener(event, fn) { this.listeners[event] = fn; }
  };
}

const response = (status, payload) => Promise.resolve({
  status, ok: status >= 200 && status < 300, async json() { return payload; }
});
const flush = () => new Promise(resolve => setImmediate(resolve));

function ui(initialResponse) {
  const els = {
    sheet: element(), status: element(), conflict: element(),
    "remote-sheet": element(), "keep-editing": element(), "load-remote": element()
  };
  els.sheet.readOnly = true;
  els.conflict.hidden = true;
  const pending = [initialResponse];
  const calls = [];
  const timers = new Map();
  let seq = 0, poll;
  const window = {
    scrollX: 0, scrollY: 0, innerHeight: 100, scrollTo() {},
    listeners: {}, confirm: () => true,
    addEventListener(event, fn) { this.listeners[event] = fn; }
  };
  const ctx = vm.createContext({
    document: { getElementById(id) { return els[id]; } }, window,
    fetch(path, options) {
      calls.push({ path, options });
      assert.ok(pending.length, "Unexpected network request");
      return pending.shift()(path, options);
    },
    setTimeout(fn) { timers.set(++seq, fn); return seq; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn) { poll = fn; }
  });
  new vm.Script(app).runInContext(ctx);
  return {
    els, calls, pending, window, poll: () => poll(),
    input(value) { els.sheet.value = value; els.sheet.listeners.input(); },
    tick() {
      const scheduled = [...timers.values()];
      timers.clear();
      scheduled.forEach(fn => fn());
    }
  };
}

test("editor waits for first successful GET; failed load never triggers a PUT", async () => {
  const x = ui(() => response(503, {}));
  await flush();
  assert.equal(x.els.sheet.readOnly, true);
  x.input("ignored");
  x.tick();
  assert.equal(x.calls.length, 1);
  x.pending.push(() => response(200, { text: "existing", version: 6 }));
  x.poll();
  await flush();
  assert.equal(x.els.sheet.readOnly, false);
  assert.equal(x.els.sheet.value, "existing");
  assert.equal(x.calls[1].options.method, undefined);
});

test("conflict stops automatic writes; local and server text survive until explicit merge", async () => {
  const x = ui(() => response(200, { text: "base", version: 1 }));
  await flush();
  x.input("base\nmine");
  x.pending.push(() => response(409, { conflict: true, text: "base\ntheirs", version: 2 }));
  x.tick();
  await flush();
  assert.equal(x.els.sheet.value, "base\nmine");
  assert.equal(x.els["remote-sheet"].value, "base\ntheirs");
  assert.equal(x.els.conflict.hidden, false);
  x.poll();
  x.tick();
  assert.equal(x.calls.length, 2);
  x.input("base\ntheirs\nmine");
  x.window.confirm = () => false;
  x.els["keep-editing"].listeners.click();
  x.tick();
  assert.equal(x.calls.length, 2);
  x.window.confirm = () => true;
  x.els["keep-editing"].listeners.click();
  x.pending.push((_, opts) => {
    assert.deepEqual(JSON.parse(opts.body), { text: "base\ntheirs\nmine", baseVersion: 2 });
    return response(200, { text: "base\ntheirs\nmine", version: 3 });
  });
  x.tick();
  await flush();
  assert.equal(x.els.conflict.hidden, true);
  assert.match(x.els.status.textContent, /已同步/);
});

test("save requests serialize even if the user edits while a request is in flight", async () => {
  const x = ui(() => response(200, { text: "base", version: 1 }));
  await flush();
  let release;
  x.pending.push(() => new Promise(resolve => { release = resolve; }));
  x.input("first");
  x.tick();
  x.input("second");
  x.tick();
  x.poll();
  assert.equal(x.calls.length, 2);
  release(await response(200, { text: "first", version: 2 }));
  await flush();
  x.pending.push((_, opts) => {
    assert.deepEqual(JSON.parse(opts.body), { text: "second", baseVersion: 2 });
    return response(200, { text: "second", version: 3 });
  });
  x.tick();
  await flush();
  assert.equal(x.els.sheet.value, "second");
  assert.match(x.els.status.textContent, /已同步/);
});

test("lost save response is reconciled only when the server has the same text", async () => {
  const x = ui(() => response(200, { text: "base", version: 4 }));
  await flush();
  x.input("saved already");
  x.pending.push(() => Promise.reject(Error("network")));
  x.tick();
  await flush();
  x.pending.push(() => response(409, { text: "saved already", version: 5 }));
  x.poll();
  await flush();
  assert.equal(x.els.conflict.hidden, true);
  assert.match(x.els.status.textContent, /已同步/);
  assert.equal(x.calls.length, 3);
});


test("undo during an unconfirmed request is not lost to polling", async () => {
  const x = ui(() => response(200, { text: "base", version: 1 }));
  await flush();
  let reject;
  x.pending.push(() => new Promise((_, err) => { reject = err; }));
  x.input("attempted");
  x.tick();
  x.input("base");
  reject(Error("network"));
  await flush();
  x.pending.push((_, opts) => {
    assert.equal(opts.method, "PUT");
    assert.deepEqual(JSON.parse(opts.body), { text: "base", baseVersion: 1 });
    return response(409, { text: "attempted", version: 2 });
  });
  x.poll();
  await flush();
  assert.equal(x.els.sheet.value, "base");
  assert.equal(x.els["remote-sheet"].value, "attempted");
  assert.equal(x.els.conflict.hidden, false);
});

test("oversized input is kept locally and not submitted or silently truncated", async () => {
  const x = ui(() => response(200, { text: "base", version: 1 }));
  await flush();
  const large = "x".repeat(500001);
  x.input(large);
  x.tick();
  x.poll();
  assert.equal(x.calls.length, 1);
  assert.equal(x.els.sheet.value.length, 500001);
  assert.match(x.els.status.textContent, /超过/);
});

test("only the static help page is eligible for indexing", async () => {
  const index = await source("public/index.html");
  const about = await source("public/about.html");
  const sitemap = await source("public/sitemap.xml");
  assert.match(index, /name="robots" content="noindex,follow"/);
  assert.match(index, /data-nosnippet/);
  assert.match(index, /id="sheet"\s+readonly/);
  assert.match(about, /name="robots" content="index,follow"/);
  assert.match(about, /application\/ld\+json/);
  assert.doesNotMatch(about, /app\.js|api\/book|id="sheet"/);
  assert.match(sitemap, /<loc>https:\/\/clipboard-online.pages.dev\/about<\/loc>/);
});

test("local HTTP smoke test serves the real editor and static SEO page with mock KV", async () => {
  const kv = store(JSON.stringify({ text: "preserved", version: 2 }));
  const paths = {
    "/": "public/index.html", "/app.js": "public/app.js",
    "/about": "public/about.html"
  };
  const server = createServer(async (req, res) => {
    try {
      if (req.url === "/api/book") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const request = new Request("http://localhost/api/book", {
          method: req.method,
          headers: req.headers,
          ...(req.method === "PUT" ? { body: Buffer.concat(chunks) } : {})
        });
        const response = await (req.method === "PUT"
          ? backend.onRequestPut({ env: kv.env, request })
          : backend.onRequestGet({ env: kv.env }));
        res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        res.end(await response.text());
      } else if (paths[req.url]) {
        res.setHeader("Content-Type", req.url.endsWith(".js") ? "application/javascript" : "text/html; charset=utf-8");
        res.end(await source(paths[req.url]));
      } else {
        res.writeHead(404);
        res.end();
      }
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    const root = await fetch(origin + "/");
    assert.equal(root.status, 200);
    assert.match(await root.text(), /src="\/app\.js"/);
    assert.equal((await fetch(origin + "/app.js")).status, 200);
    assert.match(await (await fetch(origin + "/about")).text(), /WebApplication/);
    const get = await fetch(origin + "/api/book");
    assert.deepEqual(await get.json(), { text: "preserved", version: 2 });
    const conflict = await fetch(origin + "/api/book", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "stale", baseVersion: 1 })
    });
    assert.equal(conflict.status, 409);
    assert.equal(kv.writes.length, 0);
    assert.deepEqual(await (await fetch(origin + "/api/book")).json(),
      { text: "preserved", version: 2 });
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
