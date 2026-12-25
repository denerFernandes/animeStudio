/**
 * Three reusable cartoon sets (a kitchen, a park at night with a lamp light, a classroom) and a
 * still of each: empty, then with one kit character standing in it. The park is also drawn for a
 * vertical 9:16 frame.
 *
 *   npx tsx skills/animestudio-sets/examples/sets.ts
 *
 * Output: skills/animestudio-sets/examples/out/<set>-empty.png, <set>-actor.png (needs rsvg-convert).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionDef, LayerDef, LightingDef, PropDef, SceneDoc, SurfaceDef } from "@anime-studio/core";
import { evaluateScene, frameToSVG } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";
import { prepareScene } from "@anime-studio/rigid";

const OUT = join(import.meta.dirname, "out");

// --- The house look ----------------------------------------------------------------------------------
// One ink and one line weight for the whole show, matching the kit's "cartoon" characters
// (ink #1f1b2e, line 3.4 at scale 1). Characters stand at scale ~1 in a 1080-high wide shot, so the
// set's lines are drawn at ~3 px: the same weight on screen.
const INK = "#1f1b2e";
const LINE = 3;
const ln = `stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round" stroke-linecap="round"`;
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;

/** What a set function returns: everything a scene needs to stand actors in it. */
export interface CartoonSet {
  width: number;
  height: number;
  background: string;
  /** Scene y where the feet stand (the floor line). */
  floor: number;
  /** Good x positions for actors (left, centre, right marks). */
  marks: Record<string, number>;
  layers: LayerDef[];
  props?: PropDef[];
  surfaces?: SurfaceDef[];
  lighting?: LightingDef;
}

// --- Kitchen (16:9) ----------------------------------------------------------------------------------
/** A daytime kitchen seen side-on: back wall with window, counter, fridge; a plant in the foreground. */
export function kitchen(): CartoonSet {
  const W = 1920, H = 1080;
  const BASE = 790; // where the back wall meets the floor (furniture against the wall stands here)
  const FLOOR = 950; // where the actors' feet stand: in front of the furniture
  const wall = `${rect(-200, -200, W + 400, BASE + 200, "#f3dc9b")}
    ${Array.from({ length: 16 }, (_, i) => `<path d="M${-200 + i * 150} -200 V${BASE}" stroke="#ead08a" stroke-width="22"/>`).join("")}
    ${rect(-200, BASE, W + 400, H - BASE + 200, "#d9a978")}
    ${Array.from({ length: 6 }, (_, i) => `<path d="M-200 ${BASE + 30 + i * i * 14} H${W + 200}" stroke="#c99868" stroke-width="3"/>`).join("")}
    <path d="M-200 ${BASE} H${W + 200}" ${ln}/>`;
  // Window over the sink: sky, two panes, a sill.
  const window = `<g ${ln}>
    ${rect(640, 200, 420, 300, "#bfe4f2")}
    <path d="M850 200 V500 M640 350 H1060"/>
    ${rect(620, 500, 460, 22, "#fff7e6")}</g>
    <ellipse cx="740" cy="270" rx="46" ry="16" fill="#fff"/><ellipse cx="960" cy="420" rx="60" ry="18" fill="#fff"/>`;
  // Counter (hip height for a scale-1 adult: top ≈ 0.5 × 530 px above the wall base) and cabinets.
  const counter = `<g ${ln}>
    ${rect(380, 545, 960, BASE - 545, "#7fb7a6")}
    ${[380, 620, 860, 1100].map((x) => `${rect(x + 14, 575, 212, BASE - 590, "#8fc7b5")}<path d="M${x + 100} 660 h40"/>`).join("")}
    ${rect(360, 530, 1000, 26, "#f7f1e3")}
    ${rect(400, 150, 200, 200, "#8fc7b5")}${rect(1100, 150, 220, 200, "#8fc7b5")}
    <path d="M480 300 h40 M1190 300 h40"/>
    <path d="M760 530 v-40 q0 -30 40 -30 h40" fill="none"/></g>`;
  // Fridge (taller than a person: ≈ 1.2 × 530).
  const fridge = `<g ${ln}>
    ${rect(1480, 140, 280, BASE - 140, "#f7f5f0", 'rx="22"')}
    <path d="M1480 380 H1760 M1510 230 v80 M1510 420 v120"/></g>
    ${rect(1550, 190, 60, 70, "#ff6b5b", `transform="rotate(-6 1580 225)"`)}`;
  return {
    width: W, height: H, background: "#f3dc9b", floor: FLOOR,
    marks: { left: 520, centre: 960, right: 1340 },
    layers: [
      { id: "wall", art: wall, z: -100 },
      { id: "window", art: window, z: -90 },
      { id: "counter", art: counter, z: -80 },
      { id: "fridge", art: fridge, z: -80 },
      // Foreground: in front of the actors (z > 0) and a little nearer (parallax > 1), kept in the
      // corner so it never covers a face. Its pot is cut by the frame edge: it reads as near.
      {
        id: "plant", z: 50, parallax: 1.15,
        art: `<g ${ln}><path d="M70 1080 L90 930 H250 L270 1080 Z" fill="#e0794f"/>
          <path d="M170 930 C120 820 40 800 20 760 C90 770 150 820 170 930 C170 800 220 740 280 720 C260 800 210 860 170 930" fill="#4e9a5b"/></g>`,
      },
    ],
    lighting: {
      lights: [{ id: "key", type: "directional", angle: 60, glow: 0 }],
      shading: { light: "key", color: "#8a5a6a", opacity: 0.18, rimOpacity: 0.35, offset: 5 },
      grade: { color: "#ffd9a0", opacity: 0.12, blend: "soft-light" },
    },
  };
}

