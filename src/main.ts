import "./styles.css";
import { AutomataRenderer } from "./automata/renderer";
import {
    PRESETS,
    NEIGHBOUR_MASKS,
    makeSeed,
    step,
    stepSpatial,
    population,
    exportSeed,
    importSeed,
    type Rule,
    type Neighbourhood,
    invalidateSparseIndex,
} from "./automata/engine";
import { WebGPUAutomata } from "./automata/gpu";
import { parseRuleProgram, toLifeRule, EXAMPLE_PROGRAM, type Program } from "./automata/rule-language";
import { stepProgram } from "./automata/advanced-spatial";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const host = $<HTMLElement>("#viewport");
const renderer = new AutomataRenderer(host);
let size = 36,
    rule: Rule = PRESETS[0],
    neighbourhood: Neighbourhood = "moore",
    boundary: "dead" | "wrap" = "dead";
let extraRules: Rule[] = [],
    combine: "union" | "intersection" = "union",
    maskName = "default",
    customMask: [number, number, number][] = [],
    gpu: WebGPUAutomata | null = null,
    computeMode: "auto" | "cpu" = "auto",
    simulationMode: "life" | "spatial" = "life",
    stepping = false;
let cells = makeSeed(size, "sphere"),
    generation = 0,
    running = false,
    interval = 120,
    timer = 0,
    lastTime = 0;
renderer.onCellClick = (i) => {
    pause();
    const brush = Number($<HTMLSelectElement>("#brush").value);
    cells[i] = cells[i] === brush ? 0 : brush;
    invalidateSparseIndex(cells);
    sync();
};
let program: Program | null = null;
let density = 0.22,
    seedKind: "random" | "sphere" | "shell" | "noise" | "cross" | "sand" | "water" = "sphere";
const $alive = $("#alive"),
    $generation = $("#generation"),
    $status = $("#status"),
    $rule = $<HTMLSelectElement>("#rule"),
    $birth = $<HTMLInputElement>("#birth"),
    $survive = $<HTMLInputElement>("#survive"),
    $states = $<HTMLInputElement>("#states"),
    $speed = $<HTMLInputElement>("#speed"),
    $speedLabel = $("#speed-label"),
    $size = $<HTMLInputElement>("#size"),
    $sizeLabel = $("#size-label");
