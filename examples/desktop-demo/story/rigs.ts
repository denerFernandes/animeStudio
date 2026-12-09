/**
 * The film's scenery rigs, drawn in code to real proportion with the cast (the people are kit
 * characters at scale 0.55: about 177 px to the metre). Every rig is drawn facing right, its origin
 * on the ground at its middle.
 *
 *   bus  a 10 m city bus (1770 × 550 px). A `drive` clip (one turn of the wheels, `stride` = the
 *        wheel's circumference) for the director's drive-bys, and the clips it plays as a set fixture
 *        at the stop: `away` (held out of the picture, behind itself), `arrive` (pulls in and brakes),
 *        `open` / `close` (the doors), `leave` (pulls away).
 *   car  a 4 m hatchback (700 × 260 px), recoloured per drive-by (`palette.paint`), `drive` clip.
 *   wc   a portable toilet cabin (1.1 × 2.4 m), a fixture: its door swings open towards the camera
 *        (`open` / `close`) and the slot on the door shows `occupied` / `vacant` (part `light`).
 */
import type { ToonDoc } from "@anime-studio/core";

export const INK = "#2a2733";
const LINE = 4;
const s = (attrs = "") => `stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round" ${attrs}`;

// ── Wheels ───────────────────────────────────────────────────────────────────────────────────
const wheel = (r: number) => {
  const spokes = [0, 72, 144, 216, 288]
    .map((a) => {
      const c = Math.cos((a * Math.PI) / 180), n = Math.sin((a * Math.PI) / 180);
      return `<path d="M${(c * r * 0.18).toFixed(1)} ${(n * r * 0.18).toFixed(1)} L${(c * r * 0.5).toFixed(1)} ${(n * r * 0.5).toFixed(1)}" stroke="#6b7180" stroke-width="${(r * 0.09).toFixed(1)}" stroke-linecap="round"/>`;
    })
    .join("");
  return `<circle r="${r}" fill="#26232c" ${s()}/><circle r="${(r * 0.58).toFixed(1)}" fill="#c9cdd6" stroke="${INK}" stroke-width="3"/>${spokes}<circle r="${(r * 0.17).toFixed(1)}" fill="#8a909c"/>`;
};

/** A rigid wheel part on its own bone (the art in the bone's frame: it turns about its hub). */
const wheelPart = (id: string, r: number) => ({ id, type: "rigid", bone: id, space: "bone", art: wheel(r) });

// ── The bus ──────────────────────────────────────────────────────────────────────────────────
export const BUS = { length: 1770, height: 550, wheel: 86, rearX: -570, frontX: 545 };
const BW = BUS.length / 2;

