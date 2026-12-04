/**
 * A Remotion root rendering hello.scene.json with <ToonComposition>.
 * Install: npm i @anime-studio/core @anime-studio/remotion remotion @remotion/cli @remotion/media react react-dom
 * The character files are the ones first-frame.ts writes to out/.
 */
import type { SceneDoc, ToonDoc } from "@anime-studio/core";
import { ToonComposition, toonMetadata } from "@anime-studio/remotion";
import { Composition } from "remotion";
import kai from "../out/kai.toon.json";
import maya from "../out/maya.toon.json";
import hello from "../hello.scene.json";

const scene = hello as unknown as SceneDoc;
// Assets are passed parsed: the paths in the scene's `characters` map are not read here.
// Audio paths in the scene resolve with staticFile() (files in public/) unless you pass resolveAudio.
const assets = { characters: { maya: maya as unknown as ToonDoc, kai: kai as unknown as ToonDoc }, lipsync: {} };

export const RemotionRoot = () => (
  <Composition
    id="Hello"
    component={ToonComposition}
    {...toonMetadata(scene)}
    defaultProps={{ scene, assets }}
  />
);
