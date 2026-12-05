/**
 * Anime humans from a short description (`HumanLook`): `humanCharacter(look)` turns the look into a
 * `CartoonLook` (`humanLook`) and builds it with `cartoonCharacter` in the `anime` style — the 2.5D
 * solid pipeline (volumes drawn at twelve angles), anime proportions (six to seven heads tall, slim
 * tapering limbs), anime hair (locks and bangs), anime eyes, the anime emotions and face details,
 * Japanese vowel mouths. The classic flat drawing is `humanClassic`.
 */
import type { ToonDoc } from "@anime-studio/core";
import { type CartoonHair, type CartoonLook, type CartoonOptions, type CartoonTop, cartoonCharacter, cartoonInfo } from "./cartoon";
import type { HumanHair, HumanLook, HumanOutfit } from "./human";
import type { RigInfo } from "./info";
import { shade } from "./util";

const HAIR: Record<HumanHair, CartoonHair> = {
  spiky: "animeSpiky", mane: "animeSpiky", messy: "animeShort", ponytail: "animePonytail", cap: "animeShort",
  hood: "animeShort", short: "animeShort", curly: "afro", long: "animeLong", twintails: "animeTwintails",
};
const TOP: Record<HumanOutfit, CartoonTop> = { tee: "tee", hoodie: "jacket", gi: "jacket", coat: "blazer", armor: "jacket" };

/**
 * The `CartoonLook` a `HumanLook` is built from: its hair as anime hair (`spiky`/`mane` →
 * `animeSpiky`, `messy`/`short`/`hood` → `animeShort`, `ponytail` → `animePonytail`, `long` →
 * `animeLong`, `twintails` → `animeTwintails`, `curly` → `afro`; `cap` → `animeShort` under a cap
 * turned back in the `accent` colour), its outfit as a top (`tee`; `hoodie`, `gi`, `armor` → a
 * `jacket` over the `topDark` colour; `coat` → a `blazer`), `iris` as the eye colour, `pants` and
 * `shoes` as the bottom and the sneakers' colours, a `cape`, glasses. `headband`, `scarf` and `glow`
 * are not drawn on the 2.5D figure.
 */
export function humanLook(look: HumanLook): CartoonLook {
  const female = look.female ?? (look.hair === "ponytail" || look.hair === "long" || look.hair === "twintails");
  const build = look.build ?? ((look.bulk ?? 1) >= 1.15 ? (female ? "woman" : "man") : "teen");
  const top = TOP[look.outfit];
  return {
    name: look.name,
    build,
    female,
    skin: look.skin,
    hair: HAIR[look.hair],
    hairColor: look.hairColor,
    eyeColor: look.iris,
    top,
    topColor: top === "jacket" || top === "blazer" ? (look.topDark ?? shade(look.top, 0.55)) : look.top,
    ...(top === "jacket" || top === "blazer" ? { top2: look.top } : look.topDark ? { top2: look.topDark } : {}),
    bottom: look.bottom ?? "pants",
    bottomColor: look.pants,
    shoes: "sneakers",
    shoeColor: look.shoes,
    ...(look.accent ? { accent: look.accent } : {}),
    ...(look.glasses ? { glasses: true } : {}),
    ...(look.cape ? { cape: look.cape } : {}),
    ...(look.hair === "cap" ? { hat: "capBack" as const, hatColor: look.accent ?? "#c8282e" } : {}),
  };
}

/**
 * An anime human from a short description: `humanLook(look)` built by `cartoonCharacter` in the
 * `anime` style (options as `cartoonCharacter`'s; `style` defaults to `"anime"`).
 */
export function humanCharacter(look: HumanLook, opts: CartoonOptions = {}): ToonDoc {
  return cartoonCharacter(humanLook(look), { style: "anime", ...opts });
}

/** Director measurements of a `humanCharacter` (`cartoonInfo` of its look). */
export function humanInfo(doc: ToonDoc, look: HumanLook, opts: CartoonOptions = {}): RigInfo {
  return cartoonInfo(doc, humanLook(look), { style: "anime", ...opts });
}