// --- Park at night (16:9 or 9:16) ---------------------------------------------------------------------
/**
 * A park at night on a gentle slope: sky, moon and stars far away (low parallax), tree line in the
 * middle distance, a path the actors walk on (a ground surface), a bench and a street lamp whose
 * bulb is a point light cutting through the ambient darkness. Laid out from the frame size, so it
 * works for 16:9 and 9:16.
 */
export function parkAtNight(W = 1920, H = 1080, s = H > W ? 1.4 : 1): CartoonSet {
  // `s`: the actor scale the set is drawn for. Things people use (a lamp, a bench) are sized from
  // the characters (a kit adult is ~530 px tall at scale 1), never from the frame.
  const vertical = H > W;
  const FLOOR = Math.round(H * (vertical ? 0.78 : 0.86)); // ground at the middle of the frame
  const slope = Math.round(H * 0.03); // the path rises gently to the right
  const y = (x: number) => FLOOR - (slope * x) / W; // straight slope: easy to place things on
  const pad = 400; // overscan for camera moves and zoom-outs
  const surface = `M${-pad} ${y(-pad)} L${W + pad} ${y(W + pad)}`;
  const LAMP_X = Math.round(W * (vertical ? 0.72 : 0.62));
  const LAMP_H = Math.round(700 * s); // a street lamp: ~1.3 × a person
  const bulb: [number, number] = [LAMP_X, y(LAMP_X) - LAMP_H + 8];
  const stars = Array.from({ length: 70 }, (_, i) => `<circle cx="${((i * 263) % (W + 2 * pad)) - pad}" cy="${(i * 137) % Math.round(FLOOR * 0.55)}" r="${1.5 + (i % 3)}" fill="#fff" opacity="${0.4 + (i % 4) * 0.15}"/>`).join("");
  const trees = Array.from({ length: 9 }, (_, i) => {
    const x = -pad + i * ((W + 2 * pad) / 8), r = 120 + ((i * 53) % 70), top = FLOOR - 260 - ((i * 37) % 80);
    return `<rect x="${x - 14}" y="${top}" width="28" height="${FLOOR - top}" fill="#1c2a3f"/><circle cx="${x}" cy="${top - r * 0.5}" r="${r}" fill="#203553"/>`;
  }).join("");
  const benchX = Math.round(W * (vertical ? 0.2 : 0.22));
  const bw = Math.round(220 * s), bh = Math.round(70 * s); // seat at knee height
  const by = y(benchX + bw / 2);
  return {
    width: W, height: H, background: "#141b33", floor: FLOOR,
    marks: { left: Math.round(W * 0.3), lamp: LAMP_X - Math.round(W * (vertical ? 0.2 : 0.09)), right: Math.round(W * 0.8) },
    layers: [
      { id: "sky", z: -100, parallax: 0, art: `<defs><linearGradient id="nightSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1430"/><stop offset="1" stop-color="#2b3566"/></linearGradient></defs>${rect(0, 0, W, H, "url(#nightSky)")}` },
      { id: "stars", z: -95, parallax: 0.05, art: `${stars}<circle cx="${W * 0.82}" cy="${H * 0.14}" r="${H * 0.055}" fill="#f6efd2"/><circle cx="${W * 0.82 - H * 0.022}" cy="${H * 0.13}" r="${H * 0.05}" fill="#141b33"/>` },
      { id: "trees", z: -80, parallax: 0.5, art: trees },
      {
        id: "ground", z: -60,
        art: `<path d="${surface} V${H + pad} H${-pad} Z" fill="#263f3a"/>
          <path d="M${-pad} ${y(-pad) + 26} L${W + pad} ${y(W + pad) + 26} V${H + pad} H${-pad} Z" fill="#3b4a52"/>
          <path d="${surface}" ${ln} fill="none"/>
          <g ${ln}><path d="M${benchX} ${by - bh} h${bw} M${benchX + 20} ${by - bh} V${by} M${benchX + bw - 20} ${by - bh} V${by} M${benchX} ${by - 1.9 * bh} h${bw}" fill="none" stroke="#7a5a44" stroke-width="${16 * s}"/></g>`,
      },
    ],
    // The lamp is a prop standing on the path (its post's foot at its origin): it can be moved,
    // switched (opacity) or knocked over without redrawing the set.
    props: [{
      id: "lamp", x: LAMP_X, y: y(LAMP_X), z: -10,
      art: `<g ${ln}><rect x="-11" y="${-LAMP_H + 20}" width="22" height="${LAMP_H - 20}" fill="#3c4256"/>
        <rect x="-28" y="-18" width="56" height="18" fill="#3c4256"/>
        <path d="M-42 ${-LAMP_H + 20} L42 ${-LAMP_H + 20} L28 ${-LAMP_H - 30} L-28 ${-LAMP_H - 30} Z" fill="#3c4256"/>
        <ellipse cx="0" cy="${-LAMP_H + 12}" rx="26" ry="12" fill="#ffe9a8"/></g>`,
    }],
    surfaces: [{ id: "path", path: surface }],
    lighting: {
      ambient: { color: "#1c1f55", opacity: 0.5 },
      lights: [
        { id: "bulb", type: "point", x: bulb[0], y: bulb[1], radius: Math.round(560 * s), glow: 0.5, color: "#ffd98a", flicker: { amount: 0.06 } },
        { id: "key", type: "directional", angle: 120, glow: 0 },
      ],
      shading: { light: "key", color: "#2b2a6b", opacity: 0.3, rim: "#ffd98a", rimOpacity: 0.6, offset: 6 },
      vignette: { color: "#000", opacity: 0.35 },
    },
  };
}

