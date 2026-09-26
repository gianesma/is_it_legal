import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// Design metadata only. This helper never writes outside .superdesign.
const root = process.cwd();
const dir = path.join(root, ".superdesign");
const session = JSON.parse(fs.readFileSync(path.join(dir, "session.json"), "utf8"));
const resultPath = process.argv[2];
if (!resultPath || !/^[a-z0-9-]+\.json$/.test(resultPath)) throw new Error("Invalid result file");
const result = JSON.parse(fs.readFileSync(path.join(dir, resultPath), "utf8"));
const contextFiles = JSON.parse(fs.readFileSync(path.join(dir, "context-files.json"), "utf8"));
const fingerprints = {};
for (const file of contextFiles) {
  const full = fs.realpathSync(path.resolve(root, file));
  if (!full.startsWith(root + path.sep)) throw new Error("Context escapes repository");
  if (/(^|[\\/])(?:\.env[^\\/]*|\.git)(?:[\\/]|$)/.test(file)) throw new Error("Unsafe context");
  fingerprints[file] = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
}
const targetPath = path.join(dir, "resume.json");
const state = fs.existsSync(targetPath)
  ? JSON.parse(fs.readFileSync(targetPath, "utf8"))
  : { schemaVersion: 1, targets: {} };
if (state.schemaVersion !== 1) throw new Error("Unexpected resume schema");
const previous = state.targets["/"] ?? {};
const baselineDraftId = result.baselineDraftId ?? previous.baselineDraftId;
state.targets["/"] = {
  ...previous,
  targetKind: "existing-ui",
  projectId: session.projectId,
  canvasUrl: session.canvasUrl,
  baselineDraftId,
  activeDraftId: baselineDraftId,
  designSystemPath: ".superdesign/design-system.md",
  referenceIds: [session.brandAssets.logo.assetKey],
  brandAssets: session.brandAssets,
  contextFiles,
  fingerprints,
  components: session.components,
  model: session.model,
  drafts: { ...previous.drafts, ...result.drafts },
  updatedAt: new Date().toISOString(),
};
const tempPath = path.join(dir, "resume.pending.json");
fs.writeFileSync(tempPath, JSON.stringify(state, null, 2) + "\n");
fs.renameSync(tempPath, targetPath);
console.log(
  `Saved / target: ${Object.keys(state.targets["/"].drafts).length} drafts; baseline remains active.`,
);
