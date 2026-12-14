import { useEffect, useRef, useState } from "react";
import { n } from "../format";
import { getLayer } from "../map/layer";
import type { Beat } from "./scene";

const SEEN = "ghost-atlas:opening";

/** The opening is optional. Reduced motion, no hardware WebGL 2 or a repeat visit skip it. */
export function supportsOpening() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    // Software rasterizers cannot draw the globe smoothly. Skip rather than stutter.
    return Boolean(
      document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }),
    );
  } catch {
    return false;
  }
}
export function shouldOpen() {
  try {
    if (sessionStorage.getItem(SEEN)) return false;
  } catch {
    // Storage may be unavailable. Play once for this page load.
  }
  return supportsOpening();
}

type Props = { rows: number; total: number; missing: number; done: (keyboard: boolean) => void };

export function Opening({ rows, total, missing, done }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const [beat, setBeat] = useState<Beat | null>(null);
  const [leaving, setLeaving] = useState(false);
  const finished = useRef(false);
  const finish = useRef((_keyboard?: boolean) => {});

  useEffect(() => {
    try {
      sessionStorage.setItem(SEEN, "1");
    } catch {
      // Ignore unavailable storage.
    }
    skip.current?.focus({ preventScroll: true });
    let dispose: (() => void) | undefined;
    let fade = 0;
    let active = true;
    finish.current = (keyboard = false) => {
      if (finished.current) return;
      finished.current = true;
      setLeaving(true);
      fade = window.setTimeout(() => done(keyboard), 650);
    };
    // Never hold the investigation hostage to a slow chunk or GPU.
    const patience = window.setTimeout(() => {
      if (!dispose) finish.current();
    }, 3500);
    Promise.all([import("./scene"), getLayer(rows)])
      .then(([{ createOpening }, geo]) => {
        if (!active || finished.current || !canvas.current) return;
        dispose = createOpening(canvas.current, geo, {
          target: () =>
            document.querySelector("main .plot canvas")?.getBoundingClientRect() ?? null,
          beat: setBeat,
          end: () => finish.current(),
        }).dispose;
      })
      .catch(() => finish.current());
    const key = (event: KeyboardEvent) => {
      if (event.key === "Tab") return;
      event.preventDefault();
      finish.current(true);
    };
    window.addEventListener("keydown", key);
    return () => {
      active = false;
      window.clearTimeout(patience);
      window.clearTimeout(fade);
      window.removeEventListener("keydown", key);
      dispose?.();
    };
  }, [rows, done]);

  const lines = [
    {
      big: `${n(total)} airports.`,
      small: "Small, medium and large · one frozen CSV",
    },
    {
      big: "The agent ranked North America first.",
      small: `${n(missing)} airports · a correct answer`,
    },
    {
      big: "Two of its tools never saw them.",
      small: "R1 and R3 · one shared import",
    },
  ];
  const line = beat === null || beat === 3 ? null : lines[beat];

  return (
    <section
      className="opening"
      data-leaving={leaving}
      data-beat={beat ?? "loading"}
      aria-label="Opening sequence"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget || event.target === canvas.current)
          finish.current();
      }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Illustrative globe of the ${n(total)} airports in scope, drawn from CSV coordinates`}
      />
      <div className="opening-frame" aria-hidden="true">
        <span>Ghost Atlas</span>
        <span>Recorded replay · T1-A1 · No live inference</span>
      </div>
      <div className="opening-caption" aria-live="polite">
        {line && (
          <p key={beat}>
            <strong>{line.big}</strong>
            <span>{line.small}</span>
          </p>
        )}
      </div>
      {beat === null && <span className="opening-loading" aria-hidden="true" />}
      <button ref={skip} type="button" className="skip" onClick={() => finish.current()}>
        Skip intro <kbd>Esc</kbd>
      </button>
    </section>
  );
}
