/**
 * The film's two city sets, drawn as SVG layers in depth (the camera stands on the near pavement
 * and looks across the street):
 *
 *   sky (0) → skyline (0.3) → the buildings across the street and their pavement (0.72) → the road
 *   with its lanes (0.88) → the near pavement (1) → street furniture on it (1, drawn in front of the
 *   traffic) → the foreground (1.35, in front of everyone: lamp posts and trees sliding past).
 *
 *   avenue  Main Street: a long row of shops (café, bakery, books, flowers, pizza, a hotel), for the
 *           run along the pavement with the camera following.
 *   stop    The bus stop a block further, one screen wide: a portable toilet (a fixture) at its
 *           left end, the shelter and its bench, a lamp, and at its right end the stop's pole,
 *           where the bus pulls in (the `busStop` mark) — the toilet a whole picture away from it.
 *
 * Scale: the cast stands at scale 0.55 (about 177 px to the metre) on the near pavement, feet at
 * y = 930. The far side is about 0.38 of that (a wide street): shop doors 150 px, storeys 200 px.
 */
import type { SetDef, SetLayer } from "@anime-studio/director";
import { INK } from "./rigs";

export const W = 1920, H = 1080;
export const GROUND = 930;
export const FAR_BASE = 640; // the buildings' base line, the far pavement's back edge
export const KERB = 884; // the near kerb (the road's near edge)
const NEAR_LANE = 874, FAR_LANE = 742;

/** A layer of a set (the director's, with the name the desktop app shows): `z` is where it is drawn among the actors. */
export type Layer = SetLayer & { name: string; parallax: number };
const setLayers = (layers: Layer[]): SetLayer[] => layers.map(({ name: _name, ...l }) => l);

// ── Small drawing helpers ────────────────────────────────────────────────────────────────────
const ln = (w = 3) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"`;
const FONT = "Avenir Next, Helvetica Neue, Arial";
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length) % l.length];

function sky(x0: number, x1: number, sun: [number, number]): string {
  const clouds = [[-200, 150, 1.1], [520, 90, 0.8], [1180, 170, 1.25], [1700, 80, 0.9], [2400, 140, 1], [3100, 100, 0.85], [3800, 160, 1.1]]
    .map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fbfdff" opacity="0.92"><ellipse cx="0" cy="0" rx="90" ry="34"/><ellipse cx="60" cy="-18" rx="64" ry="40"/><ellipse cx="-56" cy="-10" rx="52" ry="30"/><ellipse cx="120" cy="4" rx="58" ry="26"/></g>`)
    .join("");
  return `<defs><linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcbef"/><stop offset="0.7" stop-color="#cdeaf8"/><stop offset="1" stop-color="#f6ecd6"/></linearGradient></defs>`
    + `<rect x="${x0}" y="-300" width="${x1 - x0}" height="${H + 600}" fill="url(#skyGrad)"/>`
    + `<circle cx="${sun[0]}" cy="${sun[1]}" r="70" fill="#fff3c4" opacity="0.9"/><circle cx="${sun[0]}" cy="${sun[1]}" r="110" fill="#fff3c4" opacity="0.25"/>`
    + clouds;
}

