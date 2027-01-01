export type PageSize = "A4" | "Letter";

/** How the pages of one screenplay look. Part of the screenplay. */
export interface PageStyle {
  /** The font that the writer chose, also when this machine does not have it. */
  fontFamily: string;
  fontSizePt: number;
  pageSize: PageSize;
  showSceneNumbers: boolean;
}

export const DEFAULT_PAGE_STYLE: Readonly<PageStyle> = {
  fontFamily: "Courier New",
  fontSizePt: 12,
  pageSize: "A4",
  showSceneNumbers: true,
};

/** Comes with the app and replaces a font that is missing. */
export const BUNDLED_FONT = "Cinemint Mono";

// The advance width of every letter, as the font files give it.
const CHARACTER_WIDTH_EM: ReadonlyMap<string, number> = new Map([
  ["Courier New", 1229 / 2048],
  [BUNDLED_FONT, 1228 / 2048],
]);

/** Fonts in the style of Courier have letters of 0.6 em. */
export function characterWidthEm(fontFamily: string): number {
  return CHARACTER_WIDTH_EM.get(fontFamily) ?? 0.6;
}
