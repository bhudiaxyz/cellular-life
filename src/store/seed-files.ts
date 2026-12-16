/**
 * Seeds & Export controls: seed import / export, standalone HTML, PNG snapshot and share link.
 *
 * Purpose
 *   Keep downloads, file parsing and link writing outside the simulation controller.
 *
 * Usage
 *   Bound by app.ts; data validation is delegated to ../sim/seeds.ts and rule-link.ts.
 *
 * Highlights
 *   - Seed labels are HTML-escaped and serialized data cannot terminate the generated script.
 *   - The standalone page steps with standaloneStep, a self-contained copy of the engine's rule
 *     (rule sets, combine, neighbour mask, decay) that scripts/check.ts compares with sim/life step.
 *   - Copy link writes the hash into the address bar too, so the link also survives a reload.
 *
 * See also: ../sim/seeds.ts, rule-link.ts, ../app/app.ts.
 */
import { cssHex, EXPORT_PAGE, SCENE } from "../lib/colors";
import { DEFAULT_MASK, CUSTOM_MASK, findPreset, NEIGHBOUR_MASKS, PRESETS, type Rule } from "../sim/rules";
import { importSeed, type SeedData } from "../sim/seeds";
import { showMessageDialog } from "../components/message-dialog";
import { requireElement } from "../components/dom";
import { encodeRuleLink, type RuleLink } from "./rule-link";

export interface SeedFileActions {
    exportData(): SeedData;
    getGeneration(): number;
    importData(data: SeedData): void;
    /** The current frame as a PNG, or null when the canvas can't be read. */
    capture(): Promise<Blob | null>;
    ruleLink(): RuleLink;
}

/** Trigger a browser download for a generated file. */
function download(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

/** The standalone page's resolved rule: neighbour offsets, birth / survival sets, combine, decay. */
export interface StandaloneRule {
    offsets: [number, number, number][];
    birth: number[][];
    survive: number[][];
    intersection: boolean;
    decay: number;
    wrap: boolean;
}

/** Resolve a seed's rule options the way the session does (currentConfig), for the standalone page. */
export function standaloneRule(seed: SeedData, rule: Rule): StandaloneRule {
    const rules = [rule, ...(seed.ruleSets ?? [])];
    const named = seed.maskName && seed.maskName !== DEFAULT_MASK && seed.maskName !== CUSTOM_MASK;
    const offsets =
        seed.neighbourMask ??
        (named ? NEIGHBOUR_MASKS[seed.maskName!] : undefined) ??
        NEIGHBOUR_MASKS[seed.neighbourhood === "von-neumann" ? "Von Neumann" : "Moore"];
    return {
        offsets,
        birth: rules.map((r) => r.birth),
        survive: rules.map((r) => r.survive),
        intersection: seed.combine === "intersection",
        decay: Math.max(...rules.map((r) => r.states)),
        wrap: seed.boundary === "wrap",
    };
}

/**
 * One generation for the standalone page. Self-contained (no outer names) because the page embeds
 * its source; it follows sim/life step exactly, without the sparse index.
 */
export function standaloneStep(cells: Uint8Array, n: number, r: StandaloneRule) {
    const out = new Uint8Array(cells.length);
    for (let z = 0; z < n; z++)
        for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++) {
                const i = x + n * (y + n * z),
                    v = cells[i];
                if (v > 2) {
                    out[i] = v - 1;
                    continue;
                }
                if (v === 2) continue;
                let c = 0;
                for (const [dx, dy, dz] of r.offsets) {
                    let X = x + dx,
                        Y = y + dy,
                        Z = z + dz;
                    if (r.wrap) {
                        X = (X + n) % n;
                        Y = (Y + n) % n;
                        Z = (Z + n) % n;
                    }
                    if (X >= 0 && Y >= 0 && Z >= 0 && X < n && Y < n && Z < n && cells[X + n * (Y + n * Z)] === 1) c++;
                }
                const flags = (v === 1 ? r.survive : r.birth).map((set) => set.includes(c));
                const accepted = r.intersection ? flags.every(Boolean) : flags.some(Boolean);
                out[i] = v === 1 ? (accepted ? 1 : r.decay > 2 ? r.decay - 1 : 0) : accepted ? 1 : 0;
            }
    return out;
}

