export const SITE = "https://skate-atl.vercel.app";
const names = { "beltline-eastside": "BeltLine Eastside", greybox: "Practice Plaza", rink: "Rink Finale" };

export function runLink(level, score) {
  if (typeof level !== "string" || !Object.hasOwn(names, level)) return null;
  if (!Number.isInteger(score) || score < 0 || score > 999999999) return null;
  return { name: names[level], url: SITE + "/api/run?level=" + level + "&score=" + score };
}
