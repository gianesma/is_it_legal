import { describe, expect, it, vi } from "vitest";
import * as net from "node:net";
import { createStructuredLogger } from "@site-compliance/shared";
import { createWorkerHealthController, startWorkerHealthServer } from "./health.js";
import type { WorkerHealthController } from "./health.js";
import { runLocalQueueFixture } from "./run-once.js";

function makeController() {
  const events: unknown[] = [];
  const controller: WorkerHealthController = createWorkerHealthController(
    createStructuredLogger((entry) => events.push(entry)),
  );
  return { controller, events };
}

async function fetchHealth(port: number, path: string) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`);
  return {
    status: response.status,
    body: await response.json(),
    cacheControl: response.headers.get("cache-control"),
    cookie: response.headers.get("set-cookie"),
  };
}

describe("worker health controller", () => {
  it("starts starting, transitions once per change and maps readiness strictly", () => {
    const { controller, events } = makeController();
    expect(controller.state()).toBe("starting");
    expect(controller.readiness()).toBe(false);
    controller.setState("starting");
    expect(events).toHaveLength(0);
    controller.setState("ready");
    expect(controller.readiness()).toBe(true);
    controller.setState("stopping");
    expect(controller.readiness()).toBe(false);
    controller.setState("stopping");
    expect(events).toEqual([
      { event: "readiness_changed", previous: "starting", current: "ready" },
      { event: "readiness_changed", previous: "ready", current: "stopping" },
    ]);
    controller.setState("unavailable");
    expect(controller.state()).toBe("unavailable");
  });
});

describe("worker health server", () => {
  it("answers live and ready with the minimal web contract and no cookies", async () => {
    const { controller } = makeController();
    const server = await startWorkerHealthServer({
      host: "127.0.0.1",
      port: 0,
      controller,
      logger: createStructuredLogger(() => undefined),
    });
    if (!server.ok) throw new Error("Expected health server");
    try {
      const live = await fetchHealth(server.port, "/api/health/live");
      expect(live).toMatchObject({ status: 200, body: { status: "ok" }, cacheControl: "no-store" });
      expect(live.cookie).toBeNull();
      const notReady = await fetchHealth(server.port, "/api/health/ready");
      expect(notReady).toMatchObject({ status: 503, body: { status: "unavailable" } });
      controller.setState("ready");
      const ready = await fetchHealth(server.port, "/api/health/ready");
      expect(ready).toMatchObject({ status: 200, body: { status: "ok" } });
      // Readiness drops immediately on stopping.
      controller.setState("stopping");
      expect((await fetchHealth(server.port, "/api/health/ready")).status).toBe(503);
    } finally {
      await server.close();
    }
  });
  it("rejects unknown paths, methods and non-loopback hosts without details", async () => {
    const { controller } = makeController();
    const server = await startWorkerHealthServer({
      host: "127.0.0.1",
      port: 0,
      controller,
      logger: createStructuredLogger(() => undefined),
    });
    if (!server.ok) throw new Error("Expected health server");
    try {
      const missing = await fetch(`http://127.0.0.1:${server.port}/other`);
      expect(missing.status).toBe(404);
      expect(await missing.text()).toBe("");
      const post = await fetch(`http://127.0.0.1:${server.port}/api/health/live`, {
        method: "POST",
      });
      expect(post.status).toBe(404);
    } finally {
      await server.close();
    }
    expect(
      await startWorkerHealthServer({
        host: "0.0.0.0",
        port: 0,
        controller,
        logger: createStructuredLogger(() => undefined),
      }),
    ).toEqual({ ok: false, code: "invalid_configuration" });
    expect(
      await startWorkerHealthServer({
        host: "127.0.0.1",
        port: 70000,
        controller,
        logger: createStructuredLogger(() => undefined),
      }),
    ).toEqual({ ok: false, code: "invalid_configuration" });
  });
  it("fails sanitized when the port is already taken", async () => {
    const { controller } = makeController();
    const first = await startWorkerHealthServer({
      host: "127.0.0.1",
      port: 0,
      controller,
      logger: createStructuredLogger(() => undefined),
    });
    if (!first.ok) throw new Error("Expected health server");
    try {
      const events: unknown[] = [];
      const second = await startWorkerHealthServer({
        host: "127.0.0.1",
        port: first.port,
        controller,
        logger: createStructuredLogger((entry) => events.push(entry)),
      });
      expect(second).toEqual({ ok: false, code: "address_in_use" });
      expect(events).toEqual([
        { event: "health_server", action: "failed", code: "address_in_use" },
      ]);
    } finally {
      await first.close();
    }
  });
  it("opens no socket during the offline fixture, only the health server binds", async () => {
    // Socket-level assertion: no listen at all in the fixture path, exactly one for health.
    const listenSpy = vi.spyOn(net.Server.prototype, "listen");
    try {
      await runLocalQueueFixture();
      expect(listenSpy).not.toHaveBeenCalled();
      const { controller } = makeController();
      const server = await startWorkerHealthServer({
        host: "127.0.0.1",
        port: 0,
        controller,
        logger: createStructuredLogger(() => undefined),
      });
      if (!server.ok) throw new Error("Expected health server");
      expect(listenSpy).toHaveBeenCalledTimes(1);
      await server.close();
    } finally {
      listenSpy.mockRestore();
    }
  });
});
