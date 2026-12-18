import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanTelnetText,
  parseMa2TelnetOutput,
  stripTelnetIac,
} from "../src/lib/telnet-protocol.ts";

test("telnet-protocol", async (t) => {
  await t.test("strips Telnet IAC negotiation bytes cleanly", () => {
    const raw = Buffer.from([
      0xff, 0xfb, 0x01, // IAC WILL ECHO
      0xff, 0xfd, 0x03, // IAC DO SUPPRESS GO AHEAD
      ...Buffer.from("Please login !\r\n"),
    ]);
    assert.equal(stripTelnetIac(raw), "Please login !\r\n");
  });

  await t.test("detects grandMA2 prompt and extracts execution reply", () => {
    const sample =
      "\x1b[32mExecuting : Go Exec 1.1\x1b[0m\r\nAdministrator[Fixture]> ";
    const parsed = parseMa2TelnetOutput(sample, "Go Exec 1.1");
    assert.equal(parsed.prompt, "Administrator[Fixture]>");
    assert.equal(parsed.needsLogin, false);
    assert.equal(parsed.errorLine, null);
    assert.equal(parsed.replyLine, "Executing : Go Exec 1.1");
  });

  await t.test("detects Error #14 and cleanTelnetText removes ANSI", () => {
    const cleaned = cleanTelnetText("\x1b[31mError #14: OBJECT DOES NOT EXIST\x1b[0m\r\n");
    assert.equal(cleaned, "Error #14: OBJECT DOES NOT EXIST\n");

    const parsed = parseMa2TelnetOutput(
      "Go Exec 99.1\r\nError #14: OBJECT DOES NOT EXIST\r\n[Fixture]> ",
      "Go Exec 99.1",
    );
    assert.equal(parsed.errorLine, "Error #14: OBJECT DOES NOT EXIST");
    assert.equal(parsed.prompt, "[Fixture]>");
  });
});
