import { RepositoryUnavailableError } from "./errors.js";
import { DatabaseOperationError } from "./postgres-mapping.js";

// Deliberately not the whole SQLSTATE class 08: protocol/programming errors remain internal.
const transientCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EAI_AGAIN",
  "08001",
  "08006",
  "57P01",
  "57P02",
  "57P03",
]);
export function mapPostgresRepositoryError(error: unknown): Error {
  if (error instanceof RepositoryUnavailableError || error instanceof DatabaseOperationError)
    return error;
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    transientCodes.has(error.code)
  )
    return new RepositoryUnavailableError(error);
  return new DatabaseOperationError("operation_failed", error);
}
