import { z } from "zod";
import { publicScanErrorCodeSchema } from "./scan-lifecycle.js";

/**
 * Closed-schema structured logging: the event names and the fields of every event are fixed
 * here, and any unknown event or field is rejected (fail closed) instead of reaching the sink.
 * Field types are enums, flags and counts only, so a URL, hostname, IP, cookie, scope hash,
 * credential, report content, evidence or internal cause can never be logged by construction.
 * The sink is injected; no external metrics or logging system is used in this increment.
 */

export const workerHealthStateSchema = z.enum(["starting", "ready", "stopping", "unavailable"]);
export type WorkerHealthState = z.infer<typeof workerHealthStateSchema>;

const processSchema = z.enum(["web", "worker"]);
const attemptSchema = z.number().int().min(1);
const phaseSchema = z.enum([
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
]);
const internalCodeSchema = z.enum([
  ...publicScanErrorCodeSchema.options,
  "claim_failed",
  "health_server_bind_failed",
]);

export const observabilityEntrySchema = z.discriminatedUnion("event", [
  z.strictObject({ event: z.literal("startup"), process: processSchema }),
  z.strictObject({ event: z.literal("shutdown"), process: processSchema }),
  z.strictObject({
    event: z.literal("readiness_changed"),
    previous: workerHealthStateSchema,
    current: workerHealthStateSchema,
  }),
  z.strictObject({ event: z.literal("job_claimed"), attempt: attemptSchema }),
  z.strictObject({
    event: z.literal("job_terminal"),
    status: z.enum(["completed", "partial", "failed"]),
    attempt: attemptSchema,
    phase: phaseSchema.optional(),
    code: internalCodeSchema.optional(),
    durationMs: z.number().int().min(0),
  }),
  z.strictObject({ event: z.literal("job_interrupted"), attempt: attemptSchema }),
  z.strictObject({
    event: z.literal("error"),
    code: internalCodeSchema,
    phase: phaseSchema.optional(),
  }),
  z.strictObject({
    event: z.literal("health_server"),
    action: z.enum(["started", "stopped", "failed"]),
    code: z.enum(["address_in_use", "invalid_configuration"]).optional(),
  }),
]);
export type ObservabilityEntry = z.infer<typeof observabilityEntrySchema>;
export type ObservabilityEventName = ObservabilityEntry["event"];
export type ObservabilityFields<E extends ObservabilityEventName> = Omit<
  Extract<ObservabilityEntry, { event: E }>,
  "event"
>;

export interface StructuredLogger {
  /** Emits exactly one closed-schema entry; anything else throws instead of reaching the sink. */
  info<E extends ObservabilityEventName>(event: E, fields: ObservabilityFields<E>): void;
}

export function createStructuredLogger(sink: (entry: unknown) => void): StructuredLogger {
  return {
    info(event, fields) {
      sink(observabilityEntrySchema.parse({ event, ...fields }));
    },
  };
}
