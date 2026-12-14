import { useEffect, useRef, useState } from "react";
import { n } from "./format";
import type { Investigation } from "./investigation";
import type { Geometry } from "./map/geometry";
import { getLayer } from "./map/layer";
import { useReducedMotion } from "./motion";
import { supportsOpening } from "./opening/Opening";
import type { createColophon } from "./opening/scene";

const NORTH_AMERICA = 4;
const SODIUM = "#ffb547";
const SILVER = "rgba(142,163,189,0.55)";

// Static orthographic globe for reduced motion or no hardware WebGL. Same records, same
// colors as the animated version: in-scope North American airports in sodium.
function paintGlobe(canvas: HTMLCanvasElement, geo: Geometry) {
  const size = canvas.clientWidth;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = canvas.height = Math.round(size * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx || !size) return false;
  ctx.scale(ratio, ratio);
  const r = size * 0.44,
    cx = size / 2,
    cy = size / 2;
  const glow = ctx.createRadialGradient(cx, cy, r * 0.96, cx, cy, r * 1.12);
  glow.addColorStop(0, "rgba(56,102,217,0.35)");
  glow.addColorStop(1, "rgba(56,102,217,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#05070b";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  const spin = (100 * Math.PI) / 180,
    tilt = 0.42;
  const [cs, ss, ct, st] = [Math.cos(spin), Math.sin(spin), Math.cos(tilt), Math.sin(tilt)];
  for (const lit of [false, true]) {
    ctx.fillStyle = lit ? SODIUM : SILVER;
    for (let i = 0; i < geo.flags.length; i++) {
      const flag = geo.flags[i] ?? 0;
      if (((flag & 7) === NORTH_AMERICA && Boolean(flag & 8)) !== lit) continue;
      const lon = ((geo.x[i] ?? 0) - 0.5) * Math.PI * 2,
        lat = (0.5 - (geo.y[i] ?? 0)) * Math.PI;
      const x0 = Math.cos(lat) * Math.sin(lon),
        y0 = Math.sin(lat),
        z0 = Math.cos(lat) * Math.cos(lon);
      const x = x0 * cs + z0 * ss,
        z1 = -x0 * ss + z0 * cs;
      const y = y0 * ct - z1 * st,
        z = y0 * st + z1 * ct;
      if (z <= 0) continue;
      ctx.fillRect(cx + x * r, cy - y * r, lit ? 1.1 : 0.9, lit ? 1.1 : 0.9);
    }
  }
  return true;
}

function Globe({ rows }: { rows: number }) {
  const figure = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<ReturnType<typeof createColophon> | null>(null);
  const [mode, setMode] = useState<"idle" | "still" | "live" | "none">("idle");
  const [visible, setVisible] = useState(false);
  const [started, start] = useState(false);
  const [paused, pause] = useState(false);
  const [fallback, setFallback] = useState(false);
  const still = useReducedMotion() || fallback;

  useEffect(() => {
    const el = figure.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setFallback(true);
      start(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      const inView = Boolean(entry?.isIntersecting);
      setVisible(inView);
      if (inView) start(true);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = canvas.current;
    if (!node || !started) return;
    let active = true;
    let observer: ResizeObserver | undefined;
    const degrade = () => {
      if (active) setFallback(true);
    };
    node.addEventListener("webglcontextlost", degrade);
    async function mount(node: HTMLCanvasElement) {
      const geo = await getLayer(rows);
      if (!active) return;
      if (still) {
        const redraw = () => {
          if (active) setMode(paintGlobe(node, geo) ? "still" : "none");
        };
        redraw();
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(redraw);
          observer.observe(node);
        }
        return;
      }
      if (!supportsOpening()) return degrade();
      try {
        const { createColophon } = await import("./opening/scene");
        if (!active) return;
        live.current = createColophon(node, geo, degrade);
        setMode("live");
      } catch {
        degrade();
      }
    }
    setMode("idle");
    mount(node).catch(() => {
      if (active) setMode("none");
    });
    return () => {
      active = false;
      observer?.disconnect();
      node.removeEventListener("webglcontextlost", degrade);
      live.current?.dispose();
      live.current = null;
    };
  }, [rows, started, still]);

  // The chunk can finish loading after the user has scrolled past the globe.
  useEffect(() => {
    if (mode !== "live") return;
    const sync = () => live.current?.setActive(visible && !document.hidden && !paused);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [mode, visible, paused]);

  return (
    <figure ref={figure} className="colophon-globe" data-mode={mode}>
      <canvas
        key={still ? "still" : "gpu"}
        ref={canvas}
        role="img"
        aria-label={`Globe of all ${n(rows)} records drawn from CSV coordinates. In-scope North American airports in amber.`}
      />
      <figcaption>
        {n(rows)} records · CSV positions
        {mode === "live" && (
          <>
            <span> · drag to turn</span>
            <div className="globe-controls">
              <button
                type="button"
                aria-label="Turn globe left"
                onClick={() => live.current?.turn(-1)}
              >
                ←
              </button>
              <button type="button" onClick={() => pause(!paused)}>
                {paused ? "Resume rotation" : "Pause rotation"}
              </button>
              <button
                type="button"
                aria-label="Turn globe right"
                onClick={() => live.current?.turn(1)}
              >
                →
              </button>
            </div>
          </>
        )}
      </figcaption>
    </figure>
  );
}

export function Colophon({ data, onReturn }: { data: Investigation; onReturn: () => void }) {
  const all = data.evidence.summary.all;
  const rows = data.evidence.loads.A.rows;
  return (
    <footer className="colophon">
      <div className="colophon-main">
        <div className="colophon-copy">
          <p className="label">Colophon</p>

          <p className="closing">
            All {all.total_ok} totals passed. <em>The atlas keeps</em> what two tools lost.
          </p>

          <dl className="facts">
            <div>
              <dt>Evidence</dt>
              <dd>
                {all.n} executions · {all.tools} tool calls · {data.evidence.pairs.length} matched
                pairs
              </dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>OurAirports snapshot · {n(rows)} records</dd>
            </div>
            <div>
              <dt>Traces</dt>
              <dd>Archived Sentry spans, replayed offline</dd>
            </div>
            <div>
              <dt>Inference</dt>
              <dd>None live · no third-party requests</dd>
            </div>
          </dl>
          <button
            type="button"
            className="to-top"
            onClick={() => {
              onReturn();
              const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
              window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
            }}
          >
            Back to the question <span aria-hidden="true">↑</span>
          </button>
        </div>
        <Globe rows={rows} />
      </div>
      <div className="colophon-bar">
        <span className="brand-small">
          Ghost <i>Atlas</i>
        </span>
        <span>A reconstruction of archived evidence</span>
        <span>Instrument Serif · Inter Tight · JetBrains Mono</span>
      </div>
    </footer>
  );
}
