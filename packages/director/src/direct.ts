/**
 * The director: a staging, timed lines and a kit to a sequence of scenes. The code lives in the
 * modules of `./direct/` (one per responsibility); this file keeps the import path and the exports.
 */
export { arcIk } from "./direct/arcs";
export { ACTIONS, CAMERAS, FRONT_GESTURES, MOODS, closest, wardrobeOf } from "./direct/vocabulary";
export { Timeline, lineCues, volumeAt } from "./direct/timeline";
export { direct } from "./direct/episode";
export { check, type CheckOptions } from "./direct/check";
export { markupBoxes, parseTransform } from "./direct/pictures";
