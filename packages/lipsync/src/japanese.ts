/**
 * Japanese lip sync: anime mouths flap on the five vowels and n. The kit draws the Preston Blair
 * letters as those shapes on an anime face (`cartoonCharacter(look, { style: "anime" })`, or
 * `visemes: "japanese"`), so cues from any source — Rhubarb, TTS timestamps, `cuesFromText` — drive
 * it unchanged; `cuesFromJapanese` turns romaji or kana into vowel cues directly.
 */
import type { MouthCue, Viseme } from "@anime-studio/core";

/** A Japanese mouth shape: a vowel, `n`, the lips `closed` (m, b, p) or at `rest`. */
export type JapaneseMouth = "a" | "i" | "u" | "e" | "o" | "n" | "closed" | "rest";

/** The viseme letter each Japanese mouth is drawn on. */
export const JAPANESE_VISEMES: Record<JapaneseMouth, Viseme> = { a: "D", i: "B", u: "F", e: "C", o: "E", n: "H", closed: "A", rest: "X" };

/**
 * What a Preston Blair viseme shows on a Japanese mouth set: `A` closed, `B` i, `C` e, `D` a, `E` o,
 * `F` and `G` u (Japanese has no f/v: fu), `H` n, `X` rest.
 */
export const PRESTON_TO_JAPANESE: Record<Viseme, JapaneseMouth> = { A: "closed", B: "i", C: "e", D: "a", E: "o", F: "u", G: "u", H: "n", X: "rest" };

const ROWS: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o", か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko", が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so", ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo", た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do", な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no", は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo", ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po", ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo", ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro", わ: "wa", を: "o", ん: "n", ゔ: "vu",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
};
const SMALL_Y: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };

/**
 * Hiragana and katakana to romaji (Hepburn-like): small ゃゅょ join the syllable before (きゃ → kya),
 * a small っ doubles the next consonant, ー repeats the vowel before. Other characters pass through.
 */
export function kanaToRomaji(text: string): string {
  // Katakana → hiragana (the same table).
  const hira = [...text].map((c) => {
    const n = c.codePointAt(0)!;
    return n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : c;
  });
  let out = "";
  let double = false;
  for (let i = 0; i < hira.length; i++) {
    const c = hira[i];
    if (c === "っ") { double = true; continue; }
    if (c === "ー") { const v = /[aeiou](?=[^aeiou]*$)/.exec(out)?.[0]; out += v ?? ""; continue; }
    if (SMALL_Y[c]) {
      // (き + ゃ → kya, し + ゃ → sha, ち + ゃ → cha, じ + ゃ → ja.)
      out = out.replace(/(shi|chi|ji)$/, (m) => m.slice(0, -1)).replace(/i$/, "y") + SMALL_Y[c];
      continue;
    }
    let syl = ROWS[c];
    if (syl === undefined) { out += c; double = false; continue; }
    if (double && /^[a-z]/.test(syl) && !/^[aeiou]/.test(syl)) syl = syl[0] + syl;
    double = false;
    out += syl;
  }
  return out;
}

/** One mora of speech: its mouth, a closure before it (m, b, p) and its length (in morae). */
export interface Mora { mouth: JapaneseMouth; close?: boolean; weight: number }

/**
 * Splits romaji or kana into morae: each vowel one mora (its consonant's lips closing first for m,
 * b and p), `n` before a consonant or at the end one mora, a doubled consonant a held closure, a
 * long vowel (`ā`, `aa`, `ou`) two morae; spaces and punctuation are rests (longer at `。.!?`).
 */
export function japaneseMorae(text: string): Mora[] {
  const s = kanaToRomaji(text).toLowerCase().normalize("NFD").replace(/([aeiou])̄/g, "$1$1").replace(/[̀-ͯ]/g, "");
  const out: Mora[] = [];
  const V = "aeiou";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (V.includes(c)) {
      const prev = s[i - 1];
      out.push({ mouth: c as JapaneseMouth, ...(prev === "m" || prev === "b" || prev === "p" ? { close: true } : {}), weight: 1 });
    } else if (c === "n" && !V.includes(s[i + 1] ?? "") && s[i + 1] !== "y") {
      out.push({ mouth: "n", weight: 1 });
      if (s[i + 1] === "'") i++;
    } else if (/[a-z]/.test(c) && c === s[i + 1] && c !== "n") {
      // A doubled consonant (kitte): a held stop.
      out.push({ mouth: c === "m" || c === "b" || c === "p" ? "closed" : "rest", weight: 1 });
    } else if (/[\s,、]/.test(c)) {
      if (out[out.length - 1]?.mouth !== "rest") out.push({ mouth: "rest", weight: 0.8 });
    } else if (/[.。!！?？…]/.test(c)) {
      out.push({ mouth: "rest", weight: 1.6 });
    }
  }
  return out;
}

/** Options of `cuesFromJapanese`. */
export interface JapaneseCueOptions {
  /** Start time in seconds (default 0). */
  start?: number;
  /** Total speech duration; default about 7.5 morae a second (relaxed anime dialogue). */
  duration?: number;
}

/**
 * Mouth cues for Japanese text (romaji or kana) spread over a duration: one cue per mora on the
 * vowel's viseme (`JAPANESE_VISEMES`), the lips closing briefly before m, b and p, rest at the
 * pauses and at the end. Feed them to a `say` action like any other cues.
 */
export function cuesFromJapanese(text: string, opts: JapaneseCueOptions = {}): MouthCue[] {
  const morae = japaneseMorae(text);
  const start = opts.start ?? 0;
  const total = morae.reduce((a, m) => a + m.weight, 0) || 1;
  const duration = opts.duration ?? Math.max(0.3, total / 7.5);
  const cues: MouthCue[] = [];
  let t = start;
  const push = (end: number, value: Viseme) => {
    const last = cues[cues.length - 1];
    if (last && last.value === value) last.end = end;
    else cues.push({ start: t, end, value });
    t = end;
  };
  for (const m of morae) {
    const d = (m.weight / total) * duration, end = t + d;
    if (m.close) push(t + d * 0.3, "A");
    push(end, JAPANESE_VISEMES[m.mouth]);
  }
  push(t + 0.1, "X");
  return cues;
}
