/**
 * Digital rain: green code falling down the screen, a character made of the code who turns
 * solid, and a title. Built only from documented scene features — no engine code.
 *
 * How the rain works:
 *  - The glyphs never move. Each column is a fixed run of katakana and digits, used as the `clip`
 *    of a rain layer (`space: "screen"`): only what lies inside a glyph is drawn.
 *  - What falls is light: each rain layer is a `tile.y` strip of gradient streaks (dark tail,
 *    green body, a near-white head) that `scroll`s down. Seen through the glyphs it is the trail of
 *    lit characters running down a column.
 *  - The columns are split into groups, each with its own speed and period, so the drops never
 *    march in step. Each group has three versions of its glyphs that take turns (stepped opacity),
 *    a few characters differing between them: the code keeps changing as it falls.
 *  - The character is two actors on one spot: a copy in green palette clipped by the same glyphs
 *    (a person made of code) that hands over to the real drawing.
 *
 * Run from the repo root:
 *   npx tsx examples/matrix/build.ts
 *   npx tsx packages/cli/src/bin.ts validate examples/matrix/matrix.scene.json
 *   npx tsx packages/cli/src/bin.ts render examples/matrix/matrix.scene.json --time 6 -o examples/matrix/out/still.png
 *   npx tsx packages/cli/src/bin.ts video examples/matrix/matrix.scene.json -o examples/matrix/out/matrix.mp4
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, type ToonDoc } from "@anime-studio/core";
import { cartoonCharacter } from "@anime-studio/kit";

const root = dirname(fileURLToPath(import.meta.url));
const write = (path: string, data: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
  console.log("wrote", path);
};

// Seeded random, so the rain comes out the same on every build.
let seed = 20261210;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
const between = (a: number, b: number) => a + rand() * (b - a);

// Frame and grid ------------------------------------------------------------------------
const W = 1920, H = 1080, FPS = 30, DURATION = 18;
// Bullet time: from when the rain slows to when it runs again; the dodge, played slow, inside it.
const BT_IN = 5.5, BT_OUT = 12.6, DODGE_AT = 5.8, DODGE_SPEED = 0.2;
// The orbit: while she is held back in the dodge the camera goes once round her. `ANGLE(t)` is
// the camera's angle round her (degrees; the turn starts at her three-quarter view): it eases in,
// travels at a steady rate and eases out — the speed profile of the `scroll` action (smoothstep
// ramps), so the far wall of code, which scrolls with that action, turns exactly with it.
const ORBIT_AT = 6.9, ORBIT_DUR = 4.6, RAMP = 0.9, START = 36;
const ORBIT_END = ORBIT_AT + ORBIT_DUR;
const OMEGA = 360 / (ORBIT_DUR - RAMP); // degrees per second at full speed
const ANGLE = (t: number) => {
  const u = t - ORBIT_AT, ramp = (x: number) => OMEGA * RAMP * (x ** 3 - x ** 4 / 2);
  if (u <= 0) return START;
  if (u < RAMP) return START + ramp(u / RAMP);
  if (u < ORBIT_DUR - RAMP) return START + (OMEGA * RAMP) / 2 + OMEGA * (u - RAMP);
  if (u < ORBIT_DUR) return START + 360 - ramp((ORBIT_DUR - u) / RAMP);
  return START + 360;
};
const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
// The falling rain is fixed to the frame, so it cannot turn with the camera: it fades out as the
// orbit starts (by then it has all but stopped) and a wall of code all round her takes its place.
const RAIN = (t: number) => 1 - smooth(ORBIT_AT - 0.7, ORBIT_AT + 0.1, t) + smooth(ORBIT_END - 0.1, ORBIT_END + 0.7, t);
const CELL_W = 30, CELL_H = 34, FONT = 28;
const COLS = Math.ceil(W / CELL_W), ROWS = Math.ceil(H / CELL_H) + 1;
const GLYPHS = [..."アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789Z:.=*+"];
const FONT_FAMILY = "Hiragino Kaku Gothic ProN, Hiragino Sans, Osaka, sans-serif";

/** One column of glyphs as a single `<text>`: an x and a y for every character (with one x
 * alone, each character after the first goes on to the right of the one before: a diagonal). */
