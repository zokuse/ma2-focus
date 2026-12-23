import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {
  connectTelnet,
  disconnectTelnet,
  execTelnetCommand,
  validateTelnetHost,
  validateTelnetPort,
} from "../src/lib/telnet-client.ts";

test("telnet-client TCP integration", async (t) => {
  await t.test("completes login + SelectDrive 1 + Lua probe and executes relative commands", async () => {
    const received = [];
    const server = net.createServer((socket) => {
      socket.write("grandMA2 3.9.60.50\r\nPlease login !\r\n");
      let buf = "";
      socket.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        while (buf.includes("\n")) {
          const idx = buf.indexOf("\n");
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          received.push(line);
          if (line.startsWith("login ")) {
            socket.write("Logged in as User 'administrator'\r\nAdministrator[Fixture]> ");
          } else {
            socket.write(`Executing : ${line}\r\nAdministrator[Fixture]> `);
          }
        }
      });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
      const status = await connectTelnet({
        host: "127.0.0.1",
        port,
        username: "administrator",
        password: "admin",
      });

      assert.equal(status.state, "connected");
      assert.equal(status.luaAllowed, true);
      assert.equal(status.prompt, "Administrator[Fixture]>");
      assert.ok(received.includes('login "administrator" "admin"'));
      assert.ok(received.includes("SelectDrive 1"));

      const execRes = await execTelnetCommand('Attribute "Pan" At + 4.5');
      assert.equal(execRes.ok, true);
      assert.equal(execRes.status, "EXECUTED");
      assert.ok(received.includes('Attribute "Pan" At + 4.5'));
    } finally {
      disconnectTelnet();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test("rejects connection cleanly when console is in [Setup] menu", async () => {
    const server = net.createServer((socket) => {
      socket.write("Please login !\r\n");
      socket.on("data", () => {
        socket.write("Administrator[Setup]> ");
      });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
      const status = await connectTelnet({
        host: "127.0.0.1",
        port,
        username: "administrator",
        password: "admin",
      });
      assert.equal(status.state, "failed");
      assert.match(status.lastError ?? "", /Setup/i);
    } finally {
      disconnectTelnet();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test("rejects CRLF injection and invalid host/port cleanly", async () => {
    assert.equal(validateTelnetHost("192.168.10.21"), "192.168.10.21");
    assert.equal(validateTelnetHost("127.0.0.1\r\n"), null);
    assert.equal(validateTelnetHost("bad host/path"), null);
    assert.equal(validateTelnetPort(30000), 30000);
    assert.equal(validateTelnetPort(0), null);
    assert.equal(validateTelnetPort(70000), null);
    assert.equal(validateTelnetPort(3000.5), null);

    const status = await connectTelnet({
      host: "127.0.0.1",
      port: 30000,
      username: "admin",
      password: "pw\r\nDelete Show",
    });
    assert.equal(status.state, "failed");
    assert.match(status.lastError ?? "", /kontrol|tanda kutip/i);
  });

  await t.test("does not hang when disconnectTelnet is called mid-handshake", async () => {
    const server = net.createServer((socket) => {
      socket.write("grandMA2\r\nPlease login !\r\n");
      // Intentionally never answer login so connect stays in handshake
      socket.resume();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
      const connectPromise = connectTelnet({
        host: "127.0.0.1",
        port,
        username: "administrator",
        password: "admin",
        timeoutMs: 4000,
      });
      await new Promise((r) => setTimeout(r, 120));
      disconnectTelnet();
      const status = await connectPromise;
      assert.equal(status.state, "disconnected");
    } finally {
      disconnectTelnet();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test("does not truncate command output containing '>' before trailing prompt", async () => {
    const server = net.createServer((socket) => {
      socket.write("Please login !\r\n");
      let buf = "";
      socket.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        while (buf.includes("\n")) {
          const idx = buf.indexOf("\n");
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (line.startsWith("List Fixture")) {
            socket.write('1 "Wash L > R"\r\n');
            setTimeout(() => {
              socket.write('2 "Spot R > L"\r\nAdministrator[Fixture]> ');
            }, 80);
          } else {
            socket.write("Administrator[Fixture]> ");
          }
        }
      });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
      const status = await connectTelnet({
        host: "127.0.0.1",
        port,
        username: "administrator",
        password: "admin",
      });
      assert.equal(status.state, "connected");
      const res = await execTelnetCommand("List Fixture 1 Thru 2", 2000);
      assert.equal(res.ok, true);
      assert.match(res.rawOutput ?? "", /Wash L > R/);
      assert.match(res.rawOutput ?? "", /Spot R > L/);
    } finally {
      disconnectTelnet();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test("allows [EditSetup] prompt only when allowSetupPrompt is true", async () => {
    const server = net.createServer((socket) => {
      socket.write("Please login !\r\n");
      let inEdit = false;
      let buf = "";
      socket.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        while (buf.includes("\n")) {
          const idx = buf.indexOf("\n");
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (line === "CD EditSetup") {
            inEdit = true;
            socket.write("Administrator[EditSetup]> ");
          } else if (line === "CD Root") {
            inEdit = false;
            socket.write("Administrator[Fixture]> ");
          } else {
            socket.write(inEdit ? "Administrator[EditSetup]> " : "Administrator[Fixture]> ");
          }
        }
      });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
      const status = await connectTelnet({
        host: "127.0.0.1",
        port,
        username: "administrator",
        password: "admin",
      });
      assert.equal(status.state, "connected");

      const allowed = await execTelnetCommand("CD EditSetup", {
        timeoutMs: 1500,
        allowSetupPrompt: true,
      });
      assert.equal(allowed.ok, true);

      const blocked = await execTelnetCommand("Go Executor 1.1", 1000);
      assert.equal(blocked.ok, false);

      const rootRes = await execTelnetCommand("CD Root", {
        timeoutMs: 1500,
        allowSetupPrompt: true,
      });
      assert.equal(rootRes.ok, true);
    } finally {
      disconnectTelnet();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
