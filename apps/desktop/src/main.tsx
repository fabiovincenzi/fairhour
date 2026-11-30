import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";
import { resolveLocale } from "./i18n/messages";
import "./styles.css";

const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("The #root element is missing from index.html");

createRoot(rootElement).render(
  <StrictMode>
    <App locale={resolveLocale(navigator.language)} />
  </StrictMode>,
);
