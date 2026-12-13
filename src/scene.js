// Deux mondes dans un seul canvas :
//  - l’intro : l’escalier du parcours pousse marche après marche jusqu’à la scène, puis les lumières s’éteignent ;
//  - le fond : chaque section a son motif et ses couleurs, et leur frontière suit le défilement.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Fog, Group, HemisphereLight, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";

const { PI, sin, min, max, floor, random, hypot, exp } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const PALETTE = ["#2f6bff", "#7b4dff", "#22d3ee", "#ff8a3d"];
// Une ambiance par section, dans l’ordre de la page : fond, deux lumières, couleur du motif
const MOODS = {
  dark: [
    ["#060919", "#1b3fc4", "#5a2fc4", "#7fa4ff"], // Accueil : ruban de lumière
    ["#04101b", "#0a6288", "#1a3aa8", "#4fd8f0"], // Parcours : courbes de niveau
    ["#0a0722", "#4a2bb8", "#1f319c", "#a58cff"], // Compétences : réseau
    ["#130a16", "#a8481a", "#54208a", "#ffa565"], // Projets : circuit imprimé
    ["#031413", "#0a7666", "#173f92", "#5fe6c6"], // Certifications : guilloche de diplôme
    ["#0a0820", "#1b3fc4", "#a0461c", "#62dcf2"], // Contact : signal émis
  ],
  light: [
    ["#f1f4ff", "#9db9ff", "#cdbcff", "#2f5bff"],
    ["#edf8fc", "#9be3f2", "#b4c9ff", "#0c7f9f"],
    ["#f4f1ff", "#cbbaff", "#b3c5ff", "#6a45e8"],
    ["#fff5ee", "#ffcba6", "#e0c8ff", "#c75b1a"],
    ["#edfaf6", "#a3ead9", "#b9d1ff", "#0c8671"],
    ["#f3f3ff", "#a9c4ff", "#ffd2b0", "#0c7f9f"],
  ],
};
// Couleurs d’affichage directes : ces shaders écrivent dans l’espace de l’écran
const raw = (hex) => { const n = parseInt(hex.slice(1), 16); return new Vector3(n >> 16, (n >> 8) & 255, n & 255).divideScalar(255); };

// L’escalier du parcours, du pied des marches à la scène
const STEPS = 9, STEP_H = 0.2, STEP_D = 0.46, TOP = STEPS * STEP_H;
const MILESTONES = [[0, "Baccalauréat"], [2, "InnovXTech"], [4, "EMSI Tanger"], [6, "Stage, 2 mois"], [8, "Projets"]];
// Intro, en secondes : montée, extinction, message (dans app.js), arrivée du site
const CLIMB = 4.2, DARK = CLIMB + 0.7, FADE = DARK + 2, INTRO_END = FADE + 0.8;

