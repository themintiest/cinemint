/**
 * Moves the rules of pasted <style> tags into style attributes, where the
 * editor looks for white space to keep. The editor has its own version of this,
 * but the content security policy blocks the tags it relies on.
 */
export function inlinePastedStyles(html: string): string {
  if (!/<style/i.test(html)) return html;

  const pasted = new DOMParser().parseFromString(html, "text/html");
  for (const tag of pasted.querySelectorAll("style")) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(tag.textContent);
    tag.remove();
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSStyleRule)) continue;
      for (const element of pasted.querySelectorAll<HTMLElement>(
        rule.selectorText,
      )) {
        element.style.cssText += rule.style.cssText;
      }
    }
  }
  return pasted.body.innerHTML;
}
