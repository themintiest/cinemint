// Puts FreeMono and Cousine with their licenses inside this folder. Git ignores them.
// Courier New is not downloaded or copied: the samples read it from Windows.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const fonts = join(import.meta.dirname, "..", ".fonts");

async function download(url: string, sha256: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Download failed: ${response.status} ${url}`);
  const content = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(content).digest("hex");
  if (actual !== sha256) throw new Error(`Wrong checksum: ${actual} ${url}`);
  return content;
}

// The GNU project's own server. README holds the exception that allows embedding.
async function getFreeMono(): Promise<void> {
  const archive = await download(
    "https://ftp.gnu.org/gnu/freefont/freefont-ttf-20120503.zip",
    "7c85baf1bf82a1a1845d1322112bc6ca982221b484e3b3925022e25b5cae89af",
  );
  const folder = join(fonts, "freemono");
  mkdirSync(folder, { recursive: true });
  const zip = join(folder, "freefont.zip");
  writeFileSync(zip, archive);
  // The tar that comes with Windows reads zip files; the one in Git Bash does not.
  const tar = join(
    process.env["SystemRoot"] ?? "C:\\Windows",
    "System32",
    "tar.exe",
  );
  const wanted = ["*/FreeMono*.ttf", "*/COPYING", "*/README", "*/AUTHORS"];
  execFileSync(tar, [
    ...["-xf", zip, "-C", folder, "--strip-components=1"],
    ...wanted,
  ]);
}

// The Google Fonts repository, at a fixed commit. Version 1.241 is under OFL-1.1.
async function getCousine(): Promise<void> {
  const base =
    "https://raw.githubusercontent.com/google/fonts/e7c22d9f3e219cfd9a1a994a1ba672675034d5a4/ofl/cousine";
  const files = {
    "Cousine-Regular.ttf":
      "1da22250675fc4c42fcf3a9736c44bc0570516105331443b663fd5cfbd1412fe",
    "Cousine-Bold.ttf":
      "17c8a7245156d2253531c9e529474937b09d9f641c5ae7695c5e33f22822eef4",
    "Cousine-Italic.ttf":
      "ea2a76ae3d0ece9cd59f0d30fdc08dd70e8f5f457beee5b0852a7b50c2286c7c",
    "Cousine-BoldItalic.ttf":
      "848e858726fee0ae27b754e4cd6a2755209bf1428a8c91f747696d58c33906c3",
    "OFL.txt":
      "b81c4d4dc0a9f72c9155e78187316e016e2012a8102468804173dc61468b906d",
  };
  const folder = join(fonts, "cousine");
  mkdirSync(folder, { recursive: true });
  await Promise.all(
    Object.entries(files).map(async ([name, sha256]) =>
      writeFileSync(
        join(folder, name),
        await download(`${base}/${name}`, sha256),
      ),
    ),
  );
}

await Promise.all([getFreeMono(), getCousine()]);
console.log(`FreeMono and Cousine are in ${fonts}`);
