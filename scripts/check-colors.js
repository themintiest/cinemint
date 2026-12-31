// Fails on a color value outside src/shared/theme. Components use the tokens
// defined there, through classes such as `bg-card`.
import console from "node:console";
import { readdirSync, readFileSync } from "node:fs";
import process from "node:process";

const THEME = "src/shared/theme/";
const CHECKED = /\.(?:tsx?|css|html|svg)$/;
// Tests do not ship, and their sample text may contain "#204".
const TEST = /\.test\.tsx?$/;

// Every named color of CSS. They count only where a color is expected, because
// some, such as "tan" and "snow", are also ordinary words.
const NAMES = `
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond
  blue blueviolet brown burlywood cadetblue chartreuse chocolate coral
  cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
  darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid
  darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey
  darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
  firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod
  gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki
  lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon
  lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue
  lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue
  mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen
  mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin
  navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod
  palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
  powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon
  sandybrown seagreen seashell sienna silver skyblue slateblue slategray
  slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet
  wheat white whitesmoke yellow yellowgreen`
  .trim()
  .split(/\s+/)
  .join("|");

// Tailwind writes a space as `_`, so `_` does not belong to a word here.
const NAME = `(?<![a-z\\d.-])(?:${NAMES})(?![a-z\\d-])`;

const RULES = [
  {
    // `#1a73e8`, also inside `bg-[#1a73e8]`, but not the entity `&#160;`.
    pattern:
      /(?<![a-z\d&])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![a-z\d-])/gi,
    reason: "color value",
  },
  {
    pattern:
      /(?<![a-z\d-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|device-cmyk)\(/gi,
    reason: "color function",
  },
  {
    // The CSS function names a color space, unlike a function of our own.
    pattern:
      /(?<![a-z\d-])color\([\s_]*(?:from|srgb|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|--)/gi,
    reason: "color function",
  },
  {
    // `bg-[red]`, `border-[1px_solid_red]`, `[--x:red]`.
    pattern: new RegExp(
      `(?:-\\[|\\[[a-z-]+:)[^\\]\\s]*?${NAME}[^\\]\\s]*\\]`,
      "gi",
    ),
    reason: "named color in a class",
  },
  {
    // Any CSS value, up to the end of its declaration.
    only: /\.css$/,
    pattern: new RegExp(`(?<=[\\w-]\\s*):[^;{}]*?${NAME}(?=[^{}]*[;}])`, "gi"),
    reason: "named color",
  },
  {
    // `fill="white"`, `color: on ? "red" : "blue"`. The value may hold braces, as
    // in `${width}px`. It ends at a semicolon, at a comma at the end of a line,
    // or at the next JSX attribute.
    only: /\.(?!css$)\w+$/,
    pattern: new RegExp(
      `(?:color|background|fill|stroke|border|outline|shadow|filter|decoration|--[\\w-]+)[\\w-]*["'\\]]*\\s*[:=][\\s{]*(?:\\$?\\{[^{}]*\\}|(?!\\s[\\w-]+=["{])[^;{},]|,(?!\\s*\\n))*?${NAME}`,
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
  for (const { only, pattern, reason } of RULES) {
    if (only && !only.test(path)) continue;
    for (const match of content.matchAll(pattern)) {
      const line = content.slice(0, match.index).split("\n").length;
      console.error(
        `${path}:${line}: ${reason}: ${match[0].replace(/\s+/g, " ")}`,
      );
      violations += 1;
    }
  }
}

if (violations > 0) {
  process.exitCode = 1;
} else {
  console.log(`colors ok: ${files.length} files`);
}