function busBody(): string {
  const top = -540, skirt = -46;
  const winY = -468, winH = 150;
  // Side windows behind the front door (from the back to the middle door, then to the front door).
  const panes: string[] = [];
  const pane = (x0: number, x1: number) => panes.push(`<rect x="${x0}" y="${winY}" width="${x1 - x0}" height="${winH}" rx="10" fill="#9fd4ec" ${s()}/><path d="M${x0 + 18} ${winY + winH - 22} L${x0 + 60} ${winY + 18}" stroke="#e6f6fd" stroke-width="10" stroke-linecap="round" opacity="0.8"/>`);
  for (let x = -850; x < -80; x += 192) pane(x, Math.min(x + 176, -60));
  for (let x = 130; x < 620; x += 168) pane(x, Math.min(x + 152, 628));
  return [
    // Shadow on the road.
    `<ellipse cx="0" cy="-4" rx="${BW - 40}" ry="16" fill="#000" opacity="0.18"/>`,
    // Body.
    `<path d="M${-BW} ${skirt} L${-BW} ${top + 40} Q${-BW} ${top} ${-BW + 40} ${top} L${BW - 120} ${top} Q${BW - 40} ${top} ${BW - 20} ${top + 70} L${BW} ${skirt - 40} Q${BW} ${skirt} ${BW - 40} ${skirt} Z" fill="palette(paint)" ${s()}/>`,
    // Roof band and the stripe under the windows.
    `<path d="M${-BW + 6} ${top + 34} Q${-BW + 6} ${top + 6} ${-BW + 40} ${top + 6} L${BW - 122} ${top + 6} Q${BW - 60} ${top + 6} ${BW - 44} ${top + 50}" fill="none" stroke="#fbf6ea" stroke-width="18"/>`,
    `<rect x="${-BW + 4}" y="${winY + winH + 24}" width="${BW * 2 - 8}" height="26" fill="palette(trim)"/>`,
    // Lower skirt.
    `<path d="M${-BW} ${skirt - 70} L${BW - 4} ${skirt - 70} L${BW} ${skirt - 30} Q${BW} ${skirt} ${BW - 40} ${skirt} L${-BW} ${skirt} Z" fill="#3b3f4c" ${s()}/>`,
    // Wheel arches.
    `<path d="M${BUS.rearX - 112} ${skirt} A112 112 0 0 1 ${BUS.rearX + 112} ${skirt} Z" fill="#1d1b22" ${s()}/>`,
    `<path d="M${BUS.frontX - 112} ${skirt} A112 112 0 0 1 ${BUS.frontX + 112} ${skirt} Z" fill="#1d1b22" ${s()}/>`,
    ...panes,
    // The door openings (dark inside, with a step): the leaves are parts of their own over them.
    `<rect x="-56" y="${winY - 6}" width="156" height="${skirt - 20 - (winY - 6)}" fill="#2f3542" ${s()}/>`,
    `<rect x="640" y="${winY - 6}" width="156" height="${skirt - 20 - (winY - 6)}" fill="#2f3542" ${s()}/>`,
    `<rect x="-50" y="${skirt - 40}" width="144" height="16" fill="#8a909c"/><rect x="646" y="${skirt - 40}" width="144" height="16" fill="#8a909c"/>`,
    // Windscreen and the destination sign.
    `<path d="M808 ${winY - 52} L${BW - 52} ${winY - 52} Q${BW - 12} ${winY + 30} ${BW - 8} ${winY + winH + 6} L808 ${winY + winH + 6} Z" fill="#9fd4ec" ${s()}/>`,
    `<path d="M830 ${winY + winH - 10} L860 ${winY - 30}" stroke="#e6f6fd" stroke-width="12" stroke-linecap="round" opacity="0.8"/>`,
    // Route 88 (the sign reads the same mirrored, on a bus driving left).
    `<rect x="640" y="${top + 14}" width="140" height="50" rx="8" fill="#1d1b22" ${s()}/>`,
    `<text x="710" y="${top + 52}" text-anchor="middle" font-family="Avenir Next, Helvetica Neue, Arial" font-weight="800" font-size="38" fill="#ffb02e">88</text>`,
    // Number on the back, a mirror, the lights, the bumper.
    `<rect x="${-BW + 24}" y="${top + 24}" width="90" height="56" rx="8" fill="#1d1b22" ${s()}/><text x="${-BW + 69}" y="${top + 66}" text-anchor="middle" font-family="Avenir Next, Helvetica Neue, Arial" font-weight="800" font-size="38" fill="#ffb02e">88</text>`,
    `<path d="M${BW - 18} ${winY - 30} L${BW + 30} ${winY - 30} L${BW + 30} ${winY + 40}" fill="none" ${s()}/><rect x="${BW + 18}" y="${winY + 30}" width="26" height="52" rx="6" fill="#3b3f4c" ${s()}/>`,
    `<rect x="${BW - 34}" y="${skirt - 118}" width="30" height="34" rx="8" fill="#fff6c8" ${s()}/>`,
    `<rect x="${-BW - 4}" y="${skirt - 118}" width="22" height="34" rx="6" fill="#e2584a" ${s()}/>`,
    `<rect x="${BW - 60}" y="${skirt - 26}" width="66" height="22" rx="8" fill="#55596a" ${s()}/>`,
  ].join("");
}

/** A door leaf of the bus (setup space): the frame, the glass, the rubber edge. */
const busLeaf = (x0: number) => {
  const y0 = -468 - 2, h = 468 - 46 - 26;
  return `<rect x="${x0}" y="${y0}" width="76" height="${h}" fill="palette(paint)" ${s()}/><rect x="${x0 + 12}" y="${y0 + 14}" width="52" height="${h - 120}" rx="6" fill="#9fd4ec" stroke="${INK}" stroke-width="3"/><rect x="${x0 + 12}" y="${y0 + h - 92}" width="52" height="70" rx="6" fill="#9fd4ec" stroke="${INK}" stroke-width="3"/>`;
};

const DRIVE_TURN = 360;
const turns = (dist: number, r: number) => Math.round(((dist / r) * 180) / Math.PI);
const AWAY = 3600;
const ARRIVE = 2.6, LEAVE = 2.8;
/** When the doors open after the arrival starts, and close after the departure starts. */
const OPEN_AT = 2.65, CLOSE_AT = 0.45;

