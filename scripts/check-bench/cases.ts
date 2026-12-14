/**
 * The cases of the check benchmark (`pnpm bench:check`): each a short prompt, the cast it is
 * written for, a reference scene written by hand, and the expectations any scene written for the
 * prompt must meet. The references pin the engine (a change that makes a known-good scene skate
 * or miss shows up as a regression); scenes an agent writes from the prompts are scored on the
 * same expectations (`--dir`).
 */
import type { Expectation, SceneDoc, ToonDoc } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";

const LOOKS: Record<string, CartoonLook> = {
  ana: { name: "Ana", build: "woman", female: true, skin: "#c98e6b", hair: "ponytail", hairColor: "#2b1a12", top: "tee", topColor: "#ef6f53", bottom: "pants", bottomColor: "#2e4a6b", shoes: "sneakers", shoeColor: "#ffffff" },
  bo: { name: "Bo", build: "man", skin: "#efc9a8", hair: "sidePart", hairColor: "#6b4a2b", top: "shirt", topColor: "#5c9e6e", bottom: "pants", bottomColor: "#3a3a44", shoes: "sneakers", shoeColor: "#222222" },
};

let cache: Record<string, ToonDoc> | undefined;
/** The cast (kit cartoon characters), built once. */
export function characters(): Record<string, ToonDoc> {
  cache ??= Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look)]));
  return cache;
}

export interface BenchCase {
  name: string;
  /** What to make (the prompt an agent gets, with the cast and the set below). */
  prompt: string;
  /** The reference scene, written by hand. */
  scene: SceneDoc;
  /** What any scene for the prompt must meet. */
  expect: Expectation[];
}

const GROUND = 900;
const set = {
  format: "toon-scene",
  version: 1,
  width: 1920,
  height: 1080,
  fps: 30,
  background: "#dff1fb",
  characters: { ana: "ana.toon.json", bo: "bo.toon.json" },
  layers: [{ id: "floor", art: `<rect x="-2000" y="${GROUND}" width="6000" height="400" fill="#c9b48f"/>` }],
} as const;
const doc = (rest: Partial<SceneDoc>): SceneDoc => ({ ...set, ...rest }) as SceneDoc;

