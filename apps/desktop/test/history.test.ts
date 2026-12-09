import { describe, expect, it } from "vitest";
import { editDoc, endGesture, isDirty, markSaved, openDoc, redoDoc, rewriteDoc, undoDoc } from "../src/project/history";

describe("document history", () => {
  const a = { v: 1 };
  const b = { v: 2 };
  const c = { v: 3 };
  it("tracks dirty, undo and redo", () => {
    let d = openDoc("x.toon.json", "character", a);
    expect(isDirty(d)).toBe(false);
    d = editDoc(d, b);
    expect(isDirty(d)).toBe(true);
    d = undoDoc(d);
    expect(d.doc).toBe(a);
    expect(isDirty(d)).toBe(false);
    d = redoDoc(d);
    expect(d.doc).toBe(b);
    d = markSaved(d, b);
    expect(isDirty(d)).toBe(false);
    d = undoDoc(d);
    expect(isDirty(d)).toBe(true);
  });
  it("coalesces a gesture into one step until it ends", () => {
    let d = openDoc("x", "character", a);
    d = editDoc(d, b, "drag");
    d = editDoc(d, c, "drag");
    expect(d.past).toEqual([a]);
    d = endGesture(d);
    d = editDoc(d, { v: 4 }, "drag");
    expect(d.past).toEqual([a, c]);
  });
  it("a new edit clears redo", () => {
    let d = editDoc(openDoc("x", "character", a), b);
    d = undoDoc(d);
    d = editDoc(d, c);
    expect(d.future).toEqual([]);
  });
  it("rewrites the whole history", () => {
    let d = editDoc(openDoc("x", "character", a), b);
    d = rewriteDoc(d, (x) => ({ v: x.v * 10 }));
    expect(d.doc).toEqual({ v: 20 });
    expect(d.saved).toEqual({ v: 10 });
    expect(d.past).toEqual([{ v: 10 }]);
  });
});
