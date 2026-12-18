import { useState } from "react";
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
  const [labelName, setLabelName] = useState(
    target.occupied ? target.presetName : `Pos ${String(target.presetId).padStart(2, "0")}`,
  );

  const titleByMode: Record<StoreDialogActionMode, string> = {
    store: target.occupied
      ? `Preset 2.${target.presetId} Sudah Terisi`
      : `Store Position Preset 2.${target.presetId}`,
    update: `Update Preset 2.${target.presetId}`,
    delete: `Hapus Preset 2.${target.presetId}?`,
    label: `Ubah Nama Preset 2.${target.presetId}`,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titleByMode[target.mode]}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-xl border border-[#9A6414] bg-[#0e0f12] p-4 text-xs text-neutral-100 shadow-2xl">
        {/* Header */}
        <div className="mb-3 flex items-start justify-between gap-2 border-b border-neutral-800 pb-2.5">
          <div>
            <div className="flex items-center gap-2">
              {target.mode === "store" && target.occupied ? (
                <AlertTriangle className="size-4 text-amber-400" />
              ) : null}
              <h2 className="text-sm font-semibold text-[#f59e0b]">
                {titleByMode[target.mode]}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-neutral-400">
              Target: <strong className="text-white">Preset 2.{target.presetId}</strong>{" "}
              ({target.presetName})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* STORE OPTIONS */}
        {target.mode === "store" ? (
          <div className="flex flex-col gap-3">
            {/* Store Scope & Filter */}
            <div className="flex flex-col gap-2 rounded-lg border border-neutral-800 bg-black/60 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-neutral-400">Store Mode:</span>
                <div className="flex gap-1">
                  {(["Selective", "Global", "Universal"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScope(s)}
                      className={`min-h-[38px] rounded-md border px-2.5 text-xs ${
                        scope === s
                          ? "border-amber-400 bg-amber-500/20 font-semibold text-amber-200"
                          : "border-neutral-700 bg-neutral-900 text-neutral-400 hover:text-white"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-neutral-400">Values:</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveOnly(true)}
                    className={`min-h-[38px] rounded-md border px-3 text-xs ${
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
                    className={`min-h-[38px] rounded-md border px-3 text-xs ${
                      !activeOnly
                        ? "border-amber-400 bg-amber-500/20 font-semibold text-amber-200"
                        : "border-neutral-700 bg-neutral-900 text-neutral-400"
                    }`}
                  >
                    All
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label htmlFor="store-preset-label" className="text-xs text-neutral-400 shrink-0">
                  Label:
                </label>
                <input
                  id="store-preset-label"
                  type="text"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  className="h-11 flex-1 rounded-lg border border-neutral-700 bg-black px-3 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {target.occupied ? (
              <div className="grid grid-cols-2 gap-2.5">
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
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-lg border border-red-500/50 bg-red-950/50 text-xs sm:text-sm font-semibold text-red-200 hover:bg-red-900/60"
                >
                  <RefreshCw className="size-4" />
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
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/20 text-xs sm:text-sm font-semibold text-amber-200 hover:bg-amber-500/30"
                >
                  <Layers className="size-4" />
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
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 text-xs text-neutral-200 hover:bg-neutral-800"
                >
                  <Trash2 className="size-4" />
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
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-950/40 text-xs text-blue-200 hover:bg-blue-900/50"
                >
                  <CopyPlus className="size-4" />
                  Slot Kosong (2.{target.nextEmptyId})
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
                className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                <Check className="size-4" />
                Store Preset 2.{target.presetId}
              </button>
            )}
          </div>
        ) : null}

        {/* UPDATE OPTIONS */}
        {target.mode === "update" ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                onConfirmUpdate({ presetId: target.presetId, method: "overwrite" })
              }
              className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/20 font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              Update Original
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirmUpdate({ presetId: target.presetId, method: "add" })
              }
              className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-blue-500/50 bg-blue-950/40 font-semibold text-blue-200 hover:bg-blue-900/50"
            >
              Add New Content
            </button>
          </div>
        ) : null}

        {/* DELETE CONFIRM */}
        {target.mode === "delete" ? (
          <div className="flex flex-col gap-3">
            <p className="text-neutral-300">
              Menghapus <strong>Preset 2.{target.presetId}</strong> ({target.presetName}) di grandMA2 dengan <code>/nc</code>.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => onConfirmDelete(target.presetId)}
                className="h-9 rounded-lg border border-red-500/60 bg-red-900/60 font-semibold text-red-100 hover:bg-red-800"
              >
                Ya, Hapus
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
            className="flex flex-col gap-3"
          >
            <input
              type="text"
              autoFocus
              value={labelName}
              onChange={(e) => setLabelName(e.target.value)}
              placeholder="Nama preset posisi..."
              className="h-9 rounded-lg border border-neutral-700 bg-black px-3 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg border border-amber-500/60 bg-amber-500/20 font-semibold text-amber-200 hover:bg-amber-500/30"
              >
                Simpan Nama
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
