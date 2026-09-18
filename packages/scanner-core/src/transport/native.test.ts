import { Socket } from "node:net";
import type * as NativeNet from "node:net";
import type * as NativeTls from "node:tls";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nativeIo } from "./native.js";
import { createSecureHttpTransport, SecureHttpUrl } from "./index.js";

const mocks = vi.hoisted(() => ({
  tcp: vi.fn(),
  tls: vi.fn(),
  resolve4: vi.fn(),
  resolve6: vi.fn(),
  cancel: vi.fn(),
  identity: vi.fn(),
}));
vi.mock("node:net", async (original) => ({
  ...(await original<typeof NativeNet>()),
  createConnection: mocks.tcp,
}));
vi.mock("node:tls", async (original) => ({
  ...(await original<typeof NativeTls>()),
  connect: mocks.tls,
  checkServerIdentity: mocks.identity,
}));
vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4 = mocks.resolve4;
    resolve6 = mocks.resolve6;
    cancel = mocks.cancel;
  },
}));

/** Real Node HTTP parser on an in-memory Socket. No bind, listen, DNS or Internet. */
class MemorySocket extends Socket {
  written = "";
  replied = false;
  authorized = true;
  reply =
    "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nSet-Cookie: secret=personal\r\nStrict-Transport-Security: private-value\r\nConnection: close\r\n\r\nok";
  constructor(address = "8.8.8.8") {
    super();
    Object.defineProperty(this, "remoteAddress", { value: address });
  }
  override _read() {}
  override _write(chunk: Buffer, _encoding: BufferEncoding, done: (error?: Error | null) => void) {
    this.written += chunk.toString();
    done();
    if (this.written.includes("\r\n\r\n") && !this.replied) {
      this.replied = true;
      queueMicrotask(() => this.push(Buffer.from(this.reply)));
    }
  }
  getProtocol() {
    return "TLSv1.3";
  }
  getPeerCertificate() {
    return { valid_from: "Jan 1 00:00:00 2026 GMT", valid_to: "Jan 1 00:00:00 2027 GMT" };
  }
}
let sockets: MemorySocket[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  mocks.resolve4.mockResolvedValue(["8.8.8.8"]);
  mocks.resolve6.mockResolvedValue(["2606:4700:4700::1111"]);
  mocks.identity.mockReturnValue(undefined);
  mocks.tcp.mockImplementation(() => {
    const socket = new MemorySocket();
    sockets.push(socket);
    queueMicrotask(() => socket.emit("connect"));
    return socket;
  });
  mocks.tls.mockImplementation(() => {
    const socket = new MemorySocket();
    sockets.push(socket);
    queueMicrotask(() => socket.emit("secureConnect"));
    return socket;
  });
});
afterEach(() => {
  sockets.forEach((socket) => socket.destroy());
  sockets = [];
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("native adapter with simulated TCP/TLS and real HTTP parser", () => {
  it("explicitly resolves both address families", async () => {
    expect(await nativeIo.resolve("example.com", new AbortController().signal)).toEqual([
      "8.8.8.8",
      "2606:4700:4700::1111",
    ]);
    expect(mocks.resolve4).toHaveBeenCalledWith("example.com");
    expect(mocks.resolve6).toHaveBeenCalledWith("example.com");
    expect(mocks.cancel).toHaveBeenCalled();
  });
  it("treats ENODATA for one family as absent records, not a private-network exception", async () => {
    mocks.resolve6.mockRejectedValue(Object.assign(new Error("no records"), { code: "ENODATA" }));
    expect(await nativeIo.resolve("example.com", new AbortController().signal)).toEqual([
      "8.8.8.8",
    ]);
  });
  it("fails the whole resolution when either family fails", async () => {
    mocks.resolve6.mockRejectedValue(
      Object.assign(new Error("private DNS detail"), { code: "SERVFAIL" }),
    );
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "dns_failed" });
    expect(mocks.tcp).not.toHaveBeenCalled();
  });
  it("pins the TCP destination, preserves Host, sends identity and ignores proxy environment", async () => {
    vi.stubEnv("HTTP_PROXY", "http://127.0.0.1:8080");
    vi.stubEnv("HTTPS_PROXY", "http://127.0.0.1:8080");
    vi.stubEnv("NODE_USE_ENV_PROXY", "1");
    const result = await createSecureHttpTransport().request({
      url: SecureHttpUrl.parse("http://example.com/path?secret=1"),
      method: "GET",
    });
    expect(mocks.tcp).toHaveBeenCalledWith({
      host: "8.8.8.8",
      port: 80,
      family: 4,
      autoSelectFamily: false,
    });
    expect(sockets[0]?.written).toContain("GET /path?secret=1 HTTP/1.1");
    expect(sockets[0]?.written).toContain("Host: example.com");
    expect(sockets[0]?.written).toContain("Accept-Encoding: identity");
    expect(sockets[0]?.written).not.toMatch(/Authorization|Cookie:/);
    expect(result.bytesRead).toBe(2);
    expect(JSON.stringify(result)).not.toMatch(/secret|personal|private-value/);
    expect(sockets[0]?.destroyed).toBe(true);
  });
  it("preserves SNI and certificate identity independently of the pinned address", async () => {
    vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
    const result = await createSecureHttpTransport().request({
      url: SecureHttpUrl.parse("https://example.com/"),
      method: "GET",
    });
    expect(mocks.tls).toHaveBeenCalledWith(
      expect.objectContaining({
        servername: "example.com",
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
        ALPNProtocols: ["http/1.1"],
      }),
    );
    expect(mocks.identity).toHaveBeenCalledWith("example.com", expect.any(Object));
    expect(sockets[1]?.written).toContain("Host: example.com");
    expect(result.hops[0]?.tls).toMatchObject({
      protocol: "TLSv1.3",
      certificateValidFrom: "2026-01-01T00:00:00.000Z",
      certificateValidTo: "2027-01-01T00:00:00.000Z",
    });
    expect(sockets.every((socket) => socket.destroyed)).toBe(true);
  });
  it("does not send SNI for literal IPs but still verifies certificate identity", async () => {
    await createSecureHttpTransport().request({
      url: SecureHttpUrl.parse("https://8.8.8.8/"),
      method: "GET",
    });
    expect(mocks.tls.mock.calls[0]?.[0]).not.toHaveProperty("servername");
    expect(mocks.identity).toHaveBeenCalledWith("8.8.8.8", expect.any(Object));
  });
  it("blocks unexpected TCP peer before TLS and before any HTTP write", async () => {
    mocks.tcp.mockImplementation(() => {
      const socket = new MemorySocket("127.0.0.1");
      sockets.push(socket);
      queueMicrotask(() => socket.emit("connect"));
      return socket;
    });
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "unexpected_remote_address" });
    expect(mocks.tls).not.toHaveBeenCalled();
    expect(sockets[0]?.written).toBe("");
    expect(sockets[0]?.destroyed).toBe(true);
  });
  it("rechecks the TLS socket peer", async () => {
    mocks.tls.mockImplementation(() => {
      const socket = new MemorySocket("1.1.1.1");
      sockets.push(socket);
      queueMicrotask(() => socket.emit("secureConnect"));
      return socket;
    });
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "unexpected_remote_address" });
    expect(sockets[1]?.written).toBe("");
  });
  it("rejects a failed TLS handshake with no certificate details or stack", async () => {
    mocks.tls.mockImplementation(() => {
      const socket = new MemorySocket();
      sockets.push(socket);
      queueMicrotask(() => socket.emit("error", new Error("secret certificate and internal path")));
      return socket;
    });
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "tls_error", stack: undefined });
    expect(sockets.every((socket) => socket.destroyed)).toBe(true);
  });
  it("rejects an unauthorized certificate even if secureConnect fires", async () => {
    mocks.tls.mockImplementation(() => {
      const socket = new MemorySocket();
      socket.authorized = false;
      sockets.push(socket);
      queueMicrotask(() => socket.emit("secureConnect"));
      return socket;
    });
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "tls_error" });
    expect(sockets[1]?.written).toBe("");
  });
  it("sanitizes synchronous TLS initialization failures and closes TCP", async () => {
    mocks.tls.mockImplementationOnce(() => {
      throw new Error("TLS initialization: internal path and secret");
    });
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "tls_error", stack: undefined });
    expect(sockets[0]?.destroyed).toBe(true);
    expect(sockets[0]?.written).toBe("");
  });
  it("cancels both pending DNS queries on deadline", async () => {
    vi.useFakeTimers();
    const rejectQueries: Array<(error: Error) => void> = [];
    const pendingQuery = () =>
      new Promise<string[]>((_resolve, reject) => rejectQueries.push(reject));
    mocks.resolve4.mockImplementation(pendingQuery);
    mocks.resolve6.mockImplementation(pendingQuery);
    mocks.cancel.mockImplementation(() => {
      rejectQueries.splice(0).forEach((reject) => reject(new Error("DNS cancelled")));
    });
    const request = createSecureHttpTransport().request({
      url: SecureHttpUrl.parse("https://example.com/"),
      method: "GET",
    });
    const assertion = expect(request).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(mocks.resolve4).toHaveBeenCalledTimes(1);
    expect(mocks.resolve6).toHaveBeenCalledTimes(1);
    expect(mocks.cancel).toHaveBeenCalled();
    expect(rejectQueries).toHaveLength(0);
    expect(mocks.tcp).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("closes both TCP and TLS when the handshake stalls", async () => {
    vi.useFakeTimers();
    mocks.tls.mockImplementationOnce(() => {
      const socket = new MemorySocket();
      sockets.push(socket);
      return socket;
    });
    const request = createSecureHttpTransport().request({
      url: SecureHttpUrl.parse("https://example.com/"),
      method: "GET",
    });
    const assertion = expect(request).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(sockets).toHaveLength(2);
    expect(sockets.every((socket) => socket.destroyed && socket.written === "")).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["timeout", "cancelled"])(
    "closes a partially read native response on %s",
    async (code) => {
      vi.useFakeTimers();
      mocks.tcp.mockImplementationOnce(() => {
        const socket = new MemorySocket();
        socket.reply = "HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nok";
        sockets.push(socket);
        queueMicrotask(() => socket.emit("connect"));
        return socket;
      });
      const controller = new AbortController();
      const request = createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("http://example.com/"),
        method: "GET",
        signal: controller.signal,
      });
      const assertion = expect(request).rejects.toMatchObject({ code, progress: { bytesRead: 2 } });
      await vi.advanceTimersByTimeAsync(1);
      if (code === "cancelled") controller.abort(new Error("private reason"));
      else await vi.advanceTimersByTimeAsync(10_000);
      await assertion;
      expect(sockets[0]?.destroyed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
  it("rejects hostname mismatch", async () => {
    mocks.identity.mockReturnValue(new Error("hostname mismatch and certificate subject"));
    await expect(
      createSecureHttpTransport().request({
        url: SecureHttpUrl.parse("https://example.com/"),
        method: "GET",
      }),
    ).rejects.toMatchObject({ code: "tls_error" });
  });
  it("never reuses sockets, even for the same host within one session", async () => {
    const transport = createSecureHttpTransport();
    await transport.request({ url: SecureHttpUrl.parse("http://example.com/"), method: "GET" });
    await transport.request({ url: SecureHttpUrl.parse("http://example.com/"), method: "GET" });
    expect(mocks.tcp).toHaveBeenCalledTimes(2);
    expect(sockets.every((socket) => socket.destroyed)).toBe(true);
  });
  it("destroys a TCP socket when its connection deadline expires", async () => {
    vi.useFakeTimers();
    mocks.tcp.mockImplementation(() => {
      const socket = new MemorySocket();
      sockets.push(socket);
      return socket;
    });
    const result = createSecureHttpTransport().request({
      url: SecureHttpUrl.parse("http://example.com/"),
      method: "GET",
    });
    const assertion = expect(result).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(sockets[0]?.destroyed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
