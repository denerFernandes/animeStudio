/**
 * The outline of the cartoon characters, on their pixels: whatever the pose and the view, the
 * silhouette is inked all round and two materials (the shirt and the trousers, the hair and the
 * face) never touch without a line between them. Each case is a pose the line went missing in.
 */
import { compileScene, evaluateScene, nodeToString, type RenderNode, type SceneDoc } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";
import { describe, expect, it } from "vitest";
import { Rasterizer } from "../src/raster";

const W = 520;
const H = 640;
const raster = new Rasterizer({ width: W, height: H, fonts: [] });

// (`HAIR_IN`: the inner side of hair that hangs behind the face.)
const SKIN = "#e8b08a", HAIR = "#c8803c", HAIR_IN = "#905c2b", TOP = "#d86a5a", BOTTOM = "#7a9fd0", INK = "#1f1b2e";
const base = { skin: SKIN, hairColor: HAIR, topColor: TOP, bottomColor: BOTTOM, shoeColor: "#8fbf6f" };
const LOOKS: Record<string, CartoonLook> = {
  shirt: { ...base, name: "shirt", build: "man", top: "shirt", bottom: "pants", hair: "bowl", shoes: "dress" } as CartoonLook,
  shorts: { ...base, name: "shorts", build: "man", top: "tee", bottom: "shorts", hair: "spiky", shoes: "sneakers" } as CartoonLook,
  long: { ...base, name: "long", build: "woman", female: true, top: "tee", bottom: "pants", hair: "long", shoes: "sneakers" } as CartoonLook,
  locks: { ...base, name: "locks", build: "woman", female: true, top: "tee", bottom: "pants", hair: "animeLong", shoes: "sneakers" } as CartoonLook,
  heavy: { ...base, name: "heavy", build: "big", heavy: 1, top: "tee", bottom: "pants", hair: "sidePart", shoes: "sneakers" } as CartoonLook,
  anime: { ...base, name: "anime", build: "man", top: "tee", bottom: "pants", hair: "spiky", shoes: "sneakers" } as CartoonLook,
  animeHeavy: { ...base, name: "animeHeavy", build: "big", heavy: 1, top: "tee", bottom: "pants", hair: "spiky", shoes: "sneakers" } as CartoonLook,
};
/** The drawing style of a look (default: the cartoon's). */
const styleOf = (look: string) => (look.startsWith("anime") ? { style: "anime" as const } : {});

