import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { OverlayApp } from "./windows/OverlayApp";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <OverlayApp />
  </React.StrictMode>,
);