const xs = (x: number, n: number) => Array(n).fill(x).join(" ");
const columnText = (col: number, chars: string[]) => {
  const x = col * CELL_W + CELL_W / 2;
  const ys = chars.map((_, r) => r * CELL_H + CELL_H - 6).join(" ");
  return `<text x="${xs(x, chars.length)}" y="${ys}" text-anchor="middle" font-family="${FONT_FAMILY}" font-size="${FONT}" font-weight="600">${chars.join("")}</text>`;
};

// The glyphs of every column, and two later versions with a few characters changed.
const VERSIONS = 3;
const columns: string[][][] = Array.from({ length: COLS }, () => {
  const first = Array.from({ length: ROWS }, () => pick(GLYPHS));
  const versions = [first];
  for (let v = 1; v < VERSIONS; v++) versions.push(versions[v - 1].map((g) => (rand() < 0.12 ? pick(GLYPHS) : g)));
  return versions;
});

// Rain groups: every column goes to one group; a group's streaks share a speed and a period.
const GROUPS = [
  { speed: 260, period: 1500 },
  { speed: 340, period: 1800 },
  { speed: 420, period: 2100 },
  { speed: 520, period: 1700 },
  { speed: 640, period: 2400 },
  { speed: 760, period: 2000 },
];
const groupCols: number[][] = GROUPS.map(() => []);
for (let c = 0; c < COLS; c++) groupCols[Math.floor(rand() * GROUPS.length)].push(c);

const GRADIENT = `<defs><linearGradient id="drop" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#003b12" stop-opacity="0"/>
<stop offset="0.55" stop-color="#0aa83a" stop-opacity="0.75"/>
<stop offset="0.93" stop-color="#3dff6e"/>
<stop offset="1" stop-color="#e8ffe9"/></linearGradient></defs>`.replace(/\n/g, "");

/** The streaks of one group, drawn over one period (the layer tiles it). */
function streaks(cols: number[], period: number): string {
  const rects: string[] = [];
  for (const c of cols) {
    const drops = 1 + (rand() < 0.6 ? 1 : 0) + (rand() < 0.25 ? 1 : 0);
    for (let d = 0; d < drops; d++) {
      const len = Math.round(between(260, 820));
      const top = Math.round(between(0, period) / CELL_H) * CELL_H;
      rects.push(`<rect x="${c * CELL_W}" y="${top}" width="${CELL_W}" height="${len}" fill="url(#drop)"/>`);
    }
  }
  return GRADIENT + rects.join("");
}

// Swap the glyph versions every 0.15–0.3 s (stepped), a different rhythm for each group.
// (Times the rain's fade, sampled a frame at a time; a key only where the value changes.)
function versionTrack(g: number, v: number): [number, number, string?][] {
  const keys: [number, number, string?][] = [];
  const step = 0.15 + g * 0.03;
  let last = -1;
  for (let f = 0; f <= DURATION * FPS; f++) {
    const t = f / FPS, i = (g + Math.floor(t / step + 1e-9)) % VERSIONS;
    const value = Math.round((i === v ? 1 : 0) * RAIN(t) * 50) / 50;
    if (value !== last) keys.push([Math.round(t * 1000) / 1000, value, "step"]);
    last = value;
  }
  return keys;
}

const layers: SceneDoc["layers"] = [];
const tracks: Record<string, [number, unknown, string?][]> = {};
const script: SceneDoc["script"] = [];
const sampled = (f: (t: number) => number, from = 0, to = DURATION, step = 1 / FPS) => {
  const keys: [number, number][] = [];
  for (let t = from; t <= to + 1e-9; t += step) keys.push([Math.round(t * 1000) / 1000, Math.round(f(t) * 100) / 100]);
  return keys;
};

