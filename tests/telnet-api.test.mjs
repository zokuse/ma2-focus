import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { handleTelnetApi } from "../server/telnet-api.mjs";

function createApiServer() {
  return http.createServer(async (req, res) => {
    const handled = await handleTelnetApi(req, res);
    if (!handled) {
      res.statusCode = 404;
      res.end("Not found");
    }
  });
}

test("telnet-api security guards", async (t) => {
  const server = createApiServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/telnet`;

  try {
    await t.test("rejects cross-origin POST requests", async () => {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example.com",
        },
        body: JSON.stringify({ action: "exec", command: "ClearAll" }),
      });
      assert.equal(res.status, 403);
    });

    await t.test("rejects Sec-Fetch-Site: cross-site requests", async () => {
      const res = await fetch(baseUrl, {
        method: "GET",
        headers: { "Sec-Fetch-Site": "cross-site" },
      });
      assert.equal(res.status, 403);
    });

    await t.test("rejects non-JSON Content-Type on POST", async () => {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ action: "exec", command: "ClearAll" }),
      });
      assert.equal(res.status, 415);
    });

    await t.test("rejects invalid host and out-of-range port", async () => {
      const badHost = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect", host: "127.0.0.1\r\nbad", port: 30000 }),
      });
      assert.equal(badHost.status, 400);

      const badPort = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect", host: "127.0.0.1", port: 99999 }),
      });
      assert.equal(badPort.status, 400);
    });

    await t.test("rejects oversized JSON bodies cleanly", async () => {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "exec", command: "A".repeat(70_000) }),
      });
      assert.equal(res.status, 413);
    });

    await t.test("handles sync action cleanly when disconnected", async () => {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, false);
    });

    await t.test("executes sync action end-to-end against mock Telnet server without runtime errors", async () => {
      const tcpServer = net.createServer((socket) => {
        socket.write("grandMA2 3.9.60.50\r\nPlease login !\r\n");
        let buf = "";
        socket.on("data", (chunk) => {
          buf += chunk.toString("utf8");
          while (buf.includes("\n")) {
            const idx = buf.indexOf("\n");
            const line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (line.startsWith("Export ")) {
              socket.write("Error #14: OBJECT DOES NOT EXIST\r\nAdministrator[Fixture]> ");
            } else if (line.startsWith("List Layout")) {
              socket.write('1 "ALL LIGHT"\r\nAdministrator[Fixture]> ');
            } else if (line.startsWith("List Fixture")) {
              socket.write('1001 "BEAM"\r\nAdministrator[Fixture]> ');
            } else if (line.startsWith("ListVar")) {
              socket.write("$FADERPAGE = 1\r\n$BUTTONPAGE = 2\r\nAdministrator[Fixture]> ");
            } else {
              socket.write(`Executing : ${line}\r\nAdministrator[Fixture]> `);
            }
          }
        });
      });
      await new Promise((resolve) => tcpServer.listen(0, "127.0.0.1", resolve));
      const tcpPort = tcpServer.address().port;

      try {
        const connRes = await fetch(baseUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "connect",
            host: "127.0.0.1",
            port: tcpPort,
            username: "administrator",
            password: "admin",
          }),
        });
        assert.equal(connRes.status, 200);
        const connData = await connRes.json();
        assert.equal(connData.ok, true);
        assert.equal(connData.ma2Version, "3.9.60");

        const [syncRes1, syncRes2] = await Promise.all([
          fetch(baseUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "sync" }),
          }),
          fetch(baseUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "sync" }),
          }),
        ]);
        assert.equal(syncRes1.status, 200);
        assert.equal(syncRes2.status, 200);
        const [syncData, syncData2] = await Promise.all([
          syncRes1.json(),
          syncRes2.json(),
        ]);
        assert.equal(syncData.ok, true);
        assert.equal(syncData2.ok, true);
        assert.equal(syncData.ma2Version, "3.9.60");
        assert.deepEqual(syncData.activePages, { faderPage: 1, buttonPage: 2 });
        assert.equal(typeof syncData.layoutsOk, "boolean");
        assert.equal(typeof syncData.groupsOk, "boolean");
        assert.equal(typeof syncData.presetsOk, "boolean");

        // Verify GET /api/showfile serves the server-cached showfile instantaneously
        const cacheRes = await fetch(`http://127.0.0.1:${port}/api/showfile`);
        assert.equal(cacheRes.status, 200);
        const cacheData = await cacheRes.json();
        assert.equal(cacheData.ok, true);
        assert.equal(cacheData.available, true);
        assert.equal(cacheData.syncing, false);
        assert.equal(cacheData.showfile.ma2Version, "3.9.60");
      } finally {
        await fetch(baseUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "disconnect" }),
        });
        const clearedRes = await fetch(`http://127.0.0.1:${port}/api/showfile`);
        const clearedData = await clearedRes.json();
        assert.equal(clearedData.available, false);
        await new Promise((resolve) => tcpServer.close(resolve));
      }
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
