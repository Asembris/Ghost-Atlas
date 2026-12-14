import { useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { scene } from "./Exhibit";
import { Explorer } from "./explorer/Explorer";
import { type Selection, start } from "./explorer/state";
import { type Action, type Investigation, navigate, stages } from "./investigation";
import { GuideMap } from "./map/GuideMap";
import { Results, Stories } from "./Results";

function Walkthrough({ data }: { data: Investigation }) {
  const [stage, dispatch] = useReducer(navigate, stages[0]);
  const [selection, open] = useState<Selection | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const view = scene(stage, data);
  const index = stages.indexOf(stage);
  const next = stages[index + 1];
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
                onClick={() => go({ type: "jump", stage: item })}
              >
                <span aria-hidden="true">0{i + 1}</span> {item}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <main className={stage === "Results" ? "summary" : "guide"}>
        <section aria-labelledby="headline" className="copy">
          <p className="label">
            Step {index + 1} of {stages.length} &nbsp; / &nbsp; {stage}
          </p>
          <h1 tabIndex={-1} id="headline" ref={title}>
            {view.heading}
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
              onClick={() => go(next ? { type: "next" } : { type: "jump", stage: stages[0] })}
            >
              {
                [
                  "Inspect the tools",
                  "Check the second grouping",
                  "Follow the recovery",
                  "Compare the repair",
                  "See pilot results",
                  "Start again",
                ][index]
              }{" "}
              <span aria-hidden="true">→</span>
            </button>
          </div>
          <figure>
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
            Open execution explorer →
          </button>
        </section>
        {stage !== "Results" && <GuideMap key={stage} stage={stage} data={data} />}
      </main>

      <Stories data={data.evidence} open={open} />
      {stage === "Results" && <Results data={data.evidence} open={open} />}
      {selection && <Explorer initial={selection} data={data.evidence} close={() => open(null)} />}
    </>
  );
}

export function App({ investigation }: { investigation: Investigation | null }) {
  return (
    <div className="shell">
      <header>
        <strong>
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <circle cx="14" cy="14" r="12" />
            <ellipse cx="14" cy="14" rx="5" ry="12" />
            <path d="M2 14h24M4 7.5q10 4 20 0M4 20.5q10-4 20 0" />
          </svg>{" "}
          Ghost Atlas
        </strong>
        <span>Recorded replay</span>
      </header>
      {investigation ? (
        <Walkthrough data={investigation} />
      ) : (
        <main>
          <section role="alert">
            <h1>Evidence unavailable</h1>
            <p>The recorded data could not be verified. Reload the page to try again.</p>
          </section>
        </main>
      )}
      <footer>OurAirports snapshot · Archived Sentry traces · No live inference</footer>
    </div>
  );
}
