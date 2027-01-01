import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { ELEMENT_STYLES, type ElementType } from "../../core/element-types";
import { charactersPerLine } from "../../core/page-measures";
import type { PageStyle } from "../../core/page-style";
import { wordPieces } from "../../core/word-pieces";
import { type ElementNode, elementNodes } from "./elements-in-document";

// The webview wraps the lines itself, in boxes as wide as the count, so typing
// does not redraw a paragraph. It needs help only where it knows other rules:
// it also breaks after a hyphen, for example. Those words get a class, which
// screenplay-page.css turns into the right breaks. The text stays as it is.

/**
 * Words that the webview never breaks inside: Latin letters, digits and accents,
 * with the usual punctuation around them. Most words are like this. Listing a
 * word wrongly as unsafe costs nothing but a <span>.
 */
const SAFE_WORD =
  /^[([{]*["'“‘«]*[\p{Script=Latin}\p{M}\d.,:;'’]*[.,:;!?…)\]}"'”’»]*$/u;

/**
 * Letters that are up to twice as wide as one of a Courier font: those of East
 * Asia, with their punctuation and full-width forms, and emoji.
 */
const WIDE_LETTER =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60\p{Emoji_Presentation}\p{Regional_Indicator}\ufe0f]/u;

export interface MarkedWord {
  from: number;
  to: number;
  className: string;
}

/** The parts of an element that need help, as offsets in its text. */
export function wordsToMark(element: Node, pageStyle: PageStyle): MarkedWord[] {
  const type = element.attrs.elementType as ElementType;
  const { parentheses } = ELEMENT_STYLES[type];
  const text = element.textContent;
  // The ")" counts, and so does the "(", which stands beside every line.
  const columns = charactersPerLine(type, pageStyle) - (parentheses ? 1 : 0);
  const pieces = wordPieces(parentheses ? `${text})` : text, columns);

  const marked: MarkedWord[] = [];
  let isCutBefore = false;
  for (const { from, to: end, isCut } of pieces) {
    const to = Math.min(end, text.length);
    const isPartOfLongWord = isCut || isCutBefore;
    isCutBefore = isCut;
    const word = text.slice(from, to);
    // The count does not say whether these fit. A word that may be too wide is
    // left to the webview, which wraps it by width.
    const mayBeTooWide = isPartOfLongWord || word.length * 2 > columns;
    if (mayBeTooWide && WIDE_LETTER.test(word)) continue;
    // One character alone, such as a dash between spaces, has no inside.
    const isSafe = word.length < 2 || SAFE_WORD.test(word);
    if (from === to || (!isPartOfLongWord && isSafe)) continue;

    // Formatting splits a word into several spans. Each but the last must hold
    // on to the next one.
    element.forEach((run, offset) => {
      const start = Math.max(from, offset);
      const stop = Math.min(to, offset + run.nodeSize);
      if (start >= stop) return;
      const classes = ["unbroken"];
      if (start > from) classes.push("unbroken-joined");
      if (isCut && stop === to) classes.push("unbroken-cut");
      marked.push({ from: start, to: stop, className: classes.join(" ") });
    });
  }
  return marked;
}

interface Range {
  from: number;
  to: number;
}

interface LineBreaksState {
  decorations: DecorationSet;
  /** What changed while an input method was composing, still to be marked. */
  unmarked: Range | null;
}

/** The part of the new document that a transaction changed, in one range. */
function changedRange(tr: Transaction, earlier: Range | null): Range {
  const starts: number[] = [];
  const ends: number[] = [];
  if (earlier) {
    starts.push(tr.mapping.map(earlier.from, -1));
    ends.push(tr.mapping.map(earlier.to, 1));
  }
  tr.mapping.maps.forEach((map, index) => {
    const later = tr.mapping.slice(index + 1);
    map.forEach((_oldStart, _oldEnd, start, end) => {
      starts.push(later.map(start, -1));
      ends.push(later.map(end, 1));
    });
  });
  // A new type moves no text, so the mapping does not know about it.
  const start = tr.before.content.findDiffStart(tr.doc.content);
  const end = tr.before.content.findDiffEnd(tr.doc.content);
  if (start !== null && end) {
    starts.push(start);
    ends.push(start, end.b);
  }
  return { from: Math.min(...starts), to: Math.max(...ends) };
}

const lineBreaksKey = new PluginKey<LineBreaksState>("lineBreaks");

/** Longer than the 20 ms in which the editor itself ends a composition. */
const AFTER_COMPOSING_MS = 50;

export function lineBreaks(pageStyle: PageStyle): Plugin<LineBreaksState> {
  const marksIn = (elements: ElementNode[]) =>
    elements.flatMap(({ node, position }) =>
      wordsToMark(node, pageStyle).map(({ from, to, className }) =>
        Decoration.inline(
          position + 1 + from,
          position + 1 + to,
          { class: className },
          // A composing input method types on inside the span.
          { inclusiveEnd: true },
        ),
      ),
    );

  let view: EditorView | undefined;
  const isComposing = (tr: Transaction) =>
    view?.composing === true || tr.getMeta("composition") !== undefined;

  return new Plugin<LineBreaksState>({
    key: lineBreaksKey,
    state: {
      init: (_config, { doc }) => ({
        decorations: DecorationSet.create(doc, marksIn(elementNodes(doc))),
        unmarked: null,
      }),
      apply(tr, previous) {
        if (!tr.docChanged && !previous.unmarked) return previous;
        const changed = changedRange(tr, previous.unmarked);
        const decorations = previous.decorations.map(tr.mapping, tr.doc);
        // New spans around the letters would end the composition.
        if (isComposing(tr)) return { decorations, unmarked: changed };

        // Only the changed elements: a screenplay has thousands.
        const elements = elementNodes(tr.doc, changed.from, changed.to);
        const old = elements.flatMap(({ node, position }) =>
          decorations.find(position + 1, position + 1 + node.content.size),
        );
        return {
          decorations: decorations.remove(old).add(tr.doc, marksIn(elements)),
          unmarked: null,
        };
      },
    },
    view(created) {
      view = created;
      return {
        destroy() {
          view = undefined;
        },
      };
    },
    props: {
      decorations: (state) => lineBreaksKey.getState(state)?.decorations,
      handleDOMEvents: {
        compositionend(editorView) {
          setTimeout(() => {
            if (editorView.isDestroyed || editorView.composing) return;
            if (lineBreaksKey.getState(editorView.state)?.unmarked) {
              editorView.dispatch(editorView.state.tr);
            }
          }, AFTER_COMPOSING_MS);
          return false;
        },
      },
    },
  });
}

export function createLineBreaks(pageStyle: PageStyle) {
  return Extension.create({
    name: "lineBreaks",
    addProseMirrorPlugins: () => [lineBreaks(pageStyle)],
  });
}
