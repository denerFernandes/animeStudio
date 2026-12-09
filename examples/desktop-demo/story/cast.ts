/**
 * The cast of "The Queue": three city people built from kit looks, exactly the way the desktop
 * app's "New Character" builds them (`cartoonCharacter(look, options)` with the look's `name` set
 * to the cast id), so the project keeps each look and the Cast workspace edits it as a form.
 *
 *   Leo  the protagonist: a tall, thin young man in a red blazer, late for work, a big coffee in hand
 *   Ida  a tiny grandmother in a teal cardigan with pearls and a handbag, sitting at the bus stop
 *   Gus  a big, heavy man in a checked shirt and a flat cap (in the portable toilet when it starts)
 */
import type { ToonDoc } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter, cartoonInfo } from "@anime-studio/kit";

export interface Member {
  id: string;
  name: string;
  role: string;
  notes: string;
  tags: string[];
  look: Record<string, unknown>;
  options: Record<string, unknown>;
  /** Scale in the scenes (a cast member of the director's kit). */
  scale: number;
}

export const CAST: Member[] = [
  {
    id: "leo",
    name: "Leo",
    role: "lead",
    notes: "Late for work, a big takeaway coffee in his hand. Thinks everyone at a bus stop is waiting for the bus.",
    tags: ["protagonist", "office"],
    look: {
      name: "leo", build: "man", tall: 1.1, skin: "#f2d2b6", hair: "sidePart", hairColor: "#4a2e1c",
      top: "blazer", topColor: "#d8453b", top2: "#f6efe0", tie: "#2d3e74", bottom: "pants", bottomColor: "#2f3a5c",
      shoes: "dress", shoeColor: "#2a211d", nose: "long",
    },
    options: { style: "modern" },
    scale: 0.82,
  },
  {
    id: "ida",
    name: "Ida",
    role: "supporting",
    notes: "Sits at the bus stop with her handbag. She is not waiting for the bus.",
    tags: ["elder"],
    look: {
      name: "ida", build: "elder", female: true, skin: "#f3d2bd", hair: "perm", hairColor: "#e6e3ee", nose: "round",
      top: "cardigan", topColor: "#2e8f8a", top2: "#f6efe0", bottom: "longSkirt", bottomColor: "#6b4a7a",
      shoes: "dress", shoeColor: "#5a3a22", wrinkles: true, glasses: true, necklace: { kind: "pearls" },
    },
    options: { style: "modern" },
    scale: 0.82,
  },
  {
    id: "gus",
    name: "Gus",
    role: "supporting",
    notes: "Big, slow and content. Comes out of the portable toilet with his newspaper, knows to wave the bus down.",
    tags: ["big"],
    look: {
      name: "gus", build: "big", heavy: 0.75, skin: "#c98a62", hair: "buzz", hairColor: "#3a2a20", jaw: "square", nose: "wide",
      top: "shirt", topColor: "#4f8a4a", top2: "#e8d9a6", bottom: "pants", bottomColor: "#3d4a5c",
      shoes: "dress", shoeColor: "#3b2a24", hat: "flatCap", hatColor: "#6a5a48", stubble: true,
    },
    options: { style: "modern" },
    scale: 0.82,
  },
];

/** Builds a member's rig as the app does (the kit's rig, renamed to the cast id). */
export function buildMember(m: Member): ToonDoc {
  const doc = cartoonCharacter({ ...(m.look as unknown as CartoonLook), name: m.id }, m.options as never);
  return { ...doc, name: m.id } as ToonDoc;
}

export const infoOf = (m: Member, doc: ToonDoc) => cartoonInfo(doc, m.look as unknown as CartoonLook, m.options as never);
