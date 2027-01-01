// Checks a finished PDF against every rule of spec 6.3. It imports nothing from `src/`
// and works out every line, row and generated text by itself from the screenplay, the
// paper and the size. The layout that the export wrote only says where each page starts
// and where the lines are that show nothing. All text that can be seen, its position
// and the number of pages come from the PDF.
import type { PdfPage } from "./read-pdf.ts";

export interface SourceElement {
  id: string;
  type: string;
  content: { text: string; marks?: string[] }[];
  pageBreakBefore?: boolean;
}

/** Underline and strikethrough are drawn lines, not text, and are not checked. */
type Style = "regular" | "bold" | "italic" | "bold italic";

/** A line as the export wrote it down, with its row on the page. */
export interface LayoutLine {
  elementId: string;
  start: number;
  end: number;
  row: number;
}

export type Rule =
  | "paper and fonts"
  | "characters per line"
  | "lines per page"
  | "baseline"
  | "element positions"
  | "element style"
  | "line breaks and text"
  | "blank lines"
  | "empty elements at the end"
  | "scene numbers"
  | "page numbers"
  | "Scene Heading ends a page"
  | "Subheader, Special or Shot ends a page"
  | "Character ends a page"
  | "two lines after the name"
  | "Parenthetical ends a page"
  | "Transition starts a page"
  | "two lines of Action"
  | "two lines of speech on the new page"
  | "(MORE)"
  | "repeated name"
  | "extension and (CONT'D)"
  | "manual page break"
  | "page ends too early"
  | "generated text is never stored";

export interface Problem {
  rule: Rule;
  page: number;
  message: string;
}

export interface Report {
  problems: Problem[];
  pageCount: number;
  /** What a reader has to find on each page, worked out from the screenplay. */
  expected: ShownRow[][];
  /** What pdf.js found on each page, without page numbers and scene numbers. */
  found: ShownRow[][];
  /** How often a rule moved a page break, and which special situations were met. */
  met: Map<string, number>;
}

/** A row with text. The page number has row -1, and scene numbers are part of the text. */
export interface ShownRow {
  row: number;
  x: number;
  text: string;
}

/** The names of the fonts inside the PDF. */
const fontNames: Record<string, RegExp> = {
  "Courier New": /^[A-Z]{6}\+CourierNewPS(-(Bold|Italic|BoldItalic))?MT$/,
  "Cinemint Mono": /^[A-Z]{6}\+CinemintMono-(Regular|Bold|Italic|BoldItalic)$/,
};

/** Characters per Action line and lines per page. Four rows are the table in the spec. */
const table: Record<string, [characters: number, lines: number]> = {
  "Letter 11": [65, 58],
  "Letter 12": [60, 54],
  "Letter 14": [51, 46],
  "A4 12": [57, 58],
  // Not in the spec. 146.5 mm by 246.2 mm of text, divided by hand.
  "A4 11": [62, 63],
  "A4 14": [49, 49],
};

const paperPoints: Record<string, [width: number, height: number]> = {
  A4: [595.276, 841.89],
  Letter: [612, 792],
};

const inch = 72;
const capitals = /^(sceneHeading|subheader|character|transition|special|shot)$/;
const alwaysBold = /^(sceneHeading|subheader)$/;
const neverStyled = /^(character|transition)$/;
const shotLike = /^(subheader|special|shot)$/;
const inSpeech = /^(character|dialogue|parenthetical)$/;

const styleOf = (isBold: boolean, isItalic: boolean): Style =>
  isBold ? (isItalic ? "bold italic" : "bold") : isItalic ? "italic" : "regular";

/** Text as it looks. pdf.js does not return invisible characters such as a soft hyphen. */
const asSeen = (text: string): string =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/\s/g, " ")
    .trim();
const stylesSeen = (part: { text: string; style: Style }[]): string =>
  part
    .filter(({ text }) => asSeen(text) !== "")
    .map(({ style }) => style)
    .join();

