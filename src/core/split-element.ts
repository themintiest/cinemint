import { ELEMENT_STYLES, type ElementType } from "./element-types";
import { KEY_RULES } from "./enter-and-tab";
import type { ElementValues } from "./screenplay";

/** Where an element with text is split. */
export type SplitPlace = "start" | "middle" | "end";

/**
 * The values of both parts after a split. The part with text keeps the ID and
 * the type, because the ID of a Scene Heading is the identity of its scene.
 */
export function splitElement(
  element: ElementValues,
  place: SplitPlace,
  newId: string,
): [first: ElementValues, second: ElementValues] {
  const { id, type } = element;
  const part = (partId: string, partType: ElementType): ElementValues => ({
    id: partId,
    type: partType,
    ...(element.centered &&
      ELEMENT_STYLES[partType].canBeCentered && { centered: true }),
  });

  const [first, second] =
    place === "start"
      ? [part(newId, type === "sceneHeading" ? "action" : type), part(id, type)]
      : [
          part(id, type),
          part(newId, place === "end" ? KEY_RULES[type].enter : type),
        ];
  if (element.pageBreakBefore) first.pageBreakBefore = true;
  return [first, second];
}
