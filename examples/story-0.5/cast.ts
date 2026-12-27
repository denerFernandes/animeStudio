/**
 * The short film's cast. Nib is one look drawn by every style the kit has — the world she is in
 * redraws her — and Comma is her dog. The townsfolk are a modern TV-cartoon crowd of every build.
 */
import type { ToonDoc } from "@anime-studio/core";
import { animeStyle, type CartoonLook, type CartoonStyle, animalCharacter, cartoonCharacter } from "@anime-studio/kit";

/** Nib: a kid with a ponytail, a coral tee and a pencil behind her ear (her name is a pen's nib). */
export const NIB: CartoonLook = {
  name: "Nib", build: "kid", female: true, skin: "#f3c9a5", hair: "ponytail", hairColor: "#3a2440", accent: "#ffc93c",
  top: "tee", topColor: "#ff6b5b", bottom: "shorts", bottomColor: "#2d3e74", shoes: "sneakers", shoeColor: "#ffc93c",
  socks: "#ffffff", earItem: "pencil", freckles: true, eyeColor: "#3f7fd0",
};
const ANIME_NIB: CartoonLook = { ...NIB, hair: "animePonytail" };

const PAPER = "#fbf8ef";
/**
 * The doodle on the notebook page: every fill left as paper, one dark pen line, the hair shaded
 * graphite; small oval eyes set apart and a button nose that clears them (a clean pen drawing).
 */
const DOODLE_LOOK: CartoonLook = {
  ...NIB, nose: "button", skin: PAPER, hairColor: "#3b3946", accent: PAPER, topColor: PAPER, bottomColor: "#dfe2e8", shoeColor: PAPER, socks: PAPER,
};
const DOODLE_STYLE: CartoonStyle = {
  ink: "#1d1b26", shade: false, line: 3, limbs: "tube", hands: "open", eyes: "oval", posture: "upright", proportions: "bigHead", blush: false,
};

export const nibs = (): Record<string, ToonDoc> => ({
  nibDoodle: cartoonCharacter(DOODLE_LOOK, { style: DOODLE_STYLE }),
  // Home again: still a doodle, but she brought her colours back (the coral tee, the yellow sneakers).
  nibHome: cartoonCharacter({ ...DOODLE_LOOK, topColor: NIB.topColor, shoeColor: NIB.shoeColor, accent: NIB.accent }, { style: DOODLE_STYLE }),
  nibModern: cartoonCharacter(NIB, { style: "modern" }),
  nibFlat: cartoonCharacter(NIB, { style: "flat" }),
  nibPainted: cartoonCharacter(NIB, { style: "painted" }),
  nibTv: cartoonCharacter(ANIME_NIB, { style: "anime" }),
  nibHero: cartoonCharacter(ANIME_NIB, { style: { ...animeStyle(), line: 2.9, ink: "#16121a" } }),
  nibFilm: cartoonCharacter(ANIME_NIB, { style: "chibi" }),
});

/** Comma: a small white dog with one black ear (the comma) and a red collar. */
export const comma = () => animalCharacter({ name: "Comma", species: "dog", color: "#fbf7ee", color2: "#2b2730", markings: ["patch", "earTips"], ears: "floppy", collar: "#e2584a" });

/** The town: every build, the modern style. */
export const TOWN: Record<string, CartoonLook> = {
  baker: {
    name: "Bruno", build: "big", heavy: 1, skin: "#c98f6a", hair: "receding", hairColor: "#2a1c14", top: "shirt", topColor: "#fbf6ea", top2: "#e8e0cf",
    bottom: "pants", bottomColor: "#3b4a6b", shoes: "dress", shoeColor: "#3b2a24", apron: "#f2b544", moustache: true, nose: "round", jaw: "chubby",
  },
  florist: {
    name: "Rosa", build: "woman", female: true, heavy: 0.8, skin: "#8d5a3b", hair: "afro", hairColor: "#1e1410", top: "blouse", topColor: "#2ec4b6",
    bottom: "longSkirt", bottomColor: "#7a4fa0", shoes: "sandals", shoeColor: "#c0392b", earrings: true, accent: "#ffc93c",
  },
  reader: {
    name: "Theo", build: "man", tall: 1.12, skin: "#f2d2b6", hair: "slick", hairColor: "#6b4a2b", top: "blazer", topColor: "#f6efe0", top2: "#5b6b8c",
    bottom: "pants", bottomColor: "#2f3a5c", shoes: "dress", shoeColor: "#1d1b26", glasses: true, tie: "#c0392b", nose: "long",
  },
  gran: {
    name: "Nell", build: "elder", female: true, skin: "#f3d2bd", hair: "bun", hairColor: "#d9d6e0", top: "cardigan", topColor: "#f6efe0", top2: "#9b6fc4",
    bottom: "longSkirt", bottomColor: "#5d4a7a", shoes: "dress", shoeColor: "#3b2a24", glasses: true, necklace: { kind: "pearls" }, nose: "round",
  },
  teen: {
    name: "Kai", build: "teen", skin: "#e8b991", hair: "spiky", hairColor: "#2b3a8c", top: "jacket", topColor: "#ffc93c", top2: "#2a2f4a",
    bottom: "pants", bottomColor: "#3b3f5c", shoes: "sneakers", shoeColor: "#e2584a", hat: "capBack", hatColor: "#e2584a",
  },
};

export const town = (): Record<string, ToonDoc> => Object.fromEntries(Object.entries(TOWN).map(([id, look]) => [id, cartoonCharacter(look)]));

/** The animals of the meadow and the town. */
export const animals = (): Record<string, ToonDoc> => ({
  comma: comma(),
  guard: animalCharacter({ name: "Moose", species: "dog", color: "#8a5a3a", color2: "#e9d3b0", markings: ["muzzle", "chest"], ears: "flop", build: "chunky", size: 1.5, collar: "#2d3e74" }),
  horse: animalCharacter({ name: "Comet", species: "horse", color: "#b0703c", mane: "#3a2418", markings: ["blaze", "socks"] }),
  mare: animalCharacter({ name: "Dune", species: "horse", color: "#e8d6b8", mane: "#8a6a4a", markings: ["socks"] }),
  sheep: animalCharacter({ name: "Wool", species: "sheep", color: "#f6f2e8" }),
  rabbit: animalCharacter({ name: "Hop", species: "rabbit", color: "#c9a27a" }),
  cat: animalCharacter({ name: "Miso", species: "cat", color: "#6d6f80", color2: "#e8e4dc" }),
});
