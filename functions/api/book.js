const MAX_TEXT = 500000;
const KEY = "content";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function parseContent(raw) {
  if (!raw) return { text: "", version: 0 };
  try {
    const parsed = JSON.parse(raw);
    return {
      text: typeof parsed.text === "string" ? parsed.text : "",
      version: Number.isFinite(parsed.version) ? parsed.version : 0,
    };
  } catch {
    return { text: String(raw), version: 0 };
  }
}

async function readContent(kv) {
  return parseContent(await kv.get(KEY));
}

export async function onRequestGet({ env }) {
  if (!env.CLIPBOARD) {
    return json({ error: "Missing CLIPBOARD KV binding" }, 500);
  }
  return json(await readContent(env.CLIPBOARD));
}

export async function onRequestPut({ request, env }) {
  if (!env.CLIPBOARD) {
    return json({ error: "Missing CLIPBOARD KV binding" }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const text = typeof body.text === "string" ? body.text : null;
  const baseVersion = Number(body.baseVersion);

  if (text === null || text.length > MAX_TEXT) {
    return json({ error: "Invalid text" }, 400);
  }
  if (!Number.isInteger(baseVersion) || baseVersion < 0) {
    return json({ error: "Invalid base version" }, 400);
  }

  const current = await readContent(env.CLIPBOARD);
  if (current.version !== baseVersion) {
    return json({ conflict: true, text: current.text, version: current.version }, 409);
  }

  const next = {
    text,
    version: current.version + 1,
    updatedAt: Date.now(),
  };
  await env.CLIPBOARD.put(KEY, JSON.stringify(next));
  return json({ text: next.text, version: next.version });
}
