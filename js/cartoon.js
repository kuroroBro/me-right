// Flat cartoon people ("illustrated cartoon" look): ink outline, clothes, shoes, hands and a face with brows,
// nose and mouth. Front view, feet at (0,0), about 275 units tall. Angles are degrees from straight down;
// the screen-right limbs use positive angles for "outward", the screen-left limbs negative.
const INK = "#1b1030";
export const SKINS = ["#f1c9a5", "#e3b08a", "#c99066", "#a8764f", "#7d5237"];
export const HAIRS = ["#2a1a12", "#4a3022", "#8a5a2b", "#c49a5a", "#1d1d24", "#b23a3a", "#d9c27a"];
export const HAIR_STYLES = ["short", "side", "long", "short", "long", "side", "bald"];
export const SHIRTS = ["#ff6b8b", "#35c9bd", "#ffb43c", "#8f7bff", "#ff8a5c", "#4fc27a", "#4aa3ff", "#f26bd0"];
export const PANTS = ["#2c2f3a", "#3a4a5c", "#4a3a5c", "#33433a", "#5a4632"];
const SHOES = ["#e8e4da", "#3a2a22", "#b3352b", "#1d1d1f"];

export const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.round(v * (1 - k)).toString(16).padStart(2, "0");
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
};

// The cast: 12 different characters (one per seat in a full room). Players pick theirs in the lobby; nobody else in the
// room can have the same one, so what the TV shows is always exactly the character each player chose.
export const CAST_SIZE = 12;
const CAST = [
  { skin: "#f1c9a5", hair: "#4a3022", hairStyle: "short", shirt: "#ff6b8b", pants: "#2c2f3a", shoes: "#e8e4da" },
  { skin: "#7d5237", hair: "#2a1a12", hairStyle: "long", shirt: "#35c9bd", pants: "#3a4a5c", shoes: "#3a2a22" },
  { skin: "#e3b08a", hair: "#c49a5a", hairStyle: "side", shirt: "#ffb43c", pants: "#4a3a5c", shoes: "#1d1d1f" },
  { skin: "#a8764f", hair: "#1d1d24", hairStyle: "short", shirt: "#8f7bff", pants: "#33433a", shoes: "#e8e4da" },
  { skin: "#c99066", hair: "#b23a3a", hairStyle: "long", shirt: "#ff8a5c", pants: "#2c2f3a", shoes: "#b3352b" },
  { skin: "#f1c9a5", hair: "#d9c27a", hairStyle: "side", shirt: "#4fc27a", pants: "#5a4632", shoes: "#3a2a22" },
  { skin: "#7d5237", hair: "#1d1d24", hairStyle: "bald", shirt: "#4aa3ff", pants: "#3a4a5c", shoes: "#e8e4da" },
  { skin: "#e3b08a", hair: "#8a5a2b", hairStyle: "long", shirt: "#f26bd0", pants: "#4a3a5c", shoes: "#1d1d1f" },
  { skin: "#c99066", hair: "#2a1a12", hairStyle: "side", shirt: "#ff6b8b", pants: "#33433a", shoes: "#b3352b", glasses: true },
  { skin: "#f1c9a5", hair: "#4a3022", hairStyle: "long", shirt: "#35c9bd", pants: "#5a4632", shoes: "#1d1d1f", glasses: true },
  { skin: "#a8764f", hair: "#8a5a2b", hairStyle: "short", shirt: "#ffb43c", pants: "#2c2f3a", shoes: "#e8e4da", glasses: true },
  { skin: "#e3b08a", hair: "#b23a3a", hairStyle: "short", shirt: "#8f7bff", pants: "#3a4a5c", shoes: "#3a2a22", glasses: true },
];
export const castLook = (i) => CAST[((Number(i) || 0) % CAST_SIZE + CAST_SIZE) % CAST_SIZE];
// Head and shoulders, for the picker and small avatars.
export const portrait = (i, size = 64) =>
  `<svg viewBox="-62 -292 124 124" width="${size}" height="${size}" aria-hidden="true">${person({ look: castLook(i), mood: "smile" })}</svg>`;

const rad = (d) => (d * Math.PI) / 180;
const pt = (x, y, len, ang) => [x + Math.sin(rad(ang)) * len, y + Math.cos(rad(ang)) * len];
const f = (n) => Math.round(n * 10) / 10;

function limb(points, color, w) {
  const d = "M" + points.map((p) => `${f(p[0])},${f(p[1])}`).join("L");
  return `<path d="${d}" stroke="${INK}" stroke-width="${w + 10}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function hairBack(look) {
  if (look.hairStyle !== "long") return "";
  return `<path d="M-35,-238 Q-44,-196 -30,-186 L30,-186 Q44,-196 35,-238 Z" fill="${shade(look.hair, 0.15)}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`;
}
function hairFront(look) {
  const c = look.hair;
  if (look.hairStyle === "bald") return "";
  const base = `M-35,-232 Q-40,-274 0,-276 Q40,-274 35,-232 Q26,-252 0,-250 Q-26,-252 -35,-232 Z`;
  const side = look.hairStyle === "side" ? `<path d="M-36,-236 Q-20,-262 12,-250 Q30,-246 36,-232 Q22,-246 -2,-246 Q-24,-246 -36,-236Z" fill="${shade(c, 0.12)}" stroke="none"/>` : "";
  return `<path d="${base}" fill="${c}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>${side}`;
}

