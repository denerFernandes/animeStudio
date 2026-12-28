import { z } from "zod";
import { EASING_NAMES } from "../easing";
import { BLEND_MODES, CLIP_SPACES, IMPACT_STYLES } from "../anime";
import { CAPTION_STYLES, FX_LAYERS, FX_TYPES, SPEECH_STYLES } from "../fx";
import { ParticlesActionSchema } from "./particlesSchema";

export { ParticlesActionSchema };

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

export const Vec2Schema = z.tuple([z.number(), z.number()]).describe("[x, y]");

export const EaseSchema = z
  .union([
    z.enum(EASING_NAMES as [string, ...string[]]),
    z.tuple([z.number(), z.number(), z.number(), z.number()]),
    z.strictObject({
      spring: z
        .strictObject({
          damping: z.number().min(0.05).max(4).optional().describe("ζ (default 0.5): 1 arrives without overshoot, lower overshoots and bounces, higher creeps in"),
          response: z.number().min(-3).max(3).optional().describe("r (default 0): 0 eases out of the start, > 1 overshoots at once, < 0 first goes the other way (anticipation)"),
        })
        .describe("A second-order spring settling by the end of the segment"),
    }),
  ])
  .describe('Easing name, cubic-bezier [x1, y1, x2, y2], or { spring: { damping, response } }. Shapes the segment arriving at this key; "hold" instead holds this key\'s value until the next key (which snaps in), the key itself reached by the default spline');

export const ValueSchema = z.union([
  z.number(),
  z.string(),
  z.boolean(),
  z.null(),
  Vec2Schema,
  z.record(z.string(), z.number()),
]);

export const KeyframeSchema = z
  .union([
    z.tuple([z.number(), ValueSchema]),
    z.tuple([z.number(), ValueSchema, EaseSchema]),
    z.strictObject({ t: z.number(), v: ValueSchema, ease: EaseSchema.optional() }),
  ])
  .describe("[time, value] | [time, value, ease] | { t, v, ease }");

export const TracksSchema = z
  .record(z.string(), z.array(KeyframeSchema))
  .describe("Channel path → keyframes sorted by time");

const ArtRef = z
  .string()
  .describe("Art id from `art`, or inline SVG markup (a string starting with '<')");

const Space = z.enum(["setup", "bone"]).describe("Coordinate space of the art (default: setup)");

const VisibleWhen = z
  .strictObject({
    part: z.string(),
    variant: z.union([z.string(), z.array(z.string())]),
    and: z.strictObject({ part: z.string(), variant: z.union([z.string(), z.array(z.string())]) }).optional().describe("A second switch condition that must hold too"),
  })
  .describe("Only show this part while another switch part shows one of these variants");

// ---------------------------------------------------------------------------
// Character
// ---------------------------------------------------------------------------

export const BoneSchema = z
  .strictObject({
    id: z.string().min(1),
    parent: z.string().optional(),
    from: Vec2Schema.optional().describe("Setup form: joint position in setup space"),
    to: Vec2Schema.optional().describe("Setup form: tip position in setup space"),
    x: z.number().optional().describe("Local form: x in parent space"),
    y: z.number().optional().describe("Local form: y in parent space"),
    rotation: z.number().optional().describe("Local form: rotation in degrees relative to parent"),
    length: z.number().min(0).optional(),
    scaleX: z.number().optional(),
    scaleY: z.number().optional(),
    mass: z.number().positive().optional().describe("Physics mass (default 1)"),
    hang: z.number().min(0).max(1).optional().describe("How much it hangs from its joint at rest (0: as posed, 1: straight down): hair, an earring. The `bones.<id>.hang` channel adds to it"),
    limits: z.strictObject({ rotation: z.tuple([z.number(), z.number()]).optional() }).optional(),
    inheritRotation: z.boolean().optional(),
    inheritScale: z.boolean().optional(),
  })
  .describe("A bone, in setup form (from/to) or local form (x/y/rotation/length)");

const PartBase = {
  id: z.string().min(1),
  z: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
  visible: z.boolean().optional(),
  visibleWhen: VisibleWhen.optional(),
};

const PathStyle = {
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  attrs: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
};

export const RigidPartSchema = z.strictObject({
  ...PartBase,
  type: z.literal("rigid"),
  bone: z.string(),
  art: ArtRef,
  space: Space.optional(),
  clip: z
    .union([z.string(), z.array(z.string()).min(1)])
    .optional()
    .describe("Drawn only inside the current drawings of these parts (`rigid`, `switch` or `morph`: the shapes they fill, posed and deformed), those of them that are shown — an `opacity` of 0 does not count as hidden: a part that is only there to clip. A shirt over the hair that falls behind the shoulders"),
});

export const SwitchPartSchema = z.strictObject({
  ...PartBase,
  type: z.literal("switch"),
  bone: z.string(),
  variants: z.record(z.string(), ArtRef).describe("Variant name → art (use '' for an empty variant)"),
  default: z.string(),
  space: Space.optional(),
  alt: z
    .array(
      z.strictObject({
        when: z.strictObject({ part: z.string(), variant: z.union([z.string(), z.array(z.string())]) }).describe("While this other switch part shows one of these variants"),
        variants: z.record(z.string(), ArtRef).describe("Variant name → the art drawn instead (variants left out keep their own)"),
      }),
    )
    .optional()
    .describe("Other drawings of the variants while another switch part shows a given variant (a hand mirrored in the views it is seen from the other side); the first that holds is used"),
  palm: z
    .strictObject({
      variant: z.string().describe("The variant shown then"),
      hand: z.enum(["right", "left"]).describe("Which hand of the character it is"),
      over: z.boolean().optional().describe("Drawn over what the hand holds (the fingers and the thumb), not under it (the palm)"),
    })
    .optional()
    .describe("A hand seen from its palm while it holds a prop (a `grab` with a two-point `fit`): the engine shows `variant` instead of `grip` whenever the palm faces the camera, worked out from the forearm and the prop's axis, and draws it under the prop — or over it with `over`. Two parts on the hand's bone, the palm and the fingers, have the prop go through the hand"),
  clip: z
    .union([z.string(), z.array(z.string()).min(1)])
    .optional()
    .describe("Drawn only inside the current drawings of these parts (`rigid`, `switch` or `morph`: the shapes they fill, posed and deformed), those of them that are shown — an `opacity` of 0 does not count as hidden: a part that is only there to clip. A shirt over the hair that falls behind the shoulders"),
});

export const SkinnedPartSchema = z.strictObject({
  ...PartBase,
  ...PathStyle,
  type: z.literal("skinned"),
  path: z.string().describe("SVG path data in setup space"),
  bones: z.array(z.string()).min(1),
  weights: z.array(z.array(z.number())).optional(),
  falloff: z.number().positive().optional(),
});

export const HosePartSchema = z.strictObject({
  ...PartBase,
  ...PathStyle,
  type: z.literal("hose"),
  bones: z.array(z.string()).min(1),
  width: z.union([z.number(), z.array(z.number()).min(1)]),
  cap: z.enum(["round", "butt"]).optional(),
  smooth: z.number().min(0).max(1).optional(),
});

export const HullPartSchema = z.strictObject({
  ...PartBase,
  ...PathStyle,
  type: z.literal("hull"),
  points: z
    .array(z.strictObject({ bone: z.string(), at: Vec2Schema.describe("Setup space"), r: z.number().min(0).describe("Radius around the point") }))
    .min(2),
  clip: z
    .string()
    .optional()
    .describe("A `solid` part drawn before it: the shape is drawn only over what that one, and the parts painted over it, show in the shape's own `fill`, up to their lines (the skin over a wrist, only where a forearm's skin is seen and not a sleeve or the body in front of it)."),
  covers: z.array(z.string()).min(1).optional().describe("With `clip`: the parts between the two that do not hide it, as it is drawn to cover them (the hands, whose outline would show as a line inside the arm)"),
}).describe("A soft shape stretched over points of the skeleton (the rounded convex hull of circles): a skirt over the waist and the knees, a cape, a belly");

const SolidPointSchema = z.strictObject({
  bone: z.string().describe("A bone of the rig3d"),
  t: z.number().optional().describe("Along the 3D bone: 0 = its joint (default), 1 = its tip"),
  at: z.tuple([z.number(), z.number(), z.number()]).optional().describe("Offset [x, y, z] in body space (rest pose), turned with the bone"),
});

