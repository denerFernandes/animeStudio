/**
 * The look of a cartoon character (`CartoonLook` and its parts) and the build options (`CartoonStyle`, `CartoonOptions`).
 */
import { type CartoonAnatomy } from "./anatomy";

export type CartoonBuild = "baby" | "child" | "kid" | "teen" | "woman" | "man" | "big" | "elder";
export type CartoonHair =
  | "bowl" | "sidePart" | "afro" | "puffs" | "ponytail" | "long" | "perm" | "mullet"
  | "buzz" | "bald" | "bun" | "braids" | "rollers" | "tuft" | "receding" | "slick" | "bob" | "curtains" | "spiky"
  | "animeSpiky" | "animeShort" | "animeLong" | "animePonytail" | "animeTwintails";
export type CartoonHat = "cap" | "capBack" | "flatCap" | "top" | "bowler" | "cowboy";
export type CartoonNose = "button" | "round" | "long" | "wide";
export type CartoonJaw = "round" | "square" | "pointy" | "chubby";
export type CartoonTop =
  | "tee" | "stripes" | "polo" | "shirt" | "tank" | "jersey" | "blouse" | "dress" | "overalls" | "jacket" | "cardigan" | "blazer";
export type CartoonBottom = "pants" | "shorts" | "bermuda" | "skirt" | "longSkirt";
/** A print on the top: horizontal stripes, thin vertical stripes (a dress shirt), checks. */
export type CartoonPattern = "stripes" | "pinstripes" | "checks" | "polka";
export type CartoonShoes = "sneakers" | "studded" | "canvas" | "flipflops" | "dress" | "heels" | "sandals";

export interface CartoonLook {
  name: string;
  build: CartoonBuild;
  /**
   * Weight (0..1), all over the figure: a wider, deeper trunk whose belly sags over the waistband,
   * love handles, fuller hips, thighs, calves and upper arms, fuller cheeks and a thicker
   * neck — 0.5 reads chubby, 1 fat. On a `female` look more of it goes to the hips, the
   * thighs and the bust and less to the front of the belly. Combines with `limbs`.
   */
  heavy?: number;
  /** Arm and leg thickness: `thin` (default), `normal`, `thick`. */
  limbs?: "thin" | "normal" | "thick";
  /** Height multiplier (legs and torso). */
  tall?: number;
  /** Narrow waist, wider hips, lashes. */
  female?: boolean;
  skin: string;
  hair: CartoonHair;
  hairColor: string;
  jaw?: CartoonJaw;
  nose?: CartoonNose;
  top: CartoonTop;
  topColor: string;
  /** Stripes, collar, jacket, overalls bib… */
  top2?: string;
  bottom: CartoonBottom;
  bottomColor: string;
  shoes: CartoonShoes;
  shoeColor?: string;
  socks?: string;
  /** Hair ties, beads, rollers, earrings. */
  accent?: string;
  apron?: string;
  /** Glasses (`"sun"`: dark lenses). */
  glasses?: boolean | "sun";
  /** A cap (peak in front or turned back) or a flat cap, in `hatColor`. */
  hat?: CartoonHat;
  hatColor?: string;
  /** A tie (with a shirt or a blazer). */
  tie?: string;
  /** A sweater thrown over the shoulders, the sleeves knotted on the chest. */
  sweater?: string;
  necklace?: { kind: "pearls" | "chain"; color?: string };
  suspenders?: string;
  /** A wristwatch on the near arm. */
  watch?: string;
  moustache?: boolean;
  goatee?: boolean;
  freckles?: boolean;
  earrings?: boolean;
  wrinkles?: boolean;
  lipstick?: string;
  /** A shaved line on the side of a buzz cut. */
  hairLine?: boolean;
  /** Print on the top (colour `stripe`, default `top2`). */
  pattern?: CartoonPattern;
  stripe?: string;
  /** Height of each band of a `stripes` print or top, as a fraction of the torso (default 0.13; a football hoop ≈ 0.25). */
  stripeWidth?: number;
  /** Something in the shirt pocket, sticking out (a small box: a pack of cards, cigarettes…): its colour and top band. */
  pocketItem?: { color: string; band?: string };
  /** Something resting behind the ear: a pencil or a cigarette. */
  earItem?: "pencil" | "cigarette";
  /** Rosy nose and cheeks (a cold, the sun, a drink). */
  flushed?: boolean;
  /** The whole nose painted one colour (a clown's red ball with `nose: "round"`, a drinker's red nose). */
  noseColor?: string;
  /** A shadow of beard on the jaw and upper lip. */
  stubble?: boolean;
  /** A bridal veil over the hair, down the back (its colour). */
  veil?: string;
  /** A flower in the jacket's lapel (its colour). */
  boutonniere?: string;
  /** A cape from the shoulders down the back to the knees (its colour). */
  cape?: string;
  /**
   * Something worn on the back, on two straps over the shoulders: `shape` `pack` (default: a school
   * or hiking backpack, a pocket on its back), `box` (a courier's square thermal delivery box with a
   * band round its lid) or `coffin` (a hexagonal coffin-shaped box standing upright, wider at the
   * shoulders and tapering to the foot). `color` is the bag's, `trim` the straps' and the lid band's
   * (default a dark tone of `color`), `emblem` the colour of what is on its back face — a cross on
   * the coffin, a square plate on the box, the pocket of the pack (none on the coffin and the box
   * when left out).
   */
  backpack?: CartoonBackpack;
  /** The iris colour (anime eyes: `style: "anime"`; default a warm brown). */
  eyeColor?: string;
}

