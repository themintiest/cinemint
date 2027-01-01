/** A part of a text that never breaks inside. */
export interface WordPiece {
  from: number;
  to: number;
  /** The word was longer than a line, and goes on in the next piece. */
  isCut: boolean;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The characters that a reader counts: a letter with all its accents is one. */
export function charactersOf(text: string): string[] {
  return Array.from(graphemes.segment(text), ({ segment }) => segment);
}

/**
 * Splits a text into the pieces that lines are made of. Lines break only
 * between two pieces: at spaces, never after a hyphen or a dash, and inside a
 * word only where it fills a whole line. A letter keeps its accents, whether
 * they are stored with it or after it.
 */
export function wordPieces(
  text: string,
  charactersPerLine: number,
): WordPiece[] {
  const pieces: WordPiece[] = [];
  for (const { 0: word, index } of text.matchAll(/[^ \t\n]+/g)) {
    let from = index;
    // A word never has more characters than code units.
    if (word.length > charactersPerLine) {
      let characters = 0;
      for (const { index: at } of graphemes.segment(word)) {
        if (characters === charactersPerLine) {
          pieces.push({ from, to: index + at, isCut: true });
          from = index + at;
          characters = 0;
        }
        characters += 1;
      }
    }
    pieces.push({ from, to: index + word.length, isCut: false });
  }
  return pieces;
}
