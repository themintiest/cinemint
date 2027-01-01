import type { Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { returnToPage } from "./leave-page";

interface MissingFontNoticeProps {
  editor: Editor | null;
  missingFont: string;
  shownFont: string;
}

/** Says once that the page is shown in another font, until it is closed. */
export function MissingFontNotice({
  editor,
  missingFont,
  shownFont,
}: MissingFontNoticeProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen) return null;

  return (
    <div className="flex shrink-0 items-center justify-center gap-3 bg-notice px-4 py-2 text-sm text-notice-foreground">
      <p role="status">
        {t("missingFont.message", { missing: missingFont, shown: shownFont })}
      </p>
      <button
        aria-label={t("missingFont.close")}
        className="rounded-sm p-1 outline-none focus-visible:ring-2 focus-visible:ring-notice-foreground"
        onClick={() => {
          setIsOpen(false);
          // The button disappears, and the writer goes on typing.
          if (editor) returnToPage(editor);
        }}
        type="button"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
