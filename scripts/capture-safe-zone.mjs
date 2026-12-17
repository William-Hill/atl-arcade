import { introLayout } from "../src/ui/intro-layout.js";

// Opt-in review guide for a fixed Playwright capture viewport. Keep it
// outside the game body, whose children are hidden in capture mode.
export async function showSafeZone(page) {
  const { width, height } = page.viewportSize();
  const layout = introLayout(width, height);
  if (!layout) return null;
  await page.evaluate(({ top, bottom, right }) => {
    const guide = document.createElement("div");
    guide.id = "capture-safe-zone";
    guide.setAttribute("aria-hidden", "true");
    Object.assign(guide.style, {
      position: "fixed", pointerEvents: "none", zIndex: "9999",
      top: top + "px", left: "0", width: right + "px", height: bottom - top + "px",
      outline: "2px dashed #56ffcd", boxShadow: "0 0 0 100vmax rgba(17,12,41,0.42)",
    });
    document.documentElement.appendChild(guide);
  }, layout.safe);
  return layout.safe;
}
