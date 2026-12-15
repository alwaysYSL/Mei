import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./styles/globals.css";
import "./styles/markdown.css";
import { router } from "./app/router";
import { markStaleStreamsInterrupted } from "./core/db/repositories/conversations";

// Stream yang masih berstatus "streaming" saat aplikasi dibuka berarti terputus (blueprint 7.E).
void markStaleStreamsInterrupted();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
