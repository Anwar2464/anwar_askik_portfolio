// Deux robots vus de dessus : un suiveur de ligne (capteurs + correction) et un robot télécommandé.
const W = 560, H = 400, TAU = Math.PI * 2;

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
let colors;
const readColors = () => { colors = { accent: css("--accent"), teal: css("--cyan"), line: css("--line") }; };

function setup(canvas, step) {
  const ctx = canvas.getContext("2d"), k = Math.min(devicePixelRatio || 1, 2);
  canvas.width = W * k; canvas.height = H * k;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.roundRect ??= ctx.rect; // anciens Safari : angles droits
  let raf = 0, last = 0, visible = false;
  const draw = (dt) => { ctx.clearRect(0, 0, W, H); grid(ctx); step(ctx, dt); };
  const loop = (now) => { raf = requestAnimationFrame(loop); draw(Math.min((now - (last || now)) / 1000, 0.04)); last = now; };
  const sim = {
    running: false,
    sync() { cancelAnimationFrame(raf); last = 0; if (sim.running && visible) raf = requestAnimationFrame(loop); else draw(0); },
    run() { if (!sim.running) { sim.running = true; sim.sync(); } },
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sim.sync(); }).observe(canvas);
  return sim;
}

function grid(ctx) {
  ctx.fillStyle = colors.line;
  for (let x = 20; x < W; x += 20) for (let y = 20; y < H; y += 20) ctx.fillRect(x, y, 1.5, 1.5);
}

function drawRobot(ctx, r, spin) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.a);
  ctx.fillStyle = "#1a2040";
  for (const x of [-11, 9]) for (const y of [-17, 11]) { ctx.beginPath(); ctx.roundRect(x - 5, y, 12, 6, 2); ctx.fill(); }
  ctx.fillStyle = "#6a76a8";
  for (const x of [-11, 9]) for (const y of [-17, 11]) ctx.fillRect(x - 4 + (((spin % 4) + 4) % 4), y, 1.5, 6);
  ctx.fillStyle = "#4d74ff";
  ctx.beginPath(); ctx.roundRect(-19, -12, 38, 24, 5); ctx.fill();
  ctx.fillStyle = "#1a2560";
  ctx.beginPath(); ctx.roundRect(-14, -8, 20, 16, 2); ctx.fill();
  ctx.fillStyle = "#070b22"; ctx.fillRect(-9, -3, 11, 5);
  ctx.fillStyle = "#e6ecff"; ctx.fillRect(13, -9, 6, 7); ctx.fillRect(13, 2, 6, 7);
  ctx.restore();
}

/* ---------- Suiveur de ligne ---------- */
export const PRESETS = [
  [[90, 180], [130, 80], [250, 70], [290, 170], [370, 220], [450, 130], [490, 220], [420, 300], [270, 290], [150, 290]],
  [[80, 100], [200, 60], [280, 180], [360, 300], [480, 260], [480, 110], [370, 70], [280, 180], [190, 300], [80, 250]],
  [[70, 180], [140, 70], [200, 190], [280, 70], [350, 190], [430, 70], [500, 190], [430, 300], [280, 280], [130, 300]],
];
// Lissage de Chaikin sur un tracé fermé
export function smooth(points, times) {
  let p = points;
  for (; times > 0; times--) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; });
  return p;
}
export function distanceTo(path, x, y) {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const [ax, ay] = path[i], [bx, by] = path[(i + 1) % path.length], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
export function placeOn(path) {
  const [a, b] = path;
  return { x: a[0], y: a[1], a: Math.atan2(b[1] - a[1], b[0] - a[0]), side: 1, lost: 0 };
}
// Un pas de simulation : deux capteurs lisent la ligne, l’écart corrige la direction.
export function follow(r, path, dt) {
  const read = (side) => {
    const x = r.x + Math.cos(r.a) * 20 - Math.sin(r.a) * 8 * side, y = r.y + Math.sin(r.a) * 20 + Math.cos(r.a) * 8 * side;
    return { x, y, dark: Math.max(0, 1 - distanceTo(path, x, y) / 16) };
  };
  const left = read(-1), right = read(1), error = right.dark - left.dark, seen = left.dark + right.dark > 0.02;
  if (Math.abs(error) > 0.05) r.side = Math.sign(error);
  r.lost = seen ? 0 : r.lost + dt;
  r.a += (seen ? error * 7 : r.side * 3.6) * dt;
  const v = (seen ? 78 - Math.abs(error) * 34 : 22) * dt;
  r.x += Math.cos(r.a) * v;
  r.y += Math.sin(r.a) * v;
  if (r.lost > 3) Object.assign(r, placeOn(path));
  return { left, right, v };
}

function lineSim(canvas, button, autoplay) {
  let preset = 0, path = smooth(PRESETS[0], 3), robot = placeOn(path), stroke = null, spin = 0;
  const sim = setup(canvas, (ctx, dt) => {
    const pts = stroke || path;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (!stroke) ctx.closePath();
    ctx.lineWidth = 7; ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = colors.accent;
    ctx.stroke();
    if (stroke) return;
    const { left, right, v } = follow(robot, path, dt);
    spin += v;
    drawRobot(ctx, robot, spin);
    for (const s of [left, right]) {
      ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU);
      ctx.fillStyle = s.dark > 0.3 ? "#fff" : colors.teal; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#070b22"; ctx.stroke();
    }
  });
  const use = (p) => { path = p; robot = placeOn(p); stroke = null; sim.run(); };
  const at = (e) => [Math.max(24, Math.min(W - 24, (e.offsetX / canvas.clientWidth) * W)), Math.max(24, Math.min(H - 24, (e.offsetY / canvas.clientHeight) * H))];
  canvas.addEventListener("pointerdown", (e) => { if (e.button) return; canvas.setPointerCapture(e.pointerId); stroke = [at(e)]; sim.run(); });
  canvas.addEventListener("pointermove", (e) => {
    if (!stroke) return;
    const p = at(e), q = stroke[stroke.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 8) stroke.push(p);
  });
  // Un tracé trop court (simple clic, début de défilement tactile) rend la piste précédente
  const end = () => { if (stroke) { if (stroke.length > 14) use(smooth(stroke, 2)); else stroke = null; } };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  button.addEventListener("click", () => use(smooth(PRESETS[(preset = (preset + 1) % PRESETS.length)], 3)));
  if (autoplay) sim.run();
  return sim;
}

