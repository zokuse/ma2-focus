import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { translateTelnetErrorToPlainLanguage } from "../src/lib/plain-error-messages.ts";

describe("plain-error-messages", () => {
  it("translates Error #14 OBJECT DOES NOT EXIST into plain Indonesian", () => {
    const res = translateTelnetErrorToPlainLanguage(
      "Error #14: OBJECT DOES NOT EXIST (Go Executor 1.99)",
    );
    assert.equal(res.title, "Executor atau Objek Tidak Ditemukan");
    assert.match(res.actionHint, /executor|fixture/i);
  });

  it("translates Remote commandline disabled and login failures clearly", () => {
    const disabled = translateTelnetErrorToPlainLanguage(
      "Remote commandline disabled",
    );
    assert.match(disabled.title, /Telnet Belum Diaktifkan/i);
    assert.match(disabled.actionHint, /Global Settings/i);

    const auth = translateTelnetErrorToPlainLanguage("login incorrect");
    assert.match(auth.title, /Username atau Password/i);
  });

  it("translates Lua permission and connection errors with actionable hints", () => {
    const lua = translateTelnetErrorToPlainLanguage("LUA Runtime Error");
    assert.match(lua.title, /Izin Tombol Konsol/i);

    const disconn = translateTelnetErrorToPlainLanguage("disconnected");
    assert.match(disconn.title, /Belum Terhubung/i);
  });

  it("provides a safe fallback for unknown error strings", () => {
    const fallback = translateTelnetErrorToPlainLanguage("Unexpected EOF");
    assert.equal(fallback.title, "Perintah Tidak Dapat Dijalankan");
    assert.equal(fallback.technicalDetail, "Unexpected EOF");
  });
});
