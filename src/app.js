import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { SplitText } from "gsap/SplitText";
import { startSims } from "./sims.js";
import { startHash, seal } from "./hash.js";

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, SplitText);
gsap.defaults({ ease: "power3.out", duration: 0.9 });

const root = document.documentElement;
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const make = (tag, props) => Object.assign(document.createElement(tag), props);
const { clamp } = gsap.utils;
const reduced = root.classList.contains("calm"); // décidé dans le <head> de index.html
const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
const store = (area, key, value) => { try { window[area].setItem(key, value); return true; } catch { return false; } };

/* ---------- Progression : 0 = Accueil … 5 = Contact ---------- */
const sections = $$("[data-station]"), links = $$("#menu a"), bar = $(".progress");
let tops = [], current = -1;
function progress() {
  const line = scrollY + innerHeight / 2, i = Math.max(0, tops.filter((t) => line >= t).length - 1);
  const end = tops[i + 1] ?? root.scrollHeight;
  return i + clamp(0, 1, (line - tops[i]) / (end - tops[i] || 1));
}
// Frontière de sections la plus proche du centre de l’écran : [au-dessus, au-dessous, hauteur à l’écran]
function seam() {
  const line = scrollY + innerHeight / 2;
  let i = 1;
  tops.forEach((t, j) => { if (j && Math.abs(t - line) < Math.abs(tops[i] - line)) i = j; });
  return [i - 1, i, 1 - (tops[i] - scrollY) / innerHeight];
}
function onScroll() {
  bar.style.transform = `scaleX(${scrollY / Math.max(1, root.scrollHeight - innerHeight)})`;
  const now = Math.min(sections.length - 1, Math.floor(progress()));
  if (now === current) return;
  current = now;
  links.forEach((a) => (a.hash === `#${sections[now].id}` ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
}
const remeasure = () => { tops = sections.map((el) => el.getBoundingClientRect().top + scrollY); onScroll(); };
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", remeasure);
new ResizeObserver(remeasure).observe(document.body);
remeasure();

/* ---------- Intro : elle ne bloque jamais la page ---------- */
let scene3d, introDone = !root.classList.contains("intro");
function endIntro() {
  if (introDone) return;
  introDone = true;
  store("sessionStorage", "intro", "1");
  root.classList.remove("intro", "dark-room");
  scene3d?.skipIntro();
  if (video) closeVideo();
  welcome.remove();
}
// Une fois la scène éteinte : le message apparaît lettre à lettre, puis laisse la place au site
const welcome = $(".welcome");
function playWelcome() {
  root.classList.add("dark-room");
  const { chars } = SplitText.create(welcome, { type: "words,chars" });
  gsap.timeline()
    .set(welcome, { visibility: "visible" })
    .from(chars, { opacity: 0, y: 26, filter: "blur(14px)", duration: 0.8, stagger: 0.028 })
    .fromTo(welcome, { scale: 0.96 }, { scale: 1.03, duration: 2.1, ease: "none" }, 0)
    .to(welcome, { opacity: 0, filter: "blur(12px)", duration: 0.5, ease: "power2.in" }, 1.75);
}

// Vidéo réelle, si index.html en indique une : plein écran, puis elle se referme sur la photo
const portrait = $(".hero-photo"), source = (innerHeight > innerWidth && portrait.dataset.videoPortrait) || portrait.dataset.video;
let video = null;
function playVideo() {
  video = make("video", { className: "intro-video", muted: true, playsInline: true, preload: "auto", src: source });
  video.setAttribute("aria-hidden", "true");
  video.addEventListener("playing", () => video?.classList.add("on"), { once: true });
  video.addEventListener("ended", endIntro);
  video.addEventListener("error", endIntro);
  document.body.append(video);
  video.play().catch(endIntro); // lecture automatique refusée : on passe à la photo
  setTimeout(() => { if (video && !video.currentTime) endIntro(); }, 4000);
}
function closeVideo() {
  const el = video, r = portrait.getBoundingClientRect();
  video = null;
  el.pause();
  if (!el.classList.contains("on")) { el.remove(); return; }
  const frame = `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px round 28px)`;
  el.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)", opacity: 1 }, { clipPath: frame, opacity: 1, offset: 0.65 }, { clipPath: frame, opacity: 0 }], { duration: 1300, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }).finished.then(() => el.remove());
}
if (!introDone && source) playVideo();
// Passer, défiler, naviguer ou appuyer sur Échap termine l’intro tout de suite
$("#accueil").tabIndex = -1;
$(".intro-skip").addEventListener("click", () => { endIntro(); $("#accueil").focus({ preventScroll: true }); });
addEventListener("scroll", () => { if (scrollY > 8) endIntro(); }, { passive: true });
addEventListener("keydown", (e) => { if (e.key === "Escape") endIntro(); });
$("main").addEventListener("focusin", endIntro);
$(".intro-replay").addEventListener("click", () => {
  try { sessionStorage.removeItem("intro"); } catch { /* stockage bloqué : l’intro rejoue de toute façon */ }
  history.scrollRestoration = "manual";
  history.replaceState(null, "", location.pathname + location.search); // sans ancre, sinon l’intro est ignorée
  location.reload();
});

async function loadScene() {
  try {
    await new Promise((ok, fail) => {
      const tag = make("script", { src: "assets/scene.js", onload: ok, onerror: () => fail(new Error("scene.js introuvable")) });
      document.head.append(tag);
    });
    scene3d = await window.startScene({ canvas: $("#scene"), getProgress: progress, getSeam: seam, theme: root.dataset.theme, reduced, intro: !introDone && !source, onDark: playWelcome, onIntroEnd: endIntro });
    scene3d.setTheme(root.dataset.theme); // thème changé pendant le chargement
    if (introDone) scene3d.skipIntro();
  } catch (e) { console.warn("Scène 3D indisponible :", e.message); endIntro(); } // sans WebGL, la page reste complète
}
setTimeout(() => { if (!scene3d && !video) endIntro(); }, 6000); // connexion lente : la page s’affiche sans attendre l’intro
loadScene();

/* ---------- Thème ---------- */
const sims = startSims(reduced), toggle = $(".theme");
function applyTheme(name) {
  root.dataset.theme = name;
  toggle.setAttribute("aria-checked", name === "light");
  $('meta[name="theme-color"]').content = name === "light" ? "#f3f5ff" : "#060919";
  scene3d?.setTheme(name);
  sims.refresh();
}
applyTheme(root.dataset.theme);
toggle.addEventListener("click", () => {
  endIntro();
  const next = root.dataset.theme === "light" ? "dark" : "light", r = toggle.getBoundingClientRect();
  store("localStorage", "theme", next);
  root.style.setProperty("--ix", `${r.x + r.width / 2}px`);
  root.style.setProperty("--iy", `${r.y + r.height / 2}px`);
  if (!document.startViewTransition || reduced) { applyTheme(next); return; }
  root.classList.add("theming");
  document.startViewTransition(() => applyTheme(next)).finished.finally(() => root.classList.remove("theming"));
});

/* ---------- Animations : le choix du visiteur prime sur le réglage du système ---------- */
function setMotion(value) {
  const saved = store("localStorage", "motion", value);
  if ((value === "off") === reduced) return;
  const url = new URL(location.href);
  url.searchParams.delete("motion");
  if (!saved) url.searchParams.set("motion", value); // stockage bloqué : le choix passe par l’adresse
  history.replaceState(null, "", url);
  location.reload();
}
const note = $(".motion-note"), motionToggle = $(".motion-toggle");
try { note.hidden = !reduced || localStorage.getItem("motion") !== null; } catch { note.hidden = !reduced || location.search.includes("motion="); }
$$("button", note).forEach((b) => b.addEventListener("click", () => { note.hidden = true; setMotion(b.dataset.motion); }));
motionToggle.textContent = reduced ? "Activer les animations" : "Réduire les animations";
motionToggle.addEventListener("click", () => setMotion(reduced ? "on" : "off"));

/* ---------- Menu et navigation ---------- */
const burger = $(".burger"), menu = $("#menu");
const setMenu = (open) => { menu.classList.toggle("open", open); burger.setAttribute("aria-expanded", open); };
burger.addEventListener("click", () => setMenu(!menu.classList.contains("open")));
addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.classList.contains("open")) { setMenu(false); burger.focus(); } });
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".nav")) setMenu(false); });
$$('a[href^="#"]:not(.skip)').forEach((a) => a.addEventListener("click", (e) => {
  setMenu(false);
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  endIntro();
  const el = $(a.hash), y = el.getBoundingClientRect().top + scrollY;
  history.pushState(null, "", a.hash);
  const focus = () => { el.tabIndex = -1; el.focus({ preventScroll: true }); };
  if (reduced) { scrollTo(0, y); focus(); return; }
  gsap.to(window, { scrollTo: { y, autoKill: true }, duration: clamp(0.9, 1.8, 0.7 + (Math.abs(y - scrollY) / innerHeight) * 0.12), ease: "power3.inOut", onComplete: focus });
}));