// Every glyph, dim, under the falling light: the screen is never empty between the drops.
layers.push({
  id: "rainBase", parallax: 0, z: -52,
  art: `<g fill="#0f6b2b">${columns.map((v, c) => columnText(c, v[0])).join("")}</g>`,
});
tracks["layers.rainBase.opacity"] = sampled((t) => 0.3 * RAIN(t));

// The wall of code: the rain frozen all round her, one turn of it two frames wide. It scrolls
// sideways while the camera turns (the far wall goes the other way), so 360° pass behind her.
const PANO = 2 * W, WALL_W = 40, WALL_FONT = 34;
const WALL_GRADIENT = `<defs><linearGradient id="wallDrop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a5a22" stop-opacity="0.2"/><stop offset="0.8" stop-color="#2fe060"/><stop offset="1" stop-color="#eaffee"/></linearGradient></defs>`;
const wallCols: string[] = [];
for (let c = 0; c < PANO / WALL_W; c++) {
  const x = c * WALL_W + WALL_W / 2, rows = Math.ceil(H / (WALL_FONT + 4)) + 1;
  const glyphs = Array.from({ length: rows }, () => pick(GLYPHS));
  const ys = (from: number, to: number) => Array.from({ length: to - from }, (_, r) => (from + r) * (WALL_FONT + 4) + WALL_FONT).join(" ");
  wallCols.push(`<text x="${xs(x, rows)}" y="${ys(0, rows)}" fill="#06260f" font-family="${FONT_FAMILY}" font-size="${WALL_FONT}" text-anchor="middle">${glyphs.join("")}</text>`);
  const len = Math.floor(between(5, 16)), head = Math.floor(between(len, rows));
  wallCols.push(`<text x="${xs(x, len)}" y="${ys(head - len, head)}" fill="url(#wallDrop)" font-family="${FONT_FAMILY}" font-size="${WALL_FONT}" font-weight="600" text-anchor="middle">${glyphs.slice(head - len, head).join("")}</text>`);
}
layers.push({ id: "wall", parallax: 0, z: -55, art: WALL_GRADIENT + wallCols.join(""), tile: { x: PANO } });
tracks["layers.wall.opacity"] = sampled((t) => 0.8 * (1 - RAIN(t)), ORBIT_AT - 1, ORBIT_END + 1);
tracks["layers.wall.opacity"].unshift([0, 0]);
tracks["layers.wall.opacity"].push([DURATION, 0]);
script.push({ at: ORBIT_AT, action: "scroll", layer: "wall", speed: (-OMEGA * PANO) / 360, duration: RAMP });
script.push({ at: ORBIT_END - RAMP, action: "scroll", layer: "wall", speed: 0, duration: RAMP });

GROUPS.forEach((g, gi) => {
  const cols = groupCols[gi];
  if (!cols.length) return;
  const art = streaks(cols, g.period);
  for (let v = 0; v < VERSIONS; v++) {
    const id = `rain${gi}v${v}`;
    layers.push({
      id, parallax: 0, z: -50 + gi,
      art,
      tile: { y: g.period },
      scroll: [0, g.speed],
      clip: { art: cols.map((c) => columnText(c, columns[c][v])).join(""), space: "screen" },
    });
    tracks[`layers.${id}.opacity`] = versionTrack(gi, v);
    // Bullet time: the rain all but stops, then picks up again as she rises.
    script.push({ at: BT_IN, action: "scroll", layer: id, speed: [0, g.speed * 0.05], duration: 0.7 });
    script.push({ at: BT_OUT, action: "scroll", layer: id, speed: [0, g.speed], duration: 1.2 });
  }
});

// The character ---------------------------------------------------------------------------
// An original look: a mustard jacket, a red ponytail, grey trousers, sneakers.
const hero: ToonDoc = cartoonCharacter({
  name: "Ada", build: "woman", female: true, skin: "#c98a62",
  hair: "animePonytail", hairColor: "#c2401f", top: "jacket", topColor: "#d9a23a",
  bottom: "pants", bottomColor: "#4a4f57", shoes: "sneakers", shoeColor: "#f2efe6",
});
write(join(root, "out/hero.toon.json"), hero);

