import { ELEMENT_STYLES } from "./element-types";
import type { ElementValues } from "./screenplay";

/** One of two elements that become one. */
export interface Neighbor {
  values: ElementValues;
  /** Whether it brings no text. */
  isEmpty: boolean;
}

/**
 * The values of the element that two neighbors become. The one with text keeps
 * its ID and type, because the ID of a Scene Heading is the identity of its
 * scene. Between equals, the earlier one does.
 */
export function joinElements(
  earlier: Neighbor,
  later: Neighbor,
): ElementValues {
  const { values } = earlier.isEmpty && !later.isEmpty ? later : earlier;
  const { id, type, centered } = values;
  const joined: ElementValues = { id, type };
  if (centered && ELEMENT_STYLES[type].canBeCentered) joined.centered = true;
  // A later page break would otherwise end up above text that was before it.
  if (
    earlier.values.pageBreakBefore ||
    (earlier.isEmpty && later.values.pageBreakBefore)
  ) {
    joined.pageBreakBefore = true;
  }
  return joined;
}
