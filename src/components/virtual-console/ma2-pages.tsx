"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Ma2KeyButton,
  Ma2PanTiltPad,
  Ma2RotaryEncoder,
  type EncoderPrecision,
  type Ma2PageId,
} from "@/components/virtual-console/ma2-widgets";
import { formatEncoderValue } from "@/lib/encoder-command";
import type { ShowfileData } from "@/lib/showfile-store";

export interface Ma2ConsoleController {
  locked: boolean;
  maShift: boolean;
  onToggleMaShift: () => void;
  precision: EncoderPrecision;
  onChangePrecision: (p: EncoderPrecision) => void;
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
    fixtures: Record<string, { dim?: number; pan?: number; tilt?: number; color?: string }>;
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
}

const PRESET_ENCODER_ATTRS: Record<
  string,
  [EncoderSlotDef, EncoderSlotDef, EncoderSlotDef, EncoderSlotDef]
> = {
  DIMMER: [
    { display: "Dim", attr: "Dim" },
    { display: "Dim Fine", attr: "Dim", scale: 0.25 },
    { display: "Shutter", attr: "Shutter" },
    { display: "Effect", attr: "Effect" },
  ],
  POSITION: [
    { display: "Pan", attr: "Pan" },
    { display: "Tilt", attr: "Tilt" },
    { display: "Pan Fine", attr: "Pan", scale: 0.25 },
    { display: "Tilt Fine", attr: "Tilt", scale: 0.25 },
  ],
  GOBO: [
    { display: "Gobo1", attr: "Gobo1" },
    { display: "Gobo1 Pos", attr: "Gobo1_Pos" },
    { display: "Gobo2", attr: "Gobo2" },
    { display: "Gobo2 Pos", attr: "Gobo2_Pos" },
  ],
  COLOR: [
    { display: "Red", attr: "ColorRGB1" },
    { display: "Green", attr: "ColorRGB2" },
    { display: "Blue", attr: "ColorRGB3" },
    { display: "Color1", attr: "Color1" },
  ],
  BEAM: [
    { display: "Frost", attr: "Frost" },
    { display: "Prisma1", attr: "Prisma1" },
    { display: "Prisma1 Pos", attr: "Prisma1_Pos" },
    { display: "Prisma2", attr: "Prisma2" },
  ],
  FOCUS: [
    { display: "Zoom", attr: "Zoom" },
    { display: "Focus", attr: "Focus" },
    { display: "Zoom Fine", attr: "Zoom", scale: 0.25 },
    { display: "Focus Fine", attr: "Focus", scale: 0.25 },
  ],
  CONTROL: [
    { display: "PT Speed", attr: "PTSpeed" },
    { display: "Reset", attr: "Reset" },
    { display: "Lamp", attr: "LampControl" },
    { display: "PT Fine", attr: "PTSpeed", scale: 0.25 },
  ],
};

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
  dmx?: { dim?: number; pan?: number; tilt?: number; color?: string };
} {
  const key = ctrl.activeFixtureKey ?? ctrl.selectedFixtureKeys?.[0] ?? null;
  const dmx =
    key && ctrl.liveDmx?.active ? ctrl.liveDmx.fixtures[key] : undefined;
  return { key, dmx };
}

