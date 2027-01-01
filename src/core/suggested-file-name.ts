import { storedText } from "./stored-text";

// Names of devices, also with an extension. Windows counts ¹, ² and ³ as digits.
const RESERVED = /^(con|prn|aux|nul|(?:com|lpt)[\d¹²³])(?=\s*(\.|$))/i;

/**
 * A file name without extension that every system accepts, also after the file
 * moves to Windows. Empty when nothing of the text is left.
 */
export function suggestedFileName(text: string): string {
  return (
    storedText(text)
      // Windows also refuses control characters, such as a line break.
      .replace(/[<>:"/\\|?*\p{Cc}]/gu, " ")
      .trimStart()
      .replace(/[\s.]+$/, "")
      .replace(RESERVED, "$1_")
  );
}
