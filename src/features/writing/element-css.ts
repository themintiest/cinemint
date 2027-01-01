import {
  ELEMENT_STYLES,
  ELEMENT_TYPES,
  type ElementType,
  PAGE_MARGIN_INCHES,
} from "../../core/element-types";
import { charactersPerLine, paperSizeInches } from "../../core/page-measures";
import { BUNDLED_FONT, type PageStyle } from "../../core/page-style";

function rulesFor(type: ElementType, pageStyle: PageStyle): string {
  const style = ELEMENT_STYLES[type];
  const element = `[data-element-type="${type}"]`;
  const position =
    style.align === "right"
      ? `margin-left: auto;
  margin-right: ${PAGE_MARGIN_INCHES.right}in;`
      : `margin-left: ${style.startInches}in;`;
  // A third of a character more than the count: enough for the small
  // differences between fonts, and too little for one more character.
  const width = `calc(${charactersPerLine(type, pageStyle)}ch + 1ch / 3)`;

  const rules = [
    `${element} {
  ${position}
  width: ${width};
  margin-top: ${style.blankLinesBefore}lh;
  text-align: ${style.align};
  text-transform: ${style.capitals ? "uppercase" : "none"};
  font-weight: ${style.bold ? "bold" : "normal"};
}`,
  ];
  if (!style.showsFormatting) {
    rules.push(`${element} :is(strong, em, u, s) {
  font: inherit;
  text-decoration: none;
}`);
  }
  if (style.parentheses) {
    rules.push(
      `${element}::before { content: "("; }`,
      `${element}::after { content: ")"; }`,
    );
  }
  return rules.join("\n");
}

function pageRule(pageStyle: PageStyle, shownFont: string): string {
  const { width, height } = paperSizeInches(pageStyle.pageSize);
  // The bundled font also draws single letters that the shown font lacks.
  const fonts = [shownFont, BUNDLED_FONT].map((font) => JSON.stringify(font));
  return `.screenplay-page {
  width: ${width}in;
  min-height: ${height}in;
  padding-top: ${PAGE_MARGIN_INCHES.top}in;
  padding-bottom: ${PAGE_MARGIN_INCHES.bottom}in;
  font-family: ${fonts.join(", ")}, monospace;
  font-size: ${pageStyle.fontSizePt}pt;
}`;
}

/**
 * The style sheet of the page and the nine elements, built from the table in
 * core. Lines are as long as the page style says, whichever font is shown.
 */
export function screenplayCss(pageStyle: PageStyle, shownFont: string): string {
  return `@layer components {
${pageRule(pageStyle, shownFont)}
${ELEMENT_TYPES.map((type) => rulesFor(type, pageStyle)).join("\n")}
}`;
}
