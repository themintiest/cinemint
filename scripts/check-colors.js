// Fails on a color value outside src/shared/theme. Components use the tokens
// defined there, through classes such as `bg-card`. Only strings and CSS values
// are checked, so comments, private methods and link targets cannot match.
import console from "node:console";
import { readdirSync, readFileSync } from "node:fs";
import process from "node:process";

import ts from "typescript";

const THEME = "src/shared/theme/";
const CHECKED = /\.(?:tsx?|css|html|svg)$/;
// Tests do not ship, and their sample text may contain "#204".
const TEST = /\.test\.tsx?$/;

// Every named color of CSS.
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
const NAMED = new RegExp(`(?<![a-z\\d.-])(?:${NAMES})(?![a-z\\d-])`, "i");
const ONLY_A_NAME = new RegExp(`^\\s*(?:${NAMES})\\s*$`, "i");
const NAMED_IN_CLASS = new RegExp(
  `(?:-\\[|\\[[a-z-]+:)[^\\]\\s]*?${NAMED.source}[^\\]\\s]*\\]`,
  "i",
);
const VALUES = [
  // `#1a73e8`, also inside `bg-[#1a73e8]`.
  /(?<![a-z\d&])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![a-z\d-])/i,
  /(?<![a-z\d-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|device-cmyk)\(/i,
  // Components use the tokens, never the palette behind them.
  /--palette-[\w-]+/,
  NAMED_IN_CLASS,
];
// Properties and attributes whose value may hold a color among other words.
const STYLE_NAME =
  /^(?:--.*|style|fill|stroke|filter|(?:background|border|outline|columnRule|column-rule|textDecoration|text-decoration|mask).*|(?:box|text)-?shadow|.*color)$/i;

/** Finds a color in the value of `name`, which is a property or an attribute. */
function findColor(value, name = "") {
  const text = value.replace(/url\([^)]*\)/g, "");
  if (/^(?:xlink:)?href$/.test(name)) return undefined;
  for (const pattern of VALUES) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  return STYLE_NAME.test(name) ? NAMED.exec(text)?.[0] : undefined;
}

/** The attribute `style={...}` or the element `<style>`. */
function isStyle(node) {
  return (
    (ts.isJsxAttribute(node) && node.name.getText() === "style") ||
    (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "style")
  );
}

/** The property, attribute or variable that a string is a value of. */
function ownerName(node, source) {
  if (ts.findAncestor(node, isStyle)) return "style";
  for (let at = node.parent; at; at = at.parent) {
    if (
      ts.isPropertyAssignment(at) ||
      ts.isJsxAttribute(at) ||
      ts.isVariableDeclaration(at)
    ) {
      return at.name.getText(source).replace(/^["'[]+|["'\]]+$/g, "");
    }
    // `element.style.border = "..."`
    if (
      ts.isBinaryExpression(at) &&
      at.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(at.left)
    ) {
      return at.left.name.text;
    }
    if (ts.isCallExpression(at)) {
      // `element.style.setProperty("border", "...")`
      const isSetProperty = /\.setProperty$/.test(
        at.expression.getText(source),
      );
      return isSetProperty ? "style" : undefined;
    }
    if (ts.isStatement(at)) return undefined;
  }
  return undefined;
}

const COMPARING = /\.(?:includes|startsWith|endsWith|indexOf|has|get)$/;

/** Words that are only compared, such as `text.includes("orange")`. */
function isPlainWord({ parent }) {
  return (
    (ts.isCallExpression(parent) &&
      COMPARING.test(parent.expression.getText())) ||
    ts.isCaseClause(parent) ||
    ts.isLiteralTypeNode(parent) ||
    (ts.isBinaryExpression(parent) &&
      /^[!=]==?$/.test(parent.operatorToken.getText()))
  );
}

function* colorsInTypeScript(path, content) {
  const source = ts.createSourceFile(
    path,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const nodes = [source];
  for (let node = nodes.pop(); node; node = nodes.pop()) {
    ts.forEachChild(node, (child) => void nodes.push(child));
    if (!ts.isStringLiteralLike(node) && !ts.isTemplateLiteralToken(node)) {
      continue;
    }
    const color =
      findColor(node.text, ownerName(node, source)) ??
      (ONLY_A_NAME.test(node.text) && !isPlainWord(node)
        ? node.text
        : undefined);
    if (color) yield [node.getStart(source), color];
  }
}

function* colorsInCss(content) {
  // Keep the line breaks, so that the line numbers stay right.
  const css = content.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, " "),
  );
  // A selector such as `a:hover {` is not a declaration.
  for (const match of css.matchAll(
    /(?:[\w-]+\s*:|@apply\s)([^;{}]*)(?=[;}])/g,
  )) {
    const color = findColor(match[1], "color");
    if (color) yield [match.index, color];
  }
}

function* colorsInMarkup(content) {
  for (const match of content.matchAll(/(<style[^>]*>)([\s\S]*?)<\/style>/gi)) {
    const start = match.index + match[1].length;
    for (const [index, color] of colorsInCss(match[2])) {
      yield [start + index, color];
    }
  }
  for (const match of content.matchAll(
    /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
  )) {
    const color = findColor(match[2] ?? match[3] ?? match[4], match[1]);
    if (color) yield [match.index, color];
  }
}

function findColors(path, content) {
  if (/\.tsx?$/.test(path)) return colorsInTypeScript(path, content);
  return path.endsWith(".css") ? colorsInCss(content) : colorsInMarkup(content);
}

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((path) => `src/${path.replaceAll("\\", "/")}`)
  .concat("index.html")
  .filter(
    (path) => CHECKED.test(path) && !TEST.test(path) && !path.startsWith(THEME),
  );

let violations = 0;
for (const path of files) {
  const content = readFileSync(path, "utf8");
  for (const [index, color] of findColors(path, content)) {
    const line = content.slice(0, index).split("\n").length;
    console.error(`${path}:${line}: color outside the theme: ${color}`);
    violations += 1;
  }
}

if (violations > 0) {
  process.exitCode = 1;
} else {
  console.log(`colors ok: ${files.length} files`);
}
