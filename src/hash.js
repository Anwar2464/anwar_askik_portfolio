// Empreinte SHA-256 en direct : une lettre changée, et près de la moitié des 256 bits basculent.
const TINTS = ["#2f6bff", "#7b4dff", "#22b8d8", "#ff8a3d"];

const grid = (n) => Array.from({ length: n }, () => document.createElement("i"));

export function startHash(input, board, info) {
  // crypto.subtle n’existe qu’en HTTPS, en local ou sur localhost
  if (!globalThis.crypto?.subtle) { input.parentElement.hidden = true; board.hidden = true; return; }
  const cells = grid(256);
  cells.forEach((c, i) => c.style.setProperty("--c", TINTS[((i % 16) + (i >> 4)) >> 3 & 3]));
  board.append(...cells);
  let before = null, turn = 0, timer;
  async function update() {
    const mine = ++turn, digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.value)));
    if (mine !== turn) return; // une frappe plus récente est en cours
    const bits = cells.map((_, i) => (digest[i >> 3] >> (7 - (i & 7))) & 1);
    const changed = before ? bits.filter((b, i) => b !== before[i]).length : 0;
    cells.forEach((c, i) => { c.className = `${bits[i] ? "one" : ""} ${before && bits[i] !== before[i] ? "flip" : ""}`; });
    clearTimeout(timer);
    timer = setTimeout(() => cells.forEach((c) => c.classList.remove("flip")), 60);
    if (before) info.textContent = `${changed} bits sur 256 ont changé, soit ${Math.round((changed / 256) * 100)} %`;
    before = bits;
  }
  input.addEventListener("input", update);
  update();
}

// Sceau d’une certification : motif symétrique propre à son intitulé (hachage FNV-1a)
export function seal(text) {
  const el = document.createElement("span"), cells = grid(64);
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  el.className = "seal"; el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--c", TINTS[h % 3]);
  cells.forEach((c, i) => {
    const x = i % 8, col = x < 4 ? x : 7 - x, n = (i >> 3) * 4 + col;
    if ((Math.imul(h ^ (n * 2654435761), 1597334677) >>> 13) & 1) c.className = "one";
    if (n % 11 === h % 11 && c.className) c.style.background = TINTS[3];
    c.style.setProperty("--n", i);
  });
  el.append(...cells);
  return el;
}
