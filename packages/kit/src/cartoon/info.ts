/**
 * Measurements of a built character (`cartoonInfo`) and how things are held (`HOLD`, `holdFit`, `boxFit`).
 */
import { type ToonDoc } from "@anime-studio/core";
import { type RigInfo, rigInfo } from "../info";
import { type V3 } from "../volume";
import { type CartoonLook, type CartoonOptions } from "./look";
import { type CartoonAnatomy, cartoonAnatomy, resolveStyle, styledAnatomy } from "./anatomy";

/**
 * Director measurements of a cartoon character: the skeleton's (`rigInfo`), its `extent` and
 * `height` measured from the character as drawn at rest in the main view (`drawnBounds`: a big
 * head, hair, a cap's peak, a belly — whatever the anatomy draws; the doc was built at its pitch),
 * the body's half depth from its anatomy (`depth.front`: out to the belly of a `heavy` look).
 */
export function cartoonInfo(doc: ToonDoc, look: CartoonLook, opts: CartoonOptions = {}): RigInfo {
  const a = opts.anatomy ?? (doc.meta as { anatomy?: CartoonAnatomy } | undefined)?.anatomy ?? styledAnatomy(cartoonAnatomy(look), resolveStyle(opts), look);
  const D = a.body.depth, heavy = look.heavy ?? 0;
  // (The belly's front, as `girthOf` shapes it: deeper and sagging forward with `heavy`.)
  return rigInfo(doc, { depth: { back: D, front: D * (1 + heavy * (look.female ? 0.42 : 0.6)) + heavy * D * (look.female ? 0.32 : 0.55) } });
}


/**
 * How things are held (2.5D characters): for each kind of hand-held object, the gesture clip, the
 * 3D direction of the object's long axis and of its front (body space: x right, y down, z towards the
 * viewer seen from the front), and its size relative to the holder's scale. From ergonomics studies of
 * phone use (held in front of the lower chest about a forearm from the eyes, the screen tilted up
 * towards them, the head bent forward) and from life drawing (the palm and fingers behind the object,
 * the thumb over its edge: seen from the front or the side you see the phone's back).
 *
 * `holdFit(kind, grip, top)` is the `grab` action's `fit` for an object drawn upright with its grip at
 * `grip` and its top at `top` (its own art's coordinates), its front (`art`) the face the holder looks
 * at and its `back` drawn as seen from behind.
 */
export const HOLD = {
  /** A phone being used: one hand, thumb scrolling (`textingTwo`: both thumbs). */
  phone: { clip: "texting", dir: [0, -0.8, 0.6] as V3, face: [0, -0.6, -0.8] as V3, scale: 0.5 },
  /** A box carried in both hands in front of the belly (`carry`; `boxFit`: its sides on the two hands). */
  box: { clip: "carry", dir: [1, 0, 0] as V3, face: [0, 0, 1] as V3, scale: 1 },
  /** A book or a tablet being read in both hands, a little lower and further than a phone. */
  book: { clip: "read", dir: [0, -0.7, 0.7] as V3, face: [0, -0.7, -0.7] as V3, scale: 0.9 },
} as const;

export function holdFit(kind: keyof typeof HOLD, grip: [number, number], top: [number, number]) {
  const h = HOLD[kind];
  return [{ point: grip, anchor: "hand" }, { point: top, dir: [...h.dir] as V3, face: [...h.face] as V3, fixed: true }];
}
/** The `grab`'s `also` for a two-handed hold (`textingTwo`, `read`): the far hand holds it too. */
export const holdBoth = ["handB"];
/**
 * The `grab`'s `fit` for something carried between the two hands (a box, a tray): its left side's
 * point on the near hand, turned so its right side's point is on the far hand (its own art's
 * coordinates). Grab it at `hand` with `also: holdBoth`, play `carry`.
 */
export function boxFit(left: [number, number], right: [number, number]) {
  return [{ point: left, anchor: "hand" }, { point: right, anchor: "handB" }];
}