// The code copy: every colour of her palette turned to a green of the same lightness.
const lum = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6).padEnd(6, "0"), 16);
  return (0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
};
const green = (l: number) => {
  const k = 0.35 + 0.65 * l;
  const h = (x: number) => Math.round(Math.min(255, x)).toString(16).padStart(2, "0");
  return `#${h(60 * k)}${h(255 * k)}${h(110 * k)}`;
};
const codePalette = Object.fromEntries(
  Object.entries((hero as { palette?: Record<string, string> }).palette ?? {})
    .filter(([, c]) => typeof c === "string" && c.startsWith("#"))
    .map(([k, c]) => [k, green(lum(c))]),
);
const allGlyphs = columns.map((v, c) => columnText(c, v[0])).join("");

const X = W / 2, GROUND = 1000, SCALE = 1.25;
const actors: SceneDoc["actors"] = [
  { id: "ada", character: "hero", x: X, y: GROUND, scale: SCALE, opacity: 0, z: 10 },
  {
    id: "code", character: "hero", x: X, y: GROUND, scale: SCALE, opacity: 0, z: 11,
    palette: codePalette, shading: false,
    clip: { art: allGlyphs, space: "screen" },
    filter: { glow: { radius: 6, color: "#3dff6e", strength: 0.8 } },
  },
];

// The orbit: while she is held back in the dodge, the camera goes once round her. A 2.5D rig is
// drawn from 12 angles (`view`, 0° facing the camera to 180° turned away); the first half of the
// turn goes through them from her three-quarter view to her back, then she is mirrored (her back
// mirrored is her back) and the second half comes round through them again to where it started.
// `ANGLE(t)` is the camera's angle round her (degrees, 0 = facing the camera), used for the
// bullets and the floor marks so they turn with her.
const VIEWS: [string, number][] = [["front", 0], ["half", 12], ["q24", 24], ["profile", 36], ["q50", 50], ["q64", 64], ["q77", 77], ["side", 90], ["q112", 112], ["away", 135], ["q158", 158], ["back", 180]];
// When the turn reaches an angle (ANGLE only grows, so halving the interval finds it).
const when = (angle: number) => {
  let lo = ORBIT_AT, hi = ORBIT_END;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (ANGLE(mid) < angle) lo = mid; else hi = mid; }
  return Math.round(hi * 1000) / 1000;
};
// The view keys: every drawn angle passed on the way round, at the time the turn reaches it.
const viewKeys: { at: number; view: string; flip: boolean }[] = [];
for (const [v, a] of VIEWS) if (a > START) viewKeys.push({ at: when(a), view: v, flip: false });
for (const [v, a] of [...VIEWS].reverse()) if (a < 180) viewKeys.push({ at: when(360 - a), view: v, flip: true });
viewKeys.push({ at: ORBIT_END, view: "profile", flip: true });
const FLIP_AT = when(180);

