// Portrait video framing (#464). Fractions of the full frame, using the
// deeper caption band and reserving a column for social player buttons.
export const VIDEO_INSETS = Object.freeze({ top: 0.14, bottom: 0.35, right: 0.16 });

// CSS pixels. Landscape and square keep the existing centered flex layout.
export function introLayout(width, height) {
  if (width >= height) return null;
  const safe = {
    top: height * VIDEO_INSETS.top,
    bottom: height * (1 - VIDEO_INSETS.bottom),
    right: width * (1 - VIDEO_INSETS.right),
  };
  // Center on the camera axis. Leave 3% beside the button column and
  // cap the height on wide portraits (skate-atl-logo.svg viewBox).
  const aspect = 889.08 / 259.82;
  const w = Math.min(2 * (safe.right - width / 2 - width * 0.03), height * 0.13 * aspect);
  const logo = { left: (width - w) / 2, top: safe.top + height * 0.04, width: w, height: w / aspect };
  return { safe, logo };
}
