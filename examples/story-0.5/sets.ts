/** The film's sets, drawn as SVG strings (scene coordinates, 1920 × 1080, y down). */
import { C, FONT, H, MONO, W, esc, rect } from "./common";

const n = (x: number) => Math.round(x * 10) / 10;
/** A small deterministic random sequence. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------------
// Act I: the desk at night and the notebook page.
// ---------------------------------------------------------------------------------------------------

/** Ruled notebook paper over [x0, x1] × [y0, y1]: blue rules every `gap` from `first`, a red margin. */
export function paper(x0: number, y0: number, x1: number, y1: number, o: { gap?: number; first?: number; margin?: number | null; holes?: number | null } = {}) {
  const gap = o.gap ?? 60, first = o.first ?? 120;
  const rules: string[] = [];
  for (let y = first; y < y1; y += gap) if (y > y0) rules.push(`M${x0} ${y} H${x1}`);
  const margin = o.margin === null ? "" : `<path d="M${o.margin ?? 230} ${y0} V${y1}" stroke="${C.margin}" stroke-width="3"/>`;
  const holes = o.holes == null ? "" : Array.from({ length: Math.ceil((y1 - y0) / 180) }, (_, i) => `<circle cx="${o.holes}" cy="${y0 + 90 + i * 180}" r="22" fill="#d9d2c0"/>`).join("");
  return `${rect(x0, y0, x1 - x0, y1 - y0, C.paper)}<path d="${rules.join(" ")}" stroke="${C.rule}" stroke-width="2.4"/>${margin}${holes}`;
}

/** A pencil line with a slight hand wobble from (x0, y) to (x1, y). */
export function pencilLine(x0: number, x1: number, y: number, seed = 3, w = 4) {
  const r = rng(seed);
  let d = `M${x0} ${y}`;
  for (let x = x0; x < x1; x += 90) d += ` Q${n(x + 45)} ${n(y + (r() - 0.5) * 5)} ${n(x + 90)} ${n(y + (r() - 0.5) * 3)}`;
  return `<path d="${d}" fill="none" stroke="${C.pencil}" stroke-width="${w}" stroke-linecap="round" opacity="0.85"/>`;
}

