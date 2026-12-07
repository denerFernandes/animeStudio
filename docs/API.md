# API Reference

Public API of every animeStudio package. The JSON format itself is specified in
[FORMAT.md](FORMAT.md); this document covers the TypeScript functions and components.

> Convention: lengths in px, angles in degrees (clockwise, y down), time in seconds.
> Every evaluation function is pure — same inputs, same output — so frames can be computed in any
> order.

## Typical flows

```ts
import { compileScene, evaluateScene, frameToSVG, parseScene, parseToon } from "@anime-studio/core";

// 1. Validate documents (throws a readable error listing every issue).
const pip = parseToon(pipJson);
const scene = compileScene(parseScene(sceneJson), { characters: { pip }, lipsync: { l1: cuesJson } });

// 2. Evaluate any frame.
const frame = evaluateScene(scene, 2.5); // RenderFrame
const svg = frameToSVG(frame);           // standalone SVG string
```

```tsx
// React / Remotion
import { ToonScene } from "@anime-studio/react";
import { ToonComposition, toonMetadata } from "@anime-studio/remotion";
```

---

## `@anime-studio/core`

### Validation & schemas — `format/validate.ts`, `format/schema.ts`

| Function | Description |
|---|---|
| `validateToon(input: unknown): ValidationResult<ToonDoc>` | Schema + reference + compilability check of a character. `issues[]` have `path`, `message`, `severity` (`error` / `warning`, e.g. unknown palette colors) |
| `validateScene(input: unknown, assets?: SceneAssets): ValidationResult<SceneDoc>` | Validates a scene; with `assets` the whole scene (script, channels, lighting) is compiled. Every bad script action is its own error at its own path (`script[12] (pose)`, the message without the path), in script order — not only the first one. With the characters known, a pose value (`pose`, `set controls.<pose control>`, a `tracks` key) that is not one of the control's poses (`emotion: "dizzy"`; a view the character does not draw, a mirrored body view `"~half"` — the hint says to use `flip`), a `play` / `walkTo` clip it does not have, an unknown actor… are errors naming the valid choices. The scene's `warnings` (`compileScene`: two `walkTo` of one actor overlapping in time, naming both) come back as issues with severity `warning` |
| `validateSequence(input: unknown): ValidationResult<SequenceDoc>` | Validates a sequence (shots must reference declared scenes) |
| `parseToon(input)` / `parseScene(input, assets?)` | Same as above but return the document or throw an `Error` listing all issues |
| `jsonSchemas(): { toon, scene, sequence }` | JSON Schemas (draft 2020-12) for editors and LLM structured output |
| `migrateDocument(input, migrations?, versions?)` → `{ doc, format?, from?, to?, steps }` | Brings a document of an older format `version` up to the current one, step by step, on a copy (`format/migrate.ts`). Non-documents and current documents come back as they are; a newer version than this release reads, or a gap in the steps, throws a `MigrationError` (`path: "version"`). The three validators run it first (a migrated document gets a `version` warning naming the steps); the CLI runs it on every document it reads, and `toon migrate` rewrites files |
| `FORMAT_VERSIONS`, `MIGRATIONS`, `Migration` (`{ format, from, describe, up(doc) }`), `MigrationResult`, `MigrationError`, `DocumentFormat` | The version each format is at (all 1 today) and the shipped steps (none yet) |

Zod schemas are exported for every document part, each with a matching inferred type
(`…Schema` → `…Def` / `…Doc`):

| Area | Schemas |
|---|---|
| Documents | `ToonSchema` (`ToonDoc`), `SceneSchema` (`SceneDoc`), `SequenceSchema` (`SequenceDoc`), `LipsyncSchema` (`LipsyncDoc`), `MouthCueSchema` (`MouthCue`) |
| Character | `BoneSchema`, `PartSchema` (`RigidPartSchema`, `SwitchPartSchema`, `SkinnedPartSchema`, `HosePartSchema`, `MorphPartSchema`), `AnchorSchema`, `IkSchema`, `PhysicsSchema` (`SpringPhysicsSchema`, `JigglePhysicsSchema`), `ColliderSchema`, `ControlSchema` (`VisemeControlSchema`, `AimControlSchema`, `PoseControlSchema`), `BehaviorSchema`, `ClipSchema`, `DeformerSchema` (`DeformerDef`: `LatticeDeformerSchema`, `BendDeformerSchema`, `BulgeDeformerSchema`, `SquashDeformerSchema`, `CurveDeformerSchema`), `DriverSchema` (`DriverDef`) |
| Scene | `ActorSchema`, `PropSchema`, `CordSchema` (a prop's cord or string), `BodySchema`, `LayerSchema`, `ActionSchema`, `ParticlesActionSchema` (the `particles` action), `LightingSchema`, `LightSchema`, `SurfaceSchema` (`SurfaceDef`), `HangSchema` (`HangDef`: a `grab`'s `hang`) |
| Sequence | `ShotTransitionSchema` (`ShotTransitionDef`) |
| Values | `ValueSchema` (`Value`), `Vec2Schema`, `KeyframeSchema` (`Keyframe`), `TracksSchema` (`Tracks`), `EaseSchema` |

`VISEMES` lists the viseme letters `A`–`H` and `X` (type `Viseme`).

### Rig — `rig.ts`

| Function | Description |
|---|---|
| `compileRig(doc: ToonDoc, options?: { palette?, idPrefix? }): Rig` | Compiles a character: bones (setup matrices), parts (art resolved, palette applied, SVG ids prefixed), IK, physics, colliders, controls, behaviors, clips (tracks resolved). Throws `RigError` with a JSON path |
| `resolveChannel(rig, channel: string): ChannelRef` | Parses a character channel (`bones.arm.rotation`, `parts.mouth.morph.A`, `ik.foot.x`, `controls.emotion`, `deformers.face.points.5.x`, …); errors list valid ids |
| `resolvePalette(markup, palette)` | Replaces `palette(name)` tokens |
| `namespaceIds(markup, prefix)` | Prefixes `id`s and rewrites `url(#…)` / `href="#…"` |
| `boneLocalMatrix(bone, dx?, dy?, drot?, msx?, msy?, squash?)` | Local matrix of a bone with offsets (squash stretches along the bone) |
| `composeWorld(bone, parentWorld, local, localRotation)` | World matrix honoring `inheritRotation` / `inheritScale` |
| `visemeVariant(control, part, viseme)` | Variant / shape for a viseme, following the fallback chain (its fallbacks, then theirs, breadth first) until a drawn one is found; `undefined` only when nothing in the chain is drawn |

Types: `Rig`, `RigBone`, `RigPart`, `RigClip`, `RigIk`, `RigPhysics`, `RigControl`, `RigBehavior`,
`RigTrack`, `ChannelRef`, `BoneProp`, `PathStyle`, `CompileRigOptions`, `RigError`. `Rig.deformers`
(`RigDeformer[]`), `Rig.partDeformers` (per part, the deformers bending it, in order) and
`Rig.drivers` (`RigDriver[]`) hold the compiled deformers and driven keys; a `ChannelRef` of kind
`deformer` is `{ index, slot }` (`slot` into `RigDeformer.channels`).

### Deformers — `deform.ts`

Warps of whole parts' drawings (FORMAT 2.11b). `renderCharacter` applies them; these are the pieces.

| Function | Description |
|---|---|
| `compileDeformers(doc, { boneRef, partRef, fail })` | Compiles `doc.deformers` (done by `compileRig`): `RigDeformer` with `parts`, `bone`, `channels` (slot names: `mix`, then `angle` / `amount` / `taper` / `points.<i>.x|y`), `defaults` and `subdivide` (the longest segment left unsplit) |
| `poseDeformer(deformer, bones, world, values): DeformerFrame` | A deformer posed for a frame (`values`: `PoseState.deform[index]`): `map(p)` maps a character-space point, `identity` is true when nothing moves (then drawings are left untouched) |
| `deformNode(node, frames, owner, outer?)` | Deforms a part's render node by posed deformers in order: a `markup` node keeps its transform (its drawing deformed in its own space), `path` nodes and `group` children are deformed in character space. `owner` (the rig) keys a bounded template cache |
| `deformMarkup(markup, map, maxLen?)` | Deforms any SVG drawing: every `path`, `rect`, `circle`, `ellipse`, `line`, `polyline` and `polygon` becomes a `path` whose points (absolute cubic Béziers, segments longer than `maxLen` split first) are mapped by `map`; nested `transform`s are followed; patterns, markers, symbols, text, images and bounding-box clip paths are left as they are |
| `deformTemplate(markup, maxLen)`, `writeTemplate(template, map)`, `DeformTemplate` | The two halves of `deformMarkup`: the drawing split once into fixed text and shapes, then written with mapped points |
| `deformPathData(d, map, maxLen?)` | The same for path data |
| `shapeToPathData(tag, attr)` | Path data of a shape element (`undefined` for percentages, `auto` or an empty shape) |
| `subdividePath(path, maxLen)` | Splits cubic segments longer than `maxLen` (de Casteljau halving) |
| `parseTransform(s)` | An SVG `transform` attribute as a matrix |

### Driven keys — `drivers.ts`

