/**
 * Paged help: one page at a time with a ◀ ▶ pager, like the other projects' "How to play".
 *
 * Purpose
 *   Render help pages written as short marked-up strings into a host element, and show any page
 *   on demand, so each setup section can open its own help.
 *
 * Usage
 *   const show = buildHelpPages(host, pages); show(2) selects the third page.
 *   ui/help.ts holds the pages; features/setup-panel.ts builds them and opens #help-dialog on the
 *   chosen one.
 *
 * Highlights
 *   - Inline marks: **bold**, *italic*, `code` and [[key]]; text goes in through textContent only.
 *   - A page has optional paragraphs, then optional bullet items.
 *   - Search (the ⌕ button): lists every paragraph or item holding all the typed words; choosing one
 *     opens its page with that text highlighted. Enter opens the first match; × or Escape clears it.
 *
 * See also: control-panel.ts, ../ui/help.ts, ../features/setup-panel.ts, ../styles/dialog.css.
 */

import { make } from "./dom";

/** One help page. A number ("01") ties it to the setup section of that number. */
export interface HelpPage {
    title: string;
    number?: string;
    paragraphs?: readonly string[];
    items?: readonly string[];
}

/** The inline marks and the element each becomes. */
const MARKS: readonly [RegExp, keyof HTMLElementTagNameMap][] = [
    [/^\*\*(.+?)\*\*/, "b"],
    [/^\*(.+?)\*/, "i"],
    [/^`(.+?)`/, "code"],
    [/^\[\[(.+?)\]\]/, "kbd"],
];

/** Split marked-up text into text nodes and b / i / code / kbd elements. */
export function richText(text: string): Node[] {
    const nodes: Node[] = [];
    let plain = "";
    for (let rest = text; rest;) {
        const mark = MARKS.map(([pattern, tag]) => [pattern.exec(rest), tag] as const).find(([match]) => match);
        if (mark?.[0]) {
            if (plain) nodes.push(document.createTextNode(plain));
            plain = "";
            const element = document.createElement(mark[1]);
            element.textContent = mark[0][1];
            nodes.push(element);
            rest = rest.slice(mark[0][0].length);
        } else {
            plain += rest[0];
            rest = rest.slice(1);
        }
    }
    if (plain) nodes.push(document.createTextNode(plain));
    return nodes;
}

/** Create an element holding marked-up text. */
function block<K extends keyof HTMLElementTagNameMap>(tag: K, text: string) {
    const element = make(tag);
    element.append(...richText(text));
    return element;
}

