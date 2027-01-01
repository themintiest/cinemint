// Checks a finished PDF against every rule of spec 6.3. Independent on purpose: it knows
// only the screenplay, the paper and the size, and imports nothing from `src/`.
import type { PdfPage } from "./read-pdf.ts";

export interface SourceElement {
  type: string;
  content: { text: string }[];
  pageBreakBefore?: boolean;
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
  /** How often a rule moved a page break, and which special situations were met. */
  met: Map<string, number>;
}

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
const shotLike = /^(subheader|special|shot)$/;
const inSpeech = /^(character|dialogue|parenthetical)$/;

const near = (a: number, b: number, tolerance = 0.05): boolean =>
  Math.abs(a - b) <= tolerance;
const segmenter = new Intl.Segmenter("vi");
const letters = (text: string): string[] =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);

/** A line of the screenplay as it has to appear. */
interface SourceLine {
  element: number;
  type: string;
  text: string;
  isFirst: boolean;
  isManualBreak: boolean;
  blankBefore: number;
  x: number;
  sceneNumber: number | undefined;
  speech: number | undefined;
}

/** A row of text found in the PDF. */
interface FoundRow {
  row: number;
  x: number;
  text: string;
  allBold: boolean;
}

interface PageStart {
  line: number;
  nameRows: number;
}

