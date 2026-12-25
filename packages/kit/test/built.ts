import { type CartoonLook, type CartoonOptions, cartoonCharacter as build } from "../src";

/**
 * `cartoonCharacter` for the tests: a character asked for twice in a file is built once (a build takes
 * seconds, and is the same every time). Each call gets its own copy, to change as it likes.
 */
const made = new Map<string, ReturnType<typeof build>>();
export function cartoonCharacter(look: CartoonLook, opts: CartoonOptions = {}): ReturnType<typeof build> {
  const key = JSON.stringify([look, opts]);
  if (!made.has(key)) made.set(key, build(look, opts));
  return structuredClone(made.get(key)!);
}
