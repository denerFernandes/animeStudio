/**
 * `@anime-studio/cli` as a library: the parts of the `toon` command line that are useful on their
 * own (document loading, library-side diagnostics, the video doctor, character descriptions, the
 * agent skills).
 * Importing this module runs nothing; the command line itself is `bin.ts`.
 */
export { type FileCheck, checkDocument, parseIgnore, sheetOf } from "./check";
export { describeCharacter } from "./describe";
export { type DoctorReport, type Evaluable, debugDocument, doctor, loadEvaluable } from "./doctor";
export { loadSceneAssets, readJson } from "./load";
export { type InstallSkillsOptions, type SkillInfo, installSkills, listSkills, skillsSource } from "./skills";
export { type RenderVideoOptions, type RenderVideoResult, type VideoFormat, VIDEO_FORMATS, ffmpegArgs, renderVideo, videoFormat } from "./video";
export { type RasterOptions, FontResolver, Rasterizer, guardOpacity, svgFontFamilies } from "./raster";
export { type MixClip, SAMPLE_RATE, decodeAudio, mixAudio, writeWav } from "./mix";