export function busRig(): ToonDoc {
  const leaves = [
    { id: "doorM1", x: -56 }, { id: "doorM2", x: 24 },
    { id: "doorF1", x: 640 }, { id: "doorF2", x: 720 },
  ];
  const slide = (id: string) => (id.endsWith("1") ? -70 : 70);
  const doorTracks = (from: number, to: number, d: number, at = 0) =>
    Object.fromEntries(leaves.map((l) => [`bones.${l.id}.x`, [[0, from * slide(l.id)], [at, from * slide(l.id)], [at + d, to * slide(l.id), "easeInOut"]]]));
  return {
    format: "toon",
    version: 1,
    name: "bus",
    meta: { description: "bus: a 10 m city bus, route 88 (drawn facing right; a vehicle and a set fixture)", author: "examples/desktop-demo/story/rigs.ts" },
    palette: { paint: "#f2b632", trim: "#2b7f9e" },
    skeleton: [
      { id: "root" },
      { id: "body", parent: "root", from: [0, -300], to: [200, -300] },
      { id: "wheelR", parent: "body", from: [BUS.rearX, -BUS.wheel] },
      { id: "wheelF", parent: "body", from: [BUS.frontX, -BUS.wheel] },
      ...leaves.map((l) => ({ id: l.id, parent: "body", from: [l.x + 38, -260], to: [l.x + 76, -260] })),
    ],
    parts: [
      { id: "body", type: "rigid", bone: "body", art: busBody() },
      ...leaves.map((l) => ({ id: l.id, type: "rigid", bone: l.id, art: busLeaf(l.x) })),
      wheelPart("wheelR", BUS.wheel),
      wheelPart("wheelF", BUS.wheel),
    ],
    clips: {
      // One turn of the wheels: the director's drive-bys play it at the speed it covers the road.
      drive: { duration: 1, loop: true, stride: Math.round(2 * Math.PI * BUS.wheel), tracks: { "bones.wheelR.rotation": [[0, 0], [1, DRIVE_TURN, "linear"]], "bones.wheelF.rotation": [[0, 0], [1, DRIVE_TURN, "linear"]], "bones.body.y": [[0, 0], [0.5, -2], [1, 0]] } },
      // As a fixture: out of the picture behind itself until it arrives.
      away: { duration: 1, loop: true, tracks: { "bones.body.x": [[0, -AWAY], [1, -AWAY]] } },
      // Each visit to the stop is one clip (a fixture beat cross-fades from the clip before it, and
      // the body would blend towards `away` in between): pulls in, brakes, opens its doors, waits.
      arrive: {
        duration: OPEN_AT + 0.6,
        tracks: {
          "bones.body.x": [[0, -AWAY], [ARRIVE, 0, "easeOut"]],
          "bones.wheelR.rotation": [[0, 0], [ARRIVE, turns(AWAY, BUS.wheel), "easeOut"]],
          "bones.wheelF.rotation": [[0, 0], [ARRIVE, turns(AWAY, BUS.wheel), "easeOut"]],
          // The brakes: the body dips forward and rocks back.
          "bones.body.rotation": [[0, 0], [ARRIVE - 0.35, 0], [ARRIVE - 0.05, 1.1], [ARRIVE + 0.25, -0.4], [ARRIVE + 0.5, 0]],
          ...doorTracks(0, 1, 0.5, OPEN_AT),
        },
      },
      // Doors open at the stop → they close → it pulls away.
      depart: {
        duration: CLOSE_AT + 0.6 + LEAVE + 0.4,
        tracks: {
          ...doorTracks(1, 0, 0.5, CLOSE_AT),
          "bones.body.x": [[0, 0], [CLOSE_AT + 0.9, 0], [CLOSE_AT + 0.9 + LEAVE, AWAY, "easeIn"]],
          "bones.wheelR.rotation": [[0, 0], [CLOSE_AT + 0.9, 0], [CLOSE_AT + 0.9 + LEAVE, turns(AWAY, BUS.wheel), "easeIn"]],
          "bones.wheelF.rotation": [[0, 0], [CLOSE_AT + 0.9, 0], [CLOSE_AT + 0.9 + LEAVE, turns(AWAY, BUS.wheel), "easeIn"]],
          "bones.body.rotation": [[0, 0], [CLOSE_AT + 0.9, 0], [CLOSE_AT + 1.3, -0.6], [CLOSE_AT + 1.8, 0]],
        },
      },
    },
  } as unknown as ToonDoc;
}

// ── The car ──────────────────────────────────────────────────────────────────────────────────
export const CAR = { length: 700, wheel: 56, rearX: -228, frontX: 222 };

