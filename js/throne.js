// The "dethroning" scene: the old leader (on the podium, crown on) is knocked off, the crown flies away, and the
// new winner runs in, climbs up and takes it. Drawn in the page with the two players' own cartoon characters.
// mountThrone(root, {oldLook, newLook}) fills `root` (any size; the 1920x1080 stage scales to fit its width) and
// returns { render(t), duration } where t is seconds from the start.
import { person } from "./cartoon.js";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const eo = (p) => 1 - Math.pow(1 - p, 3);
const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const lerp = (a, b, p) => a + (b - a) * p;
const COLORS = ["#ff3d7f", "#ffd23f", "#35e0d3", "#9b7bff", "#ff7a59"];
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const THRONE_SECONDS = 9;

const CSS = `
.th-box{position:relative;overflow:hidden;width:100%;aspect-ratio:16/9;border-radius:18px;background:#14081f}
.th-stage{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;background:radial-gradient(1500px 900px at 50% 20%,#3a1a66 0%,transparent 65%),#14081f;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
.th-world{position:absolute;inset:0}
.th-block{position:absolute;background:linear-gradient(180deg,#3b2461,#281645);border:4px solid #4d3180;border-radius:14px 14px 0 0;display:grid;place-items:start center;padding-top:20px;font-size:110px;font-weight:900;color:#8a6bd1}
.th-block.one{background:linear-gradient(180deg,#ffd23f,#b98a12);border-color:#ffe48a;color:#3b2a00}
.th-floor{position:absolute;left:0;right:0;top:900px;bottom:0;background:linear-gradient(180deg,#1f1032,#0d0518)}
.th-spot{position:absolute;left:560px;top:0;width:800px;height:900px;background:linear-gradient(180deg,#ffffff30,transparent 85%);clip-path:polygon(40% 0,60% 0,100% 100%,0 100%)}
.th-banner{position:absolute;left:0;right:0;top:90px;text-align:center;font-weight:900;font-size:130px;letter-spacing:-.02em;color:#ffd23f;text-shadow:0 0 60px #ffd23f88;opacity:0}
.th-fig,.th-conf{position:absolute;inset:0}
.th-fig{overflow:visible}
`;

