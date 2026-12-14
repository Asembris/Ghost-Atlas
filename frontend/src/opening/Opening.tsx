import { useEffect, useRef, useState } from "react";
import { n } from "../format";
import { getLayer } from "../map/layer";
import { reducedMotion } from "../motion";
import type { Beat } from "./scene";

const SEEN = "ghost-atlas:opening";

/** The opening is optional. Reduced motion, no hardware WebGL 2 or a repeat visit skip it. */
export function supportsOpening() {
  if (reducedMotion()) return false;
  try {
    // Software rasterizers cannot draw the globe smoothly. Skip rather than stutter.
    const probe = document
      .createElement("canvas")
      .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!probe) return false;
    probe.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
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
  const region = useRef<HTMLElement>(null);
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
    region.current?.focus({ preventScroll: true });
    let dispose: (() => void) | undefined;
    let fade = 0;
    let active = true;
    const node = canvas.current;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const abort = () => {
      if (active) done(true);
    };
    const visibility = () => {
      if (document.hidden) abort();
    };
    node?.addEventListener("webglcontextlost", abort);
    preference.addEventListener("change", abort);
    document.addEventListener("visibilitychange", visibility);
    finish.current = (keyboard = false) => {
      if (!active || finished.current) return;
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
      .catch(() => {
        if (active) finish.current();
      });
    const key = (event: KeyboardEvent) => {
      if (
        event.key === "Tab" ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        ["Shift", "Meta", "Alt", "Control"].includes(event.key)
      )
        return;
      event.preventDefault();
      finish.current(true);
    };
    // Scrolling toward the investigation is a request to see it.
    const wheel = () => finish.current();
    window.addEventListener("keydown", key);
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      node?.removeEventListener("webglcontextlost", abort);
      preference.removeEventListener("change", abort);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("wheel", wheel);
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
      big: "Two tools left them out of the counts.",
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
      ref={region}
      tabIndex={-1}
      onPointerDown={() => finish.current()}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Illustrative globe of the ${n(total)} airports in scope, drawn from CSV coordinates`}
      />
      <p className="opening-mark" aria-hidden="true">
        Ghost <i>Atlas</i>
      </p>
      <p className="sr">Press Escape or select anywhere to continue to the investigation.</p>
      <button type="button" className="skip-opening" onClick={() => finish.current(true)}>
        Skip opening
      </button>
      <div className="opening-caption" aria-live="polite">
        {line && (
          <p key={beat}>
            <strong>{line.big}</strong>
            <span>{line.small}</span>
          </p>
        )}
      </div>
      {beat === null && <span className="opening-loading" aria-hidden="true" />}
    </section>
  );
}
