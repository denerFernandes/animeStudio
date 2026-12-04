/**
 * A ~10 s two-character gag written by hand: script → scenes → sequence, with one spoken line lip
 * synced from its text alone (no audio file needed).
 *
 *   npx tsx skills/animestudio-script/examples/short.ts
 *
 * Writes out/short/{characters/*.toon.json, title.scene.json, street.scene.json,
 * short.sequence.json, sheet.png}. Validate with:
 *
 *   npx tsx packages/cli/src/bin.ts validate skills/animestudio-script/examples/out/short/*.json
 *   npx tsx packages/cli/src/bin.ts debug skills/animestudio-script/examples/out/short/street.scene.json
 *   npx tsx packages/cli/src/bin.ts debug skills/animestudio-script/examples/out/short/short.sequence.json
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * THE SCRIPT (written first, before any JSON)
 *
 * Title:    "Hey!"
 * Logline:  A guy tries three times to get his friend's attention; the third time he gets it.
 * Format:   16:9 short, ~10.5 s, two characters, one location, one line of dialogue.
 *
 * Beats (anticipation → action → reaction; the rule of three):
 *   1. SET-UP     Rex walks in. Mia stands with her back to him, watching birds.
 *   2. TRY 1      Rex waves. Nothing.                       (establish the pattern)
 *   3. TRY 2      Rex waves BIGGER, both arms. Nothing.     (escalate the pattern)
 *   4. RESOLVE    Close on Rex: annoyed → determined.       (the anticipation of the payoff)
 *   5. TRY 3      He runs at her… and trips flat on his face. (break the pattern: the gag)
 *   6. REACTION   Mia turns, surprised, then beams: "Oh! Hi, Rex!"  (the reaction sells it)
 *   7. BUTTON     Stars over Rex's head. Iris out on him.
 *
 * Shot list (shot = one camera set-up; cuts inside one continuous scene keep positions intact):
 *   #  scene    time        camera             action
 *   1  title    0.0–1.6     card               "HEY!" title
 *   2  street   0.0–4.4     wide               beats 1–3
 *   3  street   4.4–5.6     close on Rex       beat 4 (a camera cut, same scene)
 *   4  street   5.6–6.95    wide               beat 5 and the take
 *   5  street   6.95–10.0   medium two-shot    the line, the button, iris out on Rex
 *
 * Staging notes: Rex enters left and moves right all along (screen direction never flips); Mia
 * faces right (away from him) until the fall, then turns left to face him; one action per beat,
 * each held long enough to read (≥ 0.8 s); the line starts ~0.3 s after her surprise take.
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 */
import { join } from "node:path";
import type { ActionDef, SceneDoc, SequenceDoc, ToonDoc } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";
import { OUT, contactSheet, writeJson } from "./sheet";

const dir = join(OUT, "short");
const W = 1920, H = 1080, FPS = 30, GROUND = 900;

// Cast: two original characters built by the kit from a short look (see animestudio-characters).
const LOOKS: Record<string, CartoonLook> = {
  rex: { name: "Rex", build: "man", skin: "#e9b48f", hair: "sidePart", hairColor: "#3a2a20", top: "shirt", topColor: "#4f86c6", bottom: "pants", bottomColor: "#333a4a", shoes: "sneakers", shoeColor: "#eeeeee" },
  mia: { name: "Mia", build: "woman", female: true, skin: "#b07850", hair: "ponytail", hairColor: "#20150f", top: "tee", topColor: "#ff7a59", bottom: "skirt", bottomColor: "#2f6f6a", shoes: "sneakers", shoeColor: "#ffffff" },
};
const characters: Record<string, ToonDoc> = Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look)]));
for (const [id, doc] of Object.entries(characters)) writeJson(join(dir, "characters", `${id}.toon.json`), doc);
const charPaths = { rex: "./characters/rex.toon.json", mia: "./characters/mia.toon.json" };

