import { z } from "zod";

import { ELEMENT_TYPES } from "../../core/element-types";
import { SCHEMA_VERSION, type ScreenplayDocument } from "../../core/screenplay";
import { storedText } from "../../core/stored-text";

// Otherwise Zod tries to compile code, which the content security policy blocks.
z.config({ jitless: true });

export const SCRX_EXTENSION = "scrx";

const points = z.number().positive();

// Strict, because an unknown field comes from a newer version of the app, and
// dropping it would delete the writer's data. Any change here needs a new
// schema version.
const scrxSchema = z.strictObject({
  format: z.literal("cinemint"),
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.uuid(),
  titlePage: z.strictObject({
    title: z.string(),
    author: z.string(),
    credit: z.string().optional(),
    contact: z.string().optional(),
    draftDate: z.string().optional(),
    titleFontSizePt: points,
  }),
  pageStyle: z.strictObject({
    fontFamily: z.string(),
    fontSizePt: points,
    pageSize: z.enum(["A4", "Letter"]),
    showSceneNumbers: z.boolean(),
  }),
  elements: z.array(
    z.strictObject({
      id: z.uuid(),
      type: z.enum(ELEMENT_TYPES),
      content: z.array(
        z.strictObject({
          text: z.string(),
          marks: z
            .array(z.enum(["bold", "italic", "underline", "strikethrough"]))
            .optional(),
        }),
      ),
      centered: z.boolean().optional(),
      pageBreakBefore: z.boolean().optional(),
    }),
  ),
});

/** The text of the file. Throws when the document breaks the format. */
export function toScrx(document: ScreenplayDocument): string {
  const { id, schemaVersion, titlePage, pageStyle, elements } = document;
  const file = scrxSchema.parse({
    format: "cinemint",
    schemaVersion,
    id,
    titlePage: Object.fromEntries(
      Object.entries(titlePage).map(([field, value]: [string, unknown]) => [
        field,
        typeof value === "string" ? storedText(value) : value,
      ]),
    ),
    pageStyle,
    elements: elements.map((element) => ({
      ...element,
      content: element.content
        .map((run) => ({ ...run, text: storedText(run.text) }))
        .filter(({ text }) => text !== ""),
    })),
  });
  return `${JSON.stringify(file, null, 2)}\n`;
}
