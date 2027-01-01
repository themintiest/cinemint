// The pages of ticket 04, made for paper. All names, places and lines are made up.
import { toBlocks, type Block } from "./blocks.ts";
import { elementCells } from "./cells.ts";
import {
  elementColumn,
  rightSceneNumberInsetUnits,
  type Column,
  type PageGeometry,
} from "./page-geometry.ts";
import { paginate, type Page } from "./paginate.ts";
import { fontStyles } from "./print-fonts.ts";
import type { ElementType, Mark, ScreenplayElement } from "./screenplay.ts";
import { placeText, wrapElement, type PlacedText, type Span } from "./wrap.ts";

type Draft = [type: ElementType, text: string];

const toElements = (prefix: string, drafts: Draft[]): ScreenplayElement[] =>
  drafts.map(([type, text], index) => ({
    id: `${prefix}-${index}`,
    type,
    content: [{ text }],
  }));

/** Blocks whose first Scene Heading has this number, as in the middle of a screenplay. */
function blocksFromScene(
  sceneNumber: number,
  elements: ScreenplayElement[],
  page: PageGeometry,
): Block[] {
  const earlierScenes = Array.from({ length: sceneNumber - 1 }, (): Draft => [
    "sceneHeading",
    "Int. Nhà - Đêm",
  ]);
  const earlier = toElements("earlier", earlierScenes);
  return toBlocks([...earlier, ...elements], page).slice(earlier.length);
}

function plainText(text: string, row: number, page: PageGeometry): PlacedText {
  const cells = [...text].map((character) => ({
    text: character,
    marks: [],
    sourceStart: 0,
  }));
  return placeText(cells, row, elementColumn("action", page), page);
}

function onePage(
  name: string,
  blocks: Block[],
  page: PageGeometry,
  pageNumber?: string,
): Page {
  const pages = paginate(blocks, page.linesPerPage, () => ({
    number: pageNumber ?? "",
    showNumber: pageNumber !== undefined,
  }));
  const [only] = pages;
  if (only === undefined || pages.length !== 1)
    throw new Error(`"${name}" takes ${pages.length} pages.`);
  // Three lines above the text is where the page number stands, 0.5 inch from the top.
  only.marginTexts.push(plainText(name, -3, page));
  return only;
}

// In the heading, Ạ stands directly above each of Ẩ, Ẳ, Ể and Ổ. Moving one letter
// breaks that, so a test checks it. The capitals after it are typed, so they stay
// capitals in an Action.
export const fontPassage: Draft[] = [
  [
    "sceneHeading",
    "Ext. Đại lộ cũ trạm xe ngoại ô, trại hè trường âm nhạc Khu Phẩm Hồng, thẳng ra biển phố cổ - Đêm",
  ],
  [
    "action",
    "ẮẰẲẴ ẤẦẨẪ ẾỀỂỄ ỐỒỔỖ ỚỜỞỠ ỨỪỬỮ ẠẶẬ ẸỆ ỊỌỘỢ ỤỰỴ: GIÓ BẮC\nẮẰẲẴ BIỂN BÁO: ĐƯỜNG BẰNG PHẲNG, NGÕ CHẴN, CẤM RẼ, $5 #1",
  ],
  [
    "action",
    "Hương gỡ tấm bưu thiếp cũ khỏi tường, đọc chậm từng chữ. Ngoài ngõ, tiếng rao đêm nhỏ dần rồi tắt.",
  ],
  ["character", "Ông Khuê (V.O.)"],
  ["dialogue", "Nếu còn giữ bưu thiếp này, nghĩa là cháu vẫn nhớ đường về."],
];

/** The same passage in all four styles, at the same places for every font. */
export function fontPage(family: string, page: PageGeometry): Page {
  const elements = fontStyles.flatMap(({ name }) =>
    toElements(name, fontPassage),
  );
  const blocks = toBlocks(elements, page);
  const perStyle = blocks.length / fontStyles.length;
  const sections = fontStyles.flatMap(({ name, marks }, index): Block[] => {
    const label: Block = {
      blankRowsBefore: 1,
      rowCount: 1,
      lines: [],
      marginTexts: [plainText(`[${family}, ${name}]`, 0, page)],
    };
    const [heading, ...rest] = blocks
      .slice(index * perStyle, (index + 1) * perStyle)
      .map((block) => withMarks(block, marks));
    if (heading === undefined) throw new Error("The passage is empty.");
    return [label, { ...heading, blankRowsBefore: 0 }, ...rest];
  });
  return onePage(family, sections, page);
}

// The samples compare styles, so this replaces the style each element normally has.
function withMarks(block: Block, marks: Mark[]): Block {
  const restyle = <T extends PlacedText>(text: T): T => ({
    ...text,
    spans: text.spans.map((span): Span => ({ ...span, marks })),
  });
  return {
    ...block,
    lines: block.lines.map(restyle),
    marginTexts: block.marginTexts.map(restyle),
  };
}

