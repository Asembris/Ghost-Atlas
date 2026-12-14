import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadInvestigation } from "./investigation";
import "./fonts.css";
import "./styles.css";
import "./investigation.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
const investigation = loadInvestigation(__PUBLIC_EXHIBIT__);
createRoot(root).render(
  <StrictMode>
    <App investigation={investigation} />
  </StrictMode>,
);
