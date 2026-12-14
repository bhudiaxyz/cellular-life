/**
 * Local store — backward-compatible save and score helpers for the retained island game.
 *
 * Purpose
 *   Persist campaign progress, options, and local high scores under the existing tl-save format.
 *
 * Highlights
 *   - Every read and write is try / caught (private mode, quota): progress never crashes play.
 *   - Keep the 'tl-save' format backward-compatible: add fields with defaults, never rename.
 *
 * Usage
 *   The current automata app does not call this legacy store; retained for existing save data.
 *
 * See also: core/difficulty.ts, render/tier.ts, remote_scores.ts.
 */
import type { ScoreRow } from "./remote_scores";
import type { Mode } from "../core/difficulty";
import type { Quality } from "../render/tier";

const KEY = "tl-save";

export interface Save {
    /** Furthest world unlocked (0-based). */
    reached: number;
    won: number;
    seenHelp: boolean;
    /** Best stars (1-3) per world won. */
    stars: Record<number, number>;
    /** Fastest daily-world win in seconds, per date key (yyyymmdd). */
    daily: Record<string, number>;
    mode: Mode;
    /** Losses in a row per world (cleared by a win). */
    losses: Record<number, number>;
    /** The last name signed on a high-score table. */
    name: string;
    /** This device's High scores, best first: the same rows as the online Hall of Fame's. */
    scores: ScoreRow[];
    /** Options: Graphics quality (read once at boot, so a change applies on reload). */
    quality: Quality;
    /** Options: left-handed touch controls (joystick on the right, toolbar on the left). */
    lefty: boolean;
}

/** How many rows the local High scores table keeps. */
export const LOCAL_MAX = 10;

export const save: Save = load();

/** Load the saved state over current defaults, falling back safely if storage is unavailable. */
function load(): Save {
    const base: Save = {
        reached: 0,
        won: 0,
        seenHelp: false,
        stars: {},
        daily: {},
        mode: "chieftain",
        losses: {},
        name: "",
        scores: [],
        quality: "auto",
        lefty: false,
    };
    try {
        return { ...base, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    } catch {
        return base;
    }
}

/** Persist the current save while tolerating private-mode and quota failures. */
function write() {
    try {
        localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
        /* private mode or quota: play on */
    }
}

/** Record a campaign win, update unlocks and best stars, and clear the loss streak. */
export function recordWin(n: number, stars: number) {
    save.won++;
    save.reached = Math.max(save.reached, n + 1);
    save.stars[n] = Math.max(save.stars[n] ?? 0, stars);
    delete save.losses[n];
    write();
}

/** Increment and persist the loss streak for a world, returning its new count. */
export function recordLoss(n: number) {
    save.losses[n] = (save.losses[n] ?? 0) + 1;
    write();
    return save.losses[n];
}

/** Keep the fastest win for a daily key and report whether it improved the record. */
export function recordDaily(key: string, seconds: number) {
    const best = save.daily[key];
    if (best !== undefined && best <= seconds) return false;
    save.daily[key] = Math.round(seconds);
    write();
    return true;
}

/** Persist the selected campaign difficulty mode. */
export function setMode(mode: Mode) {
    save.mode = mode;
    write();
}

/** The stars of every world won (they unlock boons, core/difficulty.ts BOONS). */
export const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);

/** Persist the player's high-score display name. */
export function setName(name: string) {
    save.name = name;
    write();
}

/** Whether a score makes this device's High scores table. */
export const localQualifies = (score: number) =>
    score > 0 && (save.scores.length < LOCAL_MAX || score > save.scores[save.scores.length - 1].score);

/**
 * Adds a row to the local table: best first, ties to whoever got there first (like the Hall of
 * Fame), the top LOCAL_MAX kept. Returns the row (the table highlights it), or undefined if it
 * didn't make it.
 */
export function addLocalScore(username: string, score: number, level: string, at = new Date().toISOString()) {
    if (!localQualifies(score)) return undefined;
    const row: ScoreRow = { username, score, level_reached: level, played_at: at };
    save.scores = [...save.scores, row]
        .sort((a, b) => b.score - a.score || a.played_at.localeCompare(b.played_at))
        .slice(0, LOCAL_MAX);
    write();
    return row;
}

/** Sets one of the Options fields and writes the save. */
export function setOption<K extends "quality" | "lefty">(key: K, value: Save[K]) {
    save[key] = value;
    write();
}

/** Persist that the help screen has been seen. */
export function markHelpSeen() {
    save.seenHelp = true;
    write();
}
