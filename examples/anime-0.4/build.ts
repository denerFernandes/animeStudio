/**
 * The anime toolkit of 0.4, one short scene per feature, with the promo's cast and look:
 *
 *   dash        afterimages behind a dash (with speed lines behind the runner)
 *   impact      a punch landing on a silhouette impact frame (also: invert, posterize)
 *   timing      keyed timing — twos, a burst on ones, a hold on threes — and a clock ticking on held keys
 *   runcycle    a run cycle held in place over tiled, scrolling backgrounds that slide to a stop
 *   composite   a clip (a figure seen through a window), a screen inset, a glow, a blurred plate, a multiply shadow
 *   stretch     squash and stretch on demand, and a smear on demand
 *
 * It writes the characters and one scene per demo to `out/`, then renders them:
 *
 *   npx tsx examples/anime-0.4/build.ts stills [demo…]   (contact sheets of each demo → out/<demo>.png)
 *   npx tsx examples/anime-0.4/build.ts video [demo…]    (out/<demo>.mp4 with `toon video`)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ActionDef, type SceneDoc, compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { Rasterizer, renderVideo } from "../../packages/cli/src/index";
import { cast } from "../promo/cast";
import { C, FONT, GROUND, H, W, rect, street } from "../promo/look";

const dir = import.meta.dirname;
const out = join(dir, "out");
const FPS = 24;
const characters = cast();
type Track = NonNullable<SceneDoc["tracks"]>[string];
const act = (o: Record<string, unknown>) => o as ActionDef;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** A caption chip at the top left naming what the demo shows. */
const label = (title: string, sub: string) => ({
  id: "label",
  art: `<g font-family="${FONT}"><rect x="0" y="0" width="${Math.max(title.length * 30, sub.length * 17) + 70}" height="118" rx="24" fill="${C.ink}" opacity="0.9"/>
  <text x="34" y="54" font-size="44" font-weight="800" fill="${C.cream}">${esc(title)}</text>
  <text x="34" y="96" font-size="30" fill="${C.sun}">${esc(sub)}</text></g>`,
  x: 44,
  y: 40,
  z: 500,
  parallax: 0,
});

const scene = (o: Partial<SceneDoc> & { duration: number }): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: W,
  height: H,
  fps: FPS,
  background: C.sky,
  characters: Object.fromEntries(Object.keys(characters).map((id) => [id, `./${id}.toon.json`])),
  ...o,
});

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------

/** Rolling hills, one period of 1920 px wide (tiles along x). */
const hills = () =>
  `<path d="M0 640 C240 520 480 520 720 600 S1200 700 1440 580 S1800 560 1920 640 V1080 H0 Z" fill="#a9d68c" stroke="${C.ink}" stroke-width="4"/>`;
/** A row of houses and trees, one period of 1920 px wide. */
const houses = () => {
  const hs = [[40, 420, 300, C.coral], [420, 380, 260, "#f2b544"], [760, 440, 320, "#8fb8de"], [1180, 400, 280, "#f29e8e"], [1540, 360, 300, "#c7b2ea"]] as const;
  return hs
    .map(
      ([x, top, w, c]) => `<g stroke="${C.ink}" stroke-width="4" stroke-linejoin="round">
    <path d="M${x} 790 V${top + 80} L${x + w / 2} ${top} L${x + w} ${top + 80} V790 Z" fill="${c}"/>
    <rect x="${x + w * 0.2}" y="${top + 130}" width="${w * 0.22}" height="${w * 0.22}" fill="#fff7d6"/>
    <rect x="${x + w * 0.58}" y="${top + 130}" width="${w * 0.22}" height="${w * 0.22}" fill="#fff7d6"/></g>`,
    )
    .join("");
};
/** The road: a kerb and dashes, one period of 360 px. */
const road = () =>
  `${rect(-1, 790, 362, 50, "#d9d3c7")}<path d="M-1 790 H361" stroke="${C.ink}" stroke-width="4"/>${rect(-1, 840, 362, 240, "#bdb6a8")}<path d="M60 1000 h120" stroke="#f4efe4" stroke-width="12" stroke-linecap="round"/>`;
