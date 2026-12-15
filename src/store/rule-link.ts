/**
 * Shareable links: the rule, neighbourhood, boundary and lattice size in the page's URL hash.
 *
 * Purpose
 *   Save the current settings to a short link and load them back when the page opens.
 *
 * Usage
 *   seed-files.ts writes the link (Copy link); app.ts reads location.hash at startup.
 *
 * Highlights
 *   - Cells stay out, so links stay short; the receiver's seed pattern regrows them.
 *   - Everything decoded is validated: a preset name must match a preset exactly, counts are
 *     clamped to 0–26, states to 2–16 and the size to the slider's 12–64 in steps of 4.
 *
 * See also: seed-files.ts, ../sim/rules.ts, ../app/app.ts.
 */
import { clamp } from "../lib/math";
import { PRESETS, type Neighbourhood, type Rule } from "../sim/rules";

/** The rule settings a shareable link carries; cells stay out so links stay short. */
export interface RuleLink {
    rule: Rule;
    neighbourhood: Neighbourhood;
    boundary: "dead" | "wrap";
    size: number;
}

/** Encode rule settings as a URL hash body, e.g. "p=Amoeba&n=moore&e=dead&size=36". */
export function encodeRuleLink(link: RuleLink): string {
    const { rule } = link;
    // Built-in presets go by name; anything else (custom or browser-saved) by its counts.
    const params = PRESETS.some((preset) => !preset.user && preset.name === rule.name)
        ? new URLSearchParams({ p: rule.name })
        : new URLSearchParams({ b: rule.birth.join(","), s: rule.survive.join(","), c: String(rule.states) });
    params.set("n", link.neighbourhood);
    params.set("e", link.boundary);
    params.set("size", String(link.size));
    return params.toString();
}

/** Decode and validate a URL hash from encodeRuleLink; null when it holds no rule. */
export function decodeRuleLink(hash: string): RuleLink | null {
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    /** Parse a comma list into unique, sorted neighbour counts in 0–26. */
    const counts = (key: string) =>
        [...new Set((params.get(key) ?? "").split(",").filter(Boolean).map(Number))]
            .filter((count) => Number.isInteger(count) && count >= 0 && count <= 26)
            .sort((a, b) => a - b);
    const preset = PRESETS.find((candidate) => !candidate.user && candidate.name === params.get("p"));
    if (!preset && !params.has("b") && !params.has("s")) return null;
    const rule: Rule = preset
        ? { ...preset, birth: [...preset.birth], survive: [...preset.survive] }
        : {
              name: "Custom",
              birth: counts("b"),
              survive: counts("s"),
              states: clamp(Math.round(Number(params.get("c")) || 2), 2, 16),
              description: "Shared custom rule.",
          };
    const size = Number(params.get("size"));
    return {
        rule,
        neighbourhood:
            params.get("n") === "von-neumann"
                ? "von-neumann"
                : params.get("n") === "moore"
                  ? "moore"
                  : (preset?.neighbourhood ?? "moore"),
        boundary: params.get("e") === "wrap" ? "wrap" : "dead",
        // The size slider's range and step: 12–64 in steps of 4.
        size: Number.isFinite(size) && size > 0 ? clamp(Math.round(size / 4) * 4, 12, 64) : 36,
    };
}