/** Marker doodles in the page's margins: a star, a sun with a face, a cloud, a heart, curly braces. */
export function doodles(list: [string, number, number, number?][]) {
  const ink = `fill="none" stroke="${C.pencil}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`;
  const shapes: Record<string, string> = {
    star: `<path d="M0 -40 L11 -12 L40 -12 L17 6 L26 36 L0 18 L-26 36 L-17 6 L-40 -12 L-11 -12 Z" ${ink}/>`,
    sun: `<circle r="34" ${ink}/>${Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return `<path d="M${n(Math.cos(a) * 46)} ${n(Math.sin(a) * 46)} L${n(Math.cos(a) * 64)} ${n(Math.sin(a) * 64)}" ${ink}/>`; }).join("")}<circle cx="-11" cy="-6" r="3" fill="${C.pencil}"/><circle cx="11" cy="-6" r="3" fill="${C.pencil}"/><path d="M-13 10 Q0 22 13 10" ${ink}/>`,
    cloud: `<path d="M-60 20 Q-70 -10 -40 -14 Q-34 -44 -2 -36 Q14 -56 38 -36 Q66 -36 60 -8 Q78 14 52 22 Z" ${ink}/>`,
    heart: `<path d="M0 26 C-40 0 -34 -34 -12 -30 C-4 -28 0 -20 0 -14 C0 -20 4 -28 12 -30 C34 -34 40 0 0 26 Z" ${ink}/>`,
    braces: `<text x="0" y="16" text-anchor="middle" font-family="${MONO}" font-size="52" font-weight="700" fill="${C.pencil}" opacity="0.8">{ }</text>`,
    arrow: `<path d="M-60 10 Q0 -30 56 0 M40 -16 L58 0 L36 12" ${ink}/>`,
    spiral: `<path d="M0 0 Q10 -10 18 0 Q22 18 0 22 Q-28 20 -28 -6 Q-24 -38 8 -40 Q44 -36 44 2" ${ink}/>`,
  };
  return list.map(([k, x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s ?? 1})" opacity="0.8">${shapes[k]}</g>`).join("");
}

/** A coffee ring stain. */
export const coffeeRing = (x: number, y: number, r = 70) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#c8a77a" stroke-width="9" opacity="0.35"/><circle cx="${x + 6}" cy="${y - 4}" r="${r - 6}" fill="none" stroke="#c8a77a" stroke-width="3" opacity="0.3"/>`;

/** The desk at night: wall, window with the moon, the wooden desk top. The props on it are separate. */
export function deskRoom() {
  const r = rng(11);
  const stars = Array.from({ length: 26 }, () => `<circle cx="${n(150 + r() * 340)}" cy="${n(110 + r() * 270)}" r="${n(1 + r() * 2)}" fill="#fff" opacity="${n(0.4 + r() * 0.5)}"/>`).join("");
  const grain = Array.from({ length: 14 }, (_, i) => `<path d="M-200 ${700 + i * 30 + (i % 3) * 6} C400 ${690 + i * 30} 1200 ${716 + i * 30} 2200 ${700 + i * 30}" stroke="#5e3a26" stroke-width="2" fill="none" opacity="0.35"/>`).join("");
  return `${rect(-300, -300, W + 600, 1000, "#232a52")}
  ${Array.from({ length: 16 }, (_, i) => `<rect x="${-300 + i * 160}" y="-300" width="70" height="1000" fill="#262e58"/>`).join("")}
  <rect x="120" y="80" width="400" height="330" rx="10" fill="#141a3a" stroke="#3b4170" stroke-width="18"/>
  ${stars}<circle cx="420" cy="170" r="44" fill="#f6efd2"/><circle cx="402" cy="160" r="40" fill="#141a3a"/>
  <path d="M320 80 V410 M120 245 H520" stroke="#3b4170" stroke-width="10"/>
  <rect x="-300" y="640" width="${W + 600}" height="700" fill="#7a4f35"/>${grain}
  <rect x="-300" y="630" width="${W + 600}" height="18" fill="#946446"/>
  <path d="M-300 648 H${W + 300}" stroke="#4a2e1e" stroke-width="3"/>`;
}

/** The notebook, open on a wooden stand: two ruled pages, a spiral. Origin: the stand's foot centre. */
export function notebook() {
  const pg = (x: number) => `<g><rect x="${x}" y="-370" width="300" height="350" fill="${C.paper}"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${x + 10} ${-330 + i * 34} H${x + 290}" stroke="${C.rule}" stroke-width="1.6"/>`).join("")}</g>`;
  return `<g>
    <path d="M-330 0 L-300 -40 L300 -40 L330 0 Z" fill="#5b3a26"/>
    <rect x="-312" y="-382" width="624" height="372" rx="8" fill="#2d3e74"/>
    ${pg(-302)}${pg(2)}
    <path d="M-268 -370 V-20" stroke="${C.margin}" stroke-width="1.6"/><path d="M36 -370 V-20" stroke="${C.margin}" stroke-width="1.6"/>
    ${Array.from({ length: 11 }, (_, i) => `<ellipse cx="0" cy="${-356 + i * 32}" rx="10" ry="6" fill="none" stroke="#9aa0b0" stroke-width="4"/>`).join("")}
    <g transform="translate(-160 -250) scale(0.7)">${doodles([["star", 0, 0], ["spiral", 110, 40]])}</g>
    <g transform="translate(-170 -110) scale(0.6)">${doodles([["heart", 0, 0], ["cloud", 140, -10]])}</g>
    <path d="M10 -58 H292" stroke="${C.pencil}" stroke-width="2" opacity="0.8"/>
  </g>`;
}

/** The laptop: base on the desk, screen (dark editor) above. Origin: the base's front centre. */
export function laptop() {
  return `<g>
    <path d="M-300 0 L-270 -30 L270 -30 L300 0 Z" fill="#9aa3b5" stroke="#1d1b3a" stroke-width="4" stroke-linejoin="round"/>
    <rect x="-262" y="-372" width="524" height="346" rx="14" fill="#2b2f3d" stroke="#1d1b3a" stroke-width="4"/>
    <rect x="-246" y="-356" width="492" height="314" rx="4" fill="#12131f"/>
    <rect x="-246" y="-356" width="492" height="26" fill="#1c1e2e"/>
    <circle cx="-228" cy="-343" r="5" fill="#ff5f57"/><circle cx="-212" cy="-343" r="5" fill="#febc2e"/><circle cx="-196" cy="-343" r="5" fill="#28c840"/>
    <text x="0" y="-338" text-anchor="middle" font-family="${MONO}" font-size="12" fill="#8a8fb0">story.ts</text>
  </g>`;
}

/** Code lines on the laptop screen, one prop per line (so they can appear one by one). */
export function codeLine(text: string, color = "#e8e6ff", size = 15) {
  return `<text x="0" y="0" font-family="${MONO}" font-size="${size}" fill="${color}" xml:space="preserve">${esc(text)}</text>`;
}

/** The desk lamp. Origin: its base on the desk. */
export function deskLamp() {
  return `<g stroke="#1d1b3a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
    <ellipse cx="0" cy="-8" rx="70" ry="16" fill="#3a6f8f"/>
    <path d="M0 -14 L-40 -230 L120 -360" fill="none" stroke="#3a6f8f" stroke-width="14"/>
    <circle cx="-40" cy="-230" r="12" fill="#3a6f8f"/>
    <path d="M90 -400 L190 -330 L150 -280 L60 -350 Z" fill="#3a6f8f"/>
    <path d="M150 -280 Q120 -300 60 -350" fill="#fff6c8" stroke="none" opacity="0.9"/>
  </g>`;
}

/** A mug of pencils. Origin: its foot. */
export function pencilMug() {
  return `<g stroke="#1d1b3a" stroke-width="4" stroke-linejoin="round">
    <rect x="-22" y="-150" width="8" height="120" fill="#ffc93c" transform="rotate(-8)"/><rect x="4" y="-160" width="8" height="130" fill="#2ec4b6" transform="rotate(6)"/><rect x="18" y="-140" width="8" height="110" fill="#ff6b5b" transform="rotate(14)"/>
    <path d="M-40 -90 H40 L34 0 H-34 Z" fill="#f6efe0"/><path d="M40 -70 Q66 -64 60 -40 Q56 -24 37 -24" fill="none"/>
  </g>`;
}

/** The page's edge over the void: paper on the left, the sheet's cut edge, the colours of the worlds swirling below. */
export function vortex(cx: number, cy: number, R: number) {
  // A whirlpool of smooth spiral bands (a log spiral, tapering towards the eye) in two families —
  // the indigo of the void and the teal/violet of the worlds — with thin warm streaks between them
  // and a few scraps of paper being drawn in.
  const band = (a0: number, turn: number, width: number, r0: number, r1: number, steps = 56) => {
    const pt = (u: number, side: number) => {
      const r = r0 + (r1 - r0) * u ** 1.15;
      const a = a0 + turn * (1 - u) ** 1.6 + side * width * (0.25 + 0.75 * u);
      return `${n(cx + Math.cos(a) * r)} ${n(cy + Math.sin(a) * r)}`;
    };
    const out = Array.from({ length: steps + 1 }, (_, k) => pt(k / steps, 1));
    const back = Array.from({ length: steps + 1 }, (_, k) => pt(1 - k / steps, -1));
    return `M${out.join(" L")} L${back.join(" L")} Z`;
  };
  const fam = [["#3b2f8f", "#6a5ad8"], ["#1f8f9a", "#46d0c4"], ["#8a4fc0", "#c08ae8"]];
  const N = 9;
  const arms = Array.from({ length: N }, (_, i) => {
    const [deep, lit] = fam[i % 3];
    const a0 = (i / N) * Math.PI * 2;
    return `<path d="${band(a0, 2.6, 0.2, R * 0.08, R)}" fill="${deep}"/><path d="${band(a0 + 0.04, 2.6, 0.09, R * 0.08, R * 0.97)}" fill="${lit}" opacity="0.8"/>`;
  }).join("");
  const streaks = Array.from({ length: N }, (_, i) => {
    const a0 = ((i + 0.5) / N) * Math.PI * 2;
    return `<path d="${band(a0, 2.6, 0.012, R * 0.14, R * 0.9)}" fill="${i % 2 ? "#ffc93c" : "#ff9ad5"}" opacity="0.75"/>`;
  }).join("");
  const r = rng(77);
  const scraps = Array.from({ length: 10 }, () => {
    const a = r() * Math.PI * 2, d = R * (0.3 + r() * 0.6), s = 10 + r() * 16;
    return `<rect x="${n(cx + Math.cos(a) * d - s / 2)}" y="${n(cy + Math.sin(a) * d - s * 0.65)}" width="${n(s)}" height="${n(s * 1.3)}" fill="#fbf8ef" stroke="#3a3846" stroke-width="2" transform="rotate(${n((a * 180) / Math.PI + 30)} ${n(cx + Math.cos(a) * d)} ${n(cy + Math.sin(a) * d)})" opacity="${n(0.55 + r() * 0.4)}"/>`;
  }).join("");
  return `<defs><radialGradient id="vx" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fffbe8"/><stop offset="0.12" stop-color="#ffe9a8"/><stop offset="0.35" stop-color="#7f6ee0"/><stop offset="1" stop-color="#2b2766"/></radialGradient>
    <radialGradient id="vxCore" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#fff2c4" stop-opacity="0.9"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#vx)"/>${arms}${streaks}${scraps}<circle cx="${cx}" cy="${cy}" r="${n(R * 0.3)}" fill="url(#vxCore)"/>`;
}

