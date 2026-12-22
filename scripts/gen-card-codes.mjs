// Generates the answer-card codebook: 5×5-bit patterns that are far apart from each other in
// every rotation (so a misread bit can't turn one card into another, or A into B).
// Run: node scripts/gen-card-codes.mjs  → paste into src/tools/cards/codes.ts
const N = 5;
const COUNT = 64;
const MIN_DIST = Number(process.argv[2] ?? 7);

function rot(code) {
  // rotate 90° clockwise: new[r][c] = old[N-1-c][r]
  let out = 0;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const bit = (code >> ((N - 1 - c) * N + r)) & 1;
      out |= bit << (r * N + c);
    }
  return out;
}
const pop = (x) => {
  let n = 0;
  while (x) {
    x &= x - 1;
    n++;
  }
  return n;
};
const rotations = (c) => {
  const r1 = rot(c),
    r2 = rot(r1),
    r3 = rot(r2);
  return [c, r1, r2, r3];
};

let seed = 20261222;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed;
};

const chosen = [];
let tries = 0;
while (chosen.length < COUNT && tries < 5_000_000) {
  tries++;
  const c = rand() & ((1 << 25) - 1);
  const ones = pop(c);
  if (ones < 9 || ones > 16) continue;
  const rs = rotations(c);
  // a card must not look like itself turned (else A and C could be confused)
  if (
    pop(rs[0] ^ rs[1]) < MIN_DIST ||
    pop(rs[0] ^ rs[2]) < MIN_DIST ||
    pop(rs[0] ^ rs[3]) < MIN_DIST
  )
    continue;
  if (chosen.some((o) => rotations(o).some((r) => pop(r ^ c) < MIN_DIST))) continue;
  chosen.push(c);
}
console.log(`// ${chosen.length} codes, min distance ${MIN_DIST}, ${tries} tries`);
console.log(JSON.stringify(chosen));