export function carRig(): ToonDoc {
  const body = [
    `<ellipse cx="0" cy="-3" rx="330" ry="12" fill="#000" opacity="0.18"/>`,
    `<path d="M-346 -40 L-346 -150 Q-340 -176 -300 -180 L-200 -184 Q-150 -262 -60 -264 L80 -264 Q150 -262 205 -190 L300 -170 Q346 -158 350 -110 L350 -40 Q350 -22 330 -22 L-330 -22 Q-346 -22 -346 -40 Z" fill="palette(paint)" ${s()}/>`,
    `<path d="M-180 -186 Q-138 -244 -70 -246 L-12 -246 L-12 -186 Z" fill="#9fd4ec" ${s()}/>`,
    `<path d="M10 -186 L10 -246 L74 -246 Q130 -244 178 -190 Z" fill="#9fd4ec" ${s()}/>`,
    `<path d="M-120 -194 L-90 -236" stroke="#e6f6fd" stroke-width="9" stroke-linecap="round" opacity="0.8"/>`,
    `<path d="M-4 -180 L-4 -40" fill="none" stroke="${INK}" stroke-width="3"/><path d="M-200 -180 L-210 -40" fill="none" stroke="${INK}" stroke-width="3"/>`,
    `<rect x="-60" y="-150" width="34" height="9" rx="4" fill="${INK}"/><rect x="130" y="-150" width="34" height="9" rx="4" fill="${INK}"/>`,
    `<path d="M${CAR.rearX - 80} -22 A80 80 0 0 1 ${CAR.rearX + 80} -22 Z" fill="#1d1b22" ${s()}/>`,
    `<path d="M${CAR.frontX - 80} -22 A80 80 0 0 1 ${CAR.frontX + 80} -22 Z" fill="#1d1b22" ${s()}/>`,
    `<rect x="318" y="-140" width="30" height="26" rx="8" fill="#fff6c8" ${s()}/>`,
    `<rect x="-350" y="-146" width="18" height="34" rx="6" fill="#e2584a" ${s()}/>`,
    `<rect x="300" y="-62" width="56" height="20" rx="8" fill="#55596a" ${s()}/><rect x="-356" y="-62" width="50" height="20" rx="8" fill="#55596a" ${s()}/>`,
  ].join("");
  return {
    format: "toon",
    version: 1,
    name: "car",
    meta: { description: "car: a 4 m hatchback (drawn facing right; a vehicle for drive-bys)", author: "examples/desktop-demo/story/rigs.ts" },
    palette: { paint: "#e2584a" },
    skeleton: [
      { id: "root" },
      { id: "body", parent: "root", from: [0, -140], to: [100, -140] },
      { id: "wheelR", parent: "body", from: [CAR.rearX, -CAR.wheel] },
      { id: "wheelF", parent: "body", from: [CAR.frontX, -CAR.wheel] },
    ],
    parts: [{ id: "body", type: "rigid", bone: "body", art: body }, wheelPart("wheelR", CAR.wheel), wheelPart("wheelF", CAR.wheel)],
    clips: {
      drive: { duration: 1, loop: true, stride: Math.round(2 * Math.PI * CAR.wheel), tracks: { "bones.wheelR.rotation": [[0, 0], [1, DRIVE_TURN, "linear"]], "bones.wheelF.rotation": [[0, 0], [1, DRIVE_TURN, "linear"]], "bones.body.y": [[0, 0], [0.5, -1.5], [1, 0]] } },
    },
  } as unknown as ToonDoc;
}

// ── The portable toilet ──────────────────────────────────────────────────────────────────────
export const WC = { width: 200, height: 430, doorX0: -78, doorX1: 78 };

/** How long a visit clip lasts: the door shuts at its end. */
export const VISIT = 2.8;
type Keys = Record<string, (number | string)[][]>;
/** Two track sets one after the other (the second shifted by `at`). */
const merge = (a: Keys, b: Keys, at: number): Keys =>
  Object.fromEntries(Object.keys(a).map((k) => [k, [...a[k], ...b[k].map(([t, ...rest]) => [(t as number) + at, ...rest])]]));