// --- Classroom (16:9) --------------------------------------------------------------------------------
/** A classroom: chalkboard wall, windows with daylight, a clock; a row of desks in the foreground. */
export function classroom(): CartoonSet {
  const W = 1920, H = 1080;
  const BASE = 780, FLOOR = 930;
  const room = `${rect(-200, -200, W + 400, BASE + 200, "#cfe0d4")}
    ${rect(-200, BASE - 40, W + 400, 40, "#a7bfae")}
    ${rect(-200, BASE, W + 400, H - BASE + 200, "#c58f5e")}
    ${Array.from({ length: 14 }, (_, i) => `<path d="M${-200 + i * 170} ${BASE} L${-420 + i * 210} ${H + 200}" stroke="#b27e50" stroke-width="3"/>`).join("")}
    <path d="M-200 ${BASE} H${W + 200}" ${ln}/>`;
  const windows = `<g ${ln}>${[90, 330].map((x) => `${rect(x, 170, 200, 360, "#bfe4f2")}<path d="M${x + 100} 170 V530 M${x} 350 H${x + 200}"/>`).join("")}</g>`;
  const board = `<g ${ln}>${rect(640, 170, 900, 420, "#2f5446", 'rx="6"')}${rect(630, 590, 920, 18, "#b98c5f")}</g>
    <g fill="none" stroke="#eef3ea" stroke-width="5" stroke-linecap="round" opacity="0.9">
      <text x="720" y="330" font-family="Chalkboard, Comic Sans MS, sans-serif" font-size="96" fill="#eef3ea" stroke="none">2 + 2 = ?</text>
      <circle cx="1300" cy="380" r="90"/><path d="M1210 380 h180 M1300 290 v180"/></g>`;
  const clock = `<g ${ln}><circle cx="1720" cy="230" r="62" fill="#fff7e6"/><path d="M1720 230 V190 M1720 230 L1748 246"/></g>`;
  // Foreground desks: low enough to hide only legs, never faces; nearer than the actors.
  const desk = (x: number) => `<g ${ln}>${rect(x, 905, 380, 28, "#d9a46a", 'rx="6"')}<path d="M${x + 30} 933 V1120 M${x + 350} 933 V1120" stroke-width="14" stroke="#6e5a4a"/>${rect(x + 40, 880, 120, 26, "#f2efe6")}${rect(x + 60, 870, 90, 12, "#ff6b5b")}</g>`;
  return {
    width: W, height: H, background: "#cfe0d4", floor: FLOOR,
    // Heads read best against a plain light wall, not the dark board: the teacher's mark is beside it.
    marks: { teacher: 520, centre: 960, right: 1660 },
    layers: [
      { id: "room", art: room, z: -100 },
      { id: "windows", art: windows, z: -90 },
      { id: "board", art: board, z: -90 },
      { id: "clock", art: clock, z: -90 },
      { id: "desks", art: `${desk(-80)}${desk(1640)}`, z: 50, parallax: 1.2 },
    ],
    lighting: {
      // Daylight from the windows on the left: the key light travels to the right and down.
      lights: [{ id: "sun", type: "directional", angle: 30, glow: 0 }],
      shading: { light: "sun", color: "#5b6f8a", opacity: 0.2, rimOpacity: 0.4, offset: 5 },
    },
  };
}

