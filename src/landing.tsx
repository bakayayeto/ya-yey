import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { LandingApp } from "./windows/LandingApp";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <LandingApp />
  </React.StrictMode>,
);
