import type { SceneDoc } from "@anime-studio/core";
import type { SetDoc } from "./schema";

/**
 * Applying a set to a scene (pure): the set's `background`, `layers`, `props`, `world`,
 * `lighting` and `camera` are copied into the scene, with the ids of its layers, props and ground
 * surfaces prefixed `set.` so re-applying a set (the same or another) replaces only what came from
 * a set. Nothing else in the scene is touched: its own layers, props, surfaces, actors, script and
 * tracks stay as they are. The scene stays self-contained: the engine knows nothing about sets.
 *
 * What is never copied: the set's `marks` (named places, see {@link setMarks}) and its `editor`
 * state (hidden / locked items and where imported art came from, used by the set editor only).
 *
 * References inside the set follow the prefix: a prop's `ground.surface` and `cord.to.prop`, and
 * the camera's `focus`, when they name one of the set's own surfaces, props or layers.
 *
 * Whole-scene settings (`background`, `lighting`, `camera`, and `world`'s `gravity`, `ground`, `rate`,
 * `walls`) cannot carry a prefix: a set that has them replaces the scene's. Pass the set applied
 * before as `previous` to also take away the settings it brought that the new set does not have
 * (only where the scene still holds exactly the previous set's value, so a scene's own change is
 * kept).
 *
 * Note: an id with a dot cannot be addressed by a scene track channel (`layers.<id>.x` splits on
 * dots), so a set's items are animated by actions that name them (`scroll`, `grab`, `put`…), or by
 * scene items of their own.
 */

export const SET_PREFIX = "set.";

/** Whether a layer, prop or surface id came from a set. */
export const fromSet = (id: string): boolean => id.startsWith(SET_PREFIX);

/** The id an item of a set gets in a scene. */
export const setItemId = (id: string): string => `${SET_PREFIX}${id}`;

type World = NonNullable<SceneDoc["world"]>;
type Surface = NonNullable<World["surfaces"]>[number];
type Layer = NonNullable<SceneDoc["layers"]>[number];
type Prop = NonNullable<SceneDoc["props"]>[number];
type Camera = NonNullable<SceneDoc["camera"]>;

/** World settings other than the surfaces (whole-scene values a set replaces). */
const WORLD_KEYS = ["gravity", "ground", "walls", "rate"] as const;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The set's layers, props, surfaces and camera with ids prefixed and the references between them rewritten. */
function prefixed(set: SetDoc): { layers: Layer[]; props: Prop[]; surfaces: Surface[]; camera?: Camera } {
  const surfaceIds = new Set((set.world?.surfaces ?? []).map((s) => s.id));
  const propIds = new Set(set.props.map((p) => p.id));
  const itemIds = new Set([...set.layers.map((l) => l.id), ...propIds]);
  const layers = set.layers.map((l) => ({ ...structuredClone(l), id: setItemId(l.id) }));
  const props = set.props.map((p) => {
    const out: Prop = { ...structuredClone(p), id: setItemId(p.id) };
    if (out.ground && surfaceIds.has(out.ground.surface)) out.ground = { ...out.ground, surface: setItemId(out.ground.surface) };
    const to = out.cord?.to;
    if (out.cord && to && typeof to === "object" && !Array.isArray(to) && "prop" in to && propIds.has(to.prop)) out.cord = { ...out.cord, to: { ...to, prop: setItemId(to.prop) } };
    return out;
  });
  const surfaces = (set.world?.surfaces ?? []).map((s) => ({ ...structuredClone(s), id: setItemId(s.id) }));
  let camera: Camera | undefined;
  if (set.camera) {
    camera = structuredClone(set.camera);
    if (typeof camera.focus === "string" && itemIds.has(camera.focus)) camera.focus = setItemId(camera.focus);
  }
  return { layers, props, surfaces, camera };
}

/**
 * The scene with the set applied (replacing what an earlier set brought). With `previous` (the set
 * applied before), whole-scene settings that set brought and this one does not have are removed.
 */
export function applySet(scene: SceneDoc, set: SetDoc, o: { previous?: SetDoc } = {}): SceneDoc {
  const base = o.previous ? removeSet(scene, { set: o.previous }) : scene;
  const p = prefixed(set);
  const layers = [...(base.layers ?? []).filter((l) => !fromSet(l.id)), ...p.layers];
  const props = [...(base.props ?? []).filter((x) => !fromSet(x.id)), ...p.props];
  const out: SceneDoc = { ...base, layers, props };
  if (set.background !== undefined) out.background = set.background;

  const world: World = { ...(base.world ?? {}) };
  for (const k of WORLD_KEYS) if (set.world?.[k] !== undefined) (world as Record<string, unknown>)[k] = structuredClone(set.world[k]);
  const surfaces = [...(world.surfaces ?? []).filter((s) => !fromSet(s.id)), ...p.surfaces];
  if (surfaces.length) world.surfaces = surfaces;
  else delete world.surfaces;
  if (Object.keys(world).length) out.world = world;
  else delete out.world;

  if (set.lighting) out.lighting = structuredClone(set.lighting);
  if (p.camera) out.camera = p.camera;
  if (!props.length) delete out.props;
  return out;
}

/**
 * The scene without what a set brought: layers, props and surfaces whose ids start with `set.`.
 * With `set` (the set that was applied), its whole-scene settings are removed too where the scene
 * still holds exactly that set's value.
 */
export function removeSet(scene: SceneDoc, o: { set?: SetDoc } = {}): SceneDoc {
  const out: SceneDoc = { ...scene, layers: (scene.layers ?? []).filter((l) => !fromSet(l.id)), props: (scene.props ?? []).filter((p) => !fromSet(p.id)) };
  if (!out.props?.length) delete out.props;
  if (scene.world) {
    const world: World = { ...scene.world };
    const surfaces = (world.surfaces ?? []).filter((s) => !fromSet(s.id));
    if (surfaces.length) world.surfaces = surfaces;
    else delete world.surfaces;
    if (o.set?.world) for (const k of WORLD_KEYS) if (o.set.world[k] !== undefined && same(world[k], o.set.world[k])) delete world[k];
    if (Object.keys(world).length) out.world = world;
    else delete out.world;
  }
  const set = o.set;
  if (set) {
    if (set.background !== undefined && out.background === set.background) delete out.background;
    if (set.lighting && same(out.lighting, set.lighting)) delete out.lighting;
    if (set.camera && same(out.camera, prefixed(set).camera)) delete out.camera;
  }
  return out;
}

/** Whether a scene holds items that came from a set. */
export function hasSet(scene: SceneDoc): boolean {
  return [...(scene.layers ?? []), ...(scene.props ?? []), ...(scene.world?.surfaces ?? [])].some((x) => fromSet(x.id));
}

/** A set's named places (where actors can be put), by id. */
export function setMarks(set: SetDoc): Record<string, { x: number; y: number }> {
  return Object.fromEntries((set.marks ?? []).map((m) => [m.id, { x: m.x, y: m.y }]));
}
