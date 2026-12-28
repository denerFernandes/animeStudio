// The scene engine's public surface. The code lives in ./scene/ (see CONTRIBUTING.md, "Where
// things are"); this file only re-exports what the package has always exported from here, so
// `./scene` imports keep working and module-internal helpers stay internal.

export { SceneError, type SceneProblem, type SceneWarning } from "./scene/errors";
export {
  type AudioEvent,
  CAMERA_CHANNELS,
  type CameraChannel,
  type CompiledActor,
  type CompiledAfterimage,
  type CompiledFx,
  type CompiledLayer,
  type CompiledLook,
  type CompiledProp,
  type CompiledScene,
  type CompiledStretch,
  type CompiledTransition,
  type Grab,
  type GrabDrink,
  type GrabHang,
  type MountKey,
  type ReachKey,
  type RigidBodySampler,
  type SceneAssets,
  type Shake,
  type TimingSpan,
} from "./scene/types";
export { cuesToVisemeKeys, defaultChannelValue, poseNames } from "./scene/tracks";
export { compileScene } from "./scene/compile";
export { actorPlacement, drawingTime, inSmoothTime, twosAt } from "./scene/placement";
export type { CameraState } from "./camera";
export { cameraAt, viewMatrix } from "./scene/camera";
export { actorBake, actorPose, anchorPosition, anchorTurn } from "./scene/actorPose";
export { FOOT_LOCK_RATE, type FootLockBake, footLockAt } from "./scene/footLock";
export { carryHold, type CarryHold, hangAngle, hangBake, propPlacement, screenPoint } from "./scene/props";
export { evaluateScene, frameCount, frameTime } from "./scene/evaluate";
