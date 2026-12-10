/**
 * The props in the cast's hands, drawn in scene pixels for people at scale 0.55 (about 177 px to
 * the metre), each around its origin with the contact points the director fits to the hands:
 *
 *   coffee     a large takeaway cup with a lid and a sleeve (`grip`, `lip` for the drink gesture, `bottom`)
 *   handbag    Ida's bag, carried hanging from its handle (`hang`)
 *
 * A thing in a hand is sized on the hand: the hand closes round the cup, so the cup is no wider
 * where it is held (14 px) than the closed hand is long (14 px at this scale: 1.27 of the kit
 * hand's radius). That makes it a life-size large cup — 16 cm tall, 9 cm across the top; drawn
 * any bigger, the hand sits on its side like a ball instead of round it.
 */
import type { Kit } from "@anime-studio/director";
import { INK } from "./rigs";

const ln = (w = 2.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"`;

const coffee = () =>
  [
    `<path d="M-7.6 -9.8 L7.6 -9.8 L5.9 12 L-5.9 12 Z" fill="#fbf6ea" ${ln(2)}/>`,
    `<path d="M-7 -2 L7 -2 L6.3 6.6 L-6.3 6.6 Z" fill="#a0603a" ${ln(1.4)}/>`,
    `<rect x="-9" y="-13.8" width="18" height="4.2" rx="1.9" fill="#c8664f" ${ln(2)}/>`,
    `<rect x="-5.4" y="-15.7" width="10.8" height="2.6" rx="1.2" fill="#c8664f" ${ln(1.4)}/>`,
  ].join("");

const handbag = () =>
  [
    `<path d="M-14 -4 Q-14 -30 0 -30 Q14 -30 14 -4" fill="none" stroke="${INK}" stroke-width="5"/>`,
    `<path d="M-14 -4 Q-14 -30 0 -30 Q14 -30 14 -4" fill="none" stroke="#7a3b2a" stroke-width="2.5"/>`,
    `<path d="M-30 -6 L30 -6 L34 30 Q34 36 28 36 L-28 36 Q-34 36 -34 30 Z" fill="#a5486a" ${ln()}/>`,
    `<path d="M-30 6 L30 6" stroke="${INK}" stroke-width="2"/><rect x="-6" y="2" width="12" height="9" rx="2" fill="#f2c14e" ${ln(1.8)}/>`,
  ].join("");

export const PROPS: Kit["props"] = {
  coffee: { art: coffee, radius: 12, carry: "up", points: { grip: [0, 2.3], lip: [4.6, -15.3], bottom: [0, 12], top: [0, -15.7] } },
  handbag: { art: handbag, radius: 36, hang: { damping: 0.3, limit: 25 }, points: { grip: [0, -30] } },
};
