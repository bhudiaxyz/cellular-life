/**
 * GPU tiers and render-quality settings by device class.
 *
 * Purpose
 *   Size the renderer's cost to the device: pixel ratio, antialiasing, bloom, shadows, micro-voxel
 *   detail and frame rate, from desktops down to phones and tablets about seven years old.
 *
 * Usage
 *   app.ts calls detectTier() once at boot and passes TIER_SETTINGS[tier] to AutomataRenderer.
 *   `?tier=high|mobile-high|mid|low|very-low` forces a tier for testing.
 *
 * Highlights
 *   - Classification is deterministic for the same probe values (scripts/check.ts covers it).
 *   - Apple GPUs are identified by platform, because Safari reports every one as "Apple GPU".
 *
 * See also: renderer.ts, voxel.ts, ../app/app.ts.
 */
import { MICRO_PER_MACRO } from "../sim/lattice";

export type Tier = "high" | "mobile-high" | "mid" | "low" | "very-low";

export interface TierSettings {
    /** Max device pixel ratio for the drawing buffer. */
    dprCap: number;
    /** Drawing-buffer pixel budget: DPR drops further on big screens (iPad Pro, 4K) to stay under it. */
    maxPixels: number;
    /** Render-rate cap in frames per second. */
    maxFps: number;
    /** MSAA samples on the post-processing render target (0 = off). */
    msaa: number;
    bloom: boolean;
    /** Key-light shadow map edge in px (0 = no shadows). */
    shadowMap: number;
    /** Soft (filtered) shadow edges. */
    softShadows: boolean;
    /**
     * Finest micro-voxel subdivision the cell LODs reach (render/voxel.ts SUB, 1..3). Below 3 the
     * edges lose their notches and the micro-voxel look is gone, so only very-low drops it.
     */
    sub: number;
    /** Cell triangles drawn per frame before the renderer steps down a level of detail. */
    triBudget: number;
    /** Screen-space ambient occlusion, floor reflections and the optional depth of field. */
    premium: boolean;
}

const MP = 1e6;
export const TIER_SETTINGS: Record<Tier, TierSettings> = {
    high: {
        dprCap: 2,
        maxPixels: 8.3 * MP,
        maxFps: 60,
        msaa: 4,
        bloom: true,
        shadowMap: 2048,
        softShadows: true,
        sub: MICRO_PER_MACRO,
        triBudget: 8e6,
        premium: true,
    },
    "mobile-high": {
        dprCap: 2,
        maxPixels: 3.7 * MP,
        maxFps: 60,
        msaa: 2,
        bloom: true,
        shadowMap: 2048,
        softShadows: true,
        sub: MICRO_PER_MACRO,
        triBudget: 3e6,
        premium: false,
    },
    mid: {
        dprCap: 1.5,
        maxPixels: 2.1 * MP,
        maxFps: 60,
        msaa: 2,
        bloom: true,
        shadowMap: 1024,
        softShadows: true,
        sub: MICRO_PER_MACRO,
        triBudget: 3e6,
        premium: false,
    },
    low: {
        dprCap: 1,
        maxPixels: 1.3 * MP,
        maxFps: 60,
        msaa: 0,
        bloom: false,
        shadowMap: 1024,
        softShadows: false,
        sub: MICRO_PER_MACRO,
        triBudget: 1.5e6,
        premium: false,
    },
    "very-low": {
        dprCap: 1,
        maxPixels: 0.9 * MP,
        maxFps: 30,
        msaa: 0,
        bloom: false,
        shadowMap: 0,
        softShadows: false,
        sub: 1,
        triBudget: 0.5e6,
        premium: false,
    },
};

export interface GpuProbe {
    renderer: string;
    mobile: boolean;
    cores: number;
    memGB?: number;
}

/** Classify device probe facts into a quality tier. */
export function classifyGpu(p: GpuProbe): Tier {
    const r = p.renderer.toLowerCase();
    const weakMem = p.memGB !== undefined && p.memGB <= 2;
    if (/swiftshader|llvmpipe|software|basic render/.test(r)) return p.mobile ? "very-low" : "low";
    if (p.mobile) {
        // Apple first: Safari under-reports cores and hides the chip, so every WebGL2 iPhone / iPad
        // (A10 and later) starts at mobile-high; the pixel budget keeps the oldest in reach.
        if (/apple/.test(r)) return weakMem ? "mid" : "mobile-high";
        if (weakMem || p.cores <= 4) return "very-low";
        // PowerVR (MediaTek Helio and other budget SoCs).
        if (/powervr/.test(r)) return "very-low";
        const adreno = /adreno[^0-9]*(\d{3})/.exec(r);
        if (adreno) {
            const n = +adreno[1];
            // 7xx flagships (S22 Snapdragon: 730); 630-690 (2018-20 flagships) mid; 610-620 low; 5xx very-low.
            return n >= 700 ? "mobile-high" : n >= 630 ? "mid" : n >= 610 ? "low" : "very-low";
        }
        // Samsung Xclipse (S22 Exynos: 920) and Arm Immortalis flagships.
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
    // Intel's integrated Arc 130T / 140T / 140V (2024+) are GTX 1650-class: high, as discrete Arc.
    // Safari reports "Apple GPU" on every Mac, Intel ones included: Apple Silicon has 8+ cores.
    if (/apple gpu/.test(r)) return p.cores >= 8 ? "high" : "mid";
    if (
        /nvidia|geforce|rtx|radeon (rx|pro)|\brx ?\d{3,4}|apple m\d|arc\(tm\) (pro )?(a\d{2,3}|b\d{3}|1[34]0[tv])\b/.test(
            r
        )
    )
        return "high";
    if (/arc|iris|radeon|vega/.test(r)) return "mid";
    if (/intel/.test(r)) return "low";
    return p.cores >= 8 ? "mid" : "low";
}

/** Detect phones and tablets, including touch-enabled iPads reported as Macs. */
function isMobileBrowser() {
    const ua = navigator.userAgent;
    return /Mobi|Android|iPad|iPhone/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Probe WebGL2 and classify the device; `?tier=` wins once WebGL2 is known to work. */
export function detectTier(): Tier | "none" {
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
    const forced = new URLSearchParams(location.search).get("tier");
    if (forced && forced in TIER_SETTINGS) return forced as Tier;
    return classifyGpu({
        renderer,
        mobile: isMobileBrowser(),
        cores: navigator.hardwareConcurrency || 4,
        memGB: (navigator as { deviceMemory?: number }).deviceMemory,
    });
}
