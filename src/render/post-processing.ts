/**
 * The image pipeline: the passes that turn the scene into the final frame.
 *
 * Purpose
 *   Build the effect composer for a device tier: scene render, ambient occlusion and depth of field
 *   on the premium tier, bloom, tone mapping and sRGB output, and FXAA where there is no MSAA.
 *
 * Usage
 *   renderer.ts calls buildComposer once; it owns the composer and toggles the returned bokeh pass.
 *
 * Highlights
 *   - Tone mapping and the sRGB conversion happen once, in the final OutputPass.
 *   - Bloom only lifts the brightest cells (newborns glow into it).
 *
 * See also: renderer.ts, tier.ts.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";
import type { TierSettings } from "./tier";

/** Tone-mapping exposure. */
const EXPOSURE = 0.95;
/** Bloom: a light halo on the brightest cells only (strength, radius, luminance threshold). */
const BLOOM_STRENGTH = 0.32,
    BLOOM_RADIUS = 0.4,
    BLOOM_THRESHOLD = 0.82;

/** Build the tier's pass chain and set the renderer's tone mapping; bokeh is null below premium. */
export function buildComposer(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    tier: TierSettings
) {
    const composer = new EffectComposer(renderer);
    composer.renderTarget1.samples = composer.renderTarget2.samples = tier.msaa;
    composer.addPass(new RenderPass(scene, camera));
    if (tier.premium) {
        // Contact shadows in the creases between cells and micro voxels.
        const ao = new GTAOPass(scene, camera);
        ao.blendIntensity = 0.85;
        ao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 });
        composer.addPass(ao);
    }
    if (tier.bloom)
        composer.addPass(new UnrealBloomPass(new THREE.Vector2(), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD));
    let bokeh: BokehPass | null = null;
    if (tier.premium) {
        bokeh = new BokehPass(scene, camera, { focus: 40, aperture: 0.0025, maxblur: 0.006 });
        bokeh.enabled = false;
        composer.addPass(bokeh);
    }
    composer.addPass(new OutputPass());
    // Tiers without MSAA smooth their edges with FXAA, which expects the final sRGB image.
    if (!tier.msaa) composer.addPass(new FXAAPass());
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    return { composer, bokeh };
}