// ---------------------------------------------------------------------------------------------------
// Act II, world 1: Cartoon Town (modern TV-cartoon style: flat colours, one ink line).
// ---------------------------------------------------------------------------------------------------
const INK = "#2a2440";
const inked = `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`;

/** Town: sky and clouds (far, parallax 0.1). */
export const townSky = () => `<defs><linearGradient id="tsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd0f0"/><stop offset="1" stop-color="#dff3fb"/></linearGradient></defs>
  ${rect(-600, -400, 4000, 1600, "url(#tsky)")}
  ${[[200, 130, 1], [900, 90, 1.3], [1500, 170, 0.9], [2300, 110, 1.1], [2900, 160, 1]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff"><ellipse rx="90" ry="34"/><ellipse cx="-50" cy="8" rx="56" ry="28"/><ellipse cx="54" cy="10" rx="60" ry="26"/></g>`).join("")}`;

/** Town: a far row of pale buildings (parallax 0.45). */
export function townFar() {
  const r = rng(21);
  let x = -600, s = "";
  while (x < 3600) {
    const w = 160 + r() * 140, h = 220 + r() * 260;
    s += `<rect x="${n(x)}" y="${n(760 - h)}" width="${n(w)}" height="${n(h + 40)}" fill="#c9d8ee"/>`;
    for (let wy = 760 - h + 30; wy < 720; wy += 60) for (let wx = x + 20; wx < x + w - 30; wx += 46) s += `<rect x="${n(wx)}" y="${n(wy)}" width="22" height="30" fill="#b3c6e4"/>`;
    x += w + 10 + r() * 30;
  }
  return s;
}

/**
 * A shop front at real size for actors at scale 0.62 (about 200 px a metre): the wall's foot at
 * y 780, a 2.1 m door, a shop window from 0.8 m to 2.3 m, a striped awning above it, a sign board,
 * and the first floor's windows going up out of the frame.
 */
function shop(x: number, w: number, color: string, awning: string, sign: string, window: string) {
  const B = 780;
  const dx = x + w - 250, wx = x + 40, ww = w - 340;
  const k = Math.floor(w / 56);
  const sw = w / k;
  const stripes = Array.from({ length: k }, (_, i) => (i % 2 ? `<path d="M${n(x + i * sw - 14 + (28 * i) / k)} 250 h${n(sw + 28 / k)} L${n(x + (i + 1) * sw)} 330 h${n(-sw)} Z" fill="#fff"/>` : "")).join("");
  const upper = [0.18, 0.5, 0.82].map((f) => `<rect x="${n(x + w * f - 70)}" y="-250" width="140" height="190" fill="#cfeaf6"/><rect x="${n(x + w * f - 84)}" y="-60" width="168" height="16" fill="#fbf6ea"/>`).join("");
  return `<g ${inked}>
    <rect x="${x}" y="-700" width="${w}" height="${B + 700}" fill="${color}"/>
    ${upper}
    <rect x="${x + 50}" y="100" width="${w - 100}" height="110" rx="14" fill="#fbf6ea"/>
    <path d="M${x - 14} 250 H${x + w + 14} L${x + w} 330 H${x} Z" fill="${awning}"/>
  </g>${stripes}<path d="M${x - 14} 250 H${x + w + 14} L${x + w} 330 H${x} Z" fill="none" ${inked}/>
  <text x="${x + w / 2}" y="176" text-anchor="middle" font-family="${FONT}" font-size="64" font-weight="800" fill="${INK}">${esc(sign)}</text>
  <g ${inked}><rect x="${wx}" y="370" width="${ww}" height="250" fill="#cfeaf6"/><rect x="${wx - 10}" y="620" width="${ww + 20}" height="16" fill="#fbf6ea"/>
    <rect x="${dx}" y="360" width="200" height="${B - 360}" fill="#7a4f35"/><rect x="${dx + 30}" y="390" width="140" height="150" fill="#cfeaf6"/></g>
  <path d="M${wx + 30} 390 l60 -0 M${wx + 30} 410 l30 0" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity="0.8"/>
  <g transform="translate(${wx + ww / 2} 610)">${window}</g>
  <circle cx="${dx + 170}" cy="600" r="8" fill="${INK}"/>`;
}

/** Bread loaves on a bakery's window shelf (origin: the shelf's centre; a loaf is about 30 cm). */
const breadWindow = `<g ${inked}><rect x="-160" y="-6" width="320" height="12" fill="#b07a4a"/>
  <ellipse cx="-100" cy="-28" rx="34" ry="20" fill="#e0a45a"/><ellipse cx="-20" cy="-30" rx="38" ry="22" fill="#d39448"/><ellipse cx="60" cy="-28" rx="34" ry="20" fill="#e0a45a"/><circle cx="125" cy="-24" r="18" fill="#c9843c"/>
  <path d="M-116 -34 l10 -8 M-98 -36 l10 -8 M-36 -36 l10 -8 M-16 -38 l10 -8 M44 -34 l10 -8 M62 -36 l10 -8" stroke-width="3"/></g>`;
const flowerWindow = `<g ${inked}><rect x="-160" y="-6" width="320" height="12" fill="#6a8f4a"/>${[-120, -50, 20, 90].map((fx, i) => `<rect x="${fx}" y="-46" width="36" height="40" fill="${["#ff6b5b", "#ffc93c", "#c39bf0", "#ff9ad5"][i]}"/><circle cx="${fx + 10}" cy="-62" r="14" fill="${["#ffd1e8", "#fff3a8", "#ff8a7a", "#ffc93c"][i]}"/><circle cx="${fx + 28}" cy="-56" r="12" fill="${["#ffc93c", "#ff9ad5", "#fff3a8", "#ff6b5b"][i]}"/>`).join("")}</g>`;
const cupWindow = `<g ${inked}><rect x="-160" y="-6" width="320" height="12" fill="#8a5a3a"/>${[-100, 0, 100].map((cx) => `<path d="M${cx - 20} -40 H${cx + 20} L${cx + 15} -6 H${cx - 15} Z" fill="#fbf6ea"/><path d="M${cx + 18} -34 q14 4 0 16" fill="none"/>`).join("")}</g>`;
const bookWindow = `<g ${inked}><rect x="-160" y="-6" width="320" height="12" fill="#8a5a3a"/>${[-130, -100, -70, -40, 10, 40, 70, 110].map((bx, i) => `<rect x="${bx}" y="${-50 + (i % 3) * 6}" width="26" height="${44 - (i % 3) * 6}" fill="${["#e2584a", "#2ec4b6", "#ffc93c", "#5b4bc4"][i % 4]}"/>`).join("")}</g>`;
const toyWindow = `<g ${inked}><rect x="-160" y="-6" width="320" height="12" fill="#8a5a3a"/><circle cx="-90" cy="-30" r="24" fill="#e2584a"/><path d="M-90 -54 V-6 M-114 -30 H-66" fill="none" stroke-width="3"/>
  <rect x="-30" y="-50" width="44" height="44" fill="#ffc93c"/><text x="-8" y="-18" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="900" stroke="none" fill="${INK}">A</text><path d="M60 -6 l20 -50 l20 50 Z" fill="#2ec4b6"/></g>`;

/** Town: the street's buildings (parallax 1), the park and its gate, the sidewalk and the road. */
export const TOWN_GROUND = 960;
/** The park gate's posts (x) and where the street ends. */
export const PARK_GATE: [number, number] = [3460, 3860];
export function townStreet() {
  const houses = [
    shop(-700, 760, "#a6d39a", "#2ec4b6", "BOOKS", bookWindow),
    shop(80, 780, "#f2b544", "#ff6b5b", "BAKERY", breadWindow),
    shop(880, 740, "#8fb8de", "#5b4bc4", "CAFÉ", cupWindow),
    shop(1640, 780, "#f29e8e", "#2ec4b6", "FLOWERS", flowerWindow),
    shop(2440, 760, "#c7b2ea", "#ffc93c", "TOYS", toyWindow),
  ].join("");
  const [g0, g1] = PARK_GATE;
  const rail = (a: number, b: number) => Array.from({ length: Math.floor((b - a) / 34) }, (_, i) => `<path d="M${a + 17 + i * 34} 780 V560" stroke="#3c4256" stroke-width="7"/><circle cx="${a + 17 + i * 34}" cy="556" r="7" fill="#3c4256" stroke="none"/>`).join("");
  const park = `<g ${inked}>
    <rect x="3220" y="520" width="2000" height="260" fill="#7cbf5a"/>
    ${[3330, 3700, 4080, 4420, 4800, 5100].map((tx, i) => `<rect x="${tx - 22}" y="${300 + (i % 2) * 40}" width="44" height="${480 - (i % 2) * 40}" fill="#8a5a3a"/><circle cx="${tx}" cy="${250 + (i % 2) * 40}" r="${170 + (i % 3) * 24}" fill="${["#5aa84a", "#6cba58", "#4f9a44"][i % 3]}"/>`).join("")}
  </g>
  <path d="M3220 560 H${g0} M${g1} 560 H5220" stroke="#3c4256" stroke-width="7"/><path d="M3220 740 H${g0} M${g1} 740 H5220" stroke="#3c4256" stroke-width="7"/>
  ${rail(3220, g0)}${rail(g1, 5220)}
  <g ${inked}><rect x="${g0 - 30}" y="380" width="60" height="400" fill="#c9c2b4"/><rect x="${g1 - 30}" y="380" width="60" height="400" fill="#c9c2b4"/>
    <rect x="${g0 - 40}" y="360" width="80" height="30" fill="#e3ddd0"/><rect x="${g1 - 40}" y="360" width="80" height="30" fill="#e3ddd0"/></g>
  <path d="M${g0 + 30} 430 Q${(g0 + g1) / 2} 330 ${g1 - 30} 430" fill="none" stroke="#3c4256" stroke-width="12"/>
  <text x="${(g0 + g1) / 2}" y="420" text-anchor="middle" font-family="${FONT}" font-size="44" font-weight="800" fill="${INK}">PARK</text>`;
  const ground = `${rect(-900, 780, 6400, 260, "#e3ddd0")}<path d="M-900 780 H5500" stroke="${INK}" stroke-width="5"/>
    ${Array.from({ length: 54 }, (_, i) => `<path d="M${-900 + i * 120} 786 L${-960 + i * 120} 1035" stroke="#cfc7b6" stroke-width="3"/>`).join("")}
    ${rect(-900, 1035, 6400, 34, "#bdb6a8")}<path d="M-900 1035 H5500" stroke="${INK}" stroke-width="4"/>
    ${rect(-900, 1069, 6400, 600, "#6f7486")}${Array.from({ length: 34 }, (_, i) => `<path d="M${-860 + i * 200} 1210 h110" stroke="#f4efe4" stroke-width="12" stroke-linecap="round"/>`).join("")}`;
  return houses + park + ground;
}

/** A street lamp (4.5 m, seen close: foreground). Origin: the foot. */
export const streetLamp = () => `<g ${inked}><rect x="-14" y="-1000" width="28" height="1000" fill="#3c4256"/><rect x="-34" y="-30" width="68" height="30" fill="#3c4256"/>
  <path d="M-52 -1000 L52 -1000 L34 -1070 L-34 -1070 Z" fill="#3c4256"/><ellipse cx="0" cy="-1006" rx="36" ry="13" fill="#ffe9a8"/></g>`;
/** A bus stop sign (2.5 m). Origin: the pole's foot. */
export const busStop = () => `<g ${inked}><rect x="-8" y="-480" width="16" height="480" fill="#5a6070"/><circle cx="0" cy="-500" r="50" fill="#e2584a"/>
  <text x="0" y="-488" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="900" fill="#fff" stroke="none">BUS</text></g>`;

/** A glowing rift between worlds: a vertical oval of swirling light. Origin: its foot. */
/**
 * A rift between the worlds: a tall almond-shaped tear, its edge a bright rim, looking into a glowing
 * tunnel (nested almonds closing in on a white-hot core, a slow swirl of light), sparkles around it.
 * `hue`: the light near the core, the tunnel and the rim/glow. Standing on its bottom point at 0, 0.
 */
export function portal(h = 440, hue: [string, string, string] = ["#7ef0ff", "#c39bf0", "#ff9ad5"]) {
  const w = h * 0.5;
  const id = `pg${h}${hue.join("").replace(/#/g, "")}`;
  const cy = -h / 2;
  /** An almond (pointed top and bottom) of height `hh` and width `ww` around the centre. */
  const almond = (hh: number, ww: number) => {
    const t = cy - hh / 2, b = cy + hh / 2, k = ww * 0.68;
    return `M0 ${n(t)} C${n(k)} ${n(t + hh * 0.18)} ${n(k)} ${n(b - hh * 0.18)} 0 ${n(b)} C${n(-k)} ${n(b - hh * 0.18)} ${n(-k)} ${n(t + hh * 0.18)} 0 ${n(t)} Z`;
  };
  const rings = [0.8, 0.62, 0.45, 0.3].map((f, i) => `<path d="${almond(h * f, w * f)}" fill="none" stroke="#ffffff" stroke-width="${n(3.2 - i * 0.5)}" opacity="${n(0.55 - i * 0.1)}"/>`).join("");
  // The swirl: arcs of light curling in towards the core, clipped to the opening.
  const swirl = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    const p = (rr: number, da: number) => `${n(Math.cos(a + da) * rr * w * 0.5)} ${n(cy + Math.sin(a + da) * rr * h * 0.5)}`;
    return `<path d="M${p(0.95, 0)} Q${p(0.75, 0.9)} ${p(0.35, 1.6)}" fill="none" stroke="${i % 2 ? hue[0] : "#ffffff"}" stroke-width="5" stroke-linecap="round" opacity="0.55"/>`;
  }).join("");
  const star = (x: number, y: number, s: number) => `<path d="M${n(x)} ${n(y - s)} Q${n(x + s * 0.18)} ${n(y - s * 0.18)} ${n(x + s)} ${n(y)} Q${n(x + s * 0.18)} ${n(y + s * 0.18)} ${n(x)} ${n(y + s)} Q${n(x - s * 0.18)} ${n(y + s * 0.18)} ${n(x - s)} ${n(y)} Q${n(x - s * 0.18)} ${n(y - s * 0.18)} ${n(x)} ${n(y - s)} Z" fill="#ffffff"/>`;
  return `<defs>
    <radialGradient id="${id}g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${hue[2]}" stop-opacity="0.55"/><stop offset="0.6" stop-color="${hue[1]}" stop-opacity="0.22"/><stop offset="1" stop-color="${hue[1]}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}t" cx="0.5" cy="0.5" r="0.55"><stop offset="0" stop-color="#ffffff"/><stop offset="0.18" stop-color="${hue[0]}"/><stop offset="0.6" stop-color="${hue[1]}"/><stop offset="1" stop-color="#2b2766"/></radialGradient>
    <clipPath id="${id}c"><path d="${almond(h, w)}"/></clipPath></defs>
    <ellipse cx="0" cy="${n(cy)}" rx="${n(w * 1.15)}" ry="${n(h * 0.68)}" fill="url(#${id}g)"/>
    <ellipse cx="0" cy="-2" rx="${n(w * 0.55)}" ry="${n(h * 0.035)}" fill="${hue[1]}" opacity="0.35"/>
    <path d="${almond(h, w)}" fill="url(#${id}t)"/>
    <g clip-path="url(#${id}c)">${swirl}${rings}</g>
    <ellipse cx="0" cy="${n(cy)}" rx="${n(w * 0.11)}" ry="${n(h * 0.1)}" fill="#ffffff" opacity="0.9"/>
    <path d="${almond(h, w)}" fill="none" stroke="${hue[2]}" stroke-width="10" opacity="0.7"/>
    <path d="${almond(h, w)}" fill="none" stroke="#ffffff" stroke-width="3.5"/>
    ${star(w * 0.62, cy - h * 0.3, 14)}${star(-w * 0.7, cy + h * 0.05, 10)}${star(w * 0.5, cy + h * 0.32, 8)}${star(-w * 0.45, cy - h * 0.42, 7)}`;
}

