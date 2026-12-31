// Fails on a color value outside src/shared/theme. Components use the tokens
// defined there, through classes such as `bg-card`.
import console from "node:console";
import { readdirSync, readFileSync } from "node:fs";
import process from "node:process";

const THEME = "src/shared/theme/";
const CHECKED = /\.(?:tsx?|css|html|svg)$/;
// Tests do not ship, and their sample text may contain "#204".
const TEST = /\.test\.tsx?$/;

// The common names only. All 148 would also match ordinary words, such as "tan".
const NAMES =
  "aqua|black|blue|brown|cyan|fuchsia|gold|gray|green|grey|indigo|lime|magenta|maroon|navy|olive|orange|pink|purple|red|silver|teal|violet|white|yellow";

const RULES = [
  {
    // `#1a73e8`, also inside `bg-[#1a73e8]`, but not the entity `&#160;`.
    pattern: /(?<![\w&])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/gi,
    reason: "color value",
  },
  {
    pattern:
      /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|device-cmyk)\(/gi,
    reason: "color function",
  },
  {
    // The CSS function names a color space, unlike a function of our own.
    pattern:
      /(?<![\w-])color\([\s_]*(?:from|srgb|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|--)/gi,
    reason: "color function",
  },
  {
    pattern: new RegExp(`-\\[(?:color:)?(?:${NAMES})\\]`, "gi"),
    reason: "named color in a class",
  },
  {
    // `color: red`, `fill="white"`, `borderColor: "black"`.
    pattern: new RegExp(
      `(?:color|background|fill|stroke|border|outline|shadow)[\\w-]*["']?\\s*[:=][\\s{]*["'\`]?[^;"'\`{}\\n]*(?<![\\w-])(?:${NAMES})(?![\\w-])`,
      "gi",
    ),
    reason: "named color",
  },
  {
    pattern: /--palette-[\w-]+/g,
    reason: "palette color, use a token",
  },
];

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((path) => `src/${path.replaceAll("\\", "/")}`)
  .concat("index.html")
  .filter(
    (path) => CHECKED.test(path) && !TEST.test(path) && !path.startsWith(THEME),
  );

let violations = 0;
for (const path of files) {
  const content = readFileSync(path, "utf8");
  for (const { pattern, reason } of RULES) {
    for (const match of content.matchAll(pattern)) {
      const line = content.slice(0, match.index).split("\n").length;
      console.error(`${path}:${line}: ${reason}: ${match[0]}`);
      violations += 1;
    }
  }
}

if (violations > 0) {
  process.exitCode = 1;
} else {
  console.log(`colors ok: ${files.length} files`);
}
