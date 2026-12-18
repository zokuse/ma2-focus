import type { ToscNode } from "@/types/virtual-console";

export interface LayoutPageTab {
  id: string;
  label: string;
  nodeId: string | null;
  controlCount: number;
  defaultVisible: boolean;
}

const FRIENDLY_PAGE_LABELS: Record<string, string> = {
  CMD: "CMD & Programmer",
  "POP EXEC 1 - 15": "Exec 1 - 14",
  "HELP OVERLAY": "Panduan Layout",
};

function countInteractiveControls(node: ToscNode): number {
  let count =
    node.properties.interactive !== false &&
    (node.type === "BUTTON" ||
      node.type === "FADER" ||
      node.type === "ENCODER")
      ? 1
      : 0;
  for (const child of node.children ?? []) {
    count += countInteractiveControls(child);
  }
  return count;
}

/**
 * Extracts navigable top-level TouchOSC pages/overlays from the root canvas.
 */
export function extractLayoutPages(root: ToscNode): LayoutPageTab[] {
  const topGroups = (root.children ?? []).filter((c) => c.type === "GROUP");
  const totalControls = countInteractiveControls(root);

  const pages: LayoutPageTab[] = [
    {
      id: "all",
      label: "Surface Utama",
      nodeId: null,
      controlCount: totalControls,
      defaultVisible: true,
    },
  ];

  for (const grp of topGroups) {
    pages.push({
      id: grp.id,
      label: FRIENDLY_PAGE_LABELS[grp.properties.name] ?? grp.properties.name,
      nodeId: grp.id,
      controlCount: countInteractiveControls(grp),
      defaultVisible: grp.properties.visible !== false,
    });
  }

  return pages;
}

/**
 * Computes top-level visibility overrides when the operator picks a specific
 * page tab in the responsive navigation bar.
 */
export function computePageVisibilityOverrides(
  root: ToscNode,
  activePageId: string,
): Record<string, boolean> {
  const overrides: Record<string, boolean> = {};
  const topGroups = (root.children ?? []).filter((c) => c.type === "GROUP");

  if (activePageId === "all") {
    for (const grp of topGroups) {
      overrides[grp.id] = grp.properties.visible !== false;
    }
    return overrides;
  }

  for (const grp of topGroups) {
    overrides[grp.id] = grp.id === activePageId;
  }
  return overrides;
}
