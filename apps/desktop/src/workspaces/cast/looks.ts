import type {
  AnimalEars,
  AnimalLook,
  AnimalMarking,
  AnimalSpecies,
  AnimalTail,
  AnimeRegister,
  BirdKind,
  BirdLook,
  BlobLook,
  CartoonBottom,
  CartoonBuild,
  CartoonHair,
  CartoonHat,
  CartoonJaw,
  CartoonLook,
  CartoonNose,
  CartoonOptions,
  CartoonPattern,
  CartoonShoes,
  CartoonTop,
  HumanHair,
  HumanLook,
  HumanOutfit,
  LivingPropKind,
  LivingPropLook,
} from "@anime-studio/kit";
import type { Builder } from "../../project/schema";

/**
 * The kit builders' looks as typed form descriptions: every field of `CartoonLook`, `HumanLook`,
 * `AnimalLook`, `BirdLook`, `BlobLook` and `LivingPropLook` (and the cartoon / human build options)
 * with its control, its group, its valid values and its default, so the look form is generated and
 * a wrong enum value cannot be picked. Enum lists are checked against the kit's own union types at
 * compile time ({@link values}: a list missing a member, or naming one the kit does not have, does
 * not compile).
 *
 * Also: each builder's default look and presets, a randomizer, {@link normalizeLook} (a stored look
 * cleaned to what the form can show). The kit call itself is `build.ts` (kept out of the main
 * bundle: it runs in the worker).
 */

export type Look = Record<string, unknown>;
export type BuildOptions = Record<string, unknown>;

/** The form's sections, in order. */
export type Group = "body" | "head" | "face" | "outfit" | "accessories" | "style";
export const GROUPS: { id: Group; label: string }[] = [
  { id: "body", label: "Body" },
  { id: "head", label: "Head & hair" },
  { id: "face", label: "Face" },
  { id: "outfit", label: "Outfit" },
  { id: "accessories", label: "Accessories" },
  { id: "style", label: "Style" },
];

export interface EnumOption {
  value: string;
  label: string;
}

interface FieldBase {
  /** The look's key (or the build options' key with `target: "options"`). */
  key: string;
  label: string;
  group: Group;
  hint?: string;
  /** Where the value lives (default the look). */
  target?: "look" | "options";
  /** Shown only when this holds (a field that only means something with another one). */
  when?(look: Look, options: BuildOptions): boolean;
}

/** A required enum (always one of `options`). */
export interface EnumField extends FieldBase {
  kind: "enum";
  options: EnumOption[];
  /** Optional: `undefined` is allowed and means the kit's default (labelled `defaultLabel`). */
  optional?: boolean;
  defaultLabel?: string;
  /**
   * The option the kit uses when the value is unset (optional enums): the form shows it selected
   * instead of a separate "Default" entry, and picking it stores nothing.
   */
  defaultValue?: string;
  /** Few options: a segmented control instead of a select. */
  segmented?: boolean;
}

export interface ColorFieldDesc extends FieldBase {
  kind: "color";
  /** Optional: unset means the kit's default (a checkbox turns it on with `fallback`). */
  optional?: boolean;
  fallback: string;
  defaultLabel?: string;
}

export interface NumberFieldDesc extends FieldBase {
  kind: "number";
  min: number;
  max: number;
  step: number;
  /** The kit's default (shown when unset; optional numbers store nothing until changed). */
  default: number;
  optional?: boolean;
  unit?: string;
}

export interface BooleanField extends FieldBase {
  kind: "boolean";
  /** The kit's default when unset (the checkbox shows it). */
  default?: boolean;
}

/** `undefined` (off), `true` (on, the kit picks the colour) or a colour. */
export interface FlagOrColorField extends FieldBase {
  kind: "flagOrColor";
  fallback: string;
  /** Label of the `true` state ("Coat colour"). */
  flagLabel: string;
}

/** A few fixed JSON values (`glasses: undefined | true | "sun"`). */
export interface ChoiceField extends FieldBase {
  kind: "choice";
  choices: { id: string; label: string; value: unknown }[];
}

/** A subset of options (`markings`); optional: unset means the kit's default set. */
export interface MultiField extends FieldBase {
  kind: "multi";
  options: EnumOption[];
  defaultLabel: string;
}

/** An optional object of sub-fields (`necklace`, `backpack`, `robot`): a checkbox adds it with `initial`. */
export interface ObjectField extends FieldBase {
  kind: "object";
  fields: LookField[];
  initial: Look;
}

export type LookField = EnumField | ColorFieldDesc | NumberFieldDesc | BooleanField | FlagOrColorField | ChoiceField | MultiField | ObjectField;

