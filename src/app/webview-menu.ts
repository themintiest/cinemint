import { TEXT_FIELD } from "../shared/text-field";

/**
 * Turns off the right-click menu of the webview outside text fields. Its Reload
 * would clear the screenplay. In a text field the menu has no Reload, and the
 * writer needs its Cut, Copy and Paste.
 */
export function turnOffWebviewMenu(window: EventTarget): void {
  window.addEventListener("contextmenu", (event) => {
    const { target } = event;
    if (!(target instanceof Element && target.closest(TEXT_FIELD))) {
      event.preventDefault();
    }
  });
}
