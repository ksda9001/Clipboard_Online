const SAVE_DELAY_MS = 350;
const POLL_MS = 2500;

const sheet = document.getElementById("sheet");

let text = "";
let version = 0;
let dirty = false;
let applyingRemote = false;
let saveTimer = 0;

function resizeSheet() {
  sheet.style.height = "auto";
  sheet.style.height = `${Math.max(sheet.scrollHeight, window.innerHeight)}px`;
}

function scheduleSave() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveContent, SAVE_DELAY_MS);
}

async function saveContent() {
  try {
    const response = await fetch("/api/book", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, baseVersion: version }),
    });

    if (response.status === 409) {
      const payload = await response.json();
      if (dirty) {
        version = payload.version;
        await saveContent();
        return;
      }
      text = payload.text;
      version = payload.version;
      dirty = false;
      applyingRemote = true;
      sheet.value = text;
      applyingRemote = false;
      resizeSheet();
      return;
    }

    if (!response.ok) return;
    const payload = await response.json();
    version = payload.version;
    if (text === payload.text) dirty = false;
  } catch {
    // Keep local text and retry on the next edit or poll.
  }
}

async function loadContent() {
  try {
    const response = await fetch("/api/book", { cache: "no-store" });
    if (!response.ok) return;
    const payload = await response.json();
    if (dirty) return;
    if (payload.version >= version) {
      text = payload.text || "";
      version = payload.version || 0;
      applyingRemote = true;
      sheet.value = text;
      applyingRemote = false;
      resizeSheet();
    }
  } catch {
    // The page remains usable even if the first load fails.
  }
}

sheet.addEventListener("input", () => {
  if (applyingRemote) return;
  text = sheet.value;
  resizeSheet();
  scheduleSave();
});

document.addEventListener("click", () => {
  sheet.focus();
});

window.addEventListener("resize", resizeSheet);

sheet.focus();
resizeSheet();
loadContent();
setInterval(() => {
  if (dirty) saveContent();
  loadContent();
}, POLL_MS);
