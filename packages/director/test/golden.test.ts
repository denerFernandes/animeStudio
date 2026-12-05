import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ToonDoc } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter, cartoonInfo } from "../../kit/src";
import { check, direct, type Kit, type Line, type Staging } from "../src";

// Pins whole outputs of the director: the directed scenes, the sequence, the overlays and the
// issues of a staging that touches most beat families, hashed. A change of behaviour in the
// director changes the hash; a refactor must keep it.

const W = 1920, H = 1080, GROUND = 900;
const LOOKS: Record<string, CartoonLook> = {
  rex: { name: "Rex", build: "man", skin: "#e9b48f", hair: "sidePart", hairColor: "#3a2a20", top: "shirt", topColor: "#4f86c6", bottom: "pants", bottomColor: "#333a4a", shoes: "sneakers", shoeColor: "#eeeeee" },
  mia: { name: "Mia", build: "woman", female: true, skin: "#b07850", hair: "ponytail", hairColor: "#20150f", top: "tee", topColor: "#ff7a59", bottom: "skirt", bottomColor: "#2f6f6a", shoes: "sneakers", shoeColor: "#ffffff" },
  kid: { name: "Teo", build: "kid", skin: "#f1c27d", hair: "spiky", hairColor: "#6a3d1f", top: "tee", topColor: "#7bc96f", bottom: "shorts", bottomColor: "#3b4a8a", shoes: "sneakers", shoeColor: "#222222" },
};
const characters: Record<string, ToonDoc> = Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look)]));
const kit: Kit = {
  characters,
  cast: Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, { name: look.name!, scale: 0.9, rig: cartoonInfo(characters[id], look) }])),
  sets: {
    park: {
      ground: { near: GROUND },
      bounds: [-400, 0, W + 400, H],
      layers: [
        { id: "sky", parallax: 0, art: `<rect x="-400" y="-200" width="${W + 800}" height="${H + 400}" fill="#bfe6f7"/>`, moods: ["day"] },
        { id: "dusk", parallax: 0, art: `<rect x="-400" y="-200" width="${W + 800}" height="${H + 400}" fill="#f4a26b"/>`, moods: ["evening", "night"] },
        { id: "lawn", art: `<rect x="-800" y="${GROUND - 30}" width="${W + 1600}" height="500" fill="#6db84f"/>` },
      ],
      marks: { left: { x: 520 }, mid: { x: 960 }, right: { x: 1400 }, sky: { x: 1500, y: 250 }, behind: { x: 200, y: 300 }, benchL: { x: 840, seat: 95 }, benchR: { x: 1080, seat: 95 }, far: { x: 1700 } },
    },
    street: { layers: [], ground: { near: 900, far: 700 }, depthScale: 0.6, marks: { a: { x: 300 }, b: { x: 900 }, c: { x: 1500 } } },
  },
  props: { ball: { art: () => "<circle r='20' fill='#e33'/>", radius: 20 }, cup: { art: () => "<rect x='-12' y='-30' width='24' height='30' fill='#fff'/>", radius: 15 } },
  width: W, height: H, fps: 30,
};

function timed(speaker: string, text: string, s: number, i: number): Line {
  let t = s;
  const words = text.split(/\s+/).map((w) => {
    const d = 0.12 + 0.045 * w.replace(/[^\p{L}]/gu, "").length;
    const word = { w, s: +t.toFixed(2), e: +(t + d).toFixed(2) };
    t += d + (/[,.!?]$/.test(w) ? 0.18 : 0.04);
    return word;
  });
  return { i, speaker, text, s, e: +(t + 0.25).toFixed(2), words };
}
const script: [string, string, number][] = [
  ["Mia", "Rex, look! A kite!", 0.6],
  ["Rex", "Where? I don't see it.", 2.6],
  ["Mia", "Up there, behind you!", 4.6],
  ["Teo", "Catch the ball, Rex!", 6.6],
  ["Rex", "Got it. Here, Mia.", 8.6],
  ["Mia", "Thanks! High five!", 10.6],
  ["Teo", "Race you to the end!", 12.6],
  ["Rex", "Sunsets are better anyway.", 15.0],
  ["Mia", "Sure they are.", 17.2],
];
const lines: Line[] = script.map(([who, text, s], i) => timed(who, text, s, i));

