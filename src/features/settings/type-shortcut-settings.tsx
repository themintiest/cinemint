import { type KeyboardEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  DEFAULT_TYPE_SHORTCUTS,
  problemOfTypeShortcut,
  type ShortcutProblem,
  TYPES_WITH_SHORTCUT,
  type TypeShortcuts,
  type TypeWithShortcut,
  withModifier,
} from "../../core/type-shortcuts";
import {
  isSilentKey,
  KEYBOARD_PLATFORM,
  letterOrDigit,
} from "../../shared/keyboard";
import { useShortcutText } from "../../shared/ui/shortcut-label";

interface TypeShortcutSettingsProps {
  typeShortcuts: TypeShortcuts;
  /** Gets only the keys that change. */
  onChange: (changes: Partial<TypeShortcuts>) => void;
}

interface Recording {
  type: TypeWithShortcut;
  /** Why the last key was refused, as a text for the writer. */
  refusal?: string;
}

/** The shortcuts that the writer can change, by pressing the new keys. */
export function TypeShortcutSettings({
  typeShortcuts,
  onChange,
}: TypeShortcutSettingsProps) {
  const { t } = useTranslation();
  const shortcutText = useShortcutText();
  const headingId = useId();
  const [recording, setRecording] = useState<Recording | null>(null);

  const textOf = (key: string) =>
    shortcutText(withModifier(key, KEYBOARD_PLATFORM));

  const instruction = t("typeShortcuts.press", { example: textOf("1") });
  const refusalOf = (key: string, problem: ShortcutProblem) => {
    const shortcut = textOf(key);
    switch (problem.reason) {
      case "notLetterOrDigit":
        return instruction;
      case "usedByCommand":
        return t("typeShortcuts.usedByCommand", {
          shortcut,
          command: t(`fixedShortcuts.${problem.command}`),
        });
      case "usedByType":
        return t("typeShortcuts.usedByType", {
          shortcut,
          type: t(`elementType.${problem.type}`),
        });
      case "keptForApp":
      case "usedBySystem":
        return t(`typeShortcuts.${problem.reason}`, { shortcut });
    }
  };

  const onKeyDown = (event: KeyboardEvent, type: TypeWithShortcut) => {
    if (recording?.type !== type) {
      // Esc that ended the recording, still held down, would close the dialog.
      if (event.key === "Escape" && event.repeat) event.stopPropagation();
      return;
    }
    const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey;
    // Tab goes to the next button, which ends the recording.
    if (event.key === "Tab" && isPlain) return;
    // Nothing else may use the key: Esc would close the dialog, and Enter or
    // Space would press the button.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || isSilentKey(event.key)) return;
    if (event.key === "Escape") {
      setRecording(null);
      return;
    }

    const isMac = KEYBOARD_PLATFORM === "macos";
    const hasModifier =
      event.metaKey === isMac &&
      event.ctrlKey === !isMac &&
      !event.shiftKey &&
      !event.altKey;
    const key = hasModifier
      ? letterOrDigit({ key: event.key, keyCode: event.keyCode })
      : null;
    if (key === null) {
      setRecording({ type, refusal: instruction });
      return;
    }
    const problem = problemOfTypeShortcut(
      type,
      key,
      typeShortcuts,
      KEYBOARD_PLATFORM,
    );
    if (problem) {
      setRecording({ type, refusal: refusalOf(key, problem) });
      return;
    }
    setRecording(null);
    if (key !== typeShortcuts[type]) {
      onChange({ [type]: key });
    }
  };

  return (
    <section aria-labelledby={headingId}>
      <h3 className="mb-2 text-sm font-medium" id={headingId}>
        {t("typeShortcuts.title")}
      </h3>
      <ul className="flex flex-col gap-1">
        {TYPES_WITH_SHORTCUT.map((type) => {
          const isRecording = recording?.type === type;
          const shortcut = textOf(typeShortcuts[type]);
          return (
            <li
              key={type}
              className="flex items-center justify-between gap-4 pl-2 text-sm"
            >
              {t(`elementType.${type}`)}
              <button
                aria-label={t(
                  isRecording
                    ? "typeShortcuts.recording"
                    : "typeShortcuts.change",
                  { type: t(`elementType.${type}`), shortcut },
                )}
                className="h-8 w-36 cursor-default rounded-md border border-input bg-card px-2 outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-recording:border-primary data-recording:bg-accent"
                data-recording={isRecording || undefined}
                onBlur={() =>
                  setRecording((current) =>
                    current?.type === type ? null : current,
                  )
                }
                onClick={(event) => {
                  // WebKit does not focus a button that is clicked.
                  event.currentTarget.focus();
                  setRecording(isRecording ? null : { type });
                }}
                onKeyDown={(event) => onKeyDown(event, type)}
                // In WebKit, a press would take the focus off the button. That
                // ends the recording, and the click would start a new one.
                onMouseDown={(event) => event.preventDefault()}
                type="button"
              >
                {isRecording ? t("typeShortcuts.waiting") : shortcut}
              </button>
            </li>
          );
        })}
      </ul>
      {/* Never hidden, so that a screen reader notices the new text, and with
          room for two lines, so that the buttons do not move. */}
      <p
        className="mt-2 min-h-10 px-2 text-sm text-muted-foreground data-refused:text-destructive"
        data-refused={recording?.refusal ? true : undefined}
        role="status"
      >
        {recording && (recording.refusal ?? instruction)}
      </p>
      <button
        className="h-8 cursor-default rounded-md border border-control bg-card px-3 text-sm outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onChange(DEFAULT_TYPE_SHORTCUTS)}
        type="button"
      >
        {t("typeShortcuts.restore")}
      </button>
    </section>
  );
}