// ---------------------------------------------------------------------------------------------------
// Act II, world 2: the Painted Meadow (soft gradients and no ink, golden hour).
// ---------------------------------------------------------------------------------------------------
/** A soft rolling ridge from x0 to x1 around `y` with `amp` swell, filled to the bottom. */
function ridge(x0: number, x1: number, y: number, amp: number, seed: number, fill: string, bottom = 1600) {
  const r = rng(seed);
  const pts: string[] = [];
  const step = 260;
  let prev = y;
  pts.push(`M${x0} ${bottom} L${x0} ${n(y)}`);
  for (let x = x0; x < x1; x += step) {
    const next = y + (r() - 0.5) * 2 * amp;
    pts.push(`C${n(x + step * 0.45)} ${n(prev)} ${n(x + step * 0.55)} ${n(next)} ${n(x + step)} ${n(next)}`);
    prev = next;
  }
  pts.push(`L${x1} ${bottom} Z`);
  return `<path d="${pts.join(" ")}" fill="${fill}"/>`;
}

/** Meadow: the sky at golden hour, a low sun and soft clouds (parallax 0.05). */
export const meadowSky = () => `<defs><linearGradient id="msky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f9fd8"/><stop offset="0.55" stop-color="#f6c99a"/><stop offset="1" stop-color="#ffe7b8"/></linearGradient>
  <radialGradient id="msun"><stop offset="0" stop-color="#fff8e0"/><stop offset="0.3" stop-color="#ffe9a8" stop-opacity="0.9"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient></defs>
  ${rect(-800, -600, 4000, 1800, "url(#msky)")}<circle cx="1300" cy="560" r="300" fill="url(#msun)"/>
  ${[[300, 220, 1.2], [900, 140, 0.9], [1800, 250, 1.4], [2500, 160, 1]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff4e4" opacity="0.75"><ellipse rx="150" ry="38"/><ellipse cx="-70" cy="-14" rx="80" ry="34"/><ellipse cx="60" cy="-22" rx="90" ry="40"/></g>`).join("")}`;

/** Storm clouds rolling in (a layer faded in over the sky). */
export const stormClouds = () => `<defs><linearGradient id="storm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3346"/><stop offset="1" stop-color="#5a6074"/></linearGradient></defs>
  ${rect(-800, -600, 4400, 1800, "url(#storm)")}
  ${Array.from({ length: 14 }, (_, i) => `<ellipse cx="${-600 + i * 300}" cy="${120 + (i % 3) * 50}" rx="260" ry="90" fill="${i % 2 ? "#3a4256" : "#474e64"}"/>`).join("")}`;

/** Meadow: far mountains (parallax 0.2), hills (0.5), the meadow (1) with flowers. */
export const meadowFar = () => `${ridge(-800, 3200, 640, 90, 4, "#a9a6c9")}${ridge(-800, 3200, 700, 50, 8, "#c7b6c4")}`;
export const meadowHills = () => `<defs><linearGradient id="mhill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9c86e"/><stop offset="1" stop-color="#7fa04f"/></linearGradient></defs>
  ${ridge(-800, 4400, 780, 50, 12, "url(#mhill)")}
  ${Array.from({ length: 9 }, (_, i) => `<g transform="translate(${-500 + i * 560} ${740 + (i % 2) * 20})"><rect x="-8" y="-60" width="16" height="70" fill="#6b5236"/><ellipse cx="0" cy="-90" rx="${50 + (i % 3) * 12}" ry="${54 + (i % 2) * 10}" fill="#6d9348"/><ellipse cx="-14" cy="-102" rx="26" ry="22" fill="#8bb05a"/></g>`).join("")}`;
export const MEADOW_GROUND = 960;
export function meadowField() {
  const r = rng(31);
  const flowers = Array.from({ length: 160 }, () => {
    const x = -800 + r() * 5600, y = 880 + r() * 420;
    const c = ["#ffe066", "#ffffff", "#f7a1c4", "#c9a7ff"][Math.floor(r() * 4)];
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(4 + r() * 4)}" fill="${c}" opacity="0.9"/>`;
  }).join("");
  const tufts = Array.from({ length: 120 }, () => {
    const x = -800 + r() * 5600, y = 870 + r() * 440;
    return `<path d="M${n(x - 10)} ${n(y)} q6 -24 10 -30 q4 6 10 30 Z" fill="#5f8a3c" opacity="0.6"/>`;
  }).join("");
  return `<defs><linearGradient id="mfield" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc15e"/><stop offset="1" stop-color="#5d8a3a"/></linearGradient></defs>
    ${ridge(-800, 4800, 860, 18, 21, "url(#mfield)", 1700)}${tufts}${flowers}
    <path d="M-800 990 C 400 960, 1400 1010, 2600 975 S 4200 990, 4800 980" fill="none" stroke="#d8c08a" stroke-width="70" opacity="0.55" stroke-linecap="round"/>`;
}
/** The big oak on the meadow. Origin: the trunk's foot. */
export const oak = () => `<defs><radialGradient id="oakLeaf" cx="0.4" cy="0.35"><stop offset="0" stop-color="#9cc464"/><stop offset="1" stop-color="#4f7a34"/></radialGradient></defs>
  <path d="M-46 0 C-40 -120 -36 -260 -30 -380 L30 -380 C36 -260 40 -120 50 0 Z" fill="#6b4a2e"/><path d="M-30 -300 C-90 -360 -140 -400 -170 -440 M24 -320 C90 -380 130 -420 170 -470" stroke="#6b4a2e" stroke-width="26" stroke-linecap="round" fill="none"/>
  <g fill="url(#oakLeaf)"><circle cx="0" cy="-560" r="210"/><circle cx="-190" cy="-470" r="150"/><circle cx="190" cy="-480" r="160"/><circle cx="-90" cy="-690" r="140"/><circle cx="120" cy="-680" r="150"/></g>
  <ellipse cx="0" cy="6" rx="190" ry="22" fill="#3d5a28" opacity="0.35"/>`;
