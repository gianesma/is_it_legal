import { describe, expect, it, vi } from "vitest";
import {
  REDACTED,
  createAuthLogger,
  sanitizeLogRecord,
  sanitizeLogText,
  consoleAuthLogSink,
} from "./log";
import type { AuthLogRecord } from "./log";

const email = "person@example.com";
const code = "418205";
const token = "kR8vQ2mZ4tLpXb7NcJdFgH3sWyAe6Uio";

describe("authentication log redaction", () => {
  it("removes every address, code, token, bearer value and cookie value", () => {
    const sanitized = sanitizeLogText(
      `failed for ${email} with code ${code} token ${token} Authorization: Bearer ${token} ` +
        `cookie better-auth.session_token=${token}`,
    );
    for (const secret of [email, code, token]) expect(sanitized).not.toContain(secret);
    expect(sanitized).toContain(REDACTED);
  });

  it("keeps a message that carries nothing sensitive readable", () => {
    expect(sanitizeLogText("Email OTP verification failed")).toBe("Email OTP verification failed");
  });

  it("renders an error as its name and a redacted message, without a stack or a cause", () => {
    const record = sanitizeLogRecord("error", "delivery failed", [
      new Error(`smtp refused ${email} while sending ${code}`),
    ]);
    expect(record.message).toContain("Error:");
    expect(record.message).not.toContain(email);
    expect(record.message).not.toContain(code);
    expect(record.message).not.toContain("at ");
  });

  it("names an object instead of serializing its payload", () => {
    const record = sanitizeLogRecord("warn", "context", [{ email, otp: code }]);
    expect(record.message).toBe(`context [Object]`);
    expect(record.message).not.toContain(email);
    expect(record.message).not.toContain(code);
  });

  it("forwards only sanitized records through the library logger interface", () => {
    const records: AuthLogRecord[] = [];
    const logger = createAuthLogger((record) => records.push(record));
    logger.log("error", `OTP for ${email} is ${code}`, { token });
    expect(records).toHaveLength(1);
    const [record] = records;
    expect(record?.level).toBe("error");
    expect(record?.message).not.toContain(email);
    expect(record?.message).not.toContain(code);
    expect(record?.message).not.toContain(token);
  });

  it("writes one structured line per record and never a value", () => {
    const errors: string[] = [];
    const infos: string[] = [];
    const error = vi.spyOn(console, "error").mockImplementation((...data: unknown[]) => {
      errors.push(String(data[0]));
    });
    const info = vi.spyOn(console, "info").mockImplementation((...data: unknown[]) => {
      infos.push(String(data[0]));
    });
    consoleAuthLogSink({ level: "warn", message: `address ${email}` });
    consoleAuthLogSink({ level: "info", message: "composed" });
    error.mockRestore();
    info.mockRestore();
    expect(infos).toHaveLength(1);
    expect(errors).toEqual([
      JSON.stringify({ process: "web-auth", level: "warn", message: `address ${REDACTED}` }),
    ]);
  });
});