/* ---------- Parcours : une étape ouverte à la fois ---------- */
const steps = $$(".timeline > li"), heads = $$(".timeline button");
heads.forEach((b) => b.addEventListener("click", () => {
  const open = b.getAttribute("aria-expanded") === "true";
  heads.forEach((o) => o.setAttribute("aria-expanded", o === b && !open));
}));

/* ---------- Projets : un bouton n’apparaît que si son adresse est remplie ---------- */
$$(".project").forEach((p) => {
  for (const [key, label, style] of [["demo", "Voir la démo", "btn-primary"], ["github", "Code sur GitHub", "btn-ghost"]]) {
    if (p.dataset[key]) $(".project-links", p).append(make("a", { className: `btn ${style}`, href: p.dataset[key], target: "_blank", rel: "noopener", textContent: label }));
  }
});

/* ---------- Certifications ---------- */
const sheet = $(".sheet"), verify = $("a", sheet);
const certs = $$(".cert").map((li) => {
  const d = li.dataset, title = $("h3", li), name = title.textContent, org = $("p", li).textContent, platform = d.via === org ? "" : d.via;
  const head = make("div", { className: "org" });
  head.append(d.logo ? make("img", { src: d.logo, width: 64, height: 64, alt: `Logo ${org}` }) : seal(name), make("span", { textContent: platform && `Via ${platform}` }));
  li.prepend(head);
  if (d.date) li.append(make("span", { className: "meta", textContent: d.date }));
  const open = make("button", { type: "button", textContent: "Aperçu", ariaLabel: `Aperçu : ${name}` });
  li.append(open);
  open.addEventListener("click", () => {
    Object.assign($("#sheet-title"), { textContent: name, lang: title.lang || "fr" });
    $("dl", sheet).replaceChildren(...[["Organisme", org], ["Plateforme", platform], ["Obtention", d.date], ["Identifiant", d.id]].filter(([, v]) => v).map(([k, v]) => {
      const row = make("div");
      row.append(make("dt", { textContent: k }), make("dd", { textContent: v }));
      return row;
    }));
    $(".sheet-view").replaceChildren(d.image ? make("img", { src: d.image, alt: `Certificat : ${name}` }) : seal(name));
    sheet.classList.toggle("has-image", !!d.image);
    verify.hidden = !d.url;
    if (d.url) verify.href = d.url;
    sheet.showModal();
  });
  return li;
});
$("button", sheet).addEventListener("click", () => sheet.close());
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
const filters = $$(".filters button");
filters.forEach((b) => b.addEventListener("click", () => {
  filters.forEach((o) => o.setAttribute("aria-pressed", o === b));
  certs.forEach((li) => { li.hidden = !!b.dataset.filter && li.dataset.kind !== b.dataset.filter; });
  $(".certs").classList.toggle("filtered", !!b.dataset.filter);
  if (reduced) return;
  ScrollTrigger.refresh();
  gsap.fromTo(certs.filter((li) => !li.hidden), { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.035, overwrite: true });
}));

