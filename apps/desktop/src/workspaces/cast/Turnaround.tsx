import type { ToonDoc } from "@anime-studio/core";
import { useEffect, useMemo, useState } from "react";
import { Checkbox } from "../../ui/fields";
import { Superseded, rowInWorker, svgUrl } from "./engine";
import { labelOf } from "./looks";
import type { RigSummary } from "./render";

/** The angles shown unless "All angles" is on (those a rig has, in its turning order). */
const KEY_VIEWS = ["front", "half", "profile", "side", "away", "back"];
/** The emotions shown unless "All emotions" is on. */
const KEY_EMOTIONS = ["neutral", "happy", "sad", "angry", "surprised", "scared"];
const CELL = { width: 150, height: 196 };

/** The rig's views in turning order (`meta.views.order` when the rig records it). */
export function viewOrder(doc: ToonDoc, summary: RigSummary): string[] {
  const order = (doc.meta as { views?: { order?: string[] } } | undefined)?.views?.order;
  if (!order) return summary.views;
  return [...order.filter((v) => summary.views.includes(v)), ...summary.views.filter((v) => !order.includes(v))];
}

/**
 * The turnaround: the rig's views as columns, a row per emotion — a model sheet drawn by the
 * engine (in the render worker, a row at a time, so it fills in as it goes).
 */
export function Turnaround({ doc, docKey, summary }: { doc: ToonDoc; docKey: string; summary: RigSummary }) {
  const [allViews, setAllViews] = useState(false);
  const [allEmotions, setAllEmotions] = useState(false);
  const ordered = useMemo(() => viewOrder(doc, summary), [doc, summary]);
  const views = allViews ? ordered : ordered.filter((v) => KEY_VIEWS.includes(v));
  const emotions: (string | null)[] = summary.emotions.length ? (allEmotions ? summary.emotions : summary.emotions.filter((e) => KEY_EMOTIONS.includes(e))) : [null];
  const [rows, setRows] = useState<Record<string, string[] | { error: string }>>({});
  const viewsKey = views.join(",");
  const emotionsKey = emotions.join(",");

  useEffect(() => {
    let live = true;
    setRows({});
    void (async () => {
      for (const [i, e] of emotions.entries()) {
        try {
          const svgs = await rowInWorker(docKey, doc, views, e, CELL, `turnaround-row-${i}`);
          if (!live) return;
          setRows((r) => ({ ...r, [String(e)]: svgs }));
        } catch (err) {
          if (!live || err instanceof Superseded) return;
          setRows((r) => ({ ...r, [String(e)]: { error: err instanceof Error ? err.message : String(err) } }));
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [doc, docKey, viewsKey, emotionsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const nViews = summary.views.length || 1;
  const nEmotions = summary.emotions.length || 1;
  // A rig with one drawing: its emotions side by side on one row.
  const flat = !views.length;
  const columns: string[] = flat ? emotions.map((e) => (e ? labelOf(e) : "Rest")) : views.map(labelOf);
  const cell = (svg: string | undefined, alt: string, err?: string) =>
    svg ? <img src={svgUrl(svg)} alt={alt} /> : err ? <span className="cast-thumb-error" title={err}>Error</span> : <span className="cast-thumb-spinner" aria-hidden />;
  return (
    <section className="cast-section cast-turnaround" aria-labelledby="cast-turn-title">
      <header className="cast-section-head">
        <h2 id="cast-turn-title">Turnaround</h2>
        <span className="faint tabular">
          {flat ? "One drawing" : `${nViews} view${nViews === 1 ? "" : "s"}`} × {nEmotions} emotion{nEmotions === 1 ? "" : "s"}
        </span>
        <span className="cast-section-gap" />
        {summary.views.length > views.length || allViews ? <Checkbox checked={allViews} onChange={setAllViews} label="All angles" /> : null}
        {summary.emotions.length > emotions.length || allEmotions ? <Checkbox checked={allEmotions} onChange={setAllEmotions} label="All emotions" /> : null}
      </header>
      <div className="cast-sheet" role="table" aria-label={flat ? "Turnaround: emotions" : "Turnaround: views by emotions"}>
        <div className="cast-sheet-row cast-sheet-head" role="row">
          <span role="columnheader" className="cast-sheet-corner" />
          {columns.map((c, i) => (
            <span key={`${c}-${i}`} role="columnheader" className="cast-sheet-col">
              {c}
            </span>
          ))}
        </div>
        {flat ? (
          <div className="cast-sheet-row" role="row">
            <span role="rowheader" className="cast-sheet-label">
              Main
            </span>
            {emotions.map((e) => {
              const row = rows[String(e)];
              return (
                <span key={String(e)} role="cell" className="cast-sheet-cell">
                  {cell(Array.isArray(row) ? row[0] : undefined, e ?? "rest", row && !Array.isArray(row) ? row.error : undefined)}
                </span>
              );
            })}
          </div>
        ) : (
          emotions.map((e) => {
            const row = rows[String(e)];
            return (
              <div key={String(e)} className="cast-sheet-row" role="row">
                <span role="rowheader" className="cast-sheet-label">
                  {e ? labelOf(e) : "Rest"}
                </span>
                {views.map((v, i) => (
                  <span key={v} role="cell" className="cast-sheet-cell">
                    {cell(Array.isArray(row) ? row[i] : undefined, `${e ?? "rest"}, ${v}`, row && !Array.isArray(row) ? row.error : undefined)}
                  </span>
                ))}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