/** The actor alone (no ground shadow) at a time of a clip, in a view: its pixels — of all of it, or of the parts `only` names. */
function pixels(look: string, clip: string, view: string, t: number, only?: RegExp): Buffer {
  const scene: SceneDoc = {
    format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration: 3,
    characters: { [look]: "x" },
    actors: [{ id: "a", character: look, x: W / 2, y: H - 100 }],
    script: [
      { at: 0, actor: "a", action: "play", clip, loop: true, fadeIn: 0 },
      { at: 0, actor: "a", action: "pose", control: "view", value: view, duration: 0 },
    ],
  };
  const actor = evaluateScene(compileScene(scene, { characters: { [look]: docs[look] } }), t).nodes[0] as RenderNode & { children: RenderNode[] };
  const drawn = { ...actor, children: actor.children.filter((c) => !/shadow/.test(c.key ?? "") && (!only || only.test((c.key ?? "").replace(/^a-/, "")))) } as RenderNode;
  return raster.rgba(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${nodeToString(drawn)}</svg>`);
}
const docs = Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look, styleOf(id))]));

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The longest stretch (px) of the silhouette with no ink on it, and of two materials touching with none between. */
function bare(px: Buffer, pairs: [string, string][]): { silhouette: number; between: number } {
  const n = W * H, solid = new Uint8Array(n), ink = new Uint8Array(n);
  const [ir, ig, ib] = rgb(INK);
  const away = (c: number, r: number, g: number, b: number) => Math.hypot(px[c * 4] - r, px[c * 4 + 1] - g, px[c * 4 + 2] - b);
  for (let c = 0; c < n; c++) {
    solid[c] = px[c * 4 + 3] > 128 ? 1 : 0;
    // (Half covered by a line, or by its edge.)
    ink[c] = px[c * 4 + 3] > 60 && away(c, ir, ig, ib) < 95 ? 1 : 0;
  }
  const around = (c: number, test: (q: number) => boolean) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (test(c + j * W + i)) return true;
    return false;
  };
  /** The longest group of flagged pixels, each within 2 px of the next. */
  const longest = (flag: Uint8Array) => {
    let best = 0;
    for (let c = 0; c < n; c++) {
      if (!flag[c]) continue;
      const stack = [c];
      let x0 = W, x1 = 0, y0 = H, y1 = 0;
      flag[c] = 0;
      while (stack.length) {
        const p = stack.pop()!, x = p % W, y = Math.floor(p / W);
        [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (flag[p + j * W + i]) { flag[p + j * W + i] = 0; stack.push(p + j * W + i); }
      }
      best = Math.max(best, Math.hypot(x1 - x0, y1 - y0));
    }
    return best;
  };
  const inside = (f: (c: number) => boolean) => {
    const out = new Uint8Array(n);
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) if (f(y * W + x)) out[y * W + x] = 1;
    return out;
  };
  const silhouette = longest(inside((c) => !!solid[c] && (!solid[c - 1] || !solid[c + 1] || !solid[c - W] || !solid[c + W]) && !around(c, (q) => !!ink[q])));
  let between = 0;
  for (const [a, b] of pairs) {
    const [p, q] = [rgb(a), rgb(b)];
    const is = (c: number, v: number[]) => px[c * 4 + 3] > 200 && away(c, v[0], v[1], v[2]) < 12;
    between = Math.max(between, longest(inside((c) => is(c, p) && (around(c, (o) => is(o, q)) || is(c + 2, q) || is(c - 2, q) || is(c + 2 * W, q) || is(c - 2 * W, q)))));
  }
  return { silhouette, between };
}

/** look, clip, view, time. */
const CASES: [string, string, string, number][] = [
  // A thigh raised over the shirt; the waist, both sides of it.
  ["shirt", "sneak", "q24", 0.46], ["shirt", "scaredRun", "half", 0.46], ["shirt", "knocked", "half", 0.13], ["shirt", "down", "front", 0.13],
  ["shirt", "idle", "front", 0.2], ["shirt", "idle", "q24", 0.2], ["shirt", "walk", "profile", 0.3], ["shirt", "idle", "back", 0.2],
  ["shorts", "run", "q64", 0.13], ["shorts", "sneak", "q24", 0.46], ["shorts", "idle", "q24", 0.3], ["shorts", "walk", "q112", 0.4],
  // A sleeve in front of the chest, a hand bent at the wrist.
  ["shorts", "wave", "front", 0.4], ["shirt", "think", "front", 0.46], ["shorts", "walk", "side", 0.3], ["shorts", "texting", "half", 0.4],
  // The chin in front of the hair.
  ["long", "idle", "front", 0.2], ["long", "idle", "half", 0.2], ["long", "walk", "q24", 0.4], ["long", "idle", "profile", 0.2],
  // Long hair on the back, over the shoulders.
  ["long", "idle", "side", 0.2], ["long", "walk", "q112", 0.4], ["long", "walk", "away", 0.3], ["long", "dance", "back", 0.4],
  // The collar under long hair while the body leans under the head, and turned to the side.
  ["long", "teeter", "q64", 0.15], ["long", "jump", "side", 0.9], ["long", "punch", "q50", 0.45], ["long", "sneak", "q77", 0.45], ["locks", "jump", "q64", 0.15], ["locks", "sneak", "side", 0.45],
  // The sleeves and the hem of a shirt curved along the spine; the body squeezed as it turns round.
  ["long", "dodge", "half", 0.15], ["shorts", "dodge", "half", 0.15], ["long", "turn", "front", 0.15], ["long", "turn", "q64", 0.15],
  // The fringe's line, down to the head's outline.
  ["shorts", "punch", "half", 0.45], ["shorts", "teeter", "half", 0.15], ["shorts", "jump", "q24", 0.15],
  ["heavy", "idle", "front", 0.2], ["heavy", "walk", "q24", 0.4], ["heavy", "sneak", "q24", 0.46], ["heavy", "walk", "back", 0.4],
  // The heel of the hand over the sleeve or the body that hides its own forearm.
  ["heavy", "phone", "away", 0.45], ["heavy", "phone", "q158", 0.15], ["heavy", "phone", "q112", 0.15], ["heavy", "cue", "back", 0.9],
  ["heavy", "read", "q24", 0.45], ["heavy", "textingTwo", "profile", 0.45], ["heavy", "sneak", "q64", 0.15], ["heavy", "laugh", "front", 0.9],
  // Thick shoulders sloping up to the neck: the far sleeve's own line, its hem; a body leaning under them.
  ["animeHeavy", "idle", "front", 0.15], ["animeHeavy", "idle", "away", 0.15], ["animeHeavy", "wave", "away", 0.15], ["animeHeavy", "shrug", "front", 0.45], ["animeHeavy", "shrug", "q158", 0.45],
  ["animeHeavy", "cue", "away", 0.15], ["animeHeavy", "roll", "away", 0.15], ["animeHeavy", "point", "q50", 0.45], ["animeHeavy", "dribble", "q64", 0.15], ["animeHeavy", "teeter", "half", 0.15],
  ["animeHeavy", "phone", "profile", 0.45], ["animeHeavy", "phone", "q50", 0.45], ["heavy", "shrug", "back", 0.45], ["anime", "idle", "front", 0.15], ["anime", "walk", "half", 0.45], ["anime", "point", "q24", 0.45],
];

describe("the outline of a cartoon character", () => {
  for (const look of Object.keys(LOOKS))
    it(`${look}: is closed, with a line between two materials`, () => {
      const open = CASES.filter(([l]) => l === look).flatMap(([l, clip, view, t]) => {
        // (The shine on the anime hair is nearly the skin's colour.)
        const pairs: [string, string][] = [[TOP, BOTTOM], [BOTTOM, SKIN], [TOP, SKIN], [HAIR, TOP], ...(l === "locks" ? [] : [[HAIR, SKIN] as [string, string]])];
        const got = bare(pixels(l, clip, view, t), pairs);
        return got.silhouette > 4 || got.between > 4 ? [`${clip} ${view} ${t}: silhouette ${got.silhouette.toFixed(1)}, between ${got.between.toFixed(1)}`] : [];
      });
      expect(open).toEqual([]);
    });
});

const near = (px: Buffer, c: number, hex: string) => {
  const [r, g, b] = rgb(hex);
  return px[c * 4 + 3] > 250 && Math.hypot(px[c * 4] - r, px[c * 4 + 1] - g, px[c * 4 + 2] - b) < 12;
};

describe("the shoulders of an anime character", () => {
  // The volume that hides the arms behind the torso, lower than its drawing, let bits of the sleeve's
  // line and of a forearm out on the shirt all along the shoulders.
  /** Small groups of the arms' ink that touch no other ink: [x, y, length]. */
  const loose = (look: string, clip: string, view: string, t: number) => {
    const n = W * H, [r, g, b] = rgb(INK), out: number[][] = [];
    const ink = (px: Buffer) => Uint8Array.from({ length: n }, (_, c) => (px[c * 4 + 3] > 60 && Math.hypot(px[c * 4] - r, px[c * 4 + 1] - g, px[c * 4 + 2] - b) < 75 ? 1 : 0));
    const all = ink(pixels(look, clip, view, t)), body = ink(pixels(look, clip, view, t, /^(?!arms$|armsB$|shoulderB$)/));
    for (let c = 0; c < n; c++) {
      if (!all[c]) continue;
      const stack = [c];
      let x0 = W, x1 = 0, y0 = H, y1 = 0, cells = 0, own = 0;
      all[c] = 0;
      while (stack.length) {
        const p = stack.pop()!, x = p % W, y = Math.floor(p / W);
        cells++;
        if (!body[p]) own++;
        [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (all[p + j * W + i]) { all[p + j * W + i] = 0; stack.push(p + j * W + i); }
      }
      const l = Math.hypot(x1 - x0, y1 - y0);
      if (cells >= 4 && l < 26 && own / cells > 0.6) out.push([(x0 + x1) / 2, (y0 + y1) / 2, l]);
    }
    return out;
  };
  it("have no loose bits of the arms' lines on them", () => {
    const cases: [string, string, string, number][] = [
      ["anime", "idle", "front", 0.15], ["anime", "walk", "front", 0.15], ["anime", "read", "front", 0.15], ["anime", "think", "q158", 0.15], ["anime", "wave", "half", 0.45],
      ["animeHeavy", "idle", "front", 0.15], ["animeHeavy", "read", "front", 0.15], ["animeHeavy", "think", "front", 0.15], ["animeHeavy", "wave", "half", 0.45], ["animeHeavy", "walk", "side", 0.15],
      ["animeHeavy", "phone", "away", 0.15], ["animeHeavy", "phone", "away", 0.45], ["animeHeavy", "phone", "q158", 0.15], ["animeHeavy", "phone", "back", 0.45], ["animeHeavy", "phone", "front", 0.45],
    ];
    expect(cases.flatMap((c) => loose(...c).map(([x, y, l]) => `${c.join(" ")}: ${l.toFixed(0)} px at ${x},${y}`))).toEqual([]);
  });
});

describe("a bare wrist", () => {
  // The skin runs on from the forearm into the hand: a line across the wrist would part the two.
  const joined = (look: string, clip: string, view: string, t: number) => {
    const all = pixels(look, clip, view, t, /^(arms|handF|wristF)$/), arm = pixels(look, clip, view, t, /^arms$/), n = W * H, seen = new Uint8Array(n);
    let best = 0;
    for (let c = 0; c < n; c++) {
      if (seen[c] || !near(all, c, SKIN)) continue;
      const stack = [c];
      let hand = 0, fore = 0;
      seen[c] = 1;
      while (stack.length) {
        const p = stack.pop()!;
        if (near(arm, p, SKIN)) fore++;
        else if (arm[p * 4 + 3] < 10) hand++;
        for (const q of [p - 1, p + 1, p - W, p + W]) if (!seen[q] && near(all, q, SKIN)) { seen[q] = 1; stack.push(q); }
      }
      best = Math.max(best, Math.min(hand, fore));
    }
    return best;
  };
  it("has no line across it, straight or bent", () => {
    const cases: [string, string, string, number][] = ["heavy", "shorts", "long"].flatMap((look) => [
      [look, "idle", "front", 0.2], [look, "wave", "front", 0.4], [look, "texting", "half", 0.4], [look, "sneak", "q64", 0.45], [look, "drink", "q24", 0.9], [look, "phone", "side", 0.45],
    ] as [string, string, string, number][]);
    expect(cases.map((c) => [...c, joined(...c)] as const).filter((c) => c[4] < 60)).toEqual([]);
  });
});

describe("long hair and the arms", () => {
  // Where an arm crosses the hair, which of the two shows. (An arm was drawn over the hair with the
  // other under it, seen from behind.)
  const ARMS = { near: /^(arms|handF|wristF)$/, far: /^(armsB|handB|wristB)$/ };
  const shows = (look: string, clip: string, view: string, t: number) => {
    const all = pixels(look, clip, view, t), hair = pixels(look, clip, view, t, /^hair(Back|Front)/);
    return Object.entries(ARMS).map(([arm, parts]) => {
      const a = pixels(look, clip, view, t, parts);
      let over = 0, under = 0;
      for (let c = 0; c < W * H; c++) {
        if (!(near(hair, c, HAIR) || near(hair, c, HAIR_IN)) || !(near(a, c, SKIN) || near(a, c, TOP))) continue;
        if (near(all, c, HAIR) || near(all, c, HAIR_IN)) under++;
        else if (near(all, c, SKIN) || near(all, c, TOP)) over++;
      }
      return { arm, over, under };
    });
  };
  const CLIPS: [string, number][] = [["idle", 0.2], ["walk", 0.45], ["wave", 0.45], ["dance", 0.45], ["punch", 0.45], ["jump", 0.9]];
  for (const look of ["long", "locks"]) {
    it(`${look}: seen from behind both arms are under the hair, seen from the front both over it`, () => {
      const wrong: string[] = [];
      let crossings = 0;
      for (const [clip, t] of CLIPS) for (const [view, behind] of [["back", true], ["away", true], ["front", false], ["q24", false]] as const) for (const { arm, over, under } of shows(look, clip, view, t)) {
        if (over + under > 40) crossings++;
        if ((behind ? over : under) > 8) wrong.push(`${clip} ${view} ${arm} arm: over ${over}, under ${under}`);
      }
      expect(wrong).toEqual([]);
      expect(crossings).toBeGreaterThan(36);
    });
  }
});

describe("the face under long hair", () => {
  it("keeps its round jaw as it turns (the hair cut the cheek off with a straight line)", () => {
    // The face's own colour below the mouth, against the head drawn alone: the hair falls behind the
    // shoulders, and only the lock by the side of the face lies over the back of the jaw as it turns.
    const covered = (view: string) => {
      const all = pixels("long", "idle", view, 0.2), head = pixels("long", "idle", view, 0.2, /^(head|jaw)[A-Z]?$/), hair = pixels("long", "idle", view, 0.2, /^hairFront/);
      let y0 = H, y1 = 0;
      for (let c = 0; c < W * H; c++) if (near(head, c, SKIN)) { const y = Math.floor(c / W); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      let jaw = 0, under = 0;
      for (let c = Math.round(y0 + (y1 - y0) * 0.68) * W; c < W * H; c++) if (near(head, c, SKIN)) { jaw++; if (hair[c * 4 + 3] > 128 && !near(all, c, SKIN)) under++; }
      return under / jaw;
    };
    const most: [string, number][] = [["front", 0.01], ["half", 0.03], ["q24", 0.07], ["profile", 0.15], ["q50", 0.26]];
    expect(most.flatMap(([view, max]) => (covered(view) > max ? [`${view}: ${(covered(view) * 100).toFixed(1)} % of the jaw under the hair`] : []))).toEqual([]);
  });
});
