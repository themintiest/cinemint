import type { ElementType } from "./element-types";

export interface KeyRules {
  /** The type of the line that Enter starts. */
  enter: ElementType;
  /** What Enter turns an empty line into, where that is not `enter`. */
  enterWhenEmpty?: ElementType;
  tab: ElementType;
  /** Whether Shift+Enter adds a line break inside the element. */
  shiftEnterBreaksLine: boolean;
}

/** The one place that says what Enter, Tab and Shift+Enter do in each type. */
export const KEY_RULES: Readonly<Record<ElementType, Readonly<KeyRules>>> = {
  sceneHeading: { enter: "action", tab: "action", shiftEnterBreaksLine: false },
  action: { enter: "action", tab: "character", shiftEnterBreaksLine: true },
  character: {
    enter: "dialogue",
    // So that Enter twice after Dialogue returns to Action.
    enterWhenEmpty: "action",
    tab: "transition",
    shiftEnterBreaksLine: false,
  },
  dialogue: {
    enter: "character",
    tab: "parenthetical",
    shiftEnterBreaksLine: true,
  },
  parenthetical: {
    enter: "dialogue",
    tab: "dialogue",
    shiftEnterBreaksLine: false,
  },
  transition: {
    enter: "sceneHeading",
    tab: "sceneHeading",
    shiftEnterBreaksLine: false,
  },
  subheader: { enter: "action", tab: "character", shiftEnterBreaksLine: false },
  shot: { enter: "action", tab: "character", shiftEnterBreaksLine: false },
  special: { enter: "action", tab: "character", shiftEnterBreaksLine: false },
};

/** The type that an empty line gets from Enter. An Action stays an Action. */
export function typeAfterEnterOnEmpty(type: ElementType): ElementType {
  const { enter, enterWhenEmpty = enter } = KEY_RULES[type];
  return enterWhenEmpty;
}
