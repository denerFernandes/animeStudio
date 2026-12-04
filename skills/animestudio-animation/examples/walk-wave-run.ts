/**
 * A character walks in, stops, turns to the audience, waves, hears something off screen, takes a
 * scared beat and runs off the other way.
 *
 *   npx tsx skills/animestudio-animation/examples/walk-wave-run.ts
 *
 * Shows: idle on layer -1, walkTo with the plain walk (stride-matched), a `view` change with a
 * duration (steps through the drawn angles), a gesture clip with fadeIn, emotion and lookAt as
 * acting, an fx on the reaction, a run at the clip's natural speed in the travel view (q64).
 */
import type { ActionDef } from "@anime-studio/core";
import { FLOOR, cast, contactSheet, sceneDoc } from "./sheet";

const characters = cast("ana");
const SCALE = 0.9;

// A run must go at its own pace: speed = stride × scale / cycle. Slower plays in slow motion,
// faster blurs the legs. (The scene's walkTo default is 220 px/s, right for a walk, wrong for a run.)
const run = characters.ana.clips!.scaredRun;
const runSpeed = (run.stride! * SCALE) / run.duration;

const T = { walk: 0.2, arrive: 2.6, turn: 2.8, wave: 3.25, noise: 5.0, flee: 5.75 };

const script: ActionDef[] = [
  // Base layer: a looping idle under everything, so the body never freezes between actions.
  { at: 0, actor: "ana", action: "play", clip: "idle", loop: true, layer: -1 },
  // Give every changing channel a value at t = 0 (a track holds its first key before it).
  { at: 0, actor: "ana", action: "pose", control: "view", value: "profile", duration: 0 },
  { at: 0, actor: "ana", action: "pose", control: "emotion", value: "happy", duration: 0 },
  // Walk in: the walk clip is stride-matched by walkTo (no sliding feet); it faces the way it goes.
  { at: T.walk, actor: "ana", action: "walkTo", x: 520, duration: T.arrive - T.walk },
  // Turn to the audience: a view change with a duration steps through every drawn angle in between.
  { at: T.turn, actor: "ana", action: "pose", control: "view", value: "front", duration: 0.35 },
  { at: T.turn, actor: "ana", action: "lookAt", target: null },
  // One clear action: the wave, faded in over the idle; the emotion rises just before it.
  { at: T.wave - 0.1, actor: "ana", action: "pose", control: "emotion", value: "joy", duration: 0.3 },
  { at: T.wave, actor: "ana", action: "play", clip: "wave", duration: 1.5, fadeIn: 0.2, fadeOut: 0.25 },
  // The reaction: the effect a hair before the look, the look before the body.
  { at: T.noise - 0.05, actor: "ana", action: "fx", type: "surprise" },
  { at: T.noise, actor: "ana", action: "lookAt", target: [1400, 360] },
  { at: T.noise, actor: "ana", action: "pose", control: "emotion", value: "scared", duration: 0.12 },
  { at: T.noise + 0.05, actor: "ana", action: "pose", control: "view", value: "profile", duration: 0.25 },
  { at: T.noise + 0.1, actor: "ana", action: "play", clip: "scared", duration: 0.55, fadeIn: 0.08 },
  { at: T.flee - 0.1, actor: "ana", action: "fx", type: "sweat" },
  // Flee: the run's travel view (q64, side-on with the face still showing); walkTo reverses her
  // facing and turns her through the in-between angles instead of flipping in one frame.
  { at: T.flee, actor: "ana", action: "pose", control: "view", value: "q64", duration: 0.2 },
  { at: T.flee, actor: "ana", action: "lookAt", target: null },
  { at: T.flee, actor: "ana", action: "walkTo", x: -350, clip: "scaredRun", speed: runSpeed },
  { at: T.flee + 0.1, actor: "ana", action: "fx", type: "dust", anchor: "origin" },
];

const doc = sceneDoc(7.2, {
  characters: { ana: "ana" },
  actors: [{ id: "ana", character: "ana", x: -120, y: FLOOR, scale: SCALE }],
  script,
});

await contactSheet(doc, characters, [0.9, 1.6, 2.7, 2.95, 3.2, 3.8, 5.05, 5.5, 5.8, 5.9, 6.0, 6.1], "walk-wave-run");
