"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import {
  Ma2KeyButton,
  Ma2PanTiltPad,
  Ma2RotaryEncoder,
  type EncoderPrecision,
  type Ma2PageId,
} from "@/components/virtual-console/ma2-widgets";
import { formatEncoderValue } from "@/lib/encoder-command";
import {
  findMatchingPresetName,
  getFixtureKey,
  type FixtureChannelSet,
  type Ma2PresetTab,
  type RigFixture,
  type ShowfileData,
} from "@/lib/showfile-store";

export interface Ma2ConsoleController {
  locked: boolean;
  maShift: boolean;
  onToggleMaShift: () => void;
  precision: EncoderPrecision;
  attrResolutions?: Record<string, EncoderPrecision>;
  onChangePrecision: (p: EncoderPrecision, targetAttrs?: string[]) => void;
  onSetAttrResolution?: (attrName: string, mode: EncoderPrecision) => void;
  alignMode?: number;
  onCycleAlign?: () => void;
  presetType: string;
  onSelectPresetType: (preset: string) => void;
  activeToggles: Record<string, boolean>;
  encoderValues: Record<string, number>;
  panTilt: {
    pan: number;
    tilt: number;
    panLocked: boolean;
    tiltLocked: boolean;
    panInverted: boolean;
    tiltInverted: boolean;
  };
  onPanTiltMove: (pan: number, tilt: number) => void;
  onPanTiltDelta: (dxNorm: number, dyNorm: number) => void;
  onPanTiltReset: () => void;
  attrOffsets?: Record<string, number>;
  encoderResetNonce?: number;
  onTogglePanLock: () => void;
  onToggleTiltLock: () => void;
  onTogglePanInvert: () => void;
  onToggleTiltInvert: () => void;
  onEncoderStep: (
    key: string,
    label: string,
    attrName: string,
    deltaNorm: number,
    nextVal: number,
  ) => void;
  onEncoderReset?: (key: string, label: string, attrName: string) => void;
  onImmediateCommand: (
    name: string,
    cmd: string,
    toggleKey?: string,
  ) => void;
  onTokenKey: (token: string, label?: string) => void;
  onExecuteBuffer: () => void;
  onSelectPage: (page: Ma2PageId) => void;
  showfile?: ShowfileData;
  selectedFixtureKeys?: string[];
  activeFixtureKey?: string | null;
  programmerActiveKeys?: string[];
  onStepSelection?: (direction: 1 | -1) => void;
  activeGroupId?: number | null;
  luaAllowed?: boolean;
  liveDmx?: {
    active: boolean;
    fixtures: Record<
      string,
      {
        dim?: number;
        pan?: number;
        tilt?: number;
        color?: string;
        attrs?: Record<string, number>;
      }
    >;
  };
}

const PRESET_TYPES = [
  "DIMMER",
  "POSITION",
  "GOBO",
  "COLOR",
  "BEAM",
  "FOCUS",
  "CONTROL",
] as const;

interface EncoderSlotDef {
  display: string;
  attr: string;
  scale?: number;
  sets?: FixtureChannelSet[];
}

const PHONE_PORTRAIT_MQ = "(max-width: 767px)";
const PHONE_LANDSCAPE_MQ =
  "(min-width: 560px) and (max-height: 520px) and (orientation: landscape)";

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const mql = window.matchMedia(query);
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", onStoreChange);
        return () => mql.removeEventListener("change", onStoreChange);
      }
      // Legacy iOS Safari (< 14) fallback
      mql.addListener(onStoreChange);
      return () => mql.removeListener(onStoreChange);
    },
    () =>
      typeof window !== "undefined" ? window.matchMedia(query).matches : false,
    () => false,
  );
}

export function useIsPhonePortrait(): boolean {
  return useMediaQuery(PHONE_PORTRAIT_MQ);
}

export function useIsPhoneLandscape(): boolean {
  return useMediaQuery(PHONE_LANDSCAPE_MQ);
}

function getFocusedLiveFixture(ctrl: Ma2ConsoleController): {
  key: string | null;
  fixture?: RigFixture;
  dmx?: {
    dim?: number;
    pan?: number;
    tilt?: number;
    color?: string;
    attrs?: Record<string, number>;
  };
} {
  const key = ctrl.activeFixtureKey ?? ctrl.selectedFixtureKeys?.[0] ?? null;
  const layoutFixtures = ctrl.showfile?.layouts[0]?.fixtures;
  const patchFixtures = ctrl.showfile?.patchFixtures;
  const fixture = key
    ? (layoutFixtures?.find((f) => getFixtureKey(f) === key) ??
        patchFixtures?.find((f) => getFixtureKey(f) === key))
    : undefined;
  const dmx =
    key && ctrl.liveDmx?.active ? ctrl.liveDmx.fixtures[key] : undefined;
  return { key, fixture, dmx };
}

function getEncoderDisplayValue(
  attr: string,
  localVal: number | undefined,
  liveDmx:
    | {
        dim?: number;
        pan?: number;
        tilt?: number;
        color?: string;
        attrs?: Record<string, number>;
      }
    | undefined,
): string {
  const upper = attr.toUpperCase();
  const liveAttrVal = liveDmx?.attrs?.[upper];
  if (typeof liveAttrVal === "number") {
    return formatEncoderValue(attr, liveAttrVal);
  }
  const lower = attr.toLowerCase();
  if (lower === "pan") {
    return formatEncoderValue("Pan", liveDmx?.pan ?? localVal);
  }
  if (lower === "tilt") {
    return formatEncoderValue("Tilt", liveDmx?.tilt ?? localVal);
  }
  if (lower === "dim") {
    return formatEncoderValue("Dim", liveDmx?.dim ?? localVal);
  }
  return formatEncoderValue(attr, localVal);
}

function findActiveChannelSet(
  sets: FixtureChannelSet[] | undefined,
  val: number | undefined,
): FixtureChannelSet | undefined {
  if (!sets || sets.length === 0 || val === undefined || !Number.isFinite(val)) {
    return undefined;
  }
  return sets.find((s) => val >= s.from - 0.05 && val <= s.to + 0.05);
}

