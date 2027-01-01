/** The file name without its extension, exactly as the system gives it. */
export function screenplayName(path: string): string {
  // On macOS, a backslash can be part of a name.
  const fileName = path.split(path.startsWith("/") ? "/" : /[\\/]/).at(-1);
  // Not the end of "Tập 1. Mưa", and not all of a name such as ".scrx".
  return (fileName ?? path).replace(/(?<=.)\.[^.\s]+$/, "");
}