for (const id of ["ada", "code"]) {
  script.push({ at: 0, actor: id, action: "play", clip: "idle", loop: true, layer: -1 });
  script.push({ at: 0, actor: id, action: "pose", control: "view", value: "front", duration: 0 });
  // She turns to face what is coming (from the right), sets her jaw.
  script.push({ at: 4.6, actor: id, action: "pose", control: "view", value: "profile", duration: 0.5 });
  script.push({ at: 5.0, actor: id, action: "pose", control: "emotion", value: "determined", duration: 0.3 });
  // The dodge, in slow motion: a 1.6 s clip played at a fifth of its speed.
  script.push({ at: DODGE_AT, actor: id, action: "play", clip: "dodge", speed: DODGE_SPEED, fadeIn: 0.3, fadeOut: 0.6 });
  // Round her: each drawn angle in turn, blended from one to the next as the camera travels.
  let last = ORBIT_AT;
  for (const k of viewKeys) {
    if (k.flip && last < FLIP_AT) script.push({ at: FLIP_AT, actor: id, action: "set", channel: "flip", value: true });
    script.push({ at: last, actor: id, action: "pose", control: "view", value: k.view, duration: Math.max(0.05, k.at - last), ease: "linear" });
    last = k.at;
  }
  script.push({ at: ORBIT_END, actor: id, action: "set", channel: "flip", value: false });
  script.push({ at: 14.6, actor: id, action: "pose", control: "emotion", value: "smug", duration: 0.4 });
  script.push({ at: 14.6, actor: id, action: "pose", control: "view", value: "half", duration: 0.6 });
}
// The code copy forms out of the rain, then the real drawing takes its place…
script.push({ at: 1.6, actor: "code", action: "set", channel: "opacity", value: 1, duration: 1.4, ease: "sineInOut" });
script.push({ at: 3.4, actor: "ada", action: "set", channel: "opacity", value: 1, duration: 1.0, ease: "sineInOut" });
script.push({ at: 3.8, actor: "code", action: "set", channel: "opacity", value: 0, duration: 1.2, ease: "sineInOut" });
// …and dissolves back into code at the end.
script.push({ at: 16.2, actor: "code", action: "set", channel: "opacity", value: 1, duration: 0.6, ease: "sineInOut" });
script.push({ at: 16.4, actor: "ada", action: "set", channel: "opacity", value: 0, duration: 0.6, ease: "sineInOut" });
script.push({ at: 17.0, actor: "code", action: "set", channel: "opacity", value: 0, duration: 0.9, ease: "sineInOut" });

// Where a point fixed round her is in the picture at a moment: `fwd` px ahead of where she faced
// when the turn began, `side` px to her right, `up` px above the ground. Seen in perspective from
// a camera CAM px away: `s` is its size there (1 at her distance), `depth` > 0 nearer than she is.
// The floor is seen from a little above, so a ring round her is an ellipse (TILT of its depth).
const CAM = 2600, TILT = 0.17;
const at = (t: number, fwd: number, side: number, up: number) => {
  const a = (ANGLE(t) * Math.PI) / 180;
  const lat = fwd * Math.sin(a) + side * Math.cos(a), depth = fwd * Math.cos(a) - side * Math.sin(a);
  const s = CAM / (CAM - Math.min(0.45 * CAM, Math.max(-0.8 * CAM, depth)));
  return { x: X + lat * s, y: GROUND + depth * TILT - up * s, s, depth, along: Math.sin(a) };
};

// Bullets ------------------------------------------------------------------------------------
// Three rounds from the right, along the line she faced, just above where her head was: fast in,
// all but stopped while she is bent back under them (rings of air trailing), fast out.
const BULLET = `<g><ellipse cx="34" cy="0" rx="40" ry="17" fill="none" stroke="#c9ffd6" stroke-width="2.5" opacity="0.55"/><ellipse cx="78" cy="0" rx="34" ry="14" fill="none" stroke="#c9ffd6" stroke-width="2" opacity="0.35"/><ellipse cx="118" cy="0" rx="28" ry="11" fill="none" stroke="#c9ffd6" stroke-width="1.5" opacity="0.2"/><path d="M -26 -7 Q -40 0 -26 7 L 12 7 L 12 -7 Z" fill="#d9a441" stroke="#4a3410" stroke-width="2"/><rect x="12" y="-7.5" width="24" height="15" rx="2" fill="#b07a2a" stroke="#4a3410" stroke-width="2"/><path d="M 40 -4 L 420 -2 L 420 2 L 40 4 Z" fill="#e8fff0" opacity="0.18"/></g>`;
const ROUNDS = [
  { id: "b1", side: -30, up: 540, lag: 0 },
  { id: "b2", side: 60, up: 600, lag: 0.35 },
  { id: "b3", side: -90, up: 480, lag: 0.7 },
];
// How far ahead of her a round is (px): in fast, crossing slowly over her while she is held back, out fast.
const travel = (t: number) => {
  if (t < 5.0) return 9000;
  if (t < 6.2) return 9000 - ((t - 5.0) / 1.2) * 8100; // to 900 ahead
  if (t < 12.2) return 900 - ((t - 6.2) / 6.0) * 1800; // over her, to 900 behind
  return -900 - (t - 12.2) * 9000;
};
const props: SceneDoc["props"] = [];
for (const b of ROUNDS) {
  props.push({ id: b.id, art: BULLET, x: X, y: GROUND - b.up, z: 12, filter: { glow: { radius: 4, color: "#fff3c2", strength: 0.5 } } });
  const fwd = (t: number) => travel(t - b.lag);
  tracks[`props.${b.id}.x`] = sampled((t) => at(t, fwd(t), b.side, b.up).x, 4.8, 13.2);
  tracks[`props.${b.id}.y`] = sampled((t) => at(t, fwd(t), b.side, b.up).y, 4.8, 13.2);
  // Pointing the way it flies (the tail and its rings behind), foreshortened as it turns end-on.
  tracks[`props.${b.id}.scale`] = sampled((t) => { const p = at(t, fwd(t), b.side, b.up); return 1.5 * p.s * Math.max(0.3, Math.abs(p.along)); }, 4.8, 13.2);
  tracks[`props.${b.id}.rotation`] = sampled((t) => (at(t, fwd(t), b.side, b.up).along >= 0 ? 0 : 180), 4.8, 13.2);
  // In front of her when it is between her and the camera.
  tracks[`props.${b.id}.z`] = sampled((t) => (at(t, fwd(t), b.side, b.up).depth > 0 ? 12 : 5), 4.8, 13.2, 0.1).map(([t, v]) => [t, v, "step"]) as never;
}

