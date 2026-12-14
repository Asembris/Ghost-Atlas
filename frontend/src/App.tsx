import { Fragment, useCallback, useEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { scene } from "./Exhibit";
import { Explorer } from "./explorer/Explorer";
import { type Selection, start } from "./explorer/state";
import { type Action, type Investigation, navigate, stages } from "./investigation";
import { GuideMap } from "./map/GuideMap";
import { Opening, shouldOpen, supportsOpening } from "./opening/Opening";
import { Results, Stories } from "./Results";

export const numerals = ["I", "II", "III", "IV", "V", "VI"] as const;
const next = [
  "Inspect the tools",
  "Check the second grouping",
  "Follow the recovery",
  "Compare the repair",
  "See pilot results",
  "Start again",
] as const;

/** Set figures in the display face's italic, the way an atlas sets its plate numbers. */
export function emphasize(text: string) {
  return text.split(/(\d[\d,]*)/).map((part, i) =>
    i % 2 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: static split of a fixed string
      <em key={i}>{part}</em>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: static split of a fixed string
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Walkthrough({ data }: { data: Investigation }) {
  const [stage, dispatch] = useReducer(navigate, stages[0]);
  const [selection, open] = useState<Selection | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const view = scene(stage, data);
  const index = stages.indexOf(stage);
  const following = stages[index + 1];
  function go(action: Action) {
    // Finish focus transfer in this event so the next keystroke keeps its target.
    flushSync(() => dispatch(action));
    title.current?.focus({ preventScroll: true });
    if ((title.current?.getBoundingClientRect().top ?? 0) < 0)
      title.current?.closest("main")?.scrollIntoView?.({ block: "start" });
  }
  return (
    <>
      <nav aria-label="Investigation steps">
        <ol>
          {stages.map((item, i) => (
            <li key={item}>
              <button
                type="button"
                aria-current={item === stage ? "step" : undefined}
                data-past={i < index}
                onClick={() => go({ type: "jump", stage: item })}
              >
                <span aria-hidden="true">{numerals[i]}</span> {item}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <main className={stage === "Results" ? "summary" : "guide"} data-stage={index + 1}>
        <section aria-labelledby="headline" className="copy" key={`copy-${stage}`}>
          <p className="label kicker">
            <span className="plate">Plate {numerals[index]}</span>
            <span>
              Step {index + 1} of {stages.length} · {stage}
            </span>
          </p>
          <h1 tabIndex={-1} id="headline" ref={title}>
            {emphasize(view.heading)}
          </h1>
          <p className="description">{view.description}</p>
          <div className="actions">
            {index > 0 && (
              <button type="button" onClick={() => go({ type: "back" })}>
                Back
              </button>
            )}
            <button
              type="button"
              className="primary"
              onClick={() => go(following ? { type: "next" } : { type: "jump", stage: stages[0] })}
            >
              {next[index]} <span aria-hidden="true">→</span>
            </button>
          </div>
          <figure className="evidence">
            <figcaption>
              <span className="label">{view.source}</span>
              <strong>{view.caption}</strong>
            </figcaption>
            {view.content}
            <p className="note">{view.note}</p>
          </figure>
          <button
            className="trace-link"
            type="button"
            onClick={() =>
              open(
                start(
                  data.opening.pair.baseline,
                  [null, 1, 3, 4, 1, null][index] ?? null,
                  stage === "Repair" ? "repaired" : "baseline",
                ),
              )
            }
          >
            <span className="trace-glyph" aria-hidden="true" />
            Open execution explorer <span aria-hidden="true">→</span>
          </button>
        </section>
        {stage !== "Results" && <GuideMap key={`map-${stage}`} stage={stage} data={data} />}
      </main>

      <Stories data={data.evidence} open={open} />
      {stage === "Results" && <Results data={data.evidence} open={open} />}
      {selection && <Explorer initial={selection} data={data.evidence} close={() => open(null)} />}
    </>
  );
}

function Mark() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 30 30"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <circle cx="15" cy="15" r="13" opacity="0.55" />
      <ellipse cx="15" cy="15" rx="5.5" ry="13" opacity="0.55" />
      <path d="M2 15h26" opacity="0.55" />
      <circle cx="9.5" cy="10" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="18.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="20.5" r="2.2" strokeDasharray="1.4 1.2" />
    </svg>
  );
}

export function App({ investigation }: { investigation: Investigation | null }) {
  const [opening, setOpening] = useState(() => investigation !== null && shouldOpen());
  const [replayable] = useState(supportsOpening);
  // Keyboard users continue from the headline. Otherwise focus starts where a fresh load would.
  // Focus only after React has committed the page without `inert`.
  const resume = useRef(false);
  const end = useCallback((keyboard: boolean) => {
    resume.current = keyboard;
    setOpening(false);
  }, []);
  useEffect(() => {
    if (opening || !resume.current) return;
    resume.current = false;
    document.getElementById("headline")?.focus({ preventScroll: true });
  }, [opening]);
  const t1 = investigation?.opening;
  return (
    <>
      {opening && t1 && (
        <Opening
          rows={investigation.evidence.loads.A.rows}
          total={t1.a.total}
          missing={t1.group.missing}
          done={end}
        />
      )}
      <div className="shell" inert={opening || undefined}>
        <header>
          <strong className="brand">
            <Mark />
            <span>
              Ghost <i>Atlas</i>
            </span>
          </strong>
          <div className="masthead-meta">
            <span className="status">Recorded replay</span>
            {replayable && investigation && (
              <button type="button" className="replay" onClick={() => setOpening(true)}>
                Replay opening
              </button>
            )}
          </div>
        </header>
        {investigation ? (
          <Walkthrough data={investigation} />
        ) : (
          <main>
            <section role="alert" className="failure">
              <p className="label">Verification failed</p>
              <h1>Evidence unavailable</h1>
              <p>The recorded data could not be verified. Reload the page to try again.</p>
            </section>
          </main>
        )}
        <footer>
          <span>OurAirports snapshot · Archived Sentry traces · No live inference</span>
          {investigation && (
            <span>
              {investigation.evidence.summary.all.n} executions ·{" "}
              {investigation.evidence.summary.all.tools} tool calls ·{" "}
              {investigation.evidence.pairs.length} matched pairs
            </span>
          )}
        </footer>
      </div>
    </>
  );
}