/** Escape dynamic text before placing it in the standalone HTML title and description. */
function escapeHtml(value: string) {
    return value.replace(
        /[&<>"']/g,
        (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!
    );
}

/** Build a self-contained HTML viewer for a seed without injecting executable seed text. */
function standaloneHtml(source: SeedData) {
    const preset = findPreset(source.rule) ?? PRESETS[0];
    const seed = { ...source, ruleConfig: source.ruleConfig ?? preset };
    const safeSeed = JSON.stringify(seed).replace(/</g, "\\u003c"),
        safeRule = JSON.stringify(standaloneRule(seed, seed.ruleConfig)).replace(/</g, "\\u003c");
    const title = escapeHtml(seed.ruleConfig.name);
    const size = seed.size,
        page = EXPORT_PAGE;
    const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cellular Life — standalone seed</title>
<style>
body{margin:0;background:${cssHex(SCENE.background)};color:${cssHex(page.text)};font:14px system-ui;display:grid;place-items:center;min-height:100vh}
main{width:min(900px,94vw)} canvas{width:100%;height:min(68vh,620px);background:${cssHex(page.canvas)};border:1px solid ${cssHex(page.border)};display:block}
button{background:${cssHex(page.button)};color:${cssHex(page.buttonText)};border:1px solid ${cssHex(page.buttonBorder)};padding:10px 16px;border-radius:6px;margin:10px 6px 10px 0}
small{color:${cssHex(page.muted)}}h1{font-size:20px}
</style>
<main>
<h1>Cellular Life · ${title}</h1>
<p>Standalone seed · ${size}³ · ${escapeHtml(seed.neighbourhood ?? "moore")} neighbourhood</p>
<canvas id="view" width="900" height="620"></canvas>
<button id="step">Step</button><button id="run">Run</button><button id="download">Download seed JSON</button>
<small id="info"></small>
</main>
<script>
const seed=${safeSeed};
let cells=Uint8Array.from(seed.cells),gen=0,timer=0;
const n=seed.size,rule=${safeRule},canvas=document.querySelector('#view'),ctx=canvas.getContext('2d');
function draw(){ctx.clearRect(0,0,900,620);let count=0;const scale=Math.min(13,520/n),ox=450,oy=300;for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){const s=cells[x+n*(y+n*z)];if(!s)continue;count++;const px=ox+(x-z)*scale*.72,py=oy+(x+z)*scale*.36-y*scale*.72;ctx.fillStyle=s>1?'${cssHex(page.decay)}':'hsl('+(145+(x*7+y*3+z*11)%70)+' 65% 65%)';ctx.fillRect(px,py,scale*.68,scale*.68)}document.querySelector('#info').textContent='Generation '+gen+' · '+count+' occupied cells'}
const next=${standaloneStep.toString()};
function step(){cells=next(cells,n,rule);gen++;draw()}
document.querySelector('#step').onclick=step;
document.querySelector('#run').onclick=e=>{if(timer){clearInterval(timer);timer=0;e.target.textContent='Run'}else{timer=setInterval(step,140);e.target.textContent='Pause'}};
document.querySelector('#download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(seed)],{type:'application/json'}));a.download='cellular-life-seed.json';a.click()};
draw();
</script>
</html>`;
    return html;
}

/** Bind seed import/export controls and return a listener-cleanup function. */
export function bindSeedFiles(actions: SeedFileActions): () => void {
    const controller = new AbortController();
    const { signal } = controller;
    requireElement<HTMLButtonElement>("#export").addEventListener(
        "click",
        () => {
            const data = actions.exportData();
            download(
                new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
                `cellular-life-${data.size}³-g${actions.getGeneration()}.json`
            );
        },
        { signal }
    );
    requireElement<HTMLButtonElement>("#export-html").addEventListener(
        "click",
        () => {
            const data = actions.exportData();
            download(new Blob([standaloneHtml(data)], { type: "text/html" }), "cellular-life-standalone.html");
        },
        { signal }
    );
    requireElement<HTMLButtonElement>("#snapshot").addEventListener(
        "click",
        async () => {
            const png = await actions.capture();
            if (png) download(png, `cellular-life-${actions.exportData().size}³-g${actions.getGeneration()}.png`);
            else showMessageDialog("Could not save PNG", "The browser could not read the view.");
        },
        { signal }
    );
    requireElement<HTMLButtonElement>("#share").addEventListener(
        "click",
        async () => {
            const url = `${location.origin}${location.pathname}#${encodeRuleLink(actions.ruleLink())}`;
            history.replaceState(null, "", url);
            try {
                await navigator.clipboard.writeText(url);
                showMessageDialog("Link copied", "The link opens this rule, neighbourhood, boundary and size.");
            } catch {
                // No clipboard access (insecure context or denied): show the link to copy by hand.
                showMessageDialog("Copy this link", url);
            }
        },
        { signal }
    );
    const file = requireElement<HTMLInputElement>("#file");
    requireElement<HTMLButtonElement>("#import").addEventListener("click", () => file.click(), { signal });
    file.addEventListener(
        "change",
        async () => {
            const selected = file.files?.[0];
            if (!selected) return;
            try {
                actions.importData(importSeed(JSON.parse(await selected.text())));
            } catch (error) {
                showMessageDialog(
                    "Could not load seed",
                    error instanceof Error ? error.message : "Could not load seed"
                );
            }
        },
        { signal }
    );
    return () => controller.abort();
}