// The world round her, fixed in place while the camera turns: what sells the orbit is parallax —
// near things sweeping past fast and large, far ones crawling the other way, small and dim.
const inOrbit = (t: number) => smooth(ORBIT_AT - 1.0, ORBIT_AT - 0.2, t) * (1 - smooth(ORBIT_END + 0.2, ORBIT_END + 1.0, t));
const WORLD_FROM = ORBIT_AT - 1.1, WORLD_TO = ORBIT_END + 1.1;
const placed = (id: string, fwd: number, side: number, up: number, base: number, near: number, far: number) => {
  tracks[`props.${id}.x`] = sampled((t) => at(t, fwd, side, up).x, WORLD_FROM, WORLD_TO);
  tracks[`props.${id}.y`] = sampled((t) => at(t, fwd, side, up).y, WORLD_FROM, WORLD_TO);
  tracks[`props.${id}.scale`] = sampled((t) => base * at(t, fwd, side, up).s, WORLD_FROM, WORLD_TO);
  const r = Math.hypot(fwd, side);
  tracks[`props.${id}.opacity`] = sampled((t) => inOrbit(t) * (0.3 + 0.7 * (at(t, fwd, side, up).depth / r + 1) / 2), WORLD_FROM, WORLD_TO);
  tracks[`props.${id}.opacity`].unshift([0, 0]);
  tracks[`props.${id}.z`] = sampled((t) => (at(t, fwd, side, up).depth > 0 ? near : far), WORLD_FROM, WORLD_TO, 0.1).map(([t, v]) => [t, v, "step"]) as never;
};
// A glowing disc on the floor under her (round, so the turn leaves it as it is) …
props.push({ id: "floor", art: `<ellipse cx="0" cy="0" rx="760" ry="${760 * TILT}" fill="#0b3d18" opacity="0.55"/><ellipse cx="0" cy="0" rx="760" ry="${760 * TILT}" fill="none" stroke="#3dff6e" stroke-width="3" opacity="0.6"/><ellipse cx="0" cy="0" rx="420" ry="${420 * TILT}" fill="none" stroke="#3dff6e" stroke-width="2" opacity="0.35"/>`, x: X, y: GROUND, z: 2, opacity: 0 });
tracks["props.floor.opacity"] = sampled((t) => inOrbit(t), WORLD_FROM, WORLD_TO);
tracks["props.floor.opacity"].unshift([0, 0]);
// … and marks on it that turn: dashes on the two rings, and the spokes' ends between them.
const TICK = `<rect x="-22" y="-4" width="44" height="8" rx="4" fill="#7dffa0"/>`;
[[420, 16, 0], [760, 24, 0.5]].forEach(([ring, n, off], ri) => {
  for (let k = 0; k < n; k++) {
    const id = `tick${ri}_${k}`, phi = ((k + off) / n) * 2 * Math.PI;
    props.push({ id, art: TICK, x: X, y: GROUND, z: 3, opacity: 0 });
    placed(id, ring * Math.cos(phi), ring * Math.sin(phi), 0, 1, 13, 3);
  }
});
// Pillars of code standing round her at a distance: the near ones pass in front of the camera.
const PILLARS = 10, PILLAR_R = 1250, PILLAR_ROWS = 22;
for (let k = 0; k < PILLARS; k++) {
  const id = `pillar${k}`, phi = ((k + between(-0.25, 0.25)) / PILLARS) * 2 * Math.PI, r = PILLAR_R * between(0.85, 1.15);
  const glyphs = Array.from({ length: PILLAR_ROWS }, () => pick(GLYPHS));
  const ys = glyphs.map((_, i) => -i * 44 - 6).join(" ");
  props.push({
    id, x: X, y: GROUND, z: 1, opacity: 0,
    art: `<defs><linearGradient id="pg${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#eaffee"/><stop offset="0.15" stop-color="#3dff6e"/><stop offset="1" stop-color="#0a5a22" stop-opacity="0.1"/></linearGradient></defs><text x="${xs(0, PILLAR_ROWS)}" y="${ys}" fill="url(#pg${k})" font-family="${FONT_FAMILY}" font-size="40" font-weight="600" text-anchor="middle">${glyphs.join("")}</text>`,
  });
  placed(id, r * Math.cos(phi), r * Math.sin(phi), 0, 1, 15, 1);
  // (A near pillar passes between her and the camera: seen through, not a wall over her.)
  tracks[`props.${id}.opacity`] = tracks[`props.${id}.opacity`].map(([t, v]) => [t, at(Number(t), r * Math.cos(phi), r * Math.sin(phi), 0).depth > 0.3 * r ? Math.round(Number(v) * 0.55 * 100) / 100 : v]) as never;
}