/** A burnt oak (after the strike), drawn over the green one. */
export const oakBurnt = () => `<path d="M-46 0 C-40 -120 -36 -260 -30 -380 L30 -380 C36 -260 40 -120 50 0 Z" fill="#2a211c"/><path d="M-30 -300 C-90 -360 -140 -400 -170 -440 M24 -320 C90 -380 130 -420 170 -470" stroke="#2a211c" stroke-width="26" stroke-linecap="round" fill="none"/>
  <g fill="#3b3a30"><circle cx="-60" cy="-540" r="120"/><circle cx="110" cy="-560" r="110"/><circle cx="-160" cy="-470" r="80"/></g>`;
/** A wooden fence segment (1.1 m). Origin: its left foot. */
export const fence = (w = 900) => `<g fill="#9a7a52">${Array.from({ length: Math.floor(w / 150) + 1 }, (_, i) => `<rect x="${i * 150 - 9}" y="-230" width="18" height="230" rx="4"/>`).join("")}<rect x="-10" y="-200" width="${w + 20}" height="16" rx="6"/><rect x="-10" y="-110" width="${w + 20}" height="16" rx="6"/></g>`;
/** A stone in the grass that trips a runner. Origin: its foot. */
export const stone = () => `<path d="M-36 0 C-34 -22 -12 -32 6 -30 C26 -28 38 -14 36 0 Z" fill="#8f8a80"/><path d="M-20 -20 C-8 -28 6 -28 14 -24" stroke="#b8b3a8" stroke-width="5" fill="none" stroke-linecap="round"/>`;

