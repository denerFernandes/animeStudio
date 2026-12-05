/** Errors and warnings of scene compilation. */



/** A problem found compiling a scene: where (`script[12] (pose)`) and what. */
export interface SceneProblem {
  path: string;
  message: string;
}

export class SceneError extends Error {
  /** The message without the path in front. */
  readonly detail: string;
  /**
   * Every problem found. A script is compiled to the end, so a scene with several bad actions
   * throws one SceneError listing them all (one per action); otherwise this is the error itself.
   */
  readonly problems: SceneProblem[];
  constructor(
    message: string,
    public path?: string,
    problems?: SceneProblem[],
  ) {
    super(path ? `${path}: ${message}` : message);
    this.name = "SceneError";
    this.detail = message;
    this.problems = problems ?? [{ path: path ?? "(root)", message }];
  }
}

/** A scene that compiles but is probably not what was meant (`compileScene` → `warnings`). */
export type SceneWarning = SceneProblem;
