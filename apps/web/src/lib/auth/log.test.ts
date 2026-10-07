import { describe, expect, it, vi } from "vitest";
import {
  AUTH_EMAIL_DELIVERY_EVENT,
  REDACTED,
  createAuthLogger,
  logEmailDelivery,
  sanitizeLogRecord,
  sanitizeLogText,
  consoleAuthLogSink,
} from "./log";
import type { AuthLogRecord } from "./log";
import type { AuthenticationEmailFailure } from "./email-sender";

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

  it("writes a delivery as one closed line that the redactor leaves untouched", () => {
    const outcomes: Array<"sent" | "failed"> = ["sent", "failed"];
    const codes: Array<AuthenticationEmailFailure | "none"> = [
      "none",
      "no_provider",
      "timeout",
      "auth_rejected",
      "rate_limited",
      "invalid_payload",
      "sender_rejected",
      "unavailable",
      "malformed_reply",
      "conflict",
      "network_error",
    ];
    const records: AuthLogRecord[] = [];
    // Every code the adapter can report, at both ends of the duration it can spend: none of them
    // may be swallowed by the redactor, which removes any run of four to ten digits.
    for (const outcome of outcomes)
      for (const code of codes)
        for (const durationMs of [0, 7, 999, 1_000, 4_000, 60_000, 999_999])
          logEmailDelivery((record) => records.push(record), { outcome, code, durationMs });
    expect(records).toHaveLength(outcomes.length * codes.length * 7);
    for (const record of records) {
      expect(sanitizeLogText(record.message)).toBe(record.message);
      expect(record.message).toMatch(
        /^auth\.email\.delivery outcome:(sent|failed) code:[a-z_]+ duration:[0-9.]+s$/,
      );
    }
    expect(records[0]!.message).toBe(
      `${AUTH_EMAIL_DELIVERY_EVENT} outcome:sent code:none duration:0.000s`,
    );
    // A delivery that left the process is news; one that did not is a warning.
    expect(records.find((record) => record.message.includes("outcome:sent"))?.level).toBe("info");
    expect(records.find((record) => record.message.includes("outcome:failed"))?.level).toBe("warn");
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
