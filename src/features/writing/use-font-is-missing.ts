import { useEffect, useState } from "react";

import { BUNDLED_FONT } from "../../core/page-style";

/** Asks the webview to load a font from this machine only. */
export async function isInstalled(fontFamily: string): Promise<boolean> {
  try {
    // `document.fonts.check` also says yes to fonts that do not exist.
    const source = `local(${JSON.stringify(fontFamily)})`;
    await new FontFace(fontFamily, source).load();
    return true;
  } catch {
    return false;
  }
}

/** Whether the font is known to be missing. False until the webview answers. */
export function useFontIsMissing(fontFamily: string): boolean {
  const [missingFont, setMissingFont] = useState<string>();

  useEffect(() => {
    if (fontFamily === BUNDLED_FONT) return;
    let isCurrent = true;
    void isInstalled(fontFamily).then((installed) => {
      if (isCurrent) setMissingFont(installed ? undefined : fontFamily);
    });
    return () => {
      isCurrent = false;
    };
  }, [fontFamily]);

  return missingFont === fontFamily;
}
