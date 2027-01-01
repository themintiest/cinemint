import { describe, expect, test } from "vitest";

import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import {
  BLANK_TITLE_PAGE,
  type ScreenplayDocument,
  type ScreenplayElement,
} from "../../core/screenplay";
import { fromScrx, toScrx } from "./scrx";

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

describe("reading", () => {
  const document: ScreenplayDocument = {
    ...withElements(
      { type: "sceneHeading", content: [{ text: "INT. HUẾ - ĐÊM" }] },
      {
        id: "3f0c8a52-91b7-4d3e-8c11-0a6d2b7e9f44",
        content: [{ text: "Mưa\n" }, { text: "to", marks: ["bold", "italic"] }],
        centered: true,
        pageBreakBefore: true,
      },
    ),
    titlePage: {
      ...BLANK_TITLE_PAGE,
      title: "Mưa Đêm",
      credit: "Viết bởi",
      contact: "Huế",
      draftDate: "2027",
    },
    pageStyle: {
      fontFamily: "Courier Prime",
      fontSizePt: 11.5,
      pageSize: "Letter",
      showSceneNumbers: false,
    },
  };
  const valid = JSON.parse(toScrx(document)) as Record<string, unknown>;
  const read = (content: unknown) => fromScrx(JSON.stringify(content));

  test("gives exactly the screenplay that was written", () => {
    expect(fromScrx(toScrx(document))).toEqual({ status: "read", document });
  });

  test("brings text to NFC, gives each element its own ID and repairs an empty list", () => {
    const title = "Mưa Đêm ở Huế";
    const result = read({
      ...valid,
      titlePage: { ...BLANK_TITLE_PAGE, title: title.normalize("NFD") },
      elements: [1, 2].map(() => ({
        id: HEADING_ID,
        type: "action",
        content: [{ text: title.normalize("NFD") }],
      })),
    });
    if (result.status !== "read") throw new Error(result.status);
    const { titlePage, elements } = result.document;
    expect(titlePage.title).toBe(title.normalize("NFC"));
    expect(elements.map(({ content }) => content)).toEqual([
      [{ text: title.normalize("NFC") }],
      [{ text: title.normalize("NFC") }],
    ]);
    expect(elements[0]?.id).toBe(HEADING_ID);
    expect(elements[1]?.id).not.toBe(HEADING_ID);

    expect(read({ ...valid, elements: [] })).toMatchObject({
      status: "read",
      document: { elements: [{ type: "sceneHeading", content: [] }] },
    });
  });

  test("recognizes a newer version, whatever else it changed", () => {
    expect(
      read({ format: "cinemint", schemaVersion: 2, scenes: { a: 1 } }),
    ).toEqual({ status: "newerVersion" });
  });

  const text = toScrx(document);
  test.each<[string, string]>([
    ["nothing", ""],
    ["only zeros", "\0".repeat(200)],
    ["half of a file", text.slice(0, text.length / 2)],
    ["something after the end", `${text}}`],
    ["another text", "Mưa Đêm"],
    ["null", "null"],
    ["a list", `[${text}]`],
    ["another format", JSON.stringify({ ...valid, format: "other" })],
    [
      "a newer version of another format",
      JSON.stringify({ format: "other", schemaVersion: 2 }),
    ],
    ["no version", JSON.stringify({ ...valid, schemaVersion: undefined })],
    ["version 0", JSON.stringify({ ...valid, schemaVersion: 0 })],
    ["version 1.5", JSON.stringify({ ...valid, schemaVersion: 1.5 })],
    ["version 2 as text", JSON.stringify({ ...valid, schemaVersion: "2" })],
    ["an unknown field", JSON.stringify({ ...valid, notes: [] })],
    ["no elements", JSON.stringify({ ...valid, elements: undefined })],
    [
      "an unknown type",
      text.replace('"type": "sceneHeading"', '"type": "note"'),
    ],
    ["an unknown mark", text.replace('"bold"', '"blink"')],
    ["a font size of 0", text.replace("11.5", "0")],
    ["an endless font size", text.replace("11.5", "1e999")],
  ])("%s is damaged", (_name, content) => {
    expect(content).not.toBe(text);
    expect(fromScrx(content)).toEqual({ status: "damaged" });
  });
});
