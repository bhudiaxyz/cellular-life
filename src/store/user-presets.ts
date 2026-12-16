/**
 * User rule presets saved in this browser.
 *
 * Purpose
 *   Save, load and delete named rules in localStorage, and keep them in the shared preset list.
 *
 * Usage
 *   app.ts calls loadUserPresets() at startup and saveUserPreset / deleteUserPreset from the
 *   panel's Save preset / Delete buttons.
 *
 * Highlights
 *   - Stored data is untrusted: parseUserPresets drops anything that isn't a valid rule.
 *   - Storage can be unavailable (private mode, quota); the presets then last for the session only.
 *
 * See also: ../sim/rules.ts, rule-link.ts, seed-files.ts.
 */
import {
    addPreset,
    copyRule,
    isNeighbourCount,
    MAX_STATES,
    MIN_STATES,
    removePreset,
    PRESETS,
    sortedCounts,
    toNeighbourhood,
    type Rule,
} from "../sim/rules";

const KEY = "cellular-life.user-presets";

/** Longest preset name, and most presets kept. */
export const NAME_MAX = 32,
    PRESET_MAX = 40;

/** Neighbour counts as a sorted, unique list in 0..MAX_NEIGHBOURS, or null when not a list of them. */
function counts(value: unknown): number[] | null {
    if (!Array.isArray(value) || !value.every(isNeighbourCount)) return null;
    return sortedCounts(value as number[]);
}

/** Parse stored presets, keeping only valid rules (as user presets, with clean fields). */
export function parseUserPresets(json: string | null): Rule[] {
    let data: unknown;
    try {
        data = JSON.parse(json ?? "[]");
    } catch {
        return [];
    }
    if (!Array.isArray(data)) return [];
    const rules: Rule[] = [];
    for (const item of data.slice(0, PRESET_MAX)) {
        const r = item as Partial<Rule> | null;
        const birth = counts(r?.birth),
            survive = counts(r?.survive);
        const name = typeof r?.name === "string" ? r.name.trim().slice(0, NAME_MAX) : "";
        if (
            !name ||
            !birth ||
            !survive ||
            !Number.isInteger(r?.states) ||
            r!.states! < MIN_STATES ||
            r!.states! > MAX_STATES
        )
            continue;
        rules.push({
            name,
            birth,
            survive,
            states: r!.states!,
            description: "Saved in this browser.",
            neighbourhood: toNeighbourhood(r?.neighbourhood),
            user: true,
        });
    }
    return rules;
}

/** Write the current user presets to storage; false when storage is unavailable. */
function persist(): boolean {
    try {
        localStorage.setItem(KEY, JSON.stringify(PRESETS.filter((preset) => preset.user)));
        return true;
    } catch {
        return false;
    }
}

/** Add the stored presets to the shared list and return them. */
export function loadUserPresets(): Rule[] {
    let json: string | null = null;
    try {
        json = localStorage.getItem(KEY);
    } catch {
        // Storage blocked: no saved presets.
    }
    return parseUserPresets(json).filter(addPreset);
}

/**
 * Save a rule under a name as a user preset. `saved` is null when the name is empty, belongs to a
 * built-in preset, or the preset limit is reached; `message` says what happened either way.
 */
export function saveUserPreset(rule: Rule, name: string): { saved: Rule | null; message: string } {
    const clean = name.trim().slice(0, NAME_MAX);
    if (!clean) return { saved: null, message: "Enter a name for the preset." };
    if (PRESETS.some((preset) => preset.name === clean && !preset.user))
        return { saved: null, message: `"${clean}" is a built-in preset; choose another name.` };
    if (!PRESETS.some((preset) => preset.name === clean) && PRESETS.filter((p) => p.user).length >= PRESET_MAX)
        return { saved: null, message: `At most ${PRESET_MAX} presets can be saved; delete one first.` };
    const saved: Rule = {
        ...copyRule(rule),
        name: clean,
        description: "Saved in this browser.",
        seed: undefined,
        user: true,
    };
    addPreset(saved);
    return {
        saved,
        message: persist()
            ? `Saved "${clean}" in this browser.`
            : `"${clean}" is saved for this session only: the browser blocked storage.`,
    };
}

/** Delete a user preset; false when the name isn't one. */
export function deleteUserPreset(name: string): boolean {
    if (!removePreset(name)) return false;
    persist();
    return true;
}