/** Something worn on the back (`CartoonLook.backpack`). */
export interface CartoonBackpack {
  shape?: "pack" | "box" | "coffin";
  color: string;
  trim?: string;
  emblem?: string;
}

/**
 * How the drawing is inked and painted. The default, `cartoon`, is a broad TV cartoon: a big head
 * on a short, chunky body, a little over three heads tall (`proportions: "cartoon"`), big eyes with
 * glints (`eyes: "big"`), noodle arms ending in big one-silhouette hands, straight trouser legs, big
 * shoes, one thick even ink line, flat colours. `modern` (the default before 0.7) is a natural figure
 * about five heads tall (`proportions: "tv"`), big round eyes nearly touching with dot pupils
 * (`eyes: "round"`), thin tapering arms, one thin even ink line. `painted` (the default before
 * 0.2) keeps the look's own proportions, lines in a dark tone of each colour, cel shadows, tapered
 * arms and fists. `flat` is a flat TV cartoon — one ink for every line, flat colours with no cel
 * shadow (the lighting's shading, if any, is the scene's), tube arms ending in one-silhouette hands
 * welded into them (open at rest). A partial `CartoonStyle` object refines
 * `painted`.
 */
export interface CartoonStyle {
  /** One ink for every line (e.g. `#1b1b1b`); default: a dark tone of each colour. */
  ink?: string;
  /** Cel shadows drawn (default true). */
  shade?: boolean;
  /** One line weight for every line (outlines, seams, lips, hands); default: the painted weights (2.8 outlines, thinner seams). */
  line?: number;
  /**
   * `tapered` (default): arms thicker at the shoulder than the wrist, a round elbow, puffed short
   * sleeves, round shoulder caps. `tube`: noodle arms of one width, the sleeve flush with the arm
   * (just a hem line), no shoulder caps — a flat TV cartoon's.
   */
  limbs?: "tapered" | "tube";
  /** The hands' resting shape (default `fist`; a flat TV cartoon's hang `open`). */
  hands?: "fist" | "open";
  /**
   * `oval` (painted default): the eyes of the look's anatomy, a glint in the pupil. `wide`: a flat TV
   * cartoon's — bigger and closer together, a dot pupil with no glint. (No lower-lid line: under a
   * nose this close to the eyes, two of them read as a moustache.) `big`: big eyes a little lower on
   * the head, a big pupil with a large and a small glint (the default). `round` (`modern`): big round eyes
   * nearly touching, a small dot pupil, no glint, thin brows.
   */
  eyes?: "oval" | "wide" | "big" | "round" | "anime";
  /** `upright` (default): the arms hang straight. `slouch`: shoulders a little lower, the elbows bent, the hands forward. */
  posture?: "upright" | "slouch";
  /**
   * `normal` (painted default). `bigHead`: a bigger head (more on children) on a thinner neck.
   * `cartoon` (the default): a little over three heads tall — a big head, short legs, a compact torso,
   * noodle arms, big hands and shoes. `tv` (`modern`): a natural figure, about five heads tall (fewer for
   * the young) — narrow hips the torso goes straight down into, long slim legs, thin tapering arms to
   * mid-thigh, simple four-finger hands drawn as one silhouette, the shirt's hem one ink line.
   */
  proportions?: "normal" | "bigHead" | "cartoon" | "tv" | "anime";
  /** Soft rosy cheeks (off in the preset styles). */
  blush?: boolean;
  /**
   * The mouth shapes the visemes draw: `preston` (default: the Preston Blair mouths) or `japanese`
   * (anime default: the five vowels and n — A closed, B i, C e, D a, E o, F and G u, H n, X rest —
   * small anime mouths; see `@anime-studio/lipsync` `JAPANESE_VISEMES`).
   */
  visemes?: "preston" | "japanese";
  /**
   * The register anime faces are drawn in (with `eyes: "anime"`; default `tv`): `tv` (modern TV
   * anime — sharp eyes with a lash line and a coloured iris), `adventure` (shōnen adventure TV —
   * big round outlined eyes with a small black pupil, thick angular brows, a huge toothy grin,
   * chunky angular hair, a thick black line, saturated colours) or `film` (hand-drawn feature film
   * — small dark oval eyes with one glint, thin high brows, a small mouth that opens big, rosy
   * cheeks, hair in large soft masses, a thin line in a dark tone of each colour, muted colours).
   * See `ANIME_REGISTERS`.
   */
  anime?: AnimeRegister;
}

