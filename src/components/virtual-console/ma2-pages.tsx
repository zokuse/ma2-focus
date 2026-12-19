"use client";

import { HelpCircle, Lock, LockOpen } from "lucide-react";
import {
  Ma2KeyButton,
  Ma2PanTiltPad,
  Ma2RotaryEncoder,
  Ma2VerticalFader,
  type EncoderPrecision,
  type ExecBankTheme,
  type Ma2PageId,
} from "@/components/virtual-console/ma2-widgets";
import type { ShowfileData } from "@/lib/showfile-store";

export interface Ma2ConsoleController {
  locked: boolean;
  onToggleLock: () => void;
  maShift: boolean;
  onToggleMaShift: () => void;
  precision: EncoderPrecision;
  onChangePrecision: (p: EncoderPrecision) => void;
  execTheme: ExecBankTheme;
  faderPage: number;
  buttonPage: number;
  channelPage: number;
  onChangeFaderPage: (delta: number) => void;
  onChangeButtonPage: (delta: number) => void;
  onChangeChannelPage: (delta: number) => void;
  presetType: string;
  onSelectPresetType: (preset: string) => void;
  activeToggles: Record<string, boolean>;
  faderValues: Record<string, number>;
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
  onTogglePanLock: () => void;
  onToggleTiltLock: () => void;
  onTogglePanInvert: () => void;
  onToggleTiltInvert: () => void;
  onFaderChange: (key: string, value: number) => void;
  onFaderCommit: (key: string, label: string, cmd: string, value: number) => void;
  onEncoderStep: (
    key: string,
    label: string,
    attrName: string,
    deltaNorm: number,
    nextVal: number,
  ) => void;
  onImmediateCommand: (
    name: string,
    cmd: string,
    toggleKey?: string,
  ) => void;
  onTokenKey: (token: string, label?: string) => void;
  onExecuteBuffer: () => void;
  onSelectPage: (page: Ma2PageId) => void;
  showfile?: ShowfileData;
  selectedFixtureIds?: number[];
}

const PRESET_TYPES = [
  "DIMMER",
  "POSITION",
  "GOBO",
  "COLOR",
  "BEAM",
  "FOCUS",
  "CONTROL",
  "SHAPERS",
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
    { display: "Dim2", attr: "Dim2" },
    { display: "Shutter", attr: "Shutter" },
    { display: "Strobe", attr: "Strobe" },
  ],
  POSITION: [
    { display: "Pan", attr: "Pan" },
    { display: "Tilt", attr: "Tilt" },
    { display: "Pan Fine", attr: "Pan", scale: 0.25 },
    { display: "Tilt Fine", attr: "Tilt", scale: 0.25 },
  ],
  GOBO: [
    { display: "Gobo1", attr: "Gobo1" },
    { display: "Gobo1Pos", attr: "Gobo1Pos" },
    { display: "Gobo2", attr: "Gobo2" },
    { display: "Gobo2Pos", attr: "Gobo2Pos" },
  ],
  COLOR: [
    { display: "ColorRGB1", attr: "ColorRGB1" },
    { display: "ColorRGB2", attr: "ColorRGB2" },
    { display: "ColorRGB3", attr: "ColorRGB3" },
    { display: "CTO", attr: "CTO" },
  ],
  BEAM: [
    { display: "Iris", attr: "Iris" },
    { display: "Frost", attr: "Frost" },
    { display: "Prism1", attr: "Prism1" },
    { display: "Prism1Pos", attr: "Prism1Pos" },
  ],
  FOCUS: [
    { display: "Zoom", attr: "Zoom" },
    { display: "Focus", attr: "Focus" },
    { display: "Zoom Fine", attr: "Zoom", scale: 0.25 },
    { display: "Focus Fine", attr: "Focus", scale: 0.25 },
  ],
  CONTROL: [
    { display: "Control", attr: "Control" },
    { display: "Reset", attr: "Reset" },
    { display: "Lamp", attr: "Lamp" },
    { display: "Speed", attr: "Speed" },
  ],
  SHAPERS: [
    { display: "Blade1A", attr: "Blade1A" },
    { display: "Blade1B", attr: "Blade1B" },
    { display: "Blade2A", attr: "Blade2A" },
    { display: "Blade2B", attr: "Blade2B" },
  ],
};