export function wcRig(): ToonDoc {
  const top = -WC.height;
  const shell = [
    `<ellipse cx="0" cy="-2" rx="118" ry="10" fill="#000" opacity="0.2"/>`,
    `<rect x="-100" y="${top + 26}" width="200" height="${WC.height - 26}" rx="6" fill="#2f78c8" ${s()}/>`,
    // Ribs of the moulded walls, either side of the door.
    `<path d="M-90 ${top + 50} V-14 M90 ${top + 50} V-14" stroke="#235da0" stroke-width="6"/>`,
    // The roof: a lighter cap and a vent pipe.
    `<rect x="-14" y="${top - 40}" width="28" height="56" rx="6" fill="#d9e2ec" ${s()}/>`,
    `<path d="M-114 ${top + 34} Q-110 ${top - 6} -60 ${top - 8} L60 ${top - 8} Q110 ${top - 6} 114 ${top + 34} Z" fill="#e8eef5" ${s()}/>`,
    // The doorway: dark inside (shows when the door swings open).
    `<rect x="${WC.doorX0}" y="${top + 50}" width="${WC.doorX1 - WC.doorX0}" height="${WC.height - 64}" fill="#1c2f48" ${s()}/>`,
    `<rect x="${WC.doorX0 + 30}" y="-110" width="96" height="96" rx="10" fill="#dfe6ee" stroke="${INK}" stroke-width="3"/>`,
    `<rect x="-100" y="-16" width="200" height="16" fill="#235da0" ${s()}/>`,
  ].join("");
  const doorFront = [
    `<rect x="${WC.doorX0}" y="${top + 50}" width="${WC.doorX1 - WC.doorX0}" height="${WC.height - 64}" rx="4" fill="#3a88d8" ${s()}/>`,
    `<path d="M${WC.doorX0 + 16} ${top + 70} V-30 M${WC.doorX1 - 16} ${top + 70} V-30" stroke="#2f78c8" stroke-width="5"/>`,
    `<text x="0" y="${top + 172}" text-anchor="middle" font-family="Avenir Next, Helvetica Neue, Arial" font-weight="800" font-size="54" fill="#fbf6ea">WC</text>`,
    // The handle.
    `<rect x="${WC.doorX1 - 34}" y="-236" width="20" height="44" rx="6" fill="#d9e2ec" ${s()}/>`,
  ].join("");
  const slot = (fill: string, label: string) =>
    `<rect x="-52" y="-196" width="104" height="30" rx="8" fill="#e8eef5" stroke="${INK}" stroke-width="3"/><rect x="-46" y="-191" width="92" height="20" rx="5" fill="${fill}"/><text x="0" y="-176" text-anchor="middle" font-family="Avenir Next, Helvetica Neue, Arial" font-weight="800" font-size="14" fill="#fbf6ea">${label}</text>`;
  const doorBack = `<rect x="${WC.doorX0}" y="${top + 50}" width="${WC.doorX1 - WC.doorX0}" height="${WC.height - 64}" rx="4" fill="#5d9ee0" ${s()}/><rect x="${WC.doorX0 + 22}" y="-236" width="20" height="44" rx="6" fill="#d9e2ec" ${s()}/>`;
  // The door swings on its hinge (left edge): scaleX 1 → 0 edge-on → negative, opened out towards
  // the camera and seen from inside.
  const open = (d: number) => ({ "bones.door.scaleX": [[0, 1], [d * 0.45, 0.02, "easeIn"], [d, -0.42, "easeOut"]], "parts.doorFront.opacity": [[0, 1], [d * 0.45, 1], [d * 0.46, 0, "step"]], "parts.light.opacity": [[0, 1], [d * 0.45, 1], [d * 0.46, 0, "step"]]});
  const close = (d: number) => ({ "bones.door.scaleX": [[0, -0.42], [d * 0.55, 0.02, "easeIn"], [d, 1, "easeOut"]], "parts.doorFront.opacity": [[0, 0], [d * 0.55, 0], [d * 0.56, 1, "step"]], "parts.light.opacity": [[0, 0], [d * 0.55, 0], [d * 0.56, 1, "step"]]});
  return {
    format: "toon",
    version: 1,
    name: "wc",
    meta: { description: "wc: a portable toilet cabin (a set fixture: the door opens and closes, the slot shows occupied / vacant)", author: "examples/desktop-demo/story/rigs.ts" },
    skeleton: [{ id: "root" }, { id: "door", parent: "root", from: [WC.doorX0, -200], to: [WC.doorX1, -200] }],
    parts: [
      { id: "shell", type: "rigid", bone: "root", art: shell },
      { id: "doorBack", type: "rigid", bone: "door", art: doorBack },
      { id: "doorFront", type: "rigid", bone: "door", art: doorFront },
      { id: "light", type: "switch", bone: "door", default: "occupied", variants: { occupied: slot("#d8392f", "OCCUPIED"), vacant: slot("#3fa34d", "VACANT") } },
    ],
    clips: {
      // One visit (a fixture beat plays one clip): the door opens, stays open, closes again.
      visit: { duration: VISIT, tracks: merge(open(0.5), close(0.45), VISIT - 0.45) },
    },
  } as unknown as ToonDoc;
}