export const SolidShapeSchema = z
  .strictObject({
    from: SolidPointSchema,
    to: SolidPointSchema.optional().describe("The other end of a cone (none: a sphere)"),
    r: z.union([z.number().min(0), z.tuple([z.number().min(0), z.number().min(0)])]).optional().describe("Radius, or [at from, at to]"),
    until: z.number().min(0).max(1).optional().describe("Only this much of the way from `from` to `to` (default 1), as wide there as the whole cone: a piece of a cone between two bones"),
    box: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).optional().describe("A box of these half sizes [x, y, z] centred on `from`, turned with its bone"),
    ellipsoid: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).optional().describe("An ellipsoid of these radii [x, y, z] centred on `from`, turned with its bone"),
    round: z.number().min(0).optional().describe("Rounding of a box's edges"),
    under: z.boolean().optional().describe("Drawn under the occluders with `over` wherever they cover it, whatever its depth (a shoulder under its head)"),
  })
  .refine((s) => [s.to !== undefined || s.r !== undefined, s.box !== undefined, s.ellipsoid !== undefined].filter(Boolean).length <= 1 && (s.round === undefined || s.box !== undefined) && (s.until === undefined || s.to !== undefined), {
    message: 'a solid shape is one of: a cone { from, to, r, until? }, a sphere { from, r }, a box { from, box, round? } or an ellipsoid { from, ellipsoid } ("to"/"r" do not combine with "box"/"ellipsoid", "round" needs "box", "until" needs "to")',
  })
  .describe("A cone between two points of the skeleton (a sphere without `to`), a rounded box or an ellipsoid");

export const SolidPartSchema = z.strictObject({
  ...PartBase,
  type: z.literal("solid"),
  step: z.number().positive().optional().describe("Grid size of the drawing in character units (default 2)"),
  bodies: z
    .array(
      z.strictObject({
        fill: z.string().optional().describe("No fill: an occluder (hides the bodies behind it, draws nothing)"),
        shade: z.string().optional().describe("Colour of the side turned away from the light"),
        stroke: z.string().optional(),
        strokeWidth: z.number().min(0).optional(),
        blend: z.number().min(0).optional().describe("Smooth union of the shapes over this distance"),
        seamless: z.boolean().optional().describe("No outline where it meets an occluder level with it: cloth continuing the drawing under it (a dress's skirt out of the torso). Passing in front of it (a thigh raised over the belly) it keeps its line"),
        hem: SolidPointSchema.optional().describe("The level (across the point's bone) an occluder's drawing goes over to this body's own cloth: above it the drawing is of something else lying over the body (a shirt over trousers), which shows there only where it is clearly in front, with its line. Below it a `seamless` body continues the drawing"),
        end: SolidPointSchema.optional().describe("An occluder: the drawing it stands for is cut flat at this level (across the point's bone), nothing of it past there (a torso at the hips)"),
        over: z.number().min(0).optional().describe("An occluder drawn over the shapes marked `under` by this much (rig units), whatever their depth: a cartoon head over its shoulders; other shapes keep their true depth"),
        join: z.array(z.string()).optional().describe("Materials this body flows into: no outline where its surface meets a body (or occluder) sharing one of them at the same depth — a limb growing out of the torso, a thigh out of the hips, with no seam — while one passing in front of the other is still outlined"),
        joinAt: SolidPointSchema.extend({
          r: z.number().positive(),
          to: SolidPointSchema.optional().describe("The limb's next joint: past `at` towards it, the line is left out only where the limb is about level with what it joins (a sleeve in front of the chest, seen from the side, is outlined from the shoulder down)"),
        }).optional().describe("It flows into other pieces (`join`) only within `r` (rig units, in the picture) of this point; further off it keeps its outline over them: a bare arm out of a vest"),
        drawing: z.string().optional().describe("An occluder: the part whose drawing it stands for. Where deformers bend that drawing (a shirt along the spine), the occluder bends with it"),
        margin: z.number().min(0).optional().describe("An occluder: also hides what is behind it this far (rig units) past its edge in the picture (the drawing it stands for is a little larger than its volume: no sliver of a far limb along its outline)"),
        open: z
          .array(
            SolidPointSchema.extend({
              r: z.number().positive().describe("No outline within this far of the point in the picture (rig units)"),
              on: z
                .strictObject({ bone: z.string().describe("A bone of the skeleton (2D)"), at: Vec2Schema.describe("A point of its drawing (setup space)") })
                .optional()
                .describe("The opening is centred on this point of a 2D bone's drawing instead (the heel of the hand that goes on from the forearm): it turns with a hand bent at the wrist, the end keeping its line on the outside of the bend"),
            }),
          )
          .optional()
          .describe("Where the outline is left open: the end of a limb another drawing goes on from (a hand out of a bare forearm) — closed, it is a line across the wrist wherever the hand is drawn under the arm. Where the body passes more than three times `r` in front of the point, its line stays"),
        crease: z.number().min(0).max(180).optional().describe("Degrees. Two bodies of one piece (a shared `join`, one ink) that run into each other have no line between them (a forearm out of its upper arm); with `crease` on both, one is drawn where their surfaces turn away from each other by at least this much: two trouser legs, the thighs pressed together"),
        shapes: z.array(SolidShapeSchema).min(1),
      }),
    )
    .min(1),
}).describe("Volumes on the bones of a 2.5D rig (rig3d), drawn each frame from the view: cel shaded, composited per pixel by depth (legs, a lap, a skirt)");

export const MorphPartSchema = z.strictObject({
  ...PartBase,
  ...PathStyle,
  type: z.literal("morph"),
  bone: z.string(),
  base: z.string(),
  shapes: z.record(z.string(), z.string()),
  clip: z.string().optional().describe("Another morph part whose current shape clips this one (teeth and tongue inside the mouth)"),
  space: Space.optional(),
});

export const PartSchema = z.discriminatedUnion("type", [
  RigidPartSchema,
  SwitchPartSchema,
  SkinnedPartSchema,
  HosePartSchema,
  HullPartSchema,
  SolidPartSchema,
  MorphPartSchema,
]);

export const AnchorSchema = z.strictObject({
  bone: z.string(),
  at: Vec2Schema.describe("Setup space"),
  turn: z.number().min(0).max(1).optional().describe("How much a prop held at this anchor turns with the bone (0 = stays upright, 1 = turns with the hand)"),
});

export const ColliderSchema = z
  .strictObject({
    bone: z.string(),
    radius: z.number().positive(),
  })
  .describe("Capsule along the bone (a circle for zero-length bones) that rigid bodies collide with");

export const IkSchema = z.strictObject({
  id: z.string(),
  bones: z.array(z.string()).min(2),
  bend: z.union([z.literal(1), z.literal(-1)]).optional(),
  mix: z.number().min(0).max(1).optional(),
  zigzag: z.boolean().optional().describe("A three-bone chain folding as a zigzag (a quadruped's hind leg: thigh, gaskin, cannon): the last bone turns with the first, so the two joints open and close together; `bend` is the side the first joint folds to"),
});

const Unit = z.number().min(0).max(1);

export const SpringPhysicsSchema = z.strictObject({
  type: z.literal("spring"),
  bones: z.array(z.string()).min(1),
  stiffness: Unit.optional(),
  damping: Unit.optional(),
  gravity: Vec2Schema.optional(),
  inertia: Unit.optional(),
  limit: z.number().min(0).max(180).optional().describe("The most each bone swings away from its pose, degrees (default: no limit)"),
  mix: Unit.optional(),
});

export const JigglePhysicsSchema = z.strictObject({
  type: z.literal("jiggle"),
  bone: z.string(),
  stiffness: Unit.optional(),
  damping: Unit.optional(),
  translate: Unit.optional(),
  squash: Unit.optional(),
  mix: Unit.optional(),
});

export const PhysicsSchema = z.discriminatedUnion("type", [SpringPhysicsSchema, JigglePhysicsSchema]);

export const VISEMES = ["A", "B", "C", "D", "E", "F", "G", "H", "X"] as const;
export type Viseme = (typeof VISEMES)[number];

export const VisemeControlSchema = z.strictObject({
  type: z.literal("viseme"),
  part: z
    .union([z.string(), z.array(z.string()).min(1)])
    .describe("Switch part (mouth variants) or morph part (mouth shapes, smooth blending); a list drives several mouths at once (e.g. one per view)"),
  map: z.record(z.string(), z.string()).optional().describe("Viseme → variant name"),
  yield: z.record(z.string(), z.number().min(0).max(1)).optional().describe("Shapes of the mouth that give way while it speaks, and how much of each (0..1): an emotion's wide-open smile under the visemes"),
});

export const AimControlSchema = z.strictObject({
  type: z.literal("aim"),
  targets: z
    .array(
      z.strictObject({
        bone: z.string(),
        weight: z.number().optional(),
        mode: z.enum(["rotate", "translate"]).optional(),
        forward: z.number().optional(),
        maxAngle: z.number().optional(),
        radius: z.number().optional(),
      }),
    )
    .min(1),
});

export const PoseControlSchema = z.strictObject({
  type: z.literal("pose"),
  poses: z.record(z.string(), z.record(z.string(), ValueSchema)),
  take: z.record(z.string(), z.number()).optional().describe("Channels added half way from one pose to another (none at either end): the head giving for an instant as a face changes"),
  override: z.boolean().optional().describe("Numbers set their channels instead of adding to them (a later control placing points a former one also moved)"),
});

export const ControlSchema = z.discriminatedUnion("type", [
  VisemeControlSchema,
  AimControlSchema,
  PoseControlSchema,
]);

