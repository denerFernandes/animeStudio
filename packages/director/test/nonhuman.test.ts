import { describe, expect, it } from "vitest";
import { compileSequence, evaluateSequence, frameToSVG } from "@anime-studio/core";
import { animalCharacter, animalInfo, animalSpeed, birdCharacter, clipSpeed, critterInfo, livingPropCharacter } from "@anime-studio/kit";
import { direct, type Kit, type Line, type Staging } from "../src";

const dog = animalCharacter({ name: "Biscuit", species: "dog", color: "#c98a4a", collar: "#d94f3d" });
const bird = birdCharacter({ name: "Tweet", kind: "songbird", color: "#4f8fd8" });
const pot = livingPropCharacter({ name: "Earl", kind: "teapot", color: "#e07a5f" });

const kit: Kit = {
  characters: { dog, bird, pot },
  cast: {
    dog: { name: "Biscuit", scale: 1, rig: animalInfo(dog), speed: { walk: animalSpeed(dog).walk, run: animalSpeed(dog).run } },
    bird: { name: "Tweet", scale: 1, rig: critterInfo(bird), speed: { walk: clipSpeed(bird, "walk"), run: clipSpeed(bird, "run") } },
    pot: { name: "Earl", scale: 1, rig: critterInfo(pot), speed: { walk: clipSpeed(pot, "walk"), run: clipSpeed(pot, "run") } },
  },
  sets: { yard: { layers: [{ id: "bg", art: "<rect width='1920' height='1080' fill='#eee'/>" }], ground: { near: 900 }, marks: { gate: { x: 1500 } } } },
  props: {},
  width: 1920,
  height: 1080,
};
const lines: Line[] = [
  { i: 0, s: 0.2, e: 1.4, text: "Woof! Hello!", speaker: "Biscuit" },
  { i: 1, s: 1.8, e: 3.0, text: "Tweet tweet.", speaker: "Tweet" },
  { i: 2, s: 3.4, e: 4.6, text: "Tea, anyone?", speaker: "Earl" },
];

describe("non-human cast in the director", () => {
  it("stages an animal, a bird and a living prop: lines with lip sync, emotions, a walk and a gesture", () => {
    const staging: Staging = {
      blocks: [{
        id: "yard", set: "yard", from: 0, to: 2,
        cast: [{ id: "dog", emotion: "happy" }, { id: "bird" }, { id: "pot" }],
        beats: [
          { line: 0, do: "walk", who: "dog", to: "gate", until: { line: 0, end: true } },
          { line: 2, do: "wave", who: "pot" },
        ],
      }],
    };
    const out = direct(staging, lines, kit);
    expect(Object.keys(out.scenes)).toEqual(["yard"]);
    const seq = compileSequence(out.sequence, { scenes: { yard: { doc: out.scenes.yard, assets: { characters: kit.characters } } } });
    for (const t of [0.8, 2.4, 4]) expect(frameToSVG(evaluateSequence(seq, t)).length).toBeGreaterThan(2000);
  });
});