// --- Rendering ---------------------------------------------------------------------------------------
const LOOK: CartoonLook = {
  name: "Ana", build: "woman", female: true, skin: "#d9a07e", hair: "bob", hairColor: "#3a2418",
  top: "tee", topColor: "#2ec4b6", bottom: "pants", bottomColor: "#34406b", shoes: "sneakers", shoeColor: "#f4f1ea",
};
const characters = { ana: cartoonCharacter(LOOK) };

/** A scene of a set, optionally with Ana standing at a mark (scale for a 1080-high wide shot ≈ 1). */
function sceneOf(set: CartoonSet, actor?: { x: number; scale: number; flip?: boolean }, extra: Partial<SceneDoc> = {}): SceneDoc {
  const onSurface = set.surfaces?.[0];
  return {
    format: "toon-scene", version: 1, width: set.width, height: set.height, fps: 30, duration: 3,
    background: set.background,
    characters: { ana: "inline" }, // the parsed rig is passed in the assets below
    camera: { x: set.width / 2, y: set.height / 2, zoom: 1 },
    world: onSurface ? { surfaces: set.surfaces } : undefined,
    layers: set.layers,
    props: set.props,
    lighting: set.lighting,
    actors: actor ? [{
      id: "ana", character: "ana", x: actor.x, y: set.floor, scale: actor.scale, flip: actor.flip,
      // On a sloped set the surface sets y at the actor's x (the y above is ignored).
      ...(onSurface ? { ground: { surface: onSurface.id } } : {}),
    }] : [],
    script: actor ? ([
      { at: 0, actor: "ana", action: "play", clip: "idle", loop: true, layer: -1, fadeIn: 0 },
    ] as ActionDef[]) : [],
    ...extra,
  } as SceneDoc;
}

async function still(name: string, doc: SceneDoc, t = 1) {
  const scene = await prepareScene(doc, { characters });
  const svg = join(OUT, `${name}.svg`);
  writeFileSync(svg, frameToSVG(evaluateScene(scene, t)));
  execFileSync("rsvg-convert", ["-w", String(Math.round(doc.width / 2)), "-o", join(OUT, `${name}.png`), svg]);
  console.log(`out/${name}.png`);
}

if (process.argv[1]?.endsWith("sets.ts")) {
  mkdirSync(OUT, { recursive: true });
  const k = kitchen(), p = parkAtNight(), c = classroom(), pv = parkAtNight(1080, 1920);
  await still("kitchen-empty", sceneOf(k));
  await still("kitchen-actor", sceneOf(k, { x: k.marks.centre, scale: 1 }));
  await still("park-empty", sceneOf(p));
  await still("park-actor", sceneOf(p, { x: p.marks.lamp, scale: 1 }));
  // The same park, with the camera pushed in on Ana (a camera move: the sky stays, trees drift less).
  await still("park-closeup", sceneOf(p, { x: p.marks.lamp, scale: 1 }, {
    script: [
      { at: 0, actor: "ana", action: "play", clip: "idle", loop: true, layer: -1, fadeIn: 0 },
      { at: 0, actor: "ana", action: "lookAt", target: "lamp" },
      { at: 0, action: "camera", frame: ["ana"], on: "face", padding: 220, duration: 3 },
    ] as ActionDef[],
  }), 2.5);
  await still("classroom-empty", sceneOf(c));
  await still("classroom-actor", sceneOf(c, { x: c.marks.teacher, scale: 1 }));
  await still("park-vertical-actor", sceneOf(pv, { x: pv.marks.lamp, scale: 1.4 }));
}
