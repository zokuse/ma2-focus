export interface ParsedTelnetOutput {
  cleanText: string;
  lines: string[];
  prompt: string | null;
  hasPrompt: boolean;
  needsLogin: boolean;
  isGuestLogin: boolean;
  isSetupBlocked: boolean;
  remoteDisabled: boolean;
  errorLine: string | null;
  warningLine: string | null;
  replyLine: string;
}

/**
 * Stateful Telnet IAC option negotiation stripper (0xFF ...) that safely
 * buffers incomplete sequences split across multiple TCP chunks.
 */
export class TelnetIacStripper {
  private pending: number[] = [];

  process(chunk: Buffer): string {
    const input =
      this.pending.length > 0
        ? Buffer.concat([Buffer.from(this.pending), chunk])
        : chunk;
    this.pending = [];

    const bytes: number[] = [];
    let i = 0;

    while (i < input.length) {
      const b = input[i];
      if (b === 0xff) {
        if (i + 1 >= input.length) {
          this.pending = [0xff];
          break;
        }
        const cmd = input[i + 1];
        if (cmd === 250) {
          // Subnegotiation: IAC SB ... IAC SE
          let endIdx = -1;
          for (let j = i + 2; j < input.length - 1; j += 1) {
            if (input[j] === 0xff && input[j + 1] === 240) {
              endIdx = j + 2;
              break;
            }
          }
          if (endIdx === -1) {
            this.pending = Array.from(input.subarray(i));
            break;
          }
          i = endIdx;
          continue;
        }
        if (cmd >= 251 && cmd <= 254) {
          if (i + 2 >= input.length) {
            this.pending = Array.from(input.subarray(i));
            break;
          }
          i += 3;
          continue;
        }
        i += 2;
        continue;
      }

      if (b !== 0x00) {
        bytes.push(b);
      }
      i += 1;
    }

    return Buffer.from(bytes).toString("utf8");
  }

  reset(): void {
    this.pending = [];
  }
}

// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const MA2_PROMPT_REGEX =
  /([^\r\n]*(?:\[[^\]]+\]|EditSetup(?:\/[^\r\n>]+)?)\s*>)\s*$/;
const LOGIN_PROMPT_REGEX = /Please login\s*!/i;
const SETUP_PROMPT_REGEX = /\[(setup|patch|editsetup)\]/i;
const ERROR_LINE_REGEX =
  /^(?:Error\s*#\d+.*|Login failed.*|Login incorrect.*|No login.*|Unknown command.*|Illegal .*)/i;
const WARNING_LINE_REGEX = /^Warning:.*$/i;

/**
 * Remove ANSI escape sequences and normalize CRLF line endings.
 */
export function cleanTelnetText(raw: string): string {
  return raw
    .replace(ANSI_REGEX, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
}

/**
 * Check whether accumulated cleaned Telnet text ends with a grandMA2 CLI prompt.
 */
export function endsWithMa2Prompt(rawText: string): boolean {
  const clean = cleanTelnetText(rawText);
  if (MA2_PROMPT_REGEX.test(clean)) return true;
  if (LOGIN_PROMPT_REGEX.test(clean)) return true;
  return false;
}

/**
 * Sanitize free-form text before placing it inside grandMA2 double quotes.
 */
export function sanitizeMa2QuotedText(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\x00-\x1f\x7f"';\\]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Inspect accumulated grandMA2 Telnet output chunk(s).
 * Extracts named prompts (`Administrator[Fixture]>`) and checks blocking menus
 * (`[Setup]`, `[Patch]`, `[EditSetup]`) against the prompt line rather than
 * arbitrary fixture/group names in output.
 */
export function parseMa2TelnetOutput(
  rawText: string,
  sentCommand?: string,
): ParsedTelnetOutput {
  const cleanText = cleanTelnetText(rawText);
  const rawLines = cleanText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const promptMatch = cleanText.match(MA2_PROMPT_REGEX);
  const prompt = promptMatch ? promptMatch[1].trim() : null;
  const hasPrompt = Boolean(prompt) || /(^|\n)\s*[^\n]*>\s*$/.test(cleanText);
  const lower = cleanText.toLowerCase();

  const needsLogin = LOGIN_PROMPT_REGEX.test(cleanText);
  const isGuestLogin = /logged in as user\b[^\n]*\bguest\b/i.test(cleanText);

  // Check prompt lines only so fixture/group names like "[Setup] Light" don't false-positive.
  const promptLines = rawLines.filter((line) => /\[[^\]]+\]>/.test(line));
  const isSetupBlocked =
    (prompt !== null && SETUP_PROMPT_REGEX.test(prompt)) ||
    promptLines.some((line) => SETUP_PROMPT_REGEX.test(line));

  const remoteDisabled = lower.includes("remote commandline disabled");

  const normalizedSent = sentCommand?.trim();
  const contentLines = rawLines.filter((line) => {
    if (prompt && line === prompt) return false;
    if (normalizedSent && line === normalizedSent) return false;
    if (prompt && normalizedSent && line === `${prompt}${normalizedSent}`) {
      return false;
    }
    if (/^(?:\s*EditSetup(?:\/[^\r\n>]+)?|[^\n]*\[[^\]]+\])\s*>$/.test(line)) {
      return false;
    }
    return true;
  });

  const errorLine =
    contentLines.find((line) => ERROR_LINE_REGEX.test(line)) ?? null;
  const warningLine =
    contentLines.find((line) => WARNING_LINE_REGEX.test(line)) ?? null;
  const replyLine =
    errorLine ??
    contentLines[contentLines.length - 1] ??
    (sentCommand ? `Executing : ${sentCommand.trim()}` : "Terhubung ke grandMA2.");

  return {
    cleanText,
    lines: contentLines,
    prompt,
    hasPrompt,
    needsLogin,
    isGuestLogin,
    isSetupBlocked,
    remoteDisabled,
    errorLine,
    warningLine,
    replyLine,
  };
}

export function parseListVarPages(rawText: string): {
  faderPage?: number;
  buttonPage?: number;
} {
  const fMatch = rawText.match(/\$FADERPAGE\s*=\s*(\d+)/i);
  const bMatch = rawText.match(/\$BUTTONPAGE\s*=\s*(\d+)/i);
  return {
    faderPage: fMatch ? Number(fMatch[1]) : undefined,
    buttonPage: bMatch ? Number(bMatch[1]) : undefined,
  };
}
