import { describe, expect, test } from "vitest";

import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import {
  BLANK_TITLE_PAGE,
  type ScreenplayDocument,
  type ScreenplayElement,
} from "../../core/screenplay";
import { toScrx } from "./scrx";

const ID = "0b9d7a52-6f0c-4c1e-9a53-3d1f4f6f2a10";
const HEADING_ID = "7c1f0a0e-2b6d-4a43-8d0e-5b1c9a7e6f21";

const withElements = (
  ...elements: Partial<ScreenplayElement>[]
): ScreenplayDocument => ({
  id: ID,
  schemaVersion: 1,
  titlePage: BLANK_TITLE_PAGE,
  pageStyle: DEFAULT_PAGE_STYLE,
  elements: elements.map((element) => ({
    id: HEADING_ID,
    type: "action",
    content: [],
    ...element,
  })),
});

const elementsOf = (text: string) =>
  (JSON.parse(text) as ScreenplayDocument).elements;

test("the file looks exactly like this", () => {
  const document: ScreenplayDocument = {
    ...withElements({
      type: "sceneHeading",
      content: [{ text: "INT. QUÁN CÀ PHÊ - ĐÊM" }],
    }),
    titlePage: { ...BLANK_TITLE_PAGE, title: "Mưa Đêm" },
  };
  expect(toScrx(document)).toBe(`{
  "format": "cinemint",
  "schemaVersion": 1,
  "id": "${ID}",
  "titlePage": {
    "title": "Mưa Đêm",
    "author": "",
    "titleFontSizePt": 12
  },
  "pageStyle": {
    "fontFamily": "Courier New",
    "fontSizePt": 12,
    "pageSize": "A4",
    "showSceneNumbers": true
  },
  "elements": [
    {
      "id": "${HEADING_ID}",
      "type": "sceneHeading",
      "content": [
        {
          "text": "INT. QUÁN CÀ PHÊ - ĐÊM"
        }
      ]
    }
  ]
}
`);
});

test("formatting, centered text, page breaks and line breaks are kept", () => {
  const element: ScreenplayElement = {
    id: HEADING_ID,
    type: "action",
    content: [{ text: "Mưa\n" }, { text: "to", marks: ["bold", "italic"] }],
    centered: true,
    pageBreakBefore: true,
  };
  expect(elementsOf(toScrx(withElements(element)))).toEqual([element]);
});

test("text is in NFC without U+202F, and the document itself does not change", () => {
  const text = "Ti\u202fếng sấm".normalize("NFD");
  const document = withElements({
    content: [{ text }, { text: "\u202f", marks: ["bold"] }],
  });
  document.titlePage = { ...BLANK_TITLE_PAGE, title: text, contact: text };
  const before = structuredClone(document);

  const file = toScrx(document);
  expect(elementsOf(file)[0]?.content).toEqual([
    { text: "Tiếng sấm".normalize("NFC") },
  ]);
  expect((JSON.parse(file) as ScreenplayDocument).titlePage).toEqual({
    ...BLANK_TITLE_PAGE,
    title: "Tiếng sấm".normalize("NFC"),
    contact: "Tiếng sấm".normalize("NFC"),
  });
  expect(document).toEqual(before);
});

describe("refuses", () => {
  const document = withElements({});
  test.each<[string, object]>([
    [
      "an unknown field",
      { ...document, pageStyle: { ...document.pageStyle, zoom: 2 } },
    ],
    ["an unknown field of an element", withElements({ note: "" } as object)],
    ["another schema version", { ...document, schemaVersion: 2 }],
    ["an unknown type", withElements({ type: "note" } as object)],
    ["an element without ID", withElements({ id: undefined })],
  ])("%s", (_name, wrong) => {
    expect(() => toScrx(wrong as ScreenplayDocument)).toThrow();
  });
});
