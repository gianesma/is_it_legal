import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The offline worker drives a real collector, the queue and a full evaluation, so a correct run
    // can exceed the five-second default while the parallel monorepo check compiles every package.
    // A real hang still fails the run.
    testTimeout: 20_000,
  },
});