/** One kit builder: its form, defaults, presets and how to build it. */
export interface BuilderDesc {
  id: Builder;
  label: string;
  /** One line in the builder picker. */
  blurb: string;
  /** The kit function, for the docs and tooltips. */
  fn: string;
  fields: LookField[];
  defaultLook: Look;
  defaultOptions: BuildOptions;
  presets: { id: string; label: string; look: Look; options?: BuildOptions }[];
  /** A plausible random look (keeps nothing; the caller keeps the name and options). */
  random(rng: () => number): Look;
  /** Builds are slow (seconds): the preview says so. */
  slow?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Enum lists checked against the kit's types

/** Words of a camelCase value: "sidePart" → "Side part", "q24" → "Q24". */
export function labelOf(value: string): string {
  const s = value.replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

type Exact<T extends string, L extends readonly string[]> = [Exclude<T, L[number]>] extends [never] ? ([Exclude<L[number], T>] extends [never] ? L : { notInKit: Exclude<L[number], T> }) : { missing: Exclude<T, L[number]> };

/**
 * Every member of the kit's union `T`, as options (labels from {@link labelOf} or `labels`). The
 * list must name every member and nothing else, or it does not compile.
 */
function values<T extends string>() {
  return <const L extends readonly T[]>(list: L & Exact<T, L>, labels: Partial<Record<T, string>> = {}): EnumOption[] => (list as readonly T[]).map((v) => ({ value: v, label: labels[v] ?? labelOf(v) }));
}

export const CARTOON_BUILDS = values<CartoonBuild>()(["baby", "child", "kid", "teen", "woman", "man", "big", "elder"]);
export const CARTOON_HAIRS = values<CartoonHair>()(
  ["bowl", "sidePart", "afro", "puffs", "ponytail", "long", "perm", "mullet", "buzz", "bald", "bun", "braids", "rollers", "tuft", "receding", "slick", "bob", "curtains", "spiky", "animeSpiky", "animeShort", "animeLong", "animePonytail", "animeTwintails"],
  { animeSpiky: "Anime spiky", animeShort: "Anime short", animeLong: "Anime long", animePonytail: "Anime ponytail", animeTwintails: "Anime twintails" },
);
export const CARTOON_HATS = values<CartoonHat>()(["cap", "capBack", "flatCap", "top", "bowler", "cowboy"], { capBack: "Cap (turned back)", top: "Top hat" });
export const CARTOON_NOSES = values<CartoonNose>()(["button", "round", "long", "wide"]);
export const CARTOON_JAWS = values<CartoonJaw>()(["round", "square", "pointy", "chubby"]);
export const CARTOON_TOPS = values<CartoonTop>()(["tee", "stripes", "polo", "shirt", "tank", "jersey", "blouse", "dress", "overalls", "jacket", "cardigan", "blazer"], { tee: "T-shirt", stripes: "Striped tee", tank: "Tank top" });
export const CARTOON_BOTTOMS = values<CartoonBottom>()(["pants", "shorts", "bermuda", "skirt", "longSkirt"]);
export const CARTOON_PATTERNS = values<CartoonPattern>()(["stripes", "pinstripes", "checks", "polka"], { polka: "Polka dots" });
export const CARTOON_SHOES = values<CartoonShoes>()(["sneakers", "studded", "canvas", "flipflops", "dress", "heels", "sandals"], { flipflops: "Flip-flops", dress: "Dress shoes", studded: "Football boots" });
const LIMBS = values<NonNullable<CartoonLook["limbs"]>>()(["thin", "normal", "thick"]);
const NECKLACES = values<NonNullable<CartoonLook["necklace"]>["kind"]>()(["pearls", "chain"]);
const EAR_ITEMS = values<NonNullable<CartoonLook["earItem"]>>()(["pencil", "cigarette"]);
const BACKPACK_SHAPES = values<NonNullable<NonNullable<CartoonLook["backpack"]>["shape"]>>()(["pack", "box", "coffin"], { pack: "Backpack", box: "Delivery box" });

/** `CartoonOptions.style` as a name (the custom `CartoonStyle` object is not offered by the form). */
type StyleName = Extract<NonNullable<CartoonOptions["style"]>, string>;
export const CARTOON_STYLES = values<StyleName>()(["cartoon", "modern", "painted", "flat", "anime"]);
export const ANIME_REGISTERS_OPTIONS = values<AnimeRegister>()(["tv", "adventure", "film"], { tv: "TV", adventure: "Adventure", film: "Film" });
const VISEMES = values<NonNullable<CartoonOptions["visemes"]>>()(["preston", "japanese"], { preston: "Preston Blair", japanese: "Japanese vowels" });

export const HUMAN_HAIRS = values<HumanHair>()(["spiky", "mane", "messy", "ponytail", "cap", "hood", "short", "curly", "long", "twintails"], { cap: "Under a cap" });
export const HUMAN_OUTFITS = values<HumanOutfit>()(["tee", "hoodie", "gi", "coat", "armor"], { tee: "T-shirt", gi: "Gi" });
const HUMAN_BUILDS = values<NonNullable<HumanLook["build"]>>()(["child", "kid", "teen", "woman", "man", "big", "elder"]);
const HUMAN_BOTTOMS = values<NonNullable<HumanLook["bottom"]>>()(["pants", "shorts", "skirt", "longSkirt"]);

export const ANIMAL_SPECIES = values<AnimalSpecies>()(["dog", "cat", "fox", "horse", "hog", "rabbit", "bear", "sheep", "mouse", "dragon"]);
const ANIMAL_EARS = values<AnimalEars>()(["pointy", "floppy", "long", "round", "horse", "flop", "fin", "tall"], { flop: "Flopped tips", horse: "Horse" });
const ANIMAL_TAILS = values<AnimalTail>()(["thin", "bushy", "stub", "pompom", "curl", "hair", "spade", "long"], { pompom: "Pom-pom", hair: "Hair (horse)", spade: "Spade (dragon)" });
const ANIMAL_MARKINGS = values<AnimalMarking>()(["belly", "muzzle", "socks", "spots", "patch", "blaze", "tailTip", "earTips", "stripes", "chest"]);
const ANIMAL_BUILDS = values<NonNullable<AnimalLook["build"]>>()(["slim", "normal", "chunky"]);

export const BIRD_KINDS = values<BirdKind>()(["songbird", "pigeon", "duck", "chicken", "owl"]);
export const PROP_KINDS = values<LivingPropKind>()(["teapot", "mug", "lamp", "box", "can"], { box: "Cardboard box", can: "Tin can" });

// ---------------------------------------------------------------------------------------------
// Field constructors

const enumF = (key: string, label: string, group: Group, options: EnumOption[], o: Partial<EnumField> = {}): EnumField => ({ kind: "enum", key, label, group, options, ...o });
const optEnum = (key: string, label: string, group: Group, options: EnumOption[], defaultLabel = "Default", o: Partial<EnumField> = {}): EnumField => ({ kind: "enum", key, label, group, options, optional: true, defaultLabel, ...o });
const color = (key: string, label: string, group: Group, fallback: string, o: Partial<ColorFieldDesc> = {}): ColorFieldDesc => ({ kind: "color", key, label, group, fallback, ...o });
const optColor = (key: string, label: string, group: Group, fallback: string, o: Partial<ColorFieldDesc> = {}): ColorFieldDesc => ({ kind: "color", key, label, group, fallback, optional: true, ...o });
const num = (key: string, label: string, group: Group, min: number, max: number, step: number, def: number, o: Partial<NumberFieldDesc> = {}): NumberFieldDesc => ({ kind: "number", key, label, group, min, max, step, default: def, optional: true, ...o });
const bool = (key: string, label: string, group: Group, o: Partial<BooleanField> = {}): BooleanField => ({ kind: "boolean", key, label, group, ...o });
const flagColor = (key: string, label: string, group: Group, flagLabel: string, fallback: string, o: Partial<FlagOrColorField> = {}): FlagOrColorField => ({ kind: "flagOrColor", key, label, group, flagLabel, fallback, ...o });

const robotField = (group: Group, hint: string): ObjectField => ({
  kind: "object",
  key: "robot",
  label: "Robot trim",
  group,
  hint,
  initial: {},
  fields: [
    optColor("metal", "Metal", group, "#9fb0bf", { defaultLabel: "Steel" }),
    optColor("led", "LEDs", group, "#3fe0ff", { defaultLabel: "Cyan" }),
    bool("eyes", "LED eyes", group, { default: true }),
    bool("antenna", "Antenna", group, { default: true }),
    bool("plates", "Bolted plates", group, { default: true }),
    bool("pistons", "Piston legs", group, { default: true }),
  ],
});

const isAnime = (_l: Look, o: BuildOptions) => o.style === "anime";

/** The `cartoonCharacter` / `humanCharacter` build options (the style group). */
function styleFields(defaultStyle: StyleName): LookField[] {
  return [
    enumF("style", "Style", "style", CARTOON_STYLES, { target: "options", segmented: true, hint: defaultStyle === "anime" ? "How it is inked and painted (anime is the human builder's own)." : "How it is drawn: a broad cartoon, a natural modern figure, painted, flat, or anime." }),
    optEnum("anime", "Anime register", "style", ANIME_REGISTERS_OPTIONS, "TV", { target: "options", when: isAnime, segmented: true, defaultValue: "tv" }),
    optEnum("visemes", "Mouth shapes", "style", VISEMES, "The style's", { target: "options", hint: "The lip-sync mouths: Preston Blair letters or Japanese vowels." }),
    num("pitch", "Camera pitch", "style", 0, 45, 1, 0, { target: "options", unit: "°", hint: "How far above the camera sees the character (a room camera's pitch)." }),
  ];
}

// ---------------------------------------------------------------------------------------------
// Random helpers

const pick = <T>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length) % list.length];
const chance = (rng: () => number, p: number) => rng() < p;
const SKINS = ["#f3d2bd", "#f1c9a5", "#e8b991", "#d9a07a", "#c98a62", "#a8704c", "#8d5a3b", "#6b4230"];
const HAIR_COLORS = ["#1e1410", "#2a1c14", "#3a2440", "#6b4a2b", "#a0522d", "#d08a2e", "#e8c46a", "#e6e3ee", "#2b3a8c", "#c0392b"];
const CLOTHES = ["#e2584a", "#ff6b5b", "#ffc93c", "#6cbf4f", "#2ec4b6", "#4f8fd8", "#2d3e74", "#7a4fa0", "#c4473a", "#f6efe0", "#3b3f5c", "#e8913a", "#9b6fc4", "#22414a"];
const DARKS = ["#2d3e74", "#3b3f5c", "#2f3a5c", "#3d4a5c", "#22414a", "#5d4a7a", "#7a4a2a", "#c8a16a", "#2c2f3a"];
const SHOE_COLORS = ["#ffffff", "#e2584a", "#ffc93c", "#3b2a24", "#1d1b26", "#c0392b", "#5a3a22"];
const IRIS = ["#3f7fd0", "#3b8fd9", "#5a3a22", "#2e7d4f", "#7a4fa0", "#8a5a2b"];
const COATS = ["#b07030", "#8a5a3a", "#fbf7ee", "#6d6f80", "#e0873e", "#c9a27a", "#2b2730", "#e8d6b8", "#d9d2c3"];
const BRIGHTS = ["#7fb8e6", "#7ccf6a", "#a77bd8", "#e07a5f", "#f2c14e", "#2ec4b6", "#ff8fb1", "#4f8fd8"];
const ids = (opts: EnumOption[]) => opts.map((o) => o.value);