/** The registers anime faces can be drawn in (`CartoonStyle.anime`, `CartoonOptions.anime`). */
export type AnimeRegister = "tv" | "adventure" | "film";

/**
 * Options of `cartoonCharacter`: `pitch` (degrees) — how far above the camera sees the character
 * (a room camera's pitch, `viewAt`): every drawing is made at that angle.
 */
export interface CartoonOptions {
  pitch?: number;
  /**
   * Inking, painting and proportions: `"cartoon"` (default: a big head on a short, chunky body, big
   * eyes, noodle limbs, big hands and shoes, one thick ink line, flat colours), `"modern"` (a natural
   * TV-cartoon figure, big round eyes with dot pupils, one thin even ink line), `"painted"` (the
   * look's own proportions, coloured lines, fists), `"flat"` (one near-black ink and one line weight, no cel shadow, tube arms, open hands), or a
   * `CartoonStyle` refining `painted`.
   */
  style?: "cartoon" | "modern" | "painted" | "flat" | "anime" | CartoonStyle;
  /** The mouth shapes of the visemes (overrides the style's `visemes`). */
  visemes?: "preston" | "japanese";
  /**
   * The anime register (`"tv"` default, `"adventure"`, `"film"`; overrides the style's `anime`).
   * With `style: "anime"` it also picks the register's ink, line weight and blush.
   */
  anime?: AnimeRegister;
  /**
   * How much the body takes part in the gestures (`act`: the weight shift, the lean, the head, the
   * face): 1 as made (default), less for a restrained character, more for a broad one, 0 for the arms
   * alone.
   */
  acting?: number;
  /** The character's anatomy (default `cartoonAnatomy(look)`): an edited one changes its body, face and physics. */
  anatomy?: CartoonAnatomy;
}