export const BehaviorSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("blink"),
    id: z.string(),
    part: z.string(),
    open: z.string(),
    closed: z.string(),
    interval: z.tuple([z.number().min(0), z.number().min(0)]).refine(([a, b]) => b >= a, "interval: [min, max] with max ≥ min").optional(),
    duration: z.number().positive().optional(),
  }),
  z.strictObject({
    type: z.literal("breathe"),
    id: z.string(),
    bone: z.string(),
    amount: z.number().optional(),
    period: z.number().positive().optional(),
  }),
  z.strictObject({
    type: z.literal("sway"),
    id: z.string(),
    bone: z.string(),
    angle: z.number().optional(),
    period: z.number().positive().optional(),
  }),
]);

export const ClipSchema = z.strictObject({
  duration: z.number().positive(),
  loop: z.boolean().optional(),
  stride: z.number().min(0).optional().describe("Travel distance per cycle for locomotion clips"),
  clear: z
    .boolean()
    .optional()
    .describe("2.5D rigs: the engine keeps this clip's arms clear of the face in the picture (the picture-space face clearance). Off by default: a clip is authored motion, its arms are left where it puts them"),
  stepped: z
    .boolean()
    .optional()
    .describe('Pose to pose without in-betweens: every key is held until the next one snaps in (as if each had `ease: "hold"`; a key\'s own ease is ignored). Limited animation, blocking'),
  tracks: TracksSchema,
});

// Deformers and drivers (see deform.ts, drivers.ts) ---------------------------

const DeformerBase = {
  id: z.string().min(1),
  parts: z.array(z.string()).min(1).describe("Parts whose drawings it deforms (any type, all their SVG shapes); several deformers on one part apply in document order"),
  bone: z.string().describe("The bone the deformer's frame follows: its geometry is given in setup space and moves with this bone"),
  mix: Unit.optional().describe("How much of the deformation is applied (default 1); channel `deformers.<id>.mix`"),
  subdivide: z.number().positive().optional().describe("Longest curve segment (setup units) left unsplit before deforming; smaller follows the deformation more closely (default: from the deformer's size)"),
};

export const LatticeDeformerSchema = z.strictObject({
  ...DeformerBase,
  type: z.literal("lattice"),
  box: z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]).describe("The lattice's rest rectangle [x, y, width, height] in setup space"),
  cols: z.number().int().min(2).max(8).describe("Control points across (2–8)"),
  rows: z.number().int().min(2).max(8).describe("Control points down (2–8)"),
  interpolation: z.enum(["bezier", "linear"]).optional().describe("bezier (default): one smooth Bernstein patch (free-form deformation); linear: bilinear per cell"),
  bind: z.record(z.string(), z.string()).optional().describe("Control point index (row-major: row × cols + col) → a bone it moves with instead of `bone`"),
});

export const BendDeformerSchema = z.strictObject({
  ...DeformerBase,
  type: z.literal("bend"),
  from: Vec2Schema.describe("Start of the bend axis (setup space): points before it do not move"),
  to: Vec2Schema.describe("End of the bend axis: the art along from→to curls into a circular arc; points past it follow the end rigidly"),
  angle: z.number().optional().describe("Rest bend angle in degrees across the whole axis (default 0; + bends clockwise on screen); channel `deformers.<id>.angle`"),
});

export const BulgeDeformerSchema = z.strictObject({
  ...DeformerBase,
  type: z.literal("bulge"),
  center: Vec2Schema.describe("Centre (setup space)"),
  radius: z.number().positive().describe("Radius of influence"),
  amount: z.number().optional().describe("Rest amount (default 0): > 0 swells, < 0 pinches; kept in (-0.95, 1.2) where it never folds; channel `deformers.<id>.amount`"),
});

export const SquashDeformerSchema = z.strictObject({
  ...DeformerBase,
  type: z.literal("squash"),
  from: Vec2Schema.describe("The fixed base of the axis (setup space), e.g. the feet"),
  to: Vec2Schema.describe("The top of the axis, e.g. the top of the head"),
  amount: z.number().optional().describe("Rest amount (default 0): the art is stretched ×(1+amount) along the axis and ×1/(1+amount) across (volume kept); < 0 squashes; channel `deformers.<id>.amount`"),
  taper: z.number().optional().describe("Rest taper (default 0): the width grows by this fraction from base to top (< 0 narrows the top); channel `deformers.<id>.taper`"),
});

export const CurveDeformerSchema = z.strictObject({
  ...DeformerBase,
  type: z.literal("curve"),
  points: z
    .array(z.strictObject({ at: Vec2Schema.describe("Rest position (setup space)"), bone: z.string().optional().describe("A bone this point moves with (default: the deformer's bone)") }))
    .min(2)
    .describe("The spine: a smooth curve through these points; the art follows it as it moves (offsets per point: channels `deformers.<id>.points.<i>.x|y`)"),
});

export const DeformerSchema = z
  .discriminatedUnion("type", [LatticeDeformerSchema, BendDeformerSchema, BulgeDeformerSchema, SquashDeformerSchema, CurveDeformerSchema])
  .describe("A deformer bending the drawings of whole parts: a free-form lattice, a bend, a bulge/pinch, a squash/taper or a curve along a spline");

export const DriverSchema = z
  .strictObject({
    driver: z
      .string()
      .describe("What drives it: a character channel (bones.<id>.rotation, controls.<id> with a number, parts.<id>.morph.<shape>, deformers.<id>.<channel>) or the weight of a pose of a pose control (controls.<id>.<pose>)"),
    target: z.string().describe("The numeric channel it adds to: bones.<id>.<prop>, parts.<id>.morph.<shape>, deformers.<id>.<channel>, ik.<id>.x|y"),
    map: z
      .array(KeyframeSchema)
      .min(1)
      .describe("The curve from the driver's value to the amount added: keys [input, output] or [input, output, ease] (smooth between keys like a track, held past the ends)"),
  })
  .describe("A driven key (smart-bone style): the driver's value, mapped through a curve, is added to the target after the pose is solved");

export const ToonSchema = z.strictObject({
  $schema: z.string().optional(),
  format: z.literal("toon"),
  version: z.literal(1),
  name: z.string(),
  meta: z.record(z.string(), z.unknown()).optional(),
  palette: z.record(z.string(), z.string()).optional(),
  defs: z.string().optional(),
  art: z.record(z.string(), z.string()).optional(),
  skeleton: z.array(BoneSchema).min(1),
  parts: z.array(PartSchema),
  anchors: z.record(z.string(), AnchorSchema).optional(),
  ik: z.array(IkSchema).optional(),
  physics: z.array(PhysicsSchema).optional(),
  colliders: z.array(ColliderSchema).optional(),
  controls: z.record(z.string(), ControlSchema).optional(),
  behaviors: z.array(BehaviorSchema).optional(),
  clips: z.record(z.string(), ClipSchema).optional(),
  deformers: z.array(DeformerSchema).optional().describe("Deformers bending the drawings of whole parts (lattice, bend, bulge, squash, curve)"),
  drivers: z.array(DriverSchema).optional().describe("Driven keys: a driver channel mapped through a curve onto a target channel (correctives), applied in order"),
  rig3d: z
    .strictObject({
      bones: z
        .record(z.string(), z.strictObject({ from: z.tuple([z.number(), z.number(), z.number()]), to: z.tuple([z.number(), z.number(), z.number()]) }))
        .describe("Bones posed in 3D: rest joint and tip in body space (the front view: x right, y down, z towards the viewer)"),
      views: z.record(z.string(), z.number()).describe("Each view of the `view` control → the yaw (degrees) its drawings were made at"),
      pitch: z.number().optional().describe("How far above the drawings are seen from (degrees, default 0)"),
      chains: z
        .array(z.strictObject({ bones: z.array(z.string()), parts: z.array(z.string()), limb: z.boolean().optional().describe("false: not a limb — the bones only rank the parts by depth (no foreshortening, no face clearance): a far arm's drawing ranked by its upper arm"), tip: z.boolean().optional().describe("Ranked by the depth of the last bone's tip (a hand), not the bones' middles"), margin: z.number().min(0).optional().describe("How much nearer or farther than the body to move (default 25)"), behind: z.string().optional().describe("A solid part: drawn behind the body when the last bone's tip is hidden by that solid's occluders (a hand behind the hips)"), ahead: z.string().optional().describe("A bone whose tip (a hand, by its forearm) keeps the parts from going behind the body while it is over the occluders of their solid in the picture and nearer than them: a far arm brought round in front of the belly is drawn in front of it") }))
        .optional()
        .describe("Limbs drawn in front of or behind the body by their depth"),
      front: z.string().optional().describe("Part before which a limb nearer than the body is drawn"),
      back: z.string().optional().describe("Part after which a limb farther than the body is drawn"),
      body: z.array(z.string()).optional().describe("Bones whose depth is the body's (default body, neck)"),
      foreshorten: z
        .array(z.string())
        .optional()
        .describe("Bones drawn as a volume (not limbs) whose drawing still shortens along the bone as the projection shortens it — a torso leaning towards the viewer — never widening: what hangs from it (the shoulders, the neck) stays on the drawing"),
      keepOut: z
        .array(z.strictObject({ bone: z.string(), at: z.tuple([z.number(), z.number(), z.number()]), radii: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]) }))
        .optional()
        .describe("Ellipsoids on bones (offset from the joint, body space; radii) a reached hand never goes into: the torso, the head"),
      torso: z
        .array(z.strictObject({ bone: z.string(), at: z.tuple([z.number(), z.number(), z.number()]), radii: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]) }))
        .optional()
        .describe("The torso as drawn (ellipsoids on bones, like keepOut) for the torso clearance: a far arm never lies along its outline in the picture"),
      shoulders: z
        .array(z.strictObject({ bone: z.string(), from: z.tuple([z.number(), z.number(), z.number()]), to: z.tuple([z.number(), z.number(), z.number()]), r: z.number().positive() }))
        .optional()
        .describe("The torso's shoulders as drawn (round bars on bones: offsets from the joint, body space; radius) for the body clearance: a hand and the forearm next to it never go into them"),
      torsoGap: z.number().positive().optional().describe("The torso clearance: an arm's half width (rig units)"),
      points: z
        .record(z.string(), z.strictObject({ bone: z.string(), at: z.tuple([z.number(), z.number(), z.number()]).describe("Offset from the bone's rest joint, body space") }))
        .optional()
        .describe("Named points on the 3D bones (the mouth, the chest): where the director's 3D reaches go"),
    })
    .optional()
    .describe("A 2.5D rig: its bones posed in 3D (rotations about the body's sideways axis, plus `turn` and `spread`) and projected for the current view each frame"),
});

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

