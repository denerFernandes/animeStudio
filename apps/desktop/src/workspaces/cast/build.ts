import type { ToonDoc } from "@anime-studio/core";
import { type AnimalLook, type BirdLook, type BlobLook, type CartoonLook, type CartoonOptions, type HumanLook, type LivingPropLook, animalCharacter, birdCharacter, blobCharacter, cartoonCharacter, humanCharacter, livingPropCharacter } from "@anime-studio/kit";
import type { Builder } from "../../project/schema";
import { type BuildOptions, type Look, normalizeLook } from "./looks";

/**
 * Builds the character with the kit (synchronous, and slow for the cartoon and human builders:
 * the app runs it in a worker, see `engine.ts`). The look is cleaned with {@link normalizeLook}
 * first, so it never hands the kit a value outside its types.
 */
export function buildCharacter(builder: Builder, name: string, look: Look, options: BuildOptions = {}): ToonDoc {
  const n = normalizeLook(builder, look, options);
  const l = { ...n.look, name };
  const o = n.options;
  // The look is checked field by field against the kit's types above (normalizeLook), so the casts
  // below only restate what the descriptions guarantee.
  switch (builder) {
    case "cartoon":
      return cartoonCharacter(l as unknown as CartoonLook, o as CartoonOptions);
    case "human":
      return humanCharacter(l as unknown as HumanLook, o as CartoonOptions);
    case "animal":
      return animalCharacter(l as unknown as AnimalLook);
    case "bird":
      return birdCharacter(l as unknown as BirdLook);
    case "blob":
      return blobCharacter(l as unknown as BlobLook);
    case "livingProp":
      return livingPropCharacter(l as unknown as LivingPropLook);
  }
}
