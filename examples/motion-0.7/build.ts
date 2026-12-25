/**
 * "Motion quality" — a 16:9 video (about 30 s) of what changed in how animeStudio moves and checks
 * its animation: foot locking (the same slow dog walk before and after, a print left where each paw comes down),
 * spring easing (anticipation and follow-through from one ease), and `toon check` catching a dog
 * that turns round mid-walk (the report on screen is the shot's own, computed when it is built).
 * Same look and sounds as the feature promo (`examples/promo`).
 *
 *   npx tsx examples/motion-0.7/build.ts preview 1.5,8,12.2     (global times → contact sheet)
 *   npx tsx examples/motion-0.7/build.ts video
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ActionDef, type SceneDoc, type SequenceDoc, type ToonDoc, actorPlacement, actorPose, apply, checkScene, compileScene, frameToSVG as frameSvg } from "@anime-studio/core";
import { animalCharacter } from "@anime-studio/kit";
import { Rasterizer, loadEvaluable, renderVideo } from "../../packages/cli/src/index";
import { C, FONT, GROUND, H, MONO, W, card, code, rect, signature, stage, studio, wordmark } from "../promo/look";

const dir = import.meta.dirname;
const out = join(dir, "out");
const promo = join(dir, "..", "promo");
const audioData = JSON.parse(readFileSync(join(promo, "data", "audio.json"), "utf8")) as { files: Record<string, string> };
const AUDIO = Object.fromEntries(Object.entries(audioData.files).map(([k, f]) => [k, join(promo, "audio", f)]));
const FPS = 30;
const REPO = "github.com/denerFernandes/animeStudio";
type Track = NonNullable<SceneDoc["tracks"]>[string];
type Prop = Record<string, unknown>;

const characters: Record<string, ToonDoc> = {
  cat: animalCharacter({ name: "Miso", species: "cat", color: "#6d6f80" }),
  dog: animalCharacter({ name: "Biscuit", species: "dog", color: "#d9a05b", collar: C.coral }),
};

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const act = (o: Record<string, unknown>) => o as ActionDef;
const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => act({ at, actor, action: "play", clip, ...o });
const idle = (...ids: string[]) => ids.map((a) => play(0, a, "idle", { loop: true, layer: -1 }));
const sfx = (at: number, audio: string, volume = 0.5) => act({ at, action: "sound", audio, volume });
const pop = (at: number, to = 1): Track => [[0, 0], [at, 0], [at + 0.22, to * 1.15, "easeOut"], [at + 0.4, to, "sineInOut"]];
const fade = (at: number, d = 0.3): Track => [[0, 0], [at, 0], [at + d, 1]];
const chip = (t: string, fill: string = C.sun, ink: string = C.ink, size = 40, font = FONT) => {
  const w = t.length * size * (font === MONO ? 0.62 : 0.56) + 70;
  return `<g font-family="${font}"><rect x="${-w / 2}" y="${-size}" width="${w}" height="${size * 2}" rx="${size}" fill="${fill}" stroke="${C.ink}" stroke-width="4"/>
  <text x="0" y="${size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${ink}">${esc(t)}</text></g>`;
};
const cardProp = (n: number, title: string, sub: string, at: number, end: number) => ({
  prop: { id: "card", art: card(n, title, sub), x: -1600, y: 44, z: 150, parallax: 0 },
  tracks: { "props.card.x": [[0, -1600], [at, -1600], [at + 0.45, 44, "backOut"], [end - 0.5, 44], [end - 0.15, -1600, "easeIn"]] as Track },
});

const LEN = [2.6, 9.4, 7.0, 7.4, 3.6];
const START = LEN.map((_, i) => LEN.slice(0, i).reduce((a, b) => a + b, 0));
const TOTAL = START[LEN.length - 1] + LEN[LEN.length - 1];

const scene = (i: number, layers: SceneDoc["layers"], extra: Partial<SceneDoc> & { props?: Prop[]; script: ActionDef[] }, music: Record<string, unknown> = {}): SceneDoc => ({
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: LEN[i], background: C.cream,
  characters: Object.fromEntries(Object.keys(characters).map((k) => [k, `chars/${k}.toon.json`])),
  audio: AUDIO,
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers,
  ...extra,
  props: [...(extra.props ?? []), { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
  script: [
    { at: 0, action: "sound", audio: "music", volume: 0.34, from: START[i], loop: true, ...music },
    ...(i ? [sfx(0, "whoosh", 0.4)] : []),
    ...extra.script,
  ],
}) as SceneDoc;
const set = (art: string) => [{ id: "set", art }];

/** A floor with a ruler of ticks: a foot sliding along it is easy to see. */
const ruled = () => `${studio()}
  ${rect(0, GROUND, W, H - GROUND, "#e8d5b2")}<path d="M0 ${GROUND} H${W}" stroke="${C.ink}" stroke-width="4"/>
  ${Array.from({ length: 97 }, (_, i) => `<path d="M${i * 20} ${GROUND} v${i % 5 ? 14 : 30}" stroke="${C.ink}" stroke-width="${i % 5 ? 2 : 3}" opacity="0.55"/>`).join("")}
  <path d="M${W / 2} 150 V${H}" stroke="${C.ink}" stroke-width="5" stroke-dasharray="18 14" opacity="0.35"/>`;