const Placement = {
  x: z.number().optional(),
  y: z.number().optional(),
  rotation: z.number().optional(),
  scale: z.union([z.number(), Vec2Schema]).optional(),
  z: z.number().optional(),
  parallax: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
};

export const BodySchema = z.strictObject({
  type: z.enum(["dynamic", "static", "kinematic"]),
  shape: z.union([z.strictObject({ circle: z.number().positive() }), z.strictObject({ box: Vec2Schema })]),
  restitution: z.number().optional(),
  friction: z.number().optional(),
  density: z.number().optional(),
  velocity: Vec2Schema.optional(),
  angularVelocity: z.number().optional(),
});

/** A clip or mask shape and the space it is drawn in. */
const ShapeRef = (what: string) =>
  z.union([
    z.string().describe(`${what}, in scene space`),
    z.strictObject({
      art: z.string().describe(`${what} (SVG markup)`),
      space: z
        .enum(CLIP_SPACES)
        .optional()
        .describe('"scene" (default: scene coordinates, moved by the camera with the item\'s parallax — a window in the set), "screen" (fixed to the frame — an inset), "local" (the item\'s own art coordinates: moves with it)'),
    }),
  ]);

/** How a layer, prop or actor is composited: blend mode, filter presets, clip and mask. */
const Look = {
  blend: z.enum(BLEND_MODES).optional().describe("Blend mode (CSS mix-blend-mode) with what is drawn under it: multiply for a shadow plate, screen for light"),
  filter: z
    .strictObject({
      blur: z.number().min(0).optional().describe("Gaussian blur, px (in the item's own units: it scales with the item and the camera) — a blurred background plate"),
      glow: z
        .union([
          z.number().positive(),
          z.strictObject({
            radius: z.number().min(0).optional().describe("px (default 12)"),
            color: z.string().optional().describe("Halo colour (default #fff6b0)"),
            strength: z.number().min(0).max(1).optional().describe("Halo opacity 0..1 (default 0.9)"),
          }),
        ])
        .optional()
        .describe("A soft halo around the drawing (a number: its radius, px) — a beam, a magic glow"),
      brightness: z.number().min(0).optional().describe("Brightness factor (1 = as drawn)"),
      saturate: z.number().min(0).optional().describe("Saturation factor (1 = as drawn, 0 = grey)"),
    })
    .optional()
    .describe("Filter presets, applied to the item's drawing"),
  clip: ShapeRef("Shapes (path, rect, circle, ellipse, polygon) outside which the item is not drawn")
    .optional()
    .describe("Clip: only the part of the item inside these shapes is drawn (a character seen through a window, an inset)"),
  mask: ShapeRef("A luminance mask: white shows the item, black hides it, greys and gradients fade it")
    .optional()
    .describe("Mask: like clip, with soft edges (gradients)"),
};

export const LayerSchema = z.strictObject({
  id: z.string(),
  art: z.string(),
  tile: z
    .strictObject({
      x: z.number().positive().optional().describe("Repeat the art every this many art px horizontally (draw one period from x = 0)"),
      y: z.number().positive().optional().describe("Repeat the art every this many art px vertically (draw one period from y = 0)"),
    })
    .optional()
    .describe("Tile the art endlessly along x and/or y, over whatever part the frame shows (a looping pan background)"),
  scroll: z
    .union([z.number(), Vec2Schema])
    .optional()
    .describe("Scroll speed of the art, art px per second (a number: along x): it slides by itself (hold-and-slide; with `tile`, an endless run-cycle background). Change it with the `scroll` action"),
  ...Look,
  ...Placement,
});

export const SurfaceSchema = z
  .strictObject({
    id: z.string(),
    path: z.string().describe("SVG path of the walkable top edge in scene space, drawn left to right"),
  })
  .describe("A ground line: actors/props with `ground` stand on it; rigid bodies collide with it");

const GroundRef = z
  .strictObject({
    surface: z.string(),
    offset: z.number().optional().describe("How far the feet sink into the surface (px, default 0)"),
    feet: z.array(z.string()).optional().describe("IK chain ids of the feet, adapted to the slope"),
  })
  .describe("Stand on a surface: y follows the ground at the current x");

// ---------------------------------------------------------------------------
// Lighting (scene)
// ---------------------------------------------------------------------------

const Color = z.string().describe("CSS color; hex colors (#rgb / #rrggbb) interpolate smoothly when animated");
const BlendMode = z.enum(["normal", "multiply", "screen", "overlay", "soft-light", "color", "color-dodge"]);

export const LightSchema = z
  .strictObject({
    id: z.string(),
    type: z.enum(["point", "directional"]),
    x: z.number().optional().describe("point: scene x"),
    y: z.number().optional().describe("point: scene y"),
    angle: z.number().optional().describe("directional: direction the light travels, degrees (90 = from above)"),
    color: Color.optional(),
    intensity: z.number().min(0).optional(),
    radius: z.number().positive().optional().describe("point: reach of the light in px"),
    glow: z.number().min(0).optional().describe("point: strength of the visible additive glow (0 = invisible light)"),
    parallax: z.number().optional(),
    flicker: z
      .strictObject({ amount: z.number().min(0).max(1).describe("How much of the intensity it loses at most"), speed: z.number().positive().optional().describe("Changes per second (default 6)") })
      .optional()
      .describe("A light that flickers by itself (a TV on, a candle, a fire): deterministic, by time"),
  })
  .describe("A light. Point lights glow and open the ambient darkness; the key light shades characters");

export const LightingSchema = z
  .strictObject({
    ambient: z
      .strictObject({ color: Color.optional(), opacity: z.number().min(0).max(1).optional() })
      .optional()
      .describe("Darkness laid over the whole scene (multiply); point lights cut through it"),
    lights: z.array(LightSchema).optional(),
    shading: z
      .strictObject({
        light: z.string().optional().describe("Key light id (default: first light)"),
        color: Color.optional(),
        opacity: z.number().min(0).max(1).optional(),
        rim: Color.optional(),
        rimOpacity: z.number().min(0).max(1).optional(),
        offset: z.number().min(0).optional().describe("Size of the shadow/rim crescents in scene px"),
        inset: z
          .number()
          .min(0)
          .optional()
          .describe("Keep shading this many scene px inside the silhouette edge, so outlines stay crisp (default 3.5)"),
        crowd: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("With more lit actors than this on screen, only the shadow crescent is drawn (no rim light): half the cost in crowd shots"),
        minHeight: z.number().min(0).optional().describe("Actors shorter than this on screen (px) get no shading (default 90: too small to see it)"),
      })
      .optional()
      .describe("Automatic cel shading on actors: shadow on the side away from the key light, rim light on the lit side"),
    grade: z
      .strictObject({ color: Color.optional(), opacity: z.number().min(0).max(1).optional(), blend: BlendMode.optional() })
      .optional()
      .describe("Full-frame color grading"),
    vignette: z.strictObject({ color: Color.optional(), opacity: z.number().min(0).max(1).optional() }).optional(),
  })
  .describe("Scene lighting: lights, ambient darkness, character cel shading, grading and vignette");

/** Frames per drawing: `true` = 2 (on twos), `false` = 1 (on ones), or a number 1..4. */
const Twos = z.union([z.boolean(), z.number().int().min(1).max(4)]);

