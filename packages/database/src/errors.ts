/** Adapter-independent, internal exception. Never return the exception object to clients. */
export class RepositoryUnavailableError extends Error {
  readonly code = "repository_unavailable";
  readonly retryable = true;
  constructor(cause?: unknown) {
    super("Repository temporarily unavailable", { cause });
    this.name = "RepositoryUnavailableError";
  }
  toJSON() {
    return { code: this.code, retryable: this.retryable };
  }
}