export function Ma2EncoderPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, activeToggles, encoderValues, presetType, panTilt } = ctrl;
  const isPhonePortrait = useIsPhonePortrait();
  const isPhoneLandscape = useIsPhoneLandscape();
  const [attrPage, setAttrPage] = useState(0);
  const [pickerSlot, setPickerSlot] = useState<{
    attr: string;
    display: string;
    sets: FixtureChannelSet[];
    activeValue?: number;
  } | null>(null);
  useEffect(() => {
    if (!pickerSlot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerSlot(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerSlot]);
  const focusedLive = getFocusedLiveFixture(ctrl);
  const hasSelection = Boolean(focusedLive.key);
  const dynamicAttrs = focusedLive.fixture?.dmxChannels?.attributes;
  const hasDynamicAttrs = Boolean(dynamicAttrs && dynamicAttrs.length > 0);

  const getTabAttrs = (tab: string): EncoderSlotDef[] => {
    if (!hasSelection || !hasDynamicAttrs || !dynamicAttrs) return [];
    return dynamicAttrs
      .filter((a) => a.preset === tab)
      .map((a) => ({ display: a.display, attr: a.attr, sets: a.sets }));
  };

  // Auto-fallback to the first available tab when switching to a fixture that lacks the active tab
  const firstAvailableTab = hasSelection
    ? (PRESET_TYPES.find((t) => getTabAttrs(t).length > 0) ?? null)
    : null;
  const effectivePresetType =
    hasSelection && getTabAttrs(presetType).length === 0 && firstAvailableTab
      ? firstAvailableTab
      : presetType;

  const tabAttrs = getTabAttrs(effectivePresetType);
  const totalPages = Math.max(1, Math.ceil(tabAttrs.length / 4));
  const safePage = Math.min(attrPage, totalPages - 1);
  const pageSlots = tabAttrs.slice(safePage * 4, safePage * 4 + 4);

  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-2">
      {/* Top 7 PresetType Tabs (tap active tab to cycle page 1/2 -> 2/2, matching grandMA2) */}
      <div
        className={`grid gap-1.5 md:gap-1 ${
          isPhoneLandscape
            ? "h-[34px] shrink-0 grid-cols-7"
            : "md:h-[11%] grid-cols-4 md:grid-cols-7"
        }`}
      >
        {PRESET_TYPES.map((tab) => {
          const count = getTabAttrs(tab).length;
          const pagesForTab = Math.max(1, Math.ceil(count / 4));
          const isEmpty = !hasSelection || count === 0;
          const isActive = !isEmpty && effectivePresetType === tab;
          const tabLabel =
            isActive && pagesForTab > 1
              ? `${tab} ${safePage + 1}/${pagesForTab}`
              : tab;
          return (
            <Ma2KeyButton
              key={tab}
              label={tabLabel}
              active={isActive}
              locked={locked || isEmpty}
              className={`${isPhoneLandscape ? "min-h-0" : "min-h-[40px] md:min-h-0"} ${
                isEmpty ? "bg-[#080807]! opacity-30!" : ""
              }`}
              onPress={() => {
                if (isEmpty) return;
                if (isActive && pagesForTab > 1) {
                  setAttrPage((p) => (p + 1) % pagesForTab);
                } else {
                  setAttrPage(0);
                  ctrl.onSelectPresetType(tab);
                }
              }}
            />
          );
        })}
      </div>

      {/* 4 Large Concentric Rotary Encoders */}
      <div
        className={`grid items-center justify-items-center gap-2 md:gap-3 px-1 md:px-3 ${
          isPhoneLandscape
            ? "flex-1 min-h-0 grid-cols-4 py-1"
            : "md:h-[46%] grid-cols-2 md:grid-cols-4 py-1"
        }`}
      >
        {[0, 1, 2, 3].map((idx) => {
          const slot = pageSlots[idx];
          const key = `enc-${idx + 1}`;
          if (!slot) {
            return (
              <div
                key={`empty-${idx}`}
                className={`flex w-full min-w-0 min-h-0 items-center justify-center [container-type:size] ${
                  isPhoneLandscape ? "h-full" : "h-[145px] md:h-full"
                }`}
              >
                <Ma2RotaryEncoder
                  key={`empty-wheel-${idx}`}
                  label=""
                  subLabel=""
                  valueLabel=""
                  value={0.5}
                  precision={ctrl.precision}
                  empty={true}
                  locked={locked}
                  className={
                    isPhoneLandscape
                      ? "h-[min(94cqw,94cqh)] w-[min(94cqw,94cqh)] max-h-[210px] max-w-[210px]"
                      : "h-[min(96cqw,96cqh)] w-[min(96cqw,96cqh)] max-h-[240px] max-w-[240px]"
                  }
                  onStep={() => {}}
                />
              </div>
            );
          }
          const lowerAttr = slot.attr.toLowerCase();
          const isPanSlot = lowerAttr === "pan";
          const isTiltSlot = lowerAttr === "tilt";
          const axisLocked =
            (isPanSlot && panTilt.panLocked) ||
            (isTiltSlot && panTilt.tiltLocked);
          const isFineSlot = Boolean(slot.scale && slot.scale < 1);
          const offsetKey = isPanSlot
            ? "Pan"
            : isTiltSlot
              ? "Tilt"
              : slot.attr.toUpperCase();
          const deltaNum = isFineSlot ? undefined : ctrl.attrOffsets?.[offsetKey];
          const valueLabel = axisLocked
            ? "LOCKED"
            : isFineSlot
              ? undefined
              : getEncoderDisplayValue(slot.attr, deltaNum, focusedLive.dmx);
          const liveNumericForSet =
            focusedLive.dmx?.attrs?.[slot.attr.toUpperCase()] ?? deltaNum;
          const activeSetMatch = findActiveChannelSet(slot.sets, liveNumericForSet);
          const tabPresetPool =
            ctrl.showfile?.presetsByTab?.[effectivePresetType as Ma2PresetTab] ??
            (effectivePresetType === "POSITION"
              ? ctrl.showfile?.positionPresets
              : undefined);
          const presetMatchName =
            !activeSetMatch && !isFineSlot
              ? findMatchingPresetName(
                  tabPresetPool,
                  focusedLive.key,
                  focusedLive.dmx,
                  slot.attr,
                )
              : undefined;
          const hasSetPicker = Boolean(slot.sets && slot.sets.length > 0 && !isFineSlot);
          const invertSign =
            (isPanSlot && panTilt.panInverted) ||
            (isTiltSlot && panTilt.tiltInverted)
              ? -1
              : 1;
          return (
            <div
              key={`${effectivePresetType}-${safePage}-${slot.attr}-${idx}`}
              className={`flex w-full min-w-0 min-h-0 items-center justify-center [container-type:size] ${
                isPhoneLandscape ? "h-full" : "h-[145px] md:h-full"
              }`}
            >
              <Ma2RotaryEncoder
                key={`${key}-${slot.attr}-${ctrl.encoderResetNonce ?? 0}`}
                label={String(safePage * 4 + idx + 1)}
                subLabel={slot.display}
                valueLabel={valueLabel}
                hintLabel={activeSetMatch?.name ?? presetMatchName}
                onHintPress={
                  hasSetPicker && slot.sets
                    ? () =>
                        setPickerSlot({
                          attr: slot.attr,
                          display: slot.display,
                          sets: slot.sets!,
                          activeValue: liveNumericForSet,
                        })
                    : undefined
                }
                value={
                  isPanSlot
                    ? (encoderValues.pan ?? 0.5)
                    : isTiltSlot
                      ? (encoderValues.tilt ?? 0.5)
                      : (encoderValues[key] ?? 0.5)
                }
                precision={ctrl.precision}
                locked={locked || axisLocked}
                className={
                  isPhoneLandscape
                    ? "h-[min(94cqw,94cqh)] w-[min(94cqw,94cqh)] max-h-[210px] max-w-[210px]"
                    : "h-[min(96cqw,96cqh)] w-[min(96cqw,96cqh)] max-h-[240px] max-w-[240px]"
                }
                onStep={(d, next) =>
                  ctrl.onEncoderStep(
                    key,
                    `Encoder ${safePage * 4 + idx + 1} (${slot.display})`,
                    slot.attr,
                    d * (slot.scale ?? 1) * invertSign,
                    next,
                  )
                }
                onReset={() =>
                  ctrl.onEncoderReset?.(
                    key,
                    `Encoder ${safePage * 4 + idx + 1} (${slot.display})`,
                    slot.attr,
                  )
                }
              />
            </div>
          );
        })}
      </div>

      {/* Minimal ChannelSet Picker Popup (only opens when tapping slot label inside encoder cap) */}
      {pickerSlot ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pilih slot ${pickerSlot.display}`}
          onClick={() => setPickerSlot(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-[380px] flex-col gap-2.5 rounded-xl border border-[#9A6414] bg-[#0b0b0c] p-3 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#9A6414]/35 pb-2">
              <span className="font-mono text-sm font-semibold tracking-wide text-[#fde047]">
                {pickerSlot.display}
              </span>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setPickerSlot(null)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#9A6414]/50 text-neutral-300 hover:bg-[#1a160c] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="ma2-scroll grid max-h-[55vh] grid-cols-2 sm:grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
              {pickerSlot.sets.map((s, si) => {
                const isCurrent =
                  pickerSlot.activeValue !== undefined &&
                  pickerSlot.activeValue >= s.from - 0.05 &&
                  pickerSlot.activeValue <= s.to + 0.05;
                const targetVal = Math.round(((s.from + s.to) / 2) * 10) / 10;
                return (
                  <button
                    key={`${s.name}-${s.fromDmx}-${si}`}
                    type="button"
                    onClick={() => {
                      ctrl.onImmediateCommand(
                        `${pickerSlot.display} → ${s.name}`,
                        `Attribute "${pickerSlot.attr}" At ${targetVal}`,
                      );
                      setPickerSlot(null);
                    }}
                    className={`min-h-[38px] cursor-pointer truncate rounded-[6px] border px-2 py-1.5 text-center text-xs font-medium transition-colors ${
                      isCurrent
                        ? "border-[#fde047] bg-[#facc15] font-semibold text-black"
                        : "border-[#9A6414]/55 bg-[#12110e] text-[#f5d08a] hover:bg-[#1f1a0f]"
                    }`}
                    title={`${s.name} (${targetVal.toFixed(1)})`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Action Toolbar Row: balanced orphan-free rows on portrait phone */}
      {isPhonePortrait && !isPhoneLandscape ? (
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            <Ma2KeyButton label="Normal" active={ctrl.precision === "normal"} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onChangePrecision("normal", pageSlots.map((s) => s.attr))} />
            <Ma2KeyButton label="Fine" active={ctrl.precision === "fine"} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onChangePrecision("fine", pageSlots.map((s) => s.attr))} />
            <Ma2KeyButton label="Ultra" active={ctrl.precision === "ultra"} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onChangePrecision("ultra", pageSlots.map((s) => s.attr))} />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            <Ma2KeyButton
              label="Esc"
              locked={locked}
              className="min-h-[40px]"
              onPress={() =>
                ctrl.onImmediateCommand(
                  "Esc",
                  "Lua 'gma.canbus.hardkey(54,true,false);gma.canbus.hardkey(54,false,false)'",
                )
              }
            />
            <Ma2KeyButton label="Oops" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onImmediateCommand("Oops", "Oops")} />
            <Ma2KeyButton label="Clear" variant="clear" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onImmediateCommand("Clear", "Clear")} />
            <Ma2KeyButton label="Store" variant="olive" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onSelectPage("pos-presets")} />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Ma2KeyButton label="Full" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onImmediateCommand("Full", "At Full")} />
            <Ma2KeyButton label="Highlt" active={activeToggles["highlight"]} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")} />
            <Ma2KeyButton label="Solo" active={activeToggles["solo"]} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onImmediateCommand("Solo", "Solo", "solo")} />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Ma2KeyButton label="Prev" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onStepSelection?.(-1)} />
            <Ma2KeyButton label="Next" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onStepSelection?.(1)} />
          </div>
        </div>
      ) : (
        <div
          className={`grid gap-1 ${
            isPhoneLandscape
              ? "h-[34px] shrink-0 grid-cols-[repeat(6,1fr)_1.35fr_repeat(5,1fr)]"
              : "md:h-[11%] grid-cols-[repeat(6,1fr)_1.4fr_repeat(5,1fr)]"
          }`}
        >
          <Ma2KeyButton label="Normal" active={ctrl.precision === "normal"} locked={locked} className="min-h-0" onPress={() => ctrl.onChangePrecision("normal", pageSlots.map((s) => s.attr))} />
          <Ma2KeyButton label="Fine" active={ctrl.precision === "fine"} locked={locked} className="min-h-0" onPress={() => ctrl.onChangePrecision("fine", pageSlots.map((s) => s.attr))} />
          <Ma2KeyButton label="Ultra" active={ctrl.precision === "ultra"} locked={locked} className="min-h-0" onPress={() => ctrl.onChangePrecision("ultra", pageSlots.map((s) => s.attr))} />
          <Ma2KeyButton
            label="Esc"
            locked={locked}
            className="min-h-0"
            onPress={() =>
              ctrl.onImmediateCommand(
                "Esc",
                "Lua 'gma.canbus.hardkey(54,true,false);gma.canbus.hardkey(54,false,false)'",
              )
            }
          />
          <Ma2KeyButton label="Oops" locked={locked} className="min-h-0" onPress={() => ctrl.onImmediateCommand("Oops", "Oops")} />
          <Ma2KeyButton label="Clear" variant="clear" locked={locked} className="min-h-0" onPress={() => ctrl.onImmediateCommand("Clear", "Clear")} />
          <Ma2KeyButton label="Store" variant="olive" locked={locked} className="min-h-0" onPress={() => ctrl.onSelectPage("pos-presets")} />
          <Ma2KeyButton label="Full" locked={locked} className="min-h-0" onPress={() => ctrl.onImmediateCommand("Full", "At Full")} />
          <Ma2KeyButton label="Highlt" active={activeToggles["highlight"]} locked={locked} className="min-h-0" onPress={() => ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")} />
          <Ma2KeyButton label="Solo" active={activeToggles["solo"]} locked={locked} className="min-h-0" onPress={() => ctrl.onImmediateCommand("Solo", "Solo", "solo")} />
          <Ma2KeyButton label="Prev" locked={locked} className="min-h-0" onPress={() => ctrl.onStepSelection?.(-1)} />
          <Ma2KeyButton label="Next" locked={locked} className="min-h-0" onPress={() => ctrl.onStepSelection?.(1)} />
        </div>
      )}

      {/* Streamlined Group Quick-Select Grid */}
      <div
        className={`grid gap-1.5 md:gap-1 ${
          isPhoneLandscape
            ? "h-[82px] shrink-0 grid-cols-10 grid-rows-2"
            : "flex-1 grid-cols-4 sm:grid-cols-5 md:grid-cols-10 md:grid-rows-2"
        }`}
      >
        {Array.from({ length: 20 }, (_, i) => {
          const grp = ctrl.showfile?.groups[i];
          const num = grp?.id ?? 1001 + i;
          const grpName = grp?.name ?? "Empty";
          return (
            <Ma2KeyButton
              key={num}
              label={grpName}
              subLabel={String(num)}
              variant={grp ? "blue" : "dark"}
              active={grp ? ctrl.activeGroupId === num : false}
              locked={locked || !grp}
              className={`${isPhoneLandscape ? "min-h-0" : "min-h-[46px] md:min-h-0"} ${!grp ? "opacity-40" : ""}`}
              onPress={() =>
                ctrl.onImmediateCommand(
                  `Group ${num} (${grpName})`,
                  `Group ${num}`,
                  `group-${num}`,
                )
              }
            />
          );
        })}
      </div>
    </div>
  );
}

type MobilePosMakerMode = "wheel" | "xy";

const ALIGN_STEPS = [
  { id: 0, label: "Align", subLabel: "Off" },
  { id: 1, label: "Align <", subLabel: undefined },
  { id: 2, label: "Align >", subLabel: undefined },
  { id: 3, label: "Align ><", subLabel: undefined },
  { id: 4, label: "Align <>", subLabel: undefined },
] as const;

export function Ma2PosMakerPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, activeToggles, encoderValues, panTilt } = ctrl;
  const isPhonePortrait = useMediaQuery(PHONE_PORTRAIT_MQ);
  const isPhoneLandscape = useMediaQuery(PHONE_LANDSCAPE_MQ);
  const isCompactMobile = isPhonePortrait || isPhoneLandscape;
  const [mobileMode, setMobileMode] = useState<MobilePosMakerMode>("wheel");
  const focusedLive = getFocusedLiveFixture(ctrl);
  const alignStep = ALIGN_STEPS[ctrl.alignMode ?? 0] ?? ALIGN_STEPS[0];
  const panPresetName = panTilt.panLocked
    ? undefined
    : findMatchingPresetName(
        ctrl.showfile?.positionPresets,
        focusedLive.key,
        focusedLive.dmx,
        "PAN",
      );
  const tiltPresetName = panTilt.tiltLocked
    ? undefined
    : findMatchingPresetName(
        ctrl.showfile?.positionPresets,
        focusedLive.key,
        focusedLive.dmx,
        "TILT",
      );

  const panRes: EncoderPrecision =
    ctrl.attrResolutions?.PAN ?? ctrl.precision;
  const tiltRes: EncoderPrecision =
    ctrl.attrResolutions?.TILT ?? ctrl.precision;
  const bothResMatch = (mode: EncoderPrecision): boolean =>
    panRes === mode && tiltRes === mode;

  const RES_OPTIONS: ReadonlyArray<{ id: EncoderPrecision; label: string }> = [
    { id: "normal", label: "Normal" },
    { id: "fine", label: "Fine" },
    { id: "ultra", label: "Ultra" },
  ];

  const renderResolutionStack = (
    attrName: "Pan" | "Tilt",
    activeMode: EncoderPrecision,
    orientation: "vertical" | "horizontal" = "vertical",
    compact = false,
  ) => (
    <div
      role="group"
      aria-label={`${attrName} Encoder Resolution`}
      className={`flex shrink-0 rounded-[6px] border border-[#6b6314]/85 bg-[#0e0d09] p-1 gap-0.5 ${
        orientation === "vertical"
          ? compact
            ? "w-[62px] flex-col"
            : "w-[70px] flex-col"
          : "w-full max-w-[180px] flex-row"
      }`}
    >
      {RES_OPTIONS.map((opt) => {
        const isActive = opt.id === activeMode;
        const activeCls =
          opt.id === "ultra"
            ? "border-[#fde047] bg-[#facc15] font-bold text-black shadow-[0_0_8px_rgba(250,204,21,0.3)]"
            : "border-[#f59e0b]/80 bg-[#3b2506] font-bold text-[#fde047]";
        return (
          <button
            key={opt.id}
            type="button"
            disabled={locked}
            aria-pressed={isActive}
            onClick={() => ctrl.onSetAttrResolution?.(attrName, opt.id)}
            className={`rounded-[4px] border font-mono leading-none transition-colors ${
              orientation === "vertical"
                ? compact
                  ? "h-[28px] w-full text-[10.5px]"
                  : "h-[30px] w-full text-[11px]"
                : "h-[26px] flex-1 min-w-0 px-0.5 text-[10px]"
            } ${
              locked
                ? "cursor-not-allowed border-transparent text-neutral-600"
                : isActive
                  ? `cursor-pointer ${activeCls}`
                  : "cursor-pointer border-transparent text-neutral-400 hover:bg-[#1a160c] hover:text-amber-200"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  const renderPanTiltEncoders = (
    encClassName: string,
    layout: "side" | "below" = "side",
    compact = false,
  ) => (
    <>
      <div
        className={`flex h-full w-full min-w-0 min-h-0 items-center justify-center ${
          layout === "side" ? "flex-row gap-2.5" : "flex-col gap-1.5"
        }`}
      >
        <div className="flex min-h-0 min-w-0 h-full flex-1 items-center justify-center [container-type:size]">
          <Ma2RotaryEncoder
            key={`pan-${ctrl.encoderResetNonce ?? 0}`}
            label="Pan"
            valueLabel={
              panTilt.panLocked
                ? "LOCKED"
                : getEncoderDisplayValue("Pan", ctrl.attrOffsets?.Pan, focusedLive.dmx)
            }
            hintLabel={panPresetName}
            value={encoderValues["pan"] ?? (panTilt.pan + 1) / 2}
            precision={panRes}
            locked={locked || panTilt.panLocked}
            className={encClassName}
            onStep={(d, nextVal) => {
              if (panTilt.panLocked) return;
              const signed = d * (panTilt.panInverted ? -1 : 1);
              ctrl.onEncoderStep("pan", "Pan", "Pan", signed, nextVal);
            }}
            onReset={() => {
              if (panTilt.panLocked) return;
              ctrl.onEncoderReset?.("pan", "Pan", "Pan");
            }}
          />
        </div>
        {renderResolutionStack(
          "Pan",
          panRes,
          layout === "side" ? "vertical" : "horizontal",
          compact,
        )}
      </div>
      <div
        className={`flex h-full w-full min-w-0 min-h-0 items-center justify-center ${
          layout === "side" ? "flex-row gap-2.5" : "flex-col gap-1.5"
        }`}
      >
        <div className="flex min-h-0 min-w-0 h-full flex-1 items-center justify-center [container-type:size]">
          <Ma2RotaryEncoder
            key={`tilt-${ctrl.encoderResetNonce ?? 0}`}
            label="Tilt"
            valueLabel={
              panTilt.tiltLocked
                ? "LOCKED"
                : getEncoderDisplayValue("Tilt", ctrl.attrOffsets?.Tilt, focusedLive.dmx)
            }
            hintLabel={tiltPresetName}
            value={encoderValues["tilt"] ?? (panTilt.tilt + 1) / 2}
            precision={tiltRes}
            locked={locked || panTilt.tiltLocked}
            className={encClassName}
            onStep={(d, nextVal) => {
              if (panTilt.tiltLocked) return;
              const signed = d * (panTilt.tiltInverted ? -1 : 1);
              ctrl.onEncoderStep("tilt", "Tilt", "Tilt", signed, nextVal);
            }}
            onReset={() => {
              if (panTilt.tiltLocked) return;
              ctrl.onEncoderReset?.("tilt", "Tilt", "Tilt");
            }}
          />
        </div>
        {renderResolutionStack(
          "Tilt",
          tiltRes,
          layout === "side" ? "vertical" : "horizontal",
          compact,
        )}
      </div>
    </>
  );

  const renderXyPad = (padClassName: string) => (
    <Ma2PanTiltPad
      pan={panTilt.pan}
      tilt={panTilt.tilt}
      panLocked={panTilt.panLocked}
      tiltLocked={panTilt.tiltLocked}
      panInverted={panTilt.panInverted}
      tiltInverted={panTilt.tiltInverted}
      precision={ctrl.precision}
      locked={locked}
      className={padClassName}
      onTogglePanLock={ctrl.onTogglePanLock}
      onToggleTiltLock={ctrl.onToggleTiltLock}
      onTogglePanInvert={ctrl.onTogglePanInvert}
      onToggleTiltInvert={ctrl.onToggleTiltInvert}
      onMove={ctrl.onPanTiltMove}
      onRelativeDelta={ctrl.onPanTiltDelta}
      onReset={ctrl.onPanTiltReset}
    />
  );

  const renderModeSwitch = (className = "") => (
    <div
      role="tablist"
      aria-label="Mode Pos Maker"
      className={`grid grid-cols-2 gap-1 rounded-[5px] border border-[#9A6414]/60 bg-[#0b0a07] p-0.5 ${className}`}
    >
      {(
        [
          { id: "wheel", label: "Wheel" },
          { id: "xy", label: "XY Pad" },
        ] as const
      ).map((tab) => {
        const isActive = mobileMode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => setMobileMode(tab.id)}
            className={`rounded-[4px] px-1 text-[11px] font-semibold transition-colors ${
              isActive
                ? "bg-[#f59e0b] text-black shadow-[0_0_8px_rgba(245,158,11,0.3)]"
                : "text-[#f59e0b]/90 hover:bg-amber-500/10"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  const renderAlignButton = (className = "") => (
    <Ma2KeyButton
      label={alignStep.label}
      subLabel={alignStep.subLabel}
      active={alignStep.id > 0}
      locked={locked}
      title="Cycle grandMA2 Align: Off → < → > → >< → <>"
      onPress={() => ctrl.onCycleAlign?.()}
      className={`min-h-0 h-full ${className}`}
    />
  );

  if (isCompactMobile) {
    const activeFixKey = focusedLive.key;
    const activeFixDmx = focusedLive.dmx;
    const activeFixId = activeFixKey ? activeFixKey.split(":")[1] : null;
    const selCount = ctrl.selectedFixtureKeys?.length ?? 0;
    const dimReadout =
      typeof activeFixDmx?.dim === "number"
        ? `DIM ${activeFixDmx.dim.toFixed(1)}`
        : null;
    const statusLabel = activeFixId
      ? `Fix #${activeFixId}${selCount > 0 ? ` (${selCount} sel)` : ""}${dimReadout ? ` · ${dimReadout}` : ""}`
      : selCount > 0
        ? `${selCount} selected`
        : "No fixture selected";

    const renderStatusStrip = (heightClass: string) => (
      <div className={`flex shrink-0 items-center ${heightClass}`}>
        <div className="flex h-full flex-1 min-w-0 items-center gap-1.5 rounded-[5px] border border-[#6b6314] bg-[#0b0f0c] px-2.5 font-mono text-[10px] text-amber-200">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              ctrl.liveDmx?.active ? "bg-emerald-400" : "bg-neutral-500"
            }`}
          />
          <span className="truncate">{statusLabel}</span>
          {ctrl.liveDmx?.active ? (
            <span className="ml-auto shrink-0 text-[9px] text-emerald-300">
              LIVE
            </span>
          ) : null}
        </div>
      </div>
    );

    if (isPhoneLandscape) {
      return (
        <div className="flex h-full min-h-0 flex-col gap-1 overflow-hidden">
          {/* Top strip: [Normal | Fine | Ultra] · [Wheel | XY Pad] · [Align] */}
          <div className="grid h-[34px] shrink-0 grid-cols-[1.36fr_0.86fr_0.58fr] gap-1.5">
            <div className="grid grid-cols-[1.22fr_0.9fr_0.88fr] gap-1">
              <Ma2KeyButton
                label="Normal"
                active={bothResMatch("normal")}
                locked={locked}
                onPress={() => ctrl.onChangePrecision("normal", ["Pan", "Tilt"])}
                className="min-h-0 h-full"
              />
              <Ma2KeyButton
                label="Fine"
                active={bothResMatch("fine")}
                locked={locked}
                onPress={() => ctrl.onChangePrecision("fine", ["Pan", "Tilt"])}
                className="min-h-0 h-full"
              />
              <Ma2KeyButton
                label="Ultra"
                active={bothResMatch("ultra")}
                locked={locked}
                onPress={() => ctrl.onChangePrecision("ultra", ["Pan", "Tilt"])}
                className="min-h-0 h-full"
              />
            </div>
            {renderModeSwitch("h-full")}
            {renderAlignButton()}
          </div>

          {renderStatusStrip("h-[28px]")}

          {/* Single focused aiming area */}
          <div className="flex flex-1 min-w-0 min-h-0 flex-col justify-center">
            {mobileMode === "wheel" ? (
              <div className="grid h-full w-full grid-cols-2 items-center justify-items-center gap-3 px-2 py-1">
                {renderPanTiltEncoders(
                  "h-[min(96cqw,96cqh)] w-[min(96cqw,96cqh)] max-w-[215px] max-h-[215px]",
                  "side",
                  true,
                )}
              </div>
            ) : (
              renderXyPad("h-full w-full min-h-0")
            )}
          </div>

          {/* Unified bottom action bar (matches Layout View & Pos Presets) */}
          <div className="grid h-[34px] shrink-0 grid-cols-8 gap-1">
            <Ma2KeyButton label="Clear" variant="clear" locked={locked} className="min-h-0 h-full" onPress={() => ctrl.onImmediateCommand("Clear", "Clear")} />
            <Ma2KeyButton
              label="Highlt"
              active={activeToggles["highlight"]}
              locked={locked}
              className="min-h-0 h-full"
              onPress={() =>
                ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")
              }
            />
            <Ma2KeyButton label="Full" locked={locked} className="min-h-0 h-full" onPress={() => ctrl.onImmediateCommand("Full", "At Full")} />
            <Ma2KeyButton
              label="Solo"
              active={activeToggles["solo"]}
              locked={locked}
              className="min-h-0 h-full"
              onPress={() => ctrl.onImmediateCommand("Solo", "Solo", "solo")}
            />
            <Ma2KeyButton label="Prev" locked={locked} className="min-h-0 h-full" onPress={() => ctrl.onStepSelection?.(-1)} />
            <Ma2KeyButton label="Next" locked={locked} className="min-h-0 h-full" onPress={() => ctrl.onStepSelection?.(1)} />
            <Ma2KeyButton label="Oops" locked={locked} className="min-h-0 h-full" onPress={() => ctrl.onImmediateCommand("Oops", "Oops")} />
            <Ma2KeyButton
              label="Store →"
              variant="olive"
              locked={locked}
              className="min-h-0 h-full"
              onPress={() => ctrl.onSelectPage("pos-presets")}
            />
          </div>
        </div>
      );
    }

    // Mobile Portrait (baseline Infinix Hot 50i 360x800 & Redmi Note 12 393x873)
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden">
        {/* Top strip: [Normal | Fine | Ultra] · [Wheel | XY Pad] · [Align] */}
        <div className="grid h-[38px] shrink-0 grid-cols-[1.38fr_0.84fr_0.58fr] gap-1">
          <div className="grid grid-cols-[1.24fr_0.88fr_0.88fr] gap-1">
            <Ma2KeyButton
              label="Normal"
              active={bothResMatch("normal")}
              locked={locked}
              onPress={() => ctrl.onChangePrecision("normal", ["Pan", "Tilt"])}
              className="min-h-0 h-full"
            />
            <Ma2KeyButton
              label="Fine"
              active={bothResMatch("fine")}
              locked={locked}
              onPress={() => ctrl.onChangePrecision("fine", ["Pan", "Tilt"])}
              className="min-h-0 h-full"
            />
            <Ma2KeyButton
              label="Ultra"
              active={bothResMatch("ultra")}
              locked={locked}
              onPress={() => ctrl.onChangePrecision("ultra", ["Pan", "Tilt"])}
              className="min-h-0 h-full"
            />
          </div>
          {renderModeSwitch("h-full")}
          {renderAlignButton()}
        </div>

        {renderStatusStrip("h-[32px]")}

        {/* Center flexible zone */}
        <div className="flex flex-1 min-h-0 flex-col justify-center">
          {mobileMode === "wheel" ? (
            <div className="flex flex-1 min-h-0 flex-col items-center justify-center gap-3 px-1 py-1">
              <div className="grid h-[240px] w-full grid-cols-2 items-center justify-items-center gap-2.5">
                {renderPanTiltEncoders(
                  "h-[min(96cqw,96cqh)] w-[min(96cqw,96cqh)] max-w-[185px] max-h-[185px]",
                  "below",
                  true,
                )}
              </div>
              <p className="text-[11px] text-neutral-400">
                Double-tap wheel = reset to 0.0
              </p>
            </div>
          ) : (
            renderXyPad("h-full w-full min-h-0")
          )}
        </div>

        {/* Unified 2-row bottom thumb deck */}
        <div className="shrink-0 space-y-1">
          <div className="grid h-[42px] grid-cols-4 gap-1">
            <Ma2KeyButton label="Full" locked={locked} onPress={() => ctrl.onImmediateCommand("Full", "At Full")} />
            <Ma2KeyButton
              label="Highlt"
              active={activeToggles["highlight"]}
              locked={locked}
              onPress={() =>
                ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")
              }
            />
            <Ma2KeyButton
              label="Solo"
              active={activeToggles["solo"]}
              locked={locked}
              onPress={() => ctrl.onImmediateCommand("Solo", "Solo", "solo")}
            />
            <Ma2KeyButton label="Clear" variant="clear" locked={locked} onPress={() => ctrl.onImmediateCommand("Clear", "Clear")} />
          </div>
          <div className="grid h-[44px] grid-cols-4 gap-1">
            <Ma2KeyButton label="Prev" locked={locked} onPress={() => ctrl.onStepSelection?.(-1)} />
            <Ma2KeyButton label="Next" locked={locked} onPress={() => ctrl.onStepSelection?.(1)} />
            <Ma2KeyButton label="Oops" locked={locked} onPress={() => ctrl.onImmediateCommand("Oops", "Oops")} />
            <Ma2KeyButton
              label="Store →"
              variant="olive"
              locked={locked}
              onPress={() => ctrl.onSelectPage("pos-presets")}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2">
      {/* Top row: Normal/Fine/Ultra | Pan & Tilt Encoders | MA Tricks/Layout/Presets */}
      <div className="grid md:h-[36%] grid-cols-1 md:grid-cols-[12%_1fr_12%] gap-2">
        <div className="grid grid-cols-3 md:grid-cols-1 md:grid-rows-3 gap-1.5 md:gap-1">
          <Ma2KeyButton
            label="Normal"
            active={bothResMatch("normal")}
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onChangePrecision("normal", ["Pan", "Tilt"])}
          />
          <Ma2KeyButton
            label="Fine"
            active={bothResMatch("fine")}
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onChangePrecision("fine", ["Pan", "Tilt"])}
          />
          <Ma2KeyButton
            label="Ultra"
            active={bothResMatch("ultra")}
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onChangePrecision("ultra", ["Pan", "Tilt"])}
          />
        </div>

        <div className="grid h-full min-h-0 grid-cols-2 items-center justify-items-center gap-3 md:gap-5 px-2 md:px-4">
          <div className="flex h-full w-full min-w-0 min-h-0 flex-row items-center justify-center gap-2.5">
            <div className="flex h-full min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
              <Ma2RotaryEncoder
                key={`desktop-pan-${ctrl.encoderResetNonce ?? 0}`}
                label="Pan"
                valueLabel={
                  panTilt.panLocked
                    ? "LOCKED"
                    : getEncoderDisplayValue("Pan", ctrl.attrOffsets?.Pan, focusedLive.dmx)
                }
                hintLabel={panPresetName}
                value={encoderValues["pan"] ?? (panTilt.pan + 1) / 2}
                precision={panRes}
                locked={locked || panTilt.panLocked}
                className="h-[min(96cqw,96cqh)] w-[min(96cqw,96cqh)] max-h-[210px] max-w-[210px]"
                onStep={(d, nextVal) => {
                  if (panTilt.panLocked) return;
                  const signed = d * (panTilt.panInverted ? -1 : 1);
                  ctrl.onEncoderStep("pan", "Pan", "Pan", signed, nextVal);
                }}
                onReset={() => {
                  if (panTilt.panLocked) return;
                  ctrl.onEncoderReset?.("pan", "Pan", "Pan");
                }}
              />
            </div>
            {renderResolutionStack("Pan", panRes, "vertical", false)}
          </div>
          <div className="flex h-full w-full min-w-0 min-h-0 flex-row items-center justify-center gap-2.5">
            <div className="flex h-full min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
              <Ma2RotaryEncoder
                key={`desktop-tilt-${ctrl.encoderResetNonce ?? 0}`}
                label="Tilt"
                valueLabel={
                  panTilt.tiltLocked
                    ? "LOCKED"
                    : getEncoderDisplayValue("Tilt", ctrl.attrOffsets?.Tilt, focusedLive.dmx)
                }
                hintLabel={tiltPresetName}
                value={encoderValues["tilt"] ?? (panTilt.tilt + 1) / 2}
                precision={tiltRes}
                locked={locked || panTilt.tiltLocked}
                className="h-[min(96cqw,96cqh)] w-[min(96cqw,96cqh)] max-h-[210px] max-w-[210px]"
                onStep={(d, nextVal) => {
                  if (panTilt.tiltLocked) return;
                  const signed = d * (panTilt.tiltInverted ? -1 : 1);
                  ctrl.onEncoderStep("tilt", "Tilt", "Tilt", signed, nextVal);
                }}
                onReset={() => {
                  if (panTilt.tiltLocked) return;
                  ctrl.onEncoderReset?.("tilt", "Tilt", "Tilt");
                }}
              />
            </div>
            {renderResolutionStack("Tilt", tiltRes, "vertical", false)}
          </div>
        </div>

        <div className="grid grid-cols-3 md:grid-cols-1 md:grid-rows-3 gap-1.5 md:gap-1">
          <Ma2KeyButton
            label="MA"
            subLabel="Tricks"
            variant="olive"
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onTokenKey("MAtricks", "MA Tricks")}
          />
          <Ma2KeyButton
            label="Layout"
            subLabel={
              (ctrl.selectedFixtureKeys?.length ?? 0) > 0
                ? `${ctrl.selectedFixtureKeys?.length} Fix`
                : "Rig"
            }
            variant="blue"
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onSelectPage("layout-view")}
          />
          <Ma2KeyButton
            label="Presets"
            subLabel="Pool 2.*"
            variant="olive"
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onSelectPage("pos-presets")}
          />
        </div>
      </div>

      {/* Bottom section: Numpad + Store | Big Pan-Tilt XY Pad | Update/Esc/Oops/Clear + Full..Next */}
      <div className="grid flex-1 grid-cols-1 md:grid-cols-[29%_1fr_24%] gap-2">
        <div className="flex flex-col gap-1.5 md:gap-1 order-3 md:order-none">
          <div className="grid flex-1 grid-cols-4 grid-rows-4 gap-1.5 md:gap-1">
            <Ma2KeyButton label="7" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("7")} />
            <Ma2KeyButton label="8" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("8")} />
            <Ma2KeyButton label="9" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("9")} />
            <Ma2KeyButton label="+" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("+")} />

            <Ma2KeyButton label="4" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("4")} />
            <Ma2KeyButton label="5" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("5")} />
            <Ma2KeyButton label="6" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("6")} />
            <Ma2KeyButton label="Thru" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("Thru")} />

            <Ma2KeyButton label="1" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("1")} />
            <Ma2KeyButton label="2" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("2")} />
            <Ma2KeyButton label="3" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("3")} />
            <Ma2KeyButton label="-" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("-")} />

            <Ma2KeyButton label="0" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("0")} />
            <Ma2KeyButton label="." className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey(".")} />
            <Ma2KeyButton label="If" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("If")} />
            <Ma2KeyButton label="At" className="min-h-[44px] md:min-h-0" locked={locked} onPress={() => ctrl.onTokenKey("At")} />
          </div>

          <div className="grid md:h-[17%] grid-cols-[1fr_1fr_2fr] gap-1.5 md:gap-1">
            <Ma2KeyButton
              label="M A"
              active={ctrl.maShift}
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={ctrl.onToggleMaShift}
            >
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] bg-[#f59e0b] text-[10px] font-extrabold text-black">
                  M
                </span>
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] bg-[#f59e0b] text-[10px] font-extrabold text-black">
                  A
                </span>
              </span>
            </Ma2KeyButton>
            <div />
            <Ma2KeyButton
              label="Please"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={ctrl.onExecuteBuffer}
            />
          </div>

          <div className="grid md:h-[17%] grid-cols-[1fr_2.1fr] gap-1.5 md:gap-1">
            <Ma2KeyButton
              label="Fixture"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onTokenKey("Fixture")}
            />
            <Ma2KeyButton
              label="Store → Pool"
              variant="olive"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onSelectPage("pos-presets")}
              title="Buka Position Preset Pool untuk Store / Overwrite / Merge"
            />
          </div>
        </div>

        <Ma2PanTiltPad
          pan={panTilt.pan}
          tilt={panTilt.tilt}
          panLocked={panTilt.panLocked}
          tiltLocked={panTilt.tiltLocked}
          panInverted={panTilt.panInverted}
          tiltInverted={panTilt.tiltInverted}
          precision={ctrl.precision}
          locked={locked}
          className="min-h-[250px] md:min-h-0 order-1 md:order-none"
          onTogglePanLock={ctrl.onTogglePanLock}
          onToggleTiltLock={ctrl.onToggleTiltLock}
          onTogglePanInvert={ctrl.onTogglePanInvert}
          onToggleTiltInvert={ctrl.onToggleTiltInvert}
          onMove={ctrl.onPanTiltMove}
          onRelativeDelta={ctrl.onPanTiltDelta}
          onReset={ctrl.onPanTiltReset}
        />

        <div className="flex flex-col justify-between gap-2 order-2 md:order-none">
          <div className="grid md:h-[58%] w-full grid-cols-4 md:grid-cols-2 md:grid-rows-2 gap-1.5 md:gap-1">
            <Ma2KeyButton
              label="Update"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onTokenKey("Update")}
            />
            <Ma2KeyButton
              label="Esc"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() =>
                ctrl.onImmediateCommand(
                  "Esc",
                  "Lua 'gma.canbus.hardkey(54,true,false);gma.canbus.hardkey(54,false,false)'",
                )
              }
            />
            <Ma2KeyButton
              label="Oops"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onImmediateCommand("Oops", "Oops")}
            />
            <Ma2KeyButton
              label="Clear"
              variant="clear"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onImmediateCommand("Clear", "Clear")}
            />
          </div>

          <div className="grid md:h-[38%] grid-cols-3 grid-rows-2 gap-1.5 md:gap-1">
            <Ma2KeyButton
              label="Full"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onImmediateCommand("Full", "At Full")}
            />
            <Ma2KeyButton
              label="Highlt"
              active={activeToggles["highlight"]}
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() =>
                ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")
              }
            />
            <Ma2KeyButton
              label="Solo"
              active={activeToggles["solo"]}
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onImmediateCommand("Solo", "Solo", "solo")}
            />
            <Ma2KeyButton
              label="Prev"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onStepSelection?.(-1)}
            />
            <Ma2KeyButton
              label="Set"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onImmediateCommand("Set", "Set")}
            />
            <Ma2KeyButton
              label="Next"
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onStepSelection?.(1)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
