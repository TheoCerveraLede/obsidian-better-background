import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import esbuild from "esbuild";

const rootDir = process.cwd();
const testsDir = path.join(rootDir, "tests");
const mockObsidianPath = path.join(testsDir, "mocks", "obsidian.ts");

const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith(".test.ts"))
  .sort()
  .map((name) => path.join(testsDir, name));

if (testFiles.length === 0) {
  console.error("No test files found in tests/");
  process.exit(1);
}

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "better-bg-tests-"));

try {
  const result = await esbuild.build({
    entryPoints: testFiles,
    outdir: outDir,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    sourcemap: "inline",
    outExtension: { ".js": ".mjs" },
    plugins: [
      {
        name: "mock-obsidian",
        setup(build) {
          build.onResolve({ filter: /^obsidian$/ }, () => ({
            path: mockObsidianPath,
          }));
        },
      },
    ],
  });

  if (result.errors.length > 0) {
    process.exit(1);
  }

  const compiledFiles = testFiles.map((filePath) =>
    path.join(outDir, `${path.basename(filePath, ".ts")}.mjs`)
  );

  const run = spawnSync(process.execPath, ["--test", "--test-timeout=5000", ...compiledFiles], {
    stdio: "inherit",
  });

  process.exit(run.status ?? 1);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
