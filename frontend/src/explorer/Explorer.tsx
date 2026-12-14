import { useLayoutEffect, useReducer, useRef } from "react";
import { flushSync } from "react-dom";
import { Comparison } from "../Exhibit";
import type { Evidence, Run } from "../evidence";
import { delta, n, scopes, seconds } from "../format";
import { Inspector, Report } from "./Inspector";
import { type Choice, choose, lookup, type Selection, turns } from "./state";

function RunComparison({ a, b }: { a: Run; b: Run }) {
  return (
    <Comparison
      headings={["Run totals", "A · Default", "B · Repaired"]}
      rows={[
        ["Input tokens", n(a.observed.inputs), n(b.observed.inputs)],
        ["Of which cached", n(a.observed.cached), n(b.observed.cached)],
        ["Output tokens", n(a.observed.outputs), n(b.observed.outputs)],
        ["Total tokens", n(a.tokens), n(b.tokens)],
        ["Agent duration", seconds(a.observed.latency_ms), seconds(b.observed.latency_ms)],
        [
          "Tool mismatches",
          `${a.mismatches}/${a.steps.length}`,
          `${b.mismatches}/${b.steps.length}`,
        ],
        ["Reported total", n(a.total), n(b.total)],
        [
          "Structured pass",
          a.structured_complete ? "Yes" : "No",
          b.structured_complete ? "Yes" : "No",
        ],
      ]}
    />
  );
}

export function Explorer({
  data,
  initial,
  close,
}: {
  data: Evidence;
  initial: Selection;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [state, send] = useReducer((s: Selection, c: Choice) => choose(data, s, c), initial);
  const { pair, task, selected, step, id, a, b } = lookup(data, state);
  function inspect(call: number | null) {
    flushSync(() => send({ type: "call", call }));
    if (detail.current?.querySelector<HTMLElement>(".return")?.offsetWidth) {
      detail.current.focus({ preventScroll: true });
      detail.current.scrollIntoView({ block: "start" });
    }
  }
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="explorer-heading" onCancel={close}>
      <div className="dialog-head">
        <h2 id="explorer-heading">Execution explorer</h2>
        <button type="button" onClick={close}>
          Close
        </button>
      </div>
      <div className="dialog-body">
        <p className="label">Recorded replay · {id}</p>
        <div className="picker">
          <label>
            Matched pair
            <select
              value={pair.baseline}
              onChange={(event) => send({ type: "pair", id: event.target.value })}
            >
              {data.pairs.map((p) => (
                <option key={p.baseline} value={p.baseline}>
                  {p.baseline} / {p.repaired} · {scopes[p.baseline.slice(0, 2) as typeof task]}
                </option>
              ))}
            </select>
          </label>
          <div className="switches">
            {(["baseline", "repaired"] as const).map((arm) => (
              <button
                key={arm}
                type="button"
                aria-pressed={state.arm === arm}
                onClick={() => send({ type: "arm", arm })}
              >
                {arm === "baseline" ? "Baseline" : "Repaired"} · {pair[arm]}
              </button>
            ))}
          </div>
        </div>
        <p className="scope-line">
          <span>{scopes[task]}</span>
          <span>
            {pair.same_calls
              ? "Identical tools and arguments in order"
              : "Different call sequences"}
          </span>
        </p>
        {task === "T4" && (
          <p>NA is Namibia in the country column. AF is Africa in the continent column.</p>
        )}
        {task === "T6" && (
          <p>Canada uses country code CA. NA in the raw groups means North America.</p>
        )}
        <div className="inspection">
          <section className="timeline">
            <h3>Recorded calls</h3>
            <p className="hint">
              Calls in one turn were requested together. Order shows sequence only.
            </p>
            <p className="source-node">
              <b>Import {state.arm === "baseline" ? "A" : "B"}</b>
              {state.arm === "baseline"
                ? "pandas defaults · the code NA becomes null"
                : "empty fields only · the code NA is kept"}
            </p>
            {turns(selected).map(([turn, calls]) => (
              <div key={turn} className="turn">
                <h4>Turn {turn}</h4>
                {calls?.map(({ step: s, ref }) => (
                  <button
                    key={ref}
                    className={
                      step?.source === "shared" && s.source === "shared" ? "linked" : undefined
                    }
                    data-source={s.source}
                    data-match={s.matches_csv}
                    type="button"
                    aria-pressed={state.call === ref}
                    onClick={() => inspect(ref)}
                  >
                    R{ref} · {s.tool}
                    <small>
                      {s.source === "csv" ? "Separate read" : "Shared import"} ·{" "}
                      <b>{s.matches_csv ? "Matches" : "Mismatch"}</b>
                    </small>
                  </button>
                ))}
              </div>
            ))}
            <button
              type="button"
              className="final"
              aria-pressed={state.call === null}
              onClick={() => inspect(null)}
            >
              Final report
            </button>
            <p className="hint">
              {step?.source === "shared" && "The marked calls share one parsed table. "}
              {selected.recovery
                ? `R${selected.recovery_step} confirmed the total. ${selected.recovery === "follow_up" ? "Requested in a later turn." : "Requested in the same turn as the discrepancy."}`
                : "No mismatch and recovery sequence."}
            </p>
          </section>
          <div ref={detail} tabIndex={-1} className="detail">
            <button
              type="button"
              className="return"
              onClick={() => {
                const current = dialog.current?.querySelector<HTMLButtonElement>(
                  '.timeline [aria-pressed="true"]',
                );
                current?.focus({ preventScroll: true });
                current?.scrollIntoView({ block: "center" });
              }}
            >
              Back to calls
            </button>
            <span className="sr" aria-live="polite">
              {id} ·{" "}
              {step
                ? `R${state.call} ${step.tool} · ${n(step.returned)} represented`
                : "Final report"}
            </span>
            {step && state.call ? (
              <Inspector
                key={`${id}-${state.call}`}
                data={data}
                task={task}
                step={step}
                refNumber={state.call}
                load={state.arm === "baseline" ? "A" : "B"}
              />
            ) : (
              <Report run={selected} task={task} data={data} />
            )}
          </div>
        </div>
        <section className="comparison">
          <h3>Paired measurements</h3>
          <p>
            Repaired minus baseline · {delta(pair.token_delta, "tokens")} ·{" "}
            {delta(pair.latency_delta_ms, "seconds")}
          </p>
          <RunComparison a={a} b={b} />
          <p className="hint">
            Usage sums all model calls. Agent duration includes import and excludes the external
            check. No individual call timings or message text are available here.
          </p>
        </section>
      </div>
    </dialog>
  );
}
