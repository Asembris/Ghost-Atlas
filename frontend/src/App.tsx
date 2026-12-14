import { useReducer, useRef } from "react";
import { scene } from "./Exhibit";
import { type Action, type Investigation, navigate, stages } from "./investigation";

function Walkthrough({ data }: { data: Investigation }) {
  const [stage, dispatch] = useReducer(navigate, stages[0]);
  const title = useRef<HTMLHeadingElement>(null);
  const view = scene(stage, data);
  const index = stages.indexOf(stage);
  const next = stages[index + 1];
  function go(action: Action) {
    dispatch(action);
    requestAnimationFrame(() => title.current?.focus());
  }
  return (
    <>
      <main>
        <section aria-labelledby="headline">
          <p className="label">
            Step {index + 1} of {stages.length} &nbsp; / &nbsp; {stage}
          </p>
          <h1 tabIndex={-1} id="headline" ref={title}>
            {view.heading}
          </h1>
          <p className="description">{view.description}</p>
        </section>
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
      </main>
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
