// Pairs the screenshots of two `transfer-shots.mjs` folders (#477).
//   npm i --no-save sharp@0.35.5
//   node scripts/zones/transfer-compare.mjs <before> <after> <out>
// For each station: one JPEG with before on the left and after on the right,
// and the difference of the two frames. The HUD rows are in the pictures but
// the numbers use the full frame.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const [before, after, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const rows = [];
for (const file of readdirSync(before).filter(name => name.endsWith(".png")).sort()) {
  const [a, b] = await Promise.all([before, after].map(folder => sharp(`${folder}/${file}`).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  const { width, height, channels } = a.info;
  let sum = 0;
  let squares = 0;
  let over = 0;
  for (let i = 0; i < a.data.length; i += channels) {
    let worst = 0;
    for (let c = 0; c < channels; c++) {
      const d = Math.abs(a.data[i + c] - b.data[i + c]);
      sum += d;
      squares += d * d;
      worst = Math.max(worst, d);
    }
    if (worst > 24) over += 1;
  }
  const count = a.data.length;
  const mse = squares / count;
  rows.push({
    station: Number(file.slice(0, 4)), file: file.replace(".png", ".jpg"),
    meanDifference: +(sum / count).toFixed(3), psnr: mse ? +(10 * Math.log10(255 * 255 / mse)).toFixed(2) : null,
    pixelsOver24: +(100 * over / (width * height)).toFixed(3),
  });
  const half = { width: width / 2, height: height / 2 };
  const [left, right] = await Promise.all([before, after].map(folder => sharp(`${folder}/${file}`).resize(half).toBuffer()));
  await sharp({ create: { width, height: height / 2, channels: 3, background: "#000" } })
    .composite([{ input: left, left: 0, top: 0 }, { input: right, left: width / 2, top: 0 }])
    .jpeg({ quality: 82 }).toFile(`${out}/${rows.at(-1).file}`);
  console.log(JSON.stringify(rows.at(-1)));
}
writeFileSync(`${out}/shots.json`, JSON.stringify(rows, null, 2) + "\n");
