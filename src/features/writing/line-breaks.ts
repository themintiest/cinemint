import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { ELEMENT_STYLES, type ElementType } from "../../core/element-types";
import { charactersPerLine } from "../../core/page-measures";
import type { PageStyle } from "../../core/page-style";
import {
  charactersOf,
  type WordPiece,
  wordPieces,
} from "../../core/word-pieces";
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
  /^[([{]*["'“‘«]*(?:[a-zA-Z\d\u00c0-\u024f\u1e00-\u1eff.,:;'’]|[\u0300-\u036f])*[.,:;!?…)\]}"'”’»]*$/;

/** One character alone, such as a dash between spaces, has no inside. */
const neverBreaks = (word: string) => word.length < 2 || SAFE_WORD.test(word);

/**
 * Characters as wide as the count assumes, in Courier New and in Cinemint Mono.
 * Another font may draw any other character, and much wider. Accents may follow
 * their letter, two at most, as in Vietnamese.
 */
const ONE_WIDE =
  /^(?:[\u0021-\u024f\u1e00-\u1eff\u2010-\u2024\u2026\u2027\u202f\u2030\u2039\u203a\u20a0-\u20bf][\u0300-\u0304\u0306-\u030c\u031b\u0323-\u0328]{0,2})+$/;

/** More than the widest symbol that was measured, 2.3 characters. */
const OTHER_WIDTH = 3;

function mayBeWiderThan(columns: number, text: string): boolean {
  if (ONE_WIDE.test(text)) return false;
  const width = charactersOf(text).reduce(
    (sum, character) => sum + (ONE_WIDE.test(character) ? 1 : OTHER_WIDTH),
    0,
  );
  return width > columns;
}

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
  const shown = parentheses ? `${text})` : text;
  const words: WordPiece[][] = [];
  for (const piece of wordPieces(shown, columns)) {
    const word = words.at(-1);
    if (word?.at(-1)?.isCut) word.push(piece);
    else words.push([piece]);
  }

  const marked: MarkedWord[] = [];
  for (const word of words) {
    const parts = word.map(({ from, to }) => shown.slice(from, to));
    if (parts.length === 1 && parts.every(neverBreaks)) continue;
    // The count does not say where these fit, so the webview wraps the whole
    // word by width.
    if (parts.some((part) => mayBeWiderThan(columns, part))) continue;

    for (const { from, to: end, isCut } of word) {
      const to = Math.min(end, text.length);
      // Formatting splits a piece into several spans. Each but the last must
      // hold on to the next one.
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
