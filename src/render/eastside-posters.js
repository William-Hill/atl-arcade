// Trail-side anchors in Eastside metres. The park cue belongs up by
// Angier and Common Ground, above the basin and north of the skatepark.
// Only select from the already cleared beds and lamps.
const places = [
  { x: -109, z: -885, radius: 65, flower: "bloom1", paint: ponce },
  { x: 63, z: -493, radius: 67, flower: "bloom2", paint: fourthWard },
  { x: -152, z: 799, radius: 61, flower: "bloom0", paint: krog },
];

function placeIndex({ x, z }) {
  return places.findIndex(p => (x - p.x) ** 2 + (z - p.z) ** 2 <= p.radius ** 2);
}

export function posterTile(pole, index) {
  const place = placeIndex(pole);
  return place < 0 ? index % 4 : 4 + place;
}

export function localFlower(bed) {
  if (!bed.kind.startsWith("bloom")) return bed.kind;
  const place = places[placeIndex(bed)];
  // Keep alternate clumps mixed. The others pick up the poster accent.
  return place && !bed.kind.endsWith("b") ? place.flower : bed.kind;
}

// Original landmark silhouettes in the festival poster palette.
// Each drawing uses the same 256 by 512 design grid as the route posters.
const paper = "#fff4d7", ink = "#172440", amber = "#ffbf35", red = "#e54536";

function box(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function disc(c, color, x, y, radius) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fill();
}

function word(c, label, color, y, size) {
  c.fillStyle = color;
  c.textAlign = "center";
  c.font = "1000 " + size + "px Arial Black, sans-serif";
  c.fillText(label, 128, y, 226);
}

function ponce(c) {
  box(c, amber, 0, 0, 256, 512);
  word(c, "PONCE", ink, 112, 102);
  disc(c, paper, 128, 283, 108);
  // The finial, copper cap and arched windows above the brick wings.
  box(c, ink, 123, 146, 10, 72);
  disc(c, ink, 128, 150, 10);
  c.fillStyle = "#176459";
  c.fill(new Path2D("M38 256 L84 203 H172 L218 256 Z"));
  box(c, ink, 35, 252, 186, 13);
  box(c, red, 50, 265, 156, 143);
  for (const x of [82, 128, 174]) {
    disc(c, ink, x, 308, 16);
    box(c, ink, x - 16, 308, 32, 48);
  }
  box(c, paper, 38, 365, 180, 13);
  box(c, red, 0, 393, 256, 119);
  for (let x = 7; x < 256; x += 42) box(c, ink, x, 412, 30, 100);
}

function fourthWard(c) {
  box(c, "#074c4b", 0, 0, 256, 512);
  word(c, "FOURTH", paper, 102, 106);
  word(c, "WARD", paper, 198, 107);
  disc(c, "#7552b8", 128, 346, 103);
  box(c, "#039a99", 0, 356, 256, 156);
  // Clear Creek Basin, with the arc of spray picked out against the sky.
  c.strokeStyle = paper;
  c.lineWidth = 16;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(128, 361);
    c.quadraticCurveTo(128 + side * 32, 224, 128 + side * 86, 320);
    c.stroke();
  }
  box(c, paper, 121, 231, 14, 139);
  for (const [x, y, w] of [[53, 386, 150], [19, 421, 90], [148, 421, 90], [90, 456, 80]]) {
    box(c, paper, x, y, w, 12);
  }
}

function krog(c) {
  box(c, ink, 0, 0, 256, 512);
  word(c, "KROG", paper, 125, 132);
  disc(c, "#ff7195", 128, 265, 104);
  c.fillStyle = paper;
  const roof = new Path2D("M0 271 L51 250 V203 L128 239 L205 203 V250 L256 271 V309 H0 Z");
  c.lineWidth = 20;
  c.strokeStyle = ink;
  c.stroke(roof);
  c.fill(roof);
  box(c, red, 0, 309, 256, 203);
  box(c, ink, 16, 333, 224, 179);
  // Five pendant lights below the black steel canopy.
  for (let i = 0; i < 5; i++) {
    const x = 44 + i * 42;
    const y = i % 2 === 0 ? 390 : 429;
    box(c, amber, x - 3, 333, 6, y - 333);
    disc(c, amber, x, y, 17);
  }
}

export function paintPlacePosters(c) {
  places.forEach(({ paint }, i) => {
    c.save();
    c.translate(i * 256, 256);
    c.scale(1, 0.5);
    c.beginPath();
    c.rect(0, 0, 256, 512);
    c.clip();
    paint(c);
    c.restore();
  });
}