const staging: Staging = {
  animation: { anticipation: 1, life: 1, arcs: 1 },
  camera: { style: "conversation" },
  blocks: [
    {
      id: "park", set: "park", from: 0, to: 3,
      cast: [{ id: "rex", at: "left", facing: "right" }, { id: "mia", at: "right", facing: "left", emotion: "excited" }],
      beats: [
        { line: 0, word: "look", do: "gesture", who: "mia", clip: "pointUp" },
        { line: 0, word: "kite", do: "look", who: "mia", target: "sky" },
        { line: 1, do: "look", who: "rex", target: "behind" },
        { line: 1, do: "fx", type: "question", who: "rex" },
        { line: 1, do: "emotion", who: "rex", value: "confused" },
        { line: 2, word: "behind", do: "take", who: "rex", target: "sky", double: true },
        { line: 2, do: "camera", type: "close", who: "rex" },
      ],
    },
    {
      id: "play", set: "street", from: 3, to: 7, transition: "fade",
      cast: [{ id: "rex", at: "a" }, { id: "mia", at: "b" }, { id: "kid", at: "c", enter: { line: 3, from: "right", run: true } }],
      props: [{ id: "bola", kind: "ball", heldBy: "kid" }],
      beats: [
        { line: 3, word: "catch", do: "throw", who: "kid", prop: "bola", to: "rex" },
        { line: 3, do: "camera", type: "follow", who: "bola" },
        { line: 4, word: "here", do: "give", who: "rex", to: "mia", prop: "bola" },
        { line: 4, do: "walk", who: "kid", to: "b", until: { line: 4, end: true } },
        { line: 5, word: "high", do: "highFive", who: ["mia", "rex"] },
        { line: 5, do: "emotion", who: "mia", value: "happy" },
        { line: 6, do: "run", who: "kid", to: "a", until: { line: 6, end: true } },
        { line: 6, do: "fall", who: "kid", offset: 1.2, side: "front" },
        { line: 6, end: true, do: "getUp", who: "kid" },
        { line: 6, do: "camera", type: "wide" },
      ],
    },
    {
      id: "bench", set: "park", from: 7, to: 9, mood: "evening", transition: "crossfade",
      cast: [{ id: "rex", at: "benchL", emotion: "annoyed" }, { id: "mia", at: "benchR", emotion: "smug" }],
      beats: [
        { line: 7, do: "sit", who: "rex", on: "benchL" },
        { line: 7, do: "sit", who: "mia", on: "benchR" },
        { line: 8, word: "sure", do: "fx", type: "sweat", who: "rex" },
        { line: 8, do: "light", mood: "night", duration: 1 },
      ],
    },
  ],
  texts: [{ line: 6, text: "Later" }],
};

const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

describe("director golden outputs", () => {
  it("directs the same documents as before (whole outputs hashed)", () => {
    const out = direct(staging, lines, kit);
    const digest = {
      scenes: Object.fromEntries(Object.entries(out.scenes).map(([id, doc]) => [id, sha(doc)])),
      sequence: sha(out.sequence),
      rest: sha({ ...out, scenes: undefined, sequence: undefined }),
      check: sha(check(staging, lines, kit)),
    };
    expect(digest).toMatchInlineSnapshot(`
      {
        "check": "eee54c2ad854bca7",
        "rest": "33b8bf0cadda09c4",
        "scenes": {
          "bench": "c95a1cc7f0a1118a",
          "park": "3711c4c2126f5455",
          "play": "cbb37f1da9c4b0ee",
        },
        "sequence": "8e1e28d6fb88440f",
      }
    `);
  });
});
