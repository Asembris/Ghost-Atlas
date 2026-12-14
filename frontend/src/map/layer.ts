import url from "./airports.bin?url";
import { decode, type Geometry } from "./geometry";

let cached: Promise<Geometry> | undefined;
async function fetchLayer(rows: number) {
  const response = await fetch(url, { credentials: "omit", mode: "same-origin" });
  if (!response.ok) throw new Error("Missing map");
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== "27451d2902ebdfb9c13cba6aff1634f10e42420df94b98066b0f9682437f687f")
    throw new Error("Invalid map");
  return decode(new Uint8Array(bytes), rows);
}

export function getLayer(rows: number) {
  cached ??= fetchLayer(rows).catch((error) => {
    cached = undefined;
    throw error;
  });
  return cached;
}
