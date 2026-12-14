import { useEffect, useLayoutEffect, useRef, useState } from "react";

// The chapter rail as a flight route. Each plate is a stop; legs arc between them and a
// small aircraft flies the curve to the current plate, inking the flown route behind it.
// The motion is navigation feedback only. It carries no information about the evidence.

type Point = { x: number; y: number };
type Leg = { a: Point; c: Point; b: Point };
const NODE_Y = 20;

const still = () =>
  typeof window === "undefined" ||
  !window.matchMedia ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function legs(nodes: Point[]): Leg[] {
  return nodes.slice(1).map((b, i) => {
    const a = nodes[i] as Point;
    const lift = Math.min(15, Math.abs(b.x - a.x) * 0.14);
    return { a, b, c: { x: (a.x + b.x) / 2, y: NODE_Y - lift * 2 } };
  });
}
function point({ a, c, b }: Leg, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}
function heading({ a, c, b }: Leg, t: number) {
  const dx = 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x);
  const dy = 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}
const fmt = (p: Point) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
/** SVG path along the route from stop 0 to position s (stop index, fractional mid-leg). */
function trace(route: Leg[], s: number) {
  const first = route[0];
  if (!first) return "";
  let d = `M${fmt(first.a)}`;
  const whole = Math.floor(s);
  route.slice(0, whole).forEach((l) => {
    d += `Q${fmt(l.c)} ${fmt(l.b)}`;
  });
  const partial = route[whole];
  const t = s - whole;
  if (partial && t > 0) {
    // De Casteljau split: the first part of a quadratic is itself a quadratic.
    const c = {
      x: partial.a.x + (partial.c.x - partial.a.x) * t,
      y: partial.a.y + (partial.c.y - partial.a.y) * t,
    };
    d += `Q${fmt(c)} ${fmt(point(partial, t))}`;
  }
  return d;
}
function locate(route: Leg[], s: number) {
  const i = Math.min(route.length - 1, Math.max(0, Math.floor(s)));
  const l = route[i];
  if (!l) return null;
  const t = Math.min(1, s - i);
  return { p: point(l, t), angle: heading(l, t) };
}

export function Route({
  stops,
  current,
  labels,
  go,
}: {
  stops: readonly string[];
  current: number;
  labels: readonly string[];
  go: (index: number) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const flown = useRef<SVGPathElement>(null);
  const plane = useRef<SVGGElement>(null);
  const [nodes, setNodes] = useState<Point[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [flying, setFlying] = useState(false);
  // The stop the aircraft has reached. Stops ignite as it passes them, not on click.
  const [reached, setReached] = useState(current);
  const position = useRef(current);
  const frame = useRef(0);

  useLayoutEffect(() => {
    const ol = list.current;
    if (!ol) return;
    const measure = () => {
      const items = Array.from(ol.children) as HTMLElement[];
      setNodes(items.map((li) => ({ x: li.offsetLeft + 9, y: NODE_Y })));
      setSize({ w: ol.clientWidth, h: ol.clientHeight });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(ol);
    return () => observer.disconnect();
  }, []);

  const route = legs(nodes);
  // Flights read the latest geometry; a resize mid-flight settles on arrival.
  const geometry = useRef(route);
  geometry.current = route;

  // Draw the settled route whenever the geometry changes.
  useLayoutEffect(() => {
    if (!flying) flown.current?.setAttribute("d", trace(route, position.current));
  });

  useEffect(() => {
    const route = geometry.current;
    if (!route.length) return;
    const from = position.current;
    if (from === current) return;
    cancelAnimationFrame(frame.current);
    if (still()) {
      position.current = current;
      setReached(current);
      flown.current?.setAttribute("d", trace(route, current));
      return;
    }
    const duration = Math.min(1500, 560 + 240 * Math.abs(current - from));
    const begin = performance.now();
    setFlying(true);
    const step = (now: number) => {
      const k = Math.min(1, (now - begin) / duration);
      const s = from + (current - from) * ease(k);
      position.current = s;
      setReached(current > from ? Math.floor(s + 1e-6) : Math.ceil(s - 1e-6));
      flown.current?.setAttribute("d", trace(route, s));
      const at = locate(route, s);
      if (at && plane.current) {
        const turn = current < from ? at.angle + 180 : at.angle;
        plane.current.setAttribute(
          "transform",
          `translate(${fmt(at.p)}) rotate(${turn.toFixed(1)})`,
        );
      }
      if (k < 1) frame.current = requestAnimationFrame(step);
      else {
        setFlying(false);
        setReached(current);
      }
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [current]);

  return (
    <nav aria-label="Investigation steps" className="route" data-flying={flying}>
      <svg
        className="route-line"
        aria-hidden="true"
        viewBox={`0 0 ${size.w || 1} ${size.h || 1}`}
      >
        <path className="leg" d={trace(route, route.length)} />
        <path className="flown" ref={flown} />
        {nodes.map((p, i) => (
          <g
            // biome-ignore lint/suspicious/noArrayIndexKey: one node per fixed stop
            key={i}
            className="stop"
            data-state={i < reached ? "past" : i === reached ? "current" : "next"}
            transform={`translate(${fmt(p)})`}
          >
            <circle className="halo" r="9" />
            <circle className="dot" r="3.4" />
          </g>
        ))}
        <g ref={plane} className="plane">
          <path d="M7 0 L-5 -4.6 L-2.6 0 L-5 4.6 Z" />
        </g>
      </svg>
      <ol ref={list}>
        {stops.map((item, i) => (
          <li key={item}>
            <button
              type="button"
              aria-current={i === current ? "step" : undefined}
              data-past={i < current}
              onClick={() => go(i)}
            >
              <span className="num" aria-hidden="true">
                {labels[i]}
              </span>{" "}
              <span className="name">{item}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