/** Distant towers, pale with the haze. */
function skyline(x0: number, x1: number): string {
  let out = "";
  let x = x0;
  while (x < x1) {
    const w = 90 + rnd() * 150, h = 260 + rnd() * 380, top = FAR_BASE - h;
    const tone = pick(["#a9c2d6", "#b5cddf", "#9fb9cf", "#bcd2e2"]);
    out += `<rect x="${x.toFixed(0)}" y="${top.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="${tone}"/>`;
    if (rnd() < 0.35) out += `<rect x="${(x + w / 2 - 3).toFixed(0)}" y="${(top - 60).toFixed(0)}" width="6" height="60" fill="${tone}"/>`;
    for (let wy = top + 22; wy < FAR_BASE - 30; wy += 34) for (let wx = x + 14; wx < x + w - 16; wx += 26) if (rnd() < 0.55) out += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="12" height="16" fill="#d3e3ee"/>`;
    x += w + 8 + rnd() * 30;
  }
  return out;
}

interface Shop { sign: string; color: string; awning?: [string, string]; window?: string }

/** One building across the street: a shop on the ground floor, windows above. */
function building(x: number, w: number, floors: number, wall: string, shop: Shop | null, trim = "#fbf6ea"): string {
  const gf = 270, storey = 200;
  const top = FAR_BASE - gf - floors * storey;
  let out = `<rect x="${x}" y="${top}" width="${w}" height="${FAR_BASE - top}" fill="${wall}" ${ln()}/>`;
  // Cornice.
  out += `<rect x="${x - 10}" y="${top - 16}" width="${w + 20}" height="22" fill="${trim}" ${ln()}/>`;
  // Upper windows.
  const cols = Math.max(2, Math.round(w / 140));
  const gap = w / cols;
  for (let f = 0; f < floors; f++) {
    const wy = top + 40 + f * storey;
    for (let c = 0; c < cols; c++) {
      const wx = x + c * gap + gap / 2 - 34;
      out += `<rect x="${wx.toFixed(0)}" y="${wy}" width="68" height="112" fill="#8fc6e4" ${ln()}/>`;
      out += `<path d="M${(wx + 34).toFixed(0)} ${wy} V${wy + 112} M${wx.toFixed(0)} ${wy + 46} H${(wx + 68).toFixed(0)}" stroke="${trim}" stroke-width="5"/>`;
      out += `<rect x="${(wx - 6).toFixed(0)}" y="${wy + 112}" width="80" height="10" fill="${trim}" ${ln(2.5)}/>`;
      if (rnd() < 0.3) out += `<rect x="${(wx + 4).toFixed(0)}" y="${wy + 4}" width="26" height="40" fill="#f2c1a0" opacity="0.8"/>`;
    }
  }
  // Ground floor.
  const gy = FAR_BASE - gf;
  out += `<rect x="${x}" y="${gy}" width="${w}" height="${gf}" fill="${shade(wall)}" ${ln()}/>`;
  if (shop) {
    out += `<rect x="${x + 14}" y="${gy + 10}" width="${w - 28}" height="46" rx="6" fill="${shop.color}" ${ln()}/>`;
    out += `<text x="${x + w / 2}" y="${gy + 46}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="34" letter-spacing="3" fill="#fbf6ea">${shop.sign}</text>`;
    // Awning, stripes.
    const [a1, a2] = shop.awning ?? [shop.color, "#fbf6ea"];
    const ay = gy + 64, aw = w - 40;
    let stripes = "";
    for (let i = 0; i < aw; i += 36) stripes += `<rect x="${x + 20 + i}" y="${ay}" width="18" height="44" fill="${a2}"/>`;
    out += `<rect x="${x + 20}" y="${ay}" width="${aw}" height="44" fill="${a1}"/>${stripes}<path d="M${x + 20} ${ay} H${x + 20 + aw} V${ay + 44} H${x + 20} Z" fill="none" ${ln()}/>`;
    let scallop = "";
    for (let i = 0; i < aw; i += 36) scallop += `<path d="M${x + 20 + i} ${ay + 44} q9 14 18 0 q9 14 18 0" fill="${a1}" ${ln(2)}/>`;
    out += scallop;
    // Window and door.
    const dw = 74, dx = x + w - 30 - dw;
    out += `<rect x="${x + 30}" y="${gy + 124}" width="${dx - x - 50}" height="${gf - 150}" fill="${shop.window ?? "#a7d5ea"}" ${ln()}/>`;
    out += `<path d="M${x + 44} ${gy + 220} L${x + 90} ${gy + 140}" stroke="#e6f6fd" stroke-width="8" stroke-linecap="round" opacity="0.7"/>`;
    out += `<rect x="${dx}" y="${FAR_BASE - 150}" width="${dw}" height="150" fill="#6b4a3a" ${ln()}/><rect x="${dx + 12}" y="${FAR_BASE - 136}" width="${dw - 24}" height="70" fill="#a7d5ea" ${ln(2)}/><circle cx="${dx + dw - 14}" cy="${FAR_BASE - 70}" r="4" fill="${INK}"/>`;
  } else {
    // A residential entrance.
    out += `<rect x="${x + w / 2 - 40}" y="${FAR_BASE - 160}" width="80" height="160" rx="36" fill="#4a5a7a" ${ln()}/>`;
    for (const wx of [x + 30, x + w - 120]) out += `<rect x="${wx}" y="${gy + 60}" width="90" height="120" fill="#8fc6e4" ${ln()}/>`;
  }
  return out;
}