export function checkPages(
  elements: SourceElement[],
  pdf: PdfPage[],
  paper: string,
  size: number,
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
  const wrap = (type: string, text: string): string[] => {
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
      let rest = letters(paragraph.replace(/ +$/, ""));
      while (true) {
        const isLater = type === "parenthetical" && lines.length > 0;
        const limit = limitOf(type) - (isLater ? 1 : 0);
        if (rest.length <= limit) break;
        const space = rest.slice(0, limit + 1).lastIndexOf(" ");
        const head = rest.slice(0, Math.max(space, 0)).join("").trimEnd();
        if (head === "") {
          lines.push(rest.slice(0, limit).join(""));
          rest = rest.slice(limit);
        } else {
          lines.push(head);
          rest = letters(rest.slice(space).join("").trimStart());
        }
      }
      lines.push(rest.join(""));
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

    let text = plain(element);
    if (capitals.test(type)) text = text.toUpperCase();
    if (type === "parenthetical") text = isBlank(element) ? "" : `(${text})`;
    if (type === "sceneHeading") sceneCount += 1;
    wrap(type, text).forEach((line, lineIndex) => {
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
        type,
        text,
        isFirst,
        isManualBreak: isFirst && element.pageBreakBefore === true,
        blankBefore:
          isFirst && !/^(dialogue|parenthetical)$/.test(type) ? 1 : 0,
        x: x + spaces * letterWidth,
        sceneNumber:
          isFirst && type === "sceneHeading" ? sceneCount : undefined,
        speech,
      });
    });
  });
  const lastWithText = elements.findLastIndex((element) => !isBlank(element));
  const lines = all.filter((line) => line.element <= lastWithText);
  const linesAtEnd = all.slice(lines.length);

  const nameOf = (line: SourceLine | undefined): string =>
    speechNames.get(line?.speech ?? -1) ?? "";
  const sameSpeech = (above: number, below: number): boolean =>
    lines[above]?.speech !== undefined &&
    lines[above]?.speech === lines[below]?.speech;
  /** A page that ends before this line needs (MORE), and the next one the name. */
  const cutsNamedSpeech = (index: number): boolean =>
    sameSpeech(index - 1, index) &&
    lines[index]?.type !== "character" &&
    nameOf(lines[index]) !== "";

  // ---- What the PDF shows ----

  /** Everything that starts at the Action position has the width of an Action. */
  let widestLine = 0;
  let lowestRow = 0;
  const numbers: { page: number; row: number; x: number; text: string }[] = [];
  const found = pdf.map((page, pageIndex): FoundRow[] => {
    if (!near(page.width, width) || !near(page.height, height))
      report("paper and fonts", pageIndex, `${page.width} by ${page.height}`);

    const headers: string[] = [];
    const rows = new Map<number, typeof page.texts>();
    for (const text of page.texts) {
      if (!near(text.fontSize, size) || !/CinemintMono/.test(text.fontName))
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
          if (!/Mono-Bold$/.test(fontName))
            report("scene numbers", pageIndex, `${text} is not bold`);
        }
        const body = texts
          .filter((text) => !isMargin(text))
          .sort((a, b) => a.x - b.x);
        const [first] = body;
        if (first === undefined) return [];

        // Each letter goes to the column where it is drawn, so gaps become spaces.
        const cells: string[] = [];
        for (const { x, text } of body) {
          const column = (x - first.x) / letterWidth;
          if (!near(column, Math.round(column), 0.1))
            report("element positions", pageIndex, `"${text}" is off the grid`);
          letters(text.normalize("NFC")).forEach((letter, offset) => {
            cells[Math.round(column) + offset] = letter;
          });
        }
        const text = Array.from(cells, (letter) => letter ?? " ").join("");
        if (near(first.x, 1.5 * inch))
          widestLine = Math.max(widestLine, cells.length);
        const allBold = body.every(({ fontName }) => /Bold/.test(fontName));
        return [{ row, x: first.x, text: text.trimEnd(), allBold }];
      });
  });

  // ---- Find each line of the screenplay in the PDF ----

  const starts: PageStart[] = [{ line: 0, nameRows: 0 }];
  const places = new Map<SourceLine, { page: number; row: number }>();
  let isComplete = true;
  {
    let page = 0;
    let next = 0;
    let shift = 0;
    let previous = -1;
    for (const [index, line] of lines.entries()) {
      // Empty lines cannot be seen. They are placed when the text after them is found.
      if (line.text === "") continue;
      let start = starts.at(-1) as PageStart;
      let row = found[page]?.[next];

      if (row?.text !== line.text) {
        let more = row?.text === "(MORE)" ? row : undefined;
        if (more) row = found[page]?.[(next += 1)];
        if (row) {
          report(
            "line breaks and text",
            page,
            `found "${row.text}" instead of "${line.text}"`,
          );
          isComplete = false;
          break;
        }
        page += 1;
        // A page can hold only lines that cannot be seen, in a speech under the name.
        for (let rows = found[page]; rows !== undefined; rows = found[page]) {
          const isBlank = rows.every(
            ({ x, text }) => near(x, characterX) && text !== line.text,
          );
          const blank = isBlank ? blankPageStart(start, index) : undefined;
          if (blank === undefined) break;
          const nameRows = rows.filter(({ text }) => text !== "(MORE)");
          const end = rowAfter(start, blank);
          checkGeneratedText(page - 1, blank, end, more, nameRows);
          more = rows.find(({ text }) => text === "(MORE)");
          start = { line: blank, nameRows: nameRows.length };
          starts.push(start);
          page += 1;
        }
        next = 0;
        shift = 0;
        const top = found[page] ?? [];
        const names: FoundRow[] = [];
        if (sameSpeech(previous, index) || top[0]?.text !== line.text) {
          while (near(top[next]?.x ?? 0, characterX) && next < 4)
            names.push(top[next++] as FoundRow);
        }
        row = top[next];
        if (row?.text !== line.text) {
          report(
            "line breaks and text",
            page,
            `found "${row?.text ?? "nothing"}" instead of "${line.text}"`,
          );
          isComplete = false;
          break;
        }

        let first = index;
        const top0 = names.length;
        // Blank lines that have no room on the old page belong to the new one.
        while (
          first > Math.max(previous, start.line) + 1 &&
          (rowOf(first, top0, index) < row.row ||
            rowsUsed(start, first) > linesPerPage)
        )
          first -= 1;
        checkGeneratedText(
          page - 1,
          first,
          rowAfter(start, first),
          more,
          names,
        );
        start = { line: first, nameRows: top0 };
        starts.push(start);
      }

      const expected = rowOf(start.line, start.nameRows, index) + shift;
      if (row.row !== expected) {
        report(
          "blank lines",
          page,
          `"${line.text}" is on line ${row.row + 1}, not ${expected + 1}`,
        );
        shift += row.row - expected;
      }
      if (!near(row.x, line.x))
        report(
          "element positions",
          page,
          `${line.type} "${line.text}" starts at ${row.x}, not ${line.x}`,
        );
      if (alwaysBold.test(line.type) && !row.allBold)
        report("element style", page, `"${line.text}" is not bold`);
      next += 1;
      previous = index;
    }
    if (isComplete) {
      const rest = found[page]?.[next];
      if (rest) report("line breaks and text", page, `extra "${rest.text}"`);
      if (pdf.length > page + 1)
        report("empty elements at the end", page + 1, "an extra page");
    }
  }

  /** The row of a line on a page that starts with line `first` under the name. */
  function rowOf(first: number, nameRows: number, index: number): number {
    let row = nameRows;
    for (let i = first + 1; i <= index; i += 1)
      row += 1 + (lines[i]?.blankBefore ?? 0);
    return row;
  }

  /** The row under the last line of a page that ends before line `end`. */
  function rowAfter(start: PageStart, end: number): number {
    return rowOf(start.line, start.nameRows, end - 1) + 1;
  }

  /** The same with (MORE), if the page needs it. */
  function rowsUsed(start: PageStart, end: number): number {
    return rowAfter(start, end) + (cutsNamedSpeech(end) ? 1 : 0);
  }

  /** Where a page without visible text starts: a manual break, or a full page. */
  function blankPageStart(start: PageStart, until: number): number | undefined {
    for (let i = start.line + 1; i <= until; i += 1) {
      if (lines[i]?.isManualBreak) return i;
      if (rowsUsed(start, i + 1) <= linesPerPage) continue;
      while (i > start.line + 1 && brokenRules(start.line, i).length > 0)
        i -= 1;
      return i;
    }
    return undefined;
  }

  function checkGeneratedText(
    page: number,
    index: number,
    rowAfterText: number,
    more: FoundRow | undefined,
    names: FoundRow[],
  ): void {
    const shown = names.map(({ text }) => text).join(" / ");
    if (!cutsNamedSpeech(index)) {
      if (more) report("(MORE)", page, "no speech is cut here");
      if (names.length > 0)
        report("repeated name", page + 1, `"${shown}", but no speech is cut`);
      return;
    }
    if (!more) report("(MORE)", page, "missing");
    else if (more.row !== rowAfterText || !near(more.x, characterX))
      report("(MORE)", page, `on line ${more.row + 1} at ${more.x} points`);

    const name = nameOf(lines[index]).toUpperCase();
    const isContinued = /\(CONT['’]D\)$/.test(name);
    const expected = wrap("character", isContinued ? name : `${name} (CONT'D)`);
    if (names.length === 0)
      report("repeated name", page + 1, `missing "${expected.join(" / ")}"`);
    else if (shown !== expected.join(" / "))
      report(
        "extension and (CONT'D)",
        page + 1,
        `"${shown}" instead of "${expected.join(" / ")}"`,
      );
    else if (names.some(({ row }, i) => row !== i))
      report("repeated name", page + 1, "not at the top of the page");

    if (isContinued) meet("cut speech, name already has (CONT'D)");
    else if (name.endsWith(")")) meet("cut speech, name has an extension");
    if (expected.length > 1) meet("cut speech, repeated name takes two lines");
  }

  // ---- The page-break rules ----

  /**
   * The rules that a page end right before line `index` breaks. An empty element counts
   * as a line here, which the spec leaves open.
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
    if (shotLike.test(above.type))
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
    const pageEnd = nextStart ?? (isComplete ? lines.length : start.line);
    for (let index = start.line; index < pageEnd; index += 1) {
      const line = lines[index] as SourceLine;
      places.set(line, {
        page,
        row: rowOf(start.line, start.nameRows, index),
      });
      if (index > start.line && line.isManualBreak)
        report("manual page break", page, `ignored before "${line.text}"`);
    }
    if (nextStart === undefined) return;

    const above = lines[nextStart - 1] as SourceLine;
    const below = lines[nextStart] as SourceLine;
    const rowsUntil = (index: number): number =>
      rowOf(start.line, start.nameRows, index - 1) +
      1 +
      (cutsNamedSpeech(index) ? 1 : 0);
    if (rowsUntil(nextStart) > linesPerPage)
      report("lines per page", page, `uses ${rowsUntil(nextStart)} lines`);
    const broken = brokenRules(start.line, nextStart);

    if (below.isManualBreak) {
      meet("manual page break");
      if (broken.length > 0) meet("manual page break against a rule");
      if (cutsNamedSpeech(nextStart)) meet("manual page break in a speech");
      return;
    }
    for (const rule of broken)
      report(rule, page, `"${above.text}" / "${below.text}"`);

    // Every later end that fits must break a rule, or this page ended too early.
    for (let end = nextStart + 1; end <= lines.length; end += 1) {
      if (rowOf(start.line, start.nameRows, end - 1) >= linesPerPage) break;
      const isManual = lines[end]?.isManualBreak === true;
      const reasons = isManual ? [] : brokenRules(start.line, end);
      if (end < lines.length && rowsUntil(end) > linesPerPage) {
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
      if (isManual) break;
    }

    if (above.type === "sceneHeading") meet("page ends between Scene Headings");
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
      rowOf(start.line, start.nameRows, nextStart + 2) < linesPerPage
    )
      meet("whole speech moved");
  });

  // ---- Numbers, and the table in the spec ----

  if (isComplete) {
    // Empty elements at the end stay on the last page as far as they fit.
    const last = lines.at(-1);
    const end = (last && places.get(last)) ?? { page: 0, row: -1 };
    let { row } = end;
    for (const [index, line] of linesAtEnd.entries()) {
      const isAtTop = index === 0 && !last;
      row += 1 + (isAtTop ? 0 : line.blankBefore);
      if (row >= linesPerPage || (line.isManualBreak && !isAtTop)) break;
      places.set(line, { page: end.page, row });
    }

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
      const keys = new Set(
        shown.map(({ page, row, text }) => `${page + 1}:${row + 1}:${text}`),
      );
      const wrong = [...new Set(expected).symmetricDifference(keys)];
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
  return { problems, pageCount: pdf.length, met };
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
