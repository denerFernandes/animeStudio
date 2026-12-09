import type { ToonDoc } from "@anime-studio/core";
import { buildCharacter } from "./build";
import { importCharacter } from "./imports";
import type { EngineRequest } from "./protocol";
import { MISSING_DOC } from "./protocol";
import { thumbnailSvg, turnaroundRow } from "./render";

/**
 * Runs one engine request (in the worker, or in the calling thread when there is no worker). Holds
 * the last few turnaround documents by key so a whole sheet sends a big rig once.
 */
const docs = new Map<string, ToonDoc>();
const KEEP = 3;

export function handleRequest(req: EngineRequest): unknown {
  switch (req.op) {
    case "build": {
      const doc = buildCharacter(req.builder, req.name, req.look, req.options);
      return req.still ? { doc, svg: thumbnailSvg(doc, req.still) } : doc;
    }
    case "thumb": {
      const doc = req.doc ?? (JSON.parse(req.text ?? "null") as ToonDoc);
      return thumbnailSvg(doc, { width: req.width, height: req.height, pose: req.pose });
    }
    case "import":
      return importCharacter(req.fileName, req.bytes, req.name);
    case "row": {
      if (req.doc) {
        docs.delete(req.docKey);
        docs.set(req.docKey, req.doc);
        while (docs.size > KEEP) docs.delete(docs.keys().next().value!);
      }
      const doc = docs.get(req.docKey);
      if (!doc) throw new Error(MISSING_DOC);
      return turnaroundRow(doc, { views: req.views, emotion: req.emotion, width: req.width, height: req.height });
    }
  }
}
