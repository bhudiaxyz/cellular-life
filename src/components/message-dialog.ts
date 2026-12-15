/**
 * Themed message dialog component.
 *
 * Purpose
 *   Present accessible, theme-aware messages without browser-native alert windows.
 *
 * Usage
 *   Call showMessageDialog with a title and plain-text message.
 *
 * Highlights
 *   - Reuses the static dialog shell and writes dynamic content with textContent.
 *
 * See also: styles/dialog.css, index.html.
 */

/** Open the shared message dialog with a title and plain-text message. */
export function showMessageDialog(title: string, message: string) {
    const dialog = document.querySelector<HTMLDialogElement>("#app-dialog");
    const heading = document.querySelector<HTMLElement>("#app-dialog-title");
    const content = document.querySelector<HTMLElement>("#app-dialog-message");
    if (!dialog || !heading || !content) throw new Error("The app message dialog is not available.");

    heading.textContent = title;
    content.textContent = message;
    if (!dialog.open) dialog.showModal();
}