window.startScene = async function startScene({ canvas, getProgress, getSeam, theme, reduced, intro, onDark, onIntroEnd }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  let dpr = min(devicePixelRatio || 1, 1.75);

  const net = buildNetwork(theme);
  const film = intro ? await buildFilm().catch((e) => { console.warn("Intro indisponible :", e.message); onIntroEnd(); return null; }) : null;
  let playing = !!film, fade = film ? 0 : 1; // fade : présence du fond réseau

  let W = 0, H = 0;
  function resize() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    net.resize(W, H, dpr);
  }

  /* ---------- Pointeur ---------- */
  const ptr = new Vector2();
  if (!reduced) addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") ptr.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }, { passive: true });

  /* ---------- Image ---------- */
  let time = 0, filmTime = 0, shown = false, dark = false;
  function endFilm() {
    if (!playing) return;
    playing = false;
    film.dispose();
    onIntroEnd();
  }
  function frame(dt) {
    time += dt;
    renderer.clear();
    if (playing) {
      filmTime += dt;
      film.update(filmTime, W, H, dpr);
      renderer.render(film.set, film.camera);
      fade = smooth(FADE, INTRO_END, filmTime);
      if (filmTime > DARK - 0.2 && !dark) { dark = true; onDark(); }
    } else fade = min(1, fade + dt * 2.5);
    if (fade > 0) { net.update(time, dt, getProgress(), getSeam(), ptr, fade, reduced); renderer.render(net.scene, net.camera); }
    if (playing && filmTime > INTRO_END) endFilm();
    if (!shown) { shown = true; canvas.classList.add("ready"); }
  }

  // Baisse la résolution si l’appareil ne suit pas. Seuil sous 28 images/s : un écran bridé à 30 reste net.
  let last = 0, sum = 0, count = 0, slow = 0, raf = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const ms = now - last;
    if (last && ms < 250 && time > 1.5) { sum += ms; count++; }
    if (count === 40) {
      slow = sum / count > 36 ? slow + 1 : 0;
      if (slow > 1 && dpr > 0.7) { slow = 0; dpr = max(0.7, dpr * 0.8); resize(); }
      sum = count = 0;
    }
    frame(last ? min(ms / 1000, 0.05) : 0);
    last = now;
  }
  const stop = () => cancelAnimationFrame(raf);
  const start = () => { stop(); last = 0; raf = requestAnimationFrame(loop); };

  resize();
  await Promise.all([renderer.compileAsync(net.scene, net.camera), film && renderer.compileAsync(film.set, film.camera)]);
  frame(0);
  addEventListener("resize", () => { resize(); if (reduced) frame(0); });
  if (reduced) addEventListener("scroll", () => frame(0), { passive: true });
  else {
    start();
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  }
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stop(); endFilm(); canvas.classList.remove("ready"); });
  canvas.addEventListener("webglcontextrestored", () => { canvas.classList.add("ready"); if (reduced) frame(0); else start(); });

  return { skipIntro: endFilm, setTheme(name) { net.setTheme(name); frame(0); } };
};

/* =====================================================================
   Fond : une ambiance par section
   ===================================================================== */
