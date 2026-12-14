import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { App } from "../src/App";
import { loadInvestigation, navigate, stages } from "../src/investigation";

afterEach(cleanup);
const investigation = loadInvestigation(__PUBLIC_EXHIBIT__);
function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("keeps the journey bounded and reversible", () => {
  expect(navigate("Answer", { type: "back" })).toBe("Answer");
  expect(navigate("Results", { type: "next" })).toBe("Results");
  expect(navigate("Answer", { type: "jump", stage: "Repair" })).toBe("Repair");
  for (const stage of stages.slice(0, -1)) {
    expect(navigate(navigate(stage, { type: "next" }), { type: "back" })).toBe(stage);
  }
});

it("walks from the recorded T1 answer to all pilot results", async () => {
  render(<App investigation={investigation} />);
  screen.getByText("Recorded replay");
  screen.getByRole("heading", { name: "How did 20,038 airports disappear?" });
  screen.getByRole("button", { name: "North America" });
  click("Inspect the tools");
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })),
  );
  screen.getByRole("row", { name: "By continent 28,022 20,038" });
  screen.getByRole("row", { name: "All rows 48,060 0" });
  click("Check the second grouping");
  screen.getByRole("row", { name: "Continent and type 2 20,038" });
  click("Follow the recovery");
  screen.getByRole("row", { name: "Direct CSV 48,060 0" });
  click("Compare the repair");
  screen.getByRole("row", { name: "Repaired 48,060 0" });
  click("See pilot results");
  screen.getByRole("heading", { name: "24 correct totals. 18 complete reports." });
  screen.getByRole("row", { name: "Tool mismatches 9/37 0/31" });
  screen.getByRole("row", { name: "Structured passes 9/12 9/12" });
  screen.getByText(/original hypothesis failed/);
  click("Start again");
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
});

it("exposes one current step and supports non-linear inspection", () => {
  render(<App investigation={investigation} />);
  const nav = within(screen.getByRole("navigation"));
  for (const stage of stages) {
    click(stage);
    nav.getByRole("button", { name: stage, current: "step" });
    expect(nav.getAllByRole("button", { current: "step" })).toHaveLength(1);
  }
  click("Back");
  nav.getByRole("button", { name: "Repair", current: "step" });
});

it("rejects missing story evidence and shows a safe fallback", () => {
  const source = JSON.parse(__PUBLIC_EXHIBIT__);
  source.pairs[0].story = false;
  expect(loadInvestigation(JSON.stringify(source))).toBeNull();
  render(<App investigation={loadInvestigation("untrusted input")} />);
  screen.getByRole("alert");
  expect(screen.queryByText(/untrusted input/)).toBeNull();
  expect(screen.queryByRole("figure")).toBeNull();
});

it("never requires the cinematic opening and sets figures in italic", () => {
  render(<App investigation={investigation} />);
  // jsdom has no WebGL 2 or media queries, the same path as a fallback browser.
  expect(screen.queryByRole("region", { name: "Opening sequence" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Replay opening" })).toBeNull();
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading.querySelector("em")?.textContent).toBe("20,038");
  expect(document.querySelector(".shell")?.hasAttribute("inert")).toBe(false);
});
