// node src/sims.test.mjs : le robot fait le tour de chaque piste sans perdre la ligne.
import assert from "node:assert";
import { PRESETS, smooth, follow, placeOn, distanceTo, blocked } from "./sims.js";

for (const [i, preset] of PRESETS.entries()) {
  const path = smooth(preset, 3), r = placeOn(path), visited = new Set();
  let lost = 0, worst = 0;
  for (let t = 0; t < 90; t += 1 / 60) {
    follow(r, path, 1 / 60);
    lost = Math.max(lost, r.lost);
    worst = Math.max(worst, distanceTo(path, r.x, r.y));
    preset.forEach((p, n) => { if (Math.hypot(p[0] - r.x, p[1] - r.y) < 60) visited.add(n); });
  }
  console.log(`piste ${i + 1} : ${visited.size}/${preset.length} points, écart max ${worst.toFixed(0)} px, perdu ${lost.toFixed(1)} s`);
  assert(lost < 1.5 && visited.size === preset.length, `piste ${i + 1}`);
}
assert(blocked(180, 90) && !blocked(270, 170));
console.log("ok");
