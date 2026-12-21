import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { DesignProvider } from "./context/DesignContext";
import { ToastProvider } from "./context/ToastContext";
// Fonts are bundled from npm, so the site works offline and without Google Fonts.
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/500.css";
import "@fontsource/figtree/600.css";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <DesignProvider>
          <App />
        </DesignProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
