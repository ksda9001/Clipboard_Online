const SAVE_DELAY_MS = 350;
const POLL_MS = 2500;
const MAX_TEXT = 500000;

const sheet = document.getElementById("sheet");
const status = document.getElementById("status");
const conflictBox = document.getElementById("conflict");
const remoteSheet = document.getElementById("remote-sheet");

let baseText = "";
let version = 0;
let ready = false;
let saving = false;
let unconfirmed = false;
let loading = false;
let conflict = null;
let saveTimer = 0;

function dirty() {
  return ready && (unconfirmed || sheet.value !== baseText);
}

function setStatus(message) {
  if (status.textContent !== message) status.textContent = message;
}

function resizeSheet() {
  const x = window.scrollX;
  const y = window.scrollY;
  sheet.style.height = "auto";
  sheet.style.height = `${Math.max(sheet.scrollHeight, window.innerHeight - 48)}px`;
  window.scrollTo(x, y);
}

function validPayload(payload) {
  return payload && typeof payload.text === "string" &&
    Number.isSafeInteger(payload.version) && payload.version >= 0;
}

function applyRemote(payload) {
  baseText = payload.text;
  version = payload.version;
  unconfirmed = false;
  sheet.value = payload.text;
  ready = true;
  sheet.readOnly = false;
  resizeSheet();
  setStatus("已同步 · 任何人均可读写");
}

function noteConflict(payload) {
  conflict = payload;
  unconfirmed = false;
  clearTimeout(saveTimer);
  remoteSheet.value = payload.text;
  conflictBox.hidden = false;
  setStatus("检测到其他设备修改，已暂停自动保存");
}

function clearConflict() {
  conflict = null;
  conflictBox.hidden = true;
  remoteSheet.value = "";
}

function scheduleSave() {
  if (!ready || conflict) return;
  clearTimeout(saveTimer);
  if (saving) return; // The in-flight save will schedule the next snapshot.
  if (sheet.value.length > MAX_TEXT) {
    setStatus("超过 50 万字符，暂未保存；请缩减内容或另行备份");
    return;
  }
  if (!dirty()) {
    setStatus("已同步 · 任何人均可读写");
    return;
  }
  setStatus("正在等待保存…");
  saveTimer = setTimeout(saveContent, SAVE_DELAY_MS);
}

async function saveContent() {
  if (!ready || saving || conflict || !dirty()) return;
  clearTimeout(saveTimer);
  if (sheet.value.length > MAX_TEXT) {
    setStatus("超过 50 万字符，暂未保存；请缩减内容或另行备份");
    return;
  }
  saving = true;
  const sentText = sheet.value;
  const sentVersion = version;
  let acknowledged = false;
  try {
    setStatus("正在保存…");
    const response = await fetch("/api/book", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: sentText, baseVersion: sentVersion }),
    });
    if (response.status === 409) {
      const payload = await response.json();
      if (!validPayload(payload) || payload.version < sentVersion)
        throw new Error("Invalid or stale conflict payload");
      // A prior write might have finished after its response was lost. Treat
      // an identical snapshot as acknowledged; never rebase arbitrary text.
      if (payload.text !== sentText && payload.text !== sheet.value) {
        noteConflict(payload);
        return;
      }
      baseText = payload.text;
      version = payload.version;
      acknowledged = true;
    } else {
      if (!response.ok) throw new Error("Save failed");
      const payload = await response.json();
      if (!validPayload(payload) || payload.text !== sentText ||
          payload.version <= sentVersion) throw new Error("Invalid save response");
      baseText = payload.text;
      version = payload.version;
      acknowledged = true;
    }
    unconfirmed = false;
    if (!dirty()) setStatus("已同步 · 任何人均可读写");
  } catch {
    unconfirmed = true;
    setStatus("保存未确认，编辑仍保留；将在稍后重试");
  } finally {
    saving = false;
    if (acknowledged && dirty() && !conflict) scheduleSave();
  }
}

async function loadContent() {
  if (loading || saving || dirty() || conflict) return;
  loading = true;
  try {
    const response = await fetch("/api/book", { cache: "no-store" });
    if (!response.ok) throw new Error("Load failed");
    const payload = await response.json();
    if (!validPayload(payload)) throw new Error("Invalid load response");
    // Ignore late, stale reads and never replace edits typed while reading.
    if (saving || dirty() || conflict || (ready && payload.version < version)) return;
    if (!ready || payload.version !== version || payload.text !== baseText) {
      applyRemote(payload);
    } else {
      setStatus("已同步 · 任何人均可读写");
    }
  } catch {
    if (!ready) setStatus("加载失败，编辑暂时锁定；将自动重试");
    else if (!saving && !dirty() && !conflict)
      setStatus("连接暂不可用；当前内容仍保留");
  } finally {
    loading = false;
  }
}

sheet.addEventListener("input", () => {
  if (!ready) return;
  resizeSheet();
  scheduleSave();
});

document.getElementById("keep-editing").addEventListener("click", () => {
  if (!conflict) return;
  if (!window.confirm("确认已核对并合并需要保留的文字？保存将替换上方服务器版本。")) return;
  baseText = conflict.text;
  version = conflict.version;
  clearConflict();
  scheduleSave();
});

document.getElementById("load-remote").addEventListener("click", () => {
  if (!conflict || !window.confirm("确认丢弃本地编辑并加载服务器版本？")) return;
  const payload = conflict;
  clearConflict();
  applyRemote(payload);
  loadContent();
});

window.addEventListener("resize", resizeSheet);
window.addEventListener("online", () => {
  if (dirty()) saveContent();
  else loadContent();
});
window.addEventListener("beforeunload", (event) => {
  if (dirty() || saving || conflict) {
    event.preventDefault();
    event.returnValue = "";
  }
});

resizeSheet();
loadContent();
setInterval(() => {
  if (conflict) return;
  if (dirty()) saveContent();
  else loadContent();
}, POLL_MS);