export function Ma2MainPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, activeToggles, faderValues, encoderValues } = ctrl;
  const spd1 = faderValues["spd-1"] ?? 0.3;
  const spd2 = faderValues["spd-2"] ?? 0.3;
  const gm = faderValues["grand-master"] ?? 1;

  return (
    <div className="grid h-full grid-cols-[12%_9%_1fr] gap-1.5">
      {/* FAR LEFT COLUMN: Page +/- | Spd 01 & 02 | Pause / Go- / Go+ */}
      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-2 grid-rows-3 gap-1 h-[28%]">
          <Ma2KeyButton
            label="Fdpg-"
            locked={locked}
            onPress={() => ctrl.onChangeFaderPage(-1)}
          />
          <Ma2KeyButton
            label="Fdpg+"
            locked={locked}
            onPress={() => ctrl.onChangeFaderPage(1)}
          />
          <Ma2KeyButton
            label="Bnpg-"
            locked={locked}
            onPress={() => ctrl.onChangeButtonPage(-1)}
          />
          <Ma2KeyButton
            label="Bnpg+"
            locked={locked}
            onPress={() => ctrl.onChangeButtonPage(1)}
          />
          <Ma2KeyButton
            label="Chpg-"
            locked={locked}
            onPress={() => ctrl.onChangeChannelPage(-1)}
          />
          <Ma2KeyButton
            label="Chpg+"
            locked={locked}
            onPress={() => ctrl.onChangeChannelPage(1)}
          />
        </div>

        <div className="grid flex-1 grid-cols-2 gap-1">
          <Ma2VerticalFader
            label="Spd 01"
            value={spd1}
            locked={locked}
            onChange={(v) => ctrl.onFaderChange("spd-1", v)}
            onCommit={(v) =>
              ctrl.onFaderCommit(
                "spd-1",
                "Spd 01",
                `SpecialMaster 3.1 At ${Math.round(v * 100)}`,
                v,
              )
            }
          />
          <Ma2VerticalFader
            label="Spd 02"
            value={spd2}
            locked={locked}
            onChange={(v) => ctrl.onFaderChange("spd-2", v)}
            onCommit={(v) =>
              ctrl.onFaderCommit(
                "spd-2",
                "Spd 02",
                `SpecialMaster 3.2 At ${Math.round(v * 100)}`,
                v,
              )
            }
          />
        </div>

        <div className="grid grid-rows-3 gap-1 h-[27%]">
          <Ma2KeyButton
            label="Pause"
            locked={locked}
            onPress={() =>
              ctrl.onImmediateCommand("Master Pause", "DefGoPause")
            }
          />
          <Ma2KeyButton
            label="Go -"
            locked={locked}
            onPress={() =>
              ctrl.onImmediateCommand("Master Go-", "DefGoBack")
            }
          />
          <Ma2KeyButton
            label="Go +"
            locked={locked}
            onPress={() =>
              ctrl.onImmediateCommand("Master Go+", "DefGoForward")
            }
          />
        </div>
      </div>

      {/* SECOND COLUMN: ⊙ | Olive Menu Stack | User 1 | User 2 | List */}
      <div className="flex flex-col gap-1">
        <Ma2KeyButton
          label="⊙"
          variant="dark"
          locked={locked}
          onPress={() => ctrl.onSelectPage("layout-view")}
          className="h-[9%]"
          title="Buka Layout View"
        />
        <div className="grid flex-1 grid-rows-6 gap-1">
          <Ma2KeyButton
            label="V Keys"
            variant="olive"
            active={activeToggles["vkeys"]}
            locked={locked}
            onPress={() => ctrl.onSelectPage("actions-buttons")}
          />
          <Ma2KeyButton
            label="MA Tricks"
            variant="olive"
            locked={locked}
            onPress={() => ctrl.onTokenKey("MAtricks", "MA Tricks")}
          />
          <Ma2KeyButton
            label="FX"
            variant="olive"
            locked={locked}
            onPress={() => ctrl.onTokenKey("Effect", "FX")}
          />
          <Ma2KeyButton
            label="Macros"
            variant="olive"
            locked={locked}
            onPress={() => ctrl.onSelectPage("pos-presets")}
          />
          <Ma2KeyButton
            label="Groups"
            variant="olive"
            locked={locked}
            onPress={() => ctrl.onSelectPage("layout-view")}
          />
          <Ma2KeyButton
            label="X Keys"
            variant="olive"
            locked={locked}
            onPress={() => ctrl.onSelectPage("actions-buttons")}
          />
        </div>
        <div className="grid grid-rows-3 gap-1 h-[27%]">
          <Ma2KeyButton
            label="User 1"
            locked={locked}
            onPress={() => ctrl.onTokenKey("Macro", "User 1")}
          />
          <Ma2KeyButton
            label="User 2"
            locked={locked}
            onPress={() => ctrl.onTokenKey("ViewButton", "User 2")}
          />
          <Ma2KeyButton
            label="List"
            locked={locked}
            onPress={() =>
              ctrl.onImmediateCommand("List", "List Executor 1 Thru 15")
            }
          />
        </div>
      </div>

      {/* MAIN CENTER + RIGHT CONSOLE BODY */}
      <div className="flex flex-col gap-1.5">
        {/* TOP UTILITY BAR */}
        <div className="grid h-[9%] grid-cols-[repeat(3,1fr)_0.15fr_repeat(3,1fr)_0.15fr_repeat(3,1fr)_0.15fr_0.95fr] gap-1">
          <Ma2KeyButton
            label="Blind"
            active={activeToggles["blind"]}
            locked={locked}
            onPress={() => ctrl.onImmediateCommand("Blind", "Blind", "blind")}
          />
          <Ma2KeyButton
            label="Freeze"
            active={activeToggles["freeze"]}
            locked={locked}
            onPress={() => ctrl.onImmediateCommand("Freeze", "Freeze", "freeze")}
          />
          <Ma2KeyButton
            label="Prvw"
            active={activeToggles["prvw"]}
            locked={locked}
            onPress={() =>
              ctrl.onImmediateCommand(
                "Preview",
                activeToggles["prvw"] ? "PreviewEdit Off" : "PreviewEdit On",
                "prvw",
              )
            }
          />
          <div />
          <Ma2KeyButton
            label="Assign"
            locked={locked}
            onPress={() => ctrl.onTokenKey("Assign")}
          />
          <Ma2KeyButton
            label="Align"
            locked={locked}
            onPress={() => ctrl.onImmediateCommand("Align", "Align")}
          />
          <Ma2KeyButton
            label="Help"
            locked={locked}
            onPress={() => ctrl.onTokenKey("Help")}
          />
          <div />
          <Ma2KeyButton
            label="Tools"
            locked={locked}
            onPress={() => ctrl.onTokenKey("Tools")}
          />
          <Ma2KeyButton
            label="Setup"
            locked={locked}
            onPress={() =>
              ctrl.onImmediateCommand("Info Session", "ListVar")
            }
            title="Cek variabel sesi MA2 (Setup di console memblokir Telnet)"
          />
          <Ma2KeyButton
            label="Backup"
            locked={locked}
            onPress={() => ctrl.onImmediateCommand("SaveShow", "SaveShow")}
          />
          <div />
          <Ma2KeyButton
            label="LOCK"
            variant="red"
            active={locked}
            onPress={ctrl.onToggleLock}
            title={locked ? "Buka Kunci Konsol" : "Kunci Permukaan Konsol"}
          >
            <span className="text-[clamp(8px,0.9vw,12px)] font-semibold">
              {locked ? "LOCKED" : "LOCK"}
            </span>
            {locked ? (
              <Lock className="mt-0.5 size-3.5" />
            ) : (
              <LockOpen className="mt-0.5 size-3.5" />
            )}
          </Ma2KeyButton>
        </div>

        {/* MIDDLE SECTION: MATRIX (Left/Center) + DIM ROTARY (Right) */}
        <div className="grid h-[42%] grid-cols-[1fr_27%] gap-1.5">
          {/* Left + Center Command Matrix */}
          <div className="grid grid-cols-[3fr_0.15fr_3fr_0.15fr_1fr] gap-1">
            {/* Fix/Select/Off .. Go-/Pause/Go+ */}
            <div className="grid grid-cols-3 grid-rows-4 gap-1">
              <Ma2KeyButton
                label="Fix"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Fix")}
              />
              <Ma2KeyButton
                label="Select"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Select")}
              />
              <Ma2KeyButton
                label="Off"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Off")}
              />
              <Ma2KeyButton
                label="Temp"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Temp")}
              />
              <Ma2KeyButton
                label="Top"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Top")}
              />
              <Ma2KeyButton
                label="On"
                locked={locked}
                onPress={() => ctrl.onTokenKey("On")}
              />
              <Ma2KeyButton
                label="<<<"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand("<<<", "<<<")}
              />
              <Ma2KeyButton
                label="Learn"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Learn")}
              />
              <Ma2KeyButton
                label=">>>"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand(">>>", ">>>")}
              />
              <Ma2KeyButton
                label="Go -"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand("Go -", "GoBack")}
              />
              <Ma2KeyButton
                label="Pause"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand("Pause", "Pause")}
              />
              <Ma2KeyButton
                label="Go +"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand("Go +", "Go")}
              />
            </div>

            <div />

            {/* View/Effect/Goto .. Chan/Fixture/Group */}
            <div className="grid grid-cols-3 grid-rows-4 gap-1">
              <Ma2KeyButton
                label="View"
                locked={locked}
                onPress={() => ctrl.onTokenKey("View")}
              />
              <Ma2KeyButton
                label="Effect"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Effect")}
              />
              <Ma2KeyButton
                label="Goto"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Goto")}
              />
              <Ma2KeyButton
                label="Page"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Page")}
              />
              <Ma2KeyButton
                label="Macro"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Macro")}
              />
              <Ma2KeyButton
                label="Preset"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Preset")}
              />
              <Ma2KeyButton
                label="Sequ"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Sequence", "Sequ")}
              />
              <Ma2KeyButton
                label="Cue"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Cue")}
              />
              <Ma2KeyButton
                label="Exec"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Executor", "Exec")}
              />
              <Ma2KeyButton
                label="Chan"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Channel", "Chan")}
              />
              <Ma2KeyButton
                label="Fixture"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Fixture")}
              />
              <Ma2KeyButton
                label="Group"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Group")}
              />
            </div>

            <div />

            {/* Delete / Copy / Move */}
            <div className="grid grid-rows-4 gap-1">
              <Ma2KeyButton
                label="Delete"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Delete")}
              />
              <Ma2KeyButton
                label="Copy"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Copy")}
              />
              <Ma2KeyButton
                label="Move"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Move")}
              />
              <div />
            </div>
          </div>

          {/* Right: Giant DIM Encoder + MA2 Badge & B.O */}
          <div className="flex flex-col items-center justify-between gap-1">
            <div className="flex flex-1 w-full items-center justify-center p-0.5">
              <Ma2RotaryEncoder
                label="DIM"
                subLabel={
                  ctrl.attrOffsets?.Dim !== undefined &&
                  Math.abs(ctrl.attrOffsets.Dim) >= 0.1
                    ? `${ctrl.attrOffsets.Dim > 0 ? "+" : ""}${ctrl.attrOffsets.Dim.toFixed(1)}`
                    : undefined
                }
                value={encoderValues["dim"] ?? 0.5}
                precision={ctrl.precision}
                locked={locked}
                className="h-full max-h-[175px]"
                onStep={(d, next) =>
                  ctrl.onEncoderStep("dim", "DIM", "Dim", d, next)
                }
              />
            </div>
            <div className="grid w-full grid-cols-[1fr_25%] items-center gap-1.5">
              <div className="flex items-center justify-center gap-2">
                <div className="text-center leading-none">
                  <div className="text-[clamp(15px,2vw,26px)] font-light tracking-wider text-[#f59e0b]">
                    MA2
                  </div>
                  <div className="mt-0.5 text-[7px] tracking-widest text-neutral-400">
                    VIRTUAL CONSOLE
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => ctrl.onSelectPage("encoder")}
                  title="Buka halaman Encoder"
                  className="rounded-full text-neutral-400 hover:text-amber-300"
                >
                  <HelpCircle className="size-4" />
                </button>
              </div>
              <Ma2KeyButton
                label="B.O"
                active={activeToggles["blackout"]}
                locked={locked}
                onPress={() =>
                  ctrl.onImmediateCommand("Blackout", "Blackout", "blackout")
                }
                className="h-9 w-full"
              />
            </div>
          </div>
        </div>

        {/* LOWER SECTION: Time/Store | Numpad + Please | Full/D-Pad | GrandMaster Fader */}
        <div className="grid flex-1 grid-cols-[19%_43%_1fr] gap-1.5">
          {/* Time/Esc, Edit/Oops, Update/Clear + Store */}
          <div className="flex flex-col gap-1">
            <div className="grid flex-1 grid-cols-2 grid-rows-3 gap-1">
              <Ma2KeyButton
                label="Time"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Time")}
              />
              <Ma2KeyButton
                label="Esc"
                locked={locked}
                onPress={() =>
                  ctrl.onImmediateCommand(
                    "Esc",
                    "Lua 'gma.canbus.hardkey(54,true,false);gma.canbus.hardkey(54,false,false)'",
                  )
                }
              />
              <Ma2KeyButton
                label="Edit"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Edit")}
              />
              <Ma2KeyButton
                label="Oops"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand("Oops", "Oops")}
              />
              <Ma2KeyButton
                label="Update"
                locked={locked}
                onPress={() => ctrl.onTokenKey("Update")}
              />
              <Ma2KeyButton
                label="Clear"
                locked={locked}
                onPress={() => ctrl.onImmediateCommand("Clear", "Clear")}
              />
            </div>
            <Ma2KeyButton
              label="Store"
              variant="olive"
              locked={locked}
              onPress={() => ctrl.onTokenKey("Store")}
              className="h-[22%]"
            />
          </div>

          {/* Numpad 7..At + MA & Please */}
          <div className="flex flex-col gap-1">
            <div className="grid flex-1 grid-cols-4 grid-rows-4 gap-1">
              <Ma2KeyButton label="7" locked={locked} onPress={() => ctrl.onTokenKey("7")} />
              <Ma2KeyButton label="8" locked={locked} onPress={() => ctrl.onTokenKey("8")} />
              <Ma2KeyButton label="9" locked={locked} onPress={() => ctrl.onTokenKey("9")} />
              <Ma2KeyButton label="+" locked={locked} onPress={() => ctrl.onTokenKey("+")} />

              <Ma2KeyButton label="4" locked={locked} onPress={() => ctrl.onTokenKey("4")} />
              <Ma2KeyButton label="5" locked={locked} onPress={() => ctrl.onTokenKey("5")} />
              <Ma2KeyButton label="6" locked={locked} onPress={() => ctrl.onTokenKey("6")} />
              <Ma2KeyButton label="Thru" locked={locked} onPress={() => ctrl.onTokenKey("Thru")} />

              <Ma2KeyButton label="1" locked={locked} onPress={() => ctrl.onTokenKey("1")} />
              <Ma2KeyButton label="2" locked={locked} onPress={() => ctrl.onTokenKey("2")} />
              <Ma2KeyButton label="3" locked={locked} onPress={() => ctrl.onTokenKey("3")} />
              <Ma2KeyButton label="-" locked={locked} onPress={() => ctrl.onTokenKey("-")} />

              <Ma2KeyButton label="0" locked={locked} onPress={() => ctrl.onTokenKey("0")} />
              <Ma2KeyButton label="." locked={locked} onPress={() => ctrl.onTokenKey(".")} />
              <Ma2KeyButton label="If" locked={locked} onPress={() => ctrl.onTokenKey("If")} />
              <Ma2KeyButton label="At" locked={locked} onPress={() => ctrl.onTokenKey("At")} />
            </div>

            <div className="grid h-[22%] grid-cols-[1fr_1fr_2fr] gap-1">
              <Ma2KeyButton
                label="M A"
                active={ctrl.maShift}
                locked={locked}
                onPress={ctrl.onToggleMaShift}
                className="font-bold"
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
                onPress={ctrl.onExecuteBuffer}
              />
            </div>
          </div>

          {/* Right block below DIM/MA2/B.O: Full/Highlt/Solo + D-Pad | GM Fader aligned under B.O */}
          <div className="grid grid-cols-[1fr_25%] gap-1.5">
            <div className="flex flex-col gap-1.5">
              <div className="grid h-[22%] grid-cols-3 gap-1">
                <Ma2KeyButton
                  label="Full"
                  locked={locked}
                  onPress={() => ctrl.onImmediateCommand("Full", "At Full")}
                />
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
              </div>

              <div className="grid flex-1 grid-cols-3 grid-rows-3 gap-1 pt-1">
                <div />
                <Ma2KeyButton
                  label="Up"
                  locked={locked}
                  onPress={() => ctrl.onImmediateCommand("Up", "Up")}
                />
                <div />

                <Ma2KeyButton
                  label="Prev"
                  locked={locked}
                  onPress={() => ctrl.onImmediateCommand("Prev", "Previous")}
                />
                <Ma2KeyButton
                  label="Set"
                  locked={locked}
                  onPress={() => ctrl.onImmediateCommand("Set", "Set")}
                />
                <Ma2KeyButton
                  label="Next"
                  locked={locked}
                  onPress={() => ctrl.onImmediateCommand("Next", "Next")}
                />

                <div />
                <Ma2KeyButton
                  label="Down"
                  locked={locked}
                  onPress={() => ctrl.onImmediateCommand("Down", "Down")}
                />
                <div />
              </div>
            </div>

            {/* Grand Master Tall Vertical Fader directly under B.O */}
            <Ma2VerticalFader
              label="GM"
              value={gm}
              showLabel={false}
              locked={locked}
              onChange={(v) => ctrl.onFaderChange("grand-master", v)}
              onCommit={(v) =>
                ctrl.onFaderCommit(
                  "grand-master",
                  "Grand Master",
                  `SpecialMaster 2.1 At ${Math.round(v * 100)}`,
                  v,
                )
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function Ma2EncoderPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, activeToggles, encoderValues, presetType, panTilt } = ctrl;
  const attrs = PRESET_ENCODER_ATTRS[presetType] ?? PRESET_ENCODER_ATTRS.DIMMER;

  return (
    <div className="flex h-full flex-col gap-2">
      {/* Top 8 PresetType Tabs (4x2 on HP, 8x1 on iPad/Desktop) */}
      <div className="grid md:h-[10%] grid-cols-4 md:grid-cols-8 gap-1.5 md:gap-1">
        {PRESET_TYPES.map((tab) => (
          <Ma2KeyButton
            key={tab}
            label={tab}
            active={presetType === tab}
            locked={locked}
            className="min-h-[40px] md:min-h-0"
            onPress={() => ctrl.onSelectPresetType(tab)}
          />
        ))}
      </div>

      {/* 4 Giant Rotary Encoders 1..4 */}
      <div className="grid md:h-[38%] grid-cols-2 md:grid-cols-4 items-center gap-3 px-2 md:px-4 py-1">
        {[0, 1, 2, 3].map((idx) => {
          const slot = attrs[idx];
          const key = `enc-${idx + 1}`;
          const offsetVal = ctrl.attrOffsets?.[slot.attr];
          const readout =
            offsetVal !== undefined && Math.abs(offsetVal) >= 0.1
              ? `${slot.display} (${offsetVal > 0 ? "+" : ""}${offsetVal.toFixed(1)})`
              : slot.display;
          return (
            <div key={key} className="flex h-[135px] md:h-full items-center justify-center">
              <Ma2RotaryEncoder
                label={String(idx + 1)}
                subLabel={readout}
                value={encoderValues[key] ?? 0.5}
                precision={ctrl.precision}
                locked={locked}
                className="h-full max-h-[210px]"
                onStep={(d, next) =>
                  ctrl.onEncoderStep(
                    key,
                    `Encoder ${idx + 1} (${slot.display})`,
                    slot.attr,
                    d * (slot.scale ?? 1),
                    next,
                  )
                }
              />
            </div>
          );
        })}
      </div>

      {/* Middle Action Toolbar Row */}
      <div className="grid md:h-[10%] grid-cols-4 sm:grid-cols-7 md:grid-cols-[repeat(6,1fr)_1.4fr_repeat(6,1fr)] gap-1.5 md:gap-1">
        <Ma2KeyButton
          label="Normal"
          active={ctrl.precision === "normal"}
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onChangePrecision("normal")}
        />
        <Ma2KeyButton
          label="Fine"
          active={ctrl.precision === "fine"}
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onChangePrecision("fine")}
        />
        <Ma2KeyButton
          label="Ultra"
          active={ctrl.precision === "ultra"}
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onChangePrecision("ultra")}
        />
        <Ma2KeyButton
          label="Esc"
          locked={locked}
          className="min-h-[40px] md:min-h-0"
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
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Oops", "Oops")}
        />
        <Ma2KeyButton
          label="Clear"
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Clear", "Clear")}
        />
        <Ma2KeyButton
          label="Store"
          variant="olive"
          locked={locked}
          className="min-h-[40px] md:min-h-0 col-span-2 sm:col-span-1"
          onPress={() => ctrl.onSelectPage("pos-presets")}
        />
        <Ma2KeyButton
          label="Full"
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Full", "At Full")}
        />
        <Ma2KeyButton
          label="Highlt"
          active={activeToggles["highlight"]}
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() =>
            ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")
          }
        />
        <Ma2KeyButton
          label="Solo"
          active={activeToggles["solo"]}
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Solo", "Solo", "solo")}
        />
        <Ma2KeyButton
          label="Prev"
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Prev", "Previous")}
        />
        <Ma2KeyButton
          label="Set"
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Set", "Set")}
        />
        <Ma2KeyButton
          label="Next"
          locked={locked}
          className="min-h-[40px] md:min-h-0"
          onPress={() => ctrl.onImmediateCommand("Next", "Next")}
        />
      </div>

      {/* Bottom 3 Panels: Blue Groups | XY Pan-Tilt Pad | Position Presets */}
      <div className="grid flex-1 grid-cols-1 md:grid-cols-[1.2fr_0.95fr_1.2fr] gap-2">
        <div className="grid grid-cols-4 md:grid-cols-5 md:grid-rows-4 gap-1.5 md:gap-1">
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
                active={activeToggles[`group-${num}`]}
                locked={locked}
                className={`min-h-[46px] md:min-h-0 ${!grp ? "opacity-55" : ""}`}
                onPress={() =>
                  ctrl.onImmediateCommand(`Group ${num} (${grpName})`, `Group ${num}`)
                }
              />
            );
          })}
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
          className="min-h-[220px] md:min-h-0 order-first md:order-none"
          onTogglePanLock={ctrl.onTogglePanLock}
          onToggleTiltLock={ctrl.onToggleTiltLock}
          onTogglePanInvert={ctrl.onTogglePanInvert}
          onToggleTiltInvert={ctrl.onToggleTiltInvert}
          onMove={ctrl.onPanTiltMove}
          onRelativeDelta={ctrl.onPanTiltDelta}
          onReset={ctrl.onPanTiltReset}
        />

        <div className="grid grid-cols-4 md:grid-cols-5 md:grid-rows-4 gap-1.5 md:gap-1">
          {Array.from({ length: 20 }, (_, i) => {
            const pre = ctrl.showfile?.positionPresets[i];
            const num = pre?.id ?? i + 1;
            const padded = String(num).padStart(2, "0");
            const preName = pre?.occupied ? pre.name : pre?.name || "Empty";
            return (
              <Ma2KeyButton
                key={num}
                label={preName}
                subLabel={`2.${padded}`}
                variant={pre?.occupied ? "olive" : "dark"}
                locked={locked}
                className={`min-h-[46px] md:min-h-0 ${!pre?.occupied ? "opacity-55" : ""}`}
                onPress={() =>
                  ctrl.onImmediateCommand(
                    `Pos 2.${padded} (${preName})`,
                    `At Preset 2.${num}`,
                  )
                }
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Ma2ExecFadersPage({
  ctrl,
  startExec,
}: {
  ctrl: Ma2ConsoleController;
  startExec: 1 | 16;
}) {
  const { locked, execTheme, faderValues, faderPage } = ctrl;
  const targetPage = execTheme === "fixed" ? 20 : faderPage;
  const keyVariant = execTheme === "fixed" ? "blue" : "dark";
  const banks = [0, 5, 10];

  return (
    <div className="flex md:grid h-full md:grid-cols-3 gap-3 md:gap-2 overflow-x-auto md:overflow-visible pb-2 md:pb-0">
      {banks.map((bankOffset) => {
        const nums = Array.from(
          { length: 5 },
          (_, i) => startExec + bankOffset + i,
        );
        return (
          <div key={bankOffset} className="min-w-[330px] md:min-w-0 flex-1 flex flex-col gap-1.5">
            {/* Top 2 button rows per bank */}
            <div className="grid md:h-[18%] grid-cols-5 grid-rows-2 gap-1.5 md:gap-1">
              {nums.map((n) => (
                <Ma2KeyButton
                  key={`top1-${n}`}
                  label={String(n)}
                  variant={keyVariant}
                  locked={locked}
                  className="min-h-[42px] md:min-h-0"
                  onPress={() =>
                    ctrl.onImmediateCommand(
                      `Flash On Exec ${targetPage}.${n}`,
                      `Flash On Executor ${targetPage}.${n}`,
                    )
                  }
                  onRelease={() =>
                    ctrl.onImmediateCommand(
                      `Flash Off Exec ${targetPage}.${n}`,
                      `Flash Off Executor ${targetPage}.${n}`,
                    )
                  }
                />
              ))}
              {nums.map((n) => (
                <Ma2KeyButton
                  key={`top2-${n}`}
                  label={String(n)}
                  variant={keyVariant}
                  locked={locked}
                  className="min-h-[42px] md:min-h-0"
                  onPress={() =>
                    ctrl.onImmediateCommand(
                      `Toggle Exec ${targetPage}.${n}`,
                      `Toggle Executor ${targetPage}.${n}`,
                    )
                  }
                />
              ))}
            </div>

            {/* 5 Vertical Faders inside framed bank container */}
            <div
              className={`grid min-h-[240px] md:min-h-0 flex-1 grid-cols-5 gap-2 md:gap-1.5 rounded-[5px] border p-1.5 md:p-1 ${
                execTheme === "fixed" ? "border-[#1d4ed8]" : "border-[#9A6414]"
              }`}
            >
              {nums.map((n) => {
                const key = `exec-${targetPage}-${n}`;
                const val = faderValues[key] ?? (0.3 + ((n % 5) * 0.1));
                return (
                  <Ma2VerticalFader
                    key={key}
                    label={String(n)}
                    value={val}
                    theme={execTheme}
                    showLabel={false}
                    locked={locked}
                    onChange={(v) => ctrl.onFaderChange(key, v)}
                    onCommit={(v) =>
                      ctrl.onFaderCommit(
                        key,
                        `Exec ${targetPage}.${n}`,
                        `Executor ${targetPage}.${n} At ${Math.round(v * 100)}`,
                        v,
                      )
                    }
                  />
                );
              })}
            </div>

            {/* Bottom 2 button rows: Exec n and Button Exec 100+n */}
            <div className="grid md:h-[18%] grid-cols-5 grid-rows-2 gap-1.5 md:gap-1">
              {nums.map((n) => (
                <Ma2KeyButton
                  key={`bot1-${n}`}
                  label={String(n)}
                  variant={keyVariant}
                  locked={locked}
                  className="min-h-[42px] md:min-h-0"
                  onPress={() =>
                    ctrl.onImmediateCommand(
                      `Go Exec ${targetPage}.${n}`,
                      `Go Executor ${targetPage}.${n}`,
                    )
                  }
                />
              ))}
              {nums.map((n) => {
                const btnNum = 100 + n;
                return (
                  <Ma2KeyButton
                    key={`bot2-${btnNum}`}
                    label={String(btnNum)}
                    variant={keyVariant}
                    locked={locked}
                    className="min-h-[42px] md:min-h-0"
                    onPress={() =>
                      ctrl.onImmediateCommand(
                        `Exec ${targetPage}.${btnNum}`,
                        `Go Executor ${targetPage}.${btnNum}`,
                      )
                    }
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Ma2ActionsButtonsPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, execTheme, buttonPage } = ctrl;
  const targetPage = execTheme === "fixed" ? 20 : buttonPage;
  const keyVariant = execTheme === "fixed" ? "blue" : "dark";
  const banks = [0, 5, 10];
  const rowOffsets = [101, 116, 131, 146, 161, 176];

  return (
    <div className="flex h-full flex-col gap-2">
      {/* 3 banks x 5 cols x 6 rows = 90 Action Buttons (scrollable horizontally on HP) */}
      <div className="flex md:grid flex-1 md:grid-cols-3 gap-3 md:gap-2 overflow-x-auto md:overflow-visible pb-1 md:pb-0">
        {banks.map((bankOffset) => (
          <div key={bankOffset} className="min-w-[320px] md:min-w-0 flex-1 grid grid-cols-5 grid-rows-6 gap-1.5 md:gap-1">
            {rowOffsets.flatMap((rowStart) =>
              Array.from({ length: 5 }, (_, c) => {
                const execNum = rowStart + bankOffset + c;
                return (
                  <Ma2KeyButton
                    key={execNum}
                    label={String(execNum)}
                    variant={keyVariant}
                    locked={locked}
                    className="min-h-[44px] md:min-h-0"
                    onPress={() =>
                      ctrl.onImmediateCommand(
                        `Exec ${targetPage}.${execNum}`,
                        `Go Executor ${targetPage}.${execNum}`,
                      )
                    }
                  />
                );
              }),
            )}
          </div>
        ))}
      </div>

      {/* Bottom 2 programming rows */}
      <div className="grid md:h-[18%] grid-cols-4 sm:grid-cols-6 md:grid-cols-[repeat(3,0.9fr)_1.2fr_1.4fr_repeat(7,1fr)] gap-1.5 md:gap-1">
        {/* Col 1-3: Page+/- */}
        <Ma2KeyButton label="Bnpg+" locked={locked} onPress={() => ctrl.onChangeButtonPage(1)} />
        <Ma2KeyButton label="Fdpg+" locked={locked} onPress={() => ctrl.onChangeFaderPage(1)} />
        <Ma2KeyButton label="Chpg+" locked={locked} onPress={() => ctrl.onChangeChannelPage(1)} />
        <Ma2KeyButton label="Go -" locked={locked} onPress={() => ctrl.onImmediateCommand("Go -", "GoBack")} />
        <Ma2KeyButton label="Store" variant="olive" locked={locked} onPress={() => ctrl.onTokenKey("Store")} />
        <Ma2KeyButton label="Oops" locked={locked} onPress={() => ctrl.onImmediateCommand("Oops", "Oops")} />
        <Ma2KeyButton label="Edit" locked={locked} onPress={() => ctrl.onTokenKey("Edit")} />
        <Ma2KeyButton label="At" locked={locked} onPress={() => ctrl.onTokenKey("At")} />
        <Ma2KeyButton label="Assign" locked={locked} onPress={() => ctrl.onTokenKey("Assign")} />
        <Ma2KeyButton label="Delete" locked={locked} onPress={() => ctrl.onTokenKey("Delete")} />
        <Ma2KeyButton label="Copy" locked={locked} onPress={() => ctrl.onTokenKey("Copy")} />
        <Ma2KeyButton label="Move" locked={locked} onPress={() => ctrl.onTokenKey("Move")} />

        <Ma2KeyButton label="Bnpg-" locked={locked} onPress={() => ctrl.onChangeButtonPage(-1)} />
        <Ma2KeyButton label="Fdpg-" locked={locked} onPress={() => ctrl.onChangeFaderPage(-1)} />
        <Ma2KeyButton label="Chpg-" locked={locked} onPress={() => ctrl.onChangeChannelPage(-1)} />
        <Ma2KeyButton label="Go +" locked={locked} onPress={() => ctrl.onImmediateCommand("Go +", "Go")} />
        <Ma2KeyButton label="Please" locked={locked} onPress={ctrl.onExecuteBuffer} />
        <Ma2KeyButton label="Clear" locked={locked} onPress={() => ctrl.onImmediateCommand("Clear", "Clear")} />
        <Ma2KeyButton label="Update" locked={locked} onPress={() => ctrl.onTokenKey("Update")} />
        <Ma2KeyButton
          label="Esc"
          locked={locked}
          onPress={() =>
            ctrl.onImmediateCommand(
              "Esc",
              "Lua 'gma.canbus.hardkey(54,true,false);gma.canbus.hardkey(54,false,false)'",
            )
          }
        />
        <Ma2KeyButton label="Select" locked={locked} onPress={() => ctrl.onTokenKey("Select")} />
        <Ma2KeyButton label="Pause" locked={locked} onPress={() => ctrl.onImmediateCommand("Pause", "Pause")} />
        <Ma2KeyButton label="On" locked={locked} onPress={() => ctrl.onTokenKey("On")} />
        <Ma2KeyButton label="Off" locked={locked} onPress={() => ctrl.onTokenKey("Off")} />
      </div>
    </div>
  );
}

export function Ma2PosMakerPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, activeToggles, encoderValues, panTilt } = ctrl;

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
            label="Pan"
            subLabel={
              ctrl.attrOffsets?.Pan !== undefined &&
              Math.abs(ctrl.attrOffsets.Pan) >= 0.1
                ? `${ctrl.attrOffsets.Pan > 0 ? "+" : ""}${ctrl.attrOffsets.Pan.toFixed(1)}°`
                : undefined
            }
            value={encoderValues["pan"] ?? (panTilt.pan + 1) / 2}
            precision={ctrl.precision}
            locked={locked}
            className="h-[140px] md:h-full max-h-[200px]"
            onStep={(d, nextVal) => {
              if (panTilt.panLocked) return;
              const signed = d * (panTilt.panInverted ? -1 : 1);
              ctrl.onEncoderStep("pan", "Pan", "Pan", signed, nextVal);
            }}
          />
          <Ma2RotaryEncoder
            label="Tilt"
            subLabel={
              ctrl.attrOffsets?.Tilt !== undefined &&
              Math.abs(ctrl.attrOffsets.Tilt) >= 0.1
                ? `${ctrl.attrOffsets.Tilt > 0 ? "+" : ""}${ctrl.attrOffsets.Tilt.toFixed(1)}°`
                : undefined
            }
            value={encoderValues["tilt"] ?? (panTilt.tilt + 1) / 2}
            precision={ctrl.precision}
            locked={locked}
            className="h-[140px] md:h-full max-h-[200px]"
            onStep={(d, nextVal) => {
              if (panTilt.tiltLocked) return;
              const signed = d * (panTilt.tiltInverted ? -1 : 1);
              ctrl.onEncoderStep("tilt", "Tilt", "Tilt", signed, nextVal);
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
              (ctrl.selectedFixtureIds?.length ?? 0) > 0
                ? `${ctrl.selectedFixtureIds?.length} Fix`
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
        {/* Numpad + Fixture/Store */}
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

        {/* Center Large XY Trackpad */}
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

        {/* Right Utility Stack */}
        <div className="flex flex-col justify-between gap-2 order-2 md:order-none">
          <div className="grid md:h-[58%] w-full md:w-[45%] grid-cols-4 md:grid-cols-1 md:grid-rows-4 gap-1.5 md:gap-1 md:self-end">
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
              locked={locked}
              className="min-h-[44px] md:min-h-0"
              onPress={() => ctrl.onImmediateCommand("Clear", "Clear")}
            />
          </div>

          <div className="grid md:h-[34%] grid-cols-3 grid-rows-2 gap-1.5 md:gap-1">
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
              onPress={() => ctrl.onImmediateCommand("Prev", "Previous")}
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
              onPress={() => ctrl.onImmediateCommand("Next", "Next")}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const SPECIAL_MASTERS = [
  { id: "sm-2-1", label: "GrandM", cmd: "SpecialMaster 2.1" },
  { id: "sm-2-2", label: "ExecTime", cmd: "SpecialMaster 2.2" },
  { id: "sm-2-3", label: "ProgTime", cmd: "SpecialMaster 2.3" },
  { id: "sm-2-4", label: "Blind", cmd: "SpecialMaster 2.4" },
  { id: "sm-2-5", label: "SoundIn", cmd: "SpecialMaster 2.5" },
  { id: "sm-3-1", label: "Speed 1", cmd: "SpecialMaster 3.1" },
  { id: "sm-3-2", label: "Speed 2", cmd: "SpecialMaster 3.2" },
  { id: "sm-3-3", label: "Speed 3", cmd: "SpecialMaster 3.3" },
  { id: "sm-3-4", label: "Speed 4", cmd: "SpecialMaster 3.4" },
  { id: "sm-4-1", label: "Rate 1", cmd: "SpecialMaster 4.1" },
  { id: "sm-4-2", label: "Rate 2", cmd: "SpecialMaster 4.2" },
  { id: "sm-4-3", label: "Rate 3", cmd: "SpecialMaster 4.3" },
  { id: "sm-4-4", label: "Rate 4", cmd: "SpecialMaster 4.4" },
  { id: "sm-5-1", label: "BPM", cmd: "SpecialMaster 5.1" },
  { id: "sm-1-1", label: "Default", cmd: "SpecialMaster 1.1" },
];

export function Ma2MastersPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked, faderValues } = ctrl;
  return (
    <div className="flex h-full overflow-x-auto md:overflow-visible pb-2 md:pb-0">
      <div className="flex min-w-[900px] md:min-w-0 flex-1 flex-col gap-2">
      <div className="grid md:h-[12%] grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5 md:gap-1">
        {SPECIAL_MASTERS.map((sm) => (
          <Ma2KeyButton
            key={`rst-${sm.id}`}
            label="50%"
            variant="olive"
            locked={locked}
            className="min-h-[42px] md:min-h-0"
            onPress={() => {
              ctrl.onFaderChange(sm.id, 0.5);
              ctrl.onFaderCommit(sm.id, sm.label, `${sm.cmd} At 50`, 0.5);
            }}
          />
        ))}
      </div>
      <div className="grid min-h-[260px] md:min-h-0 flex-1 grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5 rounded-[5px] border border-[#9A6414] p-1.5">
        {SPECIAL_MASTERS.map((sm) => {
          const val = faderValues[sm.id] ?? 0.5;
          return (
            <Ma2VerticalFader
              key={sm.id}
              label={sm.label}
              value={val}
              locked={locked}
              onChange={(v) => ctrl.onFaderChange(sm.id, v)}
              onCommit={(v) =>
                ctrl.onFaderCommit(
                  sm.id,
                  sm.label,
                  `${sm.cmd} At ${Math.round(v * 100)}`,
                  v,
                )
              }
            />
          );
        })}
      </div>
      </div>
    </div>
  );
}

export function Ma2CustomPage({ ctrl }: { ctrl: Ma2ConsoleController }) {
  const { locked } = ctrl;
  return (
    <div className="grid h-full grid-cols-2 gap-3">
      <div className="flex flex-col gap-1.5 rounded-[6px] border border-[#9A6414] p-2">
        <span className="text-xs font-medium text-[#f59e0b]">
          Quick Macros (1 – 15)
        </span>
        <div className="grid flex-1 grid-cols-3 grid-rows-5 gap-1.5">
          {Array.from({ length: 15 }, (_, i) => {
            const num = i + 1;
            return (
              <Ma2KeyButton
                key={num}
                label={`Macro ${num}`}
                variant="olive"
                locked={locked}
                onPress={() =>
                  ctrl.onImmediateCommand(`Macro ${num}`, `Macro ${num}`)
                }
              />
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 rounded-[6px] border border-[#9A6414] p-2">
        <span className="text-xs font-medium text-[#f59e0b]">
          Quick Views & Color Presets
        </span>
        <div className="grid flex-1 grid-cols-3 grid-rows-5 gap-1.5">
          {Array.from({ length: 9 }, (_, i) => {
            const num = i + 1;
            return (
              <Ma2KeyButton
                key={`view-${num}`}
                label={`View ${num}`}
                locked={locked}
                onPress={() =>
                  ctrl.onImmediateCommand(`View ${num}`, `View ${num}`)
                }
              />
            );
          })}
          {[
            { name: "Color Red", cmd: "At Preset 4.1" },
            { name: "Color Blue", cmd: "At Preset 4.2" },
            { name: "Color Amber", cmd: "At Preset 4.3" },
            { name: "Color White", cmd: "At Preset 4.4" },
            { name: "Strobe Fast", cmd: "At Preset 5.1" },
            { name: "Clear All", cmd: "ClearAll" },
          ].map((preset) => (
            <Ma2KeyButton
              key={preset.name}
              label={preset.name}
              variant="blue"
              locked={locked}
              onPress={() => ctrl.onImmediateCommand(preset.name, preset.cmd)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
