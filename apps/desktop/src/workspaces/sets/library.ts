import type { SetDoc } from "../../project/schema";
import type { Item, ItemKind } from "./model";

/**
 * The built-in shapes of "Add layer / Add prop" (pure): simple, original drawings to block out a
 * set with, sized from the set (a door is about 1.35 × a kit adult, who stands ~530 px tall at
 * scale 1). Props are drawn around the point they stand on; layers that span the frame are drawn
 * in scene coordinates with overscan, so the camera can pan.
 */

export interface Shape {
  id: string;
  name: string;
  /** What it is added as by default. */
  kind: ItemKind;
  /** One line in the menu's tooltip. */
  hint: string;
  /** The item (its id is a base made free by the caller); `at` is where to put a prop. */
  make(set: SetDoc, id: string, at: [number, number]): Item;
}

const ground = (set: SetDoc) => set.world?.ground ?? Math.round(set.height * 0.83);

export const SHAPES: Shape[] = [
  {
    id: "rect",
    name: "Rectangle",
    kind: "prop",
    hint: "A rounded box, 200 × 200",
    make: (_s, id, [x, y]) => ({ id, x, y, art: `<rect x="-100" y="-100" width="200" height="200" rx="10" fill="#C9B8A6" stroke="#5B4A3C" stroke-width="4"/>` }),
  },
  {
    id: "ellipse",
    name: "Ellipse",
    kind: "prop",
    hint: "An ellipse, 240 × 160",
    make: (_s, id, [x, y]) => ({ id, x, y, art: `<ellipse cx="0" cy="0" rx="120" ry="80" fill="#E7C66B" stroke="#6B5524" stroke-width="4"/>` }),
  },
  {
    id: "ground",
    name: "Ground Strip",
    kind: "layer",
    hint: "Ground from the ground line down, past both sides of the frame",
    make: (s, id) => {
      const g = ground(s);
      const w = s.width;
      return {
        id,
        z: -60,
        art: `<path d="M${-w * 0.4} ${g - 10} Q ${w / 2} ${g - 24} ${w * 1.4} ${g - 10} L ${w * 1.4} ${s.height * 1.5} L ${-w * 0.4} ${s.height * 1.5} Z" fill="#79B65E"/><path d="M${-w * 0.4} ${g + 26} Q ${w / 2} ${g + 14} ${w * 1.4} ${g + 26}" fill="none" stroke="#66A24D" stroke-width="8" stroke-linecap="round"/>`,
      };
    },
  },
  {
    id: "sky",
    name: "Sky Gradient",
    kind: "layer",
    hint: "A vertical gradient fixed to the screen, at the back",
    make: (s, id) => ({
      id,
      z: -100,
      parallax: 0,
      art: `<defs><linearGradient id="${id}-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7EC8EE"/><stop offset="1" stop-color="#E3F4FA"/></linearGradient></defs><rect x="-20" y="-20" width="${s.width + 40}" height="${s.height + 40}" fill="url(#${id}-grad)"/>`,
    }),
  },
  {
    id: "hill",
    name: "Hill",
    kind: "layer",
    hint: "A rolling hill in the distance (parallax 0.5)",
    make: (s, id) => {
      const g = ground(s);
      const w = s.width;
      return {
        id,
        z: -80,
        parallax: 0.5,
        art: `<path d="M${-w * 0.3} ${g} C ${w * 0.05} ${g - s.height * 0.3} ${w * 0.35} ${g - s.height * 0.32} ${w * 0.6} ${g - s.height * 0.12} S ${w * 1.1} ${g - s.height * 0.22} ${w * 1.3} ${g - s.height * 0.05} L ${w * 1.3} ${s.height * 1.3} L ${-w * 0.3} ${s.height * 1.3} Z" fill="#9CCF7E"/>`,
      };
    },
  },
  {
    id: "cloud",
    name: "Cloud",
    kind: "prop",
    hint: "A soft cloud far away (parallax 0.2)",
    make: (_s, id, [x, y]) => ({
      id,
      x,
      y,
      parallax: 0.2,
      z: -90,
      art: `<g fill="#FFFFFF"><ellipse cx="-70" cy="10" rx="80" ry="38"/><ellipse cx="10" cy="-14" rx="78" ry="54"/><ellipse cx="85" cy="12" rx="70" ry="34"/><rect x="-140" y="10" width="290" height="36" rx="18"/></g>`,
    }),
  },
  {
    id: "tree",
    name: "Tree",
    kind: "prop",
    hint: "A round tree standing on its trunk's base",
    make: (_s, id, [x, y]) => ({
      id,
      x,
      y,
      art: `<path d="M-22 0 C -18 -90 -16 -190 -12 -260 L 12 -260 C 16 -190 18 -90 22 0 Z" fill="#8A5A3B"/><g fill="#4E9A4A"><circle cx="0" cy="-330" r="120"/><circle cx="-95" cy="-270" r="80"/><circle cx="95" cy="-270" r="84"/></g><path d="M-60 -380 a 70 70 0 0 1 90 -50" fill="none" stroke="#6FBF62" stroke-width="14" stroke-linecap="round"/>`,
    }),
  },
  {
    id: "window",
    name: "Window",
    kind: "prop",
    hint: "A four-pane window, centred on its middle",
    make: (_s, id, [x, y]) => ({
      id,
      x,
      y,
      art: `<rect x="-150" y="-120" width="300" height="240" rx="6" fill="#F4EFE6" stroke="#6B5A49" stroke-width="5"/><rect x="-130" y="-100" width="260" height="200" fill="#BFE3F2"/><path d="M0 -100 V 100 M -130 0 H 130" stroke="#F4EFE6" stroke-width="12"/><rect x="-165" y="120" width="330" height="18" rx="4" fill="#E2D6C3" stroke="#6B5A49" stroke-width="4"/>`,
    }),
  },
  {
    id: "door",
    name: "Door",
    kind: "prop",
    hint: "A door standing on its threshold (about 1.35 × a person)",
    make: (_s, id, [x, y]) => ({
      id,
      x,
      y,
      art: `<rect x="-170" y="-730" width="340" height="730" rx="6" fill="#E9E0D2" stroke="#5E4C3D" stroke-width="5"/><rect x="-140" y="-700" width="280" height="700" fill="#B9774B" stroke="#5E4C3D" stroke-width="5"/><rect x="-108" y="-660" width="216" height="270" rx="6" fill="none" stroke="#8E5737" stroke-width="6"/><rect x="-108" y="-350" width="216" height="300" rx="6" fill="none" stroke="#8E5737" stroke-width="6"/><circle cx="105" cy="-345" r="13" fill="#E8C36A" stroke="#5E4C3D" stroke-width="4"/>`,
    }),
  },
];

export const shapeById = (id: string): Shape | undefined => SHAPES.find((s) => s.id === id);
