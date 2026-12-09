import { type RoomCamera, floorLines, floorPolygon, roomPoint } from "@anime-studio/kit";
import { SET_FORMAT, type SetDoc } from "../../project/schema";
import type { EditableSet } from "./model";

/**
 * The templates a new set starts from (pure): an empty stage, an outdoor scene in parallax layers,
 * a room drawn in one-point perspective with the kit's room helpers. All of them fit any frame
 * size (16:9, 9:16, square) and produce scenes the engine validates.
 */

export type TemplateId = "empty" | "outdoor" | "room";

export interface Template {
  id: TemplateId;
  name: string;
  description: string;
  make(size: { width: number; height: number }): SetDoc;
}

const r = (n: number) => Math.round(n * 10) / 10;
const pts = (p: [number, number][]) => p.map(([x, y]) => `${r(x)} ${r(y)}`).join(" L ");

function base(width: number, height: number, background: string, ground: number): EditableSet {
  return { format: SET_FORMAT, version: 1, width, height, background, layers: [], props: [], world: { ground }, marks: [] };
}

function marksOn(width: number, ground: number) {
  return [
    { id: "left", x: Math.round(width * 0.25), y: ground },
    { id: "center", x: Math.round(width / 2), y: ground },
    { id: "right", x: Math.round(width * 0.75), y: ground },
  ];
}

function empty({ width, height }: { width: number; height: number }): SetDoc {
  const g = Math.round(height * 0.83);
  return { ...base(width, height, "#BDE6F5", g), marks: [{ id: "center", x: Math.round(width / 2), y: g }] };
}

function outdoor({ width: w, height: h }: { width: number; height: number }): SetDoc {
  const g = Math.round(h * 0.83);
  const set = base(w, h, "#DDF1F8", g);
  set.layers = [
    {
      id: "sky",
      z: -100,
      parallax: 0,
      art: `<defs><linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#78BFE6"/><stop offset="0.7" stop-color="#CFEAF4"/><stop offset="1" stop-color="#F3E9D2"/></linearGradient></defs><rect x="-20" y="-20" width="${w + 40}" height="${h + 40}" fill="url(#sky-grad)"/>`,
    },
    {
      id: "clouds",
      z: -95,
      parallax: 0.1,
      tile: { x: w },
      scroll: -10,
      art: `<g fill="#FFFFFF" opacity="0.92"><ellipse cx="${r(w * 0.16)}" cy="${r(h * 0.17)}" rx="${r(w * 0.06)}" ry="${r(h * 0.04)}"/><ellipse cx="${r(w * 0.2)}" cy="${r(h * 0.15)}" rx="${r(w * 0.045)}" ry="${r(h * 0.05)}"/><ellipse cx="${r(w * 0.62)}" cy="${r(h * 0.11)}" rx="${r(w * 0.07)}" ry="${r(h * 0.035)}"/><ellipse cx="${r(w * 0.58)}" cy="${r(h * 0.1)}" rx="${r(w * 0.035)}" ry="${r(h * 0.04)}"/></g>`,
    },
    {
      id: "far-hills",
      z: -90,
      parallax: 0.3,
      art: `<path d="M${r(-w * 0.4)} ${r(g - h * 0.1)} C ${r(w * 0.05)} ${r(g - h * 0.34)} ${r(w * 0.3)} ${r(g - h * 0.3)} ${r(w * 0.5)} ${r(g - h * 0.2)} S ${r(w * 0.95)} ${r(g - h * 0.36)} ${r(w * 1.4)} ${r(g - h * 0.14)} L ${r(w * 1.4)} ${r(h * 1.4)} L ${r(-w * 0.4)} ${r(h * 1.4)} Z" fill="#A9C9D6"/>`,
    },
    {
      id: "near-hills",
      z: -80,
      parallax: 0.6,
      art: `<path d="M${r(-w * 0.4)} ${r(g - h * 0.02)} C ${r(w * 0.1)} ${r(g - h * 0.22)} ${r(w * 0.4)} ${r(g - h * 0.2)} ${r(w * 0.62)} ${r(g - h * 0.08)} S ${r(w * 1.1)} ${r(g - h * 0.2)} ${r(w * 1.4)} ${r(g - h * 0.06)} L ${r(w * 1.4)} ${r(h * 1.4)} L ${r(-w * 0.4)} ${r(h * 1.4)} Z" fill="#8DBF73"/>`,
    },
    {
      id: "ground",
      z: -60,
      art: `<path d="M${r(-w * 0.5)} ${g - 14} Q ${r(w / 2)} ${g - 30} ${r(w * 1.5)} ${g - 14} L ${r(w * 1.5)} ${r(h * 1.6)} L ${r(-w * 0.5)} ${r(h * 1.6)} Z" fill="#6FAE56"/><path d="M${r(-w * 0.5)} ${g + 30} Q ${r(w / 2)} ${g + 16} ${r(w * 1.5)} ${g + 30}" fill="none" stroke="#5F9C48" stroke-width="8" stroke-linecap="round"/>`,
    },
  ];
  set.marks = marksOn(w, g);
  set.editor = { locked: ["layer:sky"] };
  return set;
}

