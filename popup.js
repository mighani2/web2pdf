"use strict";

const DEFAULTS = { orientation: "portrait", background: true, scale: 100 };

const els = {
  orientation: document.getElementById("orientation"),
  background: document.getElementById("background"),
  scale: document.getElementById("scale"),
  pick: document.getElementById("pick"),
  status: document.getElementById("status"),
};

// Load persisted settings into the form.
chrome.storage.local.get("settings").then(({ settings }) => {
  const s = { ...DEFAULTS, ...(settings || {}) };
  els.orientation.value = s.orientation;
  els.background.checked = s.background;
  els.scale.value = s.scale;
});

function readSettings() {
  let scale = parseInt(els.scale.value, 10);
  if (!Number.isFinite(scale)) scale = 100;
  scale = Math.min(200, Math.max(10, scale));
  els.scale.value = scale;
  return {
    orientation: els.orientation.value === "landscape" ? "landscape" : "portrait",
    background: els.background.checked,
    scale,
  };
}

function saveSettings(settings) {
  return chrome.storage.local.set({ settings });
}

// Persist on any change so the popup remembers choices next time.
for (const el of [els.orientation, els.background, els.scale]) {
  el.addEventListener("change", () => saveSettings(readSettings()));
}

function showError(msg) {
  els.status.textContent = msg;
  els.status.style.display = "block";
}

els.pick.addEventListener("click", async () => {
  const settings = readSettings();
  await saveSettings(settings);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  // Guard against restricted pages where injection is not allowed.
  const url = tab.url || "";
  if (/^(chrome|edge|about|chrome-extension|https:\/\/chrome\.google\.com\/webstore)/.test(url)) {
    showError("This page can't be captured (browser or store page). Open a normal website and try again.");
    return;
  }

  try {
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["picker.css"] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["picker.js"] });
    await chrome.tabs.sendMessage(tab.id, { type: "w2p-arm", settings });
    window.close();
  } catch (err) {
    showError("Couldn't start the picker here: " + (err?.message || err));
  }
});
