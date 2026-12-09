/**
 * TV-cartoon characters from a short description (`CartoonLook`): the look of a family TV
 * cartoon — long thin limbs, big sneakers, large expressive faces with oval eyes and small dark
 * pupils, thick brows, a wide mouth — on the kit skeleton, so every kit clip, emotion and director
 * feature works with them.
 *
 * The main view is a three-quarter view facing right (the usual TV-cartoon angle: two people talking
 * face each other and the audience); the generated `front` and `back` views share the skeleton.
 * Heads, hair and torsos are modelled as volumes (`volume.ts`) and drawn from each angle, so the
 * three views always match. Measure with `cartoonInfo(doc)`.
 *
 * The code lives in `cartoon/` (one module per responsibility); this file re-exports its public API.
 */
export { type AnimeRegister, type CartoonBackpack, type CartoonBottom, type CartoonBuild, type CartoonHair, type CartoonHat, type CartoonJaw, type CartoonLook, type CartoonNose, type CartoonOptions, type CartoonPattern, type CartoonShoes, type CartoonStyle, type CartoonTop } from "./cartoon/look";
export { withTones } from "./cartoon/draw";
export { type AnatomyIssue, type CartoonAnatomy, animeStyle, armLength, cartoonAnatomy, checkAnatomy, styledAnatomy, THIGH_R } from "./cartoon/anatomy";
export { ANIME_REGISTERS } from "./cartoon/registers";
export { type PieceOpts, piece } from "./cartoon/piece";
export { ANIME_GAPE, CHIBI_HEADS, EMOTION_GAPE, FACE_FX, GAPE_FULL, JAW_TURN, SHOCK_MOUTH, SHOULDER_UNDER } from "./cartoon/expressions";
export { cartoonCharacter } from "./cartoon/build";
export { ANIME_MOUTH_TURNED, CARTOON_MOUTH_TURNED, PROFILE_TALK } from "./cartoon/face";
export { PROFILE_EYE } from "./cartoon/draw";
export { boxFit, cartoonInfo, HOLD, holdBoth, holdFit } from "./cartoon/info";