export function mountThrone(root, { oldLook, newLook }) {
  if (!document.getElementById("throne-css")) {
    const st = document.createElement("style");
    st.id = "throne-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  root.classList.add("th-box");
  root.innerHTML = `<div class="th-stage"><div class="th-world">
      <div class="th-spot"></div><div class="th-floor"></div>
      <div class="th-block" style="left:440px;top:740px;width:340px;height:160px">2</div>
      <div class="th-block one" style="left:780px;top:640px;width:360px;height:260px">1</div>
      <div class="th-block" style="left:1140px;top:800px;width:320px;height:100px">3</div>
      <svg class="th-fig" width="1920" height="1080" viewBox="0 0 1920 1080"></svg><div class="th-conf"></div>
    </div><div class="th-banner">THE THRONE SHAKES!</div></div>`;
  const stage = root.querySelector(".th-stage");
  const world = root.querySelector(".th-world");
  const svg = root.querySelector(".th-fig");
  const conf = root.querySelector(".th-conf");
  const banner = root.querySelector(".th-banner");
  const spot = root.querySelector(".th-spot");
  const fit = () => { const w = root.clientWidth || 1920; stage.style.transform = `scale(${w / 1920})`; };
  fit();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(root);

  const fig = (look, o) => person({ x: o.x, y: o.y, s: 1.3, look, armR: o.aL, armL: o.aR, legR: o.lL, legL: o.lR, lean: o.lean || 0, mood: o.sad ? "sad" : o.cheer ? "cheer" : "smile", crown: !!o.crown });
  const crownAt = (x, y, r) => `<g transform="translate(${x},${y}) rotate(${r})"><path d="M-30,0 L-34,-34 L-16,-14 L0,-42 L16,-14 L34,-34 L30,0 Z" fill="#ffd23f" stroke="#b98a12" stroke-width="4" stroke-linejoin="round"/></g>`;

  function render(t) {
    const sk = seg(t, 2.0, 3.4) * (1 - seg(t, 3.2, 3.4));
    world.style.transform = `translate(${Math.sin(t * 90) * 14 * sk}px,${Math.cos(t * 70) * 9 * sk}px)`;
    banner.style.opacity = eo(seg(t, 2.1, 2.5)) * (1 - seg(t, 3.5, 3.9));
    banner.style.transform = `scale(${1 + 0.25 * (1 - eo(seg(t, 2.1, 2.5)))})`;
    spot.style.opacity = 0.55 * (1 - seg(t, 2.0, 3.0) * 0.6) + 0.35 * seg(t, 5, 5.5);
    // the old leader: stands on 1 with arms up; knocked off at 3.0 and slumps down to the 2nd step
    let ox = 960, oy = 640, oa = [135, -135], ol = [10, -10], olean = 0, osad = false;
    const cheer = Math.sin(t * 7) * 14;
    if (t < 3.0) { oa = [135 + cheer, -135 - cheer]; oy = 640 - Math.abs(Math.sin(t * 5)) * 22; }
    else {
      const k = seg(t, 3.0, 4.3);
      ox = lerp(960, 610, eio(k)); oy = lerp(640, 740, eio(k)) - Math.sin(k * Math.PI) * 120;
      olean = lerp(0, -26, seg(t, 3.0, 3.6)) * (1 - seg(t, 4.3, 5)); osad = true;
      oa = [lerp(135, 20, seg(t, 3.0, 3.6)), lerp(-135, -20, seg(t, 3.0, 3.6))];
      ol = [lerp(10, 30, k) - Math.sin(t * 14) * 10 * k * (1 - k) * 4, -10];
    }
    if (t > 4.6) { oa = [20, -20 - Math.abs(Math.sin(t * 6)) * 40 * seg(t, 5.4, 6)]; olean = 0; }
    // the new winner runs in from the right, climbs, and takes the crown
    let nx = 2150, ny = 900, na = [30, -30], nl = [20, -20], nlean = 0;
    const show = t >= 1.6;
    if (t >= 1.6 && t < 3.0) { const k = seg(t, 1.6, 3.0); nx = lerp(2150, 1380, eo(k)); const run = Math.sin(t * 20); nl = [35 * run, -35 * run]; na = [-40 * run, 40 * run]; nlean = -10; ny = 900 - Math.abs(run) * 10; }
    else if (t >= 3.0 && t < 4.4) {
      nx = 1380 - eio(seg(t, 3.0, 3.8)) * 300; ny = 900; nl = [10, -10]; na = [40, -40]; nlean = -6;
      if (t > 3.8) { const k = seg(t, 3.8, 4.4); nx = lerp(1080, 960, eo(k)); ny = lerp(900, 640, eo(k)) - Math.sin(k * Math.PI) * 150; na = [140, -140]; nl = [25, -25]; nlean = 0; }
    } else if (t >= 4.4) { nx = 960; ny = 640 - Math.abs(Math.sin((t - 4.4) * 6)) * 26 * (t > 5.2 ? 1 : 0); na = [138 + Math.sin(t * 8) * 14, -138 - Math.sin(t * 8) * 14]; nl = [12, -12]; }
    let flyCrown = "";
    if (t >= 3.0 && t < 4.7) {
      const k = seg(t, 3.0, 4.7);
      flyCrown = crownAt(lerp(960, 1000, k) + Math.sin(k * 9) * 40 * (1 - k), lerp(430, k < 0.6 ? 860 : 640 - 228 - 40, k) - Math.sin(k * Math.PI) * 260 * (k < 0.6 ? 1 : 0), t * 420);
    }
    const crowned = t >= 4.7;
    let out = fig(oldLook, { x: ox, y: oy, aL: oa[0], aR: oa[1], lL: ol[0], lR: ol[1], lean: olean, sad: osad, cheer: !osad, crown: t < 3.0 });
    if (show) out += fig(newLook, { x: nx, y: ny, aL: na[0], aR: na[1], lL: nl[0], lR: nl[1], lean: nlean, crown: crowned, cheer: crowned });
    svg.innerHTML = out + flyCrown;
    let c = "";
    if (t > 4.7) {
      const e = t - 4.7;
      for (let i = 0; i < 90; i++) {
        const sx = 960 + (rnd(i) - 0.5) * 300, vx = (rnd(i + 9) - 0.5) * 1300, vy = -(700 + rnd(i + 3) * 700), g = 1700;
        const x = sx + vx * e, y = 420 + vy * e + 0.5 * g * e * e;
        if (y > 1100) continue;
        c += `<i style="position:absolute;left:${x}px;top:${y}px;width:${14 + rnd(i + 5) * 16}px;height:${8 + rnd(i + 7) * 10}px;background:${COLORS[i % 5]};transform:rotate(${e * (200 + rnd(i) * 500)}deg);opacity:${1 - seg(e, 3, 4.3)}"></i>`;
      }
    }
    conf.innerHTML = c;
  }
  render(0);
  return { render, duration: THRONE_SECONDS };
}