// --- 0. Title --------------------------------------------------------------------------------------
function title(): SceneDoc {
  return scene(0, set(stage()), {
    actors: [{ id: "cat", character: "cat", x: 420, y: GROUND, scale: 1.7, z: 1 }, { id: "dog", character: "dog", x: 1520, y: GROUND, scale: 1.7, flip: true, z: 1 }],
    props: [
      { id: "logo", art: wordmark(170), x: W / 2, y: 380, z: 50, parallax: 0, scale: 0 },
      { id: "sub", art: chip("motion quality · toon check"), x: W / 2, y: 560, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: { "props.logo.scale": pop(0.1), "props.sub.scale": pop(0.55) },
    script: [...idle("cat", "dog"), play(0.8, "dog", "wag", { duration: 1.6 }), play(0.9, "cat", "wag", { duration: 1.5 }), sfx(0.1, "sparkle"), sfx(0.55, "pop")],
  }, { fadeIn: 0.4 });
}

// --- 1. Foot locking: the same slow walk, before and after -------------------------------------------
/**
 * Two dogs walking slowly (a walk at 70 px/s, slower than the cycle was drawn for), the left one
 * without foot locking. Where each paw comes down a print is left on the floor (found by stepping
 * the scene once): the paws of the left dog slide off their prints, the right dog's stay on them.
 */
function feet(): SceneDoc {
  const L = LEN[1];
  const c = cardProp(1, "Planted feet stay put", "foot locking, on by default: each paw held where it came down", 0.15, L);
  const dogs = [{ id: "before", x: 160, to: 680, lock: false }, { id: "after", x: 1120, to: 1640, lock: true }];
  const doc = scene(1, set(ruled()), {
    actors: dogs.map((a) => ({ id: a.id, character: "dog", x: a.x, y: GROUND, scale: 1.8, z: 1, footLock: a.lock })),
    props: [
      c.prop,
      { id: "l1", art: chip("before", "#fff", C.ink, 34), x: 480, y: 290, z: 60, parallax: 0, scale: 0 },
      { id: "l2", art: chip("now", C.teal, C.ink, 34), x: 1440, y: 290, z: 60, parallax: 0, scale: 0 },
      { id: "n1", art: `<text text-anchor="middle" font-family="${MONO}" font-size="28" fill="${C.coral}" font-weight="700">paws slide off their prints</text>`, x: 480, y: 1035, z: 60, parallax: 0, opacity: 0 },
      { id: "n2", art: `<text text-anchor="middle" font-family="${MONO}" font-size="28" fill="${C.ink}" font-weight="700">paws stay where they came down</text>`, x: 1440, y: 1035, z: 60, parallax: 0, opacity: 0 },
    ],
    tracks: { ...c.tracks, "props.l1.scale": pop(0.6), "props.l2.scale": pop(0.75), "props.n1.opacity": fade(2.6), "props.n2.opacity": fade(2.8) },
    script: [...idle("before", "after"), ...dogs.map((d) => act({ at: 0.7, actor: d.id, action: "walkTo", x: d.to, clip: "walk", speed: 70 })), sfx(0.6, "pop", 0.3), sfx(0.75, "pop", 0.3)],
  });
  // The prints: where each paw (the ball of the foot: 70% along the bone on the leg's tip) is when it
  // comes down onto the floor — within 3 px of the lowest it goes.
  const sc = compileScene(doc, { characters });
  const prints: Prop[] = [];
  const tracks: Record<string, Track> = {};
  for (const a of sc.actors) {
    const legs = a.rig.ik.map((k) => {
      const last = k.bones[k.bones.length - 1];
      const foot = a.rig.bones.find((b) => b.parent === last && b.length > 0);
      return { id: k.id, bone: foot ? foot.index : last, at: [foot ? 0.7 * foot.length : a.rig.bones[last].length, 0] as [number, number] };
    });
    const samples: { t: number; p: [number, number][] }[] = [];
    for (let n = 0; n <= L * 60; n++) {
      const t = n / 60, pose = actorPose(sc, a, t), m = actorPlacement(a, t);
      samples.push({ t, p: legs.map((l) => apply(m, apply(pose.world[l.bone], l.at)) as [number, number]) });
    }
    legs.forEach((l, j) => {
      const floor = Math.max(...samples.map((x) => x.p[j][1]));
      let was = true, print: [number, number] | undefined, drift = 0;
      for (const { t, p } of samples) {
        const on = p[j][1] >= floor - 3;
        if (on && !was && t > 0.75) {
          print = p[j];
          const id = `p${prints.length}`;
          const fill = /^hand/.test(l.id) ? C.coral : C.violet;
          prints.push({ id, art: `<g><ellipse cx="0" cy="0" rx="14" ry="6" fill="${fill}" opacity="0.85"/><path d="M0 -10 v-26" stroke="${fill}" stroke-width="3" opacity="0.6"/></g>`, x: Math.round(p[j][0]), y: GROUND + 4, z: 30, parallax: 0, scale: 0 });
          tracks[`props.${id}.scale`] = [[0, 0], [t, 0], [t + 0.08, 1, "easeOut"]];
        }
        if (on && print) drift = Math.max(drift, Math.abs(p[j][0] - print[0]));
        if (!on) print = undefined;
        was = on;
      }
      if (process.env.DRIFT) console.error(a.id, l.id, "most a paw moves off its print:", drift.toFixed(1), "px");
    });
  }
  return { ...doc, props: [...(doc.props ?? []), ...prints], tracks: { ...doc.tracks, ...tracks } } as SceneDoc;
}

// --- 2. Spring easing -------------------------------------------------------------------------------
function springs(): SceneDoc {
  const L = LEN[2];
  const c = cardProp(2, "Spring easing", `ease: { spring: { damping, response } } — anticipation and follow-through in one ease`, 0.15, L);
  const rows = [
    { id: "b0", y: 420, ease: "easeOut", label: `"easeOut"` },
    { id: "b1", y: 610, ease: { spring: { damping: 0.35 } }, label: `{ spring: { damping: 0.35 } }` },
    { id: "b2", y: 800, ease: { spring: { damping: 0.45, response: -1.8 } }, label: `{ spring: { damping: 0.45, response: -1.8 } }` },
  ];
  const ball = (fill: string) => `<g><circle r="46" fill="${fill}" stroke="${C.ink}" stroke-width="5"/><circle cx="-14" cy="-16" r="12" fill="#fff" opacity="0.7"/></g>`;
  const fills = [C.cream, C.sun, C.coral];
  const go = [1.0, 4.0];
  const x0 = 520, x1 = 1640;
  const track = (ease: unknown): Track => [[0, x0], [go[0], x0], [go[0] + 1.3, x1, ease as never], [go[1], x1], [go[1] + 1.3, x0, ease as never]];
  return scene(2, set(stage()), {
    props: [
      c.prop,
      ...rows.flatMap((r, k) => [
        { id: `rail${k}`, art: `<path d="M${x0} 0 H${x1}" stroke="#7b6fe0" stroke-width="6" stroke-linecap="round" opacity="0.6"/><path d="M${x0} -24 v48 M${x1} -24 v48" stroke="#b9b4e8" stroke-width="4"/>`, x: 0, y: r.y, z: 5, parallax: 0 },
        { id: r.id, art: ball(fills[k]), x: x0, y: r.y, z: 10, parallax: 0 },
        { id: `t${k}`, art: `<text x="0" y="0" font-family="${MONO}" font-size="26" fill="#e8e6ff" xml:space="preserve">${esc(r.label)}</text>`, x: 60, y: r.y - 62, z: 10, parallax: 0, opacity: 0 },
      ]),
    ],
    tracks: { ...c.tracks, ...Object.fromEntries(rows.map((r) => [`props.${r.id}.x`, track(r.ease)])), ...Object.fromEntries(rows.map((_, k) => [`props.t${k}.opacity`, fade(0.4 + k * 0.15)])) },
    script: [sfx(go[0], "whoosh", 0.3), sfx(go[1], "whoosh", 0.3)],
  });
}

// --- 3. toon check ----------------------------------------------------------------------------------
function check(): SceneDoc {
  const L = LEN[3];
  const c = cardProp(3, "toon check sees it", "the animation measured frame by frame, with the action to fix", 0.15, L);
  const body = scene(3, set(ruled()), {
    actors: [{ id: "biscuit", character: "dog", x: 200, y: GROUND, scale: 2.2, z: 1 }],
    props: [c.prop],
    tracks: c.tracks,
    script: [...idle("biscuit"), act({ at: 0.4, actor: "biscuit", action: "walkTo", x: 1250, clip: "trot", speed: 200 }), act({ at: 2.4, actor: "biscuit", action: "face", direction: "left" })],
  });
  // The shot's own report.
  const report = checkScene(compileScene(body, { characters }), { lints: false });
  const w = report.issues.find((i) => i.code === "walk-backward")!;
  const slides = report.issues.filter((i) => i.code === "foot-slide");
  const lines: [string, string?][] = [
    ["$ toon check dog.scene.json", "#9be89b"],
    [`warning walk-backward  ${w.from.toFixed(2)}–${w.to.toFixed(2)} s  ${w.path}`, C.sun],
    ["  biscuit faces away from where it walks"],
    ["  fix: turn it when the walk ends"],
    [`${slides.some((i) => i.severity === "error") ? "error" : "warning"} foot-slide ×${slides.length}: the paws slide`, C.coral],
    [`${report.counts.error} error(s), ${report.counts.warning} warning(s)`, "#b9b4e8"],
  ];
  return {
    ...body,
    props: [...(body.props ?? []), { id: "rep", art: code(lines, 820), x: 1040, y: 230, z: 120, parallax: 0, scale: 0 }, { id: "tag", art: chip("walking backwards!", C.coral, "#fff", 30), x: 700, y: 560, z: 60, parallax: 0, scale: 0 }],
    tracks: { ...body.tracks, "props.rep.scale": pop(3.4), "props.tag.scale": pop(2.8) },
    script: [...(body.script ?? []), sfx(2.8, "pop", 0.4), sfx(3.4, "sting", 0.35)],
  } as SceneDoc;
}

// --- 4. End card ------------------------------------------------------------------------------------
function end(): SceneDoc {
  const L = LEN[4];
  return scene(4, set(stage()), {
    actors: [{ id: "cat", character: "cat", x: 520, y: GROUND, scale: 1.6, z: 1 }, { id: "dog", character: "dog", x: 1400, y: GROUND, scale: 1.6, flip: true, z: 1 }],
    props: [
      { id: "logo", art: wordmark(170), x: W / 2, y: 260, z: 50, parallax: 0, scale: 0 },
      { id: "repo", art: chip(REPO), x: W / 2, y: 470, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: { "props.logo.scale": pop(0.2), "props.repo.scale": pop(0.8) },
    script: [...idle("cat", "dog"), play(0.9, "dog", "wag", { duration: 2 }), play(1.0, "cat", "wag", { duration: 2 }), sfx(0.2, "sting", 0.5),
      act({ at: L - 0.5, action: "transition", type: "fade", mode: "out", duration: 0.5, color: C.indigo })],
  }, { fadeOut: 1.2 });
}

// --- Build ------------------------------------------------------------------------------------------
mkdirSync(join(out, "chars"), { recursive: true });
for (const [id, doc] of Object.entries(characters)) writeFileSync(join(out, "chars", `${id}.toon.json`), JSON.stringify(doc));
const ids = ["title", "feet", "springs", "check", "end"];
const shots = [title(), feet(), springs(), check(), end()];
ids.forEach((id, i) => writeFileSync(join(out, `${id}.scene.json`), JSON.stringify(shots[i], null, 1)));
const seq: SequenceDoc = {
  format: "toon-sequence", version: 1, width: W, height: H, fps: FPS,
  scenes: Object.fromEntries(ids.map((id) => [id, `${id}.scene.json`])),
  shots: ids.map((id, i) => ({ scene: id, ...(i ? { transition: { type: "wipe", duration: 0.5, color: C.sun, direction: "right" } } : {}) })) as SequenceDoc["shots"],
};
const seqFile = join(out, "motion.sequence.json");
writeFileSync(seqFile, JSON.stringify(seq, null, 1));

const [mode = "preview", arg] = process.argv.slice(2);
if (mode === "preview") {
  const times = (arg ?? "1.5").split(",").map(Number);
  const ev = await loadEvaluable(seqFile);
  const raster = new Rasterizer({ width: 640, height: 360 });
  const files = times.map((t, i) => {
    const f = join(out, `p${i}.png`);
    writeFileSync(f, raster.png(frameSvg(ev.frameAtTime(t))));
    return f;
  });
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += 3) {
    const r = join(out, `row${i}.png`);
    execFileSync("magick", [...files.slice(i, i + 3), "+append", r]);
    rows.push(r);
  }
  execFileSync("magick", [...rows, "-append", join(out, "preview.png")]);
  console.log(join(out, "preview.png"), `(${TOTAL.toFixed(1)} s; shots start at ${START.map((s) => s.toFixed(1)).join(", ")})`);
} else {
  const target = join(dir, "motion.mp4");
  const r = await renderVideo(seqFile, { out: target, crf: 20, onProgress: (d, n) => process.stdout.write(`\r${d}/${n}`) });
  console.log(`\n${r.frames} frames (${r.duration.toFixed(2)} s) in ${r.elapsed.toFixed(1)} s → ${target}`);
}
