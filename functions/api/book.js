const MAX_TEXT = 500000;
const KEY = "content";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow, nosnippet",
      "x-content-type-options": "nosniff",
    },
  });
}

function parseContent(raw) {
  if (raw === null || raw === undefined) return { text: "", version: 0 };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed.text === "string") {
      return {
        text: parsed.text,
        version: Number.isSafeInteger(parsed.version) && parsed.version >= 0
          ? parsed.version
          : 0,
      };
    }
  } catch {
    // Legacy storage may be plain text instead of a JSON object.
  }
  // Preserve the complete legacy text, including JSON-looking plain text.
  return { text: String(raw), version: 0 };
}

async function readContent(kv) {
  return parseContent(await kv.get(KEY));
}

export async function onRequestGet({ env }) {
  if (!env.CLIPBOARD) {
    return json({ error: "Missing CLIPBOARD KV binding" }, 500);
  }
  try {
    return json(await readContent(env.CLIPBOARD));
  } catch {
    return json({ error: "Unable to read shared content" }, 503);
  }
}

export async function onRequestPut({ request, env }) {
  if (!env.CLIPBOARD) {
    return json({ error: "Missing CLIPBOARD KV binding" }, 500);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 4000000) {
    return json({ error: "Request too large" }, 413);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid request body" }, 400);
  }

  const text = typeof body.text === "string" ? body.text : null;
  // Older integrations may send the version as a decimal string.
  const baseVersion =
    typeof body.baseVersion === "number" ||
    (typeof body.baseVersion === "string" && /^\d+$/.test(body.baseVersion))
      ? Number(body.baseVersion)
      : NaN;

  if (text === null || text.length > MAX_TEXT) {
    return json({ error: "Invalid text" }, 400);
  }
  if (!Number.isSafeInteger(baseVersion) || baseVersion < 0) {
    return json({ error: "Invalid base version" }, 400);
  }

  try {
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
  } catch {
    return json({ error: "Unable to save shared content" }, 503);
  }
}
