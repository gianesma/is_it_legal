import { createMemoryScanRepository } from "./memory.js";
import { repositoryContract } from "./testing/repository-contract.js";
repositoryContract("memory shared lifecycle contract", async () => {
  let now = 0;
  return {
    repository: createMemoryScanRepository({ clock: () => now, leaseMs: 1000 }),
    async expire() {
      now += 1001;
    },
    async close() {},
  };
});
