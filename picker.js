"use strict";

// Guard so repeated injections (one per popup click) don't stack listeners.
(() => {
  if (window.__w2pLoaded) return;
  window.__w2pLoaded = true;

  const KEEP_CLASS = "w2p-keep";
  const TARGET_CLASS = "w2p-target";
  const PRINT_STYLE_ID = "w2p-print-style";

  let armed = false;
  let settings = { orientation: "portrait", background: true, scale: 100 };
  let hovered = null;
  let overlay, tooltip, hint;

  // ---- Pure helper: build the @media print CSS from the chosen settings ----
  function generatePrintCSS(s) {
    const orientation = s.orientation === "landscape" ? "landscape" : "portrait";
    const scale = Math.min(200, Math.max(10, Number(s.scale) || 100)) / 100;

    const backgrounds = s.background
      ? `.${TARGET_CLASS}, .${TARGET_CLASS} * {
           -webkit-print-color-adjust: exact !important;
           print-color-adjust: exact !important;
         }`
      : "";

    return `@media print {
      @page { size: ${orientation}; }

      html, body {
        height: auto !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #fff !important;
        overflow: visible !important;
      }

      /* Hide everything, then reveal only the picked subtree. */
      body * { visibility: hidden !important; }
      .${TARGET_CLASS}, .${TARGET_CLASS} * { visibility: visible !important; }

      /* Neutralise ancestor positioning/clipping so the target can sit at
         the page's top-left corner. */
      .${KEEP_CLASS} {
        position: static !important;
        transform: none !important;
        overflow: visible !important;
        height: auto !important;
        max-height: none !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
      }

      .${TARGET_CLASS} {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        width: 100% !important;
        max-width: 100% !important;
        height: auto !important;
        max-height: none !important;
        min-height: 0 !important;
        margin: 0 !important;
        overflow: visible !important;
        /* Scale with zoom, not transform: transform forces the whole subtree to
           be rasterised in the PDF (non-selectable text); zoom keeps it vector. */
        zoom: ${scale} !important;
        box-sizing: border-box !important;
      }

      /* Un-clip nested scroll containers, force-render deferred/virtualised
         content, and strip the CSS properties that make Chrome rasterise a
         subtree into an image (transform / filter / blend / mask / will-change)
         so text stays real, selectable text in the PDF. */
      .${TARGET_CLASS}, .${TARGET_CLASS} * {
        overflow: visible !important;
        max-height: none !important;
        content-visibility: visible !important;
        contain: none !important;
        contain-intrinsic-size: auto !important;
        transform: none !important;
        -webkit-transform: none !important;
        isolation: auto !important;
        filter: none !important;
        -webkit-filter: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        mix-blend-mode: normal !important;
        mask: none !important;
        -webkit-mask: none !important;
        clip-path: none !important;
        will-change: auto !important;
        perspective: none !important;
      }

      ${backgrounds}
    }`;
  }

  // ---- Pure helper: collect the ancestor chain to tag as "keep" ----
  function ancestorsOf(el) {
    const chain = [];
    let node = el.parentElement;
    while (node && node !== document.documentElement) {
      chain.push(node);
      node = node.parentElement;
    }
    return chain;
  }

  // ---- Picker UI ----
  function buildUI() {
    overlay = document.createElement("div");
    overlay.id = "w2p-overlay";
    tooltip = document.createElement("div");
    tooltip.id = "w2p-tooltip";
    hint = document.createElement("div");
    hint.id = "w2p-hint";
    hint.textContent = "Click the element to export — Esc to cancel";
    document.documentElement.append(overlay, tooltip, hint);
  }

  function teardownUI() {
    overlay?.remove();
    tooltip?.remove();
    hint?.remove();
    overlay = tooltip = hint = null;
  }

  function positionOverlay(el) {
    const r = el.getBoundingClientRect();
    overlay.style.display = "block";
    overlay.style.left = r.left + "px";
    overlay.style.top = r.top + "px";
    overlay.style.width = r.width + "px";
    overlay.style.height = r.height + "px";

    const tag = el.tagName.toLowerCase();
    const cls = el.classList.length ? "." + [...el.classList].slice(0, 2).join(".") : "";
    tooltip.textContent = `${tag}${cls} · ${Math.round(r.width)}×${Math.round(r.height)}`;
    tooltip.style.display = "block";
    // Place tooltip just above the box, flipping below if near the top.
    const ty = r.top > 24 ? r.top - 22 : r.bottom + 4;
    tooltip.style.left = Math.max(4, r.left) + "px";
    tooltip.style.top = ty + "px";
  }

  function onMouseMove(e) {
    if (!armed) return;
    const el = e.target;
    if (!el || el === overlay || el === tooltip || el === hint) return;
    hovered = el;
    positionOverlay(el);
  }

  function onClick(e) {
    if (!armed) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const el = hovered || e.target;
    disarm();
    exportElement(el);
  }

  function onKeyDown(e) {
    if (!armed) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      disarm();
    }
  }

  function arm(s) {
    settings = { ...settings, ...s };
    if (armed) return;
    armed = true;
    hovered = null;
    document.documentElement.classList.add("w2p-armed");
    buildUI();
    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
  }

  function disarm() {
    armed = false;
    document.documentElement.classList.remove("w2p-armed");
    teardownUI();
    document.removeEventListener("mousemove", onMouseMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Collect the scrollable containers around/inside the target plus the window,
  // so we can walk them top-to-bottom and force lazy/deferred content to render.
  function collectScrollers(el) {
    const scrollers = new Set();
    // Scrollable ancestors.
    let node = el;
    while (node && node !== document.documentElement) {
      const st = getComputedStyle(node);
      if (/(auto|scroll|overlay)/.test(st.overflowY) && node.scrollHeight > node.clientHeight + 4) {
        scrollers.add(node);
      }
      node = node.parentElement;
    }
    // Scrollable descendants inside the target.
    for (const child of el.querySelectorAll("*")) {
      if (child.scrollHeight > child.clientHeight + 4) {
        const st = getComputedStyle(child);
        if (/(auto|scroll|overlay)/.test(st.overflowY)) scrollers.add(child);
      }
    }
    return [...scrollers];
  }

  // Scroll everything through its full height (and back) to trigger
  // content-visibility rendering and lazy image loading.
  async function forceRender(el) {
    const scrollers = collectScrollers(el);
    const savedWin = window.scrollY;
    const saved = scrollers.map((s) => s.scrollTop);

    for (const s of scrollers) {
      const step = Math.max(200, s.clientHeight * 0.85);
      for (let y = 0; y <= s.scrollHeight; y += step) {
        s.scrollTop = y;
        await sleep(20);
      }
    }
    // Also walk the window in case the page itself is the scroller.
    const winStep = Math.max(200, window.innerHeight * 0.85);
    for (let y = 0; y <= document.documentElement.scrollHeight; y += winStep) {
      window.scrollTo(0, y);
      await sleep(20);
    }

    // Let newly-loaded images settle.
    await sleep(350);
    try {
      await Promise.race([
        Promise.all(
          [...el.querySelectorAll("img")]
            .filter((img) => !img.complete)
            .map((img) => img.decode().catch(() => {}))
        ),
        sleep(2500),
      ]);
    } catch {}

    // Restore scroll positions.
    scrollers.forEach((s, i) => (s.scrollTop = saved[i]));
    window.scrollTo(0, savedWin);
  }

  function showPreparing() {
    const t = document.createElement("div");
    t.id = "w2p-hint";
    t.textContent = "Preparing PDF — loading full content…";
    document.documentElement.appendChild(t);
    return () => t.remove();
  }

  // ---- Export flow ----
  async function exportElement(el) {
    if (!el) return;

    // Force deferred/virtualised content and lazy images to render first.
    const hidePreparing = showPreparing();
    await forceRender(el);
    hidePreparing();

    const tagged = ancestorsOf(el);
    for (const node of tagged) node.classList.add(KEEP_CLASS);
    el.classList.add(TARGET_CLASS);

    const style = document.createElement("style");
    style.id = PRINT_STYLE_ID;
    style.textContent = generatePrintCSS(settings);
    document.head.appendChild(style);

    const cleanup = () => {
      style.remove();
      el.classList.remove(TARGET_CLASS);
      for (const node of tagged) node.classList.remove(KEEP_CLASS);
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);

    // Give layout a tick to apply the print styles before opening the dialog.
    setTimeout(() => window.print(), 120);
    // Safety net in case afterprint never fires on this platform.
    setTimeout(() => { if (document.getElementById(PRINT_STYLE_ID)) cleanup(); }, 60000);
  }

  // ---- Messaging from the popup ----
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "w2p-arm") arm(msg.settings || {});
  });
})();