/* ---------- Robot télécommandé ---------- */
const BLOCKS = [[150, 70, 70, 50], [350, 210, 90, 46], [400, 60, 44, 70], [110, 240, 56, 56]];
const R = 21;
export const blocked = (x, y, pad = R) => x < pad || y < pad || x > W - pad || y > H - pad || BLOCKS.some(([a, b, w, h]) => x > a - pad && x < a + w + pad && y > b - pad && y < b + h + pad);

function remoteSim(canvas, pad, status) {
  const keys = {}, robot = { x: 270, y: 170, a: -0.5 };
  let spin = 0, ping = 0;
  const say = (text) => { if (status.textContent !== text) status.textContent = text; };
  const sim = setup(canvas, (ctx, dt) => {
    const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), go = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    robot.a += turn * 2.6 * dt;
    // Télémètre : distance libre devant le robot
    let free = 20;
    while (free < 120 && !blocked(robot.x + Math.cos(robot.a) * free, robot.y + Math.sin(robot.a) * free, 1)) free += 4;
    const v = go * 95 * dt, nx = robot.x + Math.cos(robot.a) * v, ny = robot.y + Math.sin(robot.a) * v;
    const stop = go && (blocked(nx, ny) || (go > 0 && free < 30));
    if (go && !stop) { robot.x = nx; robot.y = ny; spin += v; }
    if (dt) say(stop ? "Obstacle détecté, arrêt" : go > 0 ? "Avance" : go < 0 ? "Recule" : turn ? "Tourne" : "Prêt");

    ctx.fillStyle = colors.line;
    BLOCKS.forEach(([x, y, w, h]) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill(); });
    ping = (ping + dt * 0.9) % 1;
    ctx.lineWidth = 2; ctx.strokeStyle = free < 46 ? colors.accent : colors.teal;
    for (let i = 0; i < 3; i++) {
      const p = (ping + i / 3) % 1, r = 24 + p * (free - 20);
      ctx.globalAlpha = 1 - p;
      ctx.beginPath(); ctx.arc(robot.x, robot.y, r, robot.a - 0.4, robot.a + 0.4); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    drawRobot(ctx, robot, spin);
  });
  const press = (dir, on) => {
    keys[dir] = on;
    pad.querySelector(`[data-drive="${dir}"]`).classList.toggle("on", on);
    if (on) sim.run();
  };
  const ARROWS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
  pad.querySelectorAll("button").forEach((b) => {
    const dir = b.dataset.drive;
    b.addEventListener("pointerdown", (e) => { b.setPointerCapture(e.pointerId); press(dir, true); });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(type, () => press(dir, false));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    // Clavier et lecteurs d’écran : une impulsion par activation
    b.addEventListener("click", (e) => { if (!e.detail) { press(dir, true); setTimeout(press, 350, dir, false); } });
  });
  pad.addEventListener("keydown", (e) => { if (ARROWS[e.key]) { e.preventDefault(); press(ARROWS[e.key], true); } });
  pad.addEventListener("keyup", (e) => { if (ARROWS[e.key]) press(ARROWS[e.key], false); });
  pad.addEventListener("focusout", () => Object.keys(keys).forEach((dir) => press(dir, false)));
  return sim;
}

export function startSims(reduced) {
  readColors();
  const $ = (id) => document.getElementById(id);
  const sims = [lineSim($("sim-line"), $("sim-next"), !reduced), remoteSim($("sim-bt"), document.querySelector(".pad"), $("bt-status"))];
  if (!reduced) sims[1].run();
  return { refresh() { readColors(); sims.forEach((s) => s.sync()); } };
}