function room({ width: w, height: h }: { width: number; height: number }): SetDoc {
  // One-point perspective: the floor line near the bottom of the frame, the eye a little under the middle.
  const g = Math.round(h * 0.86);
  const cam: RoomCamera = { horizon: Math.round(h * 0.42), vpx: w / 2, y0: g, dist: Math.max(w, h) * 0.9 };
  const depth = Math.max(w, h) * 0.55;
  const x0 = -w * 0.15;
  const x1 = w * 1.15;
  const back = (x: number, hgt = 0) => roomPoint(cam, x, depth, hgt);
  const [blx, bly] = back(x0);
  const [brx] = back(x1);
  const wallTop = -h * 0.2;
  const set = base(w, h, "#E9DCC8", g);
  const floor = floorPolygon(cam, [
    [x0 - w, 0],
    [x1 + w, 0],
    [x1, depth],
    [x0, depth],
  ]);
  const lines = floorLines(cam, { x0: x0 - w * 0.6, x1: x1 + w * 0.6, depth, size: Math.round(w / 12), kind: "boards", color: "#9B6E46", width: 2.5, opacity: 0.45 });
  const sideL = [
    [-w * 0.6, wallTop],
    [blx, wallTop],
    [blx, bly],
    [-w * 0.6, g + h * 0.3],
  ] as [number, number][];
  const sideR = [
    [brx, wallTop],
    [w * 1.6, wallTop],
    [w * 1.6, g + h * 0.3],
    [brx, bly],
  ] as [number, number][];
  set.layers = [
    {
      id: "wall",
      z: -100,
      art: `<rect x="${r(blx)}" y="${r(wallTop)}" width="${r(brx - blx)}" height="${r(bly - wallTop)}" fill="#EBDDC6"/><rect x="${r(blx)}" y="${r(bly - h * 0.03)}" width="${r(brx - blx)}" height="${r(h * 0.03)}" fill="#C9AE8C"/><path d="M${pts(sideL)} Z" fill="#DCCAB0"/><path d="M${pts(sideR)} Z" fill="#DCCAB0"/>`,
    },
    {
      id: "floor",
      z: -90,
      art: `<path d="M${pts(floor)} Z" fill="#C99566"/>${lines}<rect x="${r(-w * 0.6)}" y="${g}" width="${r(w * 2.2)}" height="${r(h)}" fill="#C99566"/>`,
    },
  ];
  const winW = Math.min(w, h) * 0.32;
  const wallMid = (wallTop + bly) / 2 + h * 0.06;
  set.props = [
    {
      id: "window",
      z: -80,
      x: Math.round(w * 0.3),
      y: Math.round(Math.max(wallMid, h * 0.36)),
      art: `<rect x="${r(-winW / 2)}" y="${r(-winW * 0.4)}" width="${r(winW)}" height="${r(winW * 0.8)}" rx="4" fill="#F7F1E6" stroke="#7A6450" stroke-width="5"/><rect x="${r(-winW / 2 + 14)}" y="${r(-winW * 0.4 + 14)}" width="${r(winW - 28)}" height="${r(winW * 0.8 - 28)}" fill="#BFE0EE"/><path d="M0 ${r(-winW * 0.4 + 14)} V ${r(winW * 0.4 - 14)} M ${r(-winW / 2 + 14)} 0 H ${r(winW / 2 - 14)}" stroke="#F7F1E6" stroke-width="10"/>`,
    },
  ];
  set.marks = marksOn(w, g);
  set.editor = { locked: ["layer:wall", "layer:floor"] };
  return set;
}

export const TEMPLATES: Template[] = [
  { id: "empty", name: "Empty", description: "A background colour and a ground line", make: empty },
  { id: "outdoor", name: "Outdoor", description: "Sky, drifting clouds, hills in parallax and the ground", make: outdoor },
  { id: "room", name: "Room", description: "A wall and a wooden floor in one-point perspective, with a window", make: room },
];

export const templateById = (id: TemplateId): Template => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
