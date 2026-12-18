import type { Metadata } from "next";
import { VirtualConsoleView } from "@/components/virtual-console/virtual-console-view";

export const metadata: Metadata = {
  title: "Virtual Console grandMA2",
  description: "TouchOSC-style grandMA2 Telnet Virtual Console.",
};

export default function Home() {
  return (
    <main id="main-content" className="min-h-screen w-full bg-black text-neutral-100">
      <VirtualConsoleView />
    </main>
  );
}
