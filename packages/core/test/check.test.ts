import { beforeAll, describe, expect, it } from "vitest";
import { type CheckReport, type SceneDoc, type ToonDoc, actionSpans, checkScene, compileScene, formatCheckReport, validateScene } from "../src";
import { cartoonDocs } from "./face-clearance.helpers";

let kid: ToonDoc;
beforeAll(async () => {
  kid = (await cartoonDocs()).kid;
}, 60_000);

function scene(script: unknown[], extra: Partial<SceneDoc> = {}, actors: unknown[] = [{ id: "ana", character: "kid", x: 900, y: 900 }]): SceneDoc {
  return {
    format: "toon-scene",
    version: 1,
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 3,
    characters: { kid: "kid.toon.json" },
    actors,
    props: [{ id: "cup", art: "<circle r='12' fill='#c33'/>", x: 1500, y: 880 }],
    script: [{ at: 0, actor: "ana", action: "play", clip: "idle", loop: true }, ...script],
    ...extra,
  } as SceneDoc;
}
const run = (doc: SceneDoc, opts = {}): CheckReport => checkScene(compileScene(doc, { characters: { kid } }), { every: 2, ...opts });
const codes = (r: CheckReport) => r.issues.filter((i) => i.severity !== "hint").map((i) => i.code);