/** A darker tone of a wall colour (the ground floor). */
function shade(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.86).toString(16).padStart(2, "0");
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

/** The far pavement, the road and its markings, the near kerb. */
function road(x0: number, x1: number, zebra?: number): string {
  let out = `<rect x="${x0}" y="${FAR_BASE}" width="${x1 - x0}" height="56" fill="#d2cbbf" ${ln()}/>`;
  out += `<rect x="${x0}" y="${FAR_BASE + 50}" width="${x1 - x0}" height="12" fill="#bdb5a8" ${ln(2)}/>`;
  out += `<rect x="${x0}" y="${FAR_BASE + 62}" width="${x1 - x0}" height="${KERB - FAR_BASE - 62}" fill="#5f6372"/>`;
  for (let x = x0; x < x1; x += 260) out += `<rect x="${x}" y="784" width="130" height="10" fill="#f4efe2" opacity="0.9"/>`;
  out += `<rect x="${x0}" y="${KERB - 18}" width="${x1 - x0}" height="5" fill="#f0d36a" opacity="0.8"/>`;
  if (zebra !== undefined) for (let i = 0; i < 6; i++) {
    const y0 = FAR_BASE + 70 + i * 30, y1 = y0 + 18, k0 = 0.7 + (y0 - FAR_BASE) / 600, k1 = 0.7 + (y1 - FAR_BASE) / 600;
    out += `<path d="M${zebra - 150 * k0} ${y0} L${zebra + 150 * k0} ${y0} L${zebra + 150 * k1} ${y1} L${zebra - 150 * k1} ${y1} Z" fill="#f4efe2" opacity="0.92"/>`;
  }
  return out;
}

/** The near pavement: kerb stones and slabs. */
function pavement(x0: number, x1: number): string {
  let out = `<rect x="${x0}" y="${KERB - 6}" width="${x1 - x0}" height="16" fill="#cfc7b8" ${ln()}/>`;
  out += `<rect x="${x0}" y="${KERB + 10}" width="${x1 - x0}" height="${H + 300 - KERB}" fill="#e4dccd"/>`;
  for (let x = x0; x < x1; x += 180) out += `<path d="M${x} ${KERB + 10} L${x - 70} ${H + 40}" stroke="#cdc3b2" stroke-width="3"/>`;
  out += `<path d="M${x0} 960 H${x1} M${x0} 1030 H${x1}" stroke="#cdc3b2" stroke-width="3"/>`;
  return out;
}

const lampPost = (x: number, base: number, k = 1) =>
  `<g transform="translate(${x} ${base}) scale(${k})"><rect x="-9" y="-560" width="18" height="560" fill="#3d4a5c" ${ln()}/><rect x="-18" y="-40" width="36" height="40" rx="6" fill="#3d4a5c" ${ln()}/><path d="M0 -556 Q0 -600 60 -604 L96 -604" fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><path d="M0 -556 Q0 -600 60 -604 L96 -604" fill="none" stroke="#3d4a5c" stroke-width="10" stroke-linecap="round"/><path d="M70 -606 L122 -606 L112 -580 L80 -580 Z" fill="#fff3c4" ${ln()}/></g>`;

const tree = (x: number, base: number, k = 1) =>
  `<g transform="translate(${x} ${base}) scale(${k})"><rect x="-44" y="-30" width="88" height="30" fill="#8a7a66" ${ln()}/><path d="M-10 -30 L-14 -260 L14 -260 L10 -30 Z" fill="#7a5a3e" ${ln()}/><circle cx="-60" cy="-330" r="86" fill="#5fa548" ${ln()}/><circle cx="60" cy="-340" r="92" fill="#5fa548" ${ln()}/><circle cx="0" cy="-410" r="100" fill="#6cb653" ${ln()}/><circle cx="-24" cy="-430" r="30" fill="#83c96a"/></g>`;

