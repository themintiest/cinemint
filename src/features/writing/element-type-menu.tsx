import { Menu } from "@base-ui/react/menu";
import { type Editor, useEditorState } from "@tiptap/react";
import { Check, ChevronDown } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { ELEMENT_TYPES, type ElementType } from "../../core/element-types";
import { TYPE_SHORTCUTS } from "../../core/shortcuts";
import { KEYBOARD_PLATFORM } from "../../shared/keyboard";
import { selectedElementType, setElementType } from "./set-element-type";

/** Shows the type of the selected elements, and changes it. */
export function ElementTypeMenu({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const hasChosen = useRef(false);
  const current = useEditorState({
    editor,
    selector: ({ editor }) => selectedElementType(editor.state.selection),
  });

  const choose = (type: ElementType) => {
    const { state, view } = editor;
    if (!view.editable) return;
    hasChosen.current = true;
    setElementType(type)(state, view.dispatch, view);
  };

  return (
    <Menu.Root
      modal={false}
      onOpenChange={(isOpen) => {
        if (isOpen) hasChosen.current = false;
      }}
    >
      <Menu.Trigger
        aria-label={t("typeMenu.label", {
          type:
            current === "mixed"
              ? t("typeMenu.mixed")
              : t(`elementType.${current}`),
        })}
        className="flex h-9 w-56 cursor-default items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-sm outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent"
      >
        {current === "mixed"
          ? t("typeMenu.mixed")
          : t(`elementType.${current}`)}
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="center" className="z-50" sideOffset={4}>
          <Menu.Popup
            className="max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-md border border-control bg-card p-1 shadow-page outline-none"
            finalFocus={() => {
              // A click on the page closes the menu and already has the focus.
              if (!hasChosen.current) return !editor.view.hasFocus();
              // The writer goes on typing. Focusing the element alone would
              // leave the cursor of the webview elsewhere than the selection.
              editor.view.focus();
              return false;
            }}
          >
            <Menu.RadioGroup value={current}>
              {ELEMENT_TYPES.map((type) => (
                <Menu.RadioItem
                  key={type}
                  className="grid cursor-default grid-cols-[1rem_1fr_auto] items-center gap-x-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent"
                  closeOnClick
                  label={t(`elementType.${type}`)}
                  onClick={() => choose(type)}
                  value={type}
                >
                  <Menu.RadioItemIndicator>
                    <Check aria-hidden className="size-4" />
                  </Menu.RadioItemIndicator>
                  <span className="col-start-2">
                    {t(`elementType.${type}`)}
                  </span>
                  <ShortcutLabel letter={TYPE_SHORTCUTS[type]} />
                  <span className="col-span-2 col-start-2 text-xs text-muted-foreground empty:hidden">
                    {t(`elementDescription.${type}`)}
                  </span>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function ShortcutLabel({ letter }: { letter: string | undefined }) {
  const { t } = useTranslation();
  if (!letter) return null;
  return (
    <kbd className="pl-4 font-sans text-xs text-muted-foreground">
      {t(`shortcut.${KEYBOARD_PLATFORM}`, { key: letter.toUpperCase() })}
    </kbd>
  );
}
