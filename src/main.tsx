import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { VirtualConsoleView } from "@/components/virtual-console/virtual-console-view";
import "./globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <main id="main-content" className="min-h-screen w-full bg-black text-neutral-100">
      <VirtualConsoleView />
    </main>
  </StrictMode>,
);