/* ---------- Empreinte SHA-256 ---------- */
startHash($("#hash-input"), $(".bits"), $(".hash-info"));

/* ---------- Copier l’e-mail ---------- */
$("#copy").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  let ok = true;
  try { await navigator.clipboard.writeText($("#mail").textContent); } catch { ok = false; }
  button.textContent = ok ? "Adresse copiée" : "Copie impossible";
  $("#copy-status").textContent = ok ? "Adresse e-mail copiée" : "La copie a échoué, sélectionnez l’adresse";
  setTimeout(() => { button.textContent = "Copier l’adresse"; }, 2000);
});

/* ---------- Boutons : aimant et onde au clic ---------- */
const aim = (el, e) => { // position du pointeur dans l’élément, de 0 à 1
  const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
  el.style.setProperty("--mx", `${px * 100}%`); el.style.setProperty("--my", `${py * 100}%`);
  return [px - 0.5, py - 0.5];
};
if (!reduced) $$(".btn").forEach((btn) => {
  btn.addEventListener("pointerdown", (e) => {
    const r = btn.getBoundingClientRect(), wave = make("i", { className: "wave" });
    wave.style.left = `${e.clientX - r.left}px`; wave.style.top = `${e.clientY - r.top}px`;
    wave.addEventListener("animationend", () => wave.remove());
    btn.append(wave);
    gsap.fromTo(btn, { scale: 0.95 }, { scale: 1, duration: 0.45, overwrite: "auto" });
  });
  if (!mouse) return;
  const x = gsap.quickTo(btn, "x", { duration: 0.45 }), y = gsap.quickTo(btn, "y", { duration: 0.45 });
  btn.addEventListener("pointermove", (e) => { const [px, py] = aim(btn, e); x(px * 14); y(py * 10); });
  btn.addEventListener("pointerleave", () => { x(0); y(0); });
});