export const CASES: BenchCase[] = [
  {
    name: "pick-up-cup",
    prompt: "Ana stands at x 500. A cup (prop `cup`) sits on a table top at x 1250, y 720. She walks to the table, picks the cup up and says \"Coffee!\" holding it. 4 seconds.",
    scene: doc({
      duration: 4,
      actors: [{ id: "ana", character: "ana", x: 500, y: GROUND }],
      layers: [...set.layers, { id: "table", art: `<rect x="1180" y="720" width="260" height="180" fill="#8a5a3c"/>` }],
      props: [{ id: "cup", art: "<rect x='-14' y='-30' width='28' height='30' rx='4' fill='#fff' stroke='#333' stroke-width='2'/>", x: 1250, y: 720 }],
      script: [
        { at: 0, actor: "ana", action: "play", clip: "idle", loop: true },
        { at: 0.2, id: "walk", actor: "ana", action: "walkTo", x: 1150 },
        { at: 2.5, id: "reach", actor: "ana", action: "reach", chain: "handF", target: { prop: "cup", point: [0, -15] }, duration: 0.35 },
        { at: 2.85, id: "take", actor: "ana", action: "grab", prop: "cup", anchor: "hand" },
        { at: 2.85, actor: "ana", action: "reach", chain: "handF", target: null, duration: 0.4 },
        { at: 3.1, id: "line", actor: "ana", action: "say", text: "Coffee!", duration: 0.7 },
      ],
    }),
    expect: [
      { id: "at the table", that: "near", subject: "ana", object: [1150, GROUND], within: 140, when: { at: 2.6 } },
      { id: "holds the cup", that: "holding", subject: "ana", object: "cup", when: { at: 3.4 } },
      { id: "cup in hand", that: "contact", subject: "ana.hand", object: "cup", within: 60, when: { at: 3.4 } },
      { id: "speaks in shot", that: "inFrame", subject: "ana", when: { at: 3.4 } },
      { id: "speaks", that: "speaking", subject: "ana", when: { at: 3.4 } },
    ],
  },
  {
    name: "wave-hello",
    prompt: "Ana (x 600) and Bo (x 1300) face each other. Bo waves at Ana; Ana looks at Bo while he waves, then says \"Hi, Bo!\". 4 seconds.",
    scene: doc({
      duration: 4,
      actors: [
        { id: "ana", character: "ana", x: 600, y: GROUND },
        { id: "bo", character: "bo", x: 1300, y: GROUND, flip: true },
      ],
      script: [
        { at: 0, actor: "ana", action: "play", clip: "idle", loop: true },
        { at: 0, actor: "bo", action: "play", clip: "idle", loop: true },
        { at: 0, actor: "ana", action: "pose", control: "view", value: "q50", duration: 0 },
        { at: 0, actor: "bo", action: "pose", control: "view", value: "q50", duration: 0 },
        { at: 0.3, actor: "ana", action: "lookAt", target: "bo" },
        { at: 0.5, id: "wave", actor: "bo", action: "play", clip: "wave", duration: 1.6 },
        { at: 2.3, id: "line", actor: "ana", action: "say", text: "Hi, Bo!", duration: 0.9 },
      ],
    }),
    expect: [
      { id: "ana faces bo", that: "facing", subject: "ana", object: "bo", when: { from: 0.5, to: 3.5 } },
      { id: "bo faces ana", that: "facing", subject: "bo", object: "ana", when: { during: "wave" } },
      { id: "waves", that: "playing", subject: "bo", clip: "wave", when: { at: 1.2 } },
      { id: "answer after the wave", that: "order", first: "wave", relation: "before", second: "line" },
      { id: "both in shot", that: "inFrame", subject: "bo", when: { during: "wave" } },
    ],
  },
  {
    name: "walk-off",
    prompt: "Ana walks in from off screen left, crosses the frame and walks out on the right. 5 seconds.",
    scene: doc({
      duration: 5,
      actors: [{ id: "ana", character: "ana", x: -250, y: GROUND }],
      script: [
        { at: 0, actor: "ana", action: "play", clip: "idle", loop: true },
        { at: 0.1, id: "walk", actor: "ana", action: "walkTo", x: 2200, duration: 4.6 },
      ],
    }),
    expect: [
      { id: "starts off screen", that: "outOfFrame", subject: "ana", when: { at: 0 } },
      { id: "crosses", that: "inFrame", subject: "ana", when: { at: 2.5 } },
      { id: "ends off screen", that: "outOfFrame", subject: "ana", when: { at: 4.95 } },
      { id: "keeps walking", that: "moving", subject: "ana", when: { from: 0.6, to: 4.3 } },
    ],
  },
  {
    name: "conversation",
    prompt: "Ana (x 700) and Bo (x 1250) talk: Ana says \"Did you see that?\", then Bo answers \"See what?\". Each looks at the other. 5 seconds.",
    scene: doc({
      duration: 5,
      actors: [
        { id: "ana", character: "ana", x: 700, y: GROUND },
        { id: "bo", character: "bo", x: 1250, y: GROUND, flip: true },
      ],
      script: [
        { at: 0, actor: "ana", action: "play", clip: "idle", loop: true },
        { at: 0, actor: "bo", action: "play", clip: "idle", loop: true },
        { at: 0, actor: "ana", action: "pose", control: "view", value: "q50", duration: 0 },
        { at: 0, actor: "bo", action: "pose", control: "view", value: "q50", duration: 0 },
        { at: 0.2, actor: "ana", action: "lookAt", target: "bo" },
        { at: 0.2, actor: "bo", action: "lookAt", target: "ana" },
        { at: 0.5, id: "q", actor: "ana", action: "say", text: "Did you see that?", duration: 1.5 },
        { at: 0.6, actor: "ana", action: "play", clip: "point", duration: 1.2 },
        { at: 2.4, id: "a", actor: "bo", action: "say", text: "See what?", duration: 1.1 },
        { at: 2.4, actor: "bo", action: "play", clip: "shrug", duration: 1.3 },
      ],
    }),
    expect: [
      { id: "question first", that: "order", first: "q", relation: "before", second: "a" },
      { id: "ana in shot", that: "inFrame", subject: "ana", when: { during: "q" } },
      { id: "bo in shot", that: "inFrame", subject: "bo", when: { during: "a" } },
      { id: "ana faces bo", that: "facing", subject: "ana", object: "bo", when: { during: "q" } },
      { id: "bo faces ana", that: "facing", subject: "bo", object: "ana", when: { during: "a" } },
    ],
  },
  {
    name: "chase",
    prompt: "Bo runs after Ana across the frame from left to right; Ana runs ahead of him and both leave on the right. 4 seconds.",
    scene: doc({
      duration: 4,
      actors: [
        { id: "ana", character: "ana", x: 200, y: GROUND },
        { id: "bo", character: "bo", x: -300, y: GROUND },
      ],
      script: [
        { at: 0, actor: "ana", action: "play", clip: "idle", loop: true },
        { at: 0, actor: "bo", action: "play", clip: "idle", loop: true },
        { at: 0.1, id: "flee", actor: "ana", action: "walkTo", x: 2300, clip: "run", duration: 3.2 },
        { at: 0.3, id: "chase", actor: "bo", action: "walkTo", x: 2300, clip: "run", duration: 3.4 },
      ],
    }),
    expect: [
      { id: "ana ahead", that: "apart", subject: "ana", object: "bo", min: 150, when: { from: 0.3, to: 3.2 } },
      { id: "both run", that: "moving", subject: "bo", when: { from: 0.8, to: 3.2 } },
      { id: "gone", that: "outOfFrame", subject: "bo", when: { at: 3.95 } },
    ],
  },
];