// ---------------------------------------------------------------------------------------------
// The builders

const cartoon: BuilderDesc = {
  id: "cartoon",
  label: "Cartoon",
  fn: "cartoonCharacter",
  blurb: "A TV-cartoon person in 2.5D: every build, hair, outfit and accessory, every kit clip and emotion, all turnaround angles.",
  slow: true,
  fields: [
    // Body
    enumF("build", "Build", "body", CARTOON_BUILDS),
    bool("female", "Female figure", "body", { hint: "A narrow waist, wider hips, lashes." }),
    color("skin", "Skin", "body", "#f1c9a5"),
    num("heavy", "Weight", "body", 0, 1, 0.05, 0, { hint: "0.5 reads chubby, 1 fat." }),
    optEnum("limbs", "Limbs", "body", LIMBS, "Thin", { segmented: true, defaultValue: "thin" }),
    num("tall", "Height", "body", 0.8, 1.25, 0.01, 1, { unit: "×", hint: "Multiplies the legs and the torso." }),
    // Head & hair
    enumF("hair", "Hair", "head", CARTOON_HAIRS),
    color("hairColor", "Hair colour", "head", "#3a2a20"),
    bool("hairLine", "Shaved line", "head", { when: (l) => l.hair === "buzz", hint: "A shaved line on the side of the buzz cut." }),
    optEnum("hat", "Hat", "head", CARTOON_HATS, "None"),
    optColor("hatColor", "Hat colour", "head", "#c8282e", { when: (l) => !!l.hat }),
    optColor("veil", "Bridal veil", "head", "#ffffff"),
    // Face
    optEnum("jaw", "Jaw", "face", CARTOON_JAWS, "Default"),
    optEnum("nose", "Nose", "face", CARTOON_NOSES, "Default"),
    optColor("noseColor", "Nose colour", "face", "#d8392f", { hint: "The whole nose one colour (a clown's red ball with a round nose)." }),
    optColor("eyeColor", "Iris colour", "face", "#7a4a2a", { hint: "Anime eyes only.", defaultLabel: "Warm brown" }),
    { kind: "choice", key: "glasses", label: "Glasses", group: "face", choices: [{ id: "none", label: "None", value: undefined }, { id: "glasses", label: "Glasses", value: true }, { id: "sun", label: "Sunglasses", value: "sun" }] },
    bool("freckles", "Freckles", "face"),
    bool("wrinkles", "Wrinkles", "face"),
    bool("flushed", "Flushed", "face", { hint: "Rosy nose and cheeks." }),
    bool("moustache", "Moustache", "face"),
    bool("goatee", "Goatee", "face"),
    bool("stubble", "Stubble", "face"),
    bool("earrings", "Earrings", "face"),
    optColor("lipstick", "Lipstick", "face", "#b8343c"),
    // Outfit
    enumF("top", "Top", "outfit", CARTOON_TOPS),
    color("topColor", "Top colour", "outfit", "#4f8fd8"),
    optColor("top2", "Second colour", "outfit", "#f6efe0", { hint: "Stripes, collar, the jacket over the shirt, the overalls' bib." }),
    optEnum("pattern", "Print", "outfit", CARTOON_PATTERNS, "None"),
    optColor("stripe", "Print colour", "outfit", "#ffffff", { when: (l) => !!l.pattern || l.top === "stripes", defaultLabel: "Second colour" }),
    num("stripeWidth", "Stripe width", "outfit", 0.05, 0.3, 0.01, 0.13, { when: (l) => l.pattern === "stripes" || l.top === "stripes", hint: "Each band as a fraction of the torso." }),
    enumF("bottom", "Bottom", "outfit", CARTOON_BOTTOMS),
    color("bottomColor", "Bottom colour", "outfit", "#2d3e74"),
    enumF("shoes", "Shoes", "outfit", CARTOON_SHOES),
    optColor("shoeColor", "Shoe colour", "outfit", "#ffffff"),
    optColor("socks", "Socks", "outfit", "#ffffff"),
    optColor("apron", "Apron", "outfit", "#f2b544"),
    optColor("tie", "Tie", "outfit", "#c0392b"),
    optColor("suspenders", "Suspenders", "outfit", "#3b2a24"),
    optColor("cape", "Cape", "outfit", "#c0392b"),
    // Accessories
    optColor("accent", "Accent", "accessories", "#ffc93c", { hint: "Hair ties, beads, rollers, earrings." }),
    optColor("sweater", "Sweater on the shoulders", "accessories", "#e8913a"),
    { kind: "object", key: "necklace", label: "Necklace", group: "accessories", initial: { kind: "pearls" }, fields: [enumF("kind", "Kind", "accessories", NECKLACES, { segmented: true }), optColor("color", "Colour", "accessories", "#f4efe6")] },
    optColor("watch", "Wristwatch", "accessories", "#3b2a24"),
    { kind: "object", key: "pocketItem", label: "In the shirt pocket", group: "accessories", initial: { color: "#e2584a" }, fields: [color("color", "Colour", "accessories", "#e2584a"), optColor("band", "Top band", "accessories", "#ffffff")] },
    optEnum("earItem", "Behind the ear", "accessories", EAR_ITEMS, "Nothing", { segmented: true }),
    optColor("boutonniere", "Boutonniere", "accessories", "#e2584a"),
    {
      kind: "object",
      key: "backpack",
      label: "On the back",
      group: "accessories",
      initial: { shape: "pack", color: "#4f8fd8" },
      fields: [optEnum("shape", "Shape", "accessories", BACKPACK_SHAPES, "Backpack", { segmented: true, defaultValue: "pack" }), color("color", "Colour", "accessories", "#4f8fd8"), optColor("trim", "Straps", "accessories", "#2d3e74"), optColor("emblem", "Emblem", "accessories", "#ffffff")],
    },
    ...styleFields("cartoon"),
  ],
  defaultLook: { build: "kid", skin: "#f1c9a5", hair: "sidePart", hairColor: "#3a2a20", top: "tee", topColor: "#4f8fd8", bottom: "pants", bottomColor: "#2d3e74", shoes: "sneakers", shoeColor: "#ffffff" },
  defaultOptions: { style: "cartoon" },
  presets: [
    { id: "nib", label: "Kid with a ponytail", look: { build: "kid", female: true, skin: "#f3c9a5", hair: "ponytail", hairColor: "#3a2440", accent: "#ffc93c", top: "tee", topColor: "#ff6b5b", bottom: "shorts", bottomColor: "#2d3e74", shoes: "sneakers", shoeColor: "#ffc93c", socks: "#ffffff", earItem: "pencil", freckles: true, eyeColor: "#3f7fd0" } },
    { id: "rosa", label: "Woman in a blazer", look: { build: "woman", female: true, tall: 1.05, skin: "#d9a07a", hair: "bob", hairColor: "#1c1a2e", top: "blazer", topColor: "#f3efe6", top2: "#2f7f8f", bottom: "skirt", bottomColor: "#22414a", shoes: "heels", shoeColor: "#c0392b", earrings: true, lipstick: "#b8343c", nose: "button" } },
    { id: "theo", label: "Kid with glasses", look: { build: "kid", skin: "#f1c9a5", hair: "curtains", hairColor: "#d08a2e", jaw: "chubby", top: "polo", topColor: "#6cbf4f", bottom: "bermuda", bottomColor: "#c8a16a", shoes: "canvas", shoeColor: "#e64a3b", socks: "#ffffff", glasses: true, freckles: true } },
    { id: "gus", label: "Big man in a flat cap", look: { build: "big", heavy: 0.7, skin: "#c98a62", hair: "buzz", hairColor: "#3a2a20", jaw: "square", nose: "wide", top: "shirt", topColor: "#c4473a", top2: "#f1d9a6", pattern: "checks", bottom: "pants", bottomColor: "#3d4a5c", shoes: "dress", shoeColor: "#3b2a24", hat: "flatCap", hatColor: "#6a5a48", stubble: true, earItem: "pencil" } },
    { id: "ida", label: "Grandmother with pearls", look: { build: "elder", female: true, skin: "#f3d2bd", hair: "perm", hairColor: "#e6e3ee", nose: "round", top: "blouse", topColor: "#e8913a", pattern: "polka", stripe: "#fff4dc", bottom: "longSkirt", bottomColor: "#7a4a2a", shoes: "sandals", shoeColor: "#5a3a22", wrinkles: true, necklace: { kind: "pearls" } } },
    { id: "baker", label: "Baker", look: { build: "big", heavy: 1, skin: "#c98f6a", hair: "receding", hairColor: "#2a1c14", top: "shirt", topColor: "#fbf6ea", top2: "#e8e0cf", bottom: "pants", bottomColor: "#3b4a6b", shoes: "dress", shoeColor: "#3b2a24", apron: "#f2b544", moustache: true, nose: "round", jaw: "chubby" } },
    { id: "reader", label: "Man with a tie", look: { build: "man", tall: 1.12, skin: "#f2d2b6", hair: "slick", hairColor: "#6b4a2b", top: "blazer", topColor: "#f6efe0", top2: "#5b6b8c", bottom: "pants", bottomColor: "#2f3a5c", shoes: "dress", shoeColor: "#1d1b26", glasses: true, tie: "#c0392b", nose: "long" } },
    { id: "kai", label: "Teen in a cap", look: { build: "teen", skin: "#e8b991", hair: "spiky", hairColor: "#2b3a8c", top: "jacket", topColor: "#ffc93c", top2: "#2a2f4a", bottom: "pants", bottomColor: "#3b3f5c", shoes: "sneakers", shoeColor: "#e2584a", hat: "capBack", hatColor: "#e2584a" } },
    { id: "anime", label: "Anime girl", look: { build: "kid", female: true, skin: "#f3c9a5", hair: "animePonytail", hairColor: "#3a2440", accent: "#ffc93c", top: "tee", topColor: "#ff6b5b", bottom: "shorts", bottomColor: "#2d3e74", shoes: "sneakers", shoeColor: "#ffc93c", socks: "#ffffff", eyeColor: "#3f7fd0" }, options: { style: "anime", anime: "tv" } },
  ],
  random(rng) {
    const build = pick(rng, ["child", "kid", "kid", "teen", "woman", "man", "big", "elder"] as const);
    const female = build === "woman" ? true : build === "man" || build === "big" ? false : chance(rng, 0.5);
    const top = pick(rng, ids(CARTOON_TOPS).filter((t) => female || (t !== "dress" && t !== "blouse")));
    const look: Look = {
      build,
      female,
      skin: pick(rng, SKINS),
      hair: pick(rng, female ? ["ponytail", "long", "bob", "bun", "puffs", "braids", "afro", "perm", "curtains"] : ["bowl", "sidePart", "afro", "buzz", "spiky", "slick", "mullet", "curtains", "tuft", ...(build === "man" || build === "elder" ? ["receding", "bald"] : [])]),
      hairColor: build === "elder" ? pick(rng, ["#e6e3ee", "#d9d6e0", "#b8b4c0"]) : pick(rng, HAIR_COLORS),
      top,
      topColor: pick(rng, CLOTHES),
      bottom: pick(rng, female ? ids(CARTOON_BOTTOMS) : ["pants", "shorts", "bermuda"]),
      bottomColor: pick(rng, DARKS),
      shoes: pick(rng, female ? ["sneakers", "canvas", "heels", "sandals", "dress"] : ["sneakers", "canvas", "dress", "sandals"]),
      shoeColor: pick(rng, SHOE_COLORS),
    };
    if (top === "jacket" || top === "cardigan" || top === "blazer" || top === "overalls" || top === "stripes" || chance(rng, 0.3)) look.top2 = pick(rng, CLOTHES);
    if (build === "big" || chance(rng, 0.15)) look.heavy = Math.round((0.2 + rng() * 0.6) * 20) / 20;
    if (chance(rng, 0.3)) look.nose = pick(rng, ids(CARTOON_NOSES));
    if (chance(rng, 0.3)) look.jaw = pick(rng, ids(CARTOON_JAWS));
    if (chance(rng, 0.2)) look.glasses = true;
    if (chance(rng, 0.15)) look.hat = pick(rng, ids(CARTOON_HATS));
    if (look.hat) look.hatColor = pick(rng, CLOTHES);
    if (chance(rng, 0.2)) look.freckles = true;
    if (build === "elder") look.wrinkles = true;
    if (!female && (build === "man" || build === "big" || build === "elder") && chance(rng, 0.3)) look[pick(rng, ["moustache", "goatee", "stubble"])] = true;
    if (chance(rng, 0.15) && (top === "tee" || top === "polo" || top === "shirt" || top === "blouse")) look.pattern = pick(rng, ids(CARTOON_PATTERNS));
    if (chance(rng, 0.25)) look.socks = pick(rng, ["#ffffff", ...CLOTHES]);
    if (chance(rng, 0.2)) look.accent = pick(rng, CLOTHES);
    return look;
  },
};

