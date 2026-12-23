import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { VirtualConsoleView } from "@/components/virtual-console/virtual-console-view";
import "./globals.css";

interface ErrorBoundaryState {
  message: string | null;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { message: error?.message || "Unexpected rendering error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[MA2 Focus] Render error:", error, info.componentStack);
  }

  render() {
    if (this.state.message) {
      return (
        <div className="flex min-h-dvh w-full items-center justify-center bg-black p-6 text-neutral-100">
          <div className="max-w-md rounded-xl border border-red-500/70 bg-[#140a0a] p-5 text-sm shadow-2xl">
            <h1 className="font-mono text-base font-bold text-red-400">
              MA2 Focus Error
            </h1>
            <p className="mt-2 break-words font-mono text-xs text-neutral-200">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg border border-amber-500/70 bg-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-200"
            >
              Reload Console
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <main id="main-content" className="min-h-dvh w-full bg-black text-neutral-100">
        <VirtualConsoleView />
      </main>
    </AppErrorBoundary>
  </StrictMode>,
);