// Tiny helpers: every action is still plain JSON (FORMAT §3.3).
const play = (at: number, actor: string, clip: string, o: object = {}) => ({ at, actor, action: "play", clip, ...o });
const emo = (at: number, actor: string, value: string, duration = 0.3) => ({ at, actor, action: "pose", control: "emotion", value, duration });
const fx = (at: number, type: string, o: object = {}) => ({ at, action: "fx", type, ...o });

// ── Scene 1: the title card ───────────────────────────────────────────────────────────────────
const TITLE = 1.6;
const title: SceneDoc = {
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: TITLE, background: "#ffd166",
  characters: {},
  script: [
    fx(0.1, "caption", { text: "HEY!", style: "title", duration: 1.4 }),
    fx(0.3, "sparkle", { x: 1250, y: 420 }),
  ] as ActionDef[],
};

// ── Scene 2: the street — one continuous scene for the whole location ─────────────────────────
// Times are scene seconds. Name the beats so a re-time is one edit.
const T = {
  try1: 1.8,   // first wave
  try2: 3.0,   // bigger wave
  close: 4.4,  // cut in on Rex
  wide: 5.6,   // cut back out
  trip: 6.05,  // the fall (while running)
  take: 6.75,  // Mia's surprise
  line: 7.1,   // "Oh! Hi, Rex!"
  end: 10.0,
};
const LINE_TEXT = "Oh! Hi, Rex!";
const LINE_DUR = 1.1;

const street: SceneDoc = {
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: T.end, background: "#bfe6f7",
  characters: charPaths,
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers: [
    { id: "sky", parallax: 0, z: -100, art: `<rect x="-200" y="-200" width="${W + 400}" height="${H + 400}" fill="#bfe6f7"/>` },
    { id: "houses", parallax: 0.6, z: -80, art: `<g stroke="#2a2a35" stroke-width="3"><rect x="-200" y="430" width="520" height="440" fill="#f3d9a4"/><rect x="380" y="380" width="460" height="490" fill="#e8a0a0"/><rect x="900" y="450" width="500" height="420" fill="#a8d0b8"/><rect x="1460" y="400" width="700" height="470" fill="#c9b8e8"/></g>` },
    { id: "street", z: -60, art: `<rect x="-600" y="${GROUND - 20}" width="${W + 1200}" height="420" fill="#9aa0a8"/><rect x="-600" y="${GROUND - 30}" width="${W + 1200}" height="16" fill="#d8d8d8"/>` },
  ],
  actors: [
    { id: "rex", character: "rex", x: -200, y: GROUND, scale: 0.95 },
    { id: "mia", character: "mia", x: 1640, y: GROUND, scale: 0.95 },
  ],
  script: [
    // Never frozen: a looping base clip on layer -1 under everything.
    play(0, "rex", "idle", { loop: true, layer: -1, fadeIn: 0 }),
    play(0, "mia", "idle", { loop: true, layer: -1, fadeIn: 0 }),
    // Every changing channel gets a value at t = 0 (tracks hold their first key before it).
    emo(0, "rex", "happy", 0), emo(0, "mia", "calm", 0),
    // Her back to him: the "away" view (looking off right, the face hidden) reads as "not noticing".
    { at: 0, actor: "mia", action: "pose", control: "view", value: "away", duration: 0 },
    { at: 0, actor: "mia", action: "lookAt", target: [2100, 420] }, // watching birds, off right
    { at: 0, actor: "rex", action: "lookAt", target: "mia" },
    fx(0.2, "birds", { x: 1700, y: 300 }),

    // 1. SET-UP — Rex walks in from the left.
    { at: 0, actor: "rex", action: "walkTo", x: 620, duration: 1.6 },

    // 2. TRY 1 — a wave (gesture starts a touch before the beat; fades in/out).
    play(T.try1, "rex", "wave", { duration: 1.0, fadeIn: 0.15, fadeOut: 0.2 }),

    // 3. TRY 2 — bigger: both arms, plus a cartoon accent.
    emo(T.try2 - 0.1, "rex", "excited", 0.25),
    play(T.try2, "rex", "cheer", { duration: 1.1, fadeIn: 0.12, fadeOut: 0.2 }),
    fx(T.try2 + 0.05, "exclaim", { actor: "rex" }),
    fx(T.try2 + 0.6, "sweat", { actor: "rex" }),

    // 4. RESOLVE — a camera cut (duration 0) in the same scene: positions stay continuous.
    { at: T.close, action: "camera", x: 640, y: 500, zoom: 2.3, duration: 0 },
    emo(T.close, "rex", "annoyed", 0),
    emo(T.close + 0.55, "rex", "determined", 0.2),
    fx(T.close + 0.6, "anger", { actor: "rex" }),
    { at: T.wide, action: "camera", x: W / 2, y: H / 2, zoom: 1, duration: 0 },
    // Cut to a medium two-shot for the line: the mouth must be big enough to read.
    { at: T.line - 0.15, action: "camera", x: 1400, y: 640, zoom: 1.7, duration: 0 },

    // 5. TRY 3 — a run, then a trip mid-run (fall takes over the walk; the body carries its speed).
    { at: T.wide, actor: "rex", action: "walkTo", x: 950, clip: "run", duration: 0.7 },
    fx(T.wide + 0.02, "dust", { actor: "rex", anchor: "origin" }),
    { at: T.trip, actor: "rex", action: "fall", side: "front" },
    emo(T.trip, "rex", "scared", 0.08),
    fx(T.trip + 0.4, "impact", { actor: "rex", anchor: "origin" }),
    { at: T.trip + 0.4, action: "shake", duration: 0.3, amount: 8 },

    // 6. REACTION — anticipation (the take) → action (turn) → reaction (the line).
    fx(T.take - 0.05, "surprise", { actor: "mia" }),
    emo(T.take, "mia", "surprised", 0.1),
    // Turn round to him: back to the three-quarter view, facing left (a view change with a
    // duration steps through the in-between drawings).
    { at: T.take, actor: "mia", action: "face", direction: "left" },
    { at: T.take, actor: "mia", action: "pose", control: "view", value: "profile", duration: 0.2 },
    { at: T.take, actor: "mia", action: "lookAt", target: "rex" },
    // The line: text-only lip sync (visemes spread over `duration`), emotion just before it.
    emo(T.line - 0.05, "mia", "happy", 0.3),
    { at: T.line, actor: "mia", action: "say", text: LINE_TEXT, duration: LINE_DUR },
    play(T.line + 0.3, "mia", "wave", { duration: 1.1, fadeIn: 0.2, fadeOut: 0.3 }),

    // 7. BUTTON — dizzy stars, hold, iris out on the loser of the gag.
    fx(T.trip + 1.0, "stars", { actor: "rex", duration: 2.4 }),
    { at: T.end - 0.9, action: "transition", type: "iris", mode: "out", duration: 0.8, target: "rex" },
  ] as ActionDef[],
};