const human: BuilderDesc = {
  id: "human",
  label: "Anime human",
  fn: "humanCharacter",
  blurb: "An anime figure (six to seven heads tall, anime hair and eyes, Japanese vowel mouths) built on the cartoon pipeline.",
  slow: true,
  fields: [
    optEnum("build", "Build", "body", HUMAN_BUILDS, "Teen (man when bulky)"),
    { kind: "choice", key: "female", label: "Figure", group: "body", choices: [{ id: "auto", label: "From the hair", value: undefined }, { id: "f", label: "Female", value: true }, { id: "m", label: "Male", value: false }], hint: "By default female with a ponytail, long hair or twintails." },
    color("skin", "Skin", "body", "#f1c7a3"),
    num("bulk", "Bulk", "body", 0.8, 1.5, 0.05, 1, { hint: "Broader shoulders and chest; 1.15 or more makes a man of a teen." }),
    enumF("hair", "Hair", "head", HUMAN_HAIRS),
    color("hairColor", "Hair colour", "head", "#2a2f6b"),
    optColor("hairTip", "Hair tips", "head", "#4b5bd1", { hint: "Classic drawing only (not drawn on the 2.5D figure)." }),
    color("iris", "Iris colour", "face", "#3b8fd9"),
    bool("glasses", "Glasses", "face"),
    bool("glow", "Glowing eyes", "face", { hint: "Classic drawing only (not drawn on the 2.5D figure)." }),
    enumF("outfit", "Outfit", "outfit", HUMAN_OUTFITS),
    color("top", "Top colour", "outfit", "#e2543a"),
    optColor("topDark", "Jacket colour", "outfit", "#7a2a1e", { hint: "Hoodie, gi, armour and coat: the garment over the top." }),
    optEnum("bottom", "Bottom", "outfit", HUMAN_BOTTOMS, "Pants", { defaultValue: "pants" }),
    color("pants", "Bottom colour", "outfit", "#2c2f3a"),
    color("shoes", "Shoe colour", "outfit", "#f2f2f2"),
    optColor("cape", "Cape", "outfit", "#c0392b"),
    optColor("accent", "Accent", "accessories", "#f2c14e", { hint: "Hair ties, and the cap with “Under a cap” hair." }),
    optColor("headband", "Headband", "accessories", "#c0392b", { hint: "Classic drawing only." }),
    optColor("scarf", "Scarf", "accessories", "#f2c14e", { hint: "Classic drawing only." }),
    ...styleFields("anime"),
  ],
  defaultLook: { skin: "#f1c7a3", hair: "spiky", hairColor: "#2a2f6b", iris: "#3b8fd9", outfit: "tee", top: "#e2543a", pants: "#2c2f3a", shoes: "#f2f2f2" },
  defaultOptions: { style: "anime" },
  presets: [
    { id: "hiro", label: "Hero in a hoodie", look: { skin: "#f1c7a3", hair: "spiky", hairColor: "#2a2f6b", hairTip: "#4b5bd1", iris: "#3b8fd9", outfit: "hoodie", top: "#e2543a", pants: "#2c2f3a", shoes: "#f2f2f2", scarf: "#f2c14e" } },
    { id: "mika", label: "Girl with twintails", look: { skin: "#f6d5bf", hair: "twintails", hairColor: "#f08fb4", iris: "#7a4fa0", outfit: "tee", top: "#2ec4b6", pants: "#3b3f5c", bottom: "skirt", shoes: "#ffffff", accent: "#ffc93c" } },
    { id: "sensei", label: "Man in a coat", look: { build: "man", skin: "#e8b991", hair: "short", hairColor: "#1e1410", iris: "#5a3a22", outfit: "coat", top: "#f6efe0", topDark: "#3b3f5c", pants: "#2f3a5c", shoes: "#3b2a24", glasses: true } },
  ],
  random(rng) {
    const hair = pick(rng, ids(HUMAN_HAIRS));
    const look: Look = {
      skin: pick(rng, SKINS.slice(0, 6)),
      hair,
      hairColor: pick(rng, [...HAIR_COLORS, "#f08fb4", "#2ec4b6"]),
      iris: pick(rng, IRIS),
      outfit: pick(rng, ids(HUMAN_OUTFITS)),
      top: pick(rng, CLOTHES),
      pants: pick(rng, DARKS),
      shoes: pick(rng, SHOE_COLORS),
    };
    if (chance(rng, 0.3)) look.build = pick(rng, ["kid", "teen", "woman", "man"]);
    if (chance(rng, 0.2)) look.glasses = true;
    if (chance(rng, 0.3)) look.accent = pick(rng, CLOTHES);
    if (chance(rng, 0.15)) look.cape = pick(rng, CLOTHES);
    return look;
  },
};