/** Cartoon timing of a scene: characters drawn on twos, moving holds, smears, arcs, line boil. */
const AnimationSchema = z
  .strictObject({
    twos: Twos.optional().describe("Frames per drawing of the characters: `true` = 2 (classic \"on twos\"), a number 1..4 (1 = on ones, default)"),
    holds: z.number().min(0).max(1).optional().describe("Moving holds 0..1 (default 0): a held pose never stands still, every actor drifts subtly"),
    smear: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Smears 0..1 (default 0: off): a fast move is drawn stretched along its path (the whole actor, a swinging limb, a held or flying prop) instead of blurred"),
    arcs: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Arcs 0..1 (default 0: off): a hand or foot blending to or from a `reach` travels along an arc (bulging away from the chain's root, up to 0.3 × the distance at 1) instead of a straight line"),
    boil: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Line boil 0..1 (default 0: off): the outlines of every actor and prop wobble slightly, redrawn every two frames (or with each drawing on twos/threes), up to ~2.4 px on screen at 1; layers stay still"),
  })
  .describe("Cartoon timing: characters on twos (the camera, layers and free props stay smooth), moving holds, smears, arcs and line boil");

export const ActorSchema = z.strictObject({
  id: z.string(),
  character: z.string(),
  shading: z.boolean().optional().describe("Receive automatic cel shading from scene lighting (default true)"),
  ground: GroundRef.optional(),
  flip: z.boolean().optional(),
  palette: z.record(z.string(), z.string()).optional(),
  seed: z.union([z.number(), z.string()]).optional(),
  twos: Twos.optional().describe("Frames per drawing for this actor, overriding the scene's `animation.twos` (`false` / 1 = smooth: a clock, a car)"),
  footLock: z.boolean().optional().describe("Hold planted feet where they were put down (default true): a foot flat on the floor under a standing body does not slide while the clip and the actor's travel disagree. `false`: the clip's feet as they are"),
  holds: z.number().min(0).max(1).optional().describe("Moving-hold drift for this actor, overriding the scene's `animation.holds` (0: a clock, a parked car, furniture)"),
  ...Look,
  ...Placement,
});

export const CordSchema = z
  .strictObject({
    point: Vec2Schema.optional().describe("Where it is tied on this prop (its art's coordinates, default the origin)"),
    to: z
      .union([
        Vec2Schema.describe("A scene point (a phone box)"),
        z.strictObject({ actor: z.string(), anchor: z.string() }),
        z.strictObject({ prop: z.string(), point: Vec2Schema.optional() }),
        z.literal("up").describe("Straight up out of the picture (a prop hanging on a string)"),
      ])
      .describe("The other end"),
    length: z.number().positive().optional().describe("Rest length (scene px): shorter than the distance it stretches (coils open up), longer it sags"),
    coils: z.number().min(0).optional().describe("Loops of a coiled cord (a phone's); 0 = a plain string (default)"),
    radius: z.number().min(0).optional().describe("Coil radius (default 7)"),
    width: z.number().positive().optional().describe("Line width (default 3)"),
    color: z.string().optional(),
    cut: z.number().min(0).optional().describe("Time (s) it snaps: the far part springs back to `to`, the prop is let go"),
    z: z.number().optional().describe("Depth (default just behind the prop, or behind whoever holds it)"),
  })
  .describe("A cord or string from the prop to a point, an actor's anchor, another prop or up out of the picture, drawn every frame");

export const PropSchema = z.strictObject({
  id: z.string(),
  art: z.string(),
  back: z.string().optional().describe("The prop's other side (a phone's case behind its screen), drawn as seen from behind: shown instead of `art` while a grab's `fit` with `face` turns the front (`art`) away from the camera"),
  body: BodySchema.optional(),
  ground: GroundRef.optional(),
  cord: CordSchema.optional(),
  ...Look,
  ...Placement,
});

export const MouthCueSchema = z.strictObject({
  start: z.number(),
  end: z.number(),
  value: z.enum(VISEMES),
});

export const LipsyncSchema = z.object({ mouthCues: z.array(MouthCueSchema) });

/**
 * A prop hung from the hand by its handle (a bag, a bucket, a lantern): it swings like a pendulum
 * about the holding anchor, driven by the hand's motion (see the `grab` action's `hang`).
 */
export const HangSchema = z
  .strictObject({
    point: Vec2Schema.optional().describe("The prop's handle, in its art's coordinates, placed on the holding anchor (default the art's origin)"),
    length: z
      .number()
      .positive()
      .optional()
      .describe("Distance from the handle to the centre of mass, in the prop's art px (scaled with the prop): the longer, the slower the swing (default: half the art's extent below the handle)"),
    damping: z.number().min(0).max(1).optional().describe("0..1, mapped to a damping ratio of 0.04–1 (default 0.25: a loose swing that settles in about 2 s; 1: critically damped, it lags and comes back without overshooting)"),
    limit: z.number().positive().max(180).optional().describe("Largest swing either side of the vertical, in degrees: a soft stop (default 70)"),
    gravity: z.number().min(0).optional().describe("px/s² pulling the prop down (default the scene's `world.gravity` y, else 1800)"),
  })
  .describe("Hang the prop from the hand by its handle: it swings like a pendulum with the holder's walk and settles hanging straight down (draw it hanging at rest). Not with `fit`; the anchor's `turn` is ignored");
export type HangDef = z.infer<typeof HangSchema>;

const At = {
  at: z.number().min(0).describe("Start time in seconds"),
  id: z.string().optional().describe("A name for this action, for the scene's `checks.expect` to refer to (its time span) — any action may have one; ids are unique in a scene"),
};
const ActorRef = { actor: z.string() };

export const ActionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("play"),
    clip: z.string(),
    duration: z.number().positive().optional(),
    loop: z.boolean().optional(),
    speed: z.number().positive().optional(),
    from: z
      .number()
      .min(0)
      .optional()
      .describe("Seconds into the clip it starts at (default 0). A clip played once from its end is on its last pose from the first frame for as long as `duration` holds it: a door that is open when the scene starts"),
    fadeIn: z.number().min(0).optional(),
    fadeOut: z.number().min(0).optional(),
    layer: z.number().optional(),
    blend: z.enum(["override", "additive"]).optional(),
    weight: z.number().min(0).max(1).optional(),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("set"),
    channel: z.string(),
    value: ValueSchema,
    duration: z.number().min(0).optional(),
    ease: EaseSchema.optional(),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("pose"),
    control: z.string(),
    value: z.union([z.string(), z.null(), z.record(z.string(), z.number())]),
    duration: z.number().min(0).optional(),
    ease: EaseSchema.optional(),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("walkTo"),
    x: z.number(),
    y: z.number().optional(),
    duration: z.number().positive().optional(),
    speed: z.number().positive().optional(),
    clip: z.string().optional(),
    ease: EaseSchema.optional(),
  }),
  z.strictObject({ ...At, ...ActorRef, action: z.literal("face"), direction: z.enum(["left", "right"]) }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("fall"),
    side: z.enum(["back", "front"]).optional().describe('"back" (default): lands on the back, face up; "front": face down'),
    duration: z
      .number()
      .positive()
      .optional()
      .describe("Seconds from the hit until the hips touch the ground (default 0.85 thrown, 0.45 tripping in place); the shoulders slap down, the bounce and the settle take about 0.6 s more"),
    distance: z
      .number()
      .min(0)
      .optional()
      .describe("How much farther the hips land than a plain fall's, in scene px, along the throw (default 0.5 × the standing height when thrown `from` someone — the hips land about 0.9 × the height away —, else 0: tripping in place)"),
    from: z.string().optional().describe("An actor the body is thrown away from (the one who hit it): sets the way it travels (default: backwards for a fall on the back, forwards face down)"),
    height: z.number().min(0).optional().describe("How high the falling body rises over its standing height before dropping, in scene px (default 0.15 × the standing height when thrown, else 0)"),
    spin: z.boolean().optional().describe("A full turn in the air before landing (a cartoon gag; default false)"),
    clip: z
      .union([z.string(), z.null()])
      .optional()
      .describe('Clip of the limbs in the air, played once at the speed that ends it as the hips touch down, its last pose held (default "knocked" when the rig has it and the fall is on the back); null for none'),
    pose: z
      .union([z.string(), z.null()])
      .optional()
      .describe('Clip of the body lying, from the moment the hips touch down until `getUp`: played once and held (a loop keeps looping); it should start where `clip` ends (default "down" when the rig has it and the fall is on the back); null for none'),
    squash: z.boolean().optional().describe("Squash flat on landing and stretch on the bounce (default true)"),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("getUp"),
    duration: z.number().positive().optional().describe("Seconds from lying to standing (default 1.2): the first half sits up about the hips into a crouch, the second stands"),
    clip: z
      .union([z.string(), z.null()])
      .optional()
      .describe('Clip of the limbs getting up, played over `duration` (default "rise" when the rig has it); null for none: the lying pose just lets go'),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("mount"),
    on: z.union([z.string(), z.null()]).describe("Actor to ride (a bicycle, a horse…): this actor follows its anchor, rotation and facing; null gets off"),
    anchor: z.string().optional().describe('Anchor of the ridden actor that carries this one (default "seat")'),
    point: Vec2Schema.optional().describe("Point of this actor (character space, e.g. the hip joint) placed on the anchor (default the origin)"),
    duration: z.number().min(0).optional().describe("Blend from the previous placement (default 0.3 s)"),
    behind: z
      .array(z.string())
      .optional()
      .describe("Parts of this actor drawn just behind the ridden actor (e.g. the far leg behind a bicycle's frame)"),
    facing: z
      .enum(["ridden", "own"])
      .optional()
      .describe('"ridden" (default): face the way the ridden actor faces (a horse turning round); "own": keep this actor\'s own facing (seated on furniture drawn turned, facing the way the seat is turned)'),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("reach"),
    chain: z.string().describe("IK chain id (e.g. footF, handF)"),
    target: z
      .union([z.strictObject({ actor: z.string(), anchor: z.string() }), z.strictObject({ prop: z.string(), point: Vec2Schema, from: z.number().optional().describe("Where the forearm comes from at that point, degrees in the reaching actor's frame (0 = forward, 90 = from below): the elbow goes there, the upper arm foreshortened if needed") }), Vec2Schema, z.null()])
      .describe("Anchor of another actor (followed every frame: pedals, handlebar), a point of a prop (its grip, even one fitted to this actor's own body), a scene point, or null to let go"),
    duration: z.number().min(0).optional().describe("Blend in/out (default 0.3 s)"),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("lookAt"),
    target: z.union([z.string(), Vec2Schema, z.null()]),
    control: z.string().optional(),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("say"),
    audio: z.string().optional(),
    lipsync: z.string().optional(),
    cues: z.array(MouthCueSchema).optional(),
    text: z.string().optional(),
    duration: z.number().positive().optional(),
    control: z.string().optional(),
    volume: z.number().optional(),
    bubble: z
      .union([z.boolean(), z.enum(SPEECH_STYLES)])
      .optional()
      .describe("Show `text` in a speech balloon over the speaker while the line lasts (`true` = say; or a look: say | think | shout): a `speech` fx from `at` to the line's end + 0.5 s"),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("grab"),
    prop: z.string(),
    anchor: z.string(),
    also: z.array(z.string()).optional().describe("Other anchors whose hands hold it too (a two-handed hold: a phone in both thumbs, a tray): their hands close on it and are drawn over it like the holding hand's (under it when on its far side in a two-handed carry)"),
    fit: z
      .array(
        z.union([
          z.strictObject({ point: Vec2Schema.describe("A point of the prop's art"), anchor: z.string().describe("An anchor of the actor") }),
          z.strictObject({
            point: Vec2Schema,
            angle: z.number().describe("Second point only: the direction from the first point to this one, in degrees in the actor's frame (0 = forward, -90 = up), turning with the first anchor's bone"),
            fixed: z.boolean().optional().describe("Keep the direction in the actor's frame, not turning with the bone (a cigarette held upright between the fingers)"),
          }),
          z.strictObject({
            point: Vec2Schema,
            dir: z.tuple([z.number(), z.number(), z.number()]).describe("Second point only (2.5D rigs): the direction from the first point to this one in body space (x right, y down, z towards the viewer seen from the front), projected for the view every frame — the prop turns and foreshortens (along its x axis) as the body or head turns"),
            view: z.string().optional().describe("The pose control whose view the direction is seen in (default `view`; `head` for something on a head turned on its own)"),
            fixed: z.boolean().optional().describe("Keep the direction in the body's frame, not turning with the first anchor's bone (a phone held upright in front of the face, however the wrist bends)"),
            face: z.tuple([z.number(), z.number(), z.number()]).optional().describe("A flat prop (a phone, a book, a card): the direction its front (`art`, the screen) faces, body space like `dir` (towards the eyes for a phone being looked at). Seen from the current view, it is foreshortened across its axis by how squarely the front faces the camera (never thinner than its edge) and shows its `back` art while the front faces away; the holding hand wraps over the back and stays behind the front"),
          }),
        ]),
      )
      .min(1)
      .max(2)
      .optional()
      .describe("Fit the prop to the body: its first point on the first anchor, turned so its second point points at the second anchor (a phone: ear on the ear, mouthpiece towards the mouth) or in a direction (`angle`: a bottle's bottom up and forward); one point keeps the prop turning with that anchor's bone"),
    hang: HangSchema.optional(),
  }).refine((a) => !(a.fit && a.hang), { message: "a grab cannot both `fit` the prop to the body and `hang` it from the hand", path: ["hang"] }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("release"),
    prop: z.string(),
    velocity: Vec2Schema.optional(),
    keep: z.boolean().optional().describe("A prop without a body stays where it was let go (put down on a table, left on a shelf) instead of going back to its tracks — until it is grabbed again"),
  }),
  z.strictObject({
    ...At,
    ...ActorRef,
    action: z.literal("drink"),
    prop: z.string().describe("The prop drunk from: one this actor is holding by then (`grab`)"),
    lip: Vec2Schema.describe("The point of the prop's art that goes to the lips: a glass's rim on the drinker's side, a bottle's mouth, a straw's end"),
    bottom: Vec2Schema.describe("The point of its art at the other end from `lip`, raised as it empties: the bottom's edge under the same side, the bottle's base"),
    duration: z.number().positive().optional().describe("Seconds from the hand setting off to it being back where it was (default 2; the way there and back take 0.5 s each, a third of it at most)"),
    tip: z.number().min(-60).max(80).optional().describe("How far above the lips the bottom ends, in degrees (default 20: a glass emptied; -15 a sip, 50 a bottle finished)"),
  }),
  z.strictObject({
    ...At,
    action: z.literal("put"),
    prop: z.string(),
    on: z.string().nullable().describe("Another prop this one rests on from now (things on a tray, in a box: carried with it, keeping where they sit on it), or null to leave it where it is"),
  }),
  z.strictObject({ ...At, action: z.literal("impulse"), prop: z.string(), vector: Vec2Schema }),
  z.strictObject({
    ...At,
    action: z.literal("camera"),
    x: z.number().optional(),
    y: z.number().optional(),
    zoom: z.number().positive().optional(),
    rotation: z.number().optional(),
    duration: z.number().min(0).optional(),
    ease: EaseSchema.optional(),
    follow: z
      .union([z.string(), z.null()])
      .optional()
      .describe("Actor id to follow from `at` (for `duration`, or until the next follow/frame); null stops"),
    offset: Vec2Schema.optional().describe("follow: framing offset from the actor's position (scene px)"),
    lag: z.number().min(0).optional().describe("follow / frame: smoothing lag in seconds (follow 0.3, frame 0.4)"),
    axes: z.enum(["x", "xy"]).optional().describe("follow: track only x (default) or x and y"),
    deadZone: Vec2Schema.optional().describe("follow: half size of the zone the actor can move in without moving the camera"),
    lookAhead: z.number().min(0).optional().describe("follow: lead the camera by this many seconds of the actor's velocity"),
    frame: z
      .union([z.array(z.string()).min(1), z.null()])
      .optional()
      .describe("Keep these actors/props framed (auto position + zoom) from `at`; null stops"),
    padding: z.number().min(0).optional().describe("frame: margin around the targets in scene px (default 80)"),
    on: z.enum(["body", "face"]).optional().describe('frame: what to keep in shot — whole bodies (default) or faces (the posed "face" anchor, else "head": close-ups that follow a sitting or moving character)'),
    minZoom: z.number().positive().optional(),
    lock: z.union([z.boolean(), z.number().min(0)]).optional().describe("A `frame` that does not track: the framing measured once — at the action (`true`) or that many seconds after it — and held still (a locked-off shot)"),
    maxZoom: z.number().positive().optional(),
    band: z
      .tuple([z.number(), z.number()])
      .optional()
      .describe("frame: fixed vertical extent [top, bottom] (scene y): the targets are framed horizontally only, so a jump or a flight does not move the camera up and down"),
    blend: z.number().min(0).optional().describe("follow/frame: transition time in and out (default 0.6 s)"),
    path: z.array(Vec2Schema).min(1).optional().describe("Move through these scene points along a smooth curve"),
    punch: z.number().gt(-1).optional().describe("Punch-in zoom: quick zoom multiplier pulse (e.g. 0.15; above -1)"),
    handheld: z.number().min(0).optional().describe("Handheld drift amplitude in px (0 = locked off)"),
    dolly: z.number().optional().describe("Vertigo/dolly zoom: background scale vs subject (0 = none)"),
    focus: z.union([z.number(), z.string()]).optional().describe("Depth in focus: a parallax value or an actor/prop/layer id"),
    blur: z.number().min(0).optional().describe("Depth-of-field strength: max blur in screen px (0 = off)"),
    focusRange: z.number().positive().optional().describe("Depth distance at which blur reaches `blur` (default 0.5)"),
    motionBlur: z.number().min(0).max(1).optional().describe("Motion blur shutter (0 = off, 0.5 = typical)"),
  }),
  z.strictObject({
    ...At,
    action: z.literal("transition"),
    type: z.enum(["fade", "iris", "wipe", "flash"]),
    duration: z.number().positive().optional(),
    mode: z.enum(["out", "in", "outIn"]).optional().describe("out = cover, in = uncover, outIn = cover then uncover (default)"),
    color: z.string().optional(),
    direction: z.enum(["left", "right", "up", "down"]).optional().describe("wipe direction (default right)"),
    target: z.union([z.string(), Vec2Schema]).optional().describe("iris center: actor/prop id or scene point (default screen center)"),
  }),
  z.strictObject({
    ...At,
    action: z.literal("fx"),
    type: z.enum(FX_TYPES).describe("Cartoon effect"),
    actor: z.string().optional().describe("Attach to this actor (follows it, flips and scales with it)"),
    anchor: z.string().optional().describe('Actor anchor (default "head" if present; "body" for burst, "origin" for aura); "origin" = between the feet, "body" = the chest (60% of the way from the feet to the head anchor, unless the rig has its own "body" anchor)'),
    offset: Vec2Schema.optional().describe("Offset from the anchor in the character's setup space"),
    prop: z.string().optional().describe("At this prop (follows it as it moves)"),
    x: z.number().optional().describe("Scene x when not attached to an actor"),
    y: z.number().optional().describe("Scene y when not attached to an actor"),
    duration: z.number().positive().optional(),
    scale: z.number().positive().optional(),
    color: z.string().optional().describe("Ink color (default #1D2833)"),
    fill: z.string().optional().describe("Secondary color (drops, hearts, sparkles…)"),
    text: z.string().optional().describe("caption / speech: the text (speech: wrapped at about 20 characters, \\n breaks a line)"),
    style: z
      .enum([...CAPTION_STYLES, ...IMPACT_STYLES, ...SPEECH_STYLES] as [string, ...string[]])
      .optional()
      .describe("caption: title | impact | ko | place. speech: say (default: a rounded balloon) | think (a cloud) | shout (a spiky burst). impactFrame: flash (default: the frame white, then black) | silhouette (actors and props as solid shapes on a plain backdrop, swapping tones halfway) | invert (the drawing's colours inverted) | posterize (the drawing in two tones, swapping halfway)"),
    angle: z.number().optional().describe("speedLines: direction of travel in degrees (0 = to the right)"),
    layer: z
      .enum(FX_LAYERS)
      .optional()
      .describe('speedLines/focusLines: "behind" the actors, over the set (default); "replace": a plain backdrop (`color` for speedLines, `fill` for focusLines) in place of the set, the actors drawn clean on top; "over": on top of everything. With `actor`, behind / replacing up to that actor only. Effects library (fire, smoke, splash, explosion, beam, magicCircle, shockwave, lightning): "behind" or "over" the actors (magicCircle defaults to behind, the others over)'),
    to: z
      .union([z.string(), Vec2Schema])
      .optional()
      .describe("beam / lightning: the other end — an actor id (its chest), a prop id or a scene point. Default: a beam 900 units ahead, lightning from straight above"),
    tilt: z.number().min(0).max(1).optional().describe("magicCircle / shockwave / splash: how round the ground ring is seen (1 = a full circle, 0.3 = lying on the ground)"),
  }),
  z.strictObject({
    ...At,
    action: z.literal("shake"),
    duration: z.number().positive().optional(),
    amount: z.number().optional(),
    frequency: z.number().positive().optional(),
  }),
  z.strictObject({
    ...At,
    action: z.literal("sound"),
    audio: z.string(),
    volume: z.number().optional(),
    from: z.number().min(0).optional().describe("Start this many seconds into the file (one music track carried across the scenes of an episode)"),
    duration: z.number().positive().optional().describe("Stop after this many seconds (default: play the whole file, or until the scene ends with loop)"),
    loop: z.boolean().optional().describe("Repeat the file until `duration` or the end of the scene / shot (a music bed, an ambience)"),
    fadeIn: z.number().min(0).optional().describe("Seconds to rise from silence"),
    fadeOut: z.number().min(0).optional().describe("Seconds to fall to silence before the stop (needs duration, or a loop: it fades out at the scene's end)"),
    duck: z.number().min(0).max(1).optional().describe("Volume factor while anyone speaks (a `say` with audio): 0.3 keeps a music bed at 30 % under the lines"),
  }),
  z
    .strictObject({
      ...At,
      ...ActorRef,
      action: z.literal("afterimage"),
      duration: z.number().positive().optional().describe("Seconds the actor leaves copies behind (default 0.5); the trail drains away after it"),
      count: z.number().int().min(1).max(12).optional().describe("Copies drawn at once (default 4)"),
      spacing: z.number().positive().optional().describe("Seconds between copies (default two drawings: 2 frames on ones and twos, 3 on threes…)"),
      color: z.string().optional().describe("Tint colour (default #5ec8ff)"),
      tint: z.number().min(0).max(1).optional().describe("How much the copies are tinted: 0 = the drawing, 1 = a flat coloured shape (default 0.6)"),
      opacity: z.number().min(0).max(1).optional().describe("Opacity of the nearest copy (default 0.5); farther ones fade out"),
    })
    .describe("Afterimages: tinted, fading copies of the actor's past drawings left behind it (a dash, a dodge)"),
  z
    .strictObject({
      ...At,
      actor: z.string().optional().describe("Only this actor (default: the scene's timing, for every actor without its own)"),
      action: z.literal("timing"),
      twos: Twos.describe("Frames per drawing from now on: 1 (ones: a sakuga beat), 2 (twos), 3 or 4 (a hold)"),
    })
    .describe("Changes the cartoon timing (frames per drawing) from `at`, for the scene or one actor"),
  z
    .strictObject({
      ...At,
      actor: z.string(),
      action: z.literal("freeze"),
      duration: z.number().positive().describe("Seconds the actor is held on the drawing it shows at `at`"),
    })
    .describe("Freezes an actor: one drawing held for `duration` — pose, place, face, blinks and whatever it holds stand still (a comic hold, a commercial's end pose) — then it moves again from where the scene is by then"),
  z
    .strictObject({
      ...At,
      ...ActorRef,
      action: z.literal("stretch"),
      amount: z.number().min(-0.9).describe("Stretch along `angle`: 0.5 = 1.5× as long (and 1/1.5 as thick); negative squashes (-0.3 = 0.7× along, 1/0.7 across)"),
      angle: z.number().optional().describe("Direction of the stretch on screen, degrees (default 90: vertical; 0 = horizontal)"),
      duration: z.number().positive().optional().describe("Seconds (default 0.4): in over the first 20%, held, springing back past rest once"),
      anchor: z.string().optional().describe('The point that stays put: "origin" (default, the feet), "body" (the chest) or a rig anchor'),
    })
    .describe("Squash and stretch on demand: the actor's whole drawing stretched (area kept) for a gag"),
  z
    .strictObject({
      ...At,
      ...ActorRef,
      action: z.literal("smear"),
      duration: z.number().positive().optional().describe("Seconds (default 0.3)"),
      amount: z.number().min(0).max(1).optional().describe("Smear amount 0..1 during the span (default 1), as `animation.smear`"),
    })
    .describe("Smears on demand: the actor's fast moves are smeared during the span (as `animation.smear`), whatever the scene's setting"),
  z
    .strictObject({
      ...At,
      action: z.literal("scroll"),
      layer: z.string(),
      speed: z.union([z.number(), Vec2Schema]).describe("New scroll speed, art px per second (a number: along x); 0 stops it"),
      duration: z.number().min(0).optional().describe("Seconds to change speed (default 0.3, smooth); 0 = at once"),
    })
    .describe("Changes a layer's scroll speed: a background sliding under a held character starts, stops or speeds up"),
  z.strictObject({
    ...At,
    action: z.literal("light"),
    channel: z.string().describe("Lighting channel, e.g. lights.sun.intensity, lighting.ambient.opacity"),
    value: ValueSchema,
    duration: z.number().min(0).optional(),
    ease: EaseSchema.optional(),
  }),
  ParticlesActionSchema,
]);