// ---------------------------------------------------------------------------------------------------
// Act II, world 3: Neon Alley (anime TV look: cel tones, rain, neon at night).
// ---------------------------------------------------------------------------------------------------
export const ALLEY_GROUND = 980;
/** The alley's dead end: the wall at x = ALLEY_END. */
export const ALLEY_END = 1880;
/** The night sky and far towers seen above the alley (parallax 0.3). */
export function alleyFar() {
  const r = rng(51);
  let s = `<defs><linearGradient id="nsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0f2a"/><stop offset="1" stop-color="#3a2a5c"/></linearGradient></defs>${rect(-800, -600, 3600, 1800, "url(#nsky)")}`;
  for (let x = -800; x < 2800; x += 140 + r() * 80) {
    const h = 300 + r() * 420, w = 110 + r() * 90;
    s += `<rect x="${n(x)}" y="${n(760 - h)}" width="${n(w)}" height="${n(h + 300)}" fill="#1a1838"/>`;
    for (let wy = 780 - h; wy < 740; wy += 34) for (let wx = x + 12; wx < x + w - 14; wx += 26) if (r() < 0.3) s += `<rect x="${n(wx)}" y="${n(wy)}" width="12" height="16" fill="${r() < 0.5 ? "#ffd27a" : "#7ef0ff"}" opacity="0.7"/>`;
  }
  return s;
}
/** The alley walls (brick, cel-shaded), a fire escape, pipes, bins and the neon signs' boards. */
export function alleyWalls() {
  const E = ALLEY_END, G = ALLEY_GROUND;
  const bricks = (x0: number, x1: number, y0: number, y1: number, c: string, d: string) => {
    let s = rect(x0, y0, x1 - x0, y1 - y0, c);
    for (let y = y0, row = 0; y < y1; y += 34, row++) {
      s += `<path d="M${x0} ${y} H${x1}" stroke="${d}" stroke-width="3"/>`;
      for (let x = x0 + (row % 2) * 40; x < x1; x += 80) s += `<path d="M${x} ${y} V${y + 34}" stroke="${d}" stroke-width="3"/>`;
    }
    return s;
  };
  return `${bricks(-800, 1100, -600, G - 120, "#4a3350", "#3a2640")}
    ${bricks(1100, E, -100, G - 120, "#3d2c4a", "#2f2138")}
    ${bricks(E, E + 900, -600, G + 400, "#2e2340", "#231a32")}
    <rect x="1100" y="-600" width="${E - 1100}" height="500" fill="#2a2140"/>
    <path d="M${E} -600 V${G}" stroke="#15101f" stroke-width="10"/>
    <rect x="-800" y="${G - 130}" width="${E + 800}" height="16" fill="#2a1d30"/>
    <g stroke="#15101f" stroke-width="4">
      <rect x="160" y="380" width="200" height="260" fill="#2a3a5c"/><path d="M160 510 H360 M260 380 V640"/><rect x="150" y="640" width="220" height="16" fill="#3a2a40"/>
      <rect x="700" y="160" width="420" height="20" fill="#3a3550"/>${Array.from({ length: 12 }, (_, i) => `<path d="M${710 + i * 36} 180 V100"/>`).join("")}<path d="M700 100 H1120"/>
      <path d="M1040 180 L1180 560 M1080 180 L1220 560" /><path d="M1160 560 H1260"/>
      <rect x="-40" y="-600" width="26" height="${G - 120 + 600}" fill="#5a5f74"/><rect x="-52" y="300" width="50" height="22" fill="#5a5f74"/>
    </g>
    <g stroke="#15101f" stroke-width="4"><rect x="420" y="${G - 140}" width="170" height="150" rx="8" fill="#2f6b5a"/><rect x="408" y="${G - 156}" width="194" height="26" rx="6" fill="#3d8a72"/>
    <rect x="620" y="${G - 110}" width="120" height="120" rx="6" fill="#5a5f74"/></g>
    <rect x="-800" y="${G - 120}" width="${E + 800}" height="560" fill="#2a2a3c"/>
    <path d="M-800 ${G - 120} H${E}" stroke="#15101f" stroke-width="6"/>
    ${Array.from({ length: 6 }, (_, i) => `<ellipse cx="${-300 + i * 420}" cy="${G + 40 + (i % 2) * 60}" rx="${110 + (i % 3) * 30}" ry="16" fill="#46466a" opacity="0.8"/>`).join("")}`;
}
/** A neon sign: glowing tube text on a dark board. Origin: the board's centre. */
export const neon = (text: string, color: string, w = 360) => `<rect x="${-w / 2}" y="-60" width="${w}" height="120" rx="14" fill="#1a1428" stroke="#15101f" stroke-width="4"/>
  <text x="0" y="22" text-anchor="middle" font-family="${FONT}" font-size="64" font-weight="800" font-style="italic" fill="none" stroke="${color}" stroke-width="12" opacity="0.35">${esc(text)}</text>
  <text x="0" y="22" text-anchor="middle" font-family="${FONT}" font-size="64" font-weight="800" font-style="italic" fill="#ffffff" stroke="${color}" stroke-width="3">${esc(text)}</text>`;
