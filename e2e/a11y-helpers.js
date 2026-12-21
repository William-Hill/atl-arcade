import AxeBuilder from "@axe-core/playwright";

// Helpers of the accessibility specs (#259, #302).

// WCAG 2.1 level A and AA rules of axe-core.
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Runs axe-core on the page. Returns the violations as short records.
// `include` limits the scan to one part of the page (a CSS selector).
export async function axeScan(page, { include = null } = {}) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  const result = await builder.analyze();
  const brief = (list) => list.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.join(" ")) }));
  return { violations: brief(result.violations), incomplete: brief(result.incomplete), passes: result.passes.length };
}

// Waits until the page shows its current state, before a test stops the
// render (window.__atl.renderPaused) and measures a screen (#714):
// 1. The game draws 2 more frames. Each view (the teach card, the banner,
//    the results screen, the load screen) reads the game state one time in
//    each drawn frame. A hold in the task that first sees a new state keeps
//    the view of the frame before: for example the teach card stays under
//    the results screen, and axe-core reports its contrast.
// 2. No CSS transition and no CSS animation with an end is in progress (the
//    fade of the load screen, the entry of the teach card). An animation
//    with no end (the title pulse, the foil) does not count.
// 3. A load screen that started to go away is out of the page (it goes out
//    0.4 s after its fade starts, src/ui/loader.js).
// With a software renderer a frame is slow, so each read of a test came
// after these steps. With a hardware GPU it did not. When the render is
// stopped already, or the page has no game, step 1 is not applicable.
export async function settle(page, { frames = 2, timeout = 60000 } = {}) {
  // A page with no game (the text page) has no frames.
  const from = await page.evaluate(() => (!window.__atl || window.__atl.renderPaused ? null : window.__atl.frames));
  if (from !== null) await page.waitForFunction((f) => window.__atl.frames >= f, from + frames, { timeout });
  await page.waitForFunction(
    () => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity) && document.querySelector("#loader")?.dataset.hidden !== "1",
    null,
    { timeout },
  );
}

// The violations that the ticket does not allow: serious and critical.
export const blocking = (scan) => scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical");

