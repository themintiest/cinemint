// Puts a pinned Typst inside this folder, so nothing is installed on the system.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const url =
  "https://github.com/typst/typst/releases/download/v0.15.1/typst-x86_64-pc-windows-msvc.zip";
const sha256 =
  "19ce3551153c2fe7ee9fa2f95208310c8f4d3209fedb699e0333faf8913f6736";

if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("This script only knows the 64-bit Windows build of Typst.");
}

const response = await fetch(url);
if (!response.ok) throw new Error(`Download failed: ${response.status}`);
const archive = Buffer.from(await response.arrayBuffer());
const actual = createHash("sha256").update(archive).digest("hex");
if (actual !== sha256) throw new Error(`Wrong checksum: ${actual}`);

const folder = join(import.meta.dirname, "..", ".typst");
mkdirSync(folder, { recursive: true });
const zip = join(folder, "typst.zip");
writeFileSync(zip, archive);
// The tar that comes with Windows reads zip files; the one in Git Bash does not.
const tar = join(
  process.env["SystemRoot"] ?? "C:\\Windows",
  "System32",
  "tar.exe",
);
execFileSync(tar, ["-xf", zip, "-C", folder, "--strip-components=1"]);
console.log(
  execFileSync(join(folder, "typst.exe"), ["--version"], {
    encoding: "utf8",
  }).trim(),
);
