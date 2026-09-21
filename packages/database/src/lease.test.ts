import { createMemoryScanRepository } from "./memory.js";
import { repositoryContract } from "./testing/repository-contract.js";
repositoryContract("memory shared lifecycle contract", async () => {
  let now = 0;
  return {
    repository: createMemoryScanRepository({
      clock: () => now,
      leaseMs: 5000,
      originLease: { leaseMs: 1000, cooldownMs: 500 },
    }),
    async expire() {
      now += 5001;
    },
    async advance(ms) {
      now += ms;
    },
    async close() {},
  };
});