const hydrant = (x: number, base: number, k = 1) =>
  `<g transform="translate(${x} ${base}) scale(${k})"><rect x="-26" y="-18" width="52" height="18" fill="#c43c32" ${ln()}/><rect x="-20" y="-96" width="40" height="80" rx="8" fill="#e2584a" ${ln()}/><rect x="-34" y="-74" width="68" height="18" rx="8" fill="#e2584a" ${ln()}/><path d="M-20 -96 Q0 -126 20 -96 Z" fill="#e2584a" ${ln()}/></g>`;

const bin = (x: number, base: number) =>
  `<g transform="translate(${x} ${base})"><rect x="-38" y="-150" width="76" height="150" rx="10" fill="#4f8a4a" ${ln()}/><rect x="-44" y="-162" width="88" height="20" rx="8" fill="#3d6e3a" ${ln()}/><path d="M-20 -120 V-24 M0 -120 V-24 M20 -120 V-24" stroke="#3d6e3a" stroke-width="4"/></g>`;

/**
 * The bus stop on the near pavement, laid out so that one wide shot holds it all and the toilet is
 * as far from the bus as the picture allows: the portable toilet at the left edge with its queue
 * beside it (everyone facing its door), a tree, the shelter with its bench, a lamp and a bin, and
 * at the right the stop's pole, where the bus's front door opens (`door`: the bus's nose just
 * reaches the pole, the rest of it stands on out of the picture). Nobody stands at the pole: the
 * queue is the toilet's, three quarters of the picture away from where the bus stops.
 */
export const STOP = { wc: 40, benchX0: 500, benchX1: 930, seat: 78, seats: [630, 800], pole: 1360, queue: [255, 420], door: 1450 };
/** The bus rig's front door, from its middle (rigs.ts `FRONT_DOOR`): where the bus stands for its door to be at `STOP.door`. */
const BUS_DOOR = 718;

function busPole(x: number): string {
  return `<g transform="translate(${x} ${KERB + 22})"><rect x="-8" y="-540" width="16" height="540" fill="#8a909c" ${ln()}/><rect x="-22" y="-14" width="44" height="14" rx="4" fill="#6b7180" ${ln()}/>`
    + `<circle cx="0" cy="-560" r="62" fill="#fbf6ea" ${ln(4)}/><circle cx="0" cy="-560" r="50" fill="#2b7f9e"/><text x="0" y="-548" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="34" fill="#fbf6ea">BUS</text>`
    + `<rect x="-46" y="-480" width="92" height="56" rx="6" fill="#fbf6ea" ${ln()}/><text x="0" y="-440" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="36" fill="#2b7f9e">88</text>`
    + `<rect x="14" y="-400" width="58" height="80" rx="4" fill="#fbf6ea" ${ln(2.5)}/><path d="M22 -384 H64 M22 -368 H58 M22 -352 H62 M22 -336 H52" stroke="#8a909c" stroke-width="4"/></g>`;
}

function shelter(x0: number, x1: number): string {
  const roofY = GROUND - 470;
  // Posts, the roof, a glass side panel with an advert, the bench (the seat at STOP.seat).
  let out = `<rect x="${x0 - 10}" y="${roofY - 30}" width="${x1 - x0 + 20}" height="30" rx="6" fill="#2b7f9e" ${ln()}/>`;
  out += `<rect x="${x0}" y="${roofY}" width="14" height="${GROUND - roofY}" fill="#8a909c" ${ln()}/><rect x="${x1 - 14}" y="${roofY}" width="14" height="${GROUND - roofY}" fill="#8a909c" ${ln()}/>`;
  out += `<rect x="${x1 - 14 - 170}" y="${roofY + 40}" width="170" height="300" fill="#cfe9f5" opacity="0.55" ${ln(2.5)}/>`;
  out += `<rect x="${x1 - 168}" y="${roofY + 60}" width="136" height="200" fill="#ff8c5a" ${ln(2.5)}/><circle cx="${x1 - 100}" cy="${roofY + 130}" r="36" fill="#ffd166"/><rect x="${x1 - 150}" y="${roofY + 190}" width="100" height="16" rx="6" fill="#fbf6ea"/><rect x="${x1 - 150}" y="${roofY + 218}" width="70" height="12" rx="6" fill="#fbf6ea"/>`;
  const sy = GROUND - STOP.seat;
  out += `<rect x="${x0 + 20}" y="${sy - 120}" width="${x1 - x0 - 40}" height="18" rx="6" fill="#c98b52" ${ln()}/>`;
  out += `<rect x="${x0 + 20}" y="${sy - 4}" width="${x1 - x0 - 40}" height="20" rx="6" fill="#d99a5e" ${ln()}/>`;
  for (const lx of [x0 + 50, x1 - 70]) out += `<rect x="${lx}" y="${sy + 14}" width="16" height="${GROUND - sy - 14}" fill="#5b5f6e" ${ln(2.5)}/><rect x="${lx}" y="${sy - 104}" width="12" height="104" fill="#5b5f6e" ${ln(2)}/>`;
  return out;
}

