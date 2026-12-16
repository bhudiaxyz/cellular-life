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
 *     limited to valid neighbour counts, states to the rule range and the size to the slider's
 *     range and step (sim/rules.ts, sim/lattice.ts).
 *
 * See also: seed-files.ts, ../sim/rules.ts, ../app/app.ts.
 */
import {
    clampStates,
    copyRule,
    CUSTOM_RULE,
    parseCounts,
    PRESETS,
    toNeighbourhood,
    type Boundary,
    type Neighbourhood,
    type Rule,
} from "../sim/rules";
import { snapLattice } from "../sim/lattice";

/** The rule settings a shareable link carries; cells stay out so links stay short. */
export interface RuleLink {
    rule: Rule;
    neighbourhood: Neighbourhood;
    boundary: Boundary;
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

/** Decode and validate a URL hash from encodeRuleLink; null when it holds no rule. An unknown preset name
 *  (renamed or removed) falls back to the default preset. */
export function decodeRuleLink(hash: string): RuleLink | null {
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const name = params.get("p");
    const preset =
        name === null
            ? undefined
            : (PRESETS.find((candidate) => !candidate.user && candidate.name === name) ?? PRESETS[0]);
    if (!preset && !params.has("b") && !params.has("s")) return null;
    const rule: Rule = preset
        ? copyRule(preset)
        : {
              name: CUSTOM_RULE,
              birth: parseCounts(params.get("b") ?? ""),
              survive: parseCounts(params.get("s") ?? ""),
              states: clampStates(params.get("c")),
              description: "Shared custom rule.",
          };
    return {
        rule,
        neighbourhood: toNeighbourhood(params.get("n"), preset?.neighbourhood),
        boundary: params.get("e") === "wrap" ? "wrap" : "dead",
        size: snapLattice(Number(params.get("size"))),
    };
}
