import { z } from "zod";
import { PARTICLE_EMITTERS, PARTICLE_GROUND_MODES, PARTICLE_LAYERS, PARTICLE_PRESETS, PARTICLE_SHAPES, PARTICLE_SPACES } from "../particles";

const Vec2 = z.tuple([z.number(), z.number()]).describe("[x, y]");
const Range = z.union([z.number(), z.tuple([z.number(), z.number()])]);

/** The `particles` script action (FORMAT §3.4b). */
export const ParticlesActionSchema = z.strictObject({
  at: z.number().min(0).describe("Start time in seconds"),
  id: z.string().optional().describe("A name for this action, for the scene's `checks.expect` to refer to"),
  action: z.literal("particles"),
  preset: z.enum(PARTICLE_PRESETS).optional().describe("Start from a preset (dustTrail, sparks, debris, rain, snow, leaves, confetti, smoke, bubbles); every other field overrides it"),
  duration: z.number().min(0).optional().describe("Seconds it emits (default: to the end of the scene with a rate, 0 for a burst alone); its particles then live out their lifetime"),
  actor: z.string().optional().describe("Attach the emitter to this actor"),
  anchor: z.string().optional().describe('Actor anchor (default "origin", between the feet; "body" = the chest)'),
  prop: z.string().optional().describe("Attach the emitter to this prop"),
  offset: Vec2.optional().describe("Offset from the anchor / prop (px; mirrored on an actor facing left)"),
  x: z.number().optional().describe("Emitter point when not attached (scene x; screen x in screen space)"),
  y: z.number().optional().describe("Emitter point when not attached (scene y; screen y in screen space)"),
  space: z.enum(PARTICLE_SPACES).optional().describe('"world": left in the scene where born (default); "local": moving with the emitter; "screen": fixed to the frame'),
  layer: z.enum(PARTICLE_LAYERS).optional().describe('"behind" the actors (just under the attached actor) or "over" them'),
  z: z.number().optional().describe("Explicit draw order (overrides layer)"),
  shape: z.enum(PARTICLE_SHAPES).optional().describe("circle | streak | drop | flake | leaf | confetti | spark | debris | puff | bubble"),
  emitter: z.enum(PARTICLE_EMITTERS).optional().describe('Where particles are born: "point", a horizontal "line" `width` long, or an "area" `width` × `height`'),
  width: z.number().min(0).optional().describe("Emitter line length / area width (px)"),
  height: z.number().min(0).optional().describe("Emitter area height (px)"),
  rate: z.number().min(0).optional().describe("Particles per second"),
  burst: z.number().int().min(0).optional().describe("Particles born at once at `at`"),
  max: z.number().int().positive().max(10000).optional().describe("Cap on particles alive at once (default 2000, at most 10000): the rate is lowered to keep under it"),
  prewarm: z.boolean().optional().describe("Start as if already emitting for a whole lifetime (rain already falling)"),
  lifetime: Range.optional().describe("Seconds a particle lives: a number or [min, max]"),
  speed: Range.optional().describe("Launch speed px/s: a number or [min, max]"),
  direction: z.number().optional().describe("Launch direction in degrees: 0 = right, 90 = down, -90 = up (mirrored on an actor facing left)"),
  spread: z.number().min(0).max(360).optional().describe("Launch cone width in degrees (360 = every way)"),
  gravity: z.union([z.number(), Vec2]).optional().describe("Acceleration px/s² (a number pulls down; negative rises)"),
  wind: z.union([z.number(), Vec2]).optional().describe("Air velocity px/s (a number blows sideways)"),
  drag: z.number().min(0).optional().describe("Linear drag 1/s: particles slow down towards the wind"),
  size: z.union([z.number().min(0), z.array(z.number().min(0)).min(1)]).optional().describe("Size px (a radius for round shapes); an array = stops over the particle's life"),
  vary: z.number().min(0).max(1).optional().describe("Random size variation per particle (± share)"),
  opacity: z.union([z.number().min(0).max(1), z.array(z.number().min(0).max(1)).min(1)]).optional().describe("Opacity; an array = stops over life"),
  color: z.union([z.string(), z.array(z.string()).min(1)]).optional().describe("Colour; an array = stops over life (hex colours blend)"),
  palette: z.array(z.string()).min(1).optional().describe("One colour picked at random per particle (confetti)"),
  ink: z.string().optional().describe('Outline colour ("none": no outline)'),
  inkWidth: z.number().min(0).optional().describe("Outline width px"),
  rotation: Range.optional().describe("Initial rotation in degrees: a number or [min, max]"),
  spin: Range.optional().describe("Spin in degrees/s: a number or [min, max]"),
  sway: z.number().min(0).optional().describe("Side-to-side flutter amplitude px (snow, leaves)"),
  swayRate: z.number().min(0).optional().describe("Flutter rate Hz"),
  ground: z
    .union([z.boolean(), z.number(), z.tuple([z.number(), z.number()])])
    .optional()
    .describe("Ground plane y (scene y in world space, screen y in screen space); [min, max]: each particle lands at its own depth; true: the emitter's y at birth (or world.ground); false: none"),
  onGround: z.enum(PARTICLE_GROUND_MODES).optional().describe("At the ground: bounce (default), stop, or die"),
  bounce: z.number().min(0).max(1).optional().describe("Bounce restitution"),
  friction: z.number().min(0).max(1).optional().describe("Share of sideways speed kept at each bounce"),
  splash: z.boolean().optional().describe("A small splash where a particle dies on the ground (rain)"),
  inherit: z.number().optional().describe("Share of the emitter's velocity given to newborn particles (negative: kicked back)"),
  whenMoving: z.union([z.boolean(), z.number().min(0)]).optional().describe("Only emit while the emitter moves (true = faster than 60 px/s, or a speed in px/s)"),
  scale: z.number().positive().optional().describe("Scales every length of the preset (sizes, speeds, gravity, emitter)"),
  seed: z.number().int().optional().describe("Random seed (default: from the action's position in the script)"),
});