// Title -------------------------------------------------------------------------------------
props.push({
  id: "title", parallax: 0, x: W / 2, y: 150, z: 20, opacity: 0,
  art: `<rect x="-470" y="-70" width="940" height="140" rx="10" fill="#000" opacity="0.72"/><text x="0" y="26" text-anchor="middle" font-family="Menlo, monospace" font-size="78" font-weight="700" fill="#b9ffc8" letter-spacing="6">animeStudio</text>`,
  filter: { glow: { radius: 10, color: "#3dff6e", strength: 0.9 } },
});
tracks["props.title.opacity"] = [[0, 0], [14.2, 0], [14.9, 1, "sineInOut"], [15.9, 1], [16.4, 0, "sineInOut"]];

// The camera eases in on her for the bullet time and back out after it.
tracks["camera.zoom"] = [[0, 1], [BT_IN, 1], [ORBIT_AT, 1.18, "sineInOut"], [ORBIT_END, 1.18], [BT_OUT + 0.6, 1, "sineInOut"]];
tracks["camera.y"] = [[0, H / 2], [BT_IN, H / 2], [ORBIT_AT, H / 2 + 60, "sineInOut"], [ORBIT_END, H / 2 + 60], [BT_OUT + 0.6, H / 2, "sineInOut"]];

// Scene -------------------------------------------------------------------------------------
const scene: SceneDoc = {
  format: "toon-scene",
  version: 1,
  width: W, height: H, fps: FPS, duration: DURATION,
  background: "#000000",
  characters: { hero: "out/hero.toon.json" },
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  // A green grade and a vignette.
  lighting: {
    grade: { color: "#1aff5a", opacity: 0.12, blend: "soft-light" },
    vignette: { color: "#000", opacity: 0.55 },
  },
  layers,
  actors,
  props,
  tracks: tracks as SceneDoc["tracks"],
  script,
} as SceneDoc;
write(join(root, "matrix.scene.json"), scene);