// The text contrast of the page, measured in the browser (axe-core cannot
// measure text over the 3D view or over a translucent panel; it reports
// those as "incomplete").
//
// For each element that holds text, the function finds the layers under the
// middle of the text (document.elementsFromPoint) and blends them. Under
// the last layer is the 3D view, a map canvas or a picture, which can have
// any color. So the function computes the contrast twice, over black and
// over white, and keeps the lower value: the contrast "over any scene". When
// the text luminance lies between the 2 results, a scene exists that hides
// the text, and the contrast is 1. A text shadow does not count.
//
// Not measured: text that a canvas draws (map labels), pictures, a disabled
// control (WCAG 1.4.3 excepts it), text behind another layer (a backdrop;
// the function returns that text in `behind`), and text that a scroll box
// clips at this scroll position (in `clipped`).
export async function contrastReport(page, { root = "body" } = {}) {
  return page.evaluate((rootSel) => {
    const parse = (s) => {
      const m = /rgba?\(([^)]+)\)/.exec(s || "");
      if (!m) return null;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
    const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const opacityOf = (el) => {
      let o = 1;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      return o;
    };
    // The colors of a layer: the stops of its gradients, from the top one
    // down, and its background color. A gradient with only opaque stops
    // hides what is under it (the paper of a foil story card is a plain
    // gradient over the foil gradient), so the list stops there.
    const layerColors = (el, pseudo = null) => {
      const cs = getComputedStyle(el, pseudo);
      const img = cs.backgroundImage;
      if (img && /url\(/.test(img)) return { colors: [], picture: true, opaque: false };
      const out = [];
      if (img && img !== "none") {
        for (const part of img.split(/,\s*(?=(?:repeating-)?(?:linear|radial|conic)-gradient\()/)) {
          const stops = [...part.matchAll(/rgba?\([^)]+\)/g)].map((m) => parse(m[0]));
          out.push(...stops);
          if (stops.length && stops.every((c) => c.a >= 0.999)) return { colors: out.filter((c) => c.a > 0), picture: false, opaque: true };
        }
      }
      const bg = parse(cs.backgroundColor);
      if (bg && bg.a > 0) out.push(bg);
      return { colors: out.filter((c) => c && c.a > 0), picture: false, opaque: Boolean(bg && bg.a >= 0.999) };
    };
    const SCENE = new Set(["CANVAS", "IMG", "VIDEO", "SVG", "PICTURE"]);

    // elementsFromPoint leaves out an element with pointer-events: none.
    const force = document.createElement("style");
    force.textContent = "*, *::before, *::after { pointer-events: auto !important; }";
    document.head.appendChild(force);

    const rows = [];
    const behind = [];
    const clipped = [];
    const seen = new Set();
    const walker = document.createTreeWalker(document.querySelector(rootSel) ?? document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue.replace(/\s+/g, " ").trim();
      const el = node.parentElement;
      if (!text || !el || seen.has(el)) continue;
      if (el.closest("script, style, noscript, [hidden], select, option")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) continue;
      const cs = getComputedStyle(el);
      if (Number.parseFloat(cs.fontSize) === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = [...range.getClientRects()].find((r) => r.width > 1 && r.height > 1);
      if (!box) continue;
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      seen.add(el);
      const id = el.id ? `#${el.id}` : `${el.closest("[id]") ? `#${el.closest("[id]").id} ` : ""}${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).join(".")}` : ""}`;
      // A disabled control and its label: WCAG 1.4.3 excepts them.
      const control = el.closest("button, label, fieldset");
      if (control && (control.disabled || control.querySelector?.("input:disabled, select:disabled") || el.closest(".is-off"))) continue;

      const stack = document.elementsFromPoint(x, y);
      const at = stack.findIndex((n) => n === el || el.contains(n));
      // The text is not at this point: a scroll box clips it. A reader
      // scrolls to it, and then the same layers are under it.
      if (at < 0 && stack.some((n) => n.contains(el))) {
        clipped.push({ id, text: text.slice(0, 40) });
        continue;
      }
      // A layer over the text that is not its own content: the text is
      // behind a backdrop or a panel.
      const cover = stack.slice(0, Math.max(at, 0)).find((n) => !n.contains(el) && !el.contains(n));
      if (at < 0 || cover) {
        behind.push({ id, text: text.slice(0, 40) });
        continue;
      }
      // The layers from the text down, with the backdrop of a modal dialog.
      const layers = [];
      let scene = true;
      for (const n of stack.slice(at)) {
        if (SCENE.has(n.tagName.toUpperCase())) break;
        const { colors, picture, opaque } = layerColors(n);
        if (picture) break;
        const o = opacityOf(n);
        if (colors.length) layers.push(colors.map((c) => ({ ...c, a: c.a * o })));
        if (opaque && o >= 0.999) {
          scene = false;
          break;
        }
        if (n.tagName === "DIALOG" && n.matches(":modal")) {
          const back = layerColors(n, "::backdrop").colors;
          if (back.length) layers.push(back);
        }
      }
      const fg0 = parse(cs.color);
      if (!fg0) continue;
      const fg = { ...fg0, a: fg0.a * opacityOf(el) };
      // One result per choice of gradient stop and per scene color.
      let worst = Infinity;
      const bases = scene ? [{ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }] : [{ r: 0, g: 0, b: 0, a: 1 }];
      const pick = (i, under, sink) => {
        if (i < 0) return sink(under);
        for (const c of layers[i]) pick(i - 1, over(c, under), sink);
      };
      const sides = [];
      for (const base of bases) {
        pick(layers.length - 1, base, (bg) => {
          const t = lum(over(fg, bg));
          const b = lum(bg);
          sides.push(t - b);
          worst = Math.min(worst, ratio(t, b));
        });
      }
      if (sides.some((d) => d > 0) && sides.some((d) => d < 0)) worst = 1;
      const size = Number.parseFloat(cs.fontSize);
      const weight = Number(cs.fontWeight) || 400;
      rows.push({ id, text: text.slice(0, 40), ratio: worst, size, weight, large: size >= 24 || (size >= 18.66 && weight >= 700), scene, color: cs.color });
    }
    force.remove();
    return { rows, behind, clipped };
  }, root);
}

// Waits until the screen under `root` holds still, so contrastReport() can
// measure its text (#751). 2 layers of the game hide a screen for a moment:
// - The load screen (#loader, z-index 50) stays over the start screen for
//   0.4 s while it fades. contrastReport() then puts each text in `behind`.
// - The results card has an opacity of 0 while the round end callout plays
//   (body.callout-end, src/ui/callouts.css), then fades in. contrastReport()
//   does not measure a text with an opacity of 0.
// The function also waits for the end of each opacity transition in `root`:
// a text that fades has a part opacity, and the contrast is then too low.
export async function settled(page, root = "body", { timeout = 30000 } = {}) {
  await page.waitForFunction(
    (sel) => {
      if (document.getElementById("loader")) return false;
      if (document.body.classList.contains("callout-end")) return false;
      const el = document.querySelector(sel);
      if (!el) return false;
      return !el.getAnimations({ subtree: true }).some((a) => a.transitionProperty === "opacity" && a.playState !== "finished");
    },
    root,
    { timeout },
  );
}

// The texts under `min`:1 (the default is 4.5, the WCAG AA level of normal
// text; this project uses it for large text too, #302).
export const lowContrast = (report, min = 4.5) => report.rows.filter((r) => r.ratio < min).map((r) => `${r.id} "${r.text}" ${Math.floor(r.ratio * 100) / 100}:1`);

// The focus ring of the active element: its outline, as the browser draws
// it. `visible` needs a solid outline of 2 px or more that is not clear.
export async function focusRing(page) {
  return page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body) return { id: "body", visible: false };
    const cs = getComputedStyle(el);
    const width = Number.parseFloat(cs.outlineWidth) || 0;
    const clear = /rgba\([^)]*,\s*0\)$/.test(cs.outlineColor) || cs.outlineColor === "transparent";
    const r = el.getBoundingClientRect();
    // One number for each element, so 2 links with the same text differ.
    const ids = (window.__a11yFocusIds ??= new WeakMap());
    if (!ids.has(el)) ids.set(el, (window.__a11yFocusCount = (window.__a11yFocusCount ?? 0) + 1));
    return {
      uid: ids.get(el),
      id: el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : ""}`,
      tag: el.tagName.toLowerCase(),
      text: (el.getAttribute("aria-label") || el.textContent || el.value || "").trim().slice(0, 40),
      outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`,
      visible: cs.outlineStyle !== "none" && width >= 2 && !clear && r.width > 0 && r.height > 0,
      inView: r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth,
    };
  });
}

// The CSS animations and transitions that run now and that move or fade for
// more than a moment (for the reduced motion check).
export async function runningMotion(page) {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && (a.effect?.getComputedTiming().activeDuration ?? 0) > 200)
      .map((a) => `${a.animationName ?? a.transitionProperty ?? "animation"} on ${a.effect?.target?.id ? `#${a.effect.target.id}` : a.effect?.target?.className ?? "?"}`),
  );
}
