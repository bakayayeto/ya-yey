import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { isTauriRuntime } from "./lib/runtime";
import { OverlayApp } from "./windows/OverlayApp";
import { WebShowcaseApp } from "./windows/WebShowcaseApp";

const RootComponent = isTauriRuntime() ? OverlayApp : WebShowcaseApp;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <RootComponent />
  </React.StrictMode>,
);