function buildNetwork(theme) {
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, 0.1, 60);
  const U = { time: { value: 0 }, fade: { value: 1 }, px: { value: 1 }, ptr: { value: new Vector2() }, res: { value: new Vector2(1, 1) }, light: { value: 0 }, flow: { value: 0 }, seam: { value: new Vector3(0, 0, -9) } };
  // seam : section du dessus, section du dessous, hauteur de leur frontière à l’écran (0 = bas, 1 = haut)
  const SEAM = `uniform vec3 seam; uniform vec2 res; uniform float time;
    float below(){ vec2 q = gl_FragCoord.xy / res; return smoothstep(-.2, .2, seam.z - q.y + .06 * sin(q.x * 5. + time * .3) + .03 * sin(q.x * 13. - time * .4)); }
    float presence(float id){ float k = below(); return (seam.x == id ? 1. - k : 0.) + (seam.y == id ? k : 0.); }`;

  const C = { mood: { value: [] } };
  const sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { ...U, ...C }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: "void main(){ gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `
      uniform float fade, flow, light; uniform vec2 ptr; uniform vec3 mood[24]; ${SEAM}
      float blob(vec2 p, vec2 o, float r){ float k = length(p - o) / r; return exp(-k * k * 2.2); }
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
      // Trait d’épaisseur constante à l’écran sur chaque valeur entière de f ; s’efface là où les traits se serrent trop
      float line(float f, float w){ float d = max(fwidth(f), 1e-5); return smoothstep(w + .8, w - .3, abs(fract(f - .5) - .5) / d) * smoothstep(.55, .15, d); }

      // Accueil : un ruban de fils de lumière qui se tord
      float ribbon(vec2 p, float w){
        float sum = 0.;
        for (float i = 0.; i < 2.; i++) {
          float x = p.x * (1.5 - i * .35) + i * 2.1, c = -.12 + i * .3 + .17 * sin(x * 1.7 + time * .13 + flow) + .07 * sin(x * 3.1 - time * .1);
          float s = .045 + .2 * abs(sin(x * 1.15 - time * .09 + i)), u = (p.y - c) / s;
          sum += line(u * 11., .35) * smoothstep(1., .2, abs(u)) * (1. - i * .45);
        }
        return sum;
      }
      // Parcours : les courbes de niveau d’un relief, une sur cinq plus marquée
      float contours(vec2 p, float w){
        vec2 q = p * 1.5 + vec2(time * .012, flow * 1.1);
        float h = (noise(q) + .45 * noise(q * 2.1 + 7.)) * 11. + time * .05;
        return line(h, .3) * .5 + line(h / 5., .7) * .75;
      }
      // Projets : pistes à 45 degrés, pastilles et courant qui circule
      float circuit(vec2 p, float w){
        vec2 q = p * 8.5 + vec2(0., flow * 2.5), c = floor(q), f = fract(q) - .5; float r = hash(c + 3.), e = fwidth(q.y), d;
        if (r < .36) d = min(abs(f.x + f.y - .5), abs(f.x + f.y + .5)) * .707;
        else if (r < .72) d = min(abs(f.x - f.y - .5), abs(f.x - f.y + .5)) * .707;
        else if (r < .9) d = abs(r < .81 ? f.x : f.y);
        else d = 9.;
        float pad = abs(length(f) - .17), o = smoothstep(e * 1.4, e * .3, d) * (r > .72 && r < .9 ? smoothstep(.16, .18, length(f)) : 1.);
        if (r > .72 && r < .9) o += smoothstep(e * 1.8, e * .5, pad);
        float run = fract(dot(c, vec2(.061, .093)) + (f.x + f.y) * .08 - time * .07);
        return o * (.42 + 1.3 * smoothstep(.16, 0., abs(run - .5)));
      }
      // Certifications : la rosace gravée des diplômes
      float rosette(vec2 p, float w){
        float o = 0.;
        for (float i = 0.; i < 2.; i++) {
          vec2 q = p - (i < .5 ? vec2(w * .8, .18) : vec2(-w * .85, -.4)); float r = length(q) * (1. + i * .35), a = atan(q.y, q.x) + time * .015;
          float m = smoothstep(.07, .12, r) * smoothstep(.62, .3, r);
          o += (line((r + .035 * sin(a * 14.)) * 24., .3) + line((r - .035 * sin(a * 14.)) * 24., .3) + line((r + .05 * sin(a * 7. + 1.)) * 12., .3) * .6) * m;
        }
        return o * .62;
      }
      // Contact : un signal émis vers l’extérieur
      float signal(vec2 p, float w){
        vec2 q = p - vec2(w * .75, -.3); float r = length(q), a = atan(q.y, q.x), wave = fract(r * 1.1 - time * .09);
        return line(r * 15., .35) * (.28 + 1.2 * smoothstep(.22, 0., abs(wave - .5))) * smoothstep(1.5, .2, r) * (.55 + .45 * sin(a * 3. + floor(r * 15. + .5) * 2.4 + time * .12));
      }
      vec3 paint(float id, vec2 p, float w){
        int k = int(id) * 4; vec3 col = mood[k], a = mood[k + 1], b = mood[k + 2], l = mood[k + 3];
        float t = time * .07 + flow * .8, amt = mix(.62, .85, light), side = mod(id, 2.) * 2. - 1.; // les lumières changent de côté d’une section à l’autre
        col = mix(col, a, amt * .78 * blob(p, vec2(side * w * .75 + .16 * sin(t), .3 + .1 * cos(t * 1.3)), .68));
        col = mix(col, b, amt * .7 * blob(p, vec2(-side * w * .75 + .14 * cos(t * .9), -.28 + .12 * sin(t)), .62));
        float near = blob(p, vec2(ptr.x * w, ptr.y * .5), .3), m = 0.;
        col = mix(col, l, .07 * near);
        if (id == 0.) m = ribbon(p, w) * .5; else if (id == 1.) m = contours(p, w) * .42; else if (id == 3.) m = circuit(p, w) * .34; else if (id == 4.) m = rosette(p, w) * .5; else if (id == 5.) m = signal(p, w) * .6;
        return mix(col, l, min(.8, m * (.62 + .7 * near) * mix(.8, .62, light)));
      }
      void main(){
        float asp = res.x / res.y, w = max(asp, .7) * .5, k = below();
        vec2 p = vec2((gl_FragCoord.x / res.x - .5) * asp, gl_FragCoord.y / res.y - .5);
        // Les deux motifs sont calculés partout : les dérivées restent justes le long de la frontière
        vec3 col = paint(seam.x, p, w);
        if (seam.y != seam.x) col = mix(col, paint(seam.y, p, w), k);
        col += (hash(gl_FragCoord.xy) - .5) / 160.; // grain d’un niveau : évite les bandes dans les dégradés
        gl_FragColor = vec4(col, fade);
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1;
  scene.add(sky);

  // Nœuds répartis dans un long couloir, plus rares au centre pour laisser la place au texte
  const N = 230, nodes = [];
  while (nodes.length < N) {
    const x = (random() * 2 - 1) * 11, y = (random() * 2 - 1) * 6.5, z = -8 - random() * 40; // la portion vue depuis « Compétences »
    if (hypot(x * 0.7, y) < 1.6 || nodes.some((n) => hypot(n.x - x, n.y - y, n.z - z) < 1.5)) continue;
    nodes.push(new Vector3(x, y, z));
  }
  const tint = PALETTE.map(raw), links = [];
  nodes.forEach((n, i) => {
    nodes.map((m, j) => [n.distanceTo(m), j]).sort((p, q) => p[0] - q[0]).slice(1, 4).forEach(([dist, j]) => {
      if (dist < 5 && !links.some(([p, q]) => p === j && q === i)) links.push([i, j]);
    });
  });
  const attr = (array, size) => new BufferAttribute(new Float32Array(array), size);
  const colorOf = (i) => tint[i % 11 === 0 ? 3 : i % 3];

  const dots = new BufferGeometry();
  dots.setAttribute("position", attr(nodes.flatMap((n) => n.toArray()), 3));
  dots.setAttribute("tint", attr(nodes.flatMap((_, i) => colorOf(i).toArray()), 3));
  dots.setAttribute("seed", attr(nodes.map(() => random()), 1));
  // Mouvement partagé par les nœuds et les liens : un lien reste attaché à ses nœuds
  const sway = "vec3 sway(vec3 p){ return p + .22 * vec3(sin(time * .5 + p.z), cos(time * .4 + p.x * 1.3), sin(time * .3 + p.y)); }";
  const uniforms = { ...U };
  const base = { uniforms, transparent: true, depthTest: false, depthWrite: false };
  scene.add(new Points(dots, new ShaderMaterial({
    ...base,
    vertexShader: `attribute vec3 tint; attribute float seed; uniform float time, px; varying vec3 c; varying float a; ${sway}
      void main(){ vec4 m = modelViewMatrix * vec4(sway(position), 1.); float d = -m.z; c = tint;
        a = smoothstep(26., 9., d) * smoothstep(.8, 4., d) * (.65 + .35 * sin(time * 1.4 + seed * 40.));
        gl_Position = projectionMatrix * m; gl_PointSize = px * (70. + 60. * seed) / max(d, 1.); }`,
    fragmentShader: `varying vec3 c; varying float a; uniform float fade, light; ${SEAM}
      void main(){ float r = length(gl_PointCoord - .5) * 2.; float core = smoothstep(.3, .2, r), halo = pow(max(0., 1. - r), 2.2) * .5;
        gl_FragColor = vec4(mix(c, vec3(1.), core * .55 * (1. - light)), (core + halo) * a * fade * presence(2.)); }`,
  })));

  const wire = new BufferGeometry(), P = [], T = [], K = [], S = [];
  links.forEach(([i, j], n) => { P.push(...nodes[i].toArray(), ...nodes[j].toArray()); T.push(0, 1); K.push(...colorOf(i).toArray(), ...colorOf(j).toArray()); const s = random(); S.push(s, s); if (n % 2) T.splice(-2, 2, 1, 0); });
  wire.setAttribute("position", attr(P, 3)); wire.setAttribute("t", attr(T, 1)); wire.setAttribute("tint", attr(K, 3)); wire.setAttribute("seed", attr(S, 1));
  scene.add(new LineSegments(wire, new ShaderMaterial({
    ...base,
    vertexShader: `attribute vec3 tint; attribute float t, seed; uniform float time; varying vec3 c; varying float a, k, s; ${sway}
      void main(){ vec4 m = modelViewMatrix * vec4(sway(position), 1.); float d = -m.z; c = tint; k = t; s = seed;
        a = smoothstep(24., 8., d) * smoothstep(.8, 4., d); gl_Position = projectionMatrix * m; }`,
    // Un paquet de données parcourt chaque lien
    fragmentShader: `varying vec3 c; varying float a, k, s; uniform float fade, light; ${SEAM}
      void main(){ float head = fract(time * (.12 + s * .16) + s * 9.) * 1.6 - .3, d = head - k; float pulse = d > 0. ? smoothstep(.28, 0., d) : 0.;
        gl_FragColor = vec4(mix(c, vec3(1.), pulse * .4 * (1. - light)), (.5 + pulse * .5) * a * fade * presence(2.)); }`,
  })));

  let s = null, ex = 0, ey = 0;
  function setTheme(name) {
    C.mood.value = MOODS[name].flat().map(raw); U.light.value = name === "light" ? 1 : 0;
  }
  setTheme(theme);
  return {
    scene, camera, setTheme,
    resize(W, H, dpr) { camera.aspect = W / H; U.res.value.set(W, H).multiplyScalar(dpr); camera.fov = W < H ? 66 : 50; camera.updateProjectionMatrix(); U.px.value = (dpr * H) / 860; },
    update(time, dt, goal, seam, ptr, fade, reduced) {
      if (s === null || reduced) s = goal; else s += (goal - s) * (1 - exp(-3.4 * dt));
      const k = 1 - exp(-3 * dt);
      ex += (ptr.x - ex) * k; ey += (ptr.y - ey) * k;
      U.time.value = time; U.fade.value = fade; U.ptr.value.set(ex, ey); U.flow.value = s; U.seam.value.set(...seam);
      camera.position.set(ex * 0.7, ey * 0.45, 7 - s * 8.2);
      camera.rotation.set(ey * 0.05, -ex * 0.07, (goal - s) * 0.03 + s * 0.06);
    },
  };
}