const animal: BuilderDesc = {
  id: "animal",
  label: "Animal",
  fn: "animalCharacter",
  blurb: "A four-legged animal (dog, cat, fox, horse, hog, rabbit, bear, sheep, mouse, small dragon) with walks, trots, runs and views.",
  fields: [
    enumF("species", "Species", "body", ANIMAL_SPECIES),
    optEnum("build", "Build", "body", ANIMAL_BUILDS, "Normal", { segmented: true, defaultValue: "normal" }),
    num("size", "Size", "body", 0.3, 3, 0.05, 1, { unit: "×", hint: "1: a medium dog, about a third of an adult's height." }),
    num("legs", "Leg length", "body", 0.6, 1.5, 0.05, 1, { unit: "×" }),
    color("color", "Coat", "body", "#b07030"),
    optColor("color2", "Second colour", "body", "#f1e3c8", { hint: "Belly, muzzle, socks, spots and the other markings.", defaultLabel: "Light tone" }),
    optColor("color3", "Socks / patch colour", "body", "#2b2730"),
    { kind: "multi", key: "markings", label: "Markings", group: "body", options: ANIMAL_MARKINGS, defaultLabel: "The species' own" },
    optEnum("ears", "Ears", "head", ANIMAL_EARS, "The species'"),
    num("muzzle", "Muzzle length", "head", 0.5, 1.6, 0.05, 1, { unit: "×" }),
    optColor("mane", "Mane / wool / crest", "head", "#3a2418"),
    flagColor("horns", "Horns", "head", "Hoof colour", "#e8dcc0"),
    optColor("earInner", "Inner ear", "head", "#f0a8a8"),
    num("eyes", "Eye size", "face", 0.6, 1.6, 0.05, 1, { unit: "×" }),
    optColor("nose", "Nose", "face", "#2b2730"),
    bool("whiskers", "Whiskers", "face", { hint: "Default on a cat, a fox and a mouse." }),
    optEnum("tail", "Tail", "body", ANIMAL_TAILS, "The species'"),
    optColor("hoof", "Hooves, claws, horns", "body", "#3a2a20"),
    optColor("collar", "Collar", "accessories", "#e2584a"),
    flagColor("wings", "Wings", "accessories", "Second colour", "#e8e0cf", { hint: "Flap and fly clips come with them." }),
  ],
  defaultLook: { species: "dog", color: "#b07030" },
  defaultOptions: {},
  presets: [
    { id: "comma", label: "Small white dog", look: { species: "dog", color: "#fbf7ee", color2: "#2b2730", markings: ["patch", "earTips"], ears: "floppy", collar: "#e2584a" } },
    { id: "moose", label: "Big guard dog", look: { species: "dog", color: "#8a5a3a", color2: "#e9d3b0", markings: ["muzzle", "chest"], ears: "flop", build: "chunky", size: 1.5, collar: "#2d3e74" } },
    { id: "comet", label: "Horse", look: { species: "horse", color: "#b0703c", mane: "#3a2418", markings: ["blaze", "socks"] } },
    { id: "miso", label: "Grey cat", look: { species: "cat", color: "#6d6f80", color2: "#e8e4dc" } },
    { id: "hop", label: "Rabbit", look: { species: "rabbit", color: "#c9a27a" } },
    { id: "wool", label: "Sheep", look: { species: "sheep", color: "#f6f2e8" } },
    { id: "ember", label: "Small dragon", look: { species: "dragon", color: "#5aae4c", wings: true } },
  ],
  random(rng) {
    const look: Look = { species: pick(rng, ids(ANIMAL_SPECIES)), color: pick(rng, COATS) };
    if (chance(rng, 0.4)) look.color2 = pick(rng, ["#fbf7ee", "#e9d3b0", "#2b2730", "#e8e4dc"]);
    if (chance(rng, 0.3)) look.build = pick(rng, ids(ANIMAL_BUILDS));
    if (chance(rng, 0.3)) look.collar = pick(rng, CLOTHES);
    if (chance(rng, 0.3)) look.size = Math.round((0.7 + rng() * 0.8) * 20) / 20;
    return look;
  },
};

