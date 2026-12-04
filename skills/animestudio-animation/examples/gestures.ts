/**
 * A catalogue of the kit's gesture clips: one small scene per clip, the character in the `half`
 * view (three-quarter front, the clearest for gestures), sampled at the clip's key moment.
 *
 *   npx tsx skills/animestudio-animation/examples/gestures.ts            (every gesture)
 *   npx tsx skills/animestudio-animation/examples/gestures.ts wave shrug (just these)
 *
 * Use it to pick a gesture by eye before staging it, and to check a new rig has the clips.
 */
import type { ActionDef } from "@anime-studio/core";
import { FLOOR, cast, contactSheet, sceneDoc } from "./sheet";

const characters = cast("ana");
const clips = characters.ana.clips!;
// Gestures with the emotion that sells them. Locomotion, `turn`, the knock-down clips and the
// prop clips (texting, read, carry… need a grabbed prop) are left out: see the other examples.
const GESTURES: Record<string, string> = {
  talk: "happy", wave: "joy", point: "determined", pointUp: "excited", present: "smug", clap: "joy",
  cheer: "excited", dance: "joy", groove: "joy", sing: "happy", think: "calm", shrug: "annoyed",
  laugh: "joy", cry: "sad", scared: "scared", facepalm: "annoyed", jump: "excited", teeter: "scared",
  flap: "scared", stance: "determined", power: "angry", punch: "angry", toss: "happy", drink: "calm",
};
// One-shot clips: the moment of the key pose (the punch lands at 0.28 s).
const KEY: Record<string, number> = { punch: 0.3, jump: 0.35, toss: 0.4, shrug: 0.6, facepalm: 0.8, drink: 1.1, teeter: 0.5 };
const pick = process.argv.slice(2);
const names = (pick.length ? pick : Object.keys(GESTURES)).filter((n) => clips[n]);

const AT = 0.3; // the clip starts here
// One scene, the gestures one after another, each sampled 55% into its clip (after the fade-in).
let t = AT;
const script: ActionDef[] = [
  { at: 0, actor: "ana", action: "play", clip: "idle", loop: true, layer: -1 },
  { at: 0, actor: "ana", action: "pose", control: "view", value: "half", duration: 0 },
];
const times: number[] = [];
for (const n of names) {
  const d = Math.max(clips[n].duration, 1.0);
  // Sample one-shot clips near their strongest pose, loops halfway through a cycle.
  const at = clips[n].loop ? Math.max(0.3, clips[n].duration * 0.5) : (KEY[n] ?? d * 0.5);
  script.push(
    { at: t - 0.2, actor: "ana", action: "pose", control: "emotion", value: GESTURES[n] ?? "neutral", duration: 0.15 },
    { at: t, actor: "ana", action: "play", clip: n, duration: d, fadeIn: 0.15, fadeOut: 0.15 },
  );
  times.push(t + at);
  t += d + 0.6;
}

const doc = sceneDoc(t + 0.5, {
  characters: { ana: "ana" },
  actors: [{ id: "ana", character: "ana", x: 640, y: FLOOR, scale: 0.95 }],
  camera: { x: 640, y: 375, zoom: 1.2 },
  script,
});
console.log(names.join(" "));
await contactSheet(doc, characters, times, "gestures", 6, names);
