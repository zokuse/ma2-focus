import type { Metadata } from "next";
import { VirtualConsoleView } from "@/components/virtual-console/virtual-console-view";

export const metadata: Metadata = {
  title: "Virtual Console grandMA2",
  description:
    "Remote konsol virtual grandMA2 ringan berbasis layout TouchOSC & Telnet langsung tanpa database.",
};

export default function Home() {
  return (
    <main id="main-content" className="mx-auto max-w-[1600px] p-2 sm:p-4">
      <VirtualConsoleView />
    </main>
  );
}