describe("checkScene: automatic checks", () => {
  it("a walk stride-matched by walkTo keeps the planted feet in place", () => {
    const r = run(scene([{ at: 0.3, actor: "ana", action: "walkTo", x: 1300 }]), { every: 1 });
    expect(codes(r).filter((c) => c === "foot-slide" || c === "reach-miss")).toEqual([]);
  });

  it("moving a standing actor with `set` skates its feet: foot-slide, at the set", () => {
    const r = run(scene([{ at: 0.5, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1, ease: "linear" }]), { every: 1 });
    const slide = r.issues.find((i) => i.code === "foot-slide");
    expect(slide).toBeDefined();
    expect(slide!.severity).toBe("error");
    expect(slide!.path).toBe("script[1]");
    expect(slide!.from).toBeGreaterThanOrEqual(0.45);
    expect(slide!.to).toBeLessThanOrEqual(1.6);
    expect(r.ok).toBe(false);
    // The same move, ignored for this actor and span, passes.
    const ok = run(scene([{ at: 0.5, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1, ease: "linear" }], { checks: { ignore: [{ code: "foot-slide", actor: "ana", from: 0, to: 2 }] } } as never), { every: 1 });
    expect(codes(ok)).not.toContain("foot-slide");
  });

  it("a jump is not a slide: in the air no foot is planted, whatever the legs do", () => {
    const jump = (rise: number) => run(scene([
      { at: 1, actor: "ana", action: "set", channel: "x", value: 1200, duration: 0.6, ease: "linear" },
      { at: 1, actor: "ana", action: "set", channel: "y", value: 900 - rise, duration: 0.3, ease: "sineOut" },
      { at: 1.3, actor: "ana", action: "set", channel: "y", value: 900, duration: 0.3, ease: "sineIn" },
    ]), { every: 1 });
    expect(codes(jump(200))).not.toContain("foot-slide");
    // (Hardly off the floor, it still skates — and so it does sliding on after it lands.)
    expect(codes(jump(2))).toContain("foot-slide");
    const on = run(scene([
      { at: 1, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1.2, ease: "linear" },
      { at: 1, actor: "ana", action: "set", channel: "y", value: 700, duration: 0.3, ease: "sineOut" },
      { at: 1.3, actor: "ana", action: "set", channel: "y", value: 900, duration: 0.3, ease: "sineIn" },
    ]), { every: 1 }).issues.find((i) => i.code === "foot-slide");
    expect(on!.from).toBeGreaterThanOrEqual(1.55);
  });

  it("squashing on the spot, however far from the scene's edge, is not a slide", () => {
    const r = run(scene([
      { at: 1, actor: "ana", action: "set", channel: "scale", value: [1.2, 0.8], duration: 0.15, ease: "easeIn" },
      { at: 1.15, actor: "ana", action: "set", channel: "scale", value: [1, 1], duration: 0.2, ease: "easeOut" },
    ], {}, [{ id: "ana", character: "kid", x: 1700, y: 900, scale: [1, 1] }]), { every: 1 });
    expect(codes(r)).not.toContain("foot-slide");
  });

  it("feet that are not drawn do not slide", () => {
    const legs = kid.parts.filter((p) => /leg|foot|shoe/i.test(p.id));
    expect(legs.length).toBeGreaterThan(0);
    const shell = { ...kid, controls: { ...kid.controls, tuck: { type: "pose", default: "out", poses: { out: {}, in: Object.fromEntries(kid.parts.map((p) => [`parts.${p.id}.opacity`, -1])) } } } } as unknown as ToonDoc;
    const slide = (tuck: string) => checkScene(compileScene(scene([
      { at: 0, actor: "ana", action: "pose", control: "tuck", value: tuck, duration: 0 },
      { at: 0.5, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1, ease: "linear" },
    ]), { characters: { kid: shell } }), { every: 1 });
    expect(codes(slide("in"))).not.toContain("foot-slide");
    expect(codes(slide("out"))).toContain("foot-slide");
  });

  it("a reach whose target is out of the arm's length stops short: reach-miss", () => {
    const r = run(scene([{ at: 0.5, actor: "ana", action: "reach", chain: "handF", target: [1700, 300] }]));
    const miss = r.issues.find((i) => i.code === "reach-miss");
    expect(miss?.path).toBe("script[1]");
    expect(miss?.message).toMatch(/out of the limb's reach/);
    expect(miss!.measured!).toBeGreaterThan(100);
  });

  it("a reach within the arm's length arrives", () => {
    const doc = scene([]);
    const sc = compileScene(doc, { characters: { kid } });
    // A point just in front of the shoulder, inside the arm's length.
    const a = sc.actors[0];
    const ik = a.rig.ik.find((k) => k.id === "handF")!;
    const target = [900 + ik.restTarget[0] * (a.def.scale as number ?? 1) + 20, 900 + ik.restTarget[1] - 40];
    const r = run(scene([{ at: 0.5, actor: "ana", action: "reach", chain: "handF", target }]));
    expect(codes(r)).not.toContain("reach-miss");
  });

  it("looking at something behind one's back: look-behind (only when the actor faces a side)", () => {
    const r = run(scene([
      { at: 0, actor: "ana", action: "walkTo", x: 1000, duration: 0.4 },
      { at: 0.6, actor: "ana", action: "lookAt", target: [200, 700] },
    ]));
    expect(codes(r)).toContain("look-behind");
    const ok = run(scene([
      { at: 0, actor: "ana", action: "walkTo", x: 1000, duration: 0.4 },
      { at: 0.6, actor: "ana", action: "lookAt", target: [1700, 700] },
    ]));
    expect(codes(ok)).not.toContain("look-behind");
  });

  it("a speaker whose head is out of the frame: speaker-off-frame, at the say", () => {
    const r = run(scene([{ at: 0.5, actor: "ana", action: "say", text: "I am not in the picture at all", duration: 1.5 }], {}, [{ id: "ana", character: "kid", x: 2600, y: 900 }]));
    const off = r.issues.find((i) => i.code === "speaker-off-frame");
    expect(off?.path).toBe("script[1]");
    const ok = run(scene([{ at: 0.5, actor: "ana", action: "say", text: "Here I am", duration: 1.5 }]));
    expect(codes(ok)).not.toContain("speaker-off-frame");
  });
});

describe("checkScene: expectations (checks.expect)", () => {
  const base = [
    { at: 0.2, id: "walk", actor: "ana", action: "walkTo", x: 1400, duration: 1.2 },
    { at: 1.6, id: "line", actor: "ana", action: "say", text: "Got it", duration: 0.8 },
    { at: 1.5, id: "take", actor: "ana", action: "grab", prop: "cup", anchor: "hand" },
  ];
  it("verifies predicates over spans and actions, and reports where they fail", () => {
    const doc = scene(base, {
      duration: 3,
      checks: {
        expect: [
          { id: "arrives", that: "at", subject: "ana", x: 1400, when: { after: "walk" } },
          { id: "moves", that: "moving", subject: "ana", when: { from: 0.6, to: 1.1 } },
          { id: "holds", that: "holding", subject: "ana", object: "cup", when: { during: "line" } },
          { id: "cup in hand", that: "contact", subject: "ana.hand", object: "cup", when: { during: "line" } },
          { id: "in shot", that: "inFrame", subject: "ana" },
          { id: "faces cup", that: "facing", subject: "ana", object: [1900, 800], when: { at: 1.0 } },
          { id: "talks", that: "speaking", subject: "ana", when: { at: 1.9 } },
          { id: "walks first", that: "order", first: "walk", relation: "before", second: "line" },
          { id: "never", that: "at", subject: "ana", x: 100, mode: "sometime", severity: "warning" },
        ],
      },
    } as never);
    const r = run(doc);
    const by = Object.fromEntries(r.expectations.map((e) => [e.id, e]));
    for (const id of ["arrives", "moves", "holds", "cup in hand", "in shot", "faces cup", "talks", "walks first"]) expect(by[id].pass, `${id}: ${by[id].message}`).toBe(true);
    expect(by.never.pass).toBe(false);
    expect(by.never.severity).toBe("warning");
    expect(by.never.message).toMatch(/fails over/);
    // A failed warning does not make the report fail.
    expect(r.ok).toBe(codes(r).every((c) => c !== "foot-slide") && !r.issues.some((i) => i.severity === "error"));
  });

  it("a failing error expectation fails the report, naming the failing frames", () => {
    const r = run(scene(base, { checks: { expect: [{ that: "contact", subject: "ana.hand", object: "cup", when: { before: "take" } }] } } as never));
    const e = r.expectations[0];
    expect(e.pass).toBe(false);
    expect(e.path).toBe("checks.expect[0]");
    expect(e.failing?.length).toBeGreaterThan(0);
    expect(e.measured).toBeGreaterThan(50);
    expect(r.ok).toBe(false);
  });

  it("order uses Allen's relations on the actions' spans", () => {
    const doc = scene(base);
    const spans = actionSpans(compileScene(doc, { characters: { kid } }));
    expect(spans[1].id).toBe("walk");
    expect(spans[1].end).toBeCloseTo(1.4, 1);
    expect(spans[2].end).toBeCloseTo(2.4, 2);
    const r = run(scene(base, { checks: { expect: [
      { that: "order", first: "line", relation: "during", second: "take" },
      { that: "order", first: "walk", relation: "overlaps", second: "line" },
    ] } } as never));
    expect(r.expectations.map((e) => e.pass)).toEqual([true, false]);
  });

  it("validateScene reports duplicate ids and unknown references in checks", () => {
    const doc = scene([...base, { at: 2, id: "walk", actor: "ana", action: "face", direction: "left" }], { checks: { expect: [
      { that: "contact", subject: "ana.elbowz", object: "cup" },
      { that: "at", subject: "bob", x: 1 },
      { that: "holding", subject: "ana", when: { during: "nope" } },
    ] } } as never);
    const v = validateScene(doc, { characters: { kid } });
    const msgs = v.issues.map((i) => `${i.path}: ${i.message}`).join("\n");
    expect(msgs).toMatch(/script\[4\]\.id: action id "walk"/);
    expect(msgs).toMatch(/checks\.expect\[0\]\.subject: "ana\.elbowz": ana has no anchor "elbowz"/);
    expect(msgs).toMatch(/checks\.expect\[1\]\.subject: "bob"/);
    expect(msgs).toMatch(/checks\.expect\[2\]: "holding" needs an `object`/);
    expect(msgs).toMatch(/checks\.expect\[2\]\.when\.during: no action "nope"/);
    expect(v.ok).toBe(false);
  });
});

describe("checkScene: lints and the text report", () => {
  it("a linear set starts and stops dead (hints), and the report reads", () => {
    const r = run(scene([{ at: 0.5, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1, ease: "linear" }]), { every: 1, ignore: ["foot-slide"] });
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["abrupt-start", "abrupt-stop"]));
    expect(r.issues.every((i) => i.severity === "hint")).toBe(true);
    expect(r.ok).toBe(true);
    const text = formatCheckReport(r);
    expect(text).toMatch(/hint\s+abrupt-start/);
    expect(text).toMatch(/^ok: 0 error/m);
    expect(run(scene([{ at: 0.5, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1, ease: "linear" }]), { lints: false, ignore: ["foot-slide"] }).issues).toEqual([]);
  });

  it("is deterministic", () => {
    const doc = scene([{ at: 0.3, actor: "ana", action: "walkTo", x: 1300 }]);
    expect(JSON.stringify(run(doc))).toBe(JSON.stringify(run(doc)));
  });
});