// ── The sequence: shots in order, transitions between them (FORMAT §4) ─────────────────────────
const sequence: SequenceDoc = {
  format: "toon-sequence", version: 1, width: W, height: H, fps: FPS,
  scenes: { title: "./title.scene.json", street: "./street.scene.json" },
  shots: [
    { scene: "title" },
    { scene: "street", transition: { type: "wipe", duration: 0.4, color: "#ffd166", direction: "right" } },
  ],
};

writeJson(join(dir, "title.scene.json"), title);
writeJson(join(dir, "street.scene.json"), street);
writeJson(join(dir, "short.sequence.json"), sequence);

// A storyboard check: one frame per beat. Look at it — the gag must read without sound.
await contactSheet(
  [
    [title, 0.8, "title"],
    [street, 1.0, "1 set-up"],
    [street, T.try1 + 0.4, "2 try 1"],
    [street, T.try2 + 0.45, "3 try 2"],
    [street, T.close + 0.9, "4 resolve (close)"],
    [street, T.trip + 0.2, "5 trip"],
    [street, T.take + 0.15, "6 take"],
    [street, T.line + 0.75, "6 line (mouth open on \"Rex\")"],
    [street, T.end - 0.5, "7 iris out"],
  ],
  characters,
  join(dir, "sheet.png"),
);