function getEncoderDisplayValue(
  attr: string,
  localVal: number | undefined,
  liveDmx: { dim?: number; pan?: number; tilt?: number; color?: string } | undefined,
): string {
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

export function Ma2EncoderPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, activeToggles, encoderValues, presetType, panTilt } = ctrl;
  const isPhonePortrait = useIsPhonePortrait();
  const isPhoneLandscape = useIsPhoneLandscape();
  const attrs = PRESET_ENCODER_ATTRS[presetType] ?? PRESET_ENCODER_ATTRS.DIMMER;
  const focusedLive = getFocusedLiveFixture(ctrl);

  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-2">
      {/* Top 7 PresetType Tabs */}
      <div
        className={`grid gap-1.5 md:gap-1 ${
          isPhoneLandscape
            ? "h-[34px] shrink-0 grid-cols-7"
            : "md:h-[11%] grid-cols-4 md:grid-cols-7"
        }`}
      >
        {PRESET_TYPES.map((tab) => (
          <Ma2KeyButton
            key={tab}
            label={tab}
            active={presetType === tab}
            locked={locked}
            className={isPhoneLandscape ? "min-h-0" : "min-h-[40px] md:min-h-0"}
            onPress={() => ctrl.onSelectPresetType(tab)}
          />
        ))}
      </div>

      {/* 4 Large Concentric Rotary Encoders */}
      <div
        className={`grid items-center justify-items-center gap-2 md:gap-3 px-1 md:px-4 ${
          isPhoneLandscape
            ? "flex-1 min-h-0 grid-cols-4 py-1"
            : "md:h-[46%] grid-cols-2 md:grid-cols-4 py-1"
        }`}
      >
        {[0, 1, 2, 3].map((idx) => {
          const slot = attrs[idx];
          const key = `enc-${idx + 1}`;
          const isPanSlot = presetType === "POSITION" && slot.attr === "Pan";
          const isTiltSlot = presetType === "POSITION" && slot.attr === "Tilt";
          const axisLocked =
            (isPanSlot && panTilt.panLocked) ||
            (isTiltSlot && panTilt.tiltLocked);
          const isFineSlot = Boolean(slot.scale && slot.scale < 1);
          const deltaNum = isFineSlot ? undefined : ctrl.attrOffsets?.[slot.attr];
          const valueLabel = axisLocked
            ? "LOCKED"
            : isFineSlot
              ? undefined
              : getEncoderDisplayValue(slot.attr, deltaNum, focusedLive.dmx);
          const invertSign =
            (isPanSlot && panTilt.panInverted) ||
            (isTiltSlot && panTilt.tiltInverted)
              ? -1
              : 1;
          return (
            <div
              key={key}
              className={`flex w-full items-center justify-center ${
                isPhoneLandscape ? "h-full max-h-[155px]" : "h-[145px] md:h-full"
              }`}
            >
              <Ma2RotaryEncoder
                key={`${key}-${ctrl.encoderResetNonce ?? 0}`}
                label={String(idx + 1)}
                subLabel={slot.display}
                valueLabel={valueLabel}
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
                    ? "h-full max-h-[155px] aspect-square"
                    : "h-full max-h-[240px]"
                }
                onStep={(d, next) =>
                  ctrl.onEncoderStep(
                    key,
                    `Encoder ${idx + 1} (${slot.display})`,
                    slot.attr,
                    d * (slot.scale ?? 1) * invertSign,
                    next,
                  )
                }
                onReset={() =>
                  ctrl.onEncoderReset?.(
                    key,
                    `Encoder ${idx + 1} (${slot.display})`,
                    slot.attr,
                  )
                }
              />
            </div>
          );
        })}
      </div>

      {/* Action Toolbar Row: balanced orphan-free rows on portrait phone */}
      {isPhonePortrait && !isPhoneLandscape ? (
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            <Ma2KeyButton label="Normal" active={ctrl.precision === "normal"} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onChangePrecision("normal")} />
            <Ma2KeyButton label="Fine" active={ctrl.precision === "fine"} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onChangePrecision("fine")} />
            <Ma2KeyButton label="Ultra" active={ctrl.precision === "ultra"} locked={locked} className="min-h-[40px]" onPress={() => ctrl.onChangePrecision("ultra")} />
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
          <div className="grid grid-cols-3 gap-1.5">
            <Ma2KeyButton label="Prev" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onStepSelection?.(-1)} />
            <Ma2KeyButton label="Set" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onImmediateCommand("Set", "Set")} />
            <Ma2KeyButton label="Next" locked={locked} className="min-h-[40px]" onPress={() => ctrl.onStepSelection?.(1)} />
          </div>
        </div>
      ) : (
        <div
          className={`grid gap-1 ${
            isPhoneLandscape
              ? "h-[34px] shrink-0 grid-cols-[repeat(6,1fr)_1.35fr_repeat(6,1fr)]"
              : "md:h-[11%] grid-cols-[repeat(6,1fr)_1.4fr_repeat(6,1fr)]"
          }`}
        >
          <Ma2KeyButton label="Normal" active={ctrl.precision === "normal"} locked={locked} className="min-h-0" onPress={() => ctrl.onChangePrecision("normal")} />
          <Ma2KeyButton label="Fine" active={ctrl.precision === "fine"} locked={locked} className="min-h-0" onPress={() => ctrl.onChangePrecision("fine")} />
          <Ma2KeyButton label="Ultra" active={ctrl.precision === "ultra"} locked={locked} className="min-h-0" onPress={() => ctrl.onChangePrecision("ultra")} />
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
          <Ma2KeyButton label="Set" locked={locked} className="min-h-0" onPress={() => ctrl.onImmediateCommand("Set", "Set")} />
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

  const renderPanTiltEncoders = (encClassName: string) => (
    <>
      <Ma2RotaryEncoder
        key={`pan-${ctrl.encoderResetNonce ?? 0}`}
        label="Pan"
        valueLabel={
          panTilt.panLocked
            ? "LOCKED"
            : getEncoderDisplayValue("Pan", ctrl.attrOffsets?.Pan, focusedLive.dmx)
        }
        value={encoderValues["pan"] ?? (panTilt.pan + 1) / 2}
        precision={ctrl.precision}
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
      <Ma2RotaryEncoder
        key={`tilt-${ctrl.encoderResetNonce ?? 0}`}
        label="Tilt"
        valueLabel={
          panTilt.tiltLocked
            ? "LOCKED"
            : getEncoderDisplayValue("Tilt", ctrl.attrOffsets?.Tilt, focusedLive.dmx)
        }
        value={encoderValues["tilt"] ?? (panTilt.tilt + 1) / 2}
        precision={ctrl.precision}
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
          {/* Top strip: [Norm | Fine | Ultra] · [Wheel | XY Pad] · [Align] */}
          <div className="grid h-[34px] shrink-0 grid-cols-[1.2fr_0.9fr_0.6fr] gap-1.5">
            <div className="grid grid-cols-3 gap-1">
              <Ma2KeyButton
                label="Norm"
                active={ctrl.precision === "normal"}
                locked={locked}
                onPress={() => ctrl.onChangePrecision("normal")}
                className="min-h-0 h-full"
              />
              <Ma2KeyButton
                label="Fine"
                active={ctrl.precision === "fine"}
                locked={locked}
                onPress={() => ctrl.onChangePrecision("fine")}
                className="min-h-0 h-full"
              />
              <Ma2KeyButton
                label="Ultra"
                active={ctrl.precision === "ultra"}
                locked={locked}
                onPress={() => ctrl.onChangePrecision("ultra")}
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
                  "w-full max-w-[205px] max-h-full aspect-square",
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
        {/* Top strip: [Norm | Fine | Ultra] · [Wheel | XY Pad] · [Align] */}
        <div className="grid h-[38px] shrink-0 grid-cols-[1.22fr_0.9fr_0.58fr] gap-1">
          <div className="grid grid-cols-3 gap-1">
            <Ma2KeyButton
              label="Norm"
              active={ctrl.precision === "normal"}
              locked={locked}
              onPress={() => ctrl.onChangePrecision("normal")}
              className="min-h-0 h-full"
            />
            <Ma2KeyButton
              label="Fine"
              active={ctrl.precision === "fine"}
              locked={locked}
              onPress={() => ctrl.onChangePrecision("fine")}
              className="min-h-0 h-full"
            />
            <Ma2KeyButton
              label="Ultra"
              active={ctrl.precision === "ultra"}
              locked={locked}
              onPress={() => ctrl.onChangePrecision("ultra")}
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
              <div className="grid w-full grid-cols-2 items-center justify-items-center gap-2.5">
                {renderPanTiltEncoders(
                  "w-full max-w-[185px] max-h-[205px]",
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
            active={ctrl.precision === "normal"}
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onChangePrecision("normal")}
          />
          <Ma2KeyButton
            label="Fine"
            active={ctrl.precision === "fine"}
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onChangePrecision("fine")}
          />
          <Ma2KeyButton
            label="Ultra"
            active={ctrl.precision === "ultra"}
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => ctrl.onChangePrecision("ultra")}
          />
        </div>

        <div className="grid grid-cols-2 items-center justify-items-center gap-3 md:gap-4 px-2 md:px-8">
          <Ma2RotaryEncoder
            key={`desktop-pan-${ctrl.encoderResetNonce ?? 0}`}
            label="Pan"
            valueLabel={
              panTilt.panLocked
                ? "LOCKED"
                : getEncoderDisplayValue("Pan", ctrl.attrOffsets?.Pan, focusedLive.dmx)
            }
            value={encoderValues["pan"] ?? (panTilt.pan + 1) / 2}
            precision={ctrl.precision}
            locked={locked || panTilt.panLocked}
            className="h-[140px] md:h-full max-h-[210px]"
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
          <Ma2RotaryEncoder
            key={`desktop-tilt-${ctrl.encoderResetNonce ?? 0}`}
            label="Tilt"
            valueLabel={
              panTilt.tiltLocked
                ? "LOCKED"
                : getEncoderDisplayValue("Tilt", ctrl.attrOffsets?.Tilt, focusedLive.dmx)
            }
            value={encoderValues["tilt"] ?? (panTilt.tilt + 1) / 2}
            precision={ctrl.precision}
            locked={locked || panTilt.tiltLocked}
            className="h-[140px] md:h-full max-h-[210px]"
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