const bird: BuilderDesc = {
  id: "bird",
  label: "Bird",
  fn: "birdCharacter",
  blurb: "A cartoon bird in profile (songbird, pigeon, duck, chicken, owl): hops, walks, flaps and flies; optionally a robot.",
  fields: [
    optEnum("kind", "Kind", "body", BIRD_KINDS, "Songbird", { defaultValue: "songbird" }),
    num("size", "Size", "body", 0.5, 3, 0.05, 1, { unit: "×" }),
    color("color", "Plumage", "body", "#4f8fd8"),
    optColor("color2", "Belly and face", "body", "#dcebf8", { defaultLabel: "Light tone" }),
    optColor("wing", "Wings", "body", "#2d5f9e", { defaultLabel: "Darker tone" }),
    flagColor("crest", "Crest", "head", "Plumage", "#e2584a"),
    optColor("comb", "Comb and wattle", "head", "#d8392f", { hint: "Default on a chicken." }),
    num("eyes", "Eye size", "face", 0.6, 1.6, 0.05, 1, { unit: "×" }),
    optColor("beak", "Beak", "face", "#f2a33a"),
    optColor("legs", "Legs", "body", "#f2a33a"),
    robotField("accessories", "LED eyes, an antenna, bolted plates, metal wings and piston legs."),
  ],
  defaultLook: { kind: "songbird", color: "#4f8fd8" },
  defaultOptions: {},
  presets: [
    { id: "pato", label: "Duck", look: { kind: "duck", color: "#fbf6ea", beak: "#f2a33a", legs: "#f2a33a" } },
    { id: "tinpeck", label: "Robot chicken", look: { kind: "chicken", size: 1.6, color: "#e0873e", color2: "#f6d9a8", comb: "#d8392f", beak: "#f2c14e", robot: { metal: "#a3b3c2", led: "#3fe0ff" } } },
    { id: "hoot", label: "Owl", look: { kind: "owl", color: "#8a6a4a", color2: "#e8d6b8" } },
    { id: "coo", label: "Pigeon", look: { kind: "pigeon", color: "#8a93a8" } },
  ],
  random(rng) {
    const look: Look = { kind: pick(rng, ids(BIRD_KINDS)), color: pick(rng, [...BRIGHTS, ...COATS]) };
    if (chance(rng, 0.3)) look.crest = true;
    if (chance(rng, 0.15)) look.robot = true;
    return look;
  },
};

