import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startAudio } from "./audio";
import { connect } from "./net/connection";
import { Scene } from "./scene/Scene";
import "@fontsource/chakra-petch/latin-400.css";
import "@fontsource/chakra-petch/latin-500.css";
import "@fontsource/chakra-petch/latin-600.css";
import "@fontsource/share-tech-mono/latin-400.css";
import "./ui/kit/kit.css";
import "./styles.css";
import { Hud } from "./ui/Hud";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Scene />
    <Hud />
  </StrictMode>,
);

startAudio();
void connect();