function sync() {
    const p = population(cells, simulationMode === "spatial");
    $alive.textContent = p.occupied.toLocaleString();
    $generation.textContent = generation.toString();
    $status.textContent = running
        ? "Running"
        : simulationMode === "spatial"
          ? "Spatial matter"
          : p.decaying
            ? "Decaying"
            : "Paused";
    renderer.update(cells, size, simulationMode === "spatial");
}
function parseRule() {
    const parse = (s: string) =>
        [
            ...new Set(
                s
                    .split(/[ ,]+/)
                    .filter(Boolean)
                    .map(Number)
                    .filter((v) => Number.isInteger(v) && v >= 0 && v <= 26)
            ),
        ].sort((a, b) => a - b);
    rule = {
        ...rule,
        name: "Custom",
        birth: parse($birth.value),
        survive: parse($survive.value),
        states: Math.max(2, Math.min(8, Number($states.value) || 2)),
    };
}
function setRule(r: Rule) {
    rule = { ...r, birth: [...r.birth], survive: [...r.survive] };
    $rule.value = PRESETS.some((p) => p.name === r.name) ? r.name : "Custom";
    $birth.value = r.birth.join(",");
    $survive.value = r.survive.join(",");
    $states.value = String(r.states);
}
function currentConfig() {
    const mask = maskName === "default" ? undefined : maskName === "custom" ? customMask : NEIGHBOUR_MASKS[maskName];
    return {
        size,
        rule,
        ruleSets: [rule, ...extraRules].slice(0, 4),
        combine,
        neighbourhood,
        boundary,
        neighbourMask: mask,
    };
}
async function advance() {
    if (stepping) return;
    stepping = true;
    try {
        if (simulationMode === "spatial") {
            cells = program ? stepProgram(cells, size, program) : stepSpatial(cells, size, boundary);
        } else {
            const simple = !extraRules.length && maskName === "default";
            if (computeMode === "auto" && gpu && simple)
                cells = await gpu.step(cells, { size, rule, neighbourhood, boundary });
            else cells = step(cells, currentConfig());
        }
        generation++;
        sync();
    } catch (err) {
        console.warn("GPU step failed; using CPU", err);
        gpu?.dispose();
        gpu = null;
        $("#compute-status").textContent = "CPU fallback";
        cells = step(cells, currentConfig());
        generation++;
        sync();
    } finally {
        stepping = false;
    }
}
function pause() {
    running = false;
    clearInterval(timer);
    timer = 0;
    $("#run").textContent = "▶ Run";
    sync();
}
function play() {
    if (running) return;
    running = true;
    $("#run").textContent = "Ⅱ Pause";
    timer = window.setInterval(() => {
        void advance();
    }, interval);
}
function oneStep() {
    pause();
    void advance();
}
function reset() {
    pause();
    cells = new Uint8Array(size ** 3);
    generation = 0;
    sync();
}
function reseed() {
    pause();
    cells = makeSeed(size, seedKind, density, Math.floor(Math.random() * 0xffffffff));
    generation = 0;
    sync();
}
function setSize(n: number) {
    size = n;
    $size.value = String(n);
    $sizeLabel.textContent = `${n}³`;
    cells = makeSeed(size, seedKind, density);
    generation = 0;
    sync();
}
$("#run").addEventListener("click", () => (running ? pause() : play()));
$("#step").addEventListener("click", oneStep);
$("#reset").addEventListener("click", reset);
$("#randomise").addEventListener("click", reseed);
$rule.addEventListener("change", () => {
    const found = PRESETS.find((p) => p.name === $rule.value);
    if (found) setRule(found);
});
[$birth, $survive, $states].forEach((el) =>
    el.addEventListener("change", () => {
        parseRule();
        $rule.value = "Custom";
    })
);
$("#simulation-mode").addEventListener("change", (e) => {
    simulationMode = (e.target as HTMLSelectElement).value as typeof simulationMode;
    $("#compute-status").textContent =
        simulationMode === "spatial"
            ? "CPU · spatial"
            : computeMode === "cpu"
              ? "CPU"
              : gpu
                ? "WebGPU"
                : "CPU fallback";
});
$("#neighbourhood").addEventListener(
    "change",
    (e) => (neighbourhood = (e.target as HTMLSelectElement).value as Neighbourhood)
);
$("#boundary").addEventListener("change", (e) => (boundary = (e.target as HTMLSelectElement).value as "dead" | "wrap"));
$("#rule-combine").addEventListener(
    "change",
    (e) => (combine = (e.target as HTMLSelectElement).value as typeof combine)
);
$("#rule-stack").addEventListener("change", (e) => {
    const selected = Array.from((e.target as HTMLSelectElement).selectedOptions)
        .map((o) => PRESETS.find((r) => r.name === o.value))
        .filter((r): r is Rule => !!r);
    extraRules = selected.slice(0, 3);
});
$("#neighbour-mask").addEventListener("change", (e) => (maskName = (e.target as HTMLSelectElement).value));
$("#custom-mask").addEventListener("change", (e) => {
    const raw = (e.target as HTMLTextAreaElement).value;
    const parsed = raw
        .split(";")
        .map((v) => v.split(",").map(Number))
        .filter(
            (v) => v.length === 3 && v.every((x) => Number.isInteger(x) && x >= -1 && x <= 1) && v.some((x) => x !== 0)
        );
    customMask = Array.from(
        new Map(
            parsed.map((v) => [v.join(","), v as [number, number, number]] as [string, [number, number, number]])
        ).values()
    );
    maskName = "custom";
    $<HTMLSelectElement>("#neighbour-mask").value = "custom";
    if (!customMask.length) alert("Enter at least one valid offset, such as 1,0,0; -1,0,0.");
});
$("#compute-mode").addEventListener("change", (e) => {
    computeMode = (e.target as HTMLSelectElement).value as typeof computeMode;
    $("#compute-status").textContent =
        simulationMode === "spatial"
            ? "CPU · spatial"
            : computeMode === "cpu"
              ? "CPU"
              : gpu
                ? "WebGPU"
                : "CPU fallback";
});
$size.addEventListener("input", () => {
    $sizeLabel.textContent = `${$size.value}³`;
});
$size.addEventListener("change", () => setSize(Number($size.value)));
$speed.addEventListener("input", () => {
    $speedLabel.textContent = `${$speed.value} ms`;
    interval = Number($speed.value);
    if (running) {
        pause();
        play();
    }
});
$("#seed-kind").addEventListener("change", (e) => {
    seedKind = (e.target as HTMLSelectElement).value as typeof seedKind;
    reseed();
});
$("#load-example").addEventListener("click", () => {
    $<HTMLTextAreaElement>("#rule-program").value = EXAMPLE_PROGRAM;
});
$("#apply-program").addEventListener("click", () => {
    try {
        program = parseRuleProgram($<HTMLTextAreaElement>("#rule-program").value);
        setRule(toLifeRule(program));
        simulationMode = "spatial";
        $<HTMLSelectElement>("#simulation-mode").value = "spatial";
        $("#program-status").textContent =
            `Compiled ${program.name}: ${program.statements.length} statements. Spatial mode enabled.`;
        $("#compute-status").textContent = "CPU · programmable rules";
        pause();
        sync();
    } catch (err) {
        $("#program-status").textContent = err instanceof Error ? err.message : "Could not compile program.";
    }
});
$("#palette").addEventListener("change", (e) => renderer.setPalette((e.target as HTMLSelectElement).value));
$("#export").addEventListener("click", () => {
    const blob = new Blob(
        [
            JSON.stringify(
                {
                    ...exportSeed(cells, size, rule.name),
                    ruleConfig: rule,
                    ruleSets: extraRules,
                    combine,
                    neighbourhood,
                    boundary,
                    simulationMode,
                    maskName,
                    neighbourMask: maskName === "custom" ? customMask : undefined,
                    programSource: program?.source,
                },
                null,
                2
            ),
        ],
        { type: "application/json" }
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cellular-life-${size}³-g${generation}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
});
$("#import").addEventListener("click", () => $("#file").click());
$("#file").addEventListener("change", async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
        const data = importSeed(JSON.parse(await f.text()));
        pause();
        size = data.size;
        cells = Uint8Array.from(data.cells);
        invalidateSparseIndex(cells);
        generation = 0;
        $size.value = String(size);
        $sizeLabel.textContent = `${size}³`;
        if (data.ruleConfig) setRule(data.ruleConfig);
        else {
            const found = PRESETS.find((p) => p.name === data.rule);
            if (found) setRule(found);
        }
        extraRules = (data.ruleSets ?? []).slice(0, 3);
        simulationMode = data.simulationMode ?? "life";
        if (data.programSource) {
            program = parseRuleProgram(data.programSource);
            $<HTMLTextAreaElement>("#rule-program").value = data.programSource;
        } else program = null;
        $<HTMLSelectElement>("#simulation-mode").value = simulationMode;
        maskName = data.maskName ?? "default";
        $<HTMLSelectElement>("#neighbour-mask").value = maskName;
        customMask = data.neighbourMask ?? [];
        if (customMask.length) {
            maskName = "custom";
            $<HTMLSelectElement>("#neighbour-mask").value = "custom";
            $<HTMLTextAreaElement>("#custom-mask").value = customMask.map((v) => v.join(",")).join("; ");
        }
        combine = data.combine ?? "union";
        $<HTMLSelectElement>("#rule-combine").value = combine;
        const stack = $<HTMLSelectElement>("#rule-stack");
        Array.from(stack.options).forEach((o) => (o.selected = extraRules.some((r) => r.name === o.value)));
        if (data.neighbourhood) {
            neighbourhood = data.neighbourhood;
            $<HTMLSelectElement>("#neighbourhood").value = neighbourhood;
        }
        if (data.boundary) {
            boundary = data.boundary;
            $<HTMLSelectElement>("#boundary").value = boundary;
        }
        sync();
    } catch (err) {
        alert(err instanceof Error ? err.message : "Could not load seed");
    }
});
$("#export-html").addEventListener("click", () => {
    const data = JSON.stringify({ ...exportSeed(cells, size, rule.name), ruleConfig: rule, neighbourhood, boundary });
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cellular Life — standalone seed</title><style>body{margin:0;background:#0b1725;color:#e6f0f7;font:14px system-ui;display:grid;place-items:center;min-height:100vh}main{width:min(900px,94vw)}canvas{width:100%;height: min(68vh,620px);background:#101f2d;border:1px solid #345;display:block}button{background:#173346;color:#dff;border:1px solid #456;padding:10px 16px;border-radius:6px;margin:10px 6px 10px 0}small{color:#8ba}h1{font-size:20px}</style><main><h1>Cellular Life · ${rule.name}</h1><p>Standalone seed · ${size}³ · ${neighbourhood} neighbourhood · drag not required</p><canvas id="view" width="900" height="620"></canvas><button id="step">Step</button><button id="run">Run</button><button id="download">Download seed JSON</button><small id="info"></small></main><script>const seed=${data};let cells=Uint8Array.from(seed.cells),gen=0,timer=0;const n=seed.size,rule=seed.ruleConfig;const canvas=document.querySelector('#view'),ctx=canvas.getContext('2d');function draw(){ctx.clearRect(0,0,900,620);let count=0;const scale=Math.min(13,520/n),ox=450,oy=300;for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){const s=cells[x+n*(y+n*z)];if(!s)continue;count++;const px=ox+(x-z)*scale*.72,py=oy+(x+z)*scale*.36-y*scale*.72;ctx.fillStyle=s>1?'#d7a85b':'hsl('+(145+(x*7+y*3+z*11)%70)+' 65% 65%)';ctx.fillRect(px,py,scale*.68,scale*.68);}document.querySelector('#info').textContent='Generation '+gen+' · '+count+' occupied cells';}function step(){const out=new Uint8Array(cells.length),b=new Set(rule.birth),s=new Set(rule.survive);for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=x+n*(y+n*z),v=cells[i];if(v>2){out[i]=v-1;continue}if(v===2)continue;let c=0;for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!(dx||dy||dz)|| (seed.neighbourhood==='von-neumann'&&Math.abs(dx)+Math.abs(dy)+Math.abs(dz)!==1))continue;let X=x+dx,Y=y+dy,Z=z+dz;if(seed.boundary==='wrap'){X=(X+n)%n;Y=(Y+n)%n;Z=(Z+n)%n}if(X>=0&&Y>=0&&Z>=0&&X<n&&Y<n&&Z<n&&cells[X+n*(Y+n*Z)]===1)c++}out[i]=v===1?(s.has(c)?1:(rule.states>2?rule.states-1:0)):(b.has(c)?1:0)}cells=out;gen++;draw()}document.querySelector('#step').onclick=step;document.querySelector('#run').onclick=e=>{if(timer){clearInterval(timer);timer=0;e.target.textContent='Run'}else{timer=setInterval(step,140);e.target.textContent='Pause'}};document.querySelector('#download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(seed)],{type:'application/json'}));a.download='cellular-life-seed.json';a.click()};draw();<\/script></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = "cellular-life-standalone.html";
    a.click();
    URL.revokeObjectURL(a.href);
});
$("#fullscreen").addEventListener("click", () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
);
$("#help").addEventListener("click", () => $("#help-panel").classList.toggle("open"));
window.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).matches("input,select,textarea")) return;
    if (e.code === "Space") {
        e.preventDefault();
        running ? pause() : play();
    }
    if (e.key === "." || e.key === "ArrowRight") oneStep();
    if (e.key === "r") reseed();
    if (e.key === "Escape") pause();
});
setRule(rule);
const palettes = renderer.getPaletteNames();
for (const name of palettes) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    $("#palette").append(o);
}
sync();
void WebGPUAutomata.create().then((backend) => {
    gpu = backend;
    if (computeMode === "auto")
        $("#compute-status").textContent =
            simulationMode === "spatial" ? "CPU · spatial" : gpu ? "WebGPU" : "CPU fallback";
});
window.addEventListener("pagehide", () => {
    gpu?.dispose();
    renderer.dispose();
});
function frame(t: number) {
    requestAnimationFrame(frame);
    if (t - lastTime < 16) return;
    lastTime = t;
    renderer.render();
}
requestAnimationFrame(frame);
