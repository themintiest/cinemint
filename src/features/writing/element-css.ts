import {
  ELEMENT_STYLES,
  ELEMENT_TYPES,
  type ElementType,
  PAGE_MARGIN_INCHES,
} from "../../core/element-types";

function rulesFor(type: ElementType): string {
  const style = ELEMENT_STYLES[type];
  const element = `[data-element-type="${type}"]`;
  const position =
    style.widthInches === "toRightMargin"
      ? `margin-right: ${PAGE_MARGIN_INCHES.right}in;`
      : `width: ${style.widthInches}in;`;

  const rules = [
    `${element} {
  margin-left: ${style.startInches}in;
  ${position}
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

/** The style sheet of the nine elements, built from the table in core. */
export const elementCss = `@layer components {
${ELEMENT_TYPES.map(rulesFor).join("\n")}
}`;