function face({ mood = "smile", blink = false, look = 0, glasses = false }) {
  const eye = (x) =>
    blink
      ? `<path d="M${x - 6},-230 Q${x},-226 ${x + 6},-230" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`
      : `<ellipse cx="${x}" cy="-230" rx="6" ry="7" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="${x + look}" cy="-229" r="3.4" fill="${INK}"/>`;
  const brow = (x, s) => `<path d="M${x - 8},${-241 + (mood === "sad" ? -s * 1 : 0)} Q${x},${-246 + (mood === "sad" ? s * 2 : 0)} ${x + 8},${-241 + (mood === "sad" ? s * 3 : 0)}" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".85"/>`;
  const mouths = {
    smile: `<path d="M-12,-212 Q0,-199 12,-212" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    sad: `<path d="M-10,-207 Q0,-216 10,-207" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    cheer: `<path d="M-14,-214 Q0,-190 14,-214 Z" fill="#7a1f3a" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
    neutral: `<path d="M-8,-209 L8,-209" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
  };
  return `${eye(-13)}${eye(13)}${brow(-13, 1)}${brow(13, -1)}
    <path d="M-2,-224 Q-5,-216 0,-215" stroke="${shade("#c99066", 0.2)}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="-24" cy="-216" r="6" fill="#ff7a8a" opacity=".28"/><circle cx="24" cy="-216" r="6" fill="#ff7a8a" opacity=".28"/>
    ${mouths[mood] || mouths.smile}${glasses ? `<g fill="none" stroke="${INK}" stroke-width="3.5"><circle cx="-13" cy="-230" r="11"/><circle cx="13" cy="-230" r="11"/><path d="M-2,-230 L2,-230"/></g>` : ""}`;
}

// Returns SVG markup (a <g>) for one person. `cls` adds the class hooks the podium bow animation uses.
export function person(o) {
  const { x = 0, y = 0, s = 1, look, armL = -16, armR = 16, bend = 12, legL = -6, legR = 6, lean = 0, mood = "smile", blink = false, crown = false, cls = false, lookX = 0, back = false } = o;
  const k = (name) => (cls ? ` class="${name}"` : "");
  const hipY = -98;
  // legs + shoes
  const leg = (side, a) => {
    const [ax, ay] = pt(side * 14, hipY, 92, a);
    return limb([[side * 14, hipY], [ax, ay]], look.pants, 26) +
      `<ellipse cx="${f(ax + side * 5)}" cy="${f(ay + 5)}" rx="21" ry="11" fill="${look.shoes}" stroke="${INK}" stroke-width="5"/>`;
  };
  // arms: sleeve (shirt colour) then a skin hand
  const arm = (side, a, name) => {
    const sx = side * 31, sy = -178;
    const [ex, ey] = pt(sx, sy, 50, a);
    const fa = a - side * bend;
    const [wx, wy] = pt(ex, ey, 46, fa);
    return `<g${k(name)}>${limb([[sx, sy], [ex, ey], [wx, wy]], shade(look.shirt, 0.1), 22)}<circle cx="${f(wx)}" cy="${f(wy)}" r="12" fill="${look.skin}" stroke="${INK}" stroke-width="4"/></g>`;
  };
  const torso = `<path d="M-32,-184 Q-38,-140 -30,-96 L30,-96 Q38,-140 32,-184 Q0,-194 -32,-184 Z" fill="${look.shirt}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M-30,-110 L30,-110" stroke="${shade(look.shirt, 0.18)}" stroke-width="5" opacity=".6"/>
    <rect x="-9" y="-196" width="18" height="16" rx="5" fill="${look.skin}" stroke="${INK}" stroke-width="4"/>
    <path d="M-12,-186 L0,-170 L12,-186" fill="none" stroke="${shade(look.shirt, 0.3)}" stroke-width="5" stroke-linejoin="round"/>`;
  const crownSvg = crown ? `<g transform="translate(0,-276)"><path d="M-26,0 L-30,-30 L-14,-12 L0,-38 L14,-12 L30,-30 L26,0 Z" fill="#ffd23f" stroke="#7a5a00" stroke-width="4" stroke-linejoin="round"/></g>` : "";
  const head = `<g${k("bow-head")}>${hairBack(look)}
      <ellipse cx="-33" cy="-228" rx="6" ry="9" fill="${look.skin}" stroke="${INK}" stroke-width="4"/><ellipse cx="33" cy="-228" rx="6" ry="9" fill="${look.skin}" stroke="${INK}" stroke-width="4"/>
      <ellipse cx="0" cy="-228" rx="34" ry="37" fill="${look.skin}" stroke="${INK}" stroke-width="5"/>
      ${back ? "" : `<g${k("bow-face")}>${face({ mood, blink, look: lookX, glasses: !!look.glasses })}</g>${hairFront(look)}`}
      <ellipse${k("bow-hair")} cx="0" cy="-232" rx="35" ry="38" fill="${look.hair}" stroke="${INK}" stroke-width="5" style="opacity:${back ? 1 : 0}"/>
      ${back && look.hairStyle === "long" ? hairBack(look) : ""}${crownSvg}</g>`;
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <ellipse cx="0" cy="8" rx="46" ry="9" fill="#000" opacity=".28"/>
    ${leg(-1, legL)}${leg(1, legR)}
    <g${k("bow-top")} transform="rotate(${lean} 0 ${hipY})">
      <g${k("bow-torso")}>${torso}${arm(-1, armL, "arm-l")}${arm(1, armR, "arm-r")}</g>
      ${head}
    </g></g>`;
}
