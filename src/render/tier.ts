/**
 * Legacy island-renderer GPU tiers and quality settings.
 *
 * Purpose
 *   Configure renderer cost by device class for the retained island game. The current automata
 *   app uses its own renderer setup and does not depend on these runtime tiers.
 *
 * Usage
 *   Not wired into the app yet; scripts/check.ts covers the device classification.
 *
 * Highlights
 *   - Device classification is deterministic for the same probe values.
 *   - Performance timing and quality-governor implementation live in performance.ts.
 *
 * See also: performance.ts, voxel.ts, ../automata/renderer.ts.
 */

/** Detect phones and tablets, including touch-enabled iPads reported as Macs. */
function isMobileBrowser() {
    const ua = navigator.userAgent;
    return /Mobi|Android|iPad|iPhone/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
export { Governor, MAX_FRAME_S, frameStep } from "./performance";

export type Tier = "high" | "mobile-high" | "mid" | "low" | "very-low";

export interface TierSettings {
    /** Max device pixel ratio for the drawing buffer. */
    dprCap: number;
    /** Drawing-buffer pixel budget: DPR drops further on big screens (iPad Pro, 4K) to stay under it. */
    maxPixels: number;
    /** Render-rate cap (0 = the display's rate). The game ticks at 20 Hz, so 60 fps is plenty on phones. */
    maxFps: number;
    /** Redraw the shadow map every n frames (2 halves its cost on phones; casters lag one frame at most). */
    shadowEvery: number;
    /** Soft (PCF) shadow edges. */
    softShadows: boolean;
    /** MSAA samples on the post-processing render target (0 = off). */
    msaa: number;
    bloom: boolean;
    /** Sun shadow map edge in px (0 = no shadows). */
    shadowMap: number;
    /** Spark (chip) budget. */
    particles: number;
    /** Micro voxels per macro voxel on models (render/voxel.ts SUB): 1 = macro voxels only. */
    sub: number;
    /** Micro-voxel tiles per cell edge on the terrain and water (render/voxel.ts MICRO, ≥ 2). */
    micro: number;
    /** Share of undergrowth drawn, 0..1 (trees and stones always are). */
    flora: number;
    /** Drifting voxel clouds, and birds per flock (0 = none). */
    clouds: number;
    birds: number;
    /** Rain, snow, ash or sand drops (0 = no weather), and waterfall drops per edge cell. */
    weather: number;
    falls: number;
    /** The miniature look: a tilt-shift blur away from the centre band and a colour grade per land. */
    diorama: boolean;
    /**
     * Quick-win extras: 1 = sun glints and the sky mirrored on the sea, worn paths, lightning,
     * night motes, stars, the rainbow after rain, footfall puffs;
     * 2 = rain rings on the sea too. 0 = none (older phones keep their frame time).
     */
    extras: number;
}

const MP = 1e6;
export const TIER_SETTINGS: Record<Tier, TierSettings> = {
    high: {
        dprCap: 2,
        maxPixels: 8.3 * MP,
        maxFps: 0,
        msaa: 4,
        bloom: true,
        shadowMap: 2048,
        shadowEvery: 1,
        softShadows: true,
        particles: 900,
        sub: 2,
        micro: 6,
        flora: 1,
        clouds: 30,
        birds: 9,
        weather: 7000,
        falls: 28,
        diorama: true,
        extras: 2,
    },
    "mobile-high": {
        dprCap: 2,
        maxPixels: 3.7 * MP,
        maxFps: 60,
        msaa: 2,
        bloom: true,
        shadowMap: 1024,
        shadowEvery: 2,
        softShadows: true,
        particles: 400,
        sub: 2,
        micro: 4,
        flora: 1,
        clouds: 20,
        birds: 7,
        weather: 3500,
        falls: 18,
        diorama: true,
        extras: 2,
    },
    mid: {
        dprCap: 1.5,
        maxPixels: 2.1 * MP,
        maxFps: 60,
        msaa: 2,
        bloom: true,
        shadowMap: 1024,
        shadowEvery: 2,
        softShadows: false,
        particles: 400,
        sub: 2,
        micro: 4,
        flora: 1,
        clouds: 16,
        birds: 6,
        weather: 3000,
        falls: 16,
        diorama: false,
        extras: 1,
    },
    low: {
        dprCap: 1,
        maxPixels: 1.3 * MP,
        maxFps: 60,
        msaa: 0,
        bloom: false,
        shadowMap: 0,
        shadowEvery: 1,
        softShadows: false,
        particles: 200,
        sub: 2,
        micro: 2,
        flora: 0.8,
        clouds: 10,
        birds: 5,
        weather: 1500,
        falls: 10,
        diorama: false,
        extras: 0,
    },
    "very-low": {
        dprCap: 1,
        maxPixels: 0.9 * MP,
        maxFps: 30,
        msaa: 0,
        bloom: false,
        shadowMap: 0,
        shadowEvery: 1,
        softShadows: false,
        particles: 120,
        sub: 1,
        micro: 2,
        flora: 0.5,
        clouds: 6,
        birds: 0,
        weather: 0,
        falls: 6,
        diorama: false,
        extras: 0,
    },
};

export interface GpuProbe {
    renderer: string;
    mobile: boolean;
    cores: number;
    memGB?: number;
}

/** Classify device probe facts into one of the retained renderer's quality tiers. */
export function classifyGpu(p: GpuProbe): Tier {
    const r = p.renderer.toLowerCase();
    const weakMem = p.memGB !== undefined && p.memGB <= 2;
    if (/swiftshader|llvmpipe|software|basic render/.test(r)) return p.mobile ? "very-low" : "low";
    if (p.mobile) {
        // Apple first: Safari under-reports cores, and every WebGL2 iPhone / iPad starts at
        // mobile-high (the pixel budget and the Governor catch the oldest); weak memory drops.
        if (/apple/.test(r)) return weakMem ? "mid" : "mobile-high";
        if (weakMem || p.cores <= 4) return "very-low";
        // PowerVR (MediaTek Helio and other budget SoCs).
        if (/powervr/.test(r)) return "very-low";
        const adreno = /adreno[^0-9]*(\d{3})/.exec(r);
        if (adreno) {
            const n = +adreno[1];
            // 7xx flagships; 630-690 (2018-20 flagships) mid; 610-620 budget low; 5xx (2016-18) very-low.
            return n >= 700 ? "mobile-high" : n >= 630 ? "mid" : n >= 610 ? "low" : "very-low";
        }
        if (/xclipse|immortalis/.test(r)) return "mobile-high";
        const mali = /mali-g(\d+)/.exec(r);
        if (mali) {
            const n = +mali[1];
            // Valhall G710+ flagships; G610+ and G76-G78 mid; G52 / G57 / G72 low; G71 and older very-low.
            if (n >= 710) return "mobile-high";
            if (n >= 610 || (n >= 76 && n <= 78)) return "mid";
            return n === 52 || n === 57 || n === 72 ? "low" : "very-low";
        }
        if (/mali-t/.test(r)) return "very-low";
        return p.cores >= 8 ? "mid" : "low";
    }
    if (weakMem || p.cores <= 2) return "low";
    // Entry-level / old discrete GPUs (GTX 7xx/9xx, 1030-1050, MX, GT): mid rather than high.
    if (/gtx ?(7\d\d|9\d\d|10[3-5]0)|\bmx ?\d{2,3}\b|\bgt ?\d{3,4}\b|rx ?5[56]0\b/.test(r)) return "mid";
    // Safari reports "Apple GPU" on every Mac, Intel ones included: Apple Silicon has 8+ cores.
    if (/apple gpu/.test(r)) return p.cores >= 8 ? "high" : "mid";
    if (/nvidia|geforce|rtx|radeon (rx|pro)|\brx ?\d{3,4}|apple m\d|arc\(tm\) a\d{3}/.test(r)) return "high";
    if (/arc|iris|radeon|vega/.test(r)) return "mid";
    if (/intel/.test(r)) return "low";
    return p.cores >= 8 ? "mid" : "low";
}

/** Options' Graphics choice (kept in tl-save): auto (detectTier probes) or a forced tier. */
export type Quality = "auto" | "high" | "mid" | "low" | "very-low";
export const QUALITIES: Quality[] = ["auto", "high", "mid", "low", "very-low"];

/** localStorage key prefix for how many Governor steps a tier needed on this device (main.ts). */
export const QUALITY_KEY = "tl-quality-";

/** `?tier=` wins, then Options' Graphics choice ("high" is mobile-high on touch screens), then the GPU probe. */
export function detectTier(quality: Quality = "auto"): Tier | "none" {
    let renderer = "";
    try {
        const gl = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance" });
        if (!gl) return "none";
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
        // Release the probe context: holding it occupies GPU memory until the tab closes.
        gl.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
        return "none";
    }
    // Overrides apply only once WebGL2 is known to work, so boot can still explain its absence.
    const forced = new URLSearchParams(location.search).get("tier");
    if (forced && forced in TIER_SETTINGS) return forced as Tier;
    const mobile = isMobileBrowser();
    if (quality !== "auto") return quality === "high" && mobile ? "mobile-high" : quality;
    return classifyGpu({
        renderer,
        mobile,
        cores: navigator.hardwareConcurrency || 4,
        memGB: (navigator as { deviceMemory?: number }).deviceMemory,
    });
}
