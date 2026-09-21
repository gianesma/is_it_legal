import { createServer } from "node:http";
import type { Server } from "node:http";
import type { StructuredLogger, WorkerHealthState } from "@site-compliance/shared";

/**
 * Worker health state, distinct from liveness: the process can answer (live) while the daemon
 * is starting, stopping or unavailable (not ready). Readiness changes are logged exactly once
 * per transition with the closed observability schema; nothing else is emitted.
 */
export interface WorkerHealthController {
  state(): WorkerHealthState;
  setState(next: WorkerHealthState): void;
  readiness(): boolean;
}

export function createWorkerHealthController(logger: StructuredLogger): WorkerHealthController {
  let state: WorkerHealthState = "starting";
  return {
    state: () => state,
    setState(next) {
      if (next === state) return;
      const previous = state;
      state = next;
      logger.info("readiness_changed", { previous, current: next });
    },
    readiness: () => state === "ready",
  };
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

export type WorkerHealthServerResult =
  | { ok: true; port: number; close(): Promise<void> }
  | { ok: false; code: "address_in_use" | "invalid_configuration" };

export interface WorkerHealthServerOptions {
  host: string;
  port: number;
  controller: WorkerHealthController;
  logger: StructuredLogger;
}

function respond(status: 200 | 503): { status: number; body: string } {
  return {
    status,
    body: JSON.stringify({ status: status === 200 ? "ok" : "unavailable" }),
  };
}

/**
 * Minimal health server on Node core only. Responses are identical to the web contract:
 * just {"status":"ok"} or {"status":"unavailable"} with Cache-Control: no-store, no cookies
 * and no detail of any kind. Liveness answers for the live path unconditionally; readiness
 * reflects the controller. Bind is loopback-only by validation.
 */
export function startWorkerHealthServer(
  options: WorkerHealthServerOptions,
): Promise<WorkerHealthServerResult> {
  const { host, port, controller, logger } = options;
  if (!LOOPBACK_HOSTS.has(host) || !Number.isInteger(port) || port < 0 || port > 65535) {
    logger.info("health_server", { action: "failed", code: "invalid_configuration" });
    return Promise.resolve({ ok: false, code: "invalid_configuration" });
  }
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method !== "GET" || !url.pathname.startsWith("/api/health/")) {
      response.writeHead(404, { "Cache-Control": "no-store" });
      response.end();
      return;
    }
    const outcome =
      url.pathname === "/api/health/live"
        ? respond(200)
        : url.pathname === "/api/health/ready"
          ? respond(controller.readiness() ? 200 : 503)
          : null;
    if (!outcome) {
      response.writeHead(404, { "Cache-Control": "no-store" });
      response.end();
      return;
    }
    response.writeHead(outcome.status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    response.end(outcome.body);
  });
  return new Promise((resolve) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") {
        logger.info("health_server", { action: "failed", code: "address_in_use" });
        resolve({ ok: false, code: "address_in_use" });
      } else {
        logger.info("health_server", { action: "failed", code: "invalid_configuration" });
        resolve({ ok: false, code: "invalid_configuration" });
      }
    });
    server.listen(port, host, () => {
      const address = server.address();
      const bound = typeof address === "object" && address !== null ? address.port : port;
      logger.info("health_server", { action: "started" });
      resolve({
        ok: true,
        port: bound,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}
