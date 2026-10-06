import { z } from "zod";
import { opaqueJobIdSchema } from "./scan-lifecycle.js";

/**
 * Public authentication contract, versioned independently from the scan API. It carries the
 * passwordless email-code flow, the session lifecycle and the anonymous-scan claim.
 *
 * Nothing in this module authenticates anybody and no value here is accepted as a principal: the
 * routes derive the verified identity and the internal account server side, and never read an
 * account, an email, a provider or a subject from the client. A session token never appears in a
 * response body — it only ever travels in an HttpOnly cookie.
 */
export const AUTH_API_VERSION = "v1" as const;

/** Six decimal digits: the only code shape the pinned provider issues. */
export const AUTH_CODE_PATTERN = /^[0-9]{6}$/;

/** Longest address the contract accepts; it is normalized to lower case before validation. */
export const AUTH_EMAIL_MAX_LENGTH = 254;

/**
 * Fields a 400 may name. The list is closed so a validation response can never echo a value, an
 * unknown key or an internal path.
 */
export const authValidationFieldV1Schema = z.enum(["body", "email", "code", "scanId"]);

/**
 * Request a code. Any address is accepted: existence, format of the mailbox and previous
 * requests are not distinguished by the response.
 */
export const authCodeRequestV1Schema = z.strictObject({
  email: z.email().max(AUTH_EMAIL_MAX_LENGTH),
});

/** Verify a code and open a session. The code is only ever compared, never reflected. */
export const authCodeVerifyRequestV1Schema = z.strictObject({
  email: z.email().max(AUTH_EMAIL_MAX_LENGTH),
  code: z.string().regex(AUTH_CODE_PATTERN),
});

/**
 * Problem definitions. `invalid_code` covers a wrong, expired, already used or over-limit code
 * with exactly one message, so a caller cannot tell those states apart.
 */
export const authProblemDefinitionsV1 = Object.freeze({
  invalid_request: {
    status: 400,
    title: "Richiesta non valida",
    detail: "Controlla i dati della richiesta.",
  },
  invalid_code: {
    status: 400,
    title: "Codice non valido",
    detail: "Il codice non è valido o è scaduto.",
  },
  /** The caller has no usable session. Nothing about an account, an address or a scan. */
  unauthenticated: {
    status: 401,
    title: "Accesso richiesto",
    detail: "È necessario un accesso valido per completare l'operazione.",
  },
  /** A mutating request from an origin this deployment does not serve. */
  forbidden: {
    status: 403,
    title: "Richiesta non consentita",
    detail: "La richiesta non può essere accettata da questa origine.",
  },
  scan_not_found: {
    status: 404,
    title: "Scansione non disponibile",
    detail: "La scansione richiesta non è disponibile.",
  },
  rate_limited: {
    status: 429,
    title: "Troppe richieste",
    detail: "Troppe richieste. Riprova più tardi.",
  },
  internal_error: {
    status: 500,
    title: "Errore interno",
    detail: "Non è stato possibile completare l'operazione.",
  },
  service_unavailable: {
    status: 503,
    title: "Servizio non disponibile",
    detail: "Il servizio è temporaneamente non disponibile.",
  },
} as const);

export const authProblemCodeV1Schema = z.enum([
  "invalid_request",
  "invalid_code",
  "unauthenticated",
  "forbidden",
  "scan_not_found",
  "rate_limited",
  "internal_error",
  "service_unavailable",
]);

export const authProblemV1Schema = z
  .strictObject({
    apiVersion: z.literal(AUTH_API_VERSION),
    type: z.literal("about:blank"),
    code: authProblemCodeV1Schema,
    title: z.string(),
    status: z.union([
      z.literal(400),
      z.literal(401),
      z.literal(403),
      z.literal(404),
      z.literal(429),
      z.literal(500),
      z.literal(503),
    ]),
    detail: z.string(),
    errors: z
      .array(z.strictObject({ field: authValidationFieldV1Schema, code: z.literal("invalid") }))
      .min(1)
      .max(8)
      .optional(),
  })
  .superRefine((problem, context) => {
    const definition = authProblemDefinitionsV1[problem.code];
    if (
      problem.status !== definition.status ||
      problem.title !== definition.title ||
      problem.detail !== definition.detail ||
      (problem.errors && problem.status !== 400)
    )
      context.addIssue({ code: "custom", message: "Invalid public problem" });
  });

/** Any failed authentication operation: a sanitized RFC 7807 problem, never a cause. */
export const authProblemResponseV1Schema = z
  .strictObject({
    status: authProblemV1Schema.shape.status,
    contentType: z.literal("application/problem+json"),
    body: authProblemV1Schema,
    /** Integer seconds, present on 429 only: never which limit was reached. */
    retryAfterSeconds: z.number().int().min(1).max(3600).optional(),
  })
  .refine((response) => response.status === response.body.status, "Mismatched HTTP status")
  .refine(
    (response) =>
      (response.retryAfterSeconds !== undefined) === (response.body.code === "rate_limited"),
    "Invalid rate limit response",
  );

/** Accepted code request: byte-identical for a new address, an existing one and any failure. */
export const authCodeRequestResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(202),
    contentType: z.literal("application/json"),
    body: z.strictObject({
      apiVersion: z.literal(AUTH_API_VERSION),
      disposition: z.literal("accepted"),
    }),
  }),
  authProblemResponseV1Schema,
]);

/**
 * Session state. `authenticated` is returned by the verification that opens the session and by a
 * later read; `anonymous` is the read of a request without a usable session. No identifier,
 * address or token is included.
 */
export const authSessionStateV1Schema = z.strictObject({
  apiVersion: z.literal(AUTH_API_VERSION),
  status: z.union([z.literal("authenticated"), z.literal("anonymous")]),
});
export const authSessionReadResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(200),
    contentType: z.literal("application/json"),
    body: authSessionStateV1Schema,
  }),
  authProblemResponseV1Schema,
]);
/** Opening a session can only succeed as authenticated, or fail as a generic problem. */
export const authSessionOpenResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(200),
    contentType: z.literal("application/json"),
    body: authSessionStateV1Schema.refine(
      (state) => state.status === "authenticated",
      "Invalid session state",
    ),
  }),
  authProblemResponseV1Schema,
]);

/** Logout: the server-side session is revoked and the cookie is cleared. */
export const authSignOutResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(200),
    contentType: z.literal("application/json"),
    body: z.strictObject({
      apiVersion: z.literal(AUTH_API_VERSION),
      status: z.literal("signed_out"),
    }),
  }),
  authProblemResponseV1Schema,
]);

/** Claim of an anonymously created scan; a repeat reports exactly what the first one did. */
export const authScanClaimResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(200),
    contentType: z.literal("application/json"),
    body: z.strictObject({
      apiVersion: z.literal(AUTH_API_VERSION),
      status: z.literal("claimed"),
    }),
  }),
  authProblemResponseV1Schema,
]);

/** The scan identifier of a claim is validated exactly as every other scan route validates it. */
export const authScanClaimParamsV1Schema = z.strictObject({ scanId: opaqueJobIdSchema });

export type AuthCodeRequestV1 = z.infer<typeof authCodeRequestV1Schema>;
export type AuthCodeVerifyRequestV1 = z.infer<typeof authCodeVerifyRequestV1Schema>;
export type AuthProblemCodeV1 = z.infer<typeof authProblemCodeV1Schema>;
export type AuthProblemV1 = z.infer<typeof authProblemV1Schema>;
export type AuthSessionStateV1 = z.infer<typeof authSessionStateV1Schema>;
