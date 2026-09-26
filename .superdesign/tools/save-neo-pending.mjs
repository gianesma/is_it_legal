import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const directory = path.join(root, ".superdesign");
const file = path.join(directory, "resume.json");
const state = JSON.parse(fs.readFileSync(file, "utf8"));
const target = state.targets["/"];
const pending = JSON.parse(fs.readFileSync(path.join(directory, "neo-pending.json"), "utf8"));
const fingerprint = (relative) => {
  const full = fs.realpathSync(path.resolve(root, relative));
  if (!full.startsWith(root + path.sep)) throw new Error("Context path escape");
  return crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
};
// Preserve all remote draft records and baseline/active selections.
target.fingerprints[".superdesign/design-system.md"] = fingerprint(".superdesign/design-system.md");
const contextFiles = [...target.contextFiles, pending.designSystemPath, pending.fontsPath];
target.pendingExplorations = {
  ...target.pendingExplorations,
  "neo-brutalist": {
    ...pending,
    contextFiles,
    fingerprints: Object.fromEntries(contextFiles.map((item) => [item, fingerprint(item)])),
  },
};
target.updatedAt = new Date().toISOString();
const temp = path.join(directory, "resume.pending.json");
fs.writeFileSync(temp, JSON.stringify(state, null, 2) + "\n");
fs.renameSync(temp, file);
console.log(
  "Pending Neo-Brutalist exploration saved; 3 existing drafts and baseline selection unchanged.",
);