/* =====================================================================
   Intro : l’escalier du parcours et la scène
   ===================================================================== */
async function buildFilm() {
  const set = new Scene(), camera = new PerspectiveCamera(35, 1, 0.1, 80);
  const trash = [];
  const keep = (x) => { trash.push(x); return x; };
  set.fog = new Fog("#060919", 8, 24); set.background = new Color("#060919");
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = set) => { const m = new Mesh(keep(geometry), keep(material)); m.position.set(x, y, z); parent.add(m); return m; };
  const matte = (color, roughness = 0.45, metalness = 0.3) => new MeshStandardMaterial({ color, roughness, metalness });
  const glow = (color, opacity = 1) => new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: true });

  set.add(new HemisphereLight("#5d7dff", "#0a0820", 0.9));
  const keyLight = new DirectionalLight("#cfdcff", 2.2); keyLight.position.set(5, 9, 7); set.add(keyLight);
  const rim = new DirectionalLight("#7b6dff", 0.9); rim.position.set(-6, 5, -9); set.add(rim);

  // Dégradé vertical réutilisé par les halos
  const ramp = document.createElement("canvas"); ramp.width = 4; ramp.height = 128;
  { const x = ramp.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#555"); g.addColorStop(1, "#000"); x.fillStyle = g; x.fillRect(0, 0, 4, 128); }
  const rampMap = keep(new CanvasTexture(ramp));

  /* Marches : chacune sort du sol, puis son nez s’allume au passage */
  const stops = PALETTE.map((c) => new Color(c)), noses = [];
  const colorAt = (t) => { const k = clamp(t) * 3, i = min(2, floor(k)); return stops[i].clone().lerp(stops[i + 1], k - i); };
  const WIDE = 3.4;
  const tread = keep(new BoxGeometry(WIDE, STEP_H, STEP_D + 0.02)), stone = keep(matte("#151c40", 0.32, 0.45));
  for (let i = 0; i < STEPS; i++) {
    const y = (i + 1) * STEP_H, z = -i * STEP_D, color = colorAt(i / (STEPS - 1)), group = new Group(); set.add(group);
    const step = new Mesh(tread, stone); step.position.set(0, y - STEP_H / 2, z - STEP_D / 2); group.add(step);
    const nose = add(new BoxGeometry(WIDE, 0.018, 0.018), new MeshBasicMaterial({ color }), 0, y - 0.004, z + 0.006, group);
    const wash = add(new PlaneGeometry(WIDE, STEP_H), glow(color, 0.2), 0, y - STEP_H / 2, z + 0.004, group);
    wash.material.map = rampMap;
    noses.push({ group, nose, wash, color });
  }

  /* Étapes du parcours, posées au bord des marches */
  await document.fonts?.load('600 64px "Host Grotesk"').catch(() => {});
  const labels = MILESTONES.map(([step, text]) => {
    const c = document.createElement("canvas"); c.width = 768; c.height = 112;
    const x = c.getContext("2d"); x.font = '600 76px "Host Grotesk", sans-serif'; x.fillStyle = "#fff"; x.textBaseline = "middle"; x.fillText(text, 8, 60);
    const map = keep(new CanvasTexture(c)); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const m = add(new PlaneGeometry(1.92, 0.28), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false }), 0, (step + 1) * STEP_H + 0.17, -step * STEP_D - 0.1, noses[step].group);
    return { m, step, shift: 0.96 - (x.measureText(text).width / 2 + 8) * (1.92 / 768) }; // shift : centre le texte
  });

  /* Scène de conférence */
  const stageZ = -STEPS * STEP_D, R = 4.6, cz = stageZ - R * 0.928; // ne couvre que la dernière marche, à la même hauteur
  add(new CylinderGeometry(R, R, TOP, 72), matte("#10163a", 0.28, 0.5), 0, TOP / 2 - 0.001, cz);
  const ring = add(new TorusGeometry(R, 0.016, 8, 120), new MeshBasicMaterial({ color: "#35d6f0" }), 0, TOP, cz); ring.rotation.x = PI / 2;
  // Mur LED courbe : des colonnes de diodes parcourues par une onde
  const wall = add(new CylinderGeometry(R + 0.6, R + 0.6, 4.6, 64, 1, true, PI - 1.25, 2.5), new ShaderMaterial({
    uniforms: { time: { value: 0 } }, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 v; uniform float time;
      void main(){
        vec2 g = vec2(v.x * 132., v.y * 46.), c = floor(g), q = fract(g) - .5;
        float x = c.x / 132., y = c.y / 46.;
        float h = .34 + .16 * sin(x * 9. + time * .7) + .12 * sin(x * 23. - time * 1.1) + .06 * sin(x * 51. + time * 1.7);
        float on = smoothstep(h + .02, h - .3, y) * .75 + smoothstep(.035, 0., abs(y - h)) * 1.1 + .05;
        vec3 col = mix(vec3(.18, .42, 1.), vec3(.48, .3, 1.), smoothstep(.1, .5, x)); col = mix(col, vec3(.13, .83, .93), smoothstep(.5, .95, x));
        float w = fwidth(g.x), dot_ = smoothstep(.36 + w, .36 - w, length(q));
        float side = smoothstep(0., .12, v.x) * smoothstep(1., .88, v.x);
        gl_FragColor = vec4(col * on * dot_ * side, 1.);
      }`,
  }), 0, TOP + 2.1, cz);
  // Faisceaux
  const beams = [-2.6, 0.2, 2.8].map((x, i) => {
    const cone = add(new CylinderGeometry(0.05, 1.15, 6, 40, 1, true), glow(["#2f6bff", "#9fb8ff", "#7b4dff"][i], 0.16), x, TOP + 3, cz + 0.2);
    cone.material.map = rampMap;
    return cone;
  });
  add(new PlaneGeometry(60, 60), matte("#070b22", 0.5, 0.4), 0, 0, -10).rotation.x = -PI / 2;

  /* Pupitre et ses deux micros */
  const desk = new Group(), black = matte("#12141f", 0.38, 0.35);
  desk.position.set(-0.22, TOP, stageZ - 1.9); desk.rotation.y = -0.62; set.add(desk);
  add(new BoxGeometry(0.5, 0.96, 0.34), black, 0, 0.48, 0.04, desk);
  add(new BoxGeometry(0.8, 0.07, 0.5), black, 0, 1, 0.02, desk).rotation.x = 0.12;
  add(new BoxGeometry(0.5, 0.012, 0.012), new MeshBasicMaterial({ color: "#35d6f0" }), 0, 0.9, 0.22, desk);
  for (const x of [-0.24, 0.1]) {
    const bend = new CatmullRomCurve3([new Vector3(x, 1.02, 0.1), new Vector3(x * 1.1, 1.22, 0.16), new Vector3(x * 0.8, 1.38, 0.06), new Vector3(x * 0.55, 1.42, -0.1)]);
    add(new TubeGeometry(bend, 24, 0.007, 6), black, 0, 0, 0, desk);
    add(new SphereGeometry(0.026, 16, 12), black, x * 0.55, 1.42, -0.12, desk).scale.z = 1.5;
  }

  /* Poussières hors mise au point, dans les faisceaux */
  const N = 130, spots = new Float32Array(N * 3), seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) { spots.set([(random() - 0.5) * 9, random() * 5 + 0.3, 5 - random() * 15], i * 3); seeds[i] = random(); }
  const air = keep(new BufferGeometry());
  air.setAttribute("position", new BufferAttribute(spots, 3)); air.setAttribute("seed", new BufferAttribute(seeds, 1));
  const UD = { time: { value: 0 }, px: { value: 1 } };
  const dust = new Points(air, keep(new ShaderMaterial({
    uniforms: UD, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float seed; uniform float time, px; varying float a, s;
      void main(){ vec4 m = modelViewMatrix * vec4(position + .25 * vec3(sin(time * .4 + seed * 50.), sin(time * .3 + seed * 90.), 0.), 1.); float d = -m.z, coc = abs(d - 6.) / 6.; s = seed;
        a = smoothstep(.3, 1.2, d) * smoothstep(16., 7., d) * .3 / (1. + coc * 4.); gl_Position = projectionMatrix * m; gl_PointSize = px * (7. + coc * 46.) / max(d, .8); }`,
    fragmentShader: "varying float a, s; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(vec3(.45, .62, 1.), vec3(1., .68, .45), step(.8, s)) * smoothstep(1., .75, r) * a, 1.); }",
  })));
  dust.frustumCulled = false; set.add(dust);

  /* Extinction : un voile noir devant toute la scène */
  const veil = add(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { k: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: "void main(){ gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: "uniform float k; void main(){ gl_FragColor = vec4(.006, .008, .025, k); }",
  }));
  veil.frustumCulled = false; veil.renderOrder = 9;

  /* ---------- Mouvement ---------- */
  const look = new Vector3();
  function update(t, W, H, dpr) {
    const q = clamp(t / CLIMB), u = -1 + (STEPS + 0.6) * (q * 0.75 + q * q * (3 - 2 * q) * 0.25) + max(0, t - CLIMB) * 0.9; // marche atteinte par la caméra
    const lit = u + 1.4, z = -(u + 0.5) * STEP_D, gy = clamp(u + 1, 0, STEPS) * STEP_H, narrow = max(0, 1 - W / H);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    camera.position.set(0.55 * (1 - q) * (1 - narrow), gy + 1.35, z + 3 + narrow * 2.4);
    camera.lookAt(look.set(0, gy + 0.62 + q * 0.5, z - 1.2));

    noses.forEach(({ group, nose, wash, color }, i) => {
      const on = smooth(i - 0.9, i + 0.4, lit), up = clamp((lit - i + 3.5) / 2.2);
      group.position.y = -((1 - up) ** 3) * (i + 1.6) * STEP_H; // entièrement sous le sol au départ
      nose.material.color.copy(color).multiplyScalar(0.28 + 0.9 * on); wash.material.opacity = 0.1 + 0.5 * on;
    });
    labels.forEach(({ m, step, shift }) => {
      const k = narrow ? 0.72 : 1; m.scale.setScalar(k); m.position.x = shift * k;
      m.material.opacity = smooth(step - 3, step - 0.6, lit);
    });
    wall.material.uniforms.time.value = UD.time.value = t;
    beams.forEach((b, i) => { b.rotation.z = sin(t * 0.5 + i * 2) * 0.07; b.material.opacity = 0.03 + 0.1 * smooth(1, 3.5, t); });
    veil.material.uniforms.k.value = max(1 - smooth(0, 0.7, t), smooth(CLIMB - 0.35, DARK, t));
    UD.px.value = (dpr * H) / 130;
  }
  return { set, camera, update, dispose() { trash.forEach((x) => x.dispose()); } };
}