/** A wooden crate (0.65 m): cel-shaded planks. Centred on its middle (it is a rigid body). */
export const crate = (s = 150) => {
  const h = s / 2;
  return `<g stroke="#2a1a14" stroke-width="4" stroke-linejoin="round"><rect x="${-h}" y="${-h}" width="${s}" height="${s}" fill="#c48a52"/>
  <path d="M${-h} ${-h} H${h} V${-h + 14} H${-h} Z M${-h} ${h - 14} H${h} V${h} H${-h} Z" fill="#a46e3c"/>
  <path d="M${-h + 6} ${-h + 18} L${h - 6} ${h - 18}" stroke-width="10" stroke="#a46e3c"/><path d="M${-h + 6} ${-h + 18} L${h - 6} ${h - 18}" stroke-width="3" fill="none"/>
  <path d="M${h - 24} ${-h + 18} V${h - 18}" stroke="#e0b07a" stroke-width="6"/></g>`;
};

// ---------------------------------------------------------------------------------------------------
// Act III: dawn on a hill (anime film look: soft gradients, a low sun, haze).
// ---------------------------------------------------------------------------------------------------
export const DAWN_GROUND = 930;
/** The dawn sky, in scene units (a cover drawn with `dawnSkyFill` matches it while the camera rests). */
export const dawnSkyDefs = `<defs><linearGradient id="dawn" gradientUnits="userSpaceOnUse" x1="0" y1="-300" x2="0" y2="1000"><stop offset="0" stop-color="#7b86c9"/><stop offset="0.5" stop-color="#e9b2c6"/><stop offset="0.85" stop-color="#ffd9a8"/><stop offset="1" stop-color="#fff0cf"/></linearGradient>
  <radialGradient id="dsun"><stop offset="0" stop-color="#fffbe8"/><stop offset="0.25" stop-color="#fff0c0"/><stop offset="1" stop-color="#ffd9a8" stop-opacity="0"/></radialGradient></defs>`;
