# web2PDF — Element to PDF

A Chrome extension that lets you pick any element on a web page with the mouse
and export **just that element** to PDF, preserving images, graphics, real
(selectable) text and the original CSS layout.

It uses Chrome's own print engine (Save as PDF), so fidelity is as high as it
gets — no rasterisation, no blurry text.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select this folder (`web2PDF`).
4. Pin the extension from the puzzle-piece menu for easy access.

## Use

1. Click the **web2PDF** toolbar icon.
2. Choose your options: orientation, background graphics on/off, scale.
3. Click **Pick element**.
4. Hover the page — the element under the cursor is outlined with its size.
5. Click the element you want. Press **Esc** to cancel.
6. Chrome's **Save as PDF** dialog opens. Pick a filename/location and save.

> Tip: keep "Background graphics" on so CSS background images and colored
> panels appear in the PDF. In Chrome's print dialog, also make sure
> **More settings → Background graphics** is enabled (the extension forces it
> for the selected element, but the dialog checkbox is the final say).

## How it works

- **Popup** (`popup.html/js`): the settings UI. Persists choices in
  `chrome.storage.local` and, on "Pick element", injects the picker into the
  active tab and hands it your settings.
- **Picker** (`picker.js/css`): a DevTools-style hover highlighter. On click it
  tags the chosen element (`.w2p-target`) and its ancestors (`.w2p-keep`),
  injects a generated `@media print` stylesheet that hides everything else and
  floats the target to the page's top-left, then calls `window.print()`.
- After the dialog closes (`afterprint`), all injected classes and styles are
  removed so the page is left untouched.

## Known limitations

- **Cross-origin iframes** can't be captured (the browser blocks access to
  their DOM). Same-origin iframe content works.
- Very tall pages may produce a trailing blank page in some layouts; adjust the
  scale or margins in Chrome's dialog if that happens.
- Browser-internal pages (`chrome://`, the Web Store) can't be scripted, so the
  picker won't run there.

## Manual test checklist

- [ ] Article with inline images → images present, text selectable.
- [ ] Page with CSS background graphics → backgrounds render (backgrounds on).
- [ ] A card deep inside a complex layout → siblings excluded, target at top.
- [ ] Page with a fixed header → header doesn't overlap the output.
- [ ] `Esc` cancels the picker; page cursor returns to normal.
- [ ] Settings persist after reopening the popup.
- [ ] Page looks identical after the print dialog closes (no leftover styles).