/* ---------- Curseur, lumière et relief des cartes ---------- */
if (mouse && !reduced) {
  const halo = $(".cursor"), x = gsap.quickTo(halo, "x", { duration: 0.28 }), y = gsap.quickTo(halo, "y", { duration: 0.28 });
  addEventListener("pointermove", (e) => {
    halo.classList.add("on");
    halo.classList.toggle("link", !!e.target.closest?.("a, button, input, .cert, #sim-line"));
    x(e.clientX); y(e.clientY);
  }, { passive: true });
  root.addEventListener("pointerleave", () => halo.classList.remove("on"));
  const lean = (target, zone, depth) => {
    gsap.set(target, { transformPerspective: 1000 });
    const rx = gsap.quickTo(target, "rotationX", { duration: 0.6 }), ry = gsap.quickTo(target, "rotationY", { duration: 0.6 });
    zone.addEventListener("pointermove", (e) => { const [px, py] = aim(zone, e); rx(-py * depth); ry(px * depth); });
    zone.addEventListener("pointerleave", () => { rx(0); ry(0); });
  };
  $$(".panel").forEach((card) => {
    card.classList.add("glow");
    if (card.matches(".tilt, .cert")) lean(card, card, 8);
    else card.addEventListener("pointermove", (e) => aim(card, e));
  });
  $$(".project .preview > svg").forEach((svg) => lean(svg, svg.closest(".project"), 16));
}

/* ---------- Apparitions au défilement ---------- */
function reveals() {
  const once = (trigger, start = "top 90%") => ({ scrollTrigger: { trigger, start, once: true } });
  $$("main h2").forEach((h) => SplitText.create(h, {
    type: "lines", mask: "lines", linesClass: "line", autoSplit: true,
    onSplit: (split) => gsap.from(split.lines, { yPercent: 115, duration: 1, ease: "power4.out", stagger: 0.08, ...once(h, "top 88%") }),
  }));
  $$(".lead, .lead + p, .facts, .soft, .filters, .more, .contact-list, #contact .actions, .skills .panel, .timeline > li").forEach((el) => gsap.from(el, { y: 32, opacity: 0, clearProps: "y,opacity", ...once(el, "top 94%") }));
  // Les certifications se redressent rangée par rangée
  gsap.set(certs, { opacity: 0, y: 48 });
  ScrollTrigger.batch(certs, { start: "top 94%", once: true, onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, stagger: 0.07, overwrite: "auto" }) });
  // Timeline : la ligne se remplit, chaque étape s’allume au passage
  gsap.fromTo(".timeline", { "--fill": 0 }, { "--fill": 1, ease: "none", scrollTrigger: { trigger: ".timeline", start: "top 70%", end: "bottom 70%", scrub: 0.4 } });
  steps.forEach((li) => ScrollTrigger.create({ trigger: li, start: "top 68%", end: "max", toggleClass: "reached" }));
  // Projets empilés : la carte recouverte recule légèrement
  gsap.matchMedia().add("(min-width: 1101px) and (min-height: 760px)", () => {
    const cards = $$(".project");
    cards.slice(0, -1).forEach((card, i) => gsap.to(card, { scale: 0.94, ease: "none", scrollTrigger: { trigger: cards[i + 1], start: "top bottom", end: "top 96px", scrub: true } }));
  });
}
if (reduced) steps.forEach((li) => li.classList.add("reached"));
else document.fonts.ready.then(reveals);
