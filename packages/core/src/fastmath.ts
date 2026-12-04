/**
 * Internal (not exported from the package): arithmetic for the hot loops, equal bit for bit to the
 * built-ins they stand for.
 */

/**
 * `Math.hypot(a, b, c)`, bit for bit, several times faster: V8's own algorithm (the values divided
 * by the largest, their squares summed with Kahan's compensation, the root scaled back), without
 * the builtin's variadic call. `perf-determinism.test.ts` checks it against `Math.hypot` on the
 * running engine.
 */
export function hypot3(a: number, b: number, c: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  c = Math.abs(c);
  let max = 0;
  if (a > max) max = a;
  if (b > max) max = b;
  if (c > max) max = c;
  if (max === Infinity) return Infinity;
  if (a !== a || b !== b || c !== c) return NaN;
  if (max === 0) return 0;
  const x = a / max, y = b / max, z = c / max;
  // Kahan's sum of the squares, from 0. (Its first step leaves the sum at x², the compensation at 0:
  // x² ≥ 0, so x² − 0 and 0 + x² are x² exactly.)
  const sx = x * x, sy = y * y, p = sx + sy;
  const comp = p - sx - sy;
  return Math.sqrt(p + (z * z - comp)) * max;
}
