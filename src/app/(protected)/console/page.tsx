import type { Metadata } from "next";
import { VirtualConsoleView } from "@/components/virtual-console/virtual-console-view";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Virtual Console",
};

export default async function VirtualConsolePage() {
  await requireSession();
  return <VirtualConsoleView />;
}
