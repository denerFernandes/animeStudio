import { handleRequest } from "./handle";
import type { EngineRequest, EngineResponse } from "./protocol";

/**
 * The cast workspace's engine worker: kit builds (a cartoon rig takes a second or more, an anime
 * human several) and engine stills run here so the interface never freezes.
 */
// (Typed by hand: the "webworker" lib conflicts with the DOM lib the rest of the app compiles with.)
const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; req: EngineRequest }>) => void) | null; postMessage(message: EngineResponse): void };

scope.onmessage = (e: MessageEvent<{ id: number; req: EngineRequest }>) => {
  const { id, req } = e.data;
  let res: EngineResponse;
  try {
    res = { id, ok: true, value: handleRequest(req) };
  } catch (err) {
    res = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  scope.postMessage(res);
};
