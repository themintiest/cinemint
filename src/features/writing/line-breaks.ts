import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { ELEMENT_STYLES, type ElementType } from "../../core/element-types";
import { charactersPerLine } from "../../core/page-measures";
import type { PageStyle } from "../../core/page-style";
import { AFTER_COMPOSING_MS } from "./composition";
import { type ElementNode, elementNodes } from "./elements-in-document";

// The webview wraps the lines itself, in boxes as wide as the count, and cuts a
// word that is longer than the line. But it also breaks lines after a hyphen, for
// example. Before each letter where it could do that, a <span> starts with an
// invisible character that holds the word together (screenplay-page.css). A span
// never starts with a word: at the start of a line, the webview would put the
// cursor at the end of the line above. The text stays as it is.

/**
 * Words that the webview never breaks inside: Latin letters, digits and accents,
 * with the usual punctuation around them or one hyphen at the end. Most words are
 * like this. Leaving a safe word out costs nothing but a <span>.
 */
const SAFE_WORD =
  /^[([{]*["'“‘«]*(?:[a-zA-Z\d\u00c0-\u024f\u1e00-\u1eff.,:;'’]|[\u0300-\u036f])*(?:[-–]|[.,:;!?…)\]}"'”’»]*)$/;

/**
 * The characters that let a line break even before a word joiner, apart from
 * spaces: most are invisible. Text from web pages can bring them.
 */
const ALWAYS_BREAKS = /^[\u0085\u200b\u2028\u2029\u3000]/;

/** Surely drawn one character wide, also in capitals. */
function isOneWide(letter: string): boolean {
  return (
    /^[!-~\u00a1-\u00ac\u00ae-\u024f\u1e00-\u1eff\u2010-\u2014\u2018-\u201d\u2026₫]$/.test(
      letter.normalize("NFC"),
    ) && letter.toUpperCase().length === letter.length
  );
}

const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** A part of a word that must stay with the letter before it. */
export interface JoinedPart {
  from: number;
  to: number;
  /** The joiner is not enough: no line may break inside this part. */
  isUnbroken: boolean;
}

/** The parts of an element that need help, as offsets in its text. */
export function partsToJoin(element: Node, pageStyle: PageStyle): JoinedPart[] {
  const type = element.attrs.elementType as ElementType;
  // The "(" of a Parenthetical stands beside its lines.
  const columns =
    charactersPerLine(type, pageStyle) -
    (ELEMENT_STYLES[type].parentheses ? 1 : 0);

  const parts: JoinedPart[] = [];
  for (const { 0: word, index } of element.textContent.matchAll(/[^ \t\n]+/g)) {
    if (SAFE_WORD.test(word)) continue;

    let count = 0;
    let isCountSure = true;
    let previous = "";
    let part: JoinedPart | undefined;
    for (const { segment: letter, index: at } of letters.segment(word)) {
      const from = index + at;
      // A word longer than the line is cut here anyway, and the next line must
      // not start with a span.
      const startsLine = isCountSure && count % columns === 0;
      if (!startsLine && !SAFE_WORD.test(previous + letter)) {
        // Everything up to the first visible letter goes into one part.
        if (!part?.isUnbroken) {
          part = { from, to: from, isUnbroken: ALWAYS_BREAKS.test(letter) };
          parts.push(part);
        }
      }
      if (part) part.to = from + letter.length;
      if (part?.isUnbroken && !ALWAYS_BREAKS.test(letter)) part = undefined;
      previous = letter;
      count += 1;
      isCountSure &&= isOneWide(letter);
    }
  }
  return parts;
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

export function lineBreaks(pageStyle: PageStyle): Plugin<LineBreaksState> {
  const marksIn = (elements: ElementNode[]) =>
    elements.flatMap(({ node, position }) =>
      partsToJoin(node, pageStyle).map(({ from, to, isUnbroken }) =>
        Decoration.inline(
          position + 1 + from,
          position + 1 + to,
          { class: isUnbroken ? "joined unbroken" : "joined" },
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

/** The same plugins, for a screenplay with another page style. */
export function withPageStyle(
  plugins: readonly Plugin[],
  pageStyle: PageStyle,
): Plugin[] {
  return plugins.map((plugin) =>
    plugin.spec.key === lineBreaksKey ? lineBreaks(pageStyle) : plugin,
  );
}

export function createLineBreaks(pageStyle: PageStyle) {
  return Extension.create({
    name: "lineBreaks",
    addProseMirrorPlugins: () => [lineBreaks(pageStyle)],
  });
}