const ordinaryScene: Draft[] = [
  ["sceneHeading", "Int. Tiệm sửa đồng hồ - Chiều muộn"],
  [
    "action",
    "Căn tiệm hẹp, tường treo kín đồng hồ, mỗi chiếc chạy một giờ khác nhau. THƯ (28) đứng trước quầy, áo mưa còn nhỏ nước. Ông BẢO (65) soi kính lúp vào một chiếc đồng hồ quả quýt.",
  ],
  ["character", "Ông Bảo"],
  ["dialogue", "Chiếc này dừng lâu rồi. Cô lấy nó ở đâu ra vậy?"],
  ["character", "Thư"],
  ["parenthetical", "nhìn ra cửa sổ, tránh né ánh mắt của ông"],
  [
    "dialogue",
    "Của bố cháu. Mẹ cháu cất trong tủ, dưới đáy một chiếc hộp bánh, mười hai năm nay không ai mở.",
  ],
  ["action", "Ông Bảo đặt kính xuống. Tiếng tích tắc trong phòng như to hơn."],
  ["character", "Ông Bảo"],
  ["dialogue", "Bố cô tên gì?"],
  ["character", "Thư"],
  ["dialogue", "Dạ, Lâm."],
  ["parenthetical", "ngập ngừng"],
  ["dialogue", "Người ta hay gọi là Lâm Còi. Bác biết bố cháu ạ?"],
  ["transition", "Cắt sang:"],
  ["sceneHeading", "Ext. Hẻm sau tiệm - Tiếp theo"],
  [
    "action",
    "Mưa đã ngớt. Ông Bảo đẩy cánh cửa gỗ, chỉ tay lên ban công tầng hai của căn nhà đối diện. Một chậu hoa giấy khô, một chiếc ghế mây lật úp.",
  ],
  ["character", "Ông Bảo"],
  [
    "dialogue",
    "Nó ngồi ở kia, chiều nào cũng vậy, tay cầm đúng chiếc đồng hồ này. Rồi một hôm nó sang gõ cửa, nhờ tôi vặn cho kim chạy chậm lại năm phút.",
  ],
  ["character", "Thư"],
  ["parenthetical", "khẽ cười"],
  ["dialogue", "Để làm gì ạ?"],
  ["character", "Ông Bảo"],
  ["dialogue", "Để lúc nào về nhà cũng được mắng ít đi năm phút."],
];

/** What the first writer judges: normal styles, a page number and nothing unusual. */
export const ordinaryPage = (family: string, page: PageGeometry): Page =>
  onePage(
    `${family}, ordinary page`,
    blocksFromScene(14, toElements("ordinary", ordinaryScene), page),
    page,
    "9",
  );

interface Speech {
  name: string;
  parenthetical: string;
  dialogue: string;
}

const dualSpeeches: [left: Speech, right: Speech] = [
  {
    name: "Thư",
    parenthetical: "vừa chạy vừa gọi với theo đoàn tàu",
    dialogue:
      "Bố ơi, đồng hồ chạy lại rồi! Con sửa được rồi, bố nhìn này, kim giây đang chạy!",
  },
  {
    name: "Người soát vé",
    parenthetical: "át tiếng còi",
    dialogue:
      "Cô kia, lùi lại! Đứng sau vạch vàng! Tàu đang chạy, cô nghe thấy không? Lùi lại ngay, nguy hiểm lắm!",
  },
];

/** Two speeches side by side, in one block whose lines share rows. */
export function dualDialogueBlock(page: PageGeometry): Block {
  const characters = (count: number): number =>
    count * page.characterWidthUnits;
  const column = elementColumn("action", page);
  const halfWidth = characters(27);
  const gap = characters(3);

  const halves = dualSpeeches.map((speech, side) => {
    const xUnits = column.xUnits + side * (halfWidth + gap);
    const inset = (left: number, right: number): Column => ({
      xUnits: xUnits + characters(left),
      widthUnits: halfWidth - characters(left + right),
      align: "left",
    });
    const parts: [ElementType, string, Column][] = [
      ["character", speech.name, inset(8, 0)],
      [
        "parenthetical",
        speech.parenthetical,
        { ...inset(4, 3), laterLinesIndentUnits: characters(1) },
      ],
      ["dialogue", speech.dialogue, inset(0, 0)],
    ];
    const lines: Block["lines"] = [];
    for (const [type, text, place] of parts) {
      const id = `dual-${side}-${type}`;
      const cells = elementCells({ id, type, content: [{ text }] });
      lines.push(...wrapElement(id, cells, lines.length, place, page));
    }
    return lines;
  });
  return {
    blankRowsBefore: 1,
    rowCount: Math.max(...halves.map((lines) => lines.length)),
    lines: halves.flat(),
    marginTexts: [],
  };
}

/** One character after the right scene number, so that a longer number also leaves room. */
function marginMark(row: number, page: PageGeometry): PlacedText {
  const xUnits =
    page.widthUnits - rightSceneNumberInsetUnits + page.characterWidthUnits;
  const column: Column = {
    xUnits,
    widthUnits: page.characterWidthUnits,
    align: "left",
  };
  return placeText(
    [{ text: "*", marks: [], sourceStart: 0 }],
    row,
    column,
    page,
  );
}

// The first line of the heading is full, so it comes as close to the number as text can.
const beforeDual: Draft[] = [
  [
    "sceneHeading",
    "Ext. Sân ga Phú Hòa, đường tàu số ba, phía sau nhà kho cũ - Đêm mưa",
  ],
  [
    "action",
    "Đoàn tàu chuyển bánh. Thư chạy dọc sân ga, giơ cao chiếc đồng hồ. NGƯỜI SOÁT VÉ giang tay chặn lại. Hai người nói cùng lúc.",
  ],
];
const afterDual: Draft[] = [
  [
    "action",
    "Con tàu khuất sau khúc cua. Chỉ còn tiếng tích tắc trong lòng bàn tay Thư.",
  ],
  ["character", "Người soát vé"],
  ["dialogue", "Chuyến sau là sáu giờ sáng, cô ạ."],
];

export function dualDialoguePage(family: string, page: PageGeometry): Page {
  const before = blocksFromScene(128, toElements("before", beforeDual), page);
  before[0]?.marginTexts.push(marginMark(0, page));
  return onePage(
    `${family}, two speeches at once and a margin mark`,
    [
      ...before,
      dualDialogueBlock(page),
      ...toBlocks(toElements("after", afterDual), page),
    ],
    page,
  );
}
