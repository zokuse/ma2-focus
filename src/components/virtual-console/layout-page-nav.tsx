"use client";

import { ChevronLeft, ChevronRight, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LayoutPageTab } from "@/lib/layout-pages";

interface LayoutPageNavProps {
  pages: LayoutPageTab[];
  activePageId: string;
  onSelectPage: (pageId: string) => void;
}

export function LayoutPageNav({
  pages,
  activePageId,
  onSelectPage,
}: LayoutPageNavProps) {
  if (pages.length <= 1) return null;

  const currentIdx = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId),
  );

  const stepPage = (delta: number) => {
    const nextIdx = (currentIdx + delta + pages.length) % pages.length;
    onSelectPage(pages[nextIdx].id);
  };

  return (
    <nav
      aria-label="Navigasi halaman layout"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-[#161920] px-3 py-2"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
        <span className="hidden items-center gap-1.5 text-xs font-medium text-neutral-400 sm:inline-flex">
          <Layers className="size-3.5 text-amber-400" aria-hidden="true" />
          Halaman:
        </span>

        {/* Mobile select dropdown for narrow viewports */}
        <label className="sr-only" htmlFor="mobile-page-select">
          Pilih halaman layout
        </label>
        <select
          id="mobile-page-select"
          value={activePageId}
          onChange={(e) => onSelectPage(e.target.value)}
          className="h-9 flex-1 rounded-lg border border-neutral-700 bg-[#0d0f13] px-2.5 text-xs font-medium text-neutral-100 focus-visible:outline-2 focus-visible:outline-amber-400 sm:hidden"
        >
          {pages.map((page) => (
            <option key={page.id} value={page.id}>
              {page.label} ({page.controlCount})
            </option>
          ))}
        </select>

        {/* Tablet & desktop tab strip */}
        <div
          role="tablist"
          aria-label="Daftar halaman layout"
          className="hidden items-center gap-1.5 sm:flex"
        >
          {pages.map((page, idx) => {
            const selected = page.id === activePageId;
            return (
              <button
                key={page.id}
                type="button"
                role="tab"
                tabIndex={selected ? 0 : -1}
                aria-selected={selected}
                onClick={() => onSelectPage(page.id)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    onSelectPage(pages[(idx + 1) % pages.length].id);
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    onSelectPage(
                      pages[(idx - 1 + pages.length) % pages.length].id,
                    );
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    onSelectPage(pages[0].id);
                  } else if (e.key === "End") {
                    e.preventDefault();
                    onSelectPage(pages[pages.length - 1].id);
                  }
                }}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  selected
                    ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
                    : "border-neutral-800 bg-[#0d0f13] text-neutral-400 hover:border-neutral-700 hover:text-neutral-200"
                }`}
              >
                <span>{page.label}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    selected
                      ? "bg-amber-500/25 text-amber-100"
                      : "bg-neutral-800 text-neutral-400"
                  }`}
                >
                  {page.controlCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Halaman sebelumnya"
          onClick={() => stepPage(-1)}
          className="h-8 w-8 border-neutral-700 bg-[#0d0f13] p-0 text-neutral-300 hover:bg-neutral-800"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Halaman berikutnya"
          onClick={() => stepPage(1)}
          className="h-8 w-8 border-neutral-700 bg-[#0d0f13] p-0 text-neutral-300 hover:bg-neutral-800"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
