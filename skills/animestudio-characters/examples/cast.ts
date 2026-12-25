/**
 * A small original cast built with the fast path, `cartoonCharacter(look)`.
 *
 * Run from the repo root:  npx tsx skills/animestudio-characters/examples/cast.ts [style]
 * (style: cartoon — the default —, modern, painted or flat). Writes one `<id>.toon.json` per character to
 * skills/animestudio-characters/examples/out/ and prints each one's measurements and anatomy issues.
 *
 * The cast is designed for contrast: four heights and builds, four hair silhouettes, one dominant
 * hue each (teal, green, red, orange), and one signature accessory each (heels, glasses, cap, pearls),
 * so every character reads at thumbnail size and in a crowd.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ToonDoc } from "@anime-studio/core";
import { type CartoonLook, type CartoonOptions, cartoonCharacter, cartoonInfo } from "@anime-studio/kit";

export const LOOKS: Record<string, CartoonLook> = {
  // Tall, slim, sharp: a bob, a blazer and heels. Teal + a red accent.
  // (jacket / cardigan / blazer: `top2` is the jacket and its sleeves, `topColor` the shirt in the opening.)
  rosa: {
    name: "Rosa", build: "woman", female: true, tall: 1.05, skin: "#d9a07a", hair: "bob", hairColor: "#1c1a2e",
    top: "blazer", topColor: "#f3efe6", top2: "#2f7f8f", bottom: "skirt", bottomColor: "#22414a",
    shoes: "heels", shoeColor: "#c0392b", earrings: true, lipstick: "#b8343c", nose: "button",
  },
  // Small and round-faced: big light hair, glasses, freckles. Green.
  theo: {
    name: "Theo", build: "kid", skin: "#f1c9a5", hair: "curtains", hairColor: "#d08a2e", jaw: "chubby",
    top: "polo", topColor: "#6cbf4f", bottom: "bermuda", bottomColor: "#c8a16a",
    shoes: "canvas", shoeColor: "#e64a3b", socks: "#ffffff", glasses: true, freckles: true,
  },
  // Wide and heavy: square jaw, flat cap, checked shirt, stubble. Red.
  gus: {
    name: "Gus", build: "big", heavy: 0.7, skin: "#c98a62", hair: "buzz", hairColor: "#3a2a20", jaw: "square", nose: "wide",
    top: "shirt", topColor: "#c4473a", top2: "#f1d9a6", pattern: "checks", bottom: "pants", bottomColor: "#3d4a5c",
    shoes: "dress", shoeColor: "#3b2a24", hat: "flatCap", hatColor: "#6a5a48", stubble: true, earItem: "pencil",
  },
  // Short and stooped: a big white perm, a polka-dot blouse, a long skirt, pearls. Orange.
  // (A `pattern` prints the torso only: on a `dress` the skirt stays plain, so prefer a blouse + skirt.)
  ida: {
    name: "Ida", build: "elder", female: true, skin: "#f3d2bd", hair: "perm", hairColor: "#e6e3ee", nose: "round",
    top: "blouse", topColor: "#e8913a", pattern: "polka", stripe: "#fff4dc", bottom: "longSkirt", bottomColor: "#7a4a2a",
    shoes: "sandals", shoeColor: "#5a3a22", wrinkles: true, necklace: { kind: "pearls" },
  },
};

export const cast = (style?: CartoonOptions["style"]): Record<string, ToonDoc> =>
  Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look, style ? { style } : {})]));

// Run as a script: write the documents and print what the director will read.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const style = process.argv[2] as CartoonOptions["style"] | undefined;
  const out = join(dirname(fileURLToPath(import.meta.url)), "out");
  mkdirSync(out, { recursive: true });
  for (const [id, doc] of Object.entries(cast(style))) {
    const file = join(out, `${id}.toon.json`);
    writeFileSync(file, JSON.stringify(doc));
    const info = cartoonInfo(doc, LOOKS[id], style ? { style } : {});
    const issues = (doc.meta as { anatomyIssues?: unknown[] }).anatomyIssues ?? [];
    console.log(`${id.padEnd(5)} height ${info.height.toFixed(0).padStart(4)}  legs ${info.legLength.F.toFixed(0)}  ` +
      `extent ${info.extent.front.toFixed(0)}/${info.extent.back.toFixed(0)}  anatomy issues ${issues.length}  → ${file}`);
  }
}