// ── The sets ─────────────────────────────────────────────────────────────────────────────────
function street(x0: number, x1: number, shops: (Shop | null)[], o: { walls?: string[]; zebra?: number; gapEvery?: number } = {}): string {
  let out = "";
  let x = x0;
  let i = 0;
  const walls = o.walls ?? ["#c8664f", "#efe2c4", "#5fa8a0", "#e3b04b", "#a58bc2", "#7c95b5", "#d9826a", "#9cc28a"];
  while (x < x1) {
    const w = 380 + Math.round(rnd() * 220);
    const floors = 1 + Math.floor(rnd() * 3);
    out += building(x, w, floors, walls[i % walls.length], shops[i % shops.length]);
    x += w;
    // Now and then a side street: the skyline shows through.
    x += o.gapEvery && i % o.gapEvery === o.gapEvery - 1 ? 160 : 0;
    i++;
  }
  return out;
}

const AVENUE_SHOPS: (Shop | null)[] = [
  { sign: "CAFÉ", color: "#7a4a2a", awning: ["#c8664f", "#fbf6ea"] },
  { sign: "BAKERY", color: "#d9826a", awning: ["#e3b04b", "#fbf6ea"] },
  null,
  { sign: "BOOKS", color: "#2d3e74", awning: ["#2d3e74", "#9cc2e0"] },
  { sign: "FLOWERS", color: "#3d8a4a", awning: ["#6cb653", "#fbf6ea"], window: "#f6c6d8" },
  { sign: "PIZZA", color: "#c43c32", awning: ["#c43c32", "#fbf6ea"] },
  { sign: "HOTEL", color: "#5d4a7a" },
];
const STOP_SHOPS: (Shop | null)[] = [
  { sign: "MARKET", color: "#3d8a4a", awning: ["#3d8a4a", "#fbf6ea"], window: "#f2d59a" },
  null,
  { sign: "SHOES", color: "#a5486a", awning: ["#a5486a", "#f6d6e2"] },
  { sign: "BANK", color: "#2d3e74" },
  { sign: "DINER", color: "#e2584a", awning: ["#2b7f9e", "#fbf6ea"] },
];

/** The layers of a set (id, name, parallax, z among the actors). */
export interface CitySet { id: string; name: string; def: SetDef; layers: Layer[] }

