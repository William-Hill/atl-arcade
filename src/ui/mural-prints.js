// The painted Eastside atlas uses 4 × 4 square cells. The original wall
// designs are 3:1 (assets/murals/provenance.json, scripts/assets/mural-atlas.mjs).
import { MURAL_ATLAS_URL, MURAL_ATLAS_SMALL_URL, MURAL_WORDS } from "../render/murals.js";

const PRINTS = [2, 14, 15]; // Skate ATL, Rink, Shine

// Only decode the full atlas for export on request. No new game textures.
async function downloadPrint(cell) {
  const atlas = new Image();
  atlas.src = MURAL_ATLAS_URL;
  await atlas.decode();
  const size = atlas.naturalWidth / 4;
  const canvas = document.createElement("canvas");
  canvas.width = size * 3;
  canvas.height = size;
  canvas.getContext("2d").drawImage(atlas, (cell % 4) * size, Math.floor(cell / 4) * size, size, size, 0, 0, canvas.width, canvas.height);
  const save = document.createElement("a");
  save.href = canvas.toDataURL("image/jpeg", 0.95);
  save.download = MURAL_WORDS[cell].toLowerCase().replaceAll(" ", "-") + "-mural.jpg";
  save.click();
}

export function renderPrints(root, { at, unlocked }) {
  const key = at.join("-") + ":" + unlocked;
  // Keep keyboard focus if the map refreshes without a new tier.
  if (root.dataset.tier === key) return;
  root.dataset.tier = key;
  root.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = "Mural prints";
  const hint = document.createElement("span");
  const status = unlocked === at.length ? "Set complete" : `Next at ${at[unlocked]} claims`;
  hint.textContent = status;
  title.append(hint);
  root.append(title);
  for (const cell of PRINTS.slice(0, unlocked)) {
    const button = document.createElement("button");
    button.type = "button";
    const preview = document.createElement("span");
    preview.style.backgroundImage = `url("${MURAL_ATLAS_SMALL_URL}")`;
    preview.style.backgroundPosition = `${(cell % 4) * 100 / 3}% ${Math.floor(cell / 4) * 100 / 3}%`;
    button.append(preview, "Download");
    button.setAttribute("aria-label", `Download ${MURAL_WORDS[cell]} mural print`);
    button.addEventListener("click", async () => {
      try {
        await downloadPrint(cell);
        hint.textContent = status;
      } catch {
        hint.textContent = "Download failed. Try again.";
      }
    });
    root.append(button);
  }
  if (unlocked) {
    const credit = document.createElement("small");
    credit.textContent = "Original murals by ATL Arcade";
    root.append(credit);
  }
}
