/**
 * `@anime-studio/lottie`: animeStudio characters and scenes → Lottie (bodymovin) JSON.
 *
 * The export samples the engine's frames (so IK, physics, springs, walks and every script action
 * come out as they render) and writes them as nested layer transforms with keyframes, SVG art as
 * Lottie shapes and embedded PNGs as image assets. Limits: see `lottieFromScene`.
 */
export { type CharacterLottieOptions, type LottieOptions, type LottieResult, lottieFromCharacter, lottieFromScene } from "./export";
export { type ConvertContext, type Piece, collectDefs, parseColor, pathToBeziers, svgToPieces } from "./svg";
export { type Decomposed, compose, decompose } from "./transform";
export type * from "./types";
export { type LottieIssue, validateLottie } from "./validate";
