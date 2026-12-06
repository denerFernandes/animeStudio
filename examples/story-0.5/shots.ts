/** The film's shots, in order: each returns its scene (duration, set, actors, props, script) and its transition in. */
import type { ActionDef } from "@anime-studio/core";
import { C, DOCS, FONT, REPO, H, MONO, type Prop, type Shot, type Track, W, act, anchorsAt, animalGait, balloon, cam, emo, esc, fade, fadeInOut, fx, gait, idle, look, play, pose, rect, say, sfx, shake, step, view, walk } from "./common";
import { HOLD, boxFit, holdBoth, holdFit } from "@anime-studio/kit";
import { wordmark } from "../promo/look";
import { ALLEY_END, ALLEY_GROUND, DAWN_GROUND, dawnHill, dawnHills, dawnSky, dawnSkyDefs, dawnSun, MEADOW_GROUND, PARK_GATE, alleyFar, alleyWalls, crate, neon, rng, TOWN_GROUND, fence, meadowField, meadowFar, meadowHills, meadowSky, oak, oakBurnt, stone, stormClouds, busStop, codeLine, coffeeRing, deskLamp, deskRoom, doodles, laptop, notebook, paper, pencilLine, pencilMug, portal, streetLamp, townFar, townSky, townStreet, vortex } from "./sets";

/** The crumpled paper ball (radius 16: about 5 cm against a kid). */
export const BALL_R = 19;
const ballArt = `<g stroke="${C.pencil}" stroke-width="2.6" stroke-linejoin="round" transform="scale(1.19)"><path d="M-16 -2 L-12 -11 L-3 -16 L8 -14 L15 -6 L16 4 L10 13 L0 16 L-10 13 L-15 6 Z" fill="#ffffff"/><path d="M-9 -6 L-1 -2 L6 -9 M-1 -2 L1 7 L9 4 M1 7 L-7 10 M-12 -11 L-9 -6 M15 -6 L6 -9" fill="none" stroke-width="1.8"/></g>`;
const ball = (id: string, x: number, y: number, extra: Prop = {}): Prop => ({
  id, art: ballArt, x, y, z: 3, body: { type: "dynamic", shape: { circle: BALL_R }, restitution: 0.45, friction: 0.25, density: 0.4 }, ...extra,
});

/**
 * Reveal a doodle line by line: a sheet of paper (its rules lined up with the page's) covering the
 * region [x0, x1] above the floor, dropping one rule (60 px) at a time from `at`, `dt` per line.
 */
function reveal(id: string, x0: number, x1: number, y0: number, floor: number, at: number, dt = 0.12): { prop: Prop; track: Track } {
  const h = floor - y0 + 60;
  const rules = Array.from({ length: Math.ceil(h / 60) + 1 }, (_, i) => `M${x0} ${i * 60} H${x1}`).join(" ");
  const art = `${rect(x0, 0, x1 - x0, h, C.paper)}<path d="${rules}" stroke="${C.rule}" stroke-width="2.4"/><path d="M${x0} 0 H${x1}" stroke="${C.pencil}" stroke-width="3" opacity="0.5"/>`;
  const steps = Math.ceil((floor - y0) / 60);
  const track: Track = [[0, y0]];
  for (let k = 0; k <= steps; k++) track.push([at + k * dt, y0 + k * 60, "hold"]);
  track.push([at + (steps + 1) * dt, floor + 400, "hold"]);
  return { prop: { id, art, x: 0, y: y0, z: 20, clip: `<rect x="${x0 - 10}" y="0" width="${x1 - x0 + 20}" height="${floor - 2}"/>` }, track };
}