describe("contactSheet", () => {
  it("lays out labelled tiles with face crops and asks yes/no questions about the acting", async () => {
    const { contactSheet } = await import("../src");
    const doc = scene([
      { at: 0.3, actor: "ana", action: "say", text: "Look at me", duration: 1 },
      { at: 1.6, actor: "ana", action: "play", clip: "wave", duration: 1 },
      { at: 1.5, actor: "ana", action: "pose", control: "emotion", value: "joy" },
    ]);
    const sheet = contactSheet(compileScene(doc, { characters: { kid } }), { count: 4, cols: 2, tileWidth: 320 });
    expect(sheet.tiles).toHaveLength(4);
    expect(sheet.width).toBe(2 * 320 + 3 * 12);
    expect(sheet.tiles.some((t) => t.line?.text === "Look at me")).toBe(true);
    expect(sheet.tiles.every((t) => t.faces.includes("ana"))).toBe(true);
    // Every tile's ids are its own (no clash between the frames composited into one document).
    const ids = [...sheet.svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    const aspects = sheet.rubric.map((q) => q.aspect);
    expect(aspects).toEqual(expect.arrayContaining(["acting", "expression", "staging", "appeal"]));
    expect(sheet.rubric.find((q) => q.aspect === "acting")!.question).toMatch(/Look at me/);
    expect(sheet.instructions).toMatch(/Do not judge contact/);
  });
});
