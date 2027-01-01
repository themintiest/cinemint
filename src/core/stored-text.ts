/**
 * Text as the file stores it: in NFC, and without the U+202F that some
 * Vietnamese input methods use while they correct a letter.
 */
export function storedText(text: string): string {
  return text.replaceAll("\u202f", "").normalize("NFC");
}