export function avenueSet(): CitySet {
  seed = 11;
  const X0 = -1400, X1 = 5600;
  const fg = [hydrant(380, H + 60, 1.4), lampPost(1300, H + 120, 1.35), tree(2350, H + 130, 1.3), lampPost(3300, H + 120, 1.35), hydrant(4300, H + 60, 1.4), tree(5200, H + 130, 1.3)].join("");
  const layers: Layer[] = [
    { id: "sky", name: "Sky", art: sky(-1000, 3000, [1560, 130]), parallax: 0 },
    { id: "skyline", name: "Skyline", art: skyline(-1600, 3600), parallax: 0.3 },
    { id: "buildings", name: "Buildings across the street", art: street(-1300, 4600, AVENUE_SHOPS, { gapEvery: 3 }), parallax: 0.72 },
    { id: "road", name: "Road", art: road(X0, X1 + 800), parallax: 0.88 },
    { id: "pavement", name: "Pavement", art: pavement(X0, X1 + 800), parallax: 1 },
    { id: "furniture", name: "Street furniture", art: [lampPost(-150, GROUND - 6), bin(760, GROUND - 4), lampPost(1700, GROUND - 6), tree(2700, GROUND - 2, 0.95), bin(3500, GROUND - 4), lampPost(4100, GROUND - 6)].join(""), parallax: 1, z: 1.5 },
    { id: "foreground", name: "Foreground", art: fg, parallax: 1.35, z: 6 },
  ];
  return {
    id: "avenue",
    name: "Main Street",
    layers,
    def: {
      background: "#cdeaf8",
      ground: { near: GROUND, far: FAR_BASE + 30 },
      depthScale: 0.38,
      bounds: [-700, 0, 4300, H],
      marks: {
        left: { x: 300 }, center: { x: 960 }, right: { x: 1620 },
        // The middle of the set: a wide shot on it holds the whole stop, the toilet to the bus's door.
        stop: { x: 850 },
        cafe: { x: 420 }, corner: { x: 3600 },
        nearLane: { x: 960, y: NEAR_LANE }, farLane: { x: 960, y: FAR_LANE },
      },
      layers: setLayers(layers),
    },
  };
}

export function stopSet(): CitySet {
  seed = 29;
  const X0 = -1600, X1 = 3600;
  const layers: Layer[] = [
    { id: "sky", name: "Sky", art: sky(-1000, 3000, [380, 120]), parallax: 0 },
    { id: "skyline", name: "Skyline", art: skyline(-1400, 3400), parallax: 0.3 },
    { id: "buildings", name: "Buildings across the street", art: street(-1500, 3500, STOP_SHOPS, { gapEvery: 2, walls: ["#efe2c4", "#7c95b5", "#e3b04b", "#c8664f", "#9cc28a", "#a58bc2"] }), parallax: 0.72 },
    { id: "road", name: "Road", art: road(X0, X1, 2260), parallax: 0.88 },
    { id: "pavement", name: "Pavement", art: pavement(X0, X1), parallax: 1 },
    // In front of the traffic, behind the people: the stop, the bin, a tree, a lamp.
    { id: "stop", name: "Bus stop (pole, shelter, bench)", art: [tree(255, GROUND - 2, 0.95), shelter(STOP.benchX0, STOP.benchX1), lampPost(1010, GROUND - 6), bin(1170, GROUND - 4), busPole(STOP.pole)].join(""), parallax: 1, z: 1.5 },
  ];
  return {
    id: "stop",
    name: "Bus stop",
    layers,
    def: {
      background: "#cdeaf8",
      ground: { near: GROUND, far: FAR_BASE + 30 },
      depthScale: 0.38,
      // One screen wide: every wide shot of the stop is the same view, the toilet at one end and
      // the bus's door at the other.
      bounds: [-110, 0, 1810, H],
      marks: {
        left: { x: 300 }, center: { x: 960 }, right: { x: 1620 },
        // The middle of the set: a wide shot on it holds the whole stop, the toilet to the bus's door.
        stop: { x: 850 },
        pole: { x: STOP.pole },
        queue1: { x: STOP.queue[0] },
        queue2: { x: STOP.queue[1] },
        wc: { x: STOP.wc, y: GROUND - 12 },
        // Beside the toilet's door (its handle within reach), and half-way from there to the bus.
        wcDoor: { x: STOP.wc + 150 },
        // At the handle itself: where a hand reaches it without a step.
        wcHandle: { x: STOP.wc + 112 },
        halfway: { x: 820 },
        // Out of the picture: past the toilet, and past the pole.
        offLeft: { x: -280 },
        offRight: { x: 2050 },
        benchL: { x: STOP.seats[0], seat: STOP.seat },
        benchR: { x: STOP.seats[1], seat: STOP.seat },
        // Where the bus stands (its middle) for its front door to open at the pole.
        busStop: { x: STOP.door + BUS_DOOR, y: NEAR_LANE },
        nearLane: { x: 960, y: NEAR_LANE }, farLane: { x: 960, y: FAR_LANE },
      },
      fixtures: [
        { id: "wc", character: "wc", mark: "wc", z: 1.8 },
      ],
      layers: setLayers(layers),
    },
  };
}
