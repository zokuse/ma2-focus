import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CopyPlus, Layers, RefreshCw, Trash2, X } from "lucide-react";

export type StoreDialogActionMode = "store" | "update" | "delete" | "label";
export type StoreScope = "Selective" | "Global" | "Universal";

export interface StoreDialogTarget {
  mode: StoreDialogActionMode;
  presetId: number;
  presetName: string;
  occupied: boolean;
  nextEmptyId: number;
}

interface Ma2StoreDialogProps {
  target: StoreDialogTarget;
  onClose: () => void;
  onConfirmStore: (opts: {
    presetId: number;
    method: "overwrite" | "merge" | "remove" | "create-second" | "store-new";
    scope: StoreScope;
    activeOnly: boolean;
    labelName?: string;
  }) => void;
  onConfirmUpdate: (opts: {
    presetId: number;
    method: "overwrite" | "add";
  }) => void;
  onConfirmDelete: (presetId: number) => void;
  onConfirmLabel: (presetId: number, nextName: string) => void;
}

export function Ma2StoreDialog({
  target,
  onClose,
  onConfirmStore,
  onConfirmUpdate,
  onConfirmDelete,
  onConfirmLabel,
}: Ma2StoreDialogProps) {
  const [scope, setScope] = useState<StoreScope>("Selective");
  const [activeOnly, setActiveOnly] = useState(true);
  const backdropDownRef = useRef(false);
  const openedAtRef = useRef<number>(0);
  useEffect(() => {
    openedAtRef.current =
      typeof performance !== "undefined" ? performance.now() : Date.now();
  }, []);
  const [labelName, setLabelName] = useState(
    target.occupied ? target.presetName : `Pos ${String(target.presetId).padStart(2, "0")}`,
  );

  const titleByMode: Record<StoreDialogActionMode, string> = {
    store: target.occupied
      ? `Preset 2.${target.presetId} Occupied`
      : `Store Preset 2.${target.presetId}`,
    update: `Update Preset 2.${target.presetId}`,
    delete: `Delete Preset 2.${target.presetId}?`,
    label: `Rename Preset 2.${target.presetId}`,
  };

  return (
    // Avoid backdrop-blur on Android WebView — causes flicker/glitch when soft keyboard resizes.
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titleByMode[target.mode]}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        // Require pointerDown + pointerUp directly on backdrop (and ignore synthetic ghost taps
        // right after Ma2KeyButton fires onPress on pointerDown in Android WebView).
        if (
          backdropDownRef.current &&
          e.target === e.currentTarget &&
          now - openedAtRef.current > 250
        ) {
          onClose();
        }
        backdropDownRef.current = false;
      }}
      onPointerCancel={() => {
        backdropDownRef.current = false;
      }}
      className="safe-px safe-pt safe-pb fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 pt-3 sm:items-center sm:pt-0"
    >
      <div className="flex w-full max-w-[340px] max-h-[calc(100dvh-24px)] flex-col overflow-hidden rounded-xl border border-[#c99422] bg-[#111214] text-xs text-neutral-100 shadow-2xl">
        {/* Compact Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-800 px-3 py-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {target.mode === "store" && target.occupied ? (
                <AlertTriangle className="size-3.5 shrink-0 text-amber-400" />
              ) : null}
              <h2 className="truncate text-[13px] font-semibold text-[#f59e0b]">
                {titleByMode[target.mode]}
              </h2>
            </div>
            <p className="truncate text-[10px] text-neutral-400">
              Preset 2.{target.presetId} · {target.presetName || "Empty"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="shrink-0 rounded-md p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Compact Body */}
        <div className="ma2-scroll flex-1 min-h-0 overflow-y-auto p-2.5">
          {/* STORE OPTIONS */}
          {target.mode === "store" ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-1.5 rounded-lg border border-neutral-800 bg-black/60 p-2">
                {/* Scope (3 compact pills) */}
                <div className="grid grid-cols-3 gap-1">
                  {(["Selective", "Global", "Universal"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScope(s)}
                      className={`h-8 rounded-md border text-[11px] font-medium ${
                        scope === s
                          ? "border-amber-400 bg-amber-500/20 font-semibold text-amber-200"
                          : "border-neutral-700 bg-neutral-900 text-neutral-400"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {/* Filter + Label */}
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveOnly(true)}
                    className={`h-8 rounded-md border text-[11px] ${
                      activeOnly
                        ? "border-amber-400 bg-amber-500/20 font-semibold text-amber-200"
                        : "border-neutral-700 bg-neutral-900 text-neutral-400"
                    }`}
                  >
                    Active Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveOnly(false)}
                    className={`h-8 rounded-md border text-[11px] ${
                      !activeOnly
                        ? "border-amber-400 bg-amber-500/20 font-semibold text-amber-200"
                        : "border-neutral-700 bg-neutral-900 text-neutral-400"
                    }`}
                  >
                    All Values
                  </button>
                </div>

                <input
                  id="store-preset-label"
                  type="text"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="Preset label…"
                  aria-label="Preset label"
                  className="h-9 w-full rounded-md border border-neutral-700 bg-black px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              {target.occupied ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onConfirmStore({
                        presetId: target.presetId,
                        method: "overwrite",
                        scope,
                        activeOnly,
                        labelName,
                      })
                    }
                    className="flex h-10 items-center justify-center gap-1 rounded-lg border border-red-500/50 bg-red-950/60 text-xs font-semibold text-red-200 active:scale-[0.98]"
                  >
                    <RefreshCw className="size-3.5" />
                    Overwrite (/o)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onConfirmStore({
                        presetId: target.presetId,
                        method: "merge",
                        scope,
                        activeOnly,
                        labelName,
                      })
                    }
                    className="flex h-10 items-center justify-center gap-1 rounded-lg border border-amber-500/60 bg-amber-500/20 text-xs font-semibold text-amber-200 active:scale-[0.98]"
                  >
                    <Layers className="size-3.5" />
                    Merge (/m)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onConfirmStore({
                        presetId: target.presetId,
                        method: "remove",
                        scope,
                        activeOnly,
                      })
                    }
                    className="flex h-9 items-center justify-center gap-1 rounded-lg border border-neutral-700 bg-neutral-900 text-[11px] text-neutral-200 active:scale-[0.98]"
                  >
                    <Trash2 className="size-3.5" />
                    Remove (/r)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onConfirmStore({
                        presetId: target.nextEmptyId,
                        method: "create-second",
                        scope,
                        activeOnly,
                        labelName: `Pos ${String(target.nextEmptyId).padStart(2, "0")}`,
                      })
                    }
                    className="flex h-9 items-center justify-center gap-1 rounded-lg border border-blue-500/40 bg-blue-950/40 text-[11px] text-blue-200 active:scale-[0.98]"
                  >
                    <CopyPlus className="size-3.5" />
                    New (2.{target.nextEmptyId})
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onConfirmStore({
                      presetId: target.presetId,
                      method: "store-new",
                      scope,
                      activeOnly,
                      labelName,
                    })
                  }
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 text-xs font-semibold text-emerald-200 active:scale-[0.98]"
                >
                  <Check className="size-4" />
                  Store Preset 2.{target.presetId}
                </button>
              )}
            </div>
          ) : null}

          {/* UPDATE OPTIONS */}
          {target.mode === "update" ? (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onConfirmUpdate({ presetId: target.presetId, method: "overwrite" })
                }
                className="flex h-10 items-center justify-center rounded-lg border border-amber-500/60 bg-amber-500/20 text-xs font-semibold text-amber-200 active:scale-[0.98]"
              >
                Update Original
              </button>
              <button
                type="button"
                onClick={() =>
                  onConfirmUpdate({ presetId: target.presetId, method: "add" })
                }
                className="flex h-10 items-center justify-center rounded-lg border border-blue-500/50 bg-blue-950/40 text-xs font-semibold text-blue-200 active:scale-[0.98]"
              >
                Add Content
              </button>
            </div>
          ) : null}

          {/* DELETE CONFIRM */}
          {target.mode === "delete" ? (
            <div className="flex flex-col gap-2.5">
              <p className="text-[11px] text-neutral-300">
                Delete <strong>Preset 2.{target.presetId}</strong> ({target.presetName || "Empty"}) on grandMA2 with <code>/nc</code>?
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-lg border border-neutral-700 bg-neutral-900 text-xs text-neutral-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onConfirmDelete(target.presetId)}
                  className="h-9 rounded-lg border border-red-500/60 bg-red-900/60 text-xs font-semibold text-red-100"
                >
                  Delete
                </button>
              </div>
            </div>
          ) : null}

          {/* LABEL DIALOG */}
          {target.mode === "label" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!labelName.trim()) return;
                onConfirmLabel(target.presetId, labelName.trim());
              }}
              className="flex flex-col gap-2"
            >
              <input
                type="text"
                autoFocus
                value={labelName}
                onChange={(e) => setLabelName(e.target.value)}
                placeholder="Position preset name…"
                className="h-9 rounded-md border border-neutral-700 bg-black px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-lg border border-neutral-700 bg-neutral-900 text-xs text-neutral-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg border border-amber-500/60 bg-amber-500/20 text-xs font-semibold text-amber-200"
                >
                  Save Label
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
