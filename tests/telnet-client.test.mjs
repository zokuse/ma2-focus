import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {
  connectTelnet,
  disconnectTelnet,
  execTelnetCommand,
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
});