const blob: BuilderDesc = {
  id: "blob",
  label: "Blob",
  fn: "blobCharacter",
  blurb: "A jelly monster facing the camera: squash and stretch, hops, one eye or two, antennae, horns, spots.",
  fields: [
    color("color", "Body", "body", "#7fb8e6"),
    optColor("color2", "Belly and cheeks", "body", "#d6ecfa", { defaultLabel: "Light tone" }),
    num("height", "Height", "body", 60, 400, 5, 150, { unit: "px" }),
    num("width", "Width", "body", 0.5, 1.5, 0.05, 0.9, { unit: "×", hint: "As a fraction of the height." }),
    num("wobble", "Wobble", "body", 0, 1, 0.05, 0.6, { hint: "How wobbly the jelly is." }),
    bool("arms", "Arms", "body", { default: true }),
    optColor("spots", "Spots", "body", "#5c9bd1"),
    flagColor("antennae", "Antennae", "head", "Body colour", "#5c9bd1"),
    optColor("horns", "Horns", "head", "#ffffff"),
    bool("cyclops", "One big eye", "face"),
    robotField("accessories", "LED eyes, a bolted chest plate with a vent, antennae with LED bulbs."),
  ],
  defaultLook: { color: "#7fb8e6" },
  defaultOptions: {},
  presets: [
    { id: "gloop", label: "Gloop", look: { color: "#7ccf6a", antennae: true, spots: "#5aae4c" } },
    { id: "mono", label: "Cyclops", look: { color: "#a77bd8", cyclops: true, horns: "#ffffff", arms: false } },
    { id: "bolt", label: "Robot blob", look: { color: "#9fb0bf", robot: true } },
  ],
  random(rng) {
    const look: Look = { color: pick(rng, BRIGHTS) };
    if (chance(rng, 0.4)) look.antennae = true;
    if (chance(rng, 0.3)) look.spots = pick(rng, BRIGHTS);
    if (chance(rng, 0.25)) look.cyclops = true;
    if (chance(rng, 0.2)) look.horns = "#ffffff";
    if (chance(rng, 0.3)) look.height = pick(rng, [110, 130, 170, 200]);
    return look;
  },
};