export const dawnSky = () => `${dawnSkyDefs}${rect(-600, -400, 3200, 1800, "url(#dawn)")}
  ${[[300, 180, 1.4], [1250, 120, 1.1], [1700, 260, 0.9]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff3ec" opacity="0.55"><ellipse rx="190" ry="26"/><ellipse cx="-60" cy="-12" rx="90" ry="22"/></g>`).join("")}`;
export const dawnSun = () => `<circle r="320" fill="url(#dsun)"/><circle r="70" fill="#fffbe8"/>`;
export const dawnHills = () => `${ridge(-600, 2600, 760, 40, 61, "#b9a6c9")}${ridge(-600, 2600, 820, 30, 63, "#9fb58f")}`;
export function dawnHill() {
  const G = DAWN_GROUND;
  const r = rng(71);
  const grass = Array.from({ length: 90 }, () => {
    const x = -500 + r() * 2900, y = G - 10 + r() * 300;
    return `<path d="M${n(x)} ${n(y)} q3 -18 6 -22 q3 6 6 22 Z" fill="#5e8f4e" opacity="0.5"/>`;
  }).join("");
  return `<defs><linearGradient id="dhill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fbf6f"/><stop offset="1" stop-color="#4f7f45"/></linearGradient></defs>
    <path d="M-600 1500 L-600 ${G + 80} C 0 ${G - 30}, 400 ${G - 10}, 960 ${G - 12} S 1900 ${G - 30}, 2600 ${G + 90} L2600 1500 Z" fill="url(#dhill)"/>${grass}
    <g transform="translate(1560 ${G - 4})"><path d="M-14 0 C-10 -80 -8 -160 -4 -230 L8 -230 C12 -160 14 -80 18 0 Z" fill="#5a4636"/>
    <g fill="#6f9d5c" opacity="0.95"><circle cx="0" cy="-300" r="110"/><circle cx="-90" cy="-250" r="80"/><circle cx="90" cy="-255" r="85"/></g><g fill="#8dbb72"><circle cx="-30" cy="-330" r="50"/><circle cx="50" cy="-300" r="40"/></g></g>`;
}

export { FONT };
