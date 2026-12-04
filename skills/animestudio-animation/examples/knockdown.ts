/**
 * Knock-downs: a character trips mid-walk (`fall` without `from`), lies, gets up (`getUp`); then
 * another walks up and punches him, and he is thrown back on an arc (`fall` `from` the hitter).
 *
 *   npx tsx skills/animestudio-animation/examples/knockdown.ts
 *
 * Shows: the engine's fall (never fake it with rotation tracks), the K.O. hold (≥ 1.5 s before
 * getUp), the punch timing (the fist lands 0.28 s into the kit's `punch`), emotions and fx as the
 * reaction, characters kept a step apart before the hit.
 */
import type { ActionDef } from "@anime-studio/core";
import { FLOOR, cast, contactSheet, sceneDoc } from "./sheet";

const characters = cast("ana", "ben");
const TRIP = 1.5;          // Ben trips here, mid-walk
const UP = TRIP + 2.0;     // the K.O. is held 2 s before getting up (≥ 1.5 s)
const PUNCH = 6.2;         // Ana's punch starts…
const HIT = PUNCH + 0.28;  // …and the fist lands 0.28 s into the kit's punch clip

const script: ActionDef[] = [
  { at: 0, actor: "ben", action: "play", clip: "idle", loop: true, layer: -1 },
  { at: 0, actor: "ana", action: "play", clip: "idle", loop: true, layer: -1 },
  { at: 0, actor: "ben", action: "pose", control: "view", value: "profile", duration: 0 },
  { at: 0, actor: "ana", action: "pose", control: "view", value: "profile", duration: 0 },
  { at: 0, actor: "ben", action: "pose", control: "emotion", value: "happy", duration: 0 },
  { at: 0, actor: "ana", action: "pose", control: "emotion", value: "annoyed", duration: 0 },

  // 1. The trip: fall while the walk is still under way. The fall takes over the placement; the
  //    walk's clip fades out in 0.12 s and the body carries the walk's speed on.
  { at: 0.1, actor: "ben", action: "walkTo", x: 640, duration: 2.0 },
  { at: TRIP - 0.12, actor: "ben", action: "pose", control: "emotion", value: "surprised", duration: 0.06 },
  { at: TRIP - 0.1, actor: "ben", action: "fx", type: "exclaim" },
  { at: TRIP, actor: "ben", action: "fall" },                       // tripping where he stands, on his back
  { at: TRIP + 0.45, action: "shake", duration: 0.25, amount: 8 }, // the hips touch down at 0.45 s
  { at: TRIP + 0.45, actor: "ben", action: "fx", type: "dust", anchor: "origin" },
  { at: TRIP + 0.6, actor: "ben", action: "pose", control: "emotion", value: "dead", duration: 0.2 },
  { at: TRIP + 0.7, actor: "ben", action: "fx", type: "stars", duration: 1.2 },
  { at: UP, actor: "ben", action: "getUp" },                        // sits up into a crouch, then stands (1.2 s)
  { at: UP + 0.6, actor: "ben", action: "pose", control: "emotion", value: "annoyed", duration: 0.3 },

  // 2. The punch: Ana walks in behind him and stops a fist's reach away (not nose to nose). He
  //    stands at x ≈ 420 after getting up (the fall moved him back); measure, don't guess.
  { at: 4.6, actor: "ana", action: "walkTo", x: 270, duration: 1.3 },
  { at: 5.0, actor: "ben", action: "face", direction: "left" },
  { at: 4.6, actor: "ana", action: "lookAt", target: "ben" },
  { at: 5.0, actor: "ben", action: "lookAt", target: "ana" },
  { at: 5.6, actor: "ana", action: "pose", control: "emotion", value: "angry", duration: 0.2 },
  { at: 5.7, actor: "ana", action: "fx", type: "anger" },
  { at: PUNCH, actor: "ana", action: "play", clip: "punch", duration: 0.9, fadeIn: 0.05 },
  { at: HIT, actor: "ben", action: "fx", type: "burst" },
  { at: HIT, action: "shake", duration: 0.3, amount: 14 },
  { at: HIT, actor: "ben", action: "pose", control: "emotion", value: "dead", duration: 0.05 },
  // Thrown away from Ana on an arc: up, the hips land first, the shoulders slap down, a bounce.
  { at: HIT, actor: "ben", action: "fall", from: "ana" },
  { at: HIT + 0.9, actor: "ben", action: "fx", type: "stars", duration: 1.5 },
  { at: HIT + 0.5, actor: "ana", action: "pose", control: "emotion", value: "smug", duration: 0.3 },
];

const doc = sceneDoc(9.0, {
  characters: { ana: "ana", ben: "ben" },
  actors: [
    { id: "ben", character: "ben", x: 220, y: FLOOR, scale: 0.85 },
    { id: "ana", character: "ana", x: -200, y: FLOOR, scale: 0.85 },
  ],
  script,
});

await contactSheet(doc, characters, [1.3, 1.65, 2.0, 2.6, 3.8, 4.2, 6.1, HIT, HIT + 0.3, HIT + 0.85, HIT + 1.3, 8.9], "knockdown");
