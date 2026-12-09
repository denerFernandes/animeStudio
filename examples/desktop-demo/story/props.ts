/**
 * The props in the cast's hands, drawn in scene pixels for people at scale 0.55 (about 177 px to
 * the metre), each around its origin with the contact points the director fits to the hands:
 *
 *   coffee     a large takeaway cup with a lid and a sleeve (`grip`, `lip` for the drink gesture, `bottom`)
 *   handbag    Ida's bag, carried hanging from its handle (`hang`)
 */
import type { Kit } from "@anime-studio/director";
import { INK } from "./rigs";

const ln = (w = 2.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"`;

const coffee = () =>
  [
    `<path d="M-17 -22 L17 -22 L13 26 L-13 26 Z" fill="#fbf6ea" ${ln()}/>`,
    `<path d="M-15.5 -4 L15.5 -4 L14 14 L-14 14 Z" fill="#a0603a" ${ln(2)}/>`,
    `<circle cx="0" cy="5" r="4" fill="#fbf6ea"/>`,
    `<rect x="-20" y="-30" width="40" height="9" rx="4" fill="#c8664f" ${ln()}/>`,
    `<rect x="-12" y="-34" width="24" height="5" rx="2.5" fill="#c8664f" ${ln(2)}/>`,
  ].join("");

const handbag = () =>
  [
    `<path d="M-14 -4 Q-14 -30 0 -30 Q14 -30 14 -4" fill="none" stroke="${INK}" stroke-width="5"/>`,
    `<path d="M-14 -4 Q-14 -30 0 -30 Q14 -30 14 -4" fill="none" stroke="#7a3b2a" stroke-width="2.5"/>`,
    `<path d="M-30 -6 L30 -6 L34 30 Q34 36 28 36 L-28 36 Q-34 36 -34 30 Z" fill="#a5486a" ${ln()}/>`,
    `<path d="M-30 6 L30 6" stroke="${INK}" stroke-width="2"/><rect x="-6" y="2" width="12" height="9" rx="2" fill="#f2c14e" ${ln(1.8)}/>`,
  ].join("");

export const PROPS: Kit["props"] = {
  coffee: { art: coffee, radius: 26, carry: "up", points: { grip: [0, 6], lip: [10, -33], bottom: [0, 26], top: [0, -34] } },
  handbag: { art: handbag, radius: 36, hang: { damping: 0.3, limit: 25 }, points: { grip: [0, -30] } },
};
