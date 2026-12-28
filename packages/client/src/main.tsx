import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "./net/connection";
import { Scene } from "./scene/Scene";
import "./styles.css";
import { Hud } from "./ui/Hud";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Scene />
    <Hud />
  </StrictMode>,
);

void connect();
