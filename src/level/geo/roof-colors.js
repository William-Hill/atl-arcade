// Quantized NAIP samples are six-digit sRGB. The facade shaders in both
// looks consume linear vertex colors, including the pitched kit meshes.
function linear(rgb) {
  if (typeof rgb !== "string" || !/^[0-9a-f]{6}$/i.test(rgb)) return null;
  return rgb.match(/../g).map(channel => {
    const c = parseInt(channel, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

export function withRoofColors(level, table) {
  const offset = table?.registration?.offsetMeters;
  if (!Number.isFinite(offset) || offset < 0 || offset > 4 || !Array.isArray(table.palette) || !table.roofs) return level;
  const palette = table.palette.map(linear);
  const credit = "NAIP imagery provided by USDA Farm Service Agency";
  const attribution = level.attribution ?? "";
  return {
    ...level,
    attribution: attribution.includes(credit) ? attribution : [attribution, credit].filter(Boolean).join(". "),
    buildings: level.buildings.map(b => {
      const row = table.roofs[b.id];
      if (!Array.isArray(row)) return b;
      const [index, confidence] = row;
      if (!Number.isInteger(index) || !Number.isInteger(confidence)) return b;
      const measuredRoof = palette[index];
      return measuredRoof && confidence >= 25 && confidence <= 100 ? { ...b, measuredRoof } : b;
    }),
  };
}
