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
  replyLine: string;
}

/**
 * Strip Telnet IAC option negotiation sequences (0xFF ...) from raw TCP chunks.
 */
export function stripTelnetIac(buffer: Buffer): string {
  const bytes: number[] = [];
  let i = 0;

  while (i < buffer.length) {
    const b = buffer[i];
    if (b === 0xff && i + 1 < buffer.length) {
      const cmd = buffer[i + 1];
      if (cmd === 250) {
        i += 2;
        while (i < buffer.length - 1) {
          if (buffer[i] === 0xff && buffer[i + 1] === 240) {
            i += 2;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (cmd >= 251 && cmd <= 254 && i + 2 < buffer.length) {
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

// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1b\[[0-9;?]*[A-Za-z]/g;
const PROMPT_REGEX = /([^\r\n]*\[[^\]]+\]>)\s*$/;
const LOGIN_PROMPT_REGEX = /Please login\s*!/i;
const ERROR_LINE_REGEX = /(Error\s*#\d+.*|Login failed.*|Login incorrect.*|No login.*|Unknown command.*|Warning:.*|Illegal .*)/i;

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
 * Inspect accumulated grandMA2 Telnet output chunk(s).
 * Matches MA2Client.js logic: checks `>` presence cleanly while also extracting
 * named prompts (`Administrator[Fixture]>`) and blocking menus (`[Setup]`, `[Patch]`).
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

  const promptMatch = cleanText.match(PROMPT_REGEX);
  const prompt = promptMatch ? promptMatch[1].trim() : null;
  const hasPrompt = Boolean(prompt) || cleanText.includes(">");
  const lower = cleanText.toLowerCase();

  const needsLogin = LOGIN_PROMPT_REGEX.test(cleanText);
  const isGuestLogin = /logged in as user\b[^\n]*\bguest\b/i.test(cleanText);
  const isSetupBlocked =
    lower.includes("[setup]") ||
    lower.includes("[patch]") ||
    lower.includes("[editsetup]");
  const remoteDisabled = lower.includes("remote commandline disabled");

  const normalizedSent = sentCommand?.trim();
  const contentLines = rawLines.filter((line) => {
    if (prompt && line === prompt) return false;
    if (normalizedSent && line === normalizedSent) return false;
    if (prompt && normalizedSent && line === `${prompt}${normalizedSent}`) {
      return false;
    }
    if (/^[^\n]*\[[^\]]+\]>$/.test(line)) return false;
    return true;
  });

  const errorLine =
    contentLines.find((line) => ERROR_LINE_REGEX.test(line)) ?? null;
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