const isContinued = (name: string): boolean => /\(CONT['’]D\)$/i.test(name);

const near = (a: number, b: number, tolerance = 0.05): boolean =>
  Math.abs(a - b) <= tolerance;
const segmenter = new Intl.Segmenter("vi");
const letters = (text: string): string[] =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);

interface Letter {
  text: string;
  style: Style;
  /** Where the letter is in the text of the element. */
  at: number;
}

/** A line of the screenplay as it has to appear. */
interface SourceLine {
  element: number;
  elementId: string;
  start: number;
  end: number;
  type: string;
  text: string;
  /** The same as it is stored, with invisible characters and leading spaces. */
  copied: string;
  /** The style of each letter that can be seen. */
  styles: string;
  isFirst: boolean;
  isManualBreak: boolean;
  blankBefore: number;
  spacesBefore: number;
  x: number;
  sceneNumber: number | undefined;
  speech: number | undefined;
}

/** A row of text found in the PDF. */
interface FoundRow extends ShownRow {
  styles: string;
}

interface PageStart {
  line: number;
  /** The repeated name that the page has to start with. */
  names: string[];
}

export function checkPages(
  elements: SourceElement[],
  pdf: PdfPage[],
  layout: LayoutLine[][],
  paper: string,
  size: number,
  family = "Cinemint Mono",
): Report {
  const problems: Problem[] = [];
  const met = new Map<string, number>();
  const meet = (situation: string): unknown =>
    met.set(situation, (met.get(situation) ?? 0) + 1);
  const report = (rule: Rule, page: number, message: string): unknown =>
    problems.push({ rule, page: page + 1, message });

  const [width, height] = paperPoints[paper] ?? [NaN, NaN];
  const [actionLimit, linesPerPage] = table[`${paper} ${size}`] ?? [NaN, NaN];
  const letterWidth = 0.6 * size;
  const rightMargin = width - inch;
  const characterX = 3.7 * inch;
  const fits = (points: number): number =>
    Math.floor(points / letterWidth + 1e-6);

  // ---- What the screenplay asks for ----

  const limitOf = (type: string): number => {
    if (type === "dialogue") return fits(3.5 * inch);
    if (type === "parenthetical") return fits(2.5 * inch);
    if (type === "character") return fits(rightMargin - characterX);
    return actionLimit;
  };
  const spell = ({ type, content }: Omit<SourceElement, "id">): Letter[] => {
    let at = 0;
    return content.flatMap(({ text, marks = [] }) => {
      const canStyle = !neverStyled.test(type) && !alwaysBold.test(type);
      const style = styleOf(
        alwaysBold.test(type) || (canStyle && marks.includes("bold")),
        canStyle && marks.includes("italic"),
      );
      return letters(text.normalize("NFC")).flatMap((typed) => {
        const shown = capitals.test(type)
          ? letters(typed.toUpperCase())
          : [typed];
        const spelled = shown.map((letter) => ({ text: letter, style, at }));
        at += typed.length;
        return spelled;
      });
    });
  };
  interface Wrapped {
    text: string;
    styles: string;
    at: number;
  }
  const wrap = (type: string, all: Letter[]): Wrapped[] => {
    const lines: Wrapped[] = [];
    const isSpace = (letter: Letter | undefined): boolean =>
      letter?.text === " ";
    const withoutEnd = (part: Letter[]): Letter[] =>
      part.slice(0, part.findLastIndex((letter) => !isSpace(letter)) + 1);
    const add = (part: Letter[], at: number): unknown =>
      lines.push({
        text: part.map(({ text }) => text).join(""),
        styles: stylesSeen(part),
        at,
      });

    let paragraphStart = 0;
    for (let from = 0; from <= all.length;) {
      const newline = all.findIndex((l, i) => i >= from && l.text === "\n");
      const to = newline < 0 ? all.length : newline;
      let rest = withoutEnd(all.slice(from, to));
      let at = all[from]?.at ?? paragraphStart;
      while (true) {
        const isLater = type === "parenthetical" && lines.length > 0;
        const limit = limitOf(type) - (isLater ? 1 : 0);
        if (rest.length <= limit) break;
        const space = rest.slice(0, limit + 1).findLastIndex(isSpace);
        const head = withoutEnd(rest.slice(0, Math.max(space, 0)));
        add(head.length > 0 ? head : rest.slice(0, limit), at);
        rest = rest.slice(head.length > 0 ? space : limit);
        if (head.length > 0)
          rest = rest.slice(rest.findIndex((letter) => !isSpace(letter)));
        at = rest[0]?.at ?? at;
      }
      add(rest, at);
      if (newline < 0) break;
      paragraphStart = (all[newline]?.at ?? 0) + 1;
      from = newline + 1;
    }
    return lines;
  };

  const plain = (element: SourceElement | undefined): string =>
    (element?.content ?? [])
      .map(({ text }) => text)
      .join("")
      .normalize("NFC");
  const isBlank = (element: SourceElement): boolean =>
    /^[ \n]*$/.test(plain(element));

  const all: SourceLine[] = [];
  const speechNames = new Map<number, string>();
  let speech: number | undefined;
  let sceneCount = 0;
  elements.forEach((element, index) => {
    const { type } = element;
    if (type === "character") speech = index;
    else if (!inSpeech.test(type)) speech = undefined;
    else speech ??= index;
    if (type === "character") speechNames.set(index, plain(element).trim());

    const typed = plain(element);
    let spelled = spell(element);
    if (type === "parenthetical")
      spelled = isBlank(element)
        ? []
        : [
            { text: "(", style: "regular", at: 0 },
            ...spelled,
            { text: ")", style: "regular", at: typed.length },
          ];
    if (type === "sceneHeading") sceneCount += 1;
    wrap(type, spelled).forEach(({ text: line, styles, at }, lineIndex, wrapped) => {
      const isFirst = lineIndex === 0;
      // Spaces at the start cannot be seen; they only move the text.
      const text = line.trimStart();
      const spaces = line.length - text.length;
      let x = 1.5 * inch;
      if (type === "character") x = characterX;
      if (type === "dialogue") x = 2.5 * inch;
      if (type === "parenthetical")
        x = 3.1 * inch + (isFirst ? 0 : letterWidth);
      if (type === "transition")
        x = rightMargin - letters(line).length * letterWidth;
      all.push({
        element: index,
        elementId: element.id,
        start: at,
        end: wrapped[lineIndex + 1]?.at ?? typed.length,
        type,
        text: asSeen(text),
        copied: line,
        styles,
        isFirst,
        isManualBreak: isFirst && element.pageBreakBefore === true,
        blankBefore:
          isFirst && !/^(dialogue|parenthetical)$/.test(type) ? 1 : 0,
        spacesBefore: spaces,
        x: x + spaces * letterWidth,
        sceneNumber:
          isFirst && type === "sceneHeading" ? sceneCount : undefined,
        speech,
      });
    });
  });
  const lastWithText = elements.findLastIndex((element) => !isBlank(element));
  const lines = all.filter((line) => line.element <= lastWithText);

  const nameOf = (line: SourceLine | undefined): string =>
    speechNames.get(line?.speech ?? -1) ?? "";
  const sameSpeech = (above: number, below: number): boolean =>
    lines[above]?.speech !== undefined &&
    lines[above]?.speech === lines[below]?.speech;
  /** The repeated name, if a page end before this line cuts a speech that has one. */
  const namesAt = (index: number): string[] => {
    const name = nameOf(lines[index]).toUpperCase();
    // Right after the name nothing has been said yet.
    if (
      !sameSpeech(index - 1, index) ||
      lines[index - 1]?.type === "character" ||
      name === ""
    )
      return [];
    const shown = isContinued(name) ? name : `${name} (CONT'D)`;
    const names = wrap(
      "character",
      spell({ type: "character", content: [{ text: shown }] }),
    );
    // Two lines and (MORE) have to fit under it.
    return names.length + 3 > linesPerPage ? [] : names.map(({ text }) => text);
  };
  const cutsNamedSpeech = (index: number): boolean => namesAt(index).length > 0;

  // ---- What the PDF shows ----

  /** Everything that starts at the Action position has the width of an Action. */
  let widestLine = 0;
  let lowestRow = 0;
  const numbers: { page: number; row: number; x: number; text: string }[] = [];
  const fontStyle = (fontName: string): Style =>
    styleOf(/Bold/.test(fontName), /Italic/.test(fontName));
  const found = pdf.map((page, pageIndex): FoundRow[] => {
    if (!near(page.width, width) || !near(page.height, height))
      report("paper and fonts", pageIndex, `${page.width} by ${page.height}`);

    const headers: string[] = [];
    const rows = new Map<number, typeof page.texts>();
    for (const text of page.texts) {
      if (!near(text.fontSize, size) || !fontNames[family]?.test(text.fontName))
        report(
          "paper and fonts",
          pageIndex,
          `${text.fontName} at ${text.fontSize}`,
        );
      const isHeader = text.baseline < 0.8 * inch;
      const top = isHeader ? 0.5 * inch : inch;
      const row = (text.baseline - 0.8 * size - top) / size;
      if (!near(row, Math.round(row), 0.01) || row < -0.01)
        report("baseline", pageIndex, `"${text.text}" at ${text.baseline}`);
      if (isHeader) {
        headers.push(text.text);
        if (fontStyle(text.fontName) !== "regular")
          report("element style", pageIndex, `${text.text} ${text.fontName}`);
        const end = text.x + letters(text.text).length * letterWidth;
        if (!near(end, rightMargin))
          report("page numbers", pageIndex, `ends at ${end} points`);
      } else {
        const key = Math.round(row);
        rows.set(key, [...(rows.get(key) ?? []), text]);
      }
    }
    const header = pageIndex === 0 ? "" : `${pageIndex + 1}.`;
    if (headers.join("|") !== header)
      report("page numbers", pageIndex, `"${headers.join("|")}"`);

    return [...rows]
      .sort(([a], [b]) => a - b)
      .flatMap(([row, texts]) => {
        if (row >= linesPerPage)
          report("lines per page", pageIndex, `text on line ${row + 1}`);
        lowestRow = Math.max(lowestRow, row + 1);

        const isMargin = ({ x }: { x: number }): boolean =>
          x < 1.5 * inch - 1 || x > rightMargin + 1;
        for (const { x, text, fontName } of texts.filter(isMargin)) {
          numbers.push({ page: pageIndex, row, x, text });
          if (fontStyle(fontName) !== "bold")
            report("scene numbers", pageIndex, `${text} is not bold`);
        }
        const body = texts
          .filter((text) => !isMargin(text))
          .sort((a, b) => a.x - b.x);
        const [first] = body;
        if (first === undefined) return [];

        // Each letter goes to the column where it is drawn, so gaps become spaces.
        const cells: { text: string; style: Style }[] = [];
        for (const { x, text, fontName } of body) {
          const column = (x - first.x) / letterWidth;
          if (!near(column, Math.round(column), 0.1))
            report("element positions", pageIndex, `"${text}" is off the grid`);
          // Invisible characters, such as a soft hyphen, are drawn without any width.
          // The text is not put into NFC here: it has to come out of the PDF that way.
          const drawn = text.replace(/\p{Cf}/gu, "");
          letters(drawn).forEach((letter, offset) => {
            const cell = Math.round(column) + offset;
            if ((cells[cell]?.text ?? " ").trim() !== "" && letter.trim() !== "")
              report(
                "line breaks and text",
                pageIndex,
                `"${text}" is drawn over other text`,
              );
            cells[cell] = { text: letter, style: fontStyle(fontName) };
          });
        }
        const line = Array.from(cells, (cell) => cell?.text ?? " ").join("");
        const text = asSeen(line);
        const x = first.x + line.search(/\S/) * letterWidth;
        if (near(first.x, 1.5 * inch))
          widestLine = Math.max(widestLine, cells.length);
        return [{ row, x, text, styles: stylesSeen(cells.filter(Boolean)) }];
      });
  });

  // ---- The layout must hold exactly these lines, in order ----

  const starts: PageStart[] = [];
  let next = 0;
  let isComplete = true;
  for (const [page, placed] of layout.entries()) {
    const start = { line: next, names: page === 0 ? [] : namesAt(next) };
    if (placed.length === 0 && all.length > 0)
      report("page ends too early", page, "a page without any line");
    else if (page > 0 && next >= lines.length)
      report("empty elements at the end", page, "an extra page");
    for (const line of placed) {
      const isLine = (source: SourceLine | undefined): boolean =>
        source?.elementId === line.elementId &&
        source.start === line.start &&
        source.end === line.end;
      const expected = all[next];
      if (!isLine(expected)) {
        const isDropped = expected?.text === "" && isLine(all[next + 1]);
        report(
          isDropped ? "blank lines" : "line breaks and text",
          page,
          `${JSON.stringify(line)} instead of "${expected?.text ?? "nothing"}"`,
        );
        isComplete = false;
        break;
      }
      const row = rowOf(start, next);
      if (isComplete && line.row !== row)
        report(
          "blank lines",
          page,
          `"${expected?.text}" is on line ${line.row + 1}, not ${row + 1}`,
        );
      next += 1;
    }
    if (!isComplete) break;
    starts.push(start);
  }
  if (isComplete && next < lines.length) {
    report("line breaks and text", layout.length - 1, "the last lines are lost");
    isComplete = false;
  }
  if (pdf.length !== layout.length)
    report(
      "line breaks and text",
      Math.min(pdf.length, layout.length),
      `the PDF has ${pdf.length} pages and the layout ${layout.length}`,
    );

  // Empty elements at the end stay on the last page as far as they fit.
  const lastStart = starts.at(-1);
  if (isComplete && lastStart) {
    let end = lines.length;
    while (
      end < all.length &&
      (end === lastStart.line || !all[end]?.isManualBreak) &&
      rowOf(lastStart, end) < linesPerPage
    )
      end += 1;
    if (end !== next)
      report(
        "empty elements at the end",
        starts.length - 1,
        `${next - lines.length} lines instead of ${end - lines.length}`,
      );
  }

  /** The row of a line on a page with this start. */
  function rowOf({ line, names }: PageStart, index: number): number {
    let row = names.length;
    for (let i = line + 1; i <= index; i += 1)
      row += 1 + (all[i]?.blankBefore ?? 0);
    return row;
  }

  /** The rows of a page that ends before line `end`, without (MORE). */
  function rowsUntil(start: PageStart, end: number): number {
    return rowOf(start, end - 1) + 1;
  }

  /** (MORE) is left out only where a manual page break cuts a speech on a full page. */
  function needsMore(start: PageStart, end: number): boolean {
    return (
      cutsNamedSpeech(end) &&
      !(lines[end]?.isManualBreak && rowsUntil(start, end) >= linesPerPage)
    );
  }

  // ---- The PDF must show the text of these lines, and nothing else ----

  const expected: ShownRow[][] = [];
  const places = new Map<SourceLine, { page: number; row: number }>();
  starts.forEach((start, page) => {
    const end = starts[page + 1]?.line ?? next;
    const visible: { line: SourceLine; row: number }[] = [];
    for (let index = start.line; index < end; index += 1) {
      const line = all[index] as SourceLine;
      const row = rowOf(start, index);
      places.set(line, { page, row });
      if (line.text !== "") visible.push({ line, row });
    }

    const needsMoreHere =
      starts[page + 1] !== undefined && needsMore(start, end);
    // A Scene Heading without text still shows its number on both sides.
    const withNumbers = ({ copied, sceneNumber }: SourceLine): string =>
      [sceneNumber, copied, sceneNumber]
        .filter((part) => part !== undefined && part !== "")
        .join(" ");
    expected.push([
      ...(page === 0 ? [] : [{ row: -1, x: NaN, text: `${page + 1}.` }]),
      ...start.names.map((text, row) => ({ row, x: characterX, text })),
      ...all
        .slice(start.line, end)
        .map((line, index) => ({
          row: rowOf(start, start.line + index),
          x: line.x,
          text: withNumbers(line),
        }))
        .filter(({ text }) => text !== ""),
      ...(needsMoreHere
        ? [{ row: rowsUntil(start, end), x: characterX, text: "(MORE)" }]
        : []),
    ]);

    const shown = [...(found[page] ?? [])];
    const isMore =
      shown.at(-1)?.text === "(MORE)" &&
      visible.at(-1)?.line.text !== "(MORE)";
    const more = isMore ? shown.pop() : undefined;
    const names: FoundRow[] = [];
    while (
      near(shown[0]?.x ?? 0, characterX) &&
      (names.length < start.names.length || shown.length > visible.length)
    )
      names.push(shown.shift() as FoundRow);

    checkNames(page, start, names);
    for (const { text, styles } of [...names, ...(more ? [more] : [])])
      if (/bold|italic/.test(styles))
        report("element style", page, `"${text}" is not regular`);
    if (needsMoreHere) {
      if (!more) report("(MORE)", page, "missing");
      else if (more.row !== rowsUntil(start, end) || !near(more.x, characterX))
        report("(MORE)", page, `on line ${more.row + 1} at ${more.x} points`);
    } else if (more) report("(MORE)", page, "it does not belong here");

    let isShifted = false;
    for (let i = 0; i < Math.max(shown.length, visible.length); i += 1) {
      const text = shown[i];
      const { line, row } = visible[i] ?? {};
      if (!text || !line || row === undefined || text.text !== line.text) {
        report(
          "line breaks and text",
          page,
          `found "${text?.text ?? "nothing"}" instead of "${line?.text ?? "nothing"}"`,
        );
        break;
      }
      if (text.row !== row && !isShifted) {
        report(
          "blank lines",
          page,
          `"${line.text}" is on line ${text.row + 1}, not ${row + 1}`,
        );
        isShifted = true;
      }
      // The font draws a space up to 0.0005 em narrower than it counts.
      const tolerance = 0.05 + line.spacesBefore * 0.0005 * size;
      if (!near(text.x, line.x, tolerance))
        report(
          "element positions",
          page,
          `${line.type} "${line.text}" starts at ${text.x}, not ${line.x}`,
        );
      if (text.styles !== line.styles)
        report("element style", page, `"${line.text}" has the wrong style`);
    }
  });

  function checkNames(page: number, start: PageStart, names: FoundRow[]): void {
    const shown = names.map(({ text }) => text).join(" / ");
    const expected = start.names.map(asSeen).join(" / ");
    if (expected === "" && shown !== "")
      report("repeated name", page, `"${shown}", but no speech is cut`);
    if (expected === "") return;
    if (shown === "") report("repeated name", page, `missing "${expected}"`);
    else if (shown !== expected)
      report(
        "extension and (CONT'D)",
        page,
        `"${shown}" instead of "${expected}"`,
      );
    else if (names.some(({ row }, i) => row !== i))
      report("repeated name", page, "not at the top of the page");

    const name = nameOf(lines[start.line]);
    if (isContinued(name)) meet("cut speech, name already has (CONT'D)");
    else if (name.endsWith(")")) meet("cut speech, name has an extension");
    if (start.names.length > 1)
      meet("cut speech, repeated name takes two lines");
  }

  // ---- The page-break rules ----

  /**
   * The rules that a page end right before line `index` breaks. Empty elements and blank
   * lines count as lines.
   */
  function brokenRules(pageStart: number, index: number): Rule[] {
    const above = lines[index - 1];
    const below = lines[index];
    if (!above || !below) return [];
    const broken: Rule[] = [];
    const isSameElement = above.element === below.element;
    const count = (
      from: number,
      to: number,
      isCounted: (l: SourceLine) => boolean,
    ) => lines.slice(from, to).filter(isCounted).length;

    if (
      above.type === "sceneHeading" &&
      (below.type !== "sceneHeading" || isSameElement)
    )
      broken.push("Scene Heading ends a page");
    if (
      shotLike.test(above.type) &&
      (!shotLike.test(below.type) || isSameElement)
    )
      broken.push("Subheader, Special or Shot ends a page");
    if (above.type === "character") broken.push("Character ends a page");
    if (above.type === "parenthetical")
      broken.push("Parenthetical ends a page");
    if (below.type === "transition") broken.push("Transition starts a page");
    if (isSameElement && above.type === "action") {
      const isThis = (line: SourceLine): boolean =>
        line.element === above.element;
      const before = count(pageStart, index, isThis);
      const after = count(index, lines.length, isThis);
      if (before < 2 || after < 2) broken.push("two lines of Action");
    }
    if (sameSpeech(index - 1, index)) {
      const isSpoken = (line: SourceLine): boolean =>
        line.speech === above.speech && line.type !== "character";
      if (count(pageStart, index, isSpoken) < 2)
        broken.push("two lines after the name");
      const manual = lines.findIndex((l, i) => i > index && l.isManualBreak);
      if (count(index, manual < 0 ? lines.length : manual, isSpoken) < 2)
        broken.push("two lines of speech on the new page");
    }
    return broken;
  }

  starts.forEach((start, page) => {
    const nextStart = starts[page + 1]?.line;
    const pageEnd = nextStart ?? next;
    for (let index = start.line + 1; index < pageEnd; index += 1)
      if (lines[index]?.isManualBreak)
        report("manual page break", page, `ignored before line ${index + 1}`);
    // A page without any line has been reported above.
    if (nextStart === undefined || nextStart === start.line) return;
    if (nextStart >= lines.length) return;

    const above = lines[nextStart - 1] as SourceLine;
    const below = lines[nextStart] as SourceLine;
    const height = (end: number): number =>
      rowsUntil(start, end) + (needsMore(start, end) ? 1 : 0);
    if (height(nextStart) > linesPerPage)
      report("lines per page", page, `uses ${height(nextStart)} lines`);
    const broken = brokenRules(start.line, nextStart);

    if (below.isManualBreak) {
      meet("manual page break");
      if (broken.length > 0) meet("manual page break against a rule");
      if (cutsNamedSpeech(nextStart)) meet("manual page break in a speech");
      if (above.type === "character" && inSpeech.test(below.type))
        meet("manual page break right after the name");
      return;
    }
    for (const rule of broken)
      report(rule, page, `"${above.text}" / "${below.text}"`);

    // Every later end that fits must break a rule, or this page ended too early.
    for (let end = nextStart + 1; end <= lines.length; end += 1) {
      if (rowsUntil(start, end) > linesPerPage) break;
      const isManual = lines[end]?.isManualBreak === true;
      const reasons = isManual ? [] : brokenRules(start.line, end);
      if (height(end) > linesPerPage) {
        if (reasons.length === 0) meet("no room for (MORE)");
      } else if (reasons.length === 0) {
        report(
          "page ends too early",
          page,
          `could end after "${lines[end - 1]?.text}"`,
        );
        break;
      }
      for (const rule of reasons) meet(rule);
    }

    if (above.type === "sceneHeading") meet("page ends between Scene Headings");
    if (shotLike.test(above.type)) {
      meet("page ends between Shots, Subheaders or Specials");
      if (above.type !== below.type)
        meet("page ends between two types of Shot, Subheader or Special");
    }
    if (above.element === below.element && above.type === "action")
      meet("cut Action");
    if (sameSpeech(nextStart - 1, nextStart)) {
      meet(nameOf(below) === "" ? "cut speech without a name" : "cut speech");
      if (sameSpeech(start.line - 1, nextStart))
        meet("speech on three pages or more");
      if (below.type === "parenthetical") meet("cut before a Parenthetical");
      if (!/[.?!]$/.test(above.text)) meet("cut inside a sentence");
    } else if (
      below.type === "character" &&
      rowOf(start, nextStart + 2) < linesPerPage
    )
      meet("whole speech moved");
  });

  // ---- Numbers, and the table in the spec ----

  if (isComplete) {
    const expected = [...places].flatMap(([{ sceneNumber }, { page, row }]) =>
      sceneNumber === undefined
        ? []
        : [`${page + 1}:${row + 1}:${sceneNumber}`],
    );
    const isLeft = ({ x }: { x: number }): boolean => x < width / 2;
    for (const side of ["left", "right"]) {
      const shown = numbers.filter((n) => isLeft(n) === (side === "left"));
      for (const { page, x, text } of shown) {
        const edge = side === "left" ? x : x + text.length * letterWidth;
        if (!near(edge, side === "left" ? 0.75 * inch : width - 0.5 * inch))
          report("scene numbers", page, `${text} is at ${edge} points`);
      }
      const keys = shown.map(
        ({ page, row, text }) => `${page + 1}:${row + 1}:${text}`,
      );
      const wrong = [
        ...new Set(expected).symmetricDifference(new Set(keys)),
        ...keys.filter((key, index) => keys.indexOf(key) !== index),
      ];
      if (wrong.length > 0)
        report(
          "scene numbers",
          Number(wrong[0]?.split(":")[0]) - 1,
          `${side} (page:line:number) ${wrong.slice(0, 4).join(", ")}`,
        );
    }
  }
  met.set("widest Action line", widestLine);
  met.set("lowest line used", lowestRow);
  return { problems, pageCount: pdf.length, expected, found, met };
}

/** The PDF must show these numbers, or the sample did not test the limits. */
export function checkTable(report: Report, paper: string, size: number): void {
  const [characters, lines] = table[`${paper} ${size}`] ?? [NaN, NaN];
  const widest = report.met.get("widest Action line");
  const lowest = report.met.get("lowest line used");
  if (widest !== characters)
    report.problems.push({
      rule: "characters per line",
      page: 0,
      message: `${widest} instead of ${characters}`,
    });
  if (lowest !== lines)
    report.problems.push({
      rule: "lines per page",
      page: 0,
      message: `${lowest} instead of ${lines}`,
    });
}

/** The export must not write (MORE) or a repeated name into the screenplay. */
export function checkStored(before: string, after: string): Problem[] {
  const isStored = before !== after || before.includes("(MORE)");
  return isStored
    ? [
        {
          rule: "generated text is never stored",
          page: 0,
          message: "the screenplay holds generated text or was changed",
        },
      ]
    : [];
}