// ---------------------------------------------------------------------------
// Checks (expectations about the animation, verified by `checkScene`)
// ---------------------------------------------------------------------------

/** Allen's interval relations, for `order` expectations. */
export const INTERVAL_RELATIONS = ["before", "after", "meets", "metBy", "overlaps", "overlappedBy", "during", "contains", "starts", "startedBy", "finishes", "finishedBy", "equals"] as const;
export type IntervalRelation = (typeof INTERVAL_RELATIONS)[number];

export const EXPECT_PREDICATES = ["contact", "apart", "near", "at", "facing", "inFrame", "outOfFrame", "visible", "hidden", "still", "moving", "holding", "speaking", "playing", "order"] as const;
export type ExpectPredicate = (typeof EXPECT_PREDICATES)[number];

const ExpectRefSchema = z
  .string()
  .describe('What is measured: an actor id ("ana": its origin, between the feet; its posed head for `facing` targets and `inFrame`), an actor anchor ("ana.hand", "ana.head") or a prop id ("cup": its placed origin)');

export const ExpectWhenSchema = z
  .strictObject({
    at: z.number().min(0).optional().describe("One moment (seconds)"),
    from: z.number().min(0).optional().describe("Start of the span (seconds; default the scene's start, or the action's)"),
    to: z.number().min(0).optional().describe("End of the span (seconds; default the scene's end, or the action's)"),
    during: z.string().optional().describe('The time span of an action: its `id`, or "#<index>" in the script'),
    after: z.string().optional().describe("From the end of this action (its id or #index) to `to` (default the scene's end)"),
    before: z.string().optional().describe("From `from` (default 0) to the start of this action"),
  })
  .describe("When it must hold (default: the whole scene)");

