import { describe, expect, it } from "vitest";
import { JAPANESE_VISEMES, PRESTON_TO_JAPANESE, cuesFromJapanese, japaneseMorae, kanaToRomaji } from "../src";

describe("Japanese lip sync", () => {
  it("reads hiragana and katakana as romaji", () => {
    expect(kanaToRomaji("こんにちは")).toBe("konnichiha");
    expect(kanaToRomaji("きゃく")).toBe("kyaku");
    expect(kanaToRomaji("しゃしん")).toBe("shashin");
    expect(kanaToRomaji("きって")).toBe("kitte");
    expect(kanaToRomaji("ラーメン")).toBe("raamen");
    expect(kanaToRomaji("abc!")).toBe("abc!");
  });

  it("splits text into morae: vowels, moraic n, closures, held stops, rests", () => {
    expect(japaneseMorae("sakura").map((m) => m.mouth)).toEqual(["a", "u", "a"]);
    expect(japaneseMorae("konnichiwa").map((m) => m.mouth)).toEqual(["o", "n", "i", "i", "a"]);
    expect(japaneseMorae("mama").every((m) => m.close)).toBe(true);
    expect(japaneseMorae("kitte").map((m) => m.mouth)).toEqual(["i", "rest", "e"]);
    expect(japaneseMorae("Tōkyō").map((m) => m.mouth)).toEqual(["o", "o", "o", "o"]);
    const pause = japaneseMorae("hai. iie");
    expect(pause.find((m) => m.mouth === "rest")?.weight).toBe(1.6);
    // Kana and romaji give the same morae.
    expect(japaneseMorae("さくら")).toEqual(japaneseMorae("sakura"));
  });

  it("spreads cues over the duration on the vowel visemes, closing for m/b/p and resting at the end", () => {
    const cues = cuesFromJapanese("arigatou", { start: 1, duration: 1 });
    expect(cues[0].start).toBe(1);
    expect(cues.map((c) => c.value)).toEqual(["D", "B", "D", "E", "F", "X"]);
    expect(cues[cues.length - 2].end).toBeCloseTo(2, 6);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeCloseTo(cues[i - 1].end, 9);
    const m = cuesFromJapanese("ame");
    expect(m.map((c) => c.value)).toEqual(["D", "A", "C", "X"]);
    // Without a duration: about 7.5 morae a second.
    expect(cuesFromJapanese("sakura")[2].end).toBeCloseTo(0.4, 6);
    // Equal neighbours merge.
    expect(cuesFromJapanese("aa").map((c) => c.value)).toEqual(["D", "X"]);
  });

  it("maps the mouths onto the viseme letters both ways", () => {
    expect(JAPANESE_VISEMES.a).toBe("D");
    for (const [mouth, v] of Object.entries(JAPANESE_VISEMES)) expect(PRESTON_TO_JAPANESE[v]).toBe(mouth);
    expect(PRESTON_TO_JAPANESE.G).toBe("u");
  });
});
