import sharp from "sharp";
import { runLink, SITE } from "../src/run-link.js";
import { banner } from "../server/banner.js";

const card = "/share/skate-atl-card-1200x630.jpg";
const description = "Skate real Atlanta neighborhoods in your browser. Play free.";

export default async function handler(req, res) {
  const params = new URLSearchParams(req.url.split("?").slice(1).join("?"));
  const image = params.get("image") === "1";
  const level = params.get("level");
  const raw = params.get("score");
  const run = params.size === (image ? 3 : 2) && /^(0|[1-9]\d{0,8})$/.test(raw)
    ? runLink(level, Number(raw)) : null;
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (image) {
    if (run) {
      try {
        const jpeg = await sharp(process.cwd() + "/public" + card)
          .composite([{ input: banner(run.name, raw), left: 0, top: 0 }])
          .jpeg({ quality: 90 }).toBuffer();
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Cache-Control", "public, max-age=86400");
        return res.end(jpeg);
      } catch {
        // Keep the original card available if composition fails.
      }
    }
    res.writeHead(302, { Location: card });
    return res.end();
  }

  const title = run ? `${Number(raw).toLocaleString("en-US")} points on ${run.name} · Skate ATL` : "Skate ATL";
  const url = run ? run.url.replaceAll("&", "&amp;") : SITE + "/";
  const art = run ? url + "&amp;image=1" : SITE + card;
  const play = !run ? "/" : level === "rink" ? "/?level=rink&amp;rink=1" : "/?level=" + level;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${art}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${title}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${art}">
<meta name="twitter:image:alt" content="${title}">
<style>body{background:#121626;color:white;text-align:center;font:1rem system-ui;margin:5vh auto;width:min(94%,800px)}img{width:100%;border-radius:16px}a{display:inline-block;background:#ffbc69;color:#121626;padding:1em 2em;border-radius:2em;font-weight:bold}</style>
</head><body><main><img src="${run ? art.slice(SITE.length) : card}" alt="${title}">
<h1>${title}</h1><a href="${play}">Play Skate ATL</a></main></body></html>`);
}