const livingProp: BuilderDesc = {
  id: "livingProp",
  label: "Living prop",
  fn: "livingPropCharacter",
  blurb: "An everyday object with a face and rubber-hose limbs: a teapot, a mug, a lamp, a box, a tin can.",
  fields: [
    enumF("kind", "Object", "body", PROP_KINDS),
    color("color", "Main colour", "body", "#e07a5f"),
    optColor("color2", "Second colour", "body", "#f4ede0", { hint: "The lid or knob, the lamp's base, the can's label, the box's tape.", defaultLabel: "By object" }),
    num("height", "Height", "body", 60, 300, 5, 130, { unit: "px", hint: "The body without the legs (default by object)." }),
    optColor("limbs", "Limbs", "body", "#2a201e", { defaultLabel: "Ink" }),
    optColor("shoes", "Shoes", "outfit", "#3a2a26"),
    bool("cheeks", "Rosy cheeks", "face", { default: true }),
    bool("steam", "Steam", "accessories", { when: (l) => l.kind === "teapot" || l.kind === "mug", hint: "From the spout or the mug." }),
  ],
  defaultLook: { kind: "teapot", color: "#e07a5f" },
  defaultOptions: {},
  presets: [
    { id: "earl", label: "Teapot", look: { kind: "teapot", color: "#2ec4b6", steam: true } },
    { id: "cuppa", label: "Mug", look: { kind: "mug", color: "#ffc93c", steam: true } },
    { id: "lumen", label: "Lamp", look: { kind: "lamp", color: "#f2c14e" } },
    { id: "boxy", label: "Box", look: { kind: "box", color: "#c8a16a" } },
  ],
  random(rng) {
    const kind = pick(rng, ids(PROP_KINDS));
    const look: Look = { kind, color: pick(rng, BRIGHTS) };
    if ((kind === "teapot" || kind === "mug") && chance(rng, 0.5)) look.steam = true;
    return look;
  },
};

export const BUILDER_DESCS: Record<Builder, BuilderDesc> = { cartoon, human, animal, bird, blob, livingProp };
export const BUILDER_ORDER: Builder[] = ["cartoon", "human", "animal", "bird", "blob", "livingProp"];

// ---------------------------------------------------------------------------------------------
// Values

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const isColor = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** Where a field's value lives. */
export const holderOf = (f: LookField, look: Look, options: BuildOptions): Look => (f.target === "options" ? options : look);

/** A value is valid for a field (an unset optional counts as valid). */
export function validValue(f: LookField, v: unknown): boolean {
  switch (f.kind) {
    case "enum":
      return v === undefined ? !!f.optional : typeof v === "string" && f.options.some((o) => o.value === v);
    case "color":
      return v === undefined ? !!f.optional : isColor(v);
    case "number":
      return v === undefined ? !!f.optional : typeof v === "number" && Number.isFinite(v) && v >= f.min && v <= f.max;
    case "boolean":
      return v === undefined || typeof v === "boolean";
    case "flagOrColor":
      return v === undefined || v === false || v === true || isColor(v);
    case "choice":
      return f.choices.some((c) => JSON.stringify(c.value) === JSON.stringify(v));
    case "multi":
      return v === undefined || (Array.isArray(v) && v.every((x) => f.options.some((o) => o.value === x)));
    case "object":
      return v === undefined || v === false || (f.key === "robot" && v === true) || (typeof v === "object" && v !== null && !Array.isArray(v) && f.fields.every((sub) => validValue(sub, (v as Look)[sub.key])));
  }
}

/** The value a required field falls back to when a stored look has a bad one. */
function fallbackOf(f: LookField, defaults: Look): unknown {
  if (f.kind === "enum" && !f.optional) return validValue(f, defaults[f.key]) ? defaults[f.key] : f.options[0].value;
  if (f.kind === "color" && !f.optional) return validValue(f, defaults[f.key]) ? defaults[f.key] : f.fallback;
  return undefined;
}

function clean(fields: LookField[], holder: Look, target: "look" | "options", defaults: Look = {}): { value: Look; fixed: string[] } {
  const out: Look = { ...holder };
  const fixed: string[] = [];
  for (const f of fields) {
    if ((f.target ?? "look") !== target) continue;
    const v = out[f.key];
    if (validValue(f, v)) continue;
    if (f.kind === "number" && typeof v === "number" && Number.isFinite(v)) {
      out[f.key] = Math.min(f.max, Math.max(f.min, v));
    } else if (f.kind === "object" && typeof v === "object" && v !== null && !Array.isArray(v)) {
      const inner = clean(f.fields, v as Look, "look", f.initial);
      if (validValue(f, inner.value)) out[f.key] = inner.value;
      else delete out[f.key];
    } else {
      const fb = fallbackOf(f, defaults);
      if (fb === undefined) delete out[f.key];
      else out[f.key] = fb;
    }
    if (v !== undefined) fixed.push(f.key);
  }
  return { value: out, fixed };
}

/**
 * A stored look and options cleaned to what the form can show: a bad enum or colour of a required
 * field falls back to the first option / the field's colour, a bad optional value is dropped, a
 * number out of range is clamped. Keys the form does not know are kept. `fixed` names what changed.
 */
export function normalizeLook(builder: Builder, look: Look, options: BuildOptions = {}): { look: Look; options: BuildOptions; fixed: string[] } {
  const d = BUILDER_DESCS[builder];
  const l = clean(d.fields, look, "look", d.defaultLook);
  const o = clean(d.fields, options, "options", d.defaultOptions);
  return { look: l.value, options: o.value, fixed: [...l.fixed, ...o.fixed] };
}

/** The visible fields of a builder for the current look (fields whose `when` fails are hidden). */
export const visibleFields = (builder: Builder, look: Look, options: BuildOptions): LookField[] => BUILDER_DESCS[builder].fields.filter((f) => !f.when || f.when(look, options));

/** Sets a field (`undefined` removes it) and returns the new look and options. */
export function setField(f: LookField, look: Look, options: BuildOptions, value: unknown): { look: Look; options: BuildOptions } {
  const apply = (h: Look) => {
    const next = { ...h };
    if (value === undefined) delete next[f.key];
    else next[f.key] = value;
    return next;
  };
  return f.target === "options" ? { look, options: apply(options) } : { look: apply(look), options };
}

/** What is stored in the manifest (`source`): unset keys dropped, the name set to the id. */
export function lookForSource(name: string, look: Look): Look {
  const out: Look = { name };
  for (const [k, v] of Object.entries(look)) if (v !== undefined && k !== "name") out[k] = v;
  return out;
}

/** A random look for a builder, seeded (`Math.random` by default). */
export function randomLook(builder: Builder, rng: () => number = Math.random): Look {
  return BUILDER_DESCS[builder].random(rng);
}

/** A small seeded random generator (mulberry32) for repeatable looks in tests. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
