// Five columns per glyph, low bit at the top. No system fonts required
// in the serverless runtime. Only level labels, digits and PTS are used.
const glyphs = {
  " ": "0000000000", A: "7e1111117e", B: "7f49494936", C: "3e41414122",
  D: "7f4141221c", E: "7f49494941", I: "41417f4141", L: "7f40404040",
  F: "7f09090901", K: "7f08142241",
  N: "7f0204087f", P: "7f09090906", R: "7f09192946", S: "2649494932",
  T: "01017f0101", Z: "6151494543",
  0: "3e4141413e", 1: "00427f4000", 2: "6251494946", 3: "2241494936",
  4: "1814127f10", 5: "2745454539", 6: "3e49494932", 7: "0101710907",
  8: "3649494936", 9: "264949493e",
};

function lettering(text, y, size, color) {
  let path = "";
  let x = 0;
  for (const char of text.toUpperCase()) {
    for (const column of glyphs[char].match(/../g)) {
      for (let row = 0; row < 7; row++) {
        if (parseInt(column, 16) & (1 << row)) path += `M${x} ${row}h1v1h-1z`;
      }
      x++;
    }
    x++;
  }
  return `<path transform="translate(54 ${y}) scale(${size})" fill="${color}" d="${path}"/>`;
}

export function banner(name, score) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <path fill="#10162b" fill-opacity=".94" d="M0 392H706L636 630H0Z"/>
    <path fill="#ff9959" d="M0 392H706l-3 10H0Z"/>
    ${lettering(name, 434, 6, "#65efdb")}
    ${lettering(score + " PTS", 510, 7, "#fff6df")}
  </svg>`);
}