| Function | Description |
|---|---|
| `compileDrivers(doc, resolve, controls, fail)` | Compiles `doc.drivers` (done by `compileRig`): `RigDriver` with the driver `source` (`DriverSource`: a channel, or the weight of a pose control's pose), the target `ref` and the `map` curve |
| `applyDrivers(rig, pose): boolean` | Adds every driver's mapped value to its target, in order; run at the end of `evaluatePose` and again by `applyPhysicsSample`. Idempotent: what the last call added (`EvaluatedPose.driven`) is taken back first. Returns whether a bone changed (recompute the world) |
| `driverValue(state, source)` | A driver's current input value |

### Pose evaluation — `pose.ts`

| Function | Description |
|---|---|
| `evaluatePose(rig, input: CharacterInput, resolveAim?): EvaluatedPose` | Pipeline steps 1–7: clips (mixer), direct tracks, pose / viseme controls, behaviors, limits + FK, the 2.5D pose and projection, IK, aim, then the driven keys (`applyDrivers`; `PoseState.deform` holds each deformer's channel slots). `input`: `time`, `clips`, `tracks`, `seed`, `aim` overrides, `ikOffset` (extra IK target offsets, e.g. feet on slopes — a 2.5D rig's legs take its height in the side plane), `variants` (switch part variants set over clips and controls: the scene passes a holding hand's `grip`). A clip's control value that cannot be blended (a name) switches at half the clip's weight. On a 2.5D rig a two-bone chain of 3D bones (not a leg) held by `ikTarget` is solved in 3D by `applyRig3d`, and the arms are kept clear of the head in the picture when posed directly or by a clip marked `clear` (`RigClip.clear`); arms a playing clip without `clear` moves are exempt by that clip's weight. `input.face` (`FaceCarry`: the frame before's `Rig3dFrame.face` and the time since) carries the picture-space clearance's way and turn from frame to frame (a scene passes it from the actor's bake) |
| `applyPhysicsSample(rig, pose, sample)` | Step 8: applies a baked physics sample in place, then runs the drivers again on the moved bones |
| `computeWorld(rig, state, out?)` | Forward kinematics (squash is local: children are not distorted) |
| `createPoseState(rig)` | Empty channel state |
| `applyChannel(state, ref, value, weight, mode)` | Writes a channel value (`override` / `additive` blending) |
| `clipInstanceWeight(inst, t)`, `clipLocalTime(inst, duration, t)` | Mixer helpers (eased fades, looping) |
| `isLayeredChannel(ref)` | Whether direct tracks add on top of clips for this channel |
| `isBlinking(seed, interval, duration, t)` | Deterministic blink schedule |
| `currentVariant(rig, state, partIndex)` | Variant currently shown by a switch part |

Types: `PoseState`, `EvaluatedPose`, `CharacterInput`, `ClipInstance` (`stride?`: the clip's foot IK
targets along the step drawn this many times as far from the middle of their travel — set by a
`walkTo` seen at an angle), `BlendMode`, `PhysicsSample`. A 2.5D leg's side-plane IK is soft near
full reach (the last 1.2% of the leg's length: no knee pop as a planted leg straightens).

### 2.5D rigs — `pose3d.ts`

| Function | Description |
|---|---|
| `compileRig3d(rig, def)`, `CompiledRig3d` | Compiles a document's `rig3d` (done by `compileRig`; `rig` may carry `ik`). `sideIk`: the IK chains (indices into `rig.ik`) solved in the side plane — two-bone chains of 3D bones that hang and end at the bottom of the 3D skeleton: the legs |
| `applyRig3d(rig, r3, state, world, ikTargets, ikOffset?, faceExempt?, faceFrom?)`, `Rig3dFrame`, `IkHold`, `FaceClear`, `FaceWay`, `FaceCarry` | Run by `evaluatePose` for a rig with `rig3d`: poses the listed bones in 3D (a 2D `rotation` = about the body's sideways axis, plus `turn` and `spread`), solves leg IK (`r3.sideIk`, not held on an absolute target) in the side plane — the chain's x / y channels, its `bend` channel, the height of `ikOffset` — projects for the current view's yaw and the rig's pitch and writes the matching 2D offsets, rotations and squash — composing each bone the way `computeWorld` does, so rest scales (uniform, uneven or mirrored), scale channels and a scaled parent are honoured: the joint lands on the projected point, the limb on its projected length (its squash bounded to 0.1–20×). `Rig3dFrame.sideIk` lists the chains it placed (the 2D IK pass skips them; their mix stays on, so springs on a placed leg give way). A held two-bone chain of 3D bones that is not a leg (`ikTargets`: `Record<string, IkHold>`, `IkHold` = `{ point, weight, from?, depth? }`) is solved in 3D (on the plane through its root parallel to the picture — or at `depth`, view space, when given — the elbow towards `from`, else as bent in the pose; channel values blended with the pose's by the weight) and listed in `Rig3dFrame.ik3d` (the 2D pass skips it); then the face clearance of the whole arm (`CompiledRig3d.clear`; the head's keep-outs, `CompiledRig3d.keepOut`): in 3D an upper arm or elbow inside turns the arm rigidly about the shoulder by the least that takes it out, a forearm or hand inside is pushed out and the arm solved again; then, in the picture, the arm kept outside the head's projected outline — the upper arm and forearm where drawn in front of the head, the forearm and hand wherever they are — by the least turn of its upper bone along one of four body-space ways (`FaceWay`: rotation forward / back, spread out / in), scaled per arm by 1 − `faceExempt[i]`, the largest weight of the playing clips without `clear` that move that arm; `faceFrom` (`FaceCarry`) keeps the way of the frame before and bounds how fast the turn changes, and `Rig3dFrame.face` (`FaceClear[]`: way and turn per arm) is what the next frame carries, FORMAT 2.6b) |
| `rig3dDrawOrder(rig, r3, frame)` | The frame's draw order: limbs nearer than the body before the `front` part (in the chains' order), farther ones after the `back` part (farthest first); a chain with `behind` goes behind the body when its tip is hidden by that solid's occluders other than those on its own bones (a hand is never hidden by its own arm); `EvaluatedPose.drawOrder` |
| `viewPoint(p, yaw, pitch)`, `V3` | Body space → view space (screen x, y, depth) |
| `rig3d.keepOut` (FORMAT) | Ellipsoids on bones a hand reached by `reach3d` never goes into: a target inside is moved out to their surface, and every arm is kept out of the head's every frame (the face clearance, FORMAT 2.6b). `cartoonCharacter` builds them from the drawn volumes, each grown by a hand's half thickness (`limbs.hand × 0.6`): the torso (as wide and deep as drawn below the shoulders — a belly, hips, a sweater), the head's cranium with the hair's bulk round it (one ellipsoid fitted to both; hair below the jaw does not count), the face's own ellipsoids (jaw, chin) and the nose as drawn. A hand rests on the face's surface, never inside it; no part of an arm goes inside |
| `rig3dPoint(doc, values, name)` | Where a named point of `rig3d.points` (the mouth, the chest) is in a pose (body space) |
| `rig3dPose(doc, values)`, `Rig3dValues` | Forward kinematics of a document's `rig3d` for channel values (`{ bone: { rotation?, turn?, spread? } }`, degrees): each 3D bone's joint, tip and rotation in body space (the hips at rest) — where a pose puts the knees, the hands… |
| `reach3d(doc, upper, lower, target, values, pole, near?)` | Two-bone reach in 3D (`near`: the pose before — the solution nearest it, never an equivalent turn of the shoulder far from it): the channel values (`upper`: `rotation`, `spread`; `lower`: `rotation`, `turn`) putting the limb's tip on a body-space `target`, the middle joint bent towards `pole`, the rest of the pose in `values`. The director rests hands on knees, in the lap, around the shins with it |
| `EvaluatedPose.frame3d` | The frame's projection (`Rig3dFrame`: posed 3D bones `pos` / `rot`, `yaw`, `pitch`, screen `off`): solids are drawn from it |

### Solids — `solid.ts`, `field.ts`

| Function | Description |
|---|---|
| `drawSolid(bodies, step, r3, frame)`, `SolidBody`, `SolidShape`, `SolidPoint`, `SolidPath` | The paths of a `solid` part for a frame (run by `renderCharacter`): its bodies' shapes posed on the 3D bones, ray cast on a screen grid, composited per cell by depth (the nearest wins; a body without a fill is an occluder), each drawn as a fill, a cel shadow (light from the upper left) and an outline. Cached by pose and colours at full precision: a held pose is drawn once, and a frame is the same drawing whatever was drawn before it (frames render in any order byte for byte). Within a drawing, each body's ray cast columns are kept too (a bounded memo keyed on the body's posed shapes at full precision, used from the second time a body is seen — the torso occluder shared by the arms' solids, the legs of a character standing still), and rays are cut short only where provably nothing drawn depends on them (a column surely outside a body away from its outline, an occluder's depth past its first hit): the paths are byte for byte those of the full cast |
| `solidBounds(bodies, r3, frame)` | Screen box of a solid this frame |
| `occluderDepthAt(bodies, r3, frame, x, y)` | Depth of the nearest occluder surface of a solid at a point of the picture (−Infinity: none): whether something there is hidden by the body (a `rig3d` chain's `behind` uses it for hands) |
| `SolidPartSchema`, `SolidShapeSchema` | Schemas of a `solid` part and of its shapes (see FORMAT) |
| `fieldStroke(val, grid, keep)` | Open outline pieces of a field, kept only where `keep(x, y)` holds (a line left out where a shape meets another drawing) |
| `contours(val, w, h)`, `fieldPath(val, grid, minArea?)`, `curvePath(points, step, closed)`, `smoothPath(points)`, `refineEdges(val, w, h, step)`, `Grid`, `P2` | Outlines of a field sampled on a grid (negative inside): marching squares, then `curvePath` — a clean curve the way a vectorizer draws a shape (the points resampled evenly, sharp corners kept — a hair spike, a collar's point — the stretches between them smoothed free of the grid's lumps, anchors where the curve bends, cubic curves with tangents along the smoothed line). `refineEdges` puts a cast field's zero crossing on the silhouette (an inside cell's ray depth is no distance: without it the crossing drifted up to a cell outwards, differently from cell to cell — a lumpy outline); the kit's `cast` and the solids apply it. `smoothPath` is the older quadratic smoothing (also re-exported by the kit's volumes) |

### Physics — `physics.ts`

| Function | Description |
|---|---|
| `grab` with `fit`, `reach` to `{ prop, point }` | Props fitted to the body by contact points, held by their grip (see FORMAT) |
| `anchorTurn(scene, actor, anchor, t)` | How much a prop held at an anchor turns (degrees): the bone's rotation from rest × the anchor's `turn` |
| `bakePhysics(rig, { duration, rate?, poseAt, placementAt }): PhysicsBake` | Fixed-step (default 120 Hz) simulation of springs and jiggles in scene space; returns per-step bone deltas. Restarts at rest when the placement flips |
| `HullPartSchema` | Schema of a `hull` part (see FORMAT) |
| `samplePhysics(bake, t)` | Interpolated sample at time t (never interpolates across a restart, e.g. at a flip) |
| `bakeHang({ start, duration, rate?, pivotAt, mirroredAt, lengthAt, gravity, damping, limit }): HangBake` | Fixed-step (default 120 Hz) pendulum swing of a hung prop about a moving pivot: θ'' = −(g − a_y)/L·sin θ − a_x/L·cos θ − 2ζω₀·θ' (a from finite differences of the pivot, y down; ζ = 0.04–1 from `damping`; ω₀ = √(g/L)), clamped to ±`limit` with a soft stop. Restarts at rest when `mirroredAt` changes. `HangBake` is `{ start, rate, angles (degrees), resets }` |
| `sampleHang(bake, t)` | A hung prop's angle (degrees) at scene time t, interpolated, never across a restart; 0 without a bake |

A spring on bones of an IK chain gives way while the chain is placed by IK (holding a hand,
reaching): its mix is multiplied by `1 − ik mix`.

### Keyframes & easing — `keyframes.ts`, `easing.ts`

| Function | Description |
|---|---|
| `normalizeTrack(keys, opts?: { loop? })` | Sorts keys and precomputes monotone spline tangents (`loop` makes cycles seamless) |
| `makeTrack(keys: Key[], opts?)` | Same, from normalized keys |
| `sampleTrack(track, t)` | Value at t — smooth spline by default, explicit `ease` per key. Of several keys at the same time the last one wins at that instant (a stepped change placed on an existing key, the first key included) |
| `interpolateValue(a, b, t)` | Numbers, `[x, y]`, weight records, **hex colors**; other strings step |
| `mixColor(a, b, t)` / `parseHex(color)` | Hex color blending / parsing |
| `normalizeKey(k)`, `trackEnd(track)` | Helpers |
| `getEasing(ease)` / `cubicBezier(x1, y1, x2, y2)` | Easing functions; `EASING_NAMES` lists the named ones (`hold` included: on a key it holds that key's value until the next key snaps in; as a plain easing function it is a step, like `step`) |

### Paths — `paths.ts`

| Function | Description |
|---|---|
| `parsePath(d): CubicPath` | Any SVG path → absolute cubic subpaths (a drawing command after `Z` without an `M` starts a new subpath at the closed one's initial point, as in SVG) |
| `markupBounds(svg)` | Rough `[minX, minY, maxX, maxY]` of an SVG drawing in its own coordinates (paths with their control points, rect, circle, ellipse, line, polygon, polyline; transforms ignored), or undefined |
| `pathToString(path)`, `pathPoints(path)`, `withPoints(path, points)` | Serialize / flatten / rebuild |
| `equalizePaths(paths)` | Makes shapes morph-compatible (same segment counts) |
| `sampleCenterline(joints, smooth, perSegment?)` | Catmull-Rom centerline |
| `hoseOutline(joints, widths, cap, smooth)` | Variable-width tube outline (rubber-hose limbs) |

### Scenes — `scene.ts`

| Function | Description |
|---|---|
| `compileScene(doc, assets: SceneAssets): CompiledScene` | Compiles actors, props, layers, camera, user tracks, script actions and lighting into tracks and clip instances. Throws `SceneError` with a path. Every script action is compiled, so a script with several bad actions throws one `SceneError` whose `problems` list them all (one per action, script order; its message `N errors in the script:` and one line each); a single bad action throws its own error as before. Layer and prop `art` (and a prop's `back`) are sanitized here (`sanitizeSvg`: the compiled `def`s carry the clean markup, the document is left as given), and so are the generated effect, lighting overlay and transition markup. Probable mistakes that still compile land in `warnings` (`SceneWarning[]`, only present when there is one): two `walkTo` of one actor whose time spans overlap (a walk lasts its `duration`, else its distance / `speed`, 220 px/s by default) |
| `poseNames(rig, control)` | The names a pose control accepts — its poses, and for a 2.5D rig's `view` its drawn views — or undefined when `control` is not a pose control. What `compileScene` checks pose values against |
| `evaluateScene(scene, t): RenderFrame` | Full frame at time t: layers, actors (with baked physics and shading), props (rigid bodies, grabs), cartoon effects, lighting overlays, sorted by `z`. With `animation.smear` on, fast actors and free props are drawn stretched along their move and fast limbs (and props held in those hands) get faded ghost copies at in-between poses (FORMAT §3.8): ghost part nodes are keyed `<prefix>g<k>-<part>` just before the main drawing in the same group, ghost props `prop-<id>-g<k>` |
| `actorPose(scene, actor, t)` | Final pose of an actor (including physics). On twos it is the pose of the drawing shown at t: the pose, its aim and reach targets and the physics sample are all taken at `drawingTime` |
| `drawingTime(scene, actor, t)` | Time of the drawing an actor shows at t: `t` on ones (`actor.twos` ≤ 1), else `⌊t × fps / n⌋ × n / fps` (on twos, frames 2k and 2k+1 show frame 2k's drawing). With keyed timing (`timing` actions: `CompiledActor.timing`, a `TimingSpan[]` of `{ frame, twos }` from the first frame each takes effect) the drawings are counted from the start of the span in force. Its pose and placement are evaluated at that time; the camera, layers, free props, lighting and audio stay smooth |
| `twosAt(actor, frame)` | Frames per drawing of a compiled actor at a frame (its `timing` spans, else `actor.twos`, else 1) |
| `inSmoothTime(fn)` | Runs `fn` with every actor on ones and without moving holds — what the bakes do (springs, camera follow/frame, rigid bodies): a simulation reads the motion as authored, its samples are then shown at drawing times |
| `actorBake(scene, actor)` | Lazily computed physics bake for an actor. It gives the same result whichever API needed it first (a rider's seat, a look at the rider): the bake resolves aims and mounts afresh, and it runs over the smooth motion (no drawings on twos, no moving holds), so cartoon timing never changes it. A pose of the actor needed while its own bake runs is taken before physics |
| `actorPlacement(actor, t)` | Character → scene matrix (of the drawing shown at t, with the moving-hold drift) |
| `anchorPosition(scene, actorId, anchor, t, pose?)` | Scene position of an actor anchor |
| `propPlacement(scene, prop, t, poses?)` | Prop placement: held, in the hand (fitted, hung from it swinging about its handle, or on the anchor turned with it — a rigid body only follows the hand then); free, its rigid body sample, else its tracks (on its ground) |
| `carryHold(scene, prop, grab, t)` | A two-handed carry (a grab whose `fit` puts its two points on two hands ending IK chains: the kit's `boxFit`) at a time: the prop's `placement` (centred between the hands, foreshortened along its axis as the line between them turns from the picture, mirrored rather than upside down), the two hands' IK `holds` (character space: each wrist where its anchor is on its point, at the hand's depth) and the anchors `behind` the prop (drawn under it); undefined for any other grab |
| `hangBake(scene, prop, grab)` | Lazily computed swing of a `grab` with `hang`, cached on the grab (`grab.hangBake`), covering the grab's [start, end) clipped to the scene; runs in smooth time and resolves aims and mounts afresh, so it is the same whichever API needed it first (asked while the holder's own spring bake runs, it returns undefined — the prop hangs straight for that bake — and caches nothing) |
| `hangAngle(scene, prop, t)` | How far a hung prop has swung at t (degrees from the vertical, scene space, + towards +x), taken at the holder's drawing time; 0 when the prop is not hung |
| `cameraAt(scene, t): CameraState` | Camera at time t: base tracks → director segments (moves, paths, follows, frames, holds — each starting from the camera's actual pose) → punch-ins → handheld → shakes → bounds |
| `viewMatrix(scene, camera, parallax?)` | Scene → screen matrix for a depth (applies zoom, rotation, parallax and dolly; parallax 0 gets neither rotation nor dolly) |
| `screenPoint(scene, target, t)` | Screen position of an actor (its posed head anchor: where the pose puts it, seated or crouched), prop or scene point |
| `CAMERA_CHANNELS` | Animatable camera channels: `x`, `y`, `zoom`, `rotation`, `handheld`, `dolly`, `focus`, `blur`, `focusRange`, `motionBlur` (type `CameraChannel`) |
| `defaultChannelValue(rig, ref)` | Rest value of a character channel |
| `cuesToVisemeKeys(cues, offset, blend?)` | Mouth cues → cross-faded viseme weight keys |
| `frameTime(scene, frame)`, `frameCount(scene)` | Frame ↔ seconds helpers (`frameCount` = ⌈duration × fps⌉ without the extra frame floating point noise would add: 2.2 s × 25 = 55) |

Types: `CompiledScene` (with `animation: { twos, holds, smear?, arcs?, boil? }`, the resolved cartoon timing: frames per drawing of the characters, the moving-hold amount and, when on, the smear, arcs and line-boil amounts, FORMAT §3.8), `CompiledActor` (with `twos` and `holds`: the actor's own values, else the scene's), `CompiledActor`, `CompiledProp`, `CompiledLayer`, `CompiledFx`,
`CompiledTransition`, `SceneAssets`, `AudioEvent`, `Shake`, `Grab`, `RigidBodySampler`,
`SceneError` (`path?`, `detail` — the message without the path — and `problems: SceneProblem[]`,
each `{ path, message }`: every problem found, the error itself when there is one),
`SceneWarning` (`{ path, message }`); `Grab` carries `hang?: GrabHang` (`{ point, length, damping, limit, gravity }`, defaults resolved) and its lazy `hangBake?`.

### Camera — `camera.ts`

Used by `cameraAt` / `evaluateScene`; exported for tools and custom renderers.

| Function / class | Description |
|---|---|
| `bakeFollow(follow, duration, actorPosition)` / `sampleFollow(samples, start, t)` | Deterministic follow smoothing (dead zone, look-ahead, critically damped lag) baked at 60 Hz / sampled |
| `bakeFrame(frame, duration, fitAt)` / `sampleFrame(samples, start, t)` | Smoothed automatic framing (critically damped lag on position and log-zoom), so framing never pops when a target flips or jumps |
| `smoothDamp(cur, target, vel, lag, dt)` | One step of a critically damped spring (Game Programming Gems 4; Unity's SmoothDamp) → `[value, velocity]`: the velocity never jumps, so a camera starting to track or a target moving suddenly eases in and out, and quick wobbles (a head bobbing on a run) are filtered out. Follows and framings use it |
| `rigWeight(start, end, blend, t)` | Eased in/out weight of a timed camera rig (follow, frame) |
| `rigBounds(rig)` | Setup-space bounding box of a character (cached), used for framing |
| `fitBox(box, width, height, padding, minZoom, maxZoom)` | Camera center and zoom that fit a box |
| `pathPoint(points, u)` | Arc-length point on a smooth camera path |
| `punchFactor(punch, t)` | Zoom multiplier of a punch-in (fast attack, springy settle); a punch without a duration (≤ 0) is 1 |
| `handheldOffset(amount, t, seed?)` | Deterministic handheld drift (x, y, rotation) |
| `clampToBounds(state, bounds, width, height)` | Keeps the view inside scene bounds |
| `depthBlur(camera, depth)` | Depth-of-field blur (screen px) for a parallax depth |
| `cssBlur(screenX, screenY)` | CSS `blur(px)` value for depth of field + motion blur in screen pixels (or `undefined` when negligible). CSS blur is used instead of SVG filter references because browsers sometimes skipped painting elements whose `filter="url(#…)"` changed between frames |
| `matScale(m)` | Average scale of a matrix |

Types: `CameraState`, `CameraPose`, `CameraSegment` (`move`, `path`, `follow`, `frame`, `hold`), `CameraFollow`, `CameraFrame`, `CameraPath`, `CameraPunch`, `CameraBounds`.

### Ground surfaces — `surface.ts`

| Function | Description |
|---|---|
| `compileSurface(def): Surface` | Samples a surface path (top edge of the ground) into an x-sorted polyline |
| `surfaceY(surface, x)` | Ground height at x (clamped at the ends) |

### Falls — `fall.ts`

The geometry of a body lying on the floor, shared by the scene's `fall` / `getUp` actions (FORMAT
§3.3) and the director's falls and beds. Everything is the whole actor's placement, never a bone.

| Function | Description |
|---|---|
| `lyingPose(rig, o?: LyingOptions): LyingPose` | Lying flat on the `side` (`back`: face up, the head towards the back; `front`: face down) for a facing `dir` (1 / −1) and `scale` (number or `[x, y]`): the actor `rotation` that lays the spine (hip joint → head) flat, the `contact` (character space: `depth` out of the back — or the belly — at the hip joint), the back's outward `normal`, the `offset` where the contact lands relative to the actor's origin once rotated, scaled and mirrored (scene px: lying, the actor's `y` is the floor's minus `offset[1]`), the `head` after the neck's bend, the `hip` and `depth` used, the `tilt` and the `neck` bend (`{ bone, rotation, spread? }`, when over 1°). Defaults read from the rig: the `hip` anchor, else the middle of the leg IK chains' first joints (`rig3d.sideIk`, else chains whose rest tip is on the floor), else 40% of the skeleton's height; the `head` anchor, else 85%; the `neck` bone, else the head anchor's bone (bent to line the head up with the spine, within ±60° and its rotation limits); `depth` from the upper body as drawn in `view` (default `profile`) — the `rig3d.torso` ellipsoids and the arms hanging at rest (`rig3d.clear`, `torsoGap` round them, twice at the shoulder: lying turns the drawn view onto its back, so from three quarters or the front the near arm is on the floor's side) — the body resting on them, its head end raised where they would sink at the shoulders; else 0.7 × min(34, 12% of the height). A head reaching farther out of the back than the torso (`skull`: default `rig3d.keepOut` on the head's bone, as drawn in `view`; a number of px past the head point; `false` for none) is lifted by the neck — the chin tucked, as far as the neck bends — and what is left raises the head end of the body more (`tilt`, degrees ≥ 0, included in `rotation`); in a given `view` a 2.5D neck's bend is split by its yaw into `rotation` and `spread` so the head turns the same in the picture from any side. Overrides: `hip`, `head`, `depth`, `neck` (a bone id or `null`), `skull` |
| `groundParts(rig)` | Ids of the parts drawn only on the bone named `ground` (by convention the shadow on the floor): what a fall hides while the body is off its feet |
| `hipBone(rig)` | The bone the legs hang from: the shared parent of the leg IK chains' first bones (found as `lyingPose` finds the legs), else `undefined`. `getUp` lowers it (`y`) so the body sits up into a crouch over its feet |

Types: `LyingOptions`, `LyingPose`.

### Transitions — `transitions.ts`

| Function | Description |
|---|---|
| `transitionCoverage(mode, u)` | Eased coverage 0..1 for `out` / `in` / `outIn` |
| `transitionMarkup(params)` | SVG overlay for `fade`, `iris`, `wipe`, `flash` at a coverage |

Types: `TransitionType`, `TransitionMode`, `WipeDirection`, `TransitionParams`.

### Sequences — `sequence.ts`

| Function | Description |
|---|---|
| `compileSequence(doc, { scenes }): CompiledSequence` | Compiles each shot's scene (documents + assets, or already-compiled scenes) and lays shots on the timeline |
| `evaluateSequence(seq, t): RenderFrame` | Frame at global time t: crossfades composite two shots (ids prefixed), through-color transitions overlay the cut; a shot's `speed` (negative: backwards) and `overlay` apply |
| `vhsOverlay(t, width, height)` | A tape rewinding drawn over a frame (scanlines, a rolling tracking band with colour fringes, noise, ◀◀ REW), deterministic by time — the `overlay: "vhs"` of a shot |
| `layoutShots(doc, sceneDuration)` | Shot timing (crossfades overlap; other transitions happen at the cut) |
| `sequenceDuration(doc, scenes)` | Total length from scene documents (no compilation) |
| `sequenceAudio(seq)` | Every shot's audio on the global timeline, trimmed to the shot: each event keeps the scene event's mix fields; `maxDuration` is the sound's own stop or the shot's end, whichever comes first; a clip cut in by a shot does not fade in again, and fades out only at its own stop, never at a cut |

Types: `CompiledSequence`, `CompiledShot`, `SequenceAssets`, `SequenceAudioEvent`.

### Lighting — `lighting.ts`

Used by `evaluateScene`; exported for custom renderers and tools.

| Function / constant | Description |
|---|---|
| `baseLighting(def: LightingDef): LightingState` | Lighting state with defaults applied (no animation) |
| `lightingAt(def, tracks, t): LightingState` | Lighting state at time t (animated channels applied) |
| `lightingChannelDefault(def, channel): Value` | Validates a lighting channel and returns its rest value |
| `projectLights(state, view: (parallax) => Mat): ScreenLight[]` | Lights in screen space (position, radius) using the camera |
| `keyLight(state, lights)` | The light used for character shading (`shading.light` or the first light) |
| `unknownKeyLight(def)` | The error for a `shading.light` naming no light of the scene (undefined when it is unset or fine): `compileScene` and `validateScene` report it |
| `shadingMarkup(state, key, actorId, artMarkup, center, scale, width, height): string` | SVG masks + overlays for one actor's shadow and rim crescents (eroded by `inset` to keep outlines crisp). Masks embed their own copy of the actor art (`artMarkup`) — no `<use>` references, which browsers mis-paint inside filtered groups |
| `overlayMarkup(state, lights, width, height): string` | Ambient darkness (with light holes), additive glows, grade, vignette |
| `LIGHTING_DEFS` | Static SVG filters required by shading (added to frame defs automatically) |

Types: `LightingState`, `LightState`, `ScreenLight`.

### Cartoon effects — `fx.ts`

Used by `evaluateScene` for the `fx` action; exported for custom renderers.

| Function / constant | Description |
|---|---|
| `fxMarkup(type, u, t, { color, fill?, seed, text?, variant?, angle?, width?, height?, backdrop?, dir? }): string` | SVG of an effect at normalized progress `u` (0..1), `t` seconds in. Drawn around the origin (the anchor) in character-sized units. Deterministic: the same `type`, `u`, `t` and style give the same markup. `backdrop: { color, box: [x, y, w, h] }` (speedLines/focusLines) paints that box in fx space under the lines (`layer: "replace"`; `evaluateScene` passes the frame's box). `dir` (1 / −1): the way a `speech` balloon leans (the speaker's facing) |
| `FX_TYPES` | `surprise`, `exclaim`, `question`, `sweat`, `sparkle`, `dust`, `hearts`, `zzz`, `anger`, `impact`, `gloom`, `notes`, `stars`, `lightbulb`, `birds`, the anime effects `focusLines`, `speedLines`, `impactFrame`, `burst`, `aura`, `ghost`, `caption`, the comic `speech` balloon, and the effects library (`EFFECT_TYPES`) (type `FxType`) |
| `SCREEN_FX`, `BEHIND_FX` | Effects drawn in screen space (fixed to the frame) / just behind their actor |
| `FX_LAYERS`, `LAYERED_FX`, `FX_DEFAULT_LAYER` | The `layer` values of a screen-space line effect — `behind` (under the actors, over the set), `replace` (a plain backdrop in place of the set, the actors on top), `over` (on top of everything) — (type `FxLayer`); the effects that take one (`speedLines`, `focusLines`); the default (`behind`) |
| `FX_DEFAULT_ANCHOR`, `BODY_ANCHOR_AT` | Default actor anchor of effects not drawn at the head (`burst` → `body`, `aura` → `origin`); where the `body` pseudo-anchor sits between the feet (0) and the head anchor (1): `0.6`, the chest |
| `CAPTION_STYLES` | `caption` looks: `title`, `impact`, `ko`, `place` |
| `SPEECH_STYLES` | `speech` balloon looks: `say`, `think`, `shout` (type `SpeechStyle`) |
| `GLYPH_FX` | Effects that never mirror on a flipped actor (they move to its other side, still readable): `question`, `exclaim`, `zzz`, `notes`, `speech` |
| `wrapSpeech(text, max = 20): string[]` | A balloon's lines: `\n` breaks kept, then each paragraph split into the fewest lines of at most `max` characters, as even as they can be |
| `FX_DURATIONS` | Default duration per effect (seconds) |

### Effects library — `fxlib.ts`

Bigger 2D anime FX drawn by `fxMarkup` for the `fx` action (FORMAT §3.4). Each is a pure function of
`u`, `t` and its style, drawn in the flat cartoon style (ink outline, two or three flat tones).

| Function / constant | Description |
|---|---|
| `EFFECT_TYPES` | `fire`, `smoke`, `splash`, `explosion`, `beam`, `magicCircle`, `shockwave`, `lightning` (type `EffectType`) |
| `EFFECT_DURATIONS` | Default duration of each (s): fire 3, smoke 3, splash 0.9, explosion 1.4, beam 1.8, magicCircle 3, shockwave 0.6, lightning 0.5 |
| `EFFECT_ANCHORS` | Default actor anchor: `body` for `beam` and `shockwave`, `origin` (the feet) for the rest |
| `EFFECT_LAYERS` | Default `layer`: `behind` for `magicCircle` (under the actor's feet), `over` for the rest |
| `isEffect(type): type is EffectType` | Whether an fx type belongs to the library |
| `effectMarkup(type, u, t, style): string` | The effect's SVG at progress `u`, `t` s in, around the origin (the anchor). Style: `color` (ink), `fill` (main tone; the other tones are mixed from it), `seed`, `duration` (s, for timing that holds over long effects), `to` (the target in fx space: `beam`'s end, `lightning`'s start; defaults straight ahead / overhead), `tilt` (how round the ground ring of `magicCircle` (0.32), `splash` (0.3) and `shockwave` (1) looks: 1 = a full circle) |

### Particles — `particles.ts`

A deterministic particle system for the `particles` action (FORMAT §3.4b). Every particle is born
from a seeded hash of its index and moves in closed form, so any frame is computed on its own, in any
order, with the same result.

| Function / constant | Description |
|---|---|
| `PARTICLE_SHAPES` | `circle`, `streak`, `drop`, `flake`, `leaf`, `confetti`, `spark`, `debris`, `puff`, `bubble` (type `ParticleShape`) |
| `PARTICLE_PRESETS` | `dustTrail`, `sparks`, `debris`, `rain`, `snow`, `leaves`, `confetti`, `smoke`, `bubbles` (type `ParticlePreset`) |
| `PARTICLE_PRESET_SETTINGS` | Each preset's fields (a partial `ParticleSettings`), applied under the action's own fields |
| `PARTICLE_EMITTERS` | `point`, `line`, `area` (type `ParticleEmitter`) |
| `PARTICLE_SPACES` | `world` (scene coordinates, through the camera), `local` (carried along by the emitter), `screen` (fixed to the frame) (type `ParticleSpace`) |
| `PARTICLE_LAYERS` | `behind`, `over` (type `ParticleLayer`) |
| `PARTICLE_GROUND_MODES` | What a particle does at the ground: `bounce`, `stop`, `die` (type `ParticleGroundMode`) |
| `PARTICLE_MAX_TOTAL`, `PARTICLE_MAX_ALIVE` | Particles one emitter may emit in all (100000, a hard cap); the default `max` alive at once (2000; the schema allows up to 10000) |
| `resolveParticleSettings(options): ParticleSettings` | The full settings of a `particles` action: defaults, then its preset, then its own fields, `scale` applied |
| `compileParticles(options, index, { width, height, duration, worldGround? }): CompiledParticles` | Compiles one action into an emitter (`compileScene` does this): settings, timing, placement (weather fitted to the frame), seed and a per-emitter ground-hit cache |
| `particlesEnd(emitter): number` | When the emitter's last particle has died (s) |
| `particlesMarkup(emitter, t, at, view?): string` | The particles alive at `t` as SVG in the emitter's space. `at(ts)` returns the emitter's `EmitterState` (`at`, `velocity`, `flip`) at a birth time and must be pure; `view` (`[minX, minY, maxX, maxY]`) culls particles far outside the frame |
| `particleSeed(index, seed?): number` | The seed of the emitter at script position `index` (or its explicit `seed`) |

Types: `ParticleSettings`, `ParticlesOptions`, `CompiledParticles`, `EmitterState`, `Particle`, `ParticlesPlacement`.

### Debug mode — `debug.ts`

Tools to find rendering problems, used by `toon debug` / `toon doctor` and the `debug` prop of the
Remotion components.

| Function / constant | Description |
|---|---|
| `diagnoseFrames(frames, times, { maxJump? }): Diagnostic[]` | Library-side checks per frame: NaN/Infinity, broken `url(#…)` / `href` references, duplicate ids, zero-axis blurs (a whole `stdDeviation` token that is 0, not a digit inside `2.0`), nodes present (or missing) for a single frame, and top-level nodes that jump more than `maxJump` px between frames (camera pops). The jump check compares drawings, not frames: a node that changes in a steady rhythm of 2–4 frames (an actor on twos or threes) may move `maxJump` × that many frames in one change, while a single change after a pause (a real pop) keeps the per-frame limit |
| `withDebugOverlay(frame, { frameIndex, time, label? })` | Instruments a frame for a debug render: each top-level node paints a colored sentinel square inside its own content (in a strip at the bottom, `DEBUG_STRIP` px), and a barcode encodes the frame index |
| `sentinelLayout(frame)`, `sentinelColor(key)`, `barcodeLayout(frame)` | Sentinel and barcode geometry (shared by the renderer and the reader) |
| `readDebugStrip(raster, frame, tolerance?)` | Reads a captured frame: decoded frame index plus painted / missing sentinels (= nodes the browser did not paint) |
| `findFlickers(rasters, threshold?)` / `rasterDiff(a, b)` | A→B→A flicker detection on captured frames (a frame that differs from both neighbours while they match each other) |
| `DEBUG_STRIP` | Height of the instrumentation strip |

Types: `Diagnostic`, `DiagnosticKind`, `DiagnoseOptions`, `DebugOverlayOptions`, `Sentinel`, `Raster`, `StripReading`.

### Rendering — `render.ts`

| Function | Description |
|---|---|
| `renderCharacter(rig, pose, keyPrefix?): RenderNode[]` | Parts in draw order → render nodes (character space); parts bent by deformers are deformed (`deformNode`), untouched while their deformers are at rest |
| `frameToSVG(frame: RenderFrame): string` | Standalone SVG document |
| `RenderNode.svgFilter`, `RenderFrame.defs` | `svgFilter` (group and markup nodes): an SVG filter reference (`url(#id)`, defined in the frame's `defs`) set as the element's own `filter` attribute, so it works in the node's transformed space (line boil) — distinct from `filter`, the screen-space CSS blur on a wrapper; honoured by `frameToSVG`, `<ToonFrame>` and `prefixFrame`. `defs` is the scene's static defs plus, with `animation.boil`, that frame's boil filters |
| `nodeToString(node)` | One node as SVG markup |
| `prefixFrame(frame, prefix)` | Copy of a frame with every SVG id prefixed (to composite two frames); `svgFilter`, `clip` and `mask` references are renamed with them |
| `NodeComposite` (`blend?`, `clip?`, `mask?`) | Compositing of a group or markup node: a CSS `mix-blend-mode`, and `url(#…)` references to a `clipPath` / `mask` defined in the frame's `defs`. Renderers put them on a screen-space wrapper around the node (outside the `filter` wrapper); `normal` adds nothing. Set by scenes from the `blend` / `clip` / `mask` fields of layers, props and actors (FORMAT 3.10) |

`RenderNode` kinds: `group` (`id?`, `transform?`, `opacity?`, `filter?`, `children`), `markup`
(static art, `filter?`), `path` (`d`, `attrs`). `filter` is a CSS filter value (e.g. `blur(2px)`)
applied in **screen space**: renderers wrap the node in a `<g style="filter:…">` without transform. `RenderFrame`: `width`, `height`, `background`, `defs`, `nodes`.

### Lip sync (pure) — `lipsync.ts`

| Function | Description |
|---|---|
| `cuesFromText(text, { start?, duration? })` | Text → visemes spread over a duration (English and Portuguese digraphs) |
| `cuesFromAlignment(alignment, offset?)` | TTS character timestamps (ElevenLabs `with-timestamps` shape) → cues |
| `cuesFromAmplitude(samples, sampleRate, { window?, silence?, offset? })` | Loudness-based cues from mono PCM: loudness per `window` (default 1/30 s), a mouth shape per hold of whole windows at least 2/30 s long (chosen from the hold's mean level, varied hold by hold, so the variety survives the merge); any length of audio |
| `textToUnits(text)`, `mergeCues(cues, minDuration?)` | Helpers |

### Audio mix — `audio.ts`

The levels every renderer plays (the CLI's `toon video` and both Remotion compositions use them),
as pure functions of timeline time.

| Function | Description |
|---|---|
| `audioGain(clip, t, spans?, { attack?, release? }?)` | A clip's gain at time `t`: `volume` × fade in (from `start`) × fade out (before the stop, only when the clip has one) × ducking (when the clip has `duck` and `spans` are given: down to `duck` × over `attack` (0.15 s) before each speech span, back over `release` (0.4 s) after it). 0 before `start` and from the stop on |
| `speechSpans(clips)` | The merged, sorted `[start, end]` spans of `kind: "speech"` clips (`start` + `length`, cut by `maxDuration`) |
| `clipEnd(clip)` | `start + maxDuration` (Infinity when the clip plays to the end of its file) |

`AudioClip` (the fields shared by `AudioEvent` and `SequenceAudioEvent`): `start`, `volume`,
`kind` (`"speech"` for a `say` line's voice, `"sound"`), `trimStart` (seconds skipped at the start of
the file: a `sound`'s `from`), `maxDuration` (the stop), `loop`, `fadeIn`, `fadeOut`, `duck`, `length` (how long a line is spoken: its last cue's end).
`DuckingOptions`: `attack`, `release`.

### Previews — `preview.ts`

| Function | Description |
|---|---|
| `previewSceneDoc(toon, opts?)` / `previewScene(toon, opts?)` | One-character scene (looping clip, extra script) for previews, tests and thumbnails (`toon render` of a `.toon.json`). The character stands centred, feet at 85% of the height, at `scale` (default 1) — unless its real bounds would not fit there: the drawing is measured over the preview (eight frames, the clip's motion included, `nodeBounds`) and, when it would come closer than `margin` (default 0.06 of the frame's smaller side) to an edge, it is scaled down to fit (never up; a given `scale` is kept) and centred on its drawing. `fit: false` keeps the usual place and scale whatever the size. `PreviewOptions`: `clip`, `width`, `height`, `fps`, `duration`, `scale`, `background`, `script`, `fit`, `margin` |

### Measuring drawings — `bounds.ts`

| Function | Description |
|---|---|
| `svgBounds(svg, matrix?)`, `Bounds` | Bounds `[minX, minY, maxX, maxY]` of SVG markup through its transforms (also exported by the kit, which used to own it; see the kit's `drawnBounds` for the full description) |
| `nodeBounds(nodes, matrix?)` | Bounds of render nodes — a frame's `nodes` (screen space) or `renderCharacter`'s (character space): groups through their transforms, markup with `svgBounds`, paths; nodes at opacity 0 left out; undefined when nothing is drawn |
| `unionBounds(a, b)` | The box covering both (either may be undefined) |

### Sanitizing markup — `sanitize.ts`

| Function | Description |
|---|---|
| `sanitizeSvg(markup)` | Strips what could run code or load from outside out of SVG markup from documents, which frameToSVG output (and the React / Remotion packages, through `dangerouslySetInnerHTML`) puts in the DOM: `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<meta>`, `<link>`, `<base>` (with their content; `svg:`-prefixed and any case too), every `on*` attribute, `href` / `xlink:href` / `src` values other than a local `#id` or an embedded `data:image/…` (character references and blanks decoded first: `&#106;avascript:` is caught), any attribute whose value is a `javascript:` / `vbscript:` URL, and the values of a `<set>` / `<animate>` animating a link. Everything else is kept byte for byte (a tag is rewritten only when something is removed from it): filters, gradients, `clipPath`, `<use href="#…">`, text, `<style>`. Idempotent. Applied by `compileRig` to every part's art, switch variants and `defs` (after the palette, whose values are document text too), by `compileScene` to layer and prop art and generated effect markup, and by `importSvg` to the imported drawing |

### Anime timing and compositing — `anime.ts`

Building blocks of the afterimages, impact frames, stretch, scrolling and tiled layers and the
compositing fields (FORMAT 3.4, 3.8–3.10). Scenes use them; they are exported for tools and tests.
All filters are written for resvg and browsers alike (`color-interpolation-filters="sRGB"`).

| Export | Description |
|---|---|
| `safeColor(c, fallback)` | A document colour made safe inside a double-quoted attribute (quotes, `<>&` and backslashes stripped), or `fallback` when nothing is left |
| `AFTERIMAGE_DEFAULTS` | `{ duration: 0.5, count: 4, color: "#5ec8ff", tint: 0.6, opacity: 0.5 }` |
| `afterimageFilter(id, color, tint)` | SVG filter mixing a drawing with a flat `color` silhouette of itself by `tint` (arithmetic composite) |
| `afterimageTimes(start, end, count, spacing, td)` | `[k, time]` of each afterimage copy visible at drawing time `td`: copy k shows `td − k × spacing`, kept while that time lies in `[start, end]` |
| `afterimageOpacity(opacity, k, count)` | `opacity × (1 − (k − 1) / count)` |
| `IMPACT_STYLES`, `ImpactStyle` | `flash`, `silhouette`, `invert`, `posterize` |
| `impactFilter(id, style, ink, paper)` | SVG filter of a non-flash impact style: `silhouette` (hard alpha filled with `ink`), `invert` (`1 − c`), `posterize` (luma under ½ → `ink`, else `paper`) |
| `invertColor(c)`, `posterizeColor(c, ink, paper)` | The same on one hex colour (the frame background) |
| `STRETCH_DEFAULTS` | `{ angle: 90, duration: 0.4, anchor: "origin" }` |
| `stretchEnvelope(u)` | Envelope of a `stretch` over its progress `u` ∈ [0, 1]: in over 20% (easing out), held to 60%, a damped spring back past rest to 0 |
| `stretchMatrix(p, angle, f)` | Matrix scaling by `f` along `angle` (degrees) and `1 / f` across it about point `p` (f ≥ 0.1) |
| `ScrollKey`, `scrollOffset(initial, keys, t)` | A layer's scroll offset at t: the exact integral of its speed (`initial`, then each key `{ t, v, ramp }` easing to `v` over `ramp` s with smoothstep) |
| `tiledMarkup(id, art, m, period, width, height)` | A tiled layer's markup: the art once in `<defs>` (`id`), placed with `<use>` over the frame's `width × height` seen through the layer matrix `m`, with `period` `[x?, y?]` (at most 48 copies per axis) |
| `BLEND_MODES`, `CompositeBlend` | The 16 CSS `mix-blend-mode` values |
| `CLIP_SPACES`, `ClipSpace` | `scene`, `screen`, `local` |
| `ItemFilter`, `GLOW_DEFAULTS`, `hasItemFilter(fl)` | The `filter` field (`blur`, `glow`, `brightness`, `saturate`); glow defaults `{ radius: 12, color: "#fff6b0", strength: 0.9 }`; whether a filter does anything |
| `itemFilterDef(id, fl, size?)` | The SVG filter of an `ItemFilter`, its region grown for the blur and glow (relative to `size` when known) |
| `clipDef(id, art, m)`, `maskDef(id, art, m)` | A `clipPath` / luminance `mask` of sanitized shapes in user space under matrix `m` |
| `lookId(kind, key)` | The def id of an item's clip, mask or filter: `clip-<key>`, `mask-<key>`, `look-<key>` |

### Math — `math.ts`

`Vec2`, `Mat` (SVG order `[a, b, c, d, e, f]`), `identity`, `multiply`, `invert`, `fromTRS`,
`apply`, `applyLinear`, `matAngle`, `matScaleX`, `matScaleY`, `matToString`, `isIdentity`, `lerp`,
`clamp`, `wrapAngle`, `angleOf`, `add`, `sub`, `scale`, `length`, `dist`, `normalize`,
`distToSegment`, `hashString`, `seededRandom` (deterministic PRNG), `noise1` (smooth value noise),
`formatNumber`, `DEG`.

---

## `@anime-studio/react`

| Export | Description |
|---|---|
| `<ToonScene scene time width? height? style? className?>` | Renders a compiled scene at `time` (seconds) as inline SVG |
| `<ToonFrame frame width? height? style? className?>` | Renders an evaluated `RenderFrame` as stacked `<svg>` layers in a positioned box (height follows the aspect ratio when omitted) |
| `splitRuns(nodes)` | How `ToonFrame` layers a frame: blurred nodes get their own layer with an HTML-level CSS blur, and nodes defining per-frame masks/filters (shading, lighting, transitions) end their layer. Chrome's frame-by-frame capture occasionally skipped painting elements that followed such content inside a single SVG |
| `<RenderNodes nodes>` / `<Node node>` | Render nodes without an `<svg>` wrapper (custom viewports, editors) |
| `useCompiledScene(doc, assets)` | Memoized `compileScene` |

## `@anime-studio/remotion`

| Export | Description |
|---|---|
| `<ToonComposition scene assets resolveAudio? muted? debug? paintSettle? raster?>` | Composition component: evaluates the scene at `useCurrentFrame() / fps`, plays scene audio in `<Sequence>`s, bakes rigid bodies with `delayRender`, holds each capture for a few animation frames so filtered/masked layers finish painting (`paintSettle: { frames: 4, ms: 60 }`; heavy SVG rendered with high concurrency may need more — the director warns about heavy graphics: rasterize them), and mounts a fresh SVG tree per frame while rendering (reuses it in the Studio/Player). The settle waits for `document.fonts.ready` first. `raster: true` (rendering only) draws each frame from its whole SVG document into a software canvas (sized once, a pixel read back to force the drawing, two animation frames for the compositor to commit it — a canvas resized every frame could be captured with half its tiles stale: a torn frame) and captures only once the canvas holds it: no half-painted frames from heavy scenes rendered by several tabs at once (measured: 4 blinks in 151 heavy frames at concurrency 8 → 0), at some cost per frame; drawn as an image, the SVG uses installed fonts and embedded (data URI) pictures only. `ToonSequenceComposition` takes the same options |
| `toonMetadata(scene)` | `{ durationInFrames, fps, width, height }` for `<Composition>` / `calculateMetadata` (`durationInFrames` is `duration × fps` rounded up, ignoring floating-point noise: 2.2 s at 25 fps is 55 frames). A failed rigid-body bake cancels the render (`cancelRender`) in both compositions |
| `<ToonSequenceComposition sequence scenes resolveAudio? muted? debug?>` | Multi-shot sequence with transitions; shot audio is cut at shot boundaries. In both compositions each sound plays at `audioGain` (fades, loops, ducking under speech), the same levels as `toon video`. `debug` renders the instrumentation strip read by `toon doctor` |
| `toonSequenceMetadata(sequence, scenes)` | Composition metadata for a sequence |
| `ToonCompositionProps`, `ToonSequenceCompositionProps` | Props types |

## `@anime-studio/rigid`

| Export | Description |
|---|---|
| `prepareScene(doc, assets): Promise<CompiledScene>` | `compileScene` + rigid body bake |
| `bakeRigidBodies(scene): Promise<CompiledScene>` | Deterministic Rapier simulation of props (grabs, releases, impulses, character colliders, ground surfaces as polylines); sets `scene.rigid` (replacing a sampler from an earlier bake). Sample `i` is the state at `i / rate` for every body: a held prop is sampled where the scene itself places it in the hand at that time — anchor, `fit` and the anchor's `turn` included — and leaves the hand with the hand's velocity and spin (or the release's `velocity`); a released `kinematic` prop goes back to following its tracks; rotations between samples are interpolated the short way round across ±180° |
| `sceneHasBodies(scene)` | Whether any prop has a `body` |
| `initRapier()` | Loads the WASM module once |

## `@anime-studio/lipsync`

Re-exports the pure helpers from core, plus:

| Export | Description |
|---|---|
| `alignTextToAudio(text, samples, sampleRate, opts?)` | Known text distributed over the voiced segments of audio |
| `voicedSegments(samples, sampleRate, opts?)` | Voiced `[start, end]` ranges |
| `cuesFromJapanese(text, { start?, duration? })`, `JapaneseCueOptions` | Viseme cues for Japanese text (romaji or kana, mixed is fine) spread over `duration` seconds from `start` (without a duration: about 7.5 morae a second): one cue per mora on its vowel's viseme letter (`JAPANESE_VISEMES`), the lips closed (`A`) for the first 30% of a mora after m, b or p, `H` for the moraic n, a held stop for a doubled consonant, rests at spaces and punctuation (longer at `。.!?`) and `X` at the end; equal neighbours merged. For a character with `visemes: "japanese"` (the anime default) |
| `japaneseMorae(text)`, `Mora` | Splits romaji or kana into morae `{ mouth, close?, weight }` (`mouth` a `JapaneseMouth`; `close` the lips closing first for m, b, p; `weight` its length in morae — long vowels `ā` / `aa` count twice, pauses 0.8, sentence ends 1.6) |
| `kanaToRomaji(text)` | Hiragana and katakana to Hepburn romaji (small ゃゅょ, っ doubling the next consonant, ー repeating the vowel); other characters are kept |
| `JAPANESE_VISEMES`, `JapaneseMouth` | The Japanese mouths as the viseme letters a character draws them with: `a` D, `i` B, `u` F, `e` C, `o` E, `n` H, `closed` A, `rest` X |
| `PRESTON_TO_JAPANESE` | Each Preston Blair letter (A–H, X) and the Japanese mouth it is drawn as on a `visemes: "japanese"` face — so cues from `alignTextToAudio` or Rhubarb play on an anime face unchanged |

### `@anime-studio/lipsync/node`

| Export | Description |
|---|---|
| `lipsyncFile(path, { text?, language?, engine? })` | One-stop lip sync: `rhubarb` (if installed; phonetic recognizer for non-English), `align`, `amplitude`, or `auto` |
| `rhubarb(path, { dialog?, recognizer?, language?, binary? })` | Runs Rhubarb Lip Sync |
| `findRhubarb(binary?)`, `hasRhubarb(binary?)` | Locates Rhubarb (`RHUBARB_PATH`, PATH, `~/.local/bin`) |
| `readWav(path)`, `decodeWav(bytes)`, `wavDuration(path)` | WAV decoding (8/16/24/32-bit PCM, float) |

## `@anime-studio/import-svg`

| Export | Description |
|---|---|
| `importSvg(svg, { name? }): { doc, warnings }` | Layered drawing → character by naming convention (`bone:`, `part:`, `switch:`, `skin:`, `anchor:`, `origin`; a drawn `bone:root` places the root bone itself). Skins take `fill` / `stroke` / `stroke-width` the way a browser resolves them: inherited from enclosing groups, the `style` attribute (Inkscape, Illustrator) winning over presentation attributes, black when nothing sets a fill, as in SVG; stylesheet classes on a skin are warned about, not applied. `width` / `height` accept absolute units (`px`, `mm`, `cm`, `in`, `pt`, `pc`); numbers are tokenised like SVG (`translate(10-5)`, `matrix(.5 0 0 .5-10 20)`). Nothing unreadable (relative units, malformed transforms, viewBox or coordinates) ever reaches the document as `NaN` / `null`: it is skipped with a warning naming the element. The drawing is untrusted input: `<script>` and `<foreignObject>` elements are not imported (a warning each), and every piece of markup copied into the character (parts, switch variants, `defs`, `<style>`) goes through `sanitizeSvg`, with a warning naming the element that lost something |
| `parseTransform(attr, warn?)` | SVG `transform` attribute → matrix. Functions it cannot read (unknown name, wrong argument count, non-numeric arguments) are reported through `warn` and skipped, so the matrix never holds `NaN` |

## `@anime-studio/import-psd`

Layered raster drawings → characters, with the `import-svg` naming convention (`bone:`, `part:`,
`switch:`, `skin:`, `anchor:`, `origin` layer and group names). Pure TypeScript (`fflate` for zip
and deflate); runs in Node and browsers.

| Export | Description |
|---|---|
| `importLayered(bytes, { name?, threshold? }): { doc, warnings }` | A PSD, PSB or OpenRaster file → character, the format detected from the bytes. Parts embed their layers' pixels as `<image href="data:image/png;base64,…">` cropped to what is painted, placed where they were drawn relative to the origin, with the layer's opacity. A `bone:<id>@<parent>` layer is a painted stroke from joint to tip (measured along its principal axis, the ends taken half the stroke width in from the tips; the end nearer the parent is the joint; a dot is a zero-length bone); `anchor:` and `origin` are dots (their centre). `switch:<part>/<variant>@<bone>` layers become a switch part (the topmost variant is the default). Raster art cannot be skinned: a `skin:` layer is imported as a rigid part on its first bone (warned). Unnamed visible pixel layers become rigid parts on the root. Hidden layers are skipped (warned), except switch variants and markers. `threshold` (0–255, default 8) is the alpha above which a marker pixel counts as painted |
| `importPsd(bytes, opts?)`, `importOra(bytes, opts?)` | The same for a known format |
| `readLayered(bytes): LayeredImage` | Reads a PSD/PSB or ORA into a format-independent layer tree. A Krita `.kra` is recognised and rejected with an error saying to save as `.ora` or `.psd` |
| `readPsd(bytes)`, `readOra(bytes)` | The two readers. PSD/PSB: RGB or greyscale, 8 or 16 bits per channel, raw / RLE / ZIP / ZIP-with-prediction channels, groups from section dividers, Unicode layer names; layer masks, adjustment layers and effects are not applied; other colour modes and depths throw a message. ORA: `stack.xml` (nested stacks, `visibility`, `opacity`, `composite-op`, `x` / `y`) with PNG layers |
| `layeredFormat(bytes)` | `"psd"`, `"ora"` or `undefined`, from the file signature |
| `layersToToon(image, opts?)` | The conversion step on its own (a `LayeredImage` from any source) |
| `decodePng(bytes)`, `encodePng(rgba)`, `pngSize(bytes)` | PNG helpers (decode: every colour type and bit depth, interlaced, `tRNS`; encode: RGBA 8-bit with per-row filters) |

Types: `LayeredImage { width, height, layers }` (top first), `Layer { name, hidden, opacity, blend,
children?, image? }`, `Rgba`, `LayeredImportOptions`, `LayeredImportResult`.

## `@anime-studio/lottie`

Characters and scenes → Lottie (bodymovin) JSON.

| Export | Description |
|---|---|
| `lottieFromScene(scene, { from?, to?, fps?, name?, bones?, maxVariants? }): { lottie, warnings }` | A compiled scene (`compileScene`, or `prepareScene` from `@anime-studio/rigid` for rigid bodies) as a Lottie animation. Every frame is evaluated with `evaluateScene` and sampled: render-tree groups become null layers their children are parented to; with `bones` (default true) each actor's parts hang on one null per bone, so bones carry the motion and parts sit still on them; transforms (position, rotation, scale, skew) and opacity are keyframed per frame, keys a straight line already gives dropped, held values as hold keyframes. Art becomes Lottie shapes once per distinct drawing; a switch part's variants are separate layers shown in turn with stepped opacity (more than `maxVariants`, default 32, distinct drawings in one node: left out, warned); paths recomputed every frame (skinned, hose, morph, 2.5D solids) become animated paths, subdivided when their vertex counts differ; embedded PNGs become image assets; z-order changes duplicate a layer slot. Not exported (each warned once): lighting overlays, cel shading, line boil, filters, masks, clip paths, text, CSS classes, audio |
| `lottieFromCharacter(doc, { clip?, width?, height?, scale?, background?, fps?, … }): { lottie, warnings }` | One clip of a character (default the first) on a `width` × `height` canvas (default 512 × 512, fitted like `previewScene`; transparent unless `background`), one cycle at `fps` (default 30) so a looping clip loops seamlessly; with physics the cycle after two cycles of settling. Throws on an unknown clip |
| `validateLottie(json): LottieIssue[]` | A structural check (top-level fields, layer types and timing, unique indices, existing parents without cycles, transforms, shape items, keyframe order and value sizes, image assets). Catches what makes players fail or draw nothing; it does not render |
| `svgToPieces(markup, { defs, warn })` | SVG markup → Lottie shape groups and image pieces, bottom first: `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `use`, embedded `image`; solid and gradient fills (`objectBoundingBox` / `userSpaceOnUse`), strokes with caps, joins and dashes, inherited presentation attributes and `style` |
| `collectDefs(markup, into?)` | Every element with an `id` in some markup (for `url(#id)` and `<use>`) |
| `pathToBeziers(d)` | An SVG path → Lottie beziers (arcs converted to cubics) |
| `parseColor(value)` | A CSS colour → `[r, g, b, a]` in 0–1 |
| `decompose(m, prevRotation?)`, `compose(t)` | A 2D matrix ↔ Lottie transform (position, rotation, scale, skew with axis 0); rotation unwrapped against the previous frame |

Types: `LottieAnimation`, `LottieLayer`, `LottieShape`, `LottieProperty`, `LottieBezier`, …
(`types.ts`), `LottieOptions`, `CharacterLottieOptions`, `LottieResult`, `LottieIssue`, `Piece`,
`ConvertContext`, `Decomposed`.

## `@anime-studio/kit`

Building blocks for storybook cartoon characters that share one bone layout (hips, body, head,
pupils, armF1/armF2/handF, armB1/armB2/handB, legF1/legF2/footF, legB1/legB2/footB), so the
gesture clips, emotions and the director work for every character.

| Export | Description |
|---|---|
| `mouthPath(L, R, open, smile, round, style?, sag?, name?)`, `mouthShapes(L, R, scale?, style?)`, `cupFrame(L, R, open, smile, round, style?, sag?)`, `MouthStyle` | Morph-compatible mouth (visemes A–H plus `smile`, `frown`, `grin`); `style.symmetric` lifts both corners alike (a face seen from the front; by default the far corner lifts more, a profile), `style.lift` scales how high they go (small mouths), `style.lifts: [L, R]` scales each corner's own lift (a face turned towards a profile lifts the far corner under the nose less and keeps the smile on the near one), `style.visemes: "japanese"` draws the letters as the Japanese vowels (`JAPANESE_MOUTHS`; `mouthInside` follows), `style.table` adds or replaces shapes (`{ name: [open, lift, round, sag?] }`, a negative round pulling the corners out, `sag` lowering the top lip's middle so the corners can rise high while it stays low — the anime registers' grin and shout). `style.shape: "cup"` draws the anime mouth instead of the pointed lens: a nearly flat top lip over a round U (a "D" lying down; a round shape — `o`, `u` — arches its top lip too: an oval), as two cubic curves, the corners and the depth of the opening the lens's (the same table; `smile` a closed line); `style.lens` names the shapes a cup mouth still draws as the lens (adventure's crescent `grin`), in the cup's commands; `cupFrame` gives a cup shape's corners, the heights its lips pass through and its control points' insets |
| `eyeArt(spec)`, `eyeWhite`, `eyeArc`, `eyeLid`, `eyeSwitch(bone)` | Storybook eyes: open, wide, closed, happy, half-lidded, pupils |
| `browShapes(eyes, rad, lift?)` | Brow morph (up, sad, cross, smug) |
| `limbBones(o)`, `limbIk` | Arm and leg chains with flat feet; hand IK off by default (hand-holding) |
| `humanCharacter(look, opts?)`, `humanLook(look)`, `humanInfo(doc, look, opts?)`, `HumanLook`, `HumanHair`, `HumanOutfit` | An anime human from a short description — `name`, `skin`, `hair` (`spiky`, `mane`, `messy`, `ponytail`, `cap`, `short`, `curly`, `hood`, `long`, `twintails`), `hairColor`, `iris`, `outfit` (`tee`, `hoodie`, `gi`, `coat`, `armor`), `top`, `topDark?`, `pants`, `shoes`, `accent?`, `glasses?`, `cape?`, `bulk?`, `build?`, `female?`, `bottom?`. `humanLook` maps it onto a `CartoonLook` (spiky/mane → `animeSpiky`, messy/short/hood → `animeShort`, ponytail → `animePonytail`, long → `animeLong`, twintails → `animeTwintails`, curly → `afro`, cap → `animeShort` under a cap turned back in the `accent` colour; hoodie/gi/armor → a `jacket` over `topDark`, coat → `blazer`; `iris` the eye colour; `female` defaults to true for ponytail, long and twintails; `bulk` ≥ 1.15 a grown-up build) and `humanCharacter` builds it with `cartoonCharacter(…, { style: "anime", ...opts })`: the 2.5D pipeline (twelve angles, 3D gestures, every cartoon clip, emotion and control), anime proportions, hair and eyes, Japanese mouths. `humanInfo` is `cartoonInfo` for it. `hairTip`, `headband`, `scarf` and `glow` are not drawn on the 2.5D figure |
| `humanClassic(look)` | The previous `humanCharacter`: the flat anime-style drawing from the same `HumanLook` (views `profile` and `front`; no `back` drawing — asked for one, it stays in profile), switch hands, every kit clip (including the personality walks), emotions (plus `dead`, `determined`, `calm`, `excited`), a `look` aim, `face` anchor, flowing hair/cape physics, `hairTip`, `headband`, `scarf`, `glow` (`long` drawn as `mane`, `twintails` as `ponytail`) |
| `cartoonCharacter(look, { pitch?, style?, anime?, anatomy?, visemes? })`, `cartoonInfo(doc, look, opts?)`, `styledAnatomy(anatomy, style, look?)`, `CartoonOptions`, `CartoonStyle`, `CartoonLook`, `CartoonBuild`, `CartoonHair`, `CartoonHat`, `CartoonTop`, `CartoonBottom`, `CartoonShoes`, `CartoonPattern` | A TV-cartoon human (long thin limbs, big sneakers, oval eyes with small pupils, thick filled brows, a nose with volume) from a description: `build` (`child`, `kid`, `teen`, `woman`, `man`, `big`, `elder`), `heavy?`, `tall?`, `female?`, `skin`, `hair` (`bowl`, `sidePart`, `afro`, `puffs`, `ponytail`, `long`, `perm`, `mullet`, `buzz`, `bald`, `bun`, `braids`, `rollers`, `tuft`, `receding`, `slick`, `bob`, `curtains`, `spiky`), `hairColor`, `jaw?`, `nose?`, `top` (`tee`, `stripes`, `polo`, `shirt`, `tank`, `jersey`, `blouse`, `dress`, `overalls`, `jacket`, `cardigan`, `blazer`), `topColor`, `top2?`, `pattern?` (`stripes`, `pinstripes`, `checks`), `bottom` (`pants`, `shorts`, `bermuda`, `skirt`, `longSkirt`), `shoes`, accessories (`hat`, `glasses` / `"sun"`, `tie`, `sweater` over the shoulders, `necklace`, `suspenders`, `watch`, `apron`, `pocketItem`, `earItem`, `earrings`, `backpack` — `{ shape?: "pack" \| "box" \| "coffin", color, trim?, emblem? }` (`CartoonBackpack`): a school backpack, a courier's thermal delivery box or an upright hexagonal coffin on the back, two straps in `trim` over the shoulders, down the chest and round under the arms, `emblem` the pack's pocket, the box's square plate or the coffin's cross; solids on the torso's bone like the legs' — under the body's drawing from the front and the sides (`backpack`), over it from behind (`backpackBack`, the arms hidden behind it by depth), the straps over the torso where nearer (`backpackStraps`); it widens `cartoonInfo`'s measured `extent`, not `depth`) and face details (`moustache`, `goatee`, `freckles`, `wrinkles`, `stubble`, `flushed`, `lipstick`, `noseColor` — the whole nose one colour: a clown's red ball with `nose: "round"`). A 2.5D rig (`rig3d`): heads, hair and torsos are volumes drawn at twelve angles — `front`, `half`, `q24`, `profile` (three-quarter, the main view), `q50`, `q64`, `q77`, `side`, `q112`, `away`, `q158`, `back` — seen from `pitch` (degrees: the room camera's), the limbs posed in 3D and projected for the view (a sitting pose reads from any side), the legs, hips, skirt and shoes as a `solid` part (`legs`: thighs and shins as cones with round knees, shorts and socks over them, a seat between the hip joints, a skirt hugging both thighs to just above the knees (`longSkirt`: down the shins), one cloth spanning the gap between the legs as they part (bands across the thighs, the knees and, long, the hem: it never splits into trouser legs in a stride), shoes as volumes on 3D feet — an upper on a sole, heels, flip-flops and sandals with straps; the torso an occluder — drawn over the torso only where nearer: a lap facing the camera, legs hidden behind a body turned away; cel shaded from every angle and pose), gestures in 3D (texting — a phone used in one hand at the lower chest, the head bent 24° — and textingTwo — both thumbs —, phone, smoke, drink, think, facepalm, cry, wave, scared, clap, cheer, pointUp, jump, toss, teeter, flap, dance, stance, shrug, point, present, talk, sing, read, laugh: raised arms go up beside the head for the rig's own proportions — opened out from the vertical by the least angle at which the whole arm is clear of the head as drawn from the views facing or turned away from the camera, a big head or big hair on short arms out wide, never folded back over the skull — and travel to and from there round the arm's own side, never up across the face; the clips whose hands never go to the face are marked `clear` (the engine keeps them off the head from every other angle too), the face-contact ones (drink, smoke, facepalm, cry, think, phone, texting, read) keep their contact; every key and in-between placed in the clip's own pose at that moment (its lean, the head's nod) and kept out of the head as drawn (`rig3d.keepOut`) — a target inside is pushed to the surface (`facepalm`, `think`, `cry`: the hand rests on the face) or a little past it, and where the arm would still cross the head (a hand out of reach above a big head, a forearm across the face) the nearest place where the hand, the elbow and the middle of the forearm are all clear is used, the elbow's way tried out to the side too, for any anatomy; the arm tracks are 3D reaches to body points — the ear, the mouth, the eyes, above the head, in front of the chest — for the rig's own proportions, never a 2D swing going round the front), a head turned on its own carrying the points props fit to (ear, mouth, eye, top: the `head` control sets them), teeth and tongue clipped by the mouth, a narrower mouth (`face.mouthW` 0.28) clear of the nose in every expression and viseme and every combination of them, a mouth that reads turned towards a profile (`q24` to `side`, the TV-cartoon styles: `modern`, `painted`, `flat`) — at least `CARTOON_MOUTH_TURNED` (0.8) of its front width, its near corner out over the cheek and its far end at the front of the face, the far corner lifting less under the nose so a smile and a frown bend the near one, and its visemes opening to `PROFILE_TALK` (0.11) of the head's height for `D` (C, E, H ≥ 6%), down past the chin's outline if they must (the jaw drops), never into the nose; the rest mouth and the expressions keep the rules, a dress or skirt carrying on from the torso with no seam (`seamless`), heads and faces drawn nearly level (30% of `pitch`: seen from above, the nose would come down over the mouth) and put back on the neck — the `head` and `face` anchors, the `top` point, the pupils' pivot, the ponytail's bone and `cartoonInfo`'s height are projected the same way, so they sit on the drawn head at any pitch, the nose drawn over the mouth (seen from three-quarters it hides the far corner), stubble on the chin, jaw and upper lip only, a head that turns on its own (`head` control: any drawn angle or a mirrored one, `~q50` looks the other way; `null` follows the body's `view`), sleeves as hulls wrapping the limb, a watch as its own solid per wrist (see Sitting); the head hides the arms as drawn — cranium and jaw — and is drawn over the shoulder's half of the upper arms and the short sleeves whatever their depth (`under` / `over`, `SHOULDER_UNDER` = 0.5 of the upper arm from the shoulder: a shoulder turned towards the camera never covers the jaw), the elbow's half and the forearm keeping their depth — a phone at the ear, an elbow raised in front of the chest bringing something to a mouth gaping under a dropped jaw is drawn over the chin; each arm is its own solid (`arms`: the near arm, `armsB`: the far one, the other arm an occluder in each — as a cut-out animator keeps the far arm on its own layer): while the far upper arm is behind the torso (`rig3d.chains`, margin 2, `limb: false`) `armsB` is drawn before the body's whole drawing, so the torso's outline covers where it goes in (no sliver along the outline, no stump cut off by the torso's volume), and in its place, composited by depth, otherwise; `rig3d.torso` (the torso occluder's ellipsoids) and `torsoGap` (the arm's half width) turn on the torso clearance (FORMAT §2.6b): a far arm hanging along the torso's outline swings clear of it or tucks behind it; runs drawn in `q64` (`meta.views.travel`); with cel shading and coloured lines (`withTones(palette, { ink? })`: every colour gets `<key>Shade` and `<key>Line` — with `ink`, every `<key>Line` and the `ink` key are that one ink — and `<key>ShadeLine` = `<key>Line`, so a shade used as a base colour is outlined like its colour; a palette without `skin` — furniture — gets no undefined entry); follow-through springs on the forearms and head, a ponytail on a spring, bouncing big hair; gestures through `fluid`; the personality walks `sneak`, `strut`, `tired`, `march`, `scaredRun` (from its walk and run, scaled by its leg length). `cartoonInfo(doc, look, opts?)` measures it for the director: `rigInfo`'s measured `extent` and `height` (the character as drawn at rest in the `profile` view — the head as big as the anatomy makes it, hair, a cap's peak, a belly) and `depth` from the anatomy's `body.depth` (front grown by `heavy`). Accessories are made for the head as drawn: a hat's bottom never comes below the forehead line, just above the brows wherever the anatomy puts them (a cap's peak follows the crown's front there), and it sits on the hair — an ordinary haircut shows only below the hat's band, never through or round the crown (big hair — `afro`, `puffs`, `perm`, `long`, `braids` — keeps its volume round the hat); glasses are a rigid frame in front of the face built from the face's own measures — each lens round its eye, no wider than the room between the eyes (a bridge) and the front of the face allow, the frame at the eyes' depth curving back with the face, its arm to the near ear; a veil is a dome over the cranium as drawn; earrings and `earItem` sit on the ear. `style`: how it is inked and painted — `"painted"` (lines in a dark tone of each colour and in their own weights, cel shadows, tapered arms with round elbows and puffed short sleeves, round shoulder caps, fists at rest) or `"flat"` (a flat TV cartoon: one near-black ink `#1b1b1b` and one line weight 2.4 for every line — outlines, seams, lips, hands — flat colours with no cel shadow, tube arms of one width with the sleeve flush with the arm (a hem line) and no shoulder caps, open hands at rest), wide eyes (bigger and closer together, a dot pupil with no glint), a slouch (shoulders a little lower, elbows bent back, hands forward) and a bigger head on a thinner neck (more on children: `styledAnatomy(anatomy, style, look?)` is the look's anatomy as the style draws it, and travels in `meta.anatomy`), or `"modern"` (the default when `style` is left out: a modern TV cartoon — one dark ink, one thin even line 2.4 for every line, flat colours, no blush; `proportions: "tv"`: a natural figure about five heads tall (fewer for the young), narrow hips the torso goes straight down into, the trousers straight tubes as wide as the hips, bare legs tapering to a slim ankle, thin tapering arms hanging just clear of the torso to mid-thigh, simple shoes on a flat sole (an upper high round the ankle and lower over the toes, wider than the ankle), four-finger hands drawn as one silhouette welded into the forearm (`cartoonHands(at, { wrist, cuff?, mirror? })`: no line across the wrist, a cuff line out of a long sleeve) with the thumbs towards the body from the front and from behind (the `handF` / `handB` switch parts carry mirrored drawings of `open`, `fist` and `point` as `alt`, shown in `front` / `half` / `q24` for the far hand and `q158` / `back` for the near one; `grip` keeps its drawing), the shirt's hem one ink line and the torso's side lines running on into the trousers' (the legs' tops a line's half width inside the torso's bottom, a heavy body's belly closing above hips as deep as the thighs), a long skirt with a flat hem (a slab round each shin squares the cloth off, following the legs); a longer walk for the long legs (the feet 0.46 of the leg apart at the contact, 0.84 s a cycle, the hips dropping into each step, the head a touch late); `eyes: "round"`: big round eyes nearly touching, a small dot pupil, thin brows; fully side-on (`side`) the face keeps its near eye and brow, its mouth, a moustache and glasses (one lens round the eye, half the bridge), drawn as from 68° — the classic cartoon profile; the neck straight up from the middle of the shoulders to the middle of the skull, its base inside the torso's top from every side), or a `CartoonStyle` `{ ink?, shade?, line?, limbs?: "tapered" \| "tube", hands?: "fist" \| "open", eyes?: "oval" \| "wide" \| "big" \| "round" \| "anime", posture?: "upright" \| "slouch", proportions?: "normal" \| "bigHead" \| "cartoon" \| "tv" \| "anime", blush?, visemes?: "preston" \| "japanese" }` picking each (refining `painted`). **Gape** (a cartoon mouth opened to swallow something whole, scream, yawn big): a `gape` morph shape on `mouth`, `teeth`, `tongue` and on the jaw parts `jaw` (skin), `jawShade` (cel-shaded looks) and `jawLine` (the lower head's outline), in every view with a face and its mirror; the weight is continuous — `1` a big gape (≈ 2.2× viseme D tall, ≥ 1.25× as wide, upper teeth on top, tongue low, chin ≈ 0.45 head radius lower), `2` (`GAPE_FULL`) the jaw unhinged (mouth as wide as the head, chin ≈ 0.9 head radius below its rest, cheeks rounded out to the head's width) — every weight in between, and a close from 2 to 0, a valid shape (`morphTowards`); the top lip stays clear of the nose in every view, below it passes the rest chin by design and the lower head follows (drawn over the head from its own outline). Drive it with `controls.jaw` (pose control, poses `gape` / `shut`, weighted `{ "gape": 2 }`; it also turns the invisible 3D `jaw` bone, `JAW_TURN` per weight, so the head's occluder follows the dropped chin), `controls.emotion: "gape"` (gape 1, eyes `wide`, brows `up`, head −4°, the jaw bone; weighted too) or the viseme control (`"gape"` / `{ "gape": w }`, morphs only); `parts.<id>.morph.gape` drives one part only. Visemes of `say` add on top: fine up to gape ≈ 1, keep `say` off while unhinged. Caveats: a faint seam on cel-shaded looks at partial weights, a sleeve corner over the jaw on very big heads above 1.5, a goatee that does not move with the jaw |
| Anime style (`cartoonCharacter`), `CHIBI_HEADS`, `FACE_FX`, `JAPANESE_MOUTHS` | `style: "anime"` (also a `CartoonStyle` field set: `eyes: "anime"`, `proportions: "anime"`, `visemes: "japanese"`): one dark plum ink `#2a2233`, line 2.2, cel shading, tapered limbs, open hands, upright. **Proportions** (`proportions: "anime"`): six heads tall for a teen (6.4 a woman, 6.7 a man, 6.5 big, 6.2 elder, 4.8 kid, 4 child, 2.7 baby), long legs (0.66 of the height below the head), a short slim neck, narrow waist, a shoulder line sloping from the base of the neck down to the shoulders' ends, slim tapering arms (the upper arm about a twentieth of the height across) and legs that still read as limbs, a smaller pointed jaw (`jaw: "pointy"` unless the look sets one). **Shading**: the face is flat skin — only a rim down the far cheek and under the jaw is in shadow, with the hair's cast shadow (`PieceOpts.shadeAt` sets how far a surface turns from the light before it is shaded); both hands are painted in the skin's own colour in every shaded style. **Eyes** (`eyes: "anime"`, the modern TV-anime register): each eye wider than tall (about 1.4 : 1) and about 13.6 % of the head's height for a teen or a woman (a man's 11.4 %, narrower, a smaller iris and pupil, no lash flicks; a child's 16.7 %, set lower), the eye line about half the head, about one eye width apart. No outline round the eye: a tapered upper lash line, thickest over the outer half, with a small wing turning down (two lash flicks and a thin lid crease on a woman); a short thin lower line under the outer half; the white filled, a light lid shadow at its top; the iris a vertical oval half the eye's width and as tall as the eye, its top hidden under the lid and its bottom on the lower lid, a darker top (the lid's shadow), a lighter bottom, a pupil, a big and a small shine with no outline on the same side in both eyes (`eyeColor` on the look: `iris`, `irisDark`, `irisLight`, `irisDeep` palette keys; default brown). Closed and happy eyes are the tapered lid line (down, or an upward arc); `half` lowers the lid with its lash line. Thin tapering brows (closer to the eye on a man), a nose drawn as one short tick facing the camera (the tip and bridge from the side), a short mouth a third of the way from the nose to the chin; seen from three-quarters the far eye is narrower near the far contour, fully side-on one eye. Each eye of each angle is its own set of parts on its own bone (ids end in `-0` / `-1`: `eye<suffix>_<variant>-<i>`, `pupils<suffix>-<i>`, `lash<suffix>_<variant>-<i>`, `lids<suffix>-<i>`, on `eyeB<suffix><i>`; the iris on `irisB<suffix><i>` under `pupils`, so the gaze moves it); the `eyes` switch keeps the variants (emotions, blinks) and draws nothing itself. **Hair**: `animeSpiky`, `animeShort`, `animeLong`, `animePonytail`, `animeTwintails` (any style): tapering locks as volumes — bangs falling over the forehead (the middle lock longest, brows showing through the gaps), side locks in front of the ears, a cap over the cranium, back locks; `animeLong` falls to the mid-back in pointed locks, the ponytail and twintails on springs with ties in the `accent` colour; a ring of light across the crown (`hairLight`: a smooth upper edge, the lower one in points, tapering to nothing at both ends) and smooth cel shading from every angle. **Eye variants** (every style): `dot` (blank dots), `squeeze` (`><`), `spiral` (dizzy), `sparkle` (starry: star shines), `teary` (a welled-up wet eye). **Face details** (`FACE_FX`: switch parts `blush` — hatching on the cheeks —, `tears` — `well` along the lower lids, `stream` down the cheeks, or `both` —, `sweat` — a drop by the temple —, `vein` — the cross-shaped anger mark on the forehead —; default `off`; drawn per head angle, gated by the head's view). Driven by the `faceFx` pose control (`none`, `blush`, `sweat`, `vein`, `teary`, `tears`, `crying`) and by the **anime emotions** added to `emotion` for every cartoon style: `dizzy` (spiral eyes, sweat, head tilted), `teary` (teary eyes, tears welling), `crying` (teary eyes, both tears, an open sad mouth), `flustered` (wide eyes, blush, sweat), `embarrassed` (blush, a small smile, head tilted), `starry` (sparkle eyes, a grin), `blank` (dot eyes), `wince` (`><`), `fuming` (vein, crossed brows), `nervous` (sweat, a weak smile) — `validateScene` lists them and suggests them for typos. **Japanese mouths** (`visemes: "japanese"`, the anime default, an option of any style): the viseme letters drawn as the vowels (`JAPANESE_MOUTHS`: `[open, lift, round]` per letter — D a, B i, C e, E o, F/G u, H n, A closed), small and soft, the teeth a thin band. **Anime mouths** (anime eyes, every register) are cups, not lenses (`MouthStyle.shape: "cup"`): a flat top lip over a round lower edge, a dark inside, a tongue mound, the teeth one even band (none in `o` / `u`), a fine lip line (0.7 of the outline; `adventure` 0.6), a closed line for `smile`; on a face turned away the mouth keeps at least 0.62 of its front width — where the far corner goes round the face the near one moves out over the cheek — and `gape` is the small shock mouth inside the face (`ANIME_GAPE`: wider than tall, no teeth, the chin barely dropping — the wide eyes carry the shock), `scared` opens the mouth a little with its corners down; long hair behind the far cheek of a turned face stays behind it (no strokes over the cheek's outline); drive them with `cuesFromJapanese` (`@anime-studio/lipsync`) or any Preston Blair cues. **Chibi** (`proportions` pose control, every cartoon style): `chibi` shrinks the body to half (the root bone scaled 0.5; the 3D limbs and solids scale with it, feet on the ground) and grows the head so the figure is `CHIBI_HEADS` (2.6) heads tall; `normal` is the figure as built; a pose action with a `duration` swaps between them over a few frames. On anime faces `chibi` also grows each eye about its own middle to about a quarter of the head's height (×1.75 at most, lowered a little) and lifts the brows (`browsB`). Caveats: the legs keep their proportion (uniform scale, not stubby chibi legs), and the head's arm occluder does not grow with the head |
| Anime registers (`cartoonCharacter`), `animeStyle(register)`, `ANIME_REGISTERS`, `AnimeRegister` | `anime` on `CartoonOptions` (with `style: "anime"`; also `CartoonStyle.anime`, `humanCharacter` and `humanInfo` options) picks the drawing tradition: `"tv"` (the default: the modern TV-anime register above, byte-identical to leaving it out), `"adventure"` or `"film"` (`ANIME_REGISTERS`). `animeStyle(register)` is the register as a `CartoonStyle` to refine (`{ ...animeStyle("film"), line: 2 }`). **`adventure`** (shōnen adventure TV): a near-black ink `#16121a` at 2.9; round eyes about 14 % of the head (a child's 17.5 %: determined, not startled) — a white with a heavy upper lid line, its top a little flattened and running past the outer corner, a thin lower line broken off short of the corners, a small black ink pupil set a little up and towards the nose with one tiny glint, no coloured iris (a woman's lid gets a lash flick); thick angular brows that move a lot (`cross` for angry); a one-stroke nose; a thin lip line (0.6 of the outline); for `happy`, `joy` (eyes closed in arcs), `excited`, `starry` a very wide crescent grin, its corners high towards the cheeks, filled by one white tooth band with a thin gap between the rows and five fine tooth lines, only tiny dark wedges at the corners; a big open `shout` for `angry` and `fuming` with a red-brown inside, the tongue and the upper teeth; `surprised` a wide o; both narrow and open less as the head turns away (the far half goes round the face); hair locks as straight cones ending in sharp points (jagged clumps over the forehead, the side locks keep their bend round the cheek), no shine; clothes saturated ×1.25; a wiry, long-limbed body (slim upper arms and thighs, longer legs, a little longer arms, bigger hands for big fists, broader male shoulders). **`film`** (hand-drawn feature film): a round soft face (`jaw: "round"` unless the look sets one), a little fewer heads (a teen 5.6, a child 3.7); small dark oval eyes about 10 % of the head set about two eye widths apart, one glint, an upper lid line on girls and grown-ups only (a boy's or child's eye is the dark oval alone); thin brows set high, a clearly darker shade of the hair (drawn over the bangs); a tiny nose with a flush on its tip; rosy cheeks (`blush`); a calm closed mouth that opens into a big D with a tongue for `joy` (no teeth), `smile` a soft closed curve; hair in large masses with round clean clumps and one soft highlight band, a lighter tone of the hair; coloured lines (`ink: ""`: each line a darker shade of its fill) at 1.8; the cel shadow softened halfway back to its colour; clothes muted towards a warm grey; the iris colour darkened towards a deep brown. Every view, mirror, eye variant, emotion, chibi, Japanese viseme, blink and look-at works in both. Caveats: the adventure grin and `shout` are held to the face's nose rule, so seen from three-quarters they are smaller, and the shout is big but not jaw-dropping (use `gape` for that) |
| Wardrobe and builds (`cartoonCharacter`) | `build: "baby"` (a big head on a small round body); `hat`: `top`, `bowler`, `cowboy` besides the caps; `veil` (a bridal veil from the top of the head down the back), `boutonniere` (a flower in the lapel), `cape` (from the shoulders down the back to the knees), `pattern: "polka"`; short hex colours (`#333`) work. Gestures `gamepad` (a controller in both hands, thumbs busy), `cue` (leaning over a pool table, the far hand stroking), `groove` (dancing: hips swaying with a bounce, hands up in turn) |
| `cartoonAnatomy(look)`, `checkAnatomy(anatomy)`, `THIGH_R`, `CartoonAnatomy`, `AnatomyIssue` | A character's anatomy as one document: `body` (hip height, torso, neck, head radius; shoulders, waist, hips, depth), `limbs` (`arm`: diameters at the shoulder and the wrist; `leg`: the shin's thickness at the knee and the ankle — the thigh is drawn thicker, `THIGH_R` (0.8) × the knee value in radius at the hip, 1.6 × across; `hand` radius, `shoe` scale, `calf`: the swell at the back of the shin), `face` (in head radii from the head's centre: eye height, spacing and size, pupil, brow gap, nose height, size and how far it stands out, mouth height and half width, `mouthMargin`, ear height, chin), `physics` ([stiffness, damping] of the body, forearms, head, ponytail, big hair). `cartoonAnatomy` derives it from a look; `cartoonCharacter(look, { anatomy })` builds from an edited one and keeps it in `meta.anatomy`; `cartoonInfo` reads it back. `checkAnatomy` lists broken rules (`error` / `warning`, with the rule's id): the mouth below the nose with room for a smile (`mouth-nose`), a chin under the mouth (`chin`), the nose below the eyes, eyes apart and inside the face, mouth width, pupil inside the eye, the thighs as drawn inside the hips (`legs-fit`: `leg[0] × THIGH_R ≤ body.hips`), hands that reach the lap seated (`reach`), physics in range; `cartoonCharacter` refuses an anatomy with errors. Every drawn angle is checked too: each mouth shape (expressions and the visemes of speech) stays on the face and clear of the nose as drawn — the corner on the nose's side shortened, the smile flattened, the mouth opened less or lowered until it does; what still breaks is listed in `meta.anatomyIssues` (`mouth-nose-view`), with the anatomy's warnings; the gape (weights 1 and 2) is checked against the nose too (its top lip lowered until clear) and exempt from the chin rule (it drops the jaw by design). A far eye turned well away is left out (no sliver on the face's edge); the nose is drawn over the mouth and over hair at the sides of the face |
| Sitting (`cartoonCharacter`) | Posed in 3D by the director's `sit` (thighs forward, shins down, hands on the knees or in the lap, crossed legs), drawn from whatever angle the seat is turned to. `limbs` (`thin` default, `normal`, `thick`) sets arm and leg thickness; the hand anchors have `turn: 1` (held props turn with the hand); anchors `ear`, `mouth`, `eye`, `top` move with each drawn angle (props fit to them); asymmetric details (a breast pocket and what is in it, something behind an ear, a side part, a shaved line, a boutonniere) stay on the same side of the body facing left: a `side` control (`right` / `left`) swaps in their mirrored drawings, set by the scene from the actor's facing; a wristwatch stays on the same wrist the same way — one `solid` per wrist (`watchF` on the near arm, `watchB` on the far one, behind the same occluders as the arms), the hidden `sideSwitch` part showing the near one facing right and the far one facing left |
| `fluid(clips, { anticipation?, overshoot?, min? })` | Hand-drawn timing for gesture clips: a small move the other way before every big rotation (anticipation) and past the pose before settling (overshoot); loops, `turn` and the knock-down clips (`knocked`, `down`, `rise`: physics, not acting) untouched |
| `mouthInside(L, R, scale?, style?)` | Teeth and tongue morphs with the same shape names as `mouthShapes` (they morph together, hidden when the mouth is closed). In a cup mouth (`style.shape: "cup"`) the teeth are one even band under the top lip (none in a round mouth: `o`, `u`) and the tongue a mound across the bottom, both clipped by the mouth |
| `cartoonHands(at, { r, fill, line?, stroke?, dir?, shade?, detail?, merged?, wrist?, cuff?, mirror? })` | Hands with four fingers and a thumb, as `open` / `fist` / `point` / `grip` variants (same names as `handShapes`); `detail` is the knuckle lines' weight (default 0.7 of the outline's; a flat style draws them alike). `wrist` (the forearm's half width there): three fingers and a thumb as one silhouette welded into the forearm, no line across the wrist (`cuff`: out of a sleeve, a line there); `mirror`: the same hand drawn as the other one, the thumb across the fingers' axis |
| `RoomCamera`, `roomPoint(cam, x, z, h?)`, `floorDepth(cam, y)`, `viewAt(cam, x, z, turn?)` | A room seen by one camera (2.5D, one-point perspective): `{ horizon, vpx, y0, dist }` — the horizon, the vanishing point, the floor line where 1 world unit = 1 px, the camera distance. World x right, z into the room, h up; `roomPoint` gives the screen point and scale, `viewAt` the yaw and pitch the camera sees something at (its own `turn` in degrees plus being off-axis) |
| `floorLines(cam, o)`, `floorEllipse(cam, x, z, rx, rz, attrs)`, `floorPolygon(cam, pts)` | Floors in perspective (screen-space SVG): boards or tiles converging on the vanishing point, a rug |
| `sofaModel(o)`, `crtTvModel(o?)`, `tableModel(o?)`, `FurnitureModel`, `drawModel(model, view)` | Furniture modelled as volumes (a sofa or armchair with cushions, arms and doilies; a CRT TV with its bulge and antenna; a table or stand), drawn like the cartoon characters (cel shading, coloured lines), parts composited per pixel by depth |
| `furnitureRig(model, cam, { x, z, turn? }, name?)` | A piece of furniture placed in a room: its rig drawn from the camera's angle (anchors `seat`, `seat2`… on the projected seats, `top`, `screen`…; `meta.seat.yaw`), and its mark `{ x, y }` and `scale` for the set (`kit.furniture`) |
| `sphere`, `ellipsoid`, `capsule`, `box`, `taper`, `union`, `blend`, `intersect`, `subtract`, `grow`, `above`, `below`, `bumpy` | Volumes (signed distance functions; model space = the front view: x right, y down, z towards the camera) |
| `View` (`{ yaw, pitch }`), `toCam`, `fromCam`, `gridFor(boxes, view, step)`, `cast(sdf, grid, view)`, `contours`, `fieldPath`, `smoothPath`, `project`, `depthOf`, `surfaceZ`, `normal(sdf, p, e?)`, `onSurface(sdf, theta)` | Drawing a volume turned by a yaw around the vertical axis and seen from a pitch above (a number is a yaw): ray marching on a grid (silhouette field, depth, hit points), marching-squares outlines smoothed into curves, points drawn on a surface projected to the view (`visible` when facing the camera) |
| `handShapes(at, { r, fill, ink?, stroke?, dir? })` | Hand variants `open`, `fist`, `point`, `grip` drawn around the wrist, fingers along the forearm (`dir`, default 90 = down): use them as a `handF` / `handB` switch part and pass `hands: true` to `characterClips` |
| `gait(g, arms?)`, `Gait`, `personalityGaits(walk, run, { leg?, foot?, skirt? })`, `skirtRun(g, skirt)`, `characterClips(o)` | Walk/run cycles. The walk cycle: the near foot planted for the first half of the cycle (its target gliding linearly from +a to −a), the far foot for the second, the hips lowest as a foot lands. A run's cycle (`flight`, `heel` or `paw` set): each foot planted for (1 − `flight`)/2 of the cycle — landing ahead by `a` heel first (toe up), flat at once, the last part of the stance rolling onto the ball to push off (`toeOff` degrees, default 35: the ankle rises and comes forward so the ball stays put, no toe dug in) — with both feet off the ground between the steps; the hips lowest at mid-stance (the down) and highest in mid-air, crouched (`crouch`) so the planted leg never locks; the swinging foot kicked up behind (`heel`: 0..0.85 of the leg, default 0.4 — 0.7 brings the heel to the buttocks), driven through under the hips by the knee (`knee`: 1 ≈ the thigh level, a sprint's knee pump), reaching `paw` × `a` past its landing point (default 0.15) and pawing back into it; the far foot the same half a cycle later. `stride` (on the clip) is the body's travel per cycle — the planted foot's speed × the cycle, 2a ÷ the planted fraction (in the walk cycle the planted travel itself, as before) — what the scene's stride matching uses. `Gait`: `a`, `lift`, `dur`, `bob`, `lean`, `armSwing`, plus the run's `flight` (0..0.6: the fraction of the cycle in the air, a run ≈ 0.3, a sprint ≈ 0.45), `heel`, `paw`, `toeOff` and personality options: `knee` (0..1, extra knee lift: the swinging foot up to a quarter of the leg higher, ahead of the hips), `crouch` (0..0.3, hips lowered by that fraction of the leg), `tiptoe` (heels up: feet planted on the balls of the feet, turned toe down 40°, the ankle raised by a constant so nothing slides), `sway` (degrees: the hips roll — `spread` — so the hip over the planted foot rises, the torso rolls back upright; seen from the front / three-quarters on a 2.5D rig), `headLag` (0..0.25: the head's bob that fraction of the cycle late, wrapped round the loop), `armStyle` (`swing` counter-swing (default), `pump` elbows bent pumping, `hang` limp and plumb whatever the torso does, `up` flailing overhead, `run` a runner's arms — the upper arm `armSwing` forward and 0.9 × back, the elbow near a right angle and closing as it comes forward, each arm against its own leg (forward in mid-air after the near foot pushed off), the hand from beside the hip to in front of the chest, short of its middle and never up at the face, the elbow out and the forearm turned in as it comes forward so the bent elbow shows from the front too (not a straight arm bowed out) —, `reach` the panic arms — both flung up and out ahead, each to its own side (≈ 46° out from straight ahead), the upper arm ≈ 35° forward of hanging in the picture (the lean taken into account), the elbow low and bent 56–76°, the forearm about level or rising to an open hand about shoulder height, below the chin: from the front and the back a W of bent arms out past the shoulders, from three-quarters the near hand out beside the shoulder (outside the chest, never across it) and the far one out ahead, from the side both reaching ahead; fluttering up and down twice a cycle a quarter of a cycle apart and pumping a little with the legs; `run` and `reach` are designed in 3D as the upper arm's and the forearm's directions through the cycle and keyed at eight poses a cycle, each solved to `rotation` + `spread` (upper arm) and `rotation` + `turn` (forearm), so they read from every side — from the front each hand stays on its own side of the body, never over the face or the crotch; `sneak` the sneak's hands raised in front of the chest — each upper arm 22° out to its own side (elbows out) and 40° forward of hanging in the picture (the lean taken into account), the elbow bent 100°, the forearm rising forward and in to the hand at about chest height ahead of the shoulder, short of the body's middle and below the chin, the wrist (`hand*.rotation`) bent down −70° ("tiptoe fingers"), creeping up and down a little twice a cycle, the far arm a quarter of a cycle apart and a little lower — designed in 3D and solved the same way), `armLag` (`run` / `reach`: how late the arms come on the legs, fraction of the cycle, default 0.05; the far arm a little later and 0.9 × as big), `flat` (a 2D rig: `run` / `reach` / `sneak` keyed as seen from the side, `rotation` only), `slump` (degrees: the torso bent forward, the head mostly following; negative = chest out), `drag` (0..1: lower lift, the swinging foot trailing low, the toe scuffing), `doubleBounce` (two bobs per step), `creep` (the sneak's cycle, a classic cartoon creep: each foot planted for 0.55 of the cycle — both down a moment as the weight moves over — set down ahead by `a` toe first, turned 18° toe down on its ball, and rolled flat about the ball by 0.06 of the cycle (the ball stays put), flat to 0.46, rolled onto the ball (`toeOff`, default 35°) to lift; the swing peels the foot up behind, raises the knee high (`lift` + `knee` × a quarter of the leg) just ahead of the hips and holds it there (an ease at the top of the step, about a fifth of the swing), then reaches out toe down and sets it down; the hips — crouched — lowest as the weight comes over the front foot and highest as the knee comes up, the torso leaning in 2° more at the low point and the head counter-turned to keep the eyes ahead; `stride` 2a ÷ 0.55, the flat foot's speed × the cycle; with `crouch`, `knee`, `lean`, `slump`, `headLag`), `leg` / `foot` (px: leg length for `crouch` / `knee`, foot length for `tiptoe` and the roll onto the ball (`creep`, runs); defaults 7 × / 0.9 × `a`). `personalityGaits` makes the five personality gaits from a walk and a run: `sneak` (a classic cartoon sneak, not on tiptoe: `creep`, 2 s a cycle, a × 1.9 — big slow steps, farther a cycle than the walk at about half its speed —, lift × 0.8, bob × 0.6, lean + 26°, crouch 0.18, knee 1, `sneak` arms, head lag 0.08, `flat` from the run; in a long skirt a × 1.2, knee 0.5, crouch 0.1), `strut` (0.6 s, a × 1.1, chest out, sway 6, pump, double bounce), `tired` (0.95 s, a × 0.8, slump 12, drag 0.7, hanging arms), `march` (0.5 s, knee 1, pumping), `scaredRun` (its own panic sprint, not the run sped up: a × 1.3, 0.68 × the run's cycle but never under 0.3 s — nine frames at 30 fps —, bob × 1.5, lean 24°, crouch 0.12, flight 0.44, heel 0.62, knee 1, paw 0.2, toeOff 40, `reach` arms, head lag 0.1) — fists for `strut` / `march`, open hands for the others. `skirt` (`short`: to the knees, `long`: to the ankles; also `ClipOptions.skirt`, set by the kit from the look's `bottom`) cuts the runs to the cloth with `skirtRun`, as a skirt is one cloth spanning the legs: `short` — a × 0.85, flight × 0.75, heel ≤ 0.5, half the knee drive, crouch ≤ 0.1; `long` — a shuffle: a × 0.55, lift and bob × 0.5 / 0.6, flight ≤ 0.14, heel ≤ 0.16, no knee drive, paw ≤ 0.08, crouch ≤ 0.05 (a gait that is not a run is returned as it is). `characterClips(o)`: the walk/run (the run gets `o.leg` / `o.foot` for its crouch, heel kick and push-off, and loose fists; with `o.skirt` the run and `scaredRun` are cut by `skirtRun`), the personality walks — all of them `clear` (their arms kept off the face in the picture on a 2.5D rig); with `busyFarHand` they leave the far arm and wrist alone — and the shared gesture clips (idle, talk, wave, point, present, clap, cheer, dance, sing, drink (the near hand to the mouth, the wrist tips the bottle, the head tips back), smoke (the hand to the mouth for a puff and back), phone (looped: the phone at the ear, along the jaw), think, shrug, laugh, cry, scared, jump, dribble, toss, teeter, pointUp, flap, hold, ride: torso leaning into the ride, head up, the fighting set stance, power, punch, knocked, and `turn`, a quick squeeze that hides a change of view); with `hands: true` the gestures shape switch hands (point, fist, open, grip) |
| `knockDownClips({ busyFarHand?, hands? })` | The limbs of a knock-down, timed for the scene's `fall` / `getUp` (which move and turn the whole body) and the director's hits and falls: `knocked` (0.85 s, from the hit to the hips touching down; no anticipation: the head whips back first, the chest after it, the arms lag the torso thrown back — forward and up, elbows soft, opening out so they never cross the face from any side — the body folds at the hips, knees bent, feet flexed, the far limbs a few frames behind the near ones; the foot IK let go at once), `down` (3.6 s, from the hips touching down, played once and held: the shoulders slap down, the legs keep rising two frames and drop with gravity — the near one straight with a bounce of the heel, the far one a few frames later into a knee up — the far arm flops over the head and out, the near one down along the body, the head rolls towards the camera, a breath and a twitch of the foot; posed in 3D so nothing goes into the floor or across the face in any view, lying turning the drawn view onto its back), `rise` (1.2 s, timed for `getUp`, played over it: the first half sits up into a crouch — the foot IK takes the feet early and the leg rotations let go, as a leg's rotations add to its IK's — the second half stands; the head leads, the torso folds forward over the knees and straightens past upright, the near hand reaches for the knees, the far arm comes down from overhead, then both swing forward and back down). `fluid` leaves them alone |
| `HOLD`, `holdFit(kind, grip, top)`, `holdBoth`, `boxFit(left, right)` | How things are held (2.5D characters), from ergonomics studies and life drawing: per kind (`phone`, `book`) the gesture clip (`texting`, `read`), the 3D direction of the long axis and of the front (`dir`, `face`, body space) and the size relative to the holder's scale; `holdFit` is the `grab`'s `fit` for a prop drawn upright with its grip at `grip` and its top at `top` (`fixed`, `face`): the screen towards the eyes, its `back` shown to the camera from the front and the side; `holdBoth` is the `grab`'s `also` for a two-handed hold (`textingTwo`, `read`): the far hand wraps it too; `HOLD.box` / `boxFit(left, right)`: a box or a tray carried between the two hands in front of the belly (the `carry` gesture, clear of a heavy look's belly), its sides on `hand` and `handB` — the engine's two-handed carry (FORMAT §2.6): centred between the hands, foreshortened as the body turns, both hands held on its ends, the far one drawn behind it |
| `gapeMouth(l, rr, top, bottom, { out?, teeth?, tongue? })`, `morphTowards(base, target, at = 2)`, `GAPE_FULL`, `JAW_TURN`, `ANIME_GAPE`, `SHOULDER_UNDER` | The three paths (mouth, teeth, tongue) of a wide-open cartoon mouth in `mouthShapes` / `mouthInside` commands; a morph shape that reaches `target` at weight `at` (stored at `1/at` of the way, so a linear morph lands on it); the unhinged weight (2) and the 3D `jaw` bone's turn per weight (36°); the anime gape at weight 1 (`{ drop: 0.08, width: 0.38, height: 0.72, tongue: 0.6 }`: the mouth's width and the chin's drop in head radii, the mouth's height as a share of its width, the tongue's size against a cartoon gape's — the shock mouth of TV anime, a small soft trapezoid on the mouth's line, wider than tall, a dark inside, no teeth, a small tongue; the face keeps its outline, the chin barely drops and the `jaw` bone turns in proportion; on a turned face the far side is shorter and stays clear of the cheek all the way down; weight 2 opens twice as far); how much of the upper arm, from the shoulder, the head is drawn over whatever its depth (0.5) |
| `emotions(extra?)`, `blinkAndBreathe(period?)` | Emotion pose control (neutral, sleep, happy, joy, surprised, sad, smug, scared, angry; `cartoonCharacter` adds dead, determined, calm, excited, annoyed, gape and the anime emotions dizzy, teary, crying, flustered, embarrassed, starry, blank, wince, fuming, nervous) and behaviours |
| `withViews(doc, spec)`, `ViewSpec`, `STILL_MIX` | Views on the same skeleton (`view` control, hidden `view` switch, far arm redrawn from behind): `front`, `back` or any in-between angle a rig draws — only the views named in the spec (`parts`, `move`, `hide`, `rotate`, `extra`, `still`) exist, so a rig with front art alone has `profile` and `front` and no `back` (the far-arm copy is made only when a `back` view is drawn); a view part keeps its own `visibleWhen` (irises with open eyes), the view gate added as its `and` condition; bones in `still` (default the head, in front and back) keep only `STILL_MIX` of their rotation; records the view moves (and `order`, the views in turning order, for in-between turns, and `travel`, the view a runner crossing the frame is drawn in) in `meta.views` |
| `humanClips()` | The extra clips of the human characters (stance, power, punch, the knock-down clips `knocked` / `down` / `rise` of `knockDownClips`, read, facepalm, roll) |
| `rigInfo(doc, { extent?, height?, depth?, view? })`, `RigInfo` | Measurements read from the skeleton for the director (hands, shoulders, arm lengths, `hip` joint, `legLength`, optional `depth`: half torso thickness for lying). `extent` (front/back reach) and `height` are **measured from the rig as drawn** when not given: the doc compiled, its rest pose rendered in `view` (default `profile`, the view the director spaces with) and measured with `drawnBounds(doc, view, { arms: false })` — `extent = { front: maxX, back: −minX }`, `height = −minY` of everything the head and body draw (hair, hats, noses, snouts, tails, a belly); arms are left out (they hang at rest and move with every gesture; the director places them from `hand` / `armLength`). Values given are kept |
| `drawnBounds(doc, view?, { controls?, skip?, arms? })`, `svgBounds(svg, matrix?)`, `Bounds` | Bounds `[minX, minY, maxX, maxY]` of a character as drawn (character space: feet at y = 0, facing right): the doc compiled, its rest pose evaluated in `view` (a `view` control's pose when the rig has one; default `profile`; `controls` adds others), every part rendered and measured through its transforms; parts on a bone named `ground` (the floor shadow) are left out, `skip(partId)` leaves out more, `arms: false` leaves out the parts on the `handF`/`handB` IK chains' bones and below (and solids drawing only those bones). `svgBounds` (core's, re-exported here) is the markup measurer: paths (any commands, curves at their real extremes), rects, circles, ellipses, lines, polygons, polylines, through nested `<g transform>` and per-shape `transform` (translate, scale, rotate, skewX/Y, matrix); `<clipPath>`, `<mask>`, `<defs>`, `<symbol>`, `<pattern>`, `<marker>`, gradients and filters are not drawn, nor shapes with `fill="none"` and no stroke; strokes are not widened |
| `withProportions(doc, { head, torso, legs, arms })`, `proportionMeasure(measure, p, hipHeight)` | Build-time body proportions (e.g. a grown-up from a child template: smaller head, longer torso, legs and arms): remaps bones, setup-space art, morph and skinned paths (hair locks, capes), anchors and pose offsets; parts in bone space keep their size |
| `animalCharacter(look)`, `AnimalLook`, `AnimalSpecies`, `ANIMAL_SPECIES`, `AnimalEars`, `AnimalTail`, `AnimalMuzzle`, `AnimalMarking` | A four-legged cartoon animal from a short description, in profile facing right (flat TV style: clean shapes from smooth curves, one even ink line that is finer on the smallest animals, flat colours). Each species has its own head — muzzle, nose, ears and eye style (a white eye with a pupil for the dog and the sheep, slit irises for cat, fox and dragon, glossy bead eyes for the rest), one eye in profile. Legs are tapered pieces that join the body as one silhouette with no seam lines (each piece is an ink part under a fill part: `thighF` + `thighFInk`, `cannonF`, `pawF`, `upperArmF`, `forearmF`, `handF`, and the `B` side); in profile the lower jaw is its own piece under the head (`jaw`, `jawInk`, with the `smile` crease). Built like a real quadruped: a ribcage, a pelvis and a head on a flexible spine, a back line with withers and croup, a belly that tucks up to the flank (little for a hog, bear or sheep), the chest's prow in front of the front legs, a neck at the species angle, tapered legs with the front elbow back and the hind stifle forward and hock back, paws, hooves, trotters, claws or plantigrade feet (bear, rabbit, mouse: the heel on the ground under a low ankle, the whole sole forward of it), the far legs a darker tone and set apart. Species keep sensible relative sizes (a horse is the tallest, a mouse tiny). `species`: `dog`, `cat`, `fox`, `horse`, `hog`, `rabbit`, `bear`, `sheep`, `mouse`, `dragon` (an original winged lizard); `color` (coat), `color2` (belly and markings), `color3?`, `markings?` (`belly`, `muzzle`, `socks`, `spots`, `patch`, `blaze`, `tailTip`, `earTips`, `stripes`, `chest`), `ears?` (`floppy`, `pointed`, `round`, `long`, `flop`, `small`), `tail?` (`stub`, `pompom`, `bushy`, `hair`, `long`, `thin`, `curl`, `spade`), `muzzle?`, `nose?`, `earInner?`, `mane?`, `hoof?`, `collar?`, `wings?`, `horns?`, `whiskers?`, `eyes?` (size), `size?`, `build?` (`slim`, `normal`, `chunky`), `legs?` (length). The kit bone names (the front legs are the `armF…` / `armB…` chains with `handF` / `handB` IK, the hind legs `legF…` / `legB…` with `footF` / `footB`; plus `neck`, `tail1…`, `ear…`, `jaw`), so `walkTo`, `say`, emotions and the director work as for people. Controls `emotion` (the human cast's names), `look`, `mouth` (visemes on a hinged jaw with teeth and tongue), `view` (`profile`, `front`, `half`, `back`; `half` is a three-quarter view: the body foreshortened, the far legs between the near ones and a three-quarter face; `front` and `back` are still art whose legs do not step). The construction is recorded in `meta.kit.anatomy` (`ribcage`, `pelvis` and `head` ellipses, `chestLine`, `flank`, `chestBottom`, the `spine` points along the back, and `joints`: `withers`, `shoulder`, `elbow`, `wrist`, `toeF`, `hip`, `stifle`, `hock`, `ankle`, `toeH`, `neckBase`, `atlas`). Clips: the gaits `walk` (lateral sequence; rabbit and mouse hop), `trot` (diagonal pairs), `run` / `gallop` (rotary, transverse or bounding gallop with a suspension), `sneak`; `idle`, `turn`, `sit`, `lie`, `sleep`, `beg`, `wag`, `sniff`, `bark`, `pant`, `shake`, `stretch` (play bow), `paw`, `talk`, `nod`, `howl`, `jump`, `rear`; with wings `flap` and `fly`. Anchors `head`, `face`, `eye`, `mouth`, `nose`, `top`, `hand` (the near front toe; carry props with the `mouth` anchor), `handB`, `hip`, `seat` (a rider), `tail` |
| `quadrupedGait(g)`, `QuadrupedGait` | A four-legged locomotion cycle: each leg's footfall phase (`phases.hindF/hindB/foreF/foreB`, 0..1), duty factor, half-stride `a`, paw lift and roll, body bob / pitch / flex, head nod, tail. Planted paws move back linearly (`stride` = 2·`a` ÷ `duty`), so `walkTo` does not slide them. Optional: `shoulderPhase` (the shoulders' bob phase, so hips and shoulders move as two offset bouncing balls), `spine: { rump, chest }` (the arms from the hips/body joint to the two masses, which turn the two bobs into pitch), `stretch` (the gallop's spine stretch and squash), `toe: { fore, hind }` (the vector from the IK end to the toe, which the paw rolls over at lift-off) and `center: { fore, hind }` (where under the body each foot's stance is centred). For a gallop or a bound: `flight: { kick, reach, carry? }` (the feet's swing in the air: each follows through behind its lift-off point with the leg stretched, `kick`, is carried forward tucked and reaches ahead of its landing point, `reach`, both `{ hind, fore }` fractions of `a`, then paws back into the ground at the ground's speed; `carry` sets when in the swing each pair ends its follow-through and arrives ahead), `hop` / `hops` / `hopPhase` (the whole body rising in the suspensions), `lean: { fore, hind }` (degrees a hoof lands tilted, in line with its straight leg, the toe staying where it landed). With `flight` the back arches between the two ends as the spine flexes, so the body stays near level. The head lags the body and the tail follows through. For a run's carriage: `neck` (degrees the neck is lowered: a galloping horse's neck stretched forward), `tip` (degrees the whole body is tipped nose-down), `tailLift` (degrees added to the first tail bone, streaming the tail out behind) and `tailBones` (how many tail bones follow through with a lag) |
| `gaitCrouch(g, legs)`, `GaitLeg` | How far a gait must lower the body (its `crouch`, px) for the legs to reach every planted position, with the body where the gait's bob, hop, tilt, flex and stretch put it at each moment: `legs` is `{ fore, hind, pivot? }`, each leg its `root` joint, its IK `end` at rest and its `length`; `pivot` is the joint of the hips and body bones |
| `animalInfo(doc)`, `animalSpeed(doc)` | The director's `RigInfo` for an animal, and its natural `walk` / `trot` / `run` speeds (px/s at scale 1; pass them as `speed` to `walkTo`, or as the cast's speed) |
| `birdCharacter(look)`, `BirdLook`, `BirdKind` | A cartoon bird in profile: `kind` (`songbird`, `pigeon`, `duck`, `chicken`, `owl`), `color`, `color2?` (belly), `wing?`, `beak?`, `legs?`, `crest?`, `comb?`, `size?`, `eyes?`, `robot?` (a `RobotTrim` or `true`: LED eyes, an antenna with a glowing bulb on a spring, a bolted plate on the back of the head and on the chest, metal wings with rivets, piston legs; parts `headPlate`, `chestPlate`, `antenna`, `antennaGlow`, the legs `legF`/`legB` drawn as pistons; `idle` pulses the bulb). Wings are the arm chains, the lower beak a hinged jaw that lip syncs. Clips `idle`, `walk` (head-bobbing), `bob` (standing head-bob: the head thrusts forward and holds, pulls back and holds), `hop` (feet together, the bird off the ground), `run`, `flap`, `fly` (stride 0: `walkTo` with `clip: "fly"` moves it at the given speed), `land`, `peck`, `sing`, `talk`, `jump`, `wave`, `turn` |
| `blobCharacter(look)`, `BlobLook` | A jelly creature facing the camera (an original monster template): `color`, `color2?`, `height?`, `width?`, `arms?` (stubby arms, default on), `antennae?`, `cyclops?`, `spots?`, `horns?`, `wobble?` (0..1), `robot?` (LED eyes, a bolted chest plate with a vent, antennae with LED bulbs that pulse in turn in `idle`: parts `chestPlate`, `antennaL`/`antennaR`, `antennaGlowL`/`antennaGlowR`). Hops to move (`walk`, `run`, `hop`) with the body planted on each landing; `bounce`, `jump`, `squish`, `melt`, `talk`, `shake`, `wave`, `cheer`, `turn`; jiggle physics |
| `livingPropCharacter(look)`, `LivingPropLook`, `LivingPropKind` | An everyday object with a face and stubby rubber-hose limbs, three-quarter facing right: `kind` (`teapot`, `mug`, `lamp`, `box`, `can`), `color`, `color2?`, `limbs?`, `shoes?`, `height?`, `cheeks?`, `steam?`. The lid / shade is the `head` bone. Clips `idle`, `walk` (a bouncy two-bounce waddle), `run`, `hop`, `jump`, `wave`, `bow`, `shrug`, `point`, `cheer`, `talk`, `rattle` (the lid rattling), `pour` (teapot), `turn` |
| `hopCycle({ dur, a, duty, height, squash?, amount? })`, `fitClips(clips, doc)` | Whole-body hops for a character without planted feet (`bones.root.x` holds the body still on the ground during the contact, so `walkTo` does not slide it; optional squash and stretch on a bone); `fitClips` drops the channels a rig cannot take (missing bones, parts, IK chains, 2.5D-only channels) |
| `robotTrim(option)`, `RobotTrim`, `RobotOption`, `robotPalette(trim)`, `ledEyePair(o)`, `LedEyePair`, `panel(c, w, h, { angle?, vent?, fill? })`, `piston(top, bottom, w, split?)`, `antennaArt(base, tip, r)`, `headPlate(c, r, seam)`, `rivet(c, r)` | The robot trim of the non-human builders (`look.robot` on `birdCharacter` and `blobCharacter`) and its pieces, for hand-written rigs too. `RobotTrim`: `metal?` (plates, default `#9fb0bf`), `led?` (eyes and bulbs, default `#3fe0ff`), `eyes?`, `antenna?`, `plates?`, `pistons?` (each default true); `robotTrim` resolves `true` / a trim to its defaults (`undefined` for none); `robotPalette` gives the palette entries the pieces use (`metal`, `metalFar`, `metalLight`, `metalDark`, `lens`, `led`). `ledEyePair` takes `eyePair`'s place with the same variants (`open`, `wide`, `closed`, `happy`, `half`), so blinks and emotions work unchanged: a metal bezel round a dark lens, the LED dot with its glow as the `pupils` art (it follows the `look` aim), a shutter with a seam for `closed` and the `half` lids, a lit arc for `happy`. `panel` is a bolted rounded plate (a rivet in each corner, optional vent slots), `piston` a housing and a chrome rod along a bone with a collar and a bolt at the joint, `antennaArt` a stalk with an LED bulb (`art`) and its glow apart (`glow`, for a clip to pulse its `opacity`), `headPlate` the back of a round head as a bolted plate behind a seam. All in the flat TV style |
| `critterInfo(doc, { depth? })`, `critterEmotions(o)`, `clipSpeed(doc, clip)`, `jawMouth(o)`, `frontMouth(L, R, scale?)`, `eyePair(o)`, `browPair(o)`, `outlined(shapes, fill)` | Shared pieces of the non-human builders: director measurements for any non-human rig (the front limbs stand in for hands; without arms, the mouth), the emotion poses (ears, tail and head carry them too), a clip's natural `walkTo` speed (stride ÷ duration), a hinged jaw mouth with teeth and tongue, a symmetric front mouth, a pair of eyes with lids, brows, and a stroke-once outline of overlapping shapes |

## `@anime-studio/director`

See [DIRECTOR.md](DIRECTOR.md).

| Export | Description |
|---|---|
| `direct(staging, lines, kit)` | `{ sequence, scenes, overlays, issues }`: one continuous scene per block, cuts/replays, texts |
| `photoMarkup(frame, style, id)`, `sideMarkup(side, page, left, photos, id)`, `pictureMarkup(markup, size, at?)`, `luminance(hex)`, `HANDWRITING`, `Album`, `AlbumPhoto`, `AlbumSide`, `PhotoStyle`, `PhotoFrame`, `PhotoLook` | A frozen frame as a photo on paper (cropped, aged — colours towards sepia, a warm yellow, a vignette, or a flash — on a print with photo corners or a Polaroid, a handwritten caption kept within the picture's width) and an album page side with its photos, clipped to the page; `luminance` (0…1) picks an ink that shows on a paper; `pictureMarkup` turns markup into a still `<image>` (an SVG data URI) the browser decodes once instead of rebuilding it every frame — the album's photos are drawn so; the director's `album` uses them |
| `check(staging, lines, kit, { strict? })`, `CheckOptions` | Issues from directing, the continuity checklist and scene/sequence validation, and the picture and motion checks sampled over every block (`strict`: every frame — run it before a render): a live shot laid out off the dialogue (its scene's time 0 not on the block's start: a transition pulling what follows early), someone appearing inside the frame, walking backwards (not when carried: lifted onto or set down from someone) or with the head turned, a speaker standing still for more than 2 s, a limb going round (faster than ~2500°/s), a held object jumping in the hands, a hand over the face outside a face gesture, someone standing across the set's edge, a face covered by scenery |
| `describeKit(kit)` | Catalogue of cast (clips, emotions, views, `canFly`, wardrobe `wear: { control: [poses] }`), sets (marks, depth, fixture values, `seats`, set `furniture`), props, vehicles, `rides` (rideable vehicles and their wardrobe), `furniture` (sit / lie), fx, cameras, actions, light moods; `sets[id].fixtureClips: { [fixtureId]: string[] }` — the clips a `fixture` beat can play on each fixture (every clip of its rig except the one it loops by itself); `actions` includes `press`. Types: `Kit.props[kind].hang?: PropHang` (`{ point?, length?, damping?, limit? }`), `Staging.camera?: { style?: "dynamic" | "conversation", cut?: "blend" | "hard" }` (hard: every framing a cut to a locked-off shot), `Kit.props[kind].tray?: PropTray` (`{ point?, reach?, drop?, hand?: "near" | "far" }`: carried level on one hand, offered by `hold`), `Kit.props[kind].pull?: PropPull` (`{ handle?, wheel?, tilt? }`: pulled along the floor behind its holder), `Line.audio?` / `Line.volume?` (the line's voice, spoken by the scene), `Music.embed?` (the bed written into the scenes as a looping, ducking sound); `actions` includes `freeze`, `cameras` includes `reaction` |
| `lineCues(line)` | Mouth cues from a line's word timings |
| `Timeline` | Line/word → seconds |
| `closest(word, options)` | "did you mean" helper used in messages |
| `wardrobeOf(doc)` | Wardrobe controls of a rig and their poses: the pose controls in `meta.wardrobe`, or every pose control except `view` / `emotion` |
| `ACTIONS`, `CAMERAS`, `MOODS` | Vocabulary |
| `volumeAt(keys, t)` | Volume of a music envelope (`Directed.music[i].volume`) at a time |
| `FRONT_GESTURES` | Gestures played as hand positions on the face in the front view (`facepalm`, `despair`, `think`, `cover`, `excited`, `shout`) |
| Types | `Staging`, `Block`, `Beat`, `CastEntry`, `PropEntry`, `VehicleEntry`, `FurnitureEntry`, `Cut`, `Text`, `When`, `Place`, `Line`, `Kit`, `SetDef`, `CastMember`, `Overlay`, `Issue`, `Directed` |

## `@anime-studio/cli` (`toon`)

Commands: `validate`, `describe`, `schema`, `lipsync`, `import` (a layered drawing → character: `.svg` through `import-svg`, `.psd` / `.psb` / `.ora` through `import-psd`; `--name`, `-o`), `import-svg`, `lottie` (`toon lottie <scene|character> -o out.json`: a scene, rigid bodies simulated, or one clip of a character as Lottie JSON; `--clip`, `--from` / `--to`, `--fps`, `--width` / `--height` for characters; warnings on stderr), `render` (one frame: SVG, or a
PNG when `-o` ends in `.png`, rasterised with resvg at `--width`), `video` (below), `skills`
(`skills list` / `skills install [name…] [--project] [--dir d]`: the agent skills shipped with the
package, copied to `~/.claude/skills`, `./.claude/skills` or `d`), `debug`
(library-side diagnostics over a frame range) and `doctor` (analyzes a rendered video: flickers,
whether the library output was stable at those frames, and — for `debug` renders — exactly which
nodes the browser did not paint; transparent or strongly blurred nodes are counted as
`strip.unverifiable` instead) — see the README. `toon --help` / `-h` print the usage (exit 0);
an unknown command exits 1. `validate` checks the schema first, then loads a scene's assets —
every file it cannot load is an issue at `characters.<id>` / `lipsync.<id>` — and goes on with
the next file; `debug` exits 1 on error findings in both the text and the `--json` report;
`lipsync` rejects an unknown `--engine`; `doctor` reads ffmpeg's stderr as it comes and quotes
it when ffmpeg fails.

`toon video <scene|sequence> -o <out>` exports without a browser: worker threads evaluate frames
and rasterise them with resvg (a native module from npm), the main thread streams them in order
into ffmpeg (which must be installed) with the audio mix. The format comes from `-o`: `.mp4`
(H.264, `--crf` 16), `.webm` (VP9, `--crf` 28; alpha with `--transparent`), `.mov` (ProRes 422 HQ;
4444 with alpha), `.gif` (palette per render, no audio), or a path with no extension → a folder
of PNG frames `00000.png`… plus `audio.wav`. Options: `--from`/`--to` (s), `--fps` (any rate:
frames are sampled in time), `--width`/`--height` (one keeps the aspect; even sizes for mp4/webm),
`--workers` (default: cores − 1, at most 8), `--transparent` (drops the scene's `background`;
layers stay), `--mute`, `--fonts <file|dir>` (repeatable; searched before system fonts). Text is
drawn with the fonts a frame names, found once with fontconfig (`fc-list`); without fontconfig
every system font is loaded per frame (slow, warned). A missing audio file fails before any frame
is rendered; ffmpeg's errors are quoted.

Library (`import … from "@anime-studio/cli"`, runs nothing): `debugDocument(path, from?, to?)`,
`doctor(video, docPath)`, `loadEvaluable(path)`, `describeCharacter(doc)` (AI-friendly summary of
a character's animatable surface), `loadSceneAssets(scenePath, scene)`, `readJson(path)`, `listSkills()` (each skill's `name`,
`description`, `dir`), `installSkills({ dir?, project?, only? })` (returns the installed folders;
an earlier copy of the same skill is replaced, rendered example output is left out),
`skillsSource()`; video export: `renderVideo(path, { out, format?, from?, to?, fps?, width?, height?,
workers?, crf?, transparent?, mute?, fonts?, onProgress?, onWarning? })` → `{ out, format, frames,
fps, width, height, duration, audio, elapsed }`, `videoFormat(out, format?)`, `ffmpegArgs(…)`,
`VIDEO_FORMATS`; `new Rasterizer({ width, height, fonts?, onWarning? })` with `.rgba(svg)` (straight
RGBA bytes, exactly `width × height`) and `.png(svg)`, `FontResolver`, `svgFontFamilies(svg)`,
`guardOpacity(svg)` (applied by the rasteriser: works around a resvg crash on an element or group
with `opacity`, `clip-path` or `mask` drawn entirely outside the frame or clipped away; the pixels
are unchanged);
the audio mix: `mixAudio(clips, duration, from?)` (interleaved stereo float32 at `SAMPLE_RATE`
48 kHz, gains from `audioGain`, files decoded with ffmpeg, a soft knee above 0.9),
`decodeAudio(src)`, `writeWav(path, samples)`; `loadEvaluable(path)` also returns
`frameAtTime(t)` and `audio` (sources made absolute against each scene's folder); types
`Evaluable`, `DoctorReport`, `SkillInfo`, `InstallSkillsOptions`, `RenderVideoOptions`,
`RenderVideoResult`, `VideoFormat`, `RasterOptions`, `MixClip`.