// ---------------------------------------------------------------------------------------------------
// 1. desk — night, a laptop typing the characters into being, the notebook on its stand.
// ---------------------------------------------------------------------------------------------------
function desk(): Shot {
  const L = 12.6;
  const code: [string, string?][] = [
    [`import { cartoonCharacter, animalCharacter }`, "#b9b4e8"],
    [`  from "@anime-studio/kit";`, "#b9b4e8"],
    [``],
    [`const nib = cartoonCharacter({`],
    [`  name: "Nib", build: "kid",`, C.sun],
    [`  hair: "ponytail", earItem: "pencil" });`, C.sun],
    [``],
    [`const comma = animalCharacter({`],
    [`  name: "Comma", species: "dog" });`, C.sun],
  ];
  const LX = 1580, LY = 720; // the laptop
  const NB = [930, 690]; // the notebook stand
  const X0 = LX - 232, Y0 = LY - 300, LH = 28, CW = 10.25, SIZE = 17;
  // Typing: each line uncovered left to right by a sliding cover (the screen's colour), the cursor on its edge.
  const T0 = 3.6;
  const times: [number, number][] = [];
  let t = T0;
  for (const [s] of code) {
    const d = s.length ? Math.max(0.25, s.length * 0.038) : 0.05;
    times.push([t, t + d]);
    t += d + (s.length ? 0.12 : 0.05);
  }
  const TYPED = t;
  const props: Prop[] = [];
  const tracks: Record<string, Track> = {};
  code.forEach(([s, c], i) => {
    props.push({ id: `code${i}`, art: codeLine(s, c ?? "#e8e6ff", SIZE), x: X0, y: Y0 + i * LH, z: 6 });
    props.push({ id: `cover${i}`, art: rect(0, -SIZE - 4, 520, LH - 1, "#12131f"), x: X0, y: Y0 + i * LH, z: 6.5, clip: rect(LX - 246, LY - 356, 492, 314, "#000") });
    tracks[`props.cover${i}.x`] = [[0, X0], [times[i][0], X0], [times[i][1], X0 + s.length * CW, "linear"]];
  });
  const cx: Track = [[0, X0]];
  const cy: Track = [[0, Y0]];
  code.forEach(([s], i) => {
    cx.push([times[i][0], X0, "step"], [times[i][1], X0 + s.length * CW, "linear"]);
    cy.push([times[i][0], Y0 + i * LH, "step"]);
  });
  tracks["props.cursor.x"] = cx;
  tracks["props.cursor.y"] = cy;
  const title = `<g font-family="${FONT}" text-anchor="middle">
    <text x="0" y="0" font-size="120" font-weight="900" font-style="italic" letter-spacing="2" fill="${C.cream}" stroke="${C.ink}" stroke-width="16" stroke-linejoin="round" paint-order="stroke">OUT OF LINE</text>
    <text x="0" y="62" font-size="34" font-weight="600" fill="#cfd3f0" stroke="${C.ink}" stroke-width="6" paint-order="stroke">a short film made with animeStudio</text></g>`;
  return {
    duration: L,
    music: 0.9,
    doc: {
      background: "#141a3a",
      layers: [{ id: "room", art: deskRoom() }],
      props: [
        { id: "lamp", art: deskLamp(), x: 330, y: 700, z: 2 },
        { id: "mug", art: pencilMug(), x: 1290, y: 700, z: 1 },
        { id: "notebook", art: notebook(), x: NB[0], y: NB[1], z: 2 },
        { id: "laptop", art: laptop(), x: LX, y: LY, z: 4 },
        ...props,
        { id: "cursor", art: `<rect x="1" y="-15" width="9" height="19" fill="${C.sun}"/>`, x: X0, y: Y0, z: 7 },
        { id: "title", art: title, x: W / 2, y: 200, z: 50, parallax: 0, opacity: 0 },
      ],
      lighting: {
        ambient: { color: "#0d1030", opacity: 0.45 },
        lights: [
          { id: "lamp", type: "point", x: 470, y: 380, radius: 760, glow: 0.4, color: "#ffe2a0" },
          { id: "page", type: "point", x: NB[0] + 60, y: NB[1] - 200, radius: 520, glow: 0.18, color: "#fff2c8" },
          { id: "screen", type: "point", x: LX, y: LY - 190, radius: 520, glow: 0.22, color: "#8fb0ff", flicker: { amount: 0.05 } },
        ],
        vignette: { color: "#000", opacity: 0.35 },
      },
      tracks: {
        ...tracks,
        "props.cursor.opacity": [[0, 1], [TYPED + 0.5, 1], [TYPED + 0.55, 0], [TYPED + 0.9, 0], [TYPED + 0.95, 1]],
        "props.title.opacity": [[0, 0], [0.5, 0], [1.3, 1], [3.0, 1], [3.6, 0]],
        "props.title.scale": [[0, 0.94], [3.6, 1.03]],
      },
      script: [
        sfx(0, "crickets", 0.22, { loop: true, fadeIn: 1.5, fadeOut: 1.5 }),
        ...times.filter((_, i) => code[i][0].length).map(([a, b]) => sfx(a, "tap", 0.32, { loop: true, duration: b - a + 0.05 })),
        cam(0, { x: 960, y: 470, zoom: 1.05, duration: 0 }),
        cam(3.0, { x: LX, y: LY - 175, zoom: 2.75, duration: 1.6 }),
        sfx(TYPED + 0.4, "scribble", 0.3),
        cam(TYPED + 0.5, { x: NB[0] + 152, y: NB[1] - 190, zoom: 5.2, duration: L - TYPED - 0.5, ease: "sineInOut" }),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 2. page — the doodles are drawn in, wake up; Nib tosses the ball, it rolls off the page, Comma follows.
// ---------------------------------------------------------------------------------------------------
const FLOOR = 900;
function page(): Shot {
  const L = 14.6;
  const NX = 700, DX = 1150;
  const S = 0.95, DS = 0.62;
  const r1 = reveal("cover1", NX - 200, NX + 200, 360, FLOOR, 0.5);
  const r2 = reveal("cover2", DX - 230, DX + 230, 600, FLOOR, 1.7);
  const TOSS = 7.3, LET = TOSS + 0.4;
  return {
    duration: L,
    transition: { type: "fade", duration: 0.9, color: C.paper },
    music: 0.9,
    doc: {
      background: C.paper,
      layers: [
        {
          id: "page",
          art: `${paper(-400, -300, 2000, 1400, { margin: 150, holes: 60 })}${pencilLine(-400, 1990, FLOOR, 5)}
            ${doodles([["sun", 1520, 250], ["star", 1250, 280, 0.8], ["cloud", 400, 200], ["braces", 1000, 190], ["heart", 1780, 460, 0.7], ["arrow", 260, 600, 0.9], ["spiral", 1500, 640, 0.8]])}
            ${coffeeRing(1480, 470, 80)}
            ${rect(2000, -300, 800, 1700, "#3a2618")}<path d="M2000 -300 V1400" stroke="#d9d2c0" stroke-width="10"/>`,
        },
      ],
      actors: [
        { id: "nib", character: "nibDoodle", x: NX, y: FLOOR, scale: S, z: 2 },
        { id: "comma", character: "comma", x: DX, y: FLOOR, scale: DS, z: 1, flip: true },
      ],
      props: [
        r1.prop, r2.prop,
        ball("ball", NX, FLOOR - 200),
        { id: "floor", art: "", x: 800, y: FLOOR + 60, body: { type: "static", shape: { box: [2400, 120] }, friction: 0.9 } },
      ],
      camera: { x: 920, y: 600, zoom: 1.12, bounds: [-400, -300, 2000, 1400] },
      tracks: { "props.cover1.y": r1.track, "props.cover2.y": r2.track },
      script: [
        ...idle("nib", "comma"),
        emo(0, "nib", "sleep", 0), emo(0, "comma", "sleep", 0), view(0, "nib", "profile"),
        act({ at: 0, actor: "nib", action: "grab", prop: "ball", anchor: "hand" }),
        sfx(0.5, "scribble", 0.5), sfx(1.7, "scribble", 0.45),
        // Waking up.
        emo(3.0, "nib", "surprised", 0.15), fx(3.0, "surprise", { actor: "nib" }), sfx(3.0, "pop", 0.4),
        look(3.3, "nib", [NX + 60, FLOOR - 170]),
        emo(3.2, "comma", "happy", 0.3),
        look(4.2, "nib", "comma"), emo(4.3, "nib", "joy", 0.25),
        play(4.4, "comma", "wag", { duration: 2.2 }),
        play(4.9, "comma", "bark", { duration: 0.6 }), balloon(4.95, { actor: "comma", text: "Woof!", style: "shout", duration: 1.2 }), sfx(4.95, "woof", 0.55),
        say(5.9, "nib", "Ready? Fetch!", { duration: 1.1 }),
        emo(6.4, "comma", "excited", 0.2),
        // The toss: the ball leaves the hand at the top of the swing and rolls off the page.
        play(TOSS, "nib", "toss", { duration: 1.2, fadeIn: 0.15 }),
        act({ at: LET, actor: "nib", action: "release", prop: "ball", velocity: [700, -800] }),
        sfx(LET, "whoosh", 0.35),
        look(LET, "nib", "ball"), look(LET + 0.05, "comma", "ball"),
        walk(LET + 0.35, "comma", 2500, { clip: "run", speed: animalGait("comma", "run", DS) }),
        // Nib calls after him.
        emo(9.1, "nib", "surprised", 0.12), fx(9.1, "exclaim", { actor: "nib" }),
        say(9.6, "nib", "Comma! Wait!", { duration: 1.2, bubble: "shout" }), play(9.6, "nib", "point", { duration: 1.6 }),
        balloon(11.0, { x: 1880, y: 700, text: "Woof!", duration: 1.0, scale: 0.6 }), sfx(11.0, "woof", 0.25),
        emo(11.4, "nib", "scared", 0.25), emo(12.1, "nib", "determined", 0.2),
        view(12.4, "nib", "q64", 0.2),
        walk(12.6, "nib", 2400, { clip: "run", speed: gait("nibDoodle", "run", S, "q64") }),
        cam(12.6, { follow: "nib", offset: [200, 0], lag: 0.4 }),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 3. edge — the page ends over the swirl of the worlds; Comma has jumped; Nib teeters, then jumps.
// ---------------------------------------------------------------------------------------------------
function edge(): Shot {
  const L = 9.2;
  const EDGE = 1240, F = 880, S = 0.9;
  const JUMP = 6.4;
  return {
    duration: L,
    music: 0.9,
    beats: [JUMP - 0.5],
    doc: {
      background: "#2b2766",
      layers: [
        { id: "void", art: rect(-400, -400, W + 800, H + 800, "#2b2766"), z: -20 },
        { id: "vortex", art: vortex(0, 0, 1100), x: 1650, y: 1000, z: -10 },
        {
          id: "page",
          art: `${paper(-400, -400, EDGE, 1500, { margin: 150, holes: 60 })}${pencilLine(-400, EDGE - 8, F, 9)}
            <path d="M${EDGE} -400 L${EDGE} 1500" stroke="#d9d2c0" stroke-width="14"/><path d="M${EDGE + 7} -400 L${EDGE + 7} 1500" stroke="#8a826c" stroke-width="3"/>
            ${doodles([["star", 300, 230], ["arrow", 760, 300, 1.1], ["spiral", 1100, 210, 0.9]])}`,
          z: -5,
        },
      ],
      actors: [
        { id: "comma", character: "comma", x: 1480, y: 640, scale: 0.55, z: 0, rotation: 0 },
        { id: "nib", character: "nibDoodle", x: -180, y: F, scale: S, z: 2 },
      ],
      props: [{ id: "ball", art: ballArt, x: 1600, y: 700, z: 0 }],
      camera: { x: 800, y: 560, zoom: 1.05 },
      tracks: {
        "layers.vortex.rotation": [[0, 0], [L, 50]],
        "actors.comma.y": [[0, 640], [1.8, 1150, "easeIn"]],
        "actors.comma.x": [[0, 1480], [1.8, 1620]],
        "actors.comma.scale": [[0, 0.55], [1.8, 0.12, "easeIn"]],
        "actors.comma.rotation": [[0, 0], [1.8, 160]],
        "actors.comma.opacity": [[0, 1], [1.5, 1], [1.8, 0]],
        "props.ball.y": [[0, 700], [1.2, 1100, "easeIn"]],
        "props.ball.x": [[0, 1600], [1.2, 1660]],
        "props.ball.scale": [[0, 1], [1.2, 0.2]],
        "props.ball.opacity": [[0, 1], [1.0, 1], [1.2, 0]],
        // The jump: up, then down into the swirl, smaller and smaller.
        "actors.nib.y": [[0, F], [JUMP + 0.25, F], [JUMP + 0.45, F - 90, "easeOut"], [JUMP + 1.5, F + 620, "easeIn"]],
        "actors.nib.scale": [[0, S], [JUMP + 0.45, S], [JUMP + 1.5, 0.3, "easeIn"]],
        "actors.nib.rotation": [[0, 0], [JUMP + 0.4, 0], [JUMP + 1.5, 40]],
        "actors.nib.opacity": [[0, 1], [JUMP + 1.35, 1], [JUMP + 1.6, 0]],
      },
      script: [
        ...idle("nib", "comma"),
        emo(0, "comma", "excited", 0), view(0, "nib", "q64"), emo(0, "nib", "determined", 0),
        sfx(0, "whoosh", 0.3), sfx(0, "wind", 0.25, { loop: true, fadeIn: 1, fadeOut: 1 }),
        walk(0.2, "nib", EDGE - 95, { clip: "run", speed: gait("nibDoodle", "run", S, "q64") }),
        // The brink: arms out, a puff of dust.
        play(3.3, "nib", "teeter", { duration: 1.3, fadeIn: 0.1 }), emo(3.3, "nib", "scared", 0.12),
        fx(3.3, "dust", { actor: "nib", anchor: "origin", scale: 0.8 }), sfx(3.3, "boing", 0.3),
        cam(3.0, { x: 980, y: 640, zoom: 1.3, duration: 1.4 }),
        look(4.6, "nib", [1600, 1050]), fx(4.6, "sweat", { actor: "nib" }),
        look(5.3, "nib", [200, 560]), emo(5.3, "nib", "nervous", 0.25),
        look(5.9, "nib", [1650, 980]), emo(5.9, "nib", "determined", 0.2),
        play(JUMP, "nib", "jump", { duration: 1.0, fadeIn: 0.1 }), sfx(JUMP + 0.4, "whoosh", 0.55),
        cam(JUMP + 0.4, { x: 1250, y: 820, zoom: 1.15, duration: 1.3, ease: "easeIn" }),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 4. town — the doodle drops into Cartoon Town and is redrawn modern; the baker points the way with
//    his chin; she runs down the street, sneaks past the sleeping guard dog and dives into the rift.
// ---------------------------------------------------------------------------------------------------
// Props at real size for actors at scale 0.62 (about 200 px a metre).
const trayArt = `<g stroke="#2a2440" stroke-width="3" stroke-linejoin="round">
  <ellipse cx="-30" cy="-16" rx="24" ry="13" fill="#e0a45a"/><ellipse cx="4" cy="-18" rx="26" ry="15" fill="#d39448"/><ellipse cx="36" cy="-15" rx="20" ry="12" fill="#e0a45a"/>
  <path d="M-40 -20 l7 -6 M-26 -22 l7 -6 M-6 -24 l7 -6 M8 -26 l7 -6" stroke-width="2"/>
  <path d="M-62 -6 H62 L58 4 H-58 Z" fill="#b8bcc8"/></g>`;
const paperFront = `<g stroke="#2a2440" stroke-width="3"><rect x="-58" y="-84" width="116" height="150" fill="#f4f1e8"/>
  <rect x="-48" y="-74" width="96" height="20" fill="#2a2440" stroke="none"/><path d="M-48 -42 H48 M-48 -30 H48 M-48 -18 H10 M-48 -6 H48 M-48 6 H48 M-48 18 H20 M-48 30 H48 M-48 42 H48" stroke-width="2.4" opacity="0.55"/>
  <rect x="16" y="-22" width="32" height="40" fill="#c9d8ee" stroke-width="2"/></g>`;
const paperBack = `<g stroke="#2a2440" stroke-width="3"><rect x="-58" y="-84" width="116" height="150" fill="#f4f1e8"/>
  <text x="0" y="-60" text-anchor="middle" font-family="Georgia, serif" font-size="17" font-weight="700" fill="#2a2440" stroke="none">DAILY TOON</text>
  <path d="M-48 -50 H48" stroke-width="2"/><path d="M-48 -36 H48 M-48 -24 H48 M-48 -12 H-4 M-48 0 H48 M-48 12 H48 M-48 24 H0 M-48 36 H48 M-48 48 H48" stroke-width="2.4" opacity="0.55"/></g>`;
const phoneArt = `<rect x="-24" y="-104" width="48" height="112" rx="8" fill="#1b1b1b"/><rect x="-19" y="-96" width="38" height="92" rx="4" fill="#8fd3f4"/>`;
const phoneBack = `<rect x="-24" y="-104" width="48" height="112" rx="8" fill="#e2584a" stroke="#1b1b1b" stroke-width="2.4"/>`;
const flowerBag = `<g stroke="#2a2440" stroke-width="2.6" stroke-linejoin="round">
  <path d="M-4 -2 L-14 22 M4 -2 L14 22" fill="none"/>
  <path d="M-8 22 L-12 -2 M4 22 L10 -6 M-2 22 L-2 -10" stroke="#3f8a3a" stroke-width="3"/>
  <circle cx="-12" cy="-6" r="7" fill="#ff6b5b"/><circle cx="11" cy="-9" r="7" fill="#ffc93c"/><circle cx="-2" cy="-14" r="7" fill="#ff9ad5"/>
  <path d="M-22 20 H22 L18 66 H-18 Z" fill="#d9b48a"/></g>`;

function townShot(): Shot {
  const S = 0.62, G = TOWN_GROUND, DS = 0.42;
  const [g0, g1] = PARK_GATE;
  const LAND = 1.0, SWAP = 3.3;
  // Bruno walks in carrying a tray; the talk starts once he is beside her.
  const bakerV = gait("baker", "walk", S, "q64");
  const B_FROM = -320, B_AT = 380, B_GO = 2.6;
  const ARRIVE = B_GO + (B_AT - B_FROM) / bakerV;
  const TALK = Math.max(9.4, ARRIVE + 0.3);
  const RUN = TALK + 7.0; // (after the voiced lines: Bruno 1.8–4.1 and 4.3–6.1, her thanks)
  const NX = 620, STOP = 3300;
  const runV = gait("nibModern", "run", S, "q64", 1.2);
  const STOPPED = RUN + (STOP - NX) / runV;
  const sneakV = gait("nibModern", "sneak", S, "q64", 1.3);
  const SEE = STOPPED + 0.2, JUMPC = SEE + 0.7;
  const SN1 = JUMPC + 2.2, MID = 3580, SNIFF = SN1 + (MID - STOP) / sneakV + 0.1;
  const SN2 = SNIFF + 1.5, SN2_END = SN2 + (3840 - MID) / sneakV;
  const DIVE = SN2_END + 0.1, PORTAL_X = 4250;
  const IN = DIVE + (PORTAL_X - 3840) / runV;
  const L = IN + 1.3;
  const rosaV = gait("florist", "walk", S, "side");
  const kaiV = gait("teen", "walk", S, "side");
  const nellV = gait("gran", "tired", S, "side");
  const lamps = [1250, 2600, 5500].map((x) => `<g transform="translate(${x} 1170)">${streetLamp()}</g>`).join("");
  return {
    duration: L,
    transition: { type: "flash", duration: 0.5 },
    music: 0.8,
    beats: [SEE],
    doc: {
      background: "#8fd0f0",
      layers: [
        { id: "sky", art: townSky(), parallax: 0.1, z: -30 },
        { id: "far", art: townFar(), parallax: 0.45, z: -20 },
        { id: "street", art: townStreet(), z: -10 },
        { id: "front", art: lamps, parallax: 1.25, z: 50 },
      ],
      actors: [
        { id: "comma", character: "comma", x: 4110, y: G - 10, scale: DS, z: 1.5, flip: true },
        { id: "guard", character: "guard", x: (g0 + g1) / 2, y: G - 100, scale: S * 0.95, z: 2, flip: true },
        { id: "theo", character: "reader", x: 1540, y: G - 30, scale: S, z: 0.8 },
        { id: "kai", character: "teen", x: 2780, y: G - 24, scale: S, z: 0.9, flip: true },
        { id: "rosa", character: "florist", x: 2050, y: G - 34, scale: S, z: 0.7, flip: true },
        { id: "nell", character: "gran", x: 2380, y: G - 40, scale: S, z: 0.6 },
        { id: "bruno", character: "baker", x: B_FROM, y: G - 8, scale: S, z: 2.5 },
        { id: "nibD", character: "nibDoodle", x: NX, y: G + 40, scale: S * 0.97, z: 3 },
        { id: "nib", character: "nibModern", x: NX, y: G + 40, scale: S, z: 3, opacity: 0 },
      ],
      props: [
        { id: "bus", art: busStop(), x: 1640, y: G - 40, z: 0.5 },
        { id: "portal", art: portal(460), x: PORTAL_X, y: G - 6, z: 1 },
        { id: "tray", art: trayArt, x: 0, y: 0, z: 2.6 },
        { id: "paper", art: paperFront, back: paperBack, x: 0, y: 0, z: 0.85, scale: HOLD.book.scale * S },
        { id: "phone", art: phoneArt, back: phoneBack, x: 0, y: 0, z: 0.95, scale: HOLD.phone.scale * S },
        { id: "bag", art: flowerBag, x: 0, y: 0, z: 0.75 },
      ],
      camera: { x: 760, y: 640, zoom: 1.12, bounds: [-900, -400, 5200, 1200] },
      tracks: {
        "actors.nibD.y": [[0, -520], [LAND, G + 40, "easeIn"]],
        "actors.nibD.rotation": [[0, -25], [LAND, 0]],
        "actors.nibD.opacity": step(SWAP, 1, 0),
        "actors.nib.opacity": [[0, 0], [SWAP - 0.001, 0], [SWAP, 1], [IN - 0.1, 1], [IN + 0.15, 0]],
        "props.portal.scale": [[0, 1], [L, 1.04]],
        "actors.comma.opacity": [[0, 1], [JUMPC + 0.35, 1], [JUMPC + 0.6, 0]],
      },
      script: [
        ...idle("nibD", "nib", "comma", "theo", "kai", "rosa", "nell", "bruno"),
        play(0, "guard", "sleep", { duration: 90, fadeIn: 0 }), emo(0, "guard", "sleep", 0),
        emo(0, "comma", "happy", 0), emo(0, "bruno", "happy", 0), emo(0, "theo", "neutral", 0), emo(0, "rosa", "happy", 0), emo(0, "nell", "calm", 0),
        view(0, "theo", "half"), view(0, "kai", "q64"), view(0, "bruno", "q64"),
        sfx(0, "birds", 0.3, { loop: true, fadeIn: 1, fadeOut: 1 }), sfx(0, "whoosh", 0.45),
        // Props in hand from frame 0.
        act({ at: 0, actor: "bruno", action: "grab", prop: "tray", anchor: "hand", fit: boxFit([-56, 0], [56, 0]), also: holdBoth }),
        play(0, "bruno", HOLD.box.clip, { loop: true, layer: 1, fadeIn: 0 }),
        act({ at: 0, actor: "theo", action: "grab", prop: "paper", anchor: "hand", fit: holdFit("book", [0, 40], [0, -84]), also: holdBoth }),
        play(0, "theo", HOLD.book.clip, { loop: true, layer: 1, fadeIn: 0 }),
        act({ at: 0, actor: "kai", action: "grab", prop: "phone", anchor: "hand", fit: holdFit("phone", [0, 0], [0, -100]) }),
        play(0, "kai", HOLD.phone.clip, { loop: true, layer: 1, fadeIn: 0 }),
        act({ at: 0, actor: "rosa", action: "grab", prop: "bag", anchor: "handB", hang: { point: [0, 0], damping: 0.3 } }),
        // The fall and the landing.
        emo(0, "nibD", "scared", 0), view(0, "nibD", "front"),
        act({ at: LAND, actor: "nibD", action: "stretch", amount: -0.3, duration: 0.45 }),
        fx(LAND, "dust", { actor: "nibD", anchor: "origin", scale: 1.1 }), sfx(LAND, "thud", 0.7), shake(LAND, 10, 0.3),
        emo(LAND + 0.1, "nibD", "dizzy", 0.1),
        look(2.3, "nibD", [300, 300]), emo(2.3, "nibD", "surprised", 0.2), look(2.8, "nibD", [1300, 350]),
        // Redrawn by the new world.
        act({ at: SWAP - 0.15, action: "transition", type: "flash", duration: 0.35 }),
        fx(SWAP, "sparkle", { actor: "nib", anchor: "body", scale: 1.3 }), sfx(SWAP - 0.1, "magic", 0.6), sfx(SWAP, "sparkle", 0.5),
        view(0, "nib", "front"), emo(SWAP, "nib", "starry", 0), look(SWAP + 0.3, "nib", [NX - 200, 200]),
        say(SWAP + 0.9, "nib", "Whoa... colours!", { duration: 1.6 }),
        look(SWAP + 2.0, "nib", [NX + 400, 300]),
        fx(5.6, "caption", { text: "Cartoon Town", style: "place", duration: 2.8 }),
        // Rosa leaves the flower shop; Nell plods along.
        // (she stops by the bus stop to chat with Theo, out of the way of the talk and the run)
        walk(6.0, "rosa", 1330, { speed: rosaV }), view(6.0, "rosa", "side"),
        act({ at: 6.0 + (2050 - 1330) / rosaV + 0.2, actor: "rosa", action: "face", direction: "right" }), view(6.0 + (2050 - 1330) / rosaV + 0.2, "rosa", "half", 0.3),
        walk(8.0, "nell", 2950, { clip: "tired", speed: nellV }), view(8.0, "nell", "side"),
        emo(7.0, "nib", "sad", 0.3), look(7.0, "nib", [NX - 500, 700]),
        say(7.3, "nib", "Comma?", { duration: 1.0 }), look(8.2, "nib", [NX + 600, 700]),
        // Bruno, hands full, answers with his chin.
        walk(B_GO, "bruno", B_AT, { speed: bakerV }),
        view(ARRIVE, "bruno", "profile", 0.3),
        act({ at: TALK - 0.3, actor: "nib", action: "face", direction: "left" }), view(TALK - 0.3, "nib", "profile", 0.3), look(TALK - 0.2, "nib", "bruno"),
        look(TALK - 0.2, "bruno", "nib"), emo(TALK - 0.2, "nib", "neutral", 0.3),
        cam(TALK - 0.6, { x: 520, y: 690, zoom: 1.4, duration: 1.0 }),
        say(TALK, "nib", "Have you seen my dog?"),
        say(TALK + 1.8, "bruno", "Little white pup? Paper ball?", { duration: 2.0 }),
        look(TALK + 4.2, "bruno", [3200, 640]),
        say(TALK + 4.3, "bruno", "Went thataway. Past the park!", { duration: 1.9 }),
        emo(TALK + 6.0, "nib", "joy", 0.25), say(TALK + 6.2, "nib", "Thanks!", { duration: 0.8 }),
        // Kai, eyes on the phone, ambles towards the bakery.
        walk(TALK, "kai", 1100, { speed: kaiV }), view(TALK, "kai", "side"),
        // The run down the street.
        act({ at: RUN - 0.2, actor: "nib", action: "face", direction: "right" }), view(RUN - 0.2, "nib", "q64", 0.2), emo(RUN - 0.2, "nib", "determined", 0.2),
        look(RUN - 0.2, "nib", null),
        walk(RUN, "nib", STOP, { clip: "run", speed: runV }), sfx(RUN, "whoosh", 0.35),
        cam(RUN, { follow: "nib", offset: [260, -40], lag: 0.5, zoom: 1.12 }),
        look(RUN + 1.2, "theo", "nib"), look(RUN + 2.5, "nell", "nib"),
        // The park gate: Comma waits by the rift, then jumps in.
        ...[0, 2.6, 5.2, 7.8, 10.4, 13].map((d) => fx(STOPPED - 3 + d, "zzz", { actor: "guard" })),
        play(SEE - 1.2, "comma", "wag", { duration: 1.6 }), look(SEE - 1.2, "comma", "nib"),
        emo(SEE, "nib", "surprised", 0.15), look(SEE, "nib", "comma"),
        act({ at: JUMPC, actor: "comma", action: "face", direction: "right" }),
        walk(JUMPC, "comma", PORTAL_X, { clip: "run", speed: animalGait("comma", "run", DS) }), sfx(JUMPC + 0.4, "magic", 0.4),
        fx(JUMPC + 0.5, "sparkle", { x: PORTAL_X, y: G - 160, scale: 1 }),
        look(JUMPC + 0.9, "nib", "guard"), emo(JUMPC + 0.9, "nib", "nervous", 0.25), fx(JUMPC + 1.0, "sweat", { actor: "nib" }),
        say(JUMPC + 1.0, "nib", "Don't wake the big one...", { bubble: "think", duration: 1.6 }),
        // Tiptoe past the guard; he sniffs; she freezes.
        view(SN1 - 0.2, "nib", "q64"),
        walk(SN1, "nib", MID, { clip: "sneak", speed: sneakV }), sfx(SN1, "tiptoe", 0.4, { loop: true, duration: MID - STOP > 0 ? (MID - STOP) / sneakV : 1 }),
        look(SNIFF, "guard", "nib"), look(SNIFF + 1.3, "guard", null), fx(SNIFF, "question", { actor: "guard" }),
        emo(SNIFF, "nib", "scared", 0.1), fx(SNIFF + 0.1, "sweat", { actor: "nib" }), look(SNIFF, "nib", "guard"),
        emo(SN2 - 0.1, "nib", "nervous", 0.2), look(SN2 - 0.1, "nib", null),
        walk(SN2, "nib", 3840, { clip: "sneak", speed: sneakV }), sfx(SN2, "tiptoe", 0.4, { loop: true, duration: SN2_END - SN2 }),
        emo(DIVE, "nib", "determined", 0.15),
        walk(DIVE, "nib", PORTAL_X, { clip: "run", speed: runV }),
        fx(IN - 0.15, "sparkle", { x: PORTAL_X, y: G - 200, scale: 1.4 }), sfx(IN - 0.2, "magic", 0.6), sfx(IN - 0.1, "whoosh", 0.5),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 5. meadow — painted, golden hour: horses, sheep, a rabbit and Pom; she trips on a stone, gets up;
//    a storm rolls in, lightning sets the oak on fire, the horses bolt; a new rift opens.
// ---------------------------------------------------------------------------------------------------
function meadowShot(): Shot {
  const S = 0.62, G = MEADOW_GROUND, HS = 0.95, DS = 0.42;
  const P1 = 300, OUT = 560;
  const walkV = gait("nibPainted", "walk", S, "q64");
  const runV = gait("nibPainted", "run", S, "q64", 1.15);
  const GALLOP1 = 3.0;
  const horseV = animalGait("horse", "gallop", HS * 0.72);
  const CALL = 8.6, RUN = 9.6, STONE = 1500;
  const TRIP = RUN + (STONE - 40 - OUT) / runV;
  const UP = TRIP + 1.7, GO2 = UP + 1.1;
  const STORM = UP - 0.4;
  const SCARE = 2180;
  const ATSCARE = GO2 + (SCARE - (STONE + 40)) / runV;
  const STRIKE = Math.max(ATSCARE + 0.4, STORM + 4.2);
  const OAK = 2650, P2 = 3080;
  const CAT = 2010; // Miso naps here, in front of the path
  const OPEN = STRIKE + 3.4, GO3 = OPEN + 1.6;
  const IN = GO3 + (P2 - SCARE) / runV;
  const L = IN + 1.0;
  const hFront = animalGait("horse", "gallop", HS);
  return {
    duration: L,
    transition: { type: "flash", duration: 0.5, color: "#fff4d8" },
    music: 0.8,
    beats: [STORM, STRIKE],
    doc: {
      background: "#f6c99a",
      layers: [
        { id: "sky", art: meadowSky(), parallax: 0.05, z: -40 },
        { id: "storm", art: stormClouds(), parallax: 0.05, z: -39, opacity: 0 },
        { id: "far", art: meadowFar(), parallax: 0.2, z: -30 },
        { id: "hills", art: meadowHills(), parallax: 0.5, z: -20 },
        { id: "field", art: meadowField(), z: -10 },
      ],
      actors: [
        { id: "mare", character: "mare", x: 2300, y: G - 70, scale: HS * 0.72, z: 0.2, flip: true },
        { id: "horse", character: "horse", x: 2600, y: G - 80, scale: HS * 0.72, z: 0.1, flip: true },
        { id: "sheep", character: "sheep", x: 1250, y: G - 60, scale: S * 0.9, z: 0.3 },
        { id: "rabbit", character: "rabbit", x: 960, y: G + 50, scale: S * 0.8, z: 2 },
        { id: "cat", character: "cat", x: CAT, y: G + 60, scale: S * 0.62, z: 2.6, flip: true },
        { id: "comma", character: "comma", x: 1480, y: G - 70, scale: DS * 0.8, z: 0.4, flip: true, opacity: 0 },
        { id: "nib", character: "nibPainted", x: P1, y: G + 20, scale: S, z: 3 },
        { id: "horseF", character: "horse", x: 3700, y: G + 150, scale: HS, z: 4, flip: true },
        { id: "mareF", character: "mare", x: 3900, y: G + 110, scale: HS, z: 3.5, flip: true },
      ],
      props: [
        { id: "portal1", art: portal(460, ["#ffe9a8", "#ffb86b", "#ff8a7a"]), x: P1, y: G + 20, z: 1 },
        { id: "portal2", art: portal(460, ["#9ff0ff", "#7f8cff", "#c39bf0"]), x: P2, y: G + 20, z: 1, opacity: 0 },
        { id: "stone", art: stone(), x: STONE, y: G + 26, z: 2.5 },
        { id: "oak", art: oak(), x: OAK, y: G - 40, z: 0 },
        { id: "burnt", art: oakBurnt(), x: OAK, y: G - 40, z: 0.05, opacity: 0 },
        { id: "fence", art: fence(1050), x: -300, y: G - 50, z: 0 },
      ],
      camera: { x: 800, y: 640, zoom: 1.12, bounds: [-700, -300, 3700, 1300] },
      lighting: {
        ambient: { color: "#1c2238", opacity: 0 },
        lights: [{ id: "sun", type: "point", x: 1300, y: 560, radius: 1400, glow: 0.25, color: "#ffe2a8" }],
        grade: { color: "#ffb86b", opacity: 0.12, blend: "soft-light" },
        vignette: { color: "#000", opacity: 0.2 },
      },
      tracks: {
        "props.portal1.opacity": [[0, 1], [2.2, 1], [2.9, 0]],
        "props.portal1.scale": [[0, 1], [2.2, 1], [2.9, 0.2]],
        "actors.nib.opacity": [[0, 0], [0.25, 0], [0.6, 1], [IN - 0.1, 1], [IN + 0.15, 0]],
        "layers.storm.opacity": [[0, 0], [STORM, 0], [STORM + 3, 1]],
        "lighting.ambient.opacity": [[0, 0], [STORM, 0], [STORM + 3, 0.42]],
        "lights.sun.intensity": [[0, 1], [STORM, 1], [STORM + 2.5, 0]],
        "lighting.grade.color": [[0, "#ffb86b"], [STORM, "#ffb86b"], [STORM + 3, "#6a7bb0"]],
        "props.burnt.opacity": [[0, 0], [STRIKE + 1.2, 0], [STRIKE + 2.4, 1]],
        "props.oak.opacity": [[0, 1], [STRIKE + 1.2, 1], [STRIKE + 2.4, 0]],
        "props.portal2.opacity": [[0, 0], [OPEN, 0], [OPEN + 0.6, 1]],
        "props.portal2.scale": [[0, 0.2], [OPEN, 0.2], [OPEN + 0.6, 1, "backOut"]],
        "actors.comma.opacity": [[0, 0], [CALL - 0.3, 0], [CALL, 1], [CALL + 1.6, 1], [CALL + 2.0, 0]],
      },
      script: [
        ...idle("nib", "sheep", "rabbit", "comma", "horse", "mare", "horseF", "mareF", "cat"), emo(0, "horseF", "scared", 0), emo(0, "mareF", "scared", 0),
        play(0, "sheep", "sniff", { loop: true, layer: 1 }), emo(0, "nib", "surprised", 0),
        sfx(0, "birds", 0.3, { loop: true, fadeIn: 1, duration: STORM + 1, fadeOut: 1.5 }), sfx(0.2, "magic", 0.45),
        // Out of the rift, redrawn in paint.
        view(0, "nib", "q64"), walk(0.6, "nib", OUT, { speed: walkV }),
        fx(1.2, "caption", { text: "The Painted Meadow", style: "place", duration: 2.8 }),
        view(2.4, "nib", "front", 0.3), emo(2.4, "nib", "starry", 0.3), look(2.5, "nib", [OUT - 300, 500]),
        // The horses gallop along the meadow.
        walk(GALLOP1, "mare", -900, { clip: "gallop", speed: horseV }), walk(GALLOP1 + 0.4, "horse", -900, { clip: "gallop", speed: horseV }),
        sfx(GALLOP1, "gallop", 0.45, { duration: 4.5, fadeOut: 1.5 }),
        look(GALLOP1 + 0.6, "nib", "mare"), say(GALLOP1 + 1.2, "nib", "Horses!", { duration: 1.0 }),
        play(5.2, "rabbit", "jump", {}), walk(5.6, "rabbit", 1900, { clip: "run", speed: animalGait("rabbit", "run", S * 0.8) }),
        look(5.4, "nib", "rabbit"),
        // A bark far away.
        balloon(CALL, { x: 1480, y: G - 230, text: "Woof!", duration: 1.0, scale: 0.7 }), sfx(CALL, "woof", 0.3),
        play(CALL, "comma", "bark", { duration: 0.6 }), act({ at: CALL + 0.7, actor: "comma", action: "face", direction: "right" }),
        walk(CALL + 0.8, "comma", 2600, { clip: "run", speed: animalGait("comma", "run", DS * 0.8) }),
        emo(CALL + 0.1, "nib", "surprised", 0.15), look(CALL + 0.1, "nib", "comma"), view(CALL + 0.1, "nib", "q64", 0.2),
        say(CALL + 0.4, "nib", "Comma!", { bubble: "shout", duration: 0.9 }), emo(RUN - 0.2, "nib", "determined", 0.2),
        walk(RUN, "nib", STONE - 40, { clip: "run", speed: runV }),
        cam(RUN, { follow: "nib", offset: [280, -40], lag: 0.5 }),
        // Miso the cat dozes in the sun by the path; the girl tumbling past wakes him.
        play(0, "cat", "sleep", { duration: TRIP + 1.2, fadeIn: 0 }), emo(0, "cat", "sleep", 0),
        // The stone.
        act({ at: TRIP, actor: "nib", action: "fall", side: "front", distance: 60 }), sfx(TRIP + 0.4, "thud", 0.6),
        fx(TRIP + 0.45, "dust", { x: STONE + 140, y: G + 30 }), emo(TRIP, "nib", "wince", 0.1),
        emo(TRIP + 0.9, "nib", "teary", 0.3),
        emo(TRIP + 0.35, "cat", "surprised", 0.1), look(TRIP + 0.35, "cat", "nib"), fx(TRIP + 0.4, "surprise", { actor: "cat", scale: 0.6 }),
        play(TRIP + 0.45, "cat", "sit", { duration: STORM + 1.6 - (TRIP + 0.45), fadeIn: 0.4 }), emo(TRIP + 1.2, "cat", "curious", 0.3),
        play(UP - 0.6, "cat", "wag", { duration: 1.8, layer: 1 }), look(GO2 + 0.2, "cat", "nib"), emo(GO2, "cat", "neutral", 0.3),
        act({ at: UP, actor: "nib", action: "getUp" }), emo(UP + 0.6, "nib", "determined", 0.3),
        walk(GO2, "nib", SCARE, { clip: "run", speed: runV }),
        // The storm.
        sfx(STORM, "wind", 0.4, { loop: true, fadeIn: 2, duration: L - STORM, fadeOut: 0.5 }), sfx(STORM + 1, "thunder", 0.26),
        sfx(STORM + 1.6, "rain", 0.45, { loop: true, fadeIn: 1.5, duration: L - STORM - 1.6 }),
        act({ at: STORM + 1.4, action: "particles", preset: "rain", duration: L - STORM - 1.4 }),
        // The cat feels the storm first: ears back at the thunder, a shake of the fur, then he slinks off.
        look(STORM + 0.9, "cat", [CAT + 200, 150]), emo(STORM + 1.0, "cat", "scared", 0.2),
        play(STORM + 1.6, "cat", "shake", { duration: 1.0, fadeIn: 0.15 }),
        walk(STORM + 2.7, "cat", CAT - 260, { clip: "sneak", speed: animalGait("cat", "sneak", S * 0.62) }), look(STORM + 2.7, "cat", null),
        // Lightning strikes the oak.
        fx(STRIKE, "lightning", { x: OAK, y: G - 520, duration: 0.6 }), act({ at: STRIKE, action: "transition", type: "flash", duration: 0.3 }),
        sfx(STRIKE, "thunder", 0.68), sfx(STRIKE, "crash", 0.35), shake(STRIKE, 22, 0.6),
        fx(STRIKE + 0.2, "fire", { x: OAK, y: G - 460, scale: 1.4, duration: 3.6 }), sfx(STRIKE + 0.2, "fire", 0.5, { loop: true, fadeIn: 0.3, duration: 3.8, fadeOut: 1.2 }),
        fx(STRIKE + 2.8, "smoke", { x: OAK, y: G - 540, scale: 1.3, duration: L - STRIKE - 2.8 }),
        emo(STRIKE, "nib", "scared", 0.08), fx(STRIKE + 0.1, "exclaim", { actor: "nib" }), look(STRIKE, "nib", [OAK, G - 500]),
        play(STRIKE + 0.05, "cat", "jump", { fadeIn: 0.05 }), fx(STRIKE + 0.1, "exclaim", { actor: "cat", scale: 0.7 }),
        walk(STRIKE + 0.7, "cat", -700, { clip: "run", speed: animalGait("cat", "run", S * 0.62) }),
        // The horses bolt past in the foreground.
        walk(STRIKE + 0.4, "horseF", -700, { clip: "gallop", speed: hFront }), walk(STRIKE + 0.9, "mareF", -700, { clip: "gallop", speed: hFront }), sfx(STRIKE + 0.4, "gallop", 0.7, { duration: 3, fadeOut: 1 }),
        shake(STRIKE + 1.0, 8, 1.6), fx(STRIKE + 1.4, "sweat", { actor: "nib" }),
        // A new rift: Comma's bark from inside it.
        sfx(OPEN, "magic", 0.55), look(OPEN + 0.1, "nib", [P2, G - 200]), emo(OPEN + 0.3, "nib", "surprised", 0.2),
        balloon(OPEN + 0.7, { x: P2, y: G - 470, text: "Woof!", duration: 1.0 }), sfx(OPEN + 0.7, "woof", 0.4),
        emo(GO3 - 0.4, "nib", "determined", 0.2),
        walk(GO3, "nib", P2, { clip: "run", speed: runV }),
        sfx(IN - 0.1, "whoosh", 0.5), fx(IN - 0.1, "sparkle", { x: P2, y: G - 200, scale: 1.4 }),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 6. alley — anime TV, rain at night: the crates topple and wall Comma in; she can't climb them and
//    cries; lightning shows her what she is made of; she retypes her own style and comes back a hero.
// ---------------------------------------------------------------------------------------------------
function alleyShot(): Shot {
  const S = 0.7, G = ALLEY_GROUND, E = ALLEY_END, DS = 0.47, CR = 150;
  const FLOOR = G; // the crates stand on a static floor at her feet (a static body is ground the feet stand on too)
  // Two stacks of three crates beside the dead end's corner, where Comma waits.
  const COLS = [1460, 1612];
  const crates = [0, 1, 2, 3, 4, 5].map((i) => ({
    id: `crate${i}`, art: crate(CR), x: COLS[Math.floor(i / 3)] + (i % 2 ? 2 : -2), y: FLOOR - CR / 2 - (i % 3) * CR, z: 2 + i * 0.01,
    body: { type: "dynamic", shape: { box: [CR, CR] }, restitution: 0.05, friction: 0.8, density: 1 },
  }));
  const runV = gait("nibTv", "run", S, "q64", 1.1);
  const ENTER = 1.6, NSTOP = 1150;
  const STOPPED = ENTER + (NSTOP + 300) / runV;
  const THUNDER = STOPPED + 2.6;
  // HEAP: where she stops, her toes just short of the fallen pile (its first column starts at 1383).
  const RUSH = THUNDER + 2.4, HEAP = 1330;
  const AT_HEAP = RUSH + (HEAP - NSTOP) / runV;
  const JUMP = AT_HEAP + 0.5, FALL = JUMP + 0.75, UP = FALL + 1.8, CRY = UP + 0.9;
  const TURN = CRY + 3.2;
  const CARD = TURN + 3.0, ERASE = CARD + 1.0, TYPE = ERASE + 0.6, TYPED = TYPE + 0.9;
  const SWAP = TYPED + 1.2;
  const BLAST = SWAP + 2.8, HIT = BLAST + 0.9;
  const REUNION = HIT + 1.6;
  const L = REUNION + 5.6;
  // The code card: a screen panel; "tv" is replaced by "adventure", typed in.
  const CW = 18.06, CX = 140, CY = 820;
  const tok = (s: string, c: string) => `<tspan fill="${c}">${esc(s)}</tspan>`;
  const line = (y: number, parts: string) => `<text x="${CX}" y="${y}" font-family="${MONO}" font-size="30" xml:space="preserve">${parts}</text>`;
  const PRE = `  anime: `;
  const cardBase = `<rect x="${CX - 30}" y="${CY - 60}" width="760" height="190" rx="18" fill="#12131f" stroke="#7ef0ff" stroke-width="3" opacity="0.94"/>
    ${line(CY, tok("const nib = cartoonCharacter(look, {", "#e8e6ff"))}
    ${line(CY + 42, tok("  style: ", "#e8e6ff") + tok(`"anime"`, C.sun) + tok(",", "#e8e6ff"))}`;
  const lineTv = line(CY + 84, tok(PRE, "#e8e6ff") + tok(`"tv"`, C.sun) + tok(",", "#e8e6ff"));
  const lineEmpty = line(CY + 84, tok(PRE, "#e8e6ff") + tok(`"`, C.sun));
  const lineAdv = line(CY + 84, tok(PRE, "#e8e6ff") + tok(`"adventure"`, "#ff9ad5") + tok(",", "#e8e6ff"));
  const VX = CX + PRE.length * CW + CW; // where the value's first letter starts
  const codeRain = Array.from({ length: 22 }, (_, i) => {
    const r = rng(70 + i);
    const words = ['"bones"', '"parts"', '"clips"', '{', '}', '"head"', '"arm"', '"rotation":', '12.5,', '"view": "q64"', '"emotion"', '"anime"', '"tv"', '[0, -120]', '"walk"', '"run"'];
    const s = Array.from({ length: 9 }, () => words[Math.floor(r() * words.length)]).join("  ");
    return `<text x="${-40 + (i % 3) * 30}" y="${30 + i * 50}" font-family="${MONO}" font-size="30" fill="#5dff9a">${esc(s)}</text>`;
  }).join("");
  const blastV = [[-900, -1700], [-500, -2100], [-1300, -1500], [-700, -2300], [-1100, -1900], [-400, -1800]];
  return {
    duration: L,
    transition: { type: "flash", duration: 0.5, color: "#c7f6ff" },
    music: 0.85,
    beats: [CRY, TURN, SWAP, REUNION],
    doc: {
      background: "#0d0f2a",
      world: { ground: FLOOR },
      layers: [
        { id: "far", art: alleyFar(), parallax: 0.3, z: -30 },
        { id: "walls", art: alleyWalls(), z: -10 },
      ],
      actors: [
        { id: "comma", character: "comma", x: 900, y: FLOOR, scale: DS, z: 1 },
        { id: "nib", character: "nibTv", x: -300, y: G, scale: S, z: 3 },
        { id: "hero", character: "nibHero", x: HEAP, y: G, scale: S, z: 3, opacity: 0 },
      ],
      props: [
        { id: "neonA", art: neon("RAMEN", "#ff5fa2", 340), x: 520, y: 260, z: -5 },
        { id: "neonB", art: neon("24h", "#7ef0ff", 220), x: 1400, y: 420, z: -5 },
        { id: "ball", art: ballArt, x: 0, y: 0, scale: 0.8, z: 1.1 },
        ...crates,
        { id: "endwall", art: "", x: E + 50, y: 400, body: { type: "static", shape: { box: [100, 2000] } } },
        { id: "rain2", art: codeRain, x: 0, y: 0, parallax: 0, z: 900, blend: "screen", opacity: 0 },
        { id: "card", art: cardBase, x: 0, y: 0, parallax: 0, z: 950, opacity: 0 },
        { id: "lineTv", art: lineTv, x: 0, y: 0, parallax: 0, z: 951, opacity: 0 },
        { id: "lineEmpty", art: lineEmpty, x: 0, y: 0, parallax: 0, z: 951, opacity: 0 },
        { id: "lineAdv", art: lineAdv, x: 0, y: 0, parallax: 0, z: 951, opacity: 0 },
        { id: "typeCover", art: rect(0, CY + 50, 600, 46, "#12131f"), x: VX, y: 0, parallax: 0, z: 952, opacity: 0, clip: rect(CX - 28, CY - 58, 756, 186, "#000") },
        { id: "caret", art: `<rect x="0" y="${CY + 58}" width="4" height="34" fill="${C.sun}"/>`, x: VX, y: 0, parallax: 0, z: 953, opacity: 0 },
      ],
      camera: { x: 1000, y: 600, zoom: 1.05 },
      lighting: {
        ambient: { color: "#141a3a", opacity: 0.5 },
        lights: [
          { id: "pink", type: "point", x: 520, y: 260, radius: 700, glow: 0.35, color: "#ff5fa2", flicker: { amount: 0.25 } },
          { id: "cyan", type: "point", x: 1400, y: 420, radius: 600, glow: 0.3, color: "#7ef0ff", flicker: { amount: 0.15 } },
          { id: "hero", type: "point", x: HEAP, y: G - 200, radius: 700, glow: 0.5, color: "#ffe9a8", intensity: 0 },
        ],
        vignette: { color: "#000", opacity: 0.4 },
      },
      tracks: {
        "actors.nib.opacity": step(SWAP, 1, 0),
        "actors.hero.opacity": step(SWAP, 0, 1),
        "props.rain2.opacity": [[0, 0], [TURN, 0], [TURN + 0.1, 0.8], [TURN + 0.25, 0.3], [TURN + 0.35, 0.7], [TURN + 2.2, 0.55], [TURN + 2.6, 0]],
        "props.card.opacity": fadeInOut(CARD, SWAP + 0.2, 0.25),
        "props.lineTv.opacity": [[0, 0], [CARD, 0], [CARD + 0.25, 1], [ERASE, 1], [ERASE + 0.001, 0]],
        "props.lineEmpty.opacity": [[0, 0], [ERASE, 0], [ERASE + 0.001, 1], [TYPE, 1], [TYPE + 0.001, 0]],
        "props.lineAdv.opacity": [[0, 0], [TYPE, 0], [TYPE + 0.001, 1], [SWAP - 0.05, 1], [SWAP + 0.2, 0]],
        "props.typeCover.opacity": [[0, 0], [TYPE, 0], [TYPE + 0.001, 1], [TYPED + 0.1, 1], [TYPED + 0.11, 0]],
        "props.typeCover.x": [[0, VX], [TYPE, VX, "step"], [TYPED, VX + 10 * CW, "linear"]],
        "props.caret.opacity": [[0, 0], [ERASE - 0.3, 0], [ERASE - 0.29, 1], [TYPED + 0.4, 1], [TYPED + 0.41, 0], [TYPED + 0.6, 0], [TYPED + 0.61, 1], [SWAP, 1], [SWAP + 0.01, 0]],
        "props.caret.x": [[0, VX + 3 * CW], [ERASE, VX + 3 * CW, "step"], [ERASE + 0.3, VX, "linear"], [TYPE, VX, "step"], [TYPED, VX + 10 * CW, "linear"]],
        "lights.hero.intensity": [[0, 0], [SWAP - 1.4, 0], [SWAP, 1], [HIT + 0.6, 0.7]],
        "lighting.ambient.opacity": [[0, 0.5], [HIT, 0.5], [HIT + 2, 0.3]],
        ...Object.fromEntries(crates.map((c) => [`props.${c.id}.opacity`, [[0, 1], [HIT + 0.45, 1], [HIT + 0.75, 0]] as Track])),
      },
      script: [
        ...idle("nib", "hero", "comma"),
        act({ at: 0, actor: "comma", action: "grab", prop: "ball", anchor: "mouth" }),
        emo(0, "comma", "excited", 0), view(0, "nib", "q64"), emo(0, "nib", "determined", 0),
        act({ at: 0, action: "particles", preset: "rain", duration: HIT + 0.4 }),
        sfx(0, "rain", 0.55, { loop: true, fadeIn: 0.5, duration: HIT + 1.2, fadeOut: 1.2 }),
        fx(1.0, "caption", { text: "Neon Alley", style: "place", duration: 2.6 }),
        // Comma trots to the dead end with the ball, turns and waits, tail going.
        walk(0.2, "comma", E - 48, { clip: "trot", speed: animalGait("comma", "trot", DS) }),
        act({ at: ENTER + 1.6, actor: "comma", action: "face", direction: "left" }), play(ENTER + 1.8, "comma", "wag", { duration: 2.4 }),
        // Nib runs in.
        walk(ENTER, "nib", NSTOP, { clip: "run", speed: runV }), sfx(ENTER, "steps", 0.4, { duration: STOPPED - ENTER }),
        view(STOPPED, "nib", "profile", 0.3), emo(STOPPED, "nib", "joy", 0.3),
        say(STOPPED + 0.3, "nib", "Comma! There you are!", { duration: 1.6 }),
        // Thunder: the stack of crates topples onto the dead end.
        act({ at: THUNDER, action: "transition", type: "flash", duration: 0.25 }), fx(THUNDER, "lightning", { x: 1300, y: -40, duration: 0.4 }),
        sfx(THUNDER, "thunder", 0.68), shake(THUNDER, 18, 0.6),
        act({ at: THUNDER + 0.1, action: "impulse", prop: "crate5", vector: [620, -260] }),
        act({ at: THUNDER + 0.35, action: "impulse", prop: "crate2", vector: [880, -380] }),
        sfx(THUNDER + 0.7, "crash", 0.56), emo(THUNDER + 0.1, "comma", "scared", 0.1),
        emo(THUNDER + 0.2, "nib", "gape", 0.1), fx(THUNDER + 0.3, "exclaim", { actor: "nib" }),
        balloon(THUNDER + 1.4, { x: E - 230, y: FLOOR - 340, text: "Whimper...", style: "think", duration: 1.6, scale: 0.8 }), sfx(THUNDER + 1.4, "whine", 0.5),
        // She rushes over, jumps for the top, and falls back.
        emo(RUSH - 0.2, "nib", "scared", 0.2), view(RUSH - 0.2, "nib", "q64", 0.2),
        walk(RUSH, "nib", HEAP, { clip: "run", speed: runV }),
        cam(RUSH, { x: 1300, y: 640, zoom: 1.3, duration: 1.4 }),
        play(JUMP, "nib", "jump", { duration: 0.8, fadeIn: 0.1 }), sfx(JUMP + 0.2, "whoosh", 0.35),
        act({ at: FALL, actor: "nib", action: "fall", side: "back", distance: 50 }), sfx(FALL + 0.35, "thud", 0.6), fx(FALL + 0.4, "dust", { x: HEAP - 150, y: G }),
        emo(FALL, "nib", "wince", 0.1),
        act({ at: UP, actor: "nib", action: "getUp" }),
        emo(CRY, "nib", "crying", 0.4), play(CRY, "nib", "cry", { duration: TURN - CRY + 0.2, fadeIn: 0.3 }), view(CRY, "nib", "front", 0.4),
        cam(CRY, { x: HEAP, y: 660, zoom: 1.75, duration: 2.6, ease: "sineInOut" }),
        // Lightning again: for a beat she sees the code she is made of.
        act({ at: TURN, action: "transition", type: "flash", duration: 0.25 }), sfx(TURN, "thunder", 0.52), sfx(TURN + 0.1, "glitch", 0.42),
        fx(TURN + 0.05, "impactFrame", { style: "posterize", duration: 0.2, fill: "#c7f6ff", color: "#0d0f2a" }),
        emo(TURN + 0.2, "nib", "blank", 0.1), look(TURN + 0.6, "nib", [HEAP + 40, G - 120]),
        say(TURN + 1.0, "nib", "I'm made of... code?", { bubble: "think", duration: 1.8 }),
        emo(CARD - 0.2, "nib", "determined", 0.3), look(CARD, "nib", null),
        cam(CARD - 0.4, { x: HEAP + 120, y: 640, zoom: 1.4, duration: 1.2 }),
        ...[0, 0.12, 0.24, 0.36, 0.48].map((d) => sfx(ERASE - 0.3 + d * 0.6, "click", 0.4)),
        ...Array.from({ length: 9 }, (_, i) => sfx(TYPE + i * 0.1, "tap", 0.35, { duration: 0.08 })),
        // The new style takes: a magic circle, an aura, a flash — the adventure register.
        fx(TYPED + 0.1, "magicCircle", { actor: "nib", scale: 0.9, duration: 2.6 }), sfx(TYPED + 0.1, "magic", 0.7),
        fx(TYPED + 0.4, "aura", { actor: "nib", duration: 1.2 }),
        act({ at: SWAP - 0.12, action: "transition", type: "flash", duration: 0.3 }), sfx(SWAP, "sparkle", 0.6),
        fx(SWAP, "shockwave", { actor: "hero" }),
        view(0, "hero", "front"), emo(SWAP, "hero", "determined", 0), view(SWAP + 0.3, "hero", "q64", 0.3),
        play(SWAP + 0.2, "hero", "power", { duration: 1.4 }), fx(SWAP + 0.2, "aura", { actor: "hero", duration: BLAST - SWAP + 1.2 }),
        say(SWAP + 0.8, "hero", "HANG ON, COMMA!", { bubble: "shout", duration: 1.5 }),
        // The beam, the blast: the crates fly apart.
        play(BLAST, "hero", "punch", { duration: 0.8 }),
        fx(BLAST, "beam", { actor: "hero", offset: [118, -28], to: [1720, FLOOR - 180], duration: 1.3 }), sfx(BLAST, "zap", 0.52),
        fx(HIT, "explosion", { x: 1720, y: FLOOR, scale: 1.1 }), sfx(HIT, "crash", 0.63), shake(HIT, 26, 0.7),
        fx(HIT, "impactFrame", { style: "silhouette", duration: 0.16 }),
        ...crates.map((c, i) => act({ at: HIT + 0.02, action: "impulse", prop: c.id, vector: blastV[i] })),
        act({ at: HIT + 0.3, action: "particles", preset: "debris", x: 1720, y: FLOOR - 150 }),
        emo(HIT + 0.3, "comma", "happy", 0.3), emo(HIT + 0.6, "hero", "joy", 0.3),
        cam(HIT + 0.8, { x: (HEAP + E) / 2 - 40, y: 680, zoom: 1.45, duration: 1.2 }),
        // Reunion.
        walk(REUNION, "comma", HEAP + 175, { clip: "run", speed: animalGait("comma", "run", DS) }), sfx(REUNION, "woof", 0.5),
        view(REUNION, "hero", "profile", 0.3), act({ at: REUNION, actor: "hero", action: "face", direction: "right" }),
        play(REUNION + 1.0, "comma", "jump", {}), fx(REUNION + 1.3, "hearts", { actor: "comma" }), fx(REUNION + 1.5, "hearts", { actor: "hero" }),
        play(REUNION + 1.2, "hero", "laugh", { duration: 1.6 }), say(REUNION + 1.6, "hero", "Got you!", { duration: 1.2 }),
        sfx(REUNION + 1.3, "chime", 0.5),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 7. dawn — anime film: the storm is over; Comma hands the ball back; "Let's go home." She writes
//    the way home in the air — a line of the scene format — and it irises the world out.
// ---------------------------------------------------------------------------------------------------
function dawnShot(): Shot {
  const S = 0.78, G = DAWN_GROUND, DS = 0.52;
  const walkV = gait("nibFilm", "walk", S, "side");
  const NX0 = 260, NX = 760, DX0 = 430;
  const STOP = 0.3 + (NX - NX0) / walkV;
  // The hand-off: Comma sits up and offers the ball; her hand reaches to his mouth (an arc), takes
  // it there — the ball never leaves a mouth or a hand — and brings it back to her.
  const BEG = STOP + 0.6, REACH = BEG + 0.75, CATCH = REACH + 0.5;
  const HOME = CATCH + 1.4, WRITE = HOME + 2.0;
  const CODE = `{ "action": "transition", "type": "iris" }`;
  const CW = 26.5, TX = 980, TY = 300, WRITTEN = WRITE + 2.6;
  const L = WRITTEN + 3.5;
  const IRIS = WRITTEN + 1.0;
  const text = `<text x="0" y="0" font-family="${MONO}" font-size="44" font-weight="700" fill="#fffbe8" stroke="#ff9ad5" stroke-width="10" stroke-linejoin="round" paint-order="stroke" opacity="0.95" xml:space="preserve">${esc(CODE)}</text>`;
  const W_TEXT = CODE.length * CW;
  return {
    duration: L,
    transition: { type: "fade", duration: 1.0, color: "#fff0cf" },
    music: 0.8,
    beats: [WRITE],
    doc: {
      background: "#e9b2c6",
      layers: [
        { id: "sky", art: dawnSky(), z: -40 },
        { id: "hills", art: dawnHills(), parallax: 0.6, z: -20 },
        { id: "hill", art: dawnHill(), z: -10 },
      ],
      actors: [
        { id: "comma", character: "comma", x: DX0, y: G, scale: DS, z: 2 },
        { id: "nib", character: "nibFilm", x: NX0, y: G, scale: S, z: 3 },
      ],
      props: [
        { id: "sun", art: dawnSun(), x: 380, y: 760, z: -30 },
        { id: "ball", art: ballArt, x: 0, y: 0, scale: 0.85, z: 2.5 },
        { id: "code", art: text, x: TX - W_TEXT / 2, y: TY, z: 20 },
        { id: "cover", art: `${dawnSkyDefs}<rect x="0" y="${TY - 60}" width="${W_TEXT + 40}" height="90" fill="url(#dawn)"/>`, x: 0, y: 0, z: 21 },
        { id: "pen", art: `<circle r="16" fill="#fffbe8" opacity="0.9"/><circle r="34" fill="#ff9ad5" opacity="0.35"/>`, x: TX - W_TEXT / 2, y: TY - 14, z: 22, opacity: 0 },
      ],
      camera: { x: W / 2, y: H / 2, zoom: 1 },
      lighting: { grade: { color: "#ffb6a0", opacity: 0.16, blend: "soft-light" }, vignette: { color: "#3a2a5c", opacity: 0.25 } },
      tracks: {
        "props.sun.y": [[0, 760], [L, 640]],
        "props.cover.x": [[0, TX - W_TEXT / 2 - 10], [WRITE, TX - W_TEXT / 2 - 10, "step"], [WRITTEN, TX + W_TEXT / 2 + 30, "linear"]],
        "props.pen.x": [[0, TX - W_TEXT / 2], [WRITE, TX - W_TEXT / 2, "step"], [WRITTEN, TX + W_TEXT / 2, "linear"]],
        "props.pen.opacity": [[0, 0], [WRITE - 0.2, 0], [WRITE, 1], [WRITTEN, 1], [WRITTEN + 0.3, 0]],
      },
      script: [
        ...idle("nib", "comma"),
        act({ at: 0, actor: "comma", action: "grab", prop: "ball", anchor: "mouth" }),
        view(0, "nib", "side"), emo(0, "nib", "calm", 0), emo(0, "comma", "happy", 0),
        sfx(0, "birds", 0.3, { loop: true, fadeIn: 1.5, fadeOut: 1.5 }),
        walk(0.3, "nib", NX, { speed: walkV }), walk(0.3, "comma", NX + 90, { clip: "trot", speed: animalGait("comma", "trot", DS) }),
        // Comma turns and hands the ball back: a hop up to her hand.
        act({ at: STOP - 0.2, actor: "comma", action: "face", direction: "left" }), look(STOP, "nib", "comma"),
        emo(STOP, "nib", "happy", 0.3), view(STOP + 0.2, "nib", "profile", 0.3),
        play(BEG, "comma", "rear", { duration: CATCH - BEG + 0.5, fadeIn: 0.2 }), emo(BEG, "comma", "excited", 0.2), look(BEG, "comma", "nib"),
        act({ at: REACH, actor: "nib", action: "reach", chain: "handF", target: { actor: "comma", anchor: "mouth" }, duration: 0.5 }),
        act({ at: CATCH, actor: "comma", action: "release", prop: "ball" }),
        act({ at: CATCH, actor: "nib", action: "grab", prop: "ball", anchor: "hand" }), sfx(CATCH, "pop", 0.25),
        act({ at: CATCH + 0.12, actor: "nib", action: "reach", chain: "handF", target: null, duration: 0.6 }), emo(CATCH, "comma", "happy", 0.3),
        play(CATCH + 0.6, "comma", "wag", { duration: 2 }), fx(CATCH + 0.4, "hearts", { actor: "comma" }),
        say(CATCH + 0.4, "nib", "Good boy.", { duration: 1.0 }),
        view(HOME - 0.3, "nib", "q24", 0.4), look(HOME, "nib", null),
        say(HOME, "nib", "Let's go home.", { duration: 1.4 }),
        // She writes the way home in the air.
        play(WRITE - 0.3, "nib", "pointUp", { duration: WRITTEN - WRITE + 0.8 }), sfx(WRITE, "sparkle", 0.4), sfx(WRITE, "scribble", 0.35, { duration: WRITTEN - WRITE }),
        act({ at: WRITE, action: "particles", preset: "sparks", x: TX, y: TY - 20, duration: WRITTEN - WRITE }),
        look(WRITE, "nib", [TX, TY]), look(WRITE, "comma", [TX, TY]), emo(WRITE, "comma", "excited", 0.3),
        fx(WRITTEN, "sparkle", { x: TX + W_TEXT / 2, y: TY - 20, scale: 1.4 }), sfx(WRITTEN, "chime", 0.5),
        act({ at: IRIS, action: "transition", type: "iris", mode: "out", duration: L - IRIS, target: "nib", color: "#1d1b3a" }), sfx(IRIS, "whoosh", 0.4),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 8. home — falling back through every style, onto the page: a doodle again, but in colour. The
//    callback: she tosses the ball and Comma catches it in the air.
// ---------------------------------------------------------------------------------------------------
function homeShot(): Shot {
  const styles = ["nibFilm", "nibHero", "nibTv", "nibPainted", "nibFlat", "nibModern", "nibDoodle"];
  const bgs = ["#e9b2c6", "#ffb86b", "#5b4bc4", "#9cc15e", "#2ec4b6", "#ff6b5b", C.paper];
  const D = 0.5, M = styles.length * D;
  const LAND = M + 0.55;
  const S = 0.95, DS = 0.62, NX = 700, DX = 1110;
  const SEE = LAND + 0.9, TOSS = SEE + 3.1, LET = TOSS + 0.4;
  const CATCH = LET + 0.55, JUMP = CATCH - 0.5;
  const L = CATCH + 5.6;
  const montage = styles.map((c, i) => ({ id: `m${i}`, character: c, x: W / 2, y: 780, scale: 0.62, z: 5, opacity: 0 }));
  const tracks: Record<string, Track> = {};
  styles.forEach((_, i) => {
    const a = i * D, b = a + D;
    tracks[`actors.m${i}.opacity`] = i === 0 ? [[0, 1], [b - 0.001, 1], [b, 0]] : [[0, 0], [a - 0.001, 0], [a, 1], [b - 0.001, 1], [b, 0]];
    tracks[`actors.m${i}.rotation`] = [[0, (i % 2 ? 14 : -14)], [M, (i % 2 ? -14 : 14)]];
    tracks[`layers.bg${i}.opacity`] = i === 0 ? [[0, 1], [b - 0.001, 1], [b, 0]] : [[0, 0], [a - 0.001, 0], [a, 1], [b - 0.001, 1], [b, 0]];
  });
  const shot: Shot = {
    duration: L,
    transition: { type: "iris", duration: 0.8, color: "#1d1b3a" },
    music: 0.85,
    beats: [LAND],
    doc: {
      background: C.paper,
      layers: [
        {
          id: "page",
          art: `${paper(-400, -300, 2000, 1400, { margin: 150, holes: 60 })}${pencilLine(-400, 1990, FLOOR, 5)}
            ${doodles([["sun", 1520, 250], ["star", 1250, 280, 0.8], ["cloud", 400, 200], ["braces", 1000, 190], ["heart", 1780, 460, 0.7], ["arrow", 260, 600, 0.9], ["spiral", 1500, 640, 0.8]])}
            ${coffeeRing(1480, 470, 80)}`,
          z: -20,
        },
        ...bgs.map((c, i) => ({ id: `bg${i}`, art: rect(-200, -200, W + 400, H + 400, c), parallax: 0, z: -5, opacity: 0 })),
      ],
      actors: [
        ...montage,
        { id: "nib", character: "nibHome", x: NX, y: FLOOR, scale: S, z: 2, opacity: 0 },
        { id: "comma", character: "comma", x: DX, y: FLOOR, scale: DS, z: 1, flip: true, opacity: 0 },
      ],
      props: [
        ball("ball", NX, FLOOR - 200),
        { id: "floor", art: "", x: 800, y: FLOOR + 60, body: { type: "static", shape: { box: [2600, 120] }, friction: 0.9 } },
      ],
      camera: { x: 920, y: 600, zoom: 1.12 },
      tracks: {
        ...tracks,
        "actors.nib.opacity": step(M, 0, 1),
        "actors.comma.opacity": step(M, 0, 1),
        "actors.nib.y": [[0, -500], [M, -500], [LAND, FLOOR, "easeIn"]],
        "actors.comma.y": [[0, -600], [M + 0.15, -600], [LAND + 0.2, FLOOR, "easeIn"]],
      },
      script: [
        ...idle("nib", "comma", ...montage.map((m) => m.id)),
        ...montage.map((m) => emo(0, m.id, "surprised", 0)), ...montage.map((m) => view(0, m.id, "front")),
        ...montage.map((m) => play(0, m.id, "flap", { loop: true })),
        fx(0, "speedLines", { angle: -90, duration: M, layer: "over" }),
        sfx(0, "wind", 0.45, { duration: M + 0.3, fadeOut: 0.3 }),
        ...styles.map((_, i) => sfx(i * D, "whoosh", 0.3)),
        act({ at: 0, actor: "nib", action: "grab", prop: "ball", anchor: "hand" }),
        emo(0, "nib", "surprised", 0), view(0, "nib", "front"), emo(0, "comma", "excited", 0),
        // Landing on the page.
        act({ at: LAND, actor: "nib", action: "stretch", amount: -0.25, duration: 0.4 }), fx(LAND, "dust", { actor: "nib", anchor: "origin" }), sfx(LAND, "thud", 0.6),
        fx(LAND + 0.2, "dust", { actor: "comma", anchor: "origin", scale: 0.7 }), sfx(LAND + 0.2, "thud", 0.35),
        // Home — and still in colour.
        look(SEE, "nib", [NX, FLOOR - 120]), emo(SEE, "nib", "surprised", 0.2),
        emo(SEE + 0.8, "nib", "starry", 0.3), say(SEE + 0.9, "nib", "I kept my colours!", { duration: 1.3 }),
        look(SEE + 2.4, "nib", "comma"), view(SEE + 2.4, "nib", "profile", 0.3), emo(SEE + 2.4, "nib", "joy", 0.3),
        say(TOSS - 0.45, "nib", "Fetch!", { duration: 0.7 }),
        play(TOSS, "nib", "toss", { duration: 1.2, fadeIn: 0.15 }),
        act({ at: LET, actor: "nib", action: "release", prop: "ball", velocity: [860, -150] }), sfx(LET, "whoosh", 0.35),
        look(LET, "comma", "ball"), look(LET, "nib", "ball"),
        play(JUMP, "comma", "jump", {}), sfx(JUMP, "boing", 0.3),
        act({ at: CATCH, actor: "comma", action: "grab", prop: "ball", anchor: "mouth" }), sfx(CATCH, "pop", 0.5),
        fx(CATCH + 0.3, "sparkle", { actor: "comma", scale: 0.8 }),
        emo(CATCH + 0.2, "nib", "joy", 0.2), play(CATCH + 0.3, "nib", "cheer", { duration: 1.6 }), fx(CATCH + 0.6, "hearts", { actor: "nib" }),
        play(CATCH + 1.1, "comma", "wag", { duration: 3 }),
        say(CATCH + 2.3, "nib", "Same time tomorrow?", { duration: 1.4 }),
        play(CATCH + 3.9, "comma", "nod", { duration: 0.8 }), balloon(CATCH + 3.9, { actor: "comma", text: "Mmf!", duration: 1.0 }), sfx(CATCH + 3.9, "whine", 0.3),
        emo(CATCH + 4.0, "nib", "joy", 0.2),
      ],
    },
  };
  // The throw is aimed: released from her hand with the velocity whose ballistic arc (the rigid
  // world's gravity) meets Comma's mouth at the top of his leap, so the catch lands where the ball is.
  const [hand, mouth] = anchorsAt(shot, [["nib", "hand", LET], ["comma", "mouth", CATCH]]);
  const T = CATCH - LET, g = 1800;
  const release = shot.doc.script.find((a) => a.action === "release" && (a as { prop?: string }).prop === "ball") as { velocity?: number[] };
  release.velocity = [(mouth[0] - hand[0]) / T, (mouth[1] - hand[1] - 0.5 * g * T * T) / T].map((v) => Math.round(v));
  return shot;
}

// ---------------------------------------------------------------------------------------------------
// 9. desk-end — pull back from the page to the desk; the laptop has finished the render; lamp off.
// ---------------------------------------------------------------------------------------------------
function deskEnd(): Shot {
  const L = 9.5;
  const LX = 1580, LY = 720, NB = [930, 690];
  const X0 = LX - 232, Y0 = LY - 300;
  // Big enough to read once the camera has pulled back to the whole desk.
  const lines: [string, string][] = [
    ["$ pnpm story:0.5", "#b9b4e8"],
    ["", ""],
    ["  frames ....... done", "#e8e6ff"],
    ["  voices, music  done", "#e8e6ff"],
    ["✓ animestudio-story.mp4", C.sun],
  ];
  const OFF = 7.2;
  return {
    duration: L,
    transition: { type: "fade", duration: 0.6, color: C.paper },
    music: 0.9,
    doc: {
      background: "#141a3a",
      layers: [{ id: "room", art: deskRoom() }],
      actors: [
        { id: "nib", character: "nibHome", x: NB[0] + 120, y: NB[1] - 112, scale: 0.12, z: 3 },
        { id: "comma", character: "comma", x: NB[0] + 190, y: NB[1] - 112, scale: 0.078, z: 3, flip: true },
      ],
      props: [
        { id: "lamp", art: deskLamp(), x: 330, y: 700, z: 2 },
        { id: "mug", art: pencilMug(), x: 1290, y: 700, z: 1 },
        { id: "notebook", art: notebook(), x: NB[0], y: NB[1], z: 2 }, { id: "ball", art: ballArt, x: 0, y: 0, scale: 0.11, z: 3.1 },
        { id: "laptop", art: laptop(), x: LX, y: LY, z: 4 },
        ...lines.map(([s, c], i) => ({ id: `l${i}`, art: codeLine(s, c || "#e8e6ff", 28), x: X0 + 4, y: Y0 + 30 + i * 46, z: 6, opacity: 0 })),
      ],
      camera: { x: NB[0] + 152, y: NB[1] - 190, zoom: 5.2 },
      lighting: {
        ambient: { color: "#0d1030", opacity: 0.45 },
        lights: [
          { id: "lamp", type: "point", x: 470, y: 380, radius: 760, glow: 0.4, color: "#ffe2a0" },
          { id: "page", type: "point", x: NB[0] + 60, y: NB[1] - 200, radius: 520, glow: 0.18, color: "#fff2c8" },
          { id: "screen", type: "point", x: LX, y: LY - 190, radius: 520, glow: 0.22, color: "#8fb0ff", flicker: { amount: 0.05 } },
        ],
        vignette: { color: "#000", opacity: 0.35 },
      },
      tracks: {
        ...Object.fromEntries(lines.map((_, i) => [`props.l${i}.opacity`, step(2.2 + i * 0.45)])),
        "lights.lamp.intensity": step(OFF, 1, 0),
        "lights.page.intensity": step(OFF, 1, 0),
        "lighting.ambient.opacity": [[0, 0.45], [OFF - 0.001, 0.45], [OFF, 0.7]],
      },
      script: [
        ...idle("nib", "comma"),
        act({ at: 0, actor: "comma", action: "grab", prop: "ball", anchor: "mouth" }),
        view(0, "nib", "front"), emo(0, "nib", "happy", 0), emo(0, "comma", "happy", 0),
        sfx(0, "crickets", 0.22, { loop: true, fadeIn: 1, fadeOut: 1 }),
        cam(0.4, { x: 960, y: 470, zoom: 1.05, duration: 3.6, ease: "sineInOut" }),
        ...lines.map((_, i) => sfx(2.2 + i * 0.45, "tap", 0.3, { duration: 0.1 })), sfx(2.2 + 4 * 0.45, "chime", 0.45),
        play(5.2, "nib", "wave", { duration: 1.6 }), play(5.2, "comma", "wag", { duration: 2 }),
        sfx(OFF, "click", 0.6),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// 10. end — the wordmark, the install line, the repo and the docs; Nib and Comma wave.
// ---------------------------------------------------------------------------------------------------
function endCard(): Shot {
  // (12 s: the lines stay up long enough to read twice.)
  const L = 12;
  const pop = (at: number): Track => [[0, 0], [at, 0], [at + 0.18, 1.08, "easeOut"], [at + 0.3, 1, "easeIn"]];
  const chip = (t: string, fill: string, ink: string, size: number) => {
    const w = t.length * size * 0.6 + 70;
    return `<g font-family="${FONT}"><rect x="${-w / 2}" y="${-size * 0.95}" width="${w}" height="${size * 1.9}" rx="${size * 0.95}" fill="${fill}"/><text x="0" y="${size * 0.35}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${ink}">${esc(t)}</text></g>`;
  };
  return {
    duration: L,
    transition: { type: "flash", duration: 0.3, color: "#ffffff" },
    music: 1,
    signature: false, // the card shows the repo itself
    doc: {
      background: "#1d1b3a",
      layers: [{ id: "bg", art: `<defs><radialGradient id="eg" cx="0.5" cy="0.4" r="0.7"><stop offset="0" stop-color="#3a3478"/><stop offset="1" stop-color="#141230"/></radialGradient></defs>${rect(-200, -200, W + 400, H + 400, "url(#eg)")}`, parallax: 0, z: -30 }],
      actors: [
        { id: "nib", character: "nibModern", x: 330, y: 1010, scale: 0.72, z: 2 },
        { id: "comma", character: "comma", x: 540, y: 1010, scale: 0.5, z: 1, flip: true },
      ],
      props: [
        { id: "ball", art: ballArt, x: 0, y: 0, scale: 0.7, z: 1.1 }, { id: "logo", art: wordmark(200), x: W / 2 + 120, y: 270, z: 50, parallax: 0, scale: 0 },
        { id: "npm", art: `<g font-family="${MONO}"><rect x="-470" y="-52" width="940" height="96" rx="20" fill="#0c0b1d" stroke="#fbf6ea" stroke-width="4"/><text x="0" y="12" text-anchor="middle" font-size="46" font-weight="700" fill="#fbf6ea"><tspan fill="${C.sun}">npm i</tspan> @anime-studio/kit</text></g>`, x: W / 2 + 120, y: 490, z: 50, parallax: 0, scale: 0 },
        { id: "repo", art: chip(REPO, C.sun, "#1d1b3a", 38), x: W / 2 + 120, y: 650, z: 50, parallax: 0, scale: 0 },
        { id: "docs", art: chip(`https://${DOCS}/`, "#fbf6ea", "#3a3478", 32), x: W / 2 + 120, y: 790, z: 50, parallax: 0, scale: 0 },
      ],
      tracks: {
        "props.logo.scale": [[0, 2.6], [0.12, 0.94, "easeIn"], [0.26, 1, "easeOut"], [L, 1.04]],
        "props.npm.scale": pop(1.0), "props.repo.scale": pop(1.6), "props.docs.scale": pop(2.1),
      },
      script: [
        ...idle("nib", "comma"),
        act({ at: 0, actor: "comma", action: "grab", prop: "ball", anchor: "mouth" }),
        view(0, "nib", "q24"), emo(0, "nib", "joy", 0), emo(0, "comma", "happy", 0),
        act({ at: 0.1, action: "particles", preset: "confetti", x: W / 2, y: 1080, scale: 1.3 }), shake(0.12, 10, 0.3),
        sfx(0.1, "hit", 0.45), sfx(0.12, "sparkle", 0.5), sfx(1.0, "pop", 0.45), sfx(1.6, "pop", 0.45), sfx(2.1, "pop", 0.45),
        play(1.2, "nib", "wave", { duration: 2.4 }), play(1.2, "comma", "wag", { duration: 3 }),
        play(4.6, "nib", "wave", { duration: 2.0 }),
        act({ at: L - 1.2, action: "transition", type: "fade", mode: "out", duration: 1.2, color: "#0c0b1d" }),
      ],
    },
  };
}

export const SHOT_LIST: Record<string, () => Shot> = { desk, page, edge, town: townShot, meadow: meadowShot, alley: alleyShot, dawn: dawnShot, home: homeShot, deskEnd, end: endCard };