export const ExpectationSchema = z
  .strictObject({
    id: z.string().optional().describe("A name for the report"),
    that: z.enum(EXPECT_PREDICATES).describe("The predicate (see FORMAT §3.11)"),
    subject: ExpectRefSchema.optional().describe("What the predicate is about (all but `order`)"),
    object: z.union([ExpectRefSchema, Vec2Schema]).optional().describe("The other thing or a scene point: contact / apart / near / facing / holding (a prop)"),
    within: z.number().min(0).optional().describe("Distance (scene px) for contact (default 6% of the subject's height), near and at (default 12%)"),
    min: z.number().min(0).optional().describe("Least distance (scene px) for apart (default 12% of the subject's height)"),
    x: z.number().optional().describe("`at`: the scene x it must be at"),
    y: z.number().optional().describe("`at`: the scene y (optional)"),
    speed: z.number().min(0).optional().describe("still / moving: the speed (scene px/s) that separates them (default 5% of the subject's height per second)"),
    clip: z.string().optional().describe("`playing`: the clip"),
    margin: z.number().min(0).max(0.5).optional().describe("inFrame / outOfFrame: the margin kept inside the frame's edges, as a fraction of its size (default 0.03)"),
    mode: z.enum(["always", "sometime", "end"]).optional().describe("always (default): on every sampled frame of the span; sometime: on at least one; end: on the span's last frame"),
    first: z.string().optional().describe("`order`: an action (id or #index)"),
    relation: z.enum(INTERVAL_RELATIONS).optional().describe("`order`: how `first`'s span relates to `second`'s (Allen's relations; spans within one frame count as touching)"),
    second: z.string().optional().describe("`order`: another action (id or #index)"),
    when: ExpectWhenSchema.optional(),
    severity: z.enum(["error", "warning"]).optional().describe("How a failure is reported (default error)"),
    note: z.string().optional().describe("Why it matters (repeated in the report)"),
  })
  .describe("An expectation about the animation, verified on the evaluated frames by `checkScene` / `toon check`");
