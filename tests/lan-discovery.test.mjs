/* global Buffer, setTimeout, clearTimeout */
import test from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import {
  DISCOVERY_PROBE,
  DISCOVERY_PROTOCOL_VERSION,
  DISCOVERY_SERVICE_ID,
  buildDiscoveryResponse,
  startLanDiscovery,
} from "../server/lan-discovery.mjs";

test("lan-discovery buildDiscoveryResponse formats payload safely", () => {
  const res = buildDiscoveryResponse({
    httpPort: 3000,
    hostname: "FOH-PC",
    appVersion: "1.2.3",
    authRequired: true,
    addresses: ["192.168.1.50"],
  });

  assert.deepEqual(res, {
    service: DISCOVERY_SERVICE_ID,
    version: DISCOVERY_PROTOCOL_VERSION,
    appVersion: "1.2.3",
    name: "FOH-PC",
    httpPort: 3000,
    authRequired: true,
    urls: ["http://192.168.1.50:3000"],
  });
});

test("lan-discovery responds to valid probe and ignores invalid payloads", async () => {
  const silentLogger = { log() {}, warn() {} };
  const handle = startLanDiscovery({
    httpPort: 3456,
    discoveryPort: 0,
    bindHost: "127.0.0.1",
    appVersion: "1.0.0",
    authRequired: false,
    logger: silentLogger,
  });

  await new Promise((resolve) => handle.socket.once("listening", resolve));
  const { port } = handle.socket.address();

  const client = dgram.createSocket("udp4");
  try {
    // Send invalid probe first; ensure no reply arrives
    let gotInvalidReply = false;
    const onUnexpected = () => {
      gotInvalidReply = true;
    };
    client.on("message", onUnexpected);
    const bad = Buffer.from("WRONG_PROBE", "utf8");
    await new Promise((resolve, reject) =>
      client.send(bad, 0, bad.length, port, "127.0.0.1", (err) =>
        err ? reject(err) : resolve(),
      ),
    );
    await new Promise((r) => setTimeout(r, 80));
    client.off("message", onUnexpected);
    assert.equal(gotInvalidReply, false);

    // Send valid probe and assert JSON payload
    const replyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Discovery timeout")), 1500);
      client.once("message", (msg) => {
        clearTimeout(timer);
        resolve(JSON.parse(msg.toString("utf8")));
      });
    });

    const probe = Buffer.from(DISCOVERY_PROBE, "utf8");
    await new Promise((resolve, reject) =>
      client.send(probe, 0, probe.length, port, "127.0.0.1", (err) =>
        err ? reject(err) : resolve(),
      ),
    );

    const payload = await replyPromise;
    assert.equal(payload.service, DISCOVERY_SERVICE_ID);
    assert.equal(payload.version, DISCOVERY_PROTOCOL_VERSION);
    assert.equal(payload.httpPort, 3456);
    assert.equal(payload.authRequired, false);
    assert.equal(typeof payload.name, "string");
    assert.ok(Array.isArray(payload.urls));
  } finally {
    client.close();
    await handle.close();
  }
});