/** Marked-up text without its marks, for searching and result snippets. */
export function plainText(text: string) {
    return text.replace(/\*\*|\*|`|\[\[|\]\]/g, "");
}

/** A magnifying-glass icon (decorative). */
function searchIcon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const lens = document.createElementNS(ns, "circle");
    Object.entries({ cx: "6.5", cy: "6.5", r: "4.5" }).forEach(([key, value]) => lens.setAttribute(key, value));
    const handle = document.createElementNS(ns, "path");
    handle.setAttribute("d", "M10 10l4 4");
    svg.append(lens, handle);
    return svg;
}

/** The help texts matching a search: every paragraph or item containing all the query's words. */
export function searchHelp(pages: readonly HelpPage[], query: string) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return pages.flatMap((page, index) =>
        [...(page.paragraphs ?? []), ...(page.items ?? [])].flatMap((text, entry) => {
            const plain = plainText(text);
            const haystack = `${page.title} ${plain}`.toLowerCase();
            return words.every((word) => haystack.includes(word)) ? [{ index, entry, title: page.title, plain }] : [];
        })
    );
}

/** Fill the host with a search bar, the pages and a pager; return a function that shows page `index`. */
export function buildHelpPages(host: HTMLElement, pages: readonly HelpPage[]): (index: number) => void {
    /** Each page's paragraphs then items, in searchHelp's entry order. */
    const entries: HTMLElement[][] = [];
    const sections = pages.map((page) => {
        const section = make("section", "help-page");
        const heading = make("h3");
        if (page.number) heading.append(make("span", "", page.number));
        heading.append(page.title);
        const paragraphs = (page.paragraphs ?? []).map((text) => block("p", text));
        const items = (page.items ?? []).map((text) => block("li", text));
        section.append(heading, ...paragraphs);
        if (items.length) {
            const list = make("ul");
            list.append(...items);
            section.append(list);
        }
        entries.push([...paragraphs, ...items]);
        return section;
    });

    const toggle = make("button", "secondary help-search-toggle");
    Object.assign(toggle, { type: "button", title: "Search help" });
    toggle.setAttribute("aria-label", "Search help");
    toggle.setAttribute("aria-expanded", "false");
    toggle.append(searchIcon(), make("span", "", "Search"));
    const input = make("input");
    Object.assign(input, { type: "search", placeholder: "Search help…" });
    input.setAttribute("aria-label", "Search help");
    const clear = make("button", "help-search-clear", "×");
    Object.assign(clear, { type: "button", title: "Clear search", hidden: true });
    clear.setAttribute("aria-label", "Clear search");
    const field = make("span", "help-search-field");
    field.hidden = true;
    field.append(input, clear);
    const bar = make("div", "help-search");
    bar.append(toggle, field);
    const results = make("ul", "help-results");
    results.hidden = true;

    const pager = make("div", "help-pager");
    const prev = make("button", "secondary", "◀"),
        next = make("button", "secondary", "▶"),
        step = make("span", "help-step");
    prev.type = next.type = "button";
    prev.setAttribute("aria-label", "Previous page");
    next.setAttribute("aria-label", "Next page");
    step.setAttribute("aria-live", "polite");
    pager.append(prev, step, next);
    host.replaceChildren(bar, results, ...sections, pager);

    let current = 0;

    /** Show page `index` (wrapping round), name it in the pager, and end any search. */
    const show = (index: number) => {
        current = (index + pages.length) % pages.length;
        input.value = "";
        clear.hidden = true;
        results.hidden = true;
        pager.hidden = false;
        sections.forEach((section, i) => (section.hidden = i !== current));
        step.textContent = `${current + 1} of ${pages.length}: ${pages[current].title}`;
        for (const element of host.querySelectorAll(".help-hit")) element.classList.remove("help-hit");
    };

    /** List the matches for the typed query in place of the pages; an empty query restores the page. */
    const search = () => {
        const query = input.value.trim();
        clear.hidden = !input.value;
        if (!query) return show(current);
        const matches = searchHelp(pages, query);
        sections.forEach((section) => (section.hidden = true));
        pager.hidden = true;
        results.hidden = false;
        results.replaceChildren(
            ...(matches.length
                ? matches.map((match) => {
                      const button = make("button", "help-result");
                      button.type = "button";
                      button.append(make("b", "", match.title), make("span", "", match.plain));
                      button.addEventListener("click", () => {
                          show(match.index);
                          const hit = entries[match.index][match.entry];
                          hit.classList.add("help-hit");
                          hit.scrollIntoView({ block: "nearest" });
                      });
                      const item = make("li");
                      item.append(button);
                      return item;
                  })
                : [make("li", "help-empty", `No help matches “${query}”.`)])
        );
    };

    toggle.addEventListener("click", () => {
        field.hidden = !field.hidden;
        toggle.setAttribute("aria-expanded", String(!field.hidden));
        if (field.hidden) show(current);
        else input.focus();
    });
    input.addEventListener("input", search);
    clear.addEventListener("click", () => {
        show(current);
        input.focus();
    });
    input.addEventListener("keydown", (event) => {
        // Enter opens the first match; Escape clears the search without closing the dialog.
        if (event.key === "Enter") {
            event.preventDefault();
            results.querySelector<HTMLButtonElement>(".help-result")?.click();
        } else if (event.key === "Escape" && input.value) {
            event.preventDefault();
            show(current);
        }
    });
    prev.addEventListener("click", () => show(current - 1));
    next.addEventListener("click", () => show(current + 1));
    show(0);
    return show;
}