const sky = () => `${rect(0, 0, W, H, C.sky)}${[[300, 150, 1], [1100, 110, 1.3], [1650, 190, 0.9]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff"><ellipse rx="90" ry="34"/><ellipse cx="-50" cy="8" rx="56" ry="28"/><ellipse cx="54" cy="10" rx="60" ry="26"/></g>`).join("")}`;

// ---------------------------------------------------------------------------
// Demos
// ---------------------------------------------------------------------------

const demos: Record<string, () => SceneDoc> = {
  dash: () =>
    scene({
      duration: 2.6,
      layers: [{ id: "set", art: street() }],
      props: [label("Afterimages", "{ action: \"afterimage\" } — copies of past drawings")],
      actors: [{ id: "kai", character: "kai", x: 330, y: GROUND, z: 1 }],
      script: [
        act({ at: 0, actor: "kai", action: "play", clip: "stance", loop: true, layer: -1 }),
        act({ at: 0.7, actor: "kai", action: "fx", type: "dust", anchor: "origin" }),
        act({ at: 0.7, actor: "kai", action: "walkTo", x: 1560, duration: 0.5, clip: "run" }),
        act({ at: 0.7, actor: "kai", action: "afterimage", duration: 0.5, count: 4 }),
        act({ at: 0.7, actor: "kai", action: "fx", type: "speedLines", angle: 0, duration: 0.55 }),
        act({ at: 1.2, actor: "kai", action: "fx", type: "dust", anchor: "origin" }),
      ],
    }),

  impact: () =>
    scene({
      duration: 2.4,
      layers: [{ id: "set", art: street() }],
      props: [label(`${(process.env.IMPACT ?? "silhouette").replace(/^./, (c) => c.toUpperCase())} impact frame`, `impactFrame { style: "${process.env.IMPACT ?? "silhouette"}" }`)],
      actors: [
        { id: "kai", character: "kai", x: 760, y: GROUND, z: 1 },
        { id: "otto", character: "otto", x: 950, y: GROUND, flip: true, z: 1 },
      ],
      script: [
        act({ at: 0, actor: "kai", action: "play", clip: "stance", loop: true, layer: -1 }),
        act({ at: 0, actor: "otto", action: "play", clip: "idle", loop: true, layer: -1 }),
        act({ at: 0.5, actor: "kai", action: "play", clip: "punch" }),
        act({ at: 0.7, action: "fx", type: "impactFrame", style: process.env.IMPACT ?? "silhouette", duration: 0.125 }),
        act({ at: 0.7, actor: "kai", action: "fx", type: "burst", anchor: "fist" }),
        act({ at: 0.7, action: "shake", duration: 0.3, amount: 14 }),
        act({ at: 0.74, actor: "otto", action: "fall", side: "back", from: "kai" }),
      ],
    }),

  timing: () => {
    const tick: Track = [[0, 0]];
    for (let s = 1; s <= 4; s++) tick.push([s - 0.08, (s - 1) * 30, "hold"], [s, s * 30, "easeOut"]);
    return scene({
      duration: 4.2,
      layers: [{ id: "set", art: street() }],
      props: [
        label("Keyed timing", "{ action: \"timing\", twos: 1 | 2 | 3 } · held keys"),
        { id: "face", art: `<circle r="90" fill="${C.cream}" stroke="${C.ink}" stroke-width="8"/>${Array.from({ length: 12 }, (_, i) => `<path d="M0 -78 V-64" stroke="${C.ink}" stroke-width="6" transform="rotate(${i * 30})"/>`).join("")}`, x: 1640, y: 300, z: 2 },
        { id: "hand", art: `<path d="M0 12 V-72" stroke="${C.coral}" stroke-width="8" stroke-linecap="round"/><circle r="10" fill="${C.ink}"/>`, x: 1640, y: 300, z: 3 },
      ],
      actors: [{ id: "maya", character: "maya", x: 760, y: GROUND, z: 1 }],
      tracks: { "props.hand.rotation": tick },
      animation: { twos: 2 },
      script: [
        act({ at: 0, actor: "maya", action: "play", clip: "dance", loop: true }),
        act({ at: 1.2, action: "timing", twos: 1 }),
        act({ at: 1.2, action: "fx", type: "caption", text: "ON ONES", style: "impact", duration: 1, y: 900 }),
        act({ at: 2.4, action: "timing", twos: 3 }),
        act({ at: 2.4, action: "fx", type: "caption", text: "ON THREES", style: "impact", duration: 1, y: 900 }),
        act({ at: 3.6, action: "timing", twos: 2 }),
      ],
    });
  },

  runcycle: () => {
    const run = characters.kai.clips!.run;
    // The road slides at the speed the feet push back: the run's stride per cycle.
    const speed = -(run.stride ?? 300) / run.duration;
    return scene({
      duration: 4,
      layers: [
        { id: "sky", art: sky() },
        { id: "hills", art: hills(), tile: { x: 1920 }, scroll: speed * 0.15 },
        { id: "houses", art: houses(), tile: { x: 1920 }, scroll: speed * 0.45 },
        { id: "road", art: road(), tile: { x: 360 }, scroll: speed },
      ],
      props: [label("Hold and slide", "layer { tile, scroll } · { action: \"scroll\" }")],
      actors: [{ id: "kai", character: "kai", x: 900, y: GROUND, z: 1 }],
      script: [
        act({ at: 0, actor: "kai", action: "play", clip: "run", duration: 2.9, loop: true }),
        act({ at: 2.4, action: "scroll", layer: "hills", speed: 0, duration: 0.6 }),
        act({ at: 2.4, action: "scroll", layer: "houses", speed: 0, duration: 0.6 }),
        act({ at: 2.4, action: "scroll", layer: "road", speed: 0, duration: 0.6 }),
        act({ at: 2.75, actor: "kai", action: "play", clip: "idle", loop: true, layer: -1 }),
        act({ at: 2.9, actor: "kai", action: "fx", type: "dust", anchor: "origin" }),
      ],
    });
  },

  composite: () =>
    scene({
      duration: 4,
      layers: [
        // The street outside, a blurred plate seen through the window.
        { id: "outside", art: street(), filter: { blur: 5 } },
        // The room's wall with the window cut out of it (a clip with a hole).
        {
          id: "wall",
          art: `${rect(0, 0, W, H, "#f0b884")}${rect(0, 930, W, 150, "#b9774a")}<path d="M0 930 H${W}" stroke="${C.ink}" stroke-width="5"/>
          <rect x="1150" y="760" width="580" height="34" fill="#d68d5a" stroke="${C.ink}" stroke-width="6"/>`,
          clip: `<path clip-rule="evenodd" d="M0 0 H${W} V${H} H0 Z M1180 220 H1700 V760 H1180 Z"/>`,
          z: 0.5,
        },
        { id: "frame", art: `<rect x="1180" y="220" width="520" height="540" fill="none" stroke="${C.ink}" stroke-width="12"/><path d="M1440 220 V760 M1180 490 H1700" stroke="${C.ink}" stroke-width="9"/>`, z: 0.6 },
        // Sunlight from the window on the floor: screen-blended, faded by a gradient mask.
        {
          id: "sun",
          art: `<path d="M1180 794 L1700 794 L1560 1080 L820 1080 Z" fill="#fff1a8"/>`,
          blend: "screen",
          mask: `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect x="800" y="794" width="1000" height="286" fill="url(#fade)"/>`,
          z: 0.8,
        },
        { id: "insetBg", art: `<circle cx="300" cy="380" r="170" fill="#ffe08a"/>`, parallax: 0, z: 8.9 },
        { id: "ring", art: `<circle cx="300" cy="380" r="170" fill="none" stroke="${C.cream}" stroke-width="14"/><circle cx="300" cy="380" r="178" fill="none" stroke="${C.ink}" stroke-width="4"/>`, parallax: 0, z: 10 },
      ],
      props: [
        label("Clips, masks, blends, filters", "clip · mask · blend: screen · filter { blur, glow }"),
        {
          id: "lamp",
          art: `<path d="M0 -400 V-60" stroke="${C.ink}" stroke-width="5"/><path d="M0 -64 L46 0 H-46 Z" fill="${C.sun}" stroke="${C.ink}" stroke-width="5" stroke-linejoin="round"/><circle cy="8" r="16" fill="#fffbe0"/>`,
          x: 860,
          y: 360,
          z: 2,
          filter: { glow: { radius: 70, color: "#ffd84a" } },
        },
      ],
      actors: [
        { id: "nell", character: "nell", x: 1080, y: 860, scale: 0.85, z: 0.3 },
        { id: "kai", character: "kai", x: 640, y: GROUND, z: 1 },
        { id: "pip", character: "pip", x: 300, y: 860, scale: 1.6, z: 9, clip: { art: `<circle cx="300" cy="380" r="170"/>`, space: "screen" } },
      ],
      script: [
        act({ at: 0, actor: "kai", action: "play", clip: "idle", loop: true, layer: -1 }),
        act({ at: 0, actor: "pip", action: "play", clip: "talk", loop: true }),
        act({ at: 0, actor: "nell", action: "pose", control: "view", value: "side" }),
        act({ at: 0.2, actor: "nell", action: "walkTo", x: 1820, duration: 3.6 }),
        act({ at: 0.6, actor: "kai", action: "lookAt", target: "nell" }),
      ],
    }),

  stretch: () =>
    scene({
      duration: 3,
      layers: [{ id: "set", art: street() }],
      props: [label("Squash & stretch on demand", "{ action: \"stretch\" } · { action: \"smear\" }")],
      actors: [
        { id: "pip", character: "pip", x: 620, y: GROUND, z: 1 },
        { id: "otto", character: "otto", x: 1350, y: GROUND, flip: true, z: 1 },
      ],
      script: [
        act({ at: 0, actor: "pip", action: "play", clip: "idle", loop: true, layer: -1 }),
        act({ at: 0, actor: "otto", action: "play", clip: "idle", loop: true, layer: -1 }),
        act({ at: 0.4, actor: "pip", action: "pose", control: "emotion", value: "surprised", duration: 0.1 }),
        act({ at: 0.4, actor: "pip", action: "stretch", amount: 0.45, duration: 0.5 }),
        act({ at: 0.4, actor: "pip", action: "fx", type: "surprise" }),
        act({ at: 1.2, actor: "pip", action: "stretch", amount: -0.3, duration: 0.4 }),
        act({ at: 1.5, actor: "pip", action: "walkTo", x: -400, duration: 0.35, clip: "run" }),
        act({ at: 1.5, actor: "pip", action: "smear", duration: 0.4 }),
        act({ at: 1.5, actor: "pip", action: "fx", type: "dust", anchor: "origin" }),
        act({ at: 1.6, actor: "otto", action: "pose", control: "emotion", value: "surprised", duration: 0.08 }),
        act({ at: 1.6, actor: "otto", action: "stretch", amount: 0.35, duration: 0.5 }),
        act({ at: 1.6, actor: "otto", action: "fx", type: "exclaim" }),
      ],
    }),
};

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

function write(name: string, doc: SceneDoc): string {
  mkdirSync(out, { recursive: true });
  for (const [id, c] of Object.entries(characters)) writeFileSync(join(out, `${id}.toon.json`), JSON.stringify(c));
  const file = join(out, `${name}.scene.json`);
  writeFileSync(file, JSON.stringify(doc, null, 1));
  return file;
}

/** A contact sheet of `cols × rows` frames spread over the demo (or at the given times) → out/<name>.png. */
function stills(name: string, doc: SceneDoc, times?: number[]) {
  const sc = compileScene(doc, { characters });
  const ts = times ?? Array.from({ length: 8 }, (_, i) => (doc.duration * (i + 0.5)) / 8);
  const raster = new Rasterizer({ width: 640, height: 360 });
  const files = ts.map((t, i) => {
    const f = join(out, `${name}-${i}.png`);
    writeFileSync(f, raster.png(frameToSVG(evaluateScene(sc, Math.round(t * FPS) / FPS))));
    return f;
  });
  const cols = 4;
  const rows = Math.ceil(files.length / cols);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...files.flatMap((f) => ["-i", f]), "-filter_complex", `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${(i % cols) * 640}_${Math.floor(i / cols) * 360}`).join("|")}:fill=black`, join(out, `${name}.png`)]);
  console.log(`${name}: ${ts.map((t) => t.toFixed(2)).join(", ")} → out/${name}.png (${rows}×${cols})`);
}

const [mode = "stills", ...names] = process.argv.slice(2);
const chosen = names.length ? names : Object.keys(demos);
for (const name of chosen) {
  const make = demos[name];
  if (!make) throw new Error(`unknown demo "${name}" (${Object.keys(demos).join(", ")})`);
  const doc = make();
  const file = write(name, doc);
  if (mode === "stills") stills(name, doc, process.env.TIMES ? process.env.TIMES.split(",").map(Number) : undefined);
  else if (mode === "video") {
    const r = await renderVideo(file, { out: join(out, `${name}.mp4`), crf: 18, width: 1280 });
    console.log(`${name}: ${r.frames} frames in ${r.elapsed.toFixed(1)} s → out/${name}.mp4`);
  } else throw new Error(`unknown mode "${mode}" (stills | video)`);
}
