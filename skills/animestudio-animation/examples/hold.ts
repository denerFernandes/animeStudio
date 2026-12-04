/**
 * Holding and carrying props on a 2.5D cartoon rig:
 *  - Ben carries a box in both hands (`boxFit` + `also: holdBoth` + the `carry` clip), walks to a
 *    counter and puts it down (`release` with `keep`), then walks off with empty hands.
 *  - Ana walks in with a bag hanging from her far hand (`grab` with `hang`: it swings with the walk),
 *    stops, takes out a phone and texts (`holdFit("phone", …)` + the `texting` clip).
 *
 *   npx tsx skills/animestudio-animation/examples/hold.ts
 */
import type { ActionDef } from "@anime-studio/core";
import { HOLD, boxFit, holdBoth, holdFit } from "@anime-studio/kit";
import { FLOOR, cast, contactSheet, sceneDoc } from "./sheet";

const characters = cast("ana", "ben");
const SCALE = 0.85;
const STOP = 840;        // where Ben stops to put the box down
const COUNTER_X = 930;   // measured with --measure: the box is let go at x ≈ 874…
const COUNTER_TOP = 470; // …and its bottom edge at y ≈ 470, so the counter's top goes there

// Props are drawn the way they look in the hand at rest. Coordinates are the prop's own art.
const box = `<g stroke="#1b1b1b" stroke-width="2.4"><rect x="-55" y="-40" width="110" height="80" fill="#c9965a"/>
  <path d="M-55 -12 H55" fill="none"/><rect x="-14" y="-40" width="28" height="80" fill="#e0c08a"/></g>`;
// The phone: drawn upright, the grip at [0, 0], the top at [0, -100]; `back` is the case.
const phone = `<rect x="-24" y="-104" width="48" height="112" rx="8" fill="#1b1b1b"/><rect x="-19" y="-96" width="38" height="92" rx="4" fill="#8fd3f4"/>`;
const phoneBack = `<rect x="-24" y="-104" width="48" height="112" rx="8" fill="#3a4a8c" stroke="#1b1b1b" stroke-width="2.4"/>`;
// A bag hanging from its handle: the handle at [0, 0], the bag straight below it.
const bag = `<g stroke="#1b1b1b" stroke-width="2.4"><path d="M-14 18 Q0 -6 14 18" fill="none"/><rect x="-30" y="16" width="60" height="62" rx="8" fill="#5b8c5a"/></g>`;
const counter = `<g stroke="#1b1b1b" stroke-width="2.4"><rect x="-110" y="0" width="220" height="${FLOOR - COUNTER_TOP}" fill="#9c7a54"/><rect x="-120" y="0" width="240" height="14" fill="#b8936a"/></g>`;

const script: ActionDef[] = [
  { at: 0, actor: "ben", action: "play", clip: "idle", loop: true, layer: -1 },
  { at: 0, actor: "ana", action: "play", clip: "idle", loop: true, layer: -1 },
  { at: 0, actor: "ben", action: "pose", control: "view", value: "profile", duration: 0 },
  { at: 0, actor: "ana", action: "pose", control: "view", value: "profile", duration: 0 },
  { at: 0, actor: "ben", action: "pose", control: "emotion", value: "determined", duration: 0 },
  { at: 0, actor: "ana", action: "pose", control: "emotion", value: "happy", duration: 0 },

  // Ben: the box is in his hands from frame 0 (objects keep their history). Both hands: the near
  // hand holds the left side, `also: holdBoth` draws the far hand over it too. The carry clip on
  // layer 1 keeps the arms on the box over the walk (which swings arms on layer 0).
  { at: 0, actor: "ben", action: "grab", prop: "box", anchor: "hand", fit: boxFit([-55, 0], [55, 0]), also: holdBoth },
  { at: 0, actor: "ben", action: "play", clip: HOLD.box.clip, loop: true, layer: 1, fadeIn: 0, duration: 3.1, fadeOut: 0.3 },
  { at: 0.2, actor: "ben", action: "walkTo", x: STOP, duration: 2.4 },
  // Put it down: the hands let go where they are; `keep` leaves the box there (no body, no tracks).
  { at: 3.0, actor: "ben", action: "release", prop: "box", keep: true },
  { at: 3.3, actor: "ben", action: "pose", control: "emotion", value: "happy", duration: 0.3 },
  { at: 3.6, actor: "ben", action: "walkTo", x: 1500, duration: 2.0 },

  // Ana: a hung bag in the far hand swings behind the hand when she sets off and forward on the stop.
  { at: 0, actor: "ana", action: "grab", prop: "bag", anchor: "handB", hang: { point: [0, 0], damping: 0.25 } },
  { at: 0.4, actor: "ana", action: "walkTo", x: 330, duration: 2.2 },
  // She takes out her phone: it appears in the near hand as the texting clip brings it up.
  { at: 3.2, actor: "ana", action: "grab", prop: "phone", anchor: "hand", fit: holdFit("phone", [0, 0], [0, -100]) },
  { at: 3.2, actor: "ana", action: "play", clip: HOLD.phone.clip, loop: true, layer: 1, fadeIn: 0.35 },
  { at: 3.5, actor: "ana", action: "pose", control: "emotion", value: "smug", duration: 0.3 },
];

const doc = sceneDoc(6.0, {
  characters: { ana: "ana", ben: "ben" },
  actors: [
    { id: "ben", character: "ben", x: 120, y: FLOOR, scale: SCALE, z: 2 },
    { id: "ana", character: "ana", x: -150, y: FLOOR, scale: SCALE, z: 1 },
  ],
  props: [
    { id: "counter", art: counter, x: COUNTER_X, y: COUNTER_TOP, z: 0 },
    { id: "box", art: box, x: 0, y: 0, z: 3 },
    { id: "bag", art: bag, x: 0, y: 0, z: 1 },
    { id: "phone", art: phone, back: phoneBack, x: 0, y: 0, scale: HOLD.phone.scale * SCALE, opacity: 0 },
  ],
  tracks: { "props.phone.opacity": [[0, 0], [3.2, 0], [3.25, 1]] },
  script,
});

if (process.argv.includes("--measure")) {
  // Where the box is when the hands let go: put the counter's top under its bottom edge.
  const { compileScene, propPlacement } = await import("@anime-studio/core");
  const sc = compileScene(doc, { characters });
  const p = propPlacement(sc, sc.props.find((q) => q.id === "box")!, 3.0);
  console.log("box at release", p.x, p.y, "bottom", p.y + 40);
}

await contactSheet(doc, characters, [0.1, 0.8, 1.6, 2.7, 3.1, 3.6, 4.2, 5.0, 5.9], "hold", 3);