export type Expectation = z.infer<typeof ExpectationSchema>;

export const CheckIgnoreSchema = z.union([
  z.string().describe("A check code to skip everywhere"),
  z.strictObject({
    code: z.string(),
    actor: z.string().optional(),
    from: z.number().min(0).optional(),
    to: z.number().min(0).optional(),
  }),
]);

export const ChecksSchema = z
  .strictObject({
    expect: z.array(ExpectationSchema).optional().describe("Expectations written from the script before animating: verified on every sampled frame"),
    ignore: z.array(CheckIgnoreSchema).optional().describe("Automatic checks to skip (a slide on ice that is meant): a code, or a code for one actor and span"),
  })
  .describe("What `checkScene` / `toon check` verifies besides its automatic checks (FORMAT §3.11). Rendering ignores it");
export type ChecksDef = z.infer<typeof ChecksSchema>;

export const SceneSchema = z.strictObject({
  $schema: z.string().optional(),
  format: z.literal("toon-scene"),
  version: z.literal(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  duration: z.number().positive(),
  clock: z
    .number()
    .optional()
    .describe("What the scene's time 0 is on the clock of the film it is a part of (seconds, default 0): the characters' behaviours (blinks, breathing, sway) run on that clock, so a film cut into several scenes keeps them going across its cuts instead of starting them again in every scene"),
  background: z.string().optional(),
  characters: z.record(z.string(), z.string()).describe("Character id → path/URL of a .toon.json"),
  audio: z.record(z.string(), z.string()).optional(),
  lipsync: z.record(z.string(), z.string()).optional(),
  world: z
    .strictObject({
      gravity: Vec2Schema.optional(),
      ground: z.number().optional(),
      walls: z.boolean().optional(),
      rate: z.number().positive().optional(),
      surfaces: z.array(SurfaceSchema).optional().describe("Walkable ground lines (branches, hills, floors)"),
    })
    .optional(),
  camera: z
    .strictObject({
      x: z.number().optional(),
      y: z.number().optional(),
      zoom: z.number().positive().optional(),
      rotation: z.number().optional(),
      handheld: z.number().min(0).optional(),
      dolly: z.number().optional(),
      focus: z.union([z.number(), z.string()]).optional(),
      blur: z.number().min(0).optional(),
      focusRange: z.number().positive().optional(),
      motionBlur: z.number().min(0).max(1).optional(),
      bounds: z
        .tuple([z.number(), z.number(), z.number(), z.number()])
        .optional()
        .describe("[minX, minY, maxX, maxY]: the view never shows outside this scene area"),
    })
    .optional(),
  lighting: LightingSchema.optional(),
  animation: AnimationSchema.optional(),
  layers: z.array(LayerSchema).optional(),
  actors: z.array(ActorSchema).optional(),
  props: z.array(PropSchema).optional(),
  tracks: TracksSchema.optional(),
  script: z.array(ActionSchema).optional(),
  checks: ChecksSchema.optional(),
});

// ---------------------------------------------------------------------------
// Sequence (shots)
// ---------------------------------------------------------------------------

export const ShotTransitionSchema = z.strictObject({
  type: z.enum(["cut", "crossfade", "fade", "iris", "wipe", "flash"]),
  duration: z.number().min(0).optional(),
  color: z.string().optional(),
  direction: z.enum(["left", "right", "up", "down"]).optional(),
  target: z.union([z.string(), Vec2Schema]).optional().describe("iris center: actor id or screen point"),
});

export const SequenceSchema = z.strictObject({
  $schema: z.string().optional(),
  format: z.literal("toon-sequence"),
  version: z.literal(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  scenes: z.record(z.string(), z.string()).describe("Scene id → path/URL of a .scene.json"),
  shots: z
    .array(
      z.strictObject({
        scene: z.string(),
        from: z.number().min(0).optional().describe("Start time inside the scene (default 0)"),
        duration: z.number().positive().optional().describe("Shot length (default: rest of the scene)"),
        transition: ShotTransitionSchema.optional().describe("Transition from the previous shot into this one"),
        muteSpeech: z.boolean().optional().describe("Show the scene without its speech (no lip sync, no voice audio): replays under other audio"),
          speed: z.number().refine((v) => v !== 0, "speed cannot be 0").optional().describe("Scene seconds per shot second (default 1); negative plays it backwards from `from` (a tape rewinding). A shot not at speed 1 is silent"),
          overlay: z.enum(["vhs"]).optional().describe("Drawn over the shot: `vhs` — a tape rewinding (scanlines, a rolling tracking band, colour fringes, ◀◀)"),
      }),
    )
    .min(1),
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Value = z.infer<typeof ValueSchema>;
export type Keyframe = z.infer<typeof KeyframeSchema>;
export type Tracks = z.infer<typeof TracksSchema>;
export type BoneDef = z.infer<typeof BoneSchema>;
export type PartDef = z.infer<typeof PartSchema>;
export type RigidPartDef = z.infer<typeof RigidPartSchema>;
export type SwitchPartDef = z.infer<typeof SwitchPartSchema>;
export type SkinnedPartDef = z.infer<typeof SkinnedPartSchema>;
export type HosePartDef = z.infer<typeof HosePartSchema>;
export type MorphPartDef = z.infer<typeof MorphPartSchema>;
export type AnchorDef = z.infer<typeof AnchorSchema>;
export type IkDef = z.infer<typeof IkSchema>;
export type ColliderDef = z.infer<typeof ColliderSchema>;
export type PhysicsDef = z.infer<typeof PhysicsSchema>;
export type SpringPhysicsDef = z.infer<typeof SpringPhysicsSchema>;
export type JigglePhysicsDef = z.infer<typeof JigglePhysicsSchema>;
export type ControlDef = z.infer<typeof ControlSchema>;
export type VisemeControlDef = z.infer<typeof VisemeControlSchema>;
export type AimControlDef = z.infer<typeof AimControlSchema>;
export type PoseControlDef = z.infer<typeof PoseControlSchema>;
export type BehaviorDef = z.infer<typeof BehaviorSchema>;
export type ClipDef = z.infer<typeof ClipSchema>;
export type DeformerDef = z.infer<typeof DeformerSchema>;
export type DriverDef = z.infer<typeof DriverSchema>;
export type ToonDoc = z.infer<typeof ToonSchema>;

export type BodyDef = z.infer<typeof BodySchema>;
export type LayerDef = z.infer<typeof LayerSchema>;
export type LightDef = z.infer<typeof LightSchema>;
export type LightingDef = z.infer<typeof LightingSchema>;
export type ActorDef = z.infer<typeof ActorSchema>;
export type PropDef = z.infer<typeof PropSchema>;
export type MouthCue = z.infer<typeof MouthCueSchema>;
export type LipsyncDoc = z.infer<typeof LipsyncSchema>;
export type ActionDef = z.infer<typeof ActionSchema>;
export type SceneDoc = z.infer<typeof SceneSchema>;
export type SurfaceDef = z.infer<typeof SurfaceSchema>;
export type SequenceDoc = z.infer<typeof SequenceSchema>;
export type ShotTransitionDef = z.infer<typeof ShotTransitionSchema>;
