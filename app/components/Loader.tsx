"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, HTMLAttributes } from "react";

export interface ArcWorkProps extends Omit<HTMLAttributes<HTMLDivElement>, "color"> {
    /** Number of concentric rings (1–6). */
    lines?: number;
    /** Cuts in each ring (1–8). The ring is split into this many equal arcs. */
    cuts?: number;
    /** Angular width of each cut in degrees. */
    cutSpacing?: number;
    /** Gap between neighboring rings in px. */
    lineSpacing?: number;
    /** Stroke width of each ring in px. */
    lineWidth?: number;
    /** Pace of the animation, in turns per second of the outer ring at a steady spin. */
    speed?: number;
    /** Turn neighboring rings in opposite directions. */
    alternate?: boolean;
    /** Canvas size in px (the loader is square). */
    size?: number;
    /** Line color, any CSS color. */
    color?: string;
    /** Opacity of the innermost ring (0–1). The outer ring is always 1. */
    minOpacity?: number;
    /** Coast to a stop on the current frame. Turning it back off eases the animation back up to speed. */
    paused?: boolean;
    /** Accessible name; the wrapper is role="status". */
    label?: string;
}

function scene() {
    const motion = soloArc("work");
    return arcScene<ArcSettings, never>(() => motion);
}

export function ArcWork({
    lines = 3,
    cuts = 3,
    cutSpacing = 30,
    lineSpacing = 8,
    lineWidth = 1.5,
    speed = 0.3,
    alternate = true,
    size = 160,
    color = "#e4e4e7",
    minOpacity = 0.4,
    paused = false,
    label = "Thinking",
    ...rest
}: ArcWorkProps) {
    const settings: ArcSettings = { lines, cuts, cutSpacing, lineSpacing, lineWidth, speed, alternate, size, color, minOpacity, paused };
    return <LoaderCanvas settings={settings} targets={arcTargets} shape={arcShape} settle={arcSettle} scene={scene} label={label} {...rest} />;
}

export default ArcWork;

let probe: CanvasRenderingContext2D | null = null;

/** Resolves any CSS color to sRGB [r, g, b, a] by painting it into one pixel, so it can be blended. */
function parseColor(color: string): [number, number, number, number] {
    probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!probe) return [228, 228, 231, 1];
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000"; // An invalid color leaves fillStyle as it was, so start from a known one.
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
}

/** A CSS color as glide targets, so a color change blends instead of jumping. */
function colorTargets(color: string) {
    const [red, green, blue, alpha] = parseColor(color);
    return { red, green, blue, alpha };
}

/** The blended color as an opaque CSS color; its alpha is applied per dot through globalAlpha. */
function rgb(v: { red: number; green: number; blue: number }) {
    return `rgb(${v.red} ${v.green} ${v.blue})`;
}

function easeInOutCubic(t: number) {
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of progress 0..1. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
    const ax = 3 * x1 - 3 * x2 + 1;
    const bx = 3 * x2 - 6 * x1;
    const cx = 3 * x1;
    const ay = 3 * y1 - 3 * y2 + 1;
    const by = 3 * y2 - 6 * y1;
    const cy = 3 * y1;
    const curveX = (s: number) => ((ax * s + bx) * s + cx) * s;
    const curveY = (s: number) => ((ay * s + by) * s + cy) * s;
    const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
    return (t: number) => {
        if (t <= 0) return 0;
        if (t >= 1) return 1;
        // Newton's method finds the curve parameter whose x is `t`; bisection catches the flat spots.
        let s = t;
        for (let i = 0; i < 6; i++) {
            const dx = curveX(s) - t;
            const slope = slopeX(s);
            if (Math.abs(dx) < 1e-6) return curveY(s);
            if (Math.abs(slope) < 1e-6) break;
            s -= dx / slope;
        }
        let lo = 0;
        let hi = 1;
        s = t;
        for (let i = 0; i < 20; i++) {
            const x = curveX(s);
            if (Math.abs(x - t) < 1e-6) break;
            if (x < t) lo = s;
            else hi = s;
            s = (lo + hi) / 2;
        }
        return curveY(s);
    };
}

/** Strong ease-out, `cubic-bezier(0.23, 1, 0.32, 1)`: for things arriving or leaving. */
const easeOut = cubicBezier(0.23, 1, 0.32, 1);

/** Strong ease-in-out, `cubic-bezier(0.77, 0, 0.175, 1)`: for things moving or morphing on screen. */
const easeInOut = cubicBezier(0.77, 0, 0.175, 1);

/**
 * Glide times are a spring's time constant, not a duration: a glide is about 90% of the way to its target
 * after twice its time, so `SETTLE` reads as a ~240ms change.
 */

/** Seconds (roughly) a changed prop takes to glide to its new value: size, spacing, timing and the like. */
const SETTLE = 0.12;

/** Color and opacity: faster, since nothing moves (~150ms). */
const FADE_SETTLE = 0.075;

/** Changing animation: one motion blending into the next (~300ms). */
const BLEND_SETTLE = 0.15;

/** Pausing: seconds (roughly) the animation takes to coast to a stop (~300ms). */
const STOP_SETTLE = 0.15;

/** Resuming: seconds (roughly) the animation takes to get back up to speed (~400ms). */
const START_SETTLE = 0.2;

/** A value that glides toward its target on a critically damped spring: no jump, no overshoot. */
type Glide = { value: number; velocity: number; target: number };

function glide(value: number): Glide {
    return { value, velocity: 0, target: value };
}

function snap(g: Glide) {
    g.value = g.target;
    g.velocity = 0;
}

/** Moves `g` toward its target. Returns false once it has arrived and is at rest. */
function stepGlide(g: Glide, dt: number, time: number) {
    if (g.value === g.target && g.velocity === 0) return false;
    const omega = 2 / time;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = g.value - g.target;
    const temp = (g.velocity + omega * change) * dt;
    g.velocity = (g.velocity - omega * temp) * decay;
    g.value = g.target + (change + temp) * decay;
    if (Math.abs(g.value - g.target) < 1e-3 && Math.abs(g.velocity) < 1e-3) snap(g);
    return true;
}

/** The glided value of every target, plus the canvas `size` and the pause `rate` (0 paused, 1 running). */
type Values<K extends string> = Record<K | "size" | "rate", number>;

/** What a scene sees each frame. `layers` holds every shape on screen; more than one while a change cross-fades. */
interface Frame<S, K extends string, L> {
    settings: S;
    v: Values<K>;
    layers: { shape: L; fade: number }[];
    size: number;
    /** The viewer asked for reduced motion: the clock holds still, so a scene that ends somewhere should jump there. */
    reduced: boolean;
}

interface Scene<S, K extends string, L> {
    /** Moves the scene's own clock on by `dt` seconds. Scale by `v.rate` so pausing coasts to a stop. */
    advance?(dt: number, frame: Frame<S, K, L>): void;
    /** Paints one frame onto a cleared canvas, already scaled to `size` px. */
    draw(ctx: CanvasRenderingContext2D, frame: Frame<S, K, L>): void;
}

interface LoaderCanvasProps<S extends { size: number; paused: boolean }, K extends string, L>
    extends Omit<HTMLAttributes<HTMLDivElement>, "color"> {
    /** The latest props. Read by `targets` and `shape` on every render, and by the scene every frame. */
    settings: S;
    /** Every number the scene reads, as the latest settings want it. Each glides to its new value. */
    targets: (s: NoInfer<S>) => Record<K, number>;
    /**
     * Geometry rebuilt when its key changes. The old shape's fade glides to 0 while the new one's glides to 1:
     * a plain cross-fade, unless `morph` links the two so the scene can move one into the other.
     */
    shape?: {
        key: (s: NoInfer<S>) => string;
        build: (s: NoInfer<S>) => L;
        /** Called when `to` replaces `from`, whose fade is `fade` at that moment. */
        morph?: (from: L, to: L, fade: number) => void;
        /** Seconds (roughly) a shape change takes. Defaults to `BLEND_SETTLE`. */
        settle?: number;
    };
    /** Seconds (roughly) each target takes to glide to a new value, by key. Unlisted keys take `SETTLE`. */
    settle?: Partial<Record<NoInfer<K> | "size", number>>;
    /** Seconds (roughly) pausing takes to coast to a stop, and resuming to get back up to speed. */
    pause?: { stop: number; start: number };
    /** Called once on mount; the returned scene keeps its own clock between frames. */
    scene: () => Scene<NoInfer<S>, K, L>;
    label: string;
}

/**
 * A square canvas that runs a scene: props glide instead of jumping, pausing coasts, shape changes
 * cross-fade or morph, reduced motion holds still, and the loop sleeps once nothing is moving.
 */
function LoaderCanvas<S extends { size: number; paused: boolean }, K extends string, L>({
    settings,
    targets,
    shape,
    settle,
    pause,
    scene,
    label,
    className,
    style,
    ...rest
}: LoaderCanvasProps<S, K, L>) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // Only the first size reaches the DOM through React; after that the loop glides it.
    const [initialSize] = useState(settings.size);
    const latest = useRef({ settings, targets, shape, settle, pause, scene });
    const wakeRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        latest.current = { settings, targets, shape, settle, pause, scene };
        wakeRef.current?.();
    });

    useEffect(() => {
        const wrapper = wrapperRef.current;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!wrapper || !canvas || !ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const { settings: first, shape: shapeOf, scene: makeScene } = latest.current;
        const sceneNow = makeScene();
        const glides = {} as Record<string, Glide>;
        const v = {} as Values<K>;
        let shapes = shapeOf ? [{ key: shapeOf.key(first), shape: shapeOf.build(first), fade: glide(1) }] : [];
        const frameInfo: Frame<S, K, L> = { settings: first, v, layers: [], size: 1, reduced: reduceMotion.matches };
        let shownSize = -1;
        let frame = 0;
        let last = 0;
        // Off screen or in a hidden tab, the loop sleeps; it picks up where it left off once seen again.
        // Starts asleep: the observer's first report wakes it, so a page of loaders only paints the ones in view.
        let onScreen = false;
        const visible = () => onScreen && document.visibilityState === "visible";

        const targetsNow = () => {
            const { settings: s, targets } = latest.current;
            return { ...targets(s), size: s.size, rate: s.paused ? 0 : 1 } as Record<string, number>;
        };
        for (const [k, value] of Object.entries(targetsNow())) glides[k] = glide(value);
        // Target keys stay the same while mounted, so the loop walks these lists instead of building new ones a frame.
        const glideKeys = Object.keys(glides);
        const glideList = glideKeys.map((k) => glides[k]);
        // The layers the scene sees, refilled in place each frame.
        const layers: { shape: L; fade: number }[] = [];
        frameInfo.layers = layers;

        /** Refreshes what the scene reads from the glides and shapes. */
        const read = () => {
            for (let i = 0; i < glideKeys.length; i++) (v as Record<string, number>)[glideKeys[i]] = glideList[i].value;
            frameInfo.settings = latest.current.settings;
            layers.length = shapes.length;
            for (let i = 0; i < shapes.length; i++) {
                const layer = (layers[i] ??= { shape: shapes[i].shape, fade: 0 });
                layer.shape = shapes[i].shape;
                layer.fade = shapes[i].fade.value;
            }
            frameInfo.size = Math.max(1, v.size);
            frameInfo.reduced = reduceMotion.matches;
        };

        const sync = () => {
            const { settings: s, shape: shapeOf } = latest.current;
            for (const [k, value] of Object.entries(targetsNow())) glides[k].target = value;
            if (shapeOf) {
                const key = shapeOf.key(s);
                if (key !== shapes[shapes.length - 1].key) {
                    for (const shape of shapes) shape.fade.target = 0;
                    const fade = glide(0);
                    fade.target = 1;
                    const prev = shapes[shapes.length - 1];
                    const next = { key, shape: shapeOf.build(s), fade };
                    shapeOf.morph?.(prev.shape, next.shape, prev.fade.value);
                    shapes.push(next);
                }
            }
            // Reduced motion: hold still and apply changes at once.
            if (reduceMotion.matches) {
                glides.rate.target = 0;
                for (const g of Object.values(glides)) snap(g);
                for (const shape of shapes) snap(shape.fade);
            }
        };

        const draw = () => {
            read();
            const size = frameInfo.size;
            if (size !== shownSize) {
                shownSize = size;
                wrapper.style.width = wrapper.style.height = `${size}px`;
                canvas.style.width = canvas.style.height = `${size}px`;
                const px = Math.round(size * dpr);
                // Both sides: a fresh canvas is 300×150, so its width alone can already match (size 150 at 2x).
                if (canvas.width !== px || canvas.height !== px) canvas.width = canvas.height = px;
            }
            ctx.setTransform(canvas.width / size, 0, 0, canvas.width / size, 0, 0);
            ctx.clearRect(0, 0, size, size);
            sceneNow.draw(ctx, frameInfo);
            ctx.globalAlpha = 1;
        };

        const tick = (now: number) => {
            const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
            last = now;
            let moving = false;
            const times: Partial<Record<string, number>> = latest.current.settle ?? {};
            const pauseTimes = latest.current.pause;
            for (let i = 0; i < glideKeys.length; i++) {
                const k = glideKeys[i];
                const g = glideList[i];
                // Stopping and starting take their own times; every other target its own, else `SETTLE`.
                const time =
                    k === "rate"
                        ? g.target > 0
                            ? (pauseTimes?.start ?? START_SETTLE)
                            : (pauseTimes?.stop ?? STOP_SETTLE)
                        : (times[k] ?? SETTLE);
                if (stepGlide(g, dt, time)) moving = true;
            }
            const shapeSettle = latest.current.shape?.settle ?? BLEND_SETTLE;
            let gone = false;
            for (const shape of shapes) {
                if (stepGlide(shape.fade, dt, shapeSettle)) moving = true;
                if (shape.fade.target <= 0 && shape.fade.value <= 0) gone = true;
            }
            // Only rebuilt on the frame a faded-out shape finishes, not every frame.
            if (gone) shapes = shapes.filter((shape) => shape.fade.target > 0 || shape.fade.value > 0);

            if (sceneNow.advance) {
                read();
                sceneNow.advance(dt, frameInfo);
            }
            draw();
            // Sleep once everything has settled and the animation is paused, or nobody can see it.
            frame = visible() && (moving || glides.rate.value > 0) ? requestAnimationFrame(tick) : 0;
        };

        const wake = () => {
            sync();
            if (frame || !visible()) return;
            last = 0;
            frame = requestAnimationFrame(tick);
        };

        const sleepOrWake = () => {
            if (visible()) wake();
            else {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        };
        const observer = new IntersectionObserver(
            (entries) => {
                onScreen = entries[entries.length - 1].isIntersecting;
                sleepOrWake();
            },
            { rootMargin: "64px" },
        );
        observer.observe(wrapper);

        wakeRef.current = wake;
        reduceMotion.addEventListener("change", wake);
        document.addEventListener("visibilitychange", sleepOrWake);
        sync();
        return () => {
            cancelAnimationFrame(frame);
            wakeRef.current = null;
            observer.disconnect();
            reduceMotion.removeEventListener("change", wake);
            document.removeEventListener("visibilitychange", sleepOrWake);
        };
    }, []);

    const wrapperStyle: CSSProperties = { width: initialSize, height: initialSize, ...style };

    return (
        <div ref={wrapperRef} role="status" aria-label={label} className={className} style={wrapperStyle} {...rest}>
            <canvas ref={canvasRef} style={{ width: initialSize, height: initialSize, display: "block" }} />
        </div>
    );
}

/**
 * - `load`: every ring turns steadily.
 * - `work`: each arc's head runs ahead and its tail catches up, so arcs stretch and shrink as they turn.
 * - `plan`: each ring turns exactly one arc, then holds; the step starts at the outer ring and works inward.
 * - `assemble`: the cuts close until a ring is whole, then reopen, one ring after another going inward.
 * - `process`: a ring pulls inward and lets go, the pull travelling from the outer ring to the inner one.
 * - `run`: rings turn at whole-number speed ratios (1:2:3…), so the cuts line up on a regular beat.
 * - `think`: rings turn steadily and each arc fades from a bright head to a faint tail.
 * - `search`: rings click round by whole arcs in different amounts, like a lock trying combinations, then turn
 *   so every cut lines up, glow while they hold, and fall back to rest.
 * - `write`: each arc draws itself on from its tail, holds, then erases from its tail, one ring after another going
 *   inward; each pass writes one arc further on.
 * - `parallel`: each ring is a running call turning at its own pace, surging and easing off; rings past `active`
 *   (counting inward from the outer ring) close their cuts, dim and stop.
 * - `transfer`: the outer ring lights clockwise from 12 o'clock up to `progress` over a faint track while the inner
 *   rings turn slowly; with no `progress` it fills and empties on a loop.
 */
type ArcAnimation = "load" | "work" | "plan" | "assemble" | "process" | "run" | "think" | "search" | "write" | "parallel" | "transfer";

const ARC_ANIMATIONS: ArcAnimation[] = ["load", "work", "plan", "assemble", "process", "run", "think", "search", "write", "parallel", "transfer"];

/** Props every arc ring takes. */
interface ArcSettings {
    lines: number;
    cuts: number;
    cutSpacing: number;
    lineSpacing: number;
    lineWidth: number;
    speed: number;
    alternate: boolean;
    size: number;
    color: string;
    minOpacity: number;
    paused: boolean;
    /** Calls still running (0–6), counting inward from the outer ring; left out, all run. Only tasks reads it. */
    active?: number;
    /** How much has transferred (0–1); left out, progress fills and empties on a loop. Only transfer reads it. */
    progress?: number;
}

/** Every number the drawing reads, as the latest props want it. */
function arcTargets(s: ArcSettings) {
    return {
        ...colorTargets(s.color),
        lines: Math.min(6, Math.max(1, Math.round(s.lines))),
        cutSpacing: s.cutSpacing,
        lineSpacing: s.lineSpacing,
        lineWidth: s.lineWidth,
        speed: s.speed,
        // 1 = every ring spins the same way, -1 = neighbors counter-rotate. Gliding through 0 eases the switch.
        direction: s.alternate ? -1 : 1,
        minOpacity: s.minOpacity,
        // Fractional while gliding: the ring at the edge closes or reopens part of the way.
        active: Math.min(6, Math.max(0, s.active ?? 6)),
        // Whether a progress was given, so leaving it out glides back to the looping fill.
        determinate: s.progress === undefined ? 0 : 1,
        progress: clamp01(s.progress ?? 0),
    };
}

type ArcKey = keyof ReturnType<typeof arcTargets>;

/** Seconds (roughly) each prop takes to glide: color and opacity fade quickly, geometry takes `SETTLE`. */
const arcSettle: Partial<Record<ArcKey | "size", number>> = {
    red: FADE_SETTLE,
    green: FADE_SETTLE,
    blue: FADE_SETTLE,
    alpha: FADE_SETTLE,
    minOpacity: FADE_SETTLE,
    // A ring count change fades the ring past the whole count in or out where it stands: nothing moves.
    lines: FADE_SETTLE,
    cutSpacing: SETTLE,
    lineSpacing: SETTLE,
    lineWidth: SETTLE,
    size: SETTLE,
    // Speed is the clock's pace, so it eases like pausing does instead of lurching.
    speed: STOP_SETTLE,
    // Reversing is a stop and a start: the counter-rotating rings slow down, halt and wind back up the other way.
    direction: START_SETTLE,
    // A finished call coasts to a stop as its ring closes, like pausing.
    active: STOP_SETTLE,
    determinate: SETTLE,
    progress: SETTLE,
};

/** The cut count, clamped to 1–8. */
function arcCutsOf(s: ArcSettings) {
    return Math.min(8, Math.max(1, Math.round(s.cuts)));
}

/** A cut count can't be fractional, so a change cross-fades the old arcs out while the new ones fade in. */
const arcShape = {
    key: (s: ArcSettings) => String(arcCutsOf(s)),
    build: arcCutsOf,
    settle: FADE_SETTLE,
};

/** How much of each animation is on screen. The weights are blended, so a switch morphs the arcs. */
type ArcMotion = Record<ArcAnimation, number>;

/** Only `name` on screen. */
function soloArc(name: ArcAnimation): ArcMotion {
    const out = {} as ArcMotion;
    for (const a of ARC_ANIMATIONS) out[a] = a === name ? 1 : 0;
    return out;
}

const TAU = Math.PI * 2;

/**
 * The clock wraps after this many turns. Every animation repeats exactly within it (up to a whole arc),
 * so the wrap never shows.
 */
const PERIOD = 2;

/** Shortest a chasing arc gets, as a share of its full length. */
const CHASE_MIN = 0.12;

/** How far a comet's tail fades: 0 keeps the arc solid, 1 fades the tail out completely. */
const COMET_FADE = 0.88;

/**
 * Arcs each ring turns on each try, by ring (repeating past six). Every ring moves on every try and no two
 * neighbors move alike, so the tries read as guesses; the rings then turn back by the sum to line up.
 */
const UNLOCK_TRIES = [
    [1, -1, 2, 1, -2],
    [-2, 1, 1, -1, 2],
    [1, 2, -1, 2, 1],
    [-1, -1, 2, -2, 1],
    [2, 1, -2, 1, -1],
    [-1, 2, 1, -1, -2],
];

/**
 * When each try starts, in turns into the `PERIOD` (one every ~830ms at the default speed); then the line-up,
 * held ~1.5s, and the fall back to rest, which lands just before the loop wraps.
 */
const UNLOCK_AT = [0, 0.25, 0.5, 0.75, 1];

const UNLOCK_ALIGN = 1.25;

const UNLOCK_RELEASE = 1.7;

/** Turns one ring takes to make a try (~330ms at the default speed), and to line up or fall back (~470ms). */
const UNLOCK_TRY = 0.1;

const UNLOCK_SETTLE = 0.14;

/** Turns between one ring starting and the ring inside it (~130ms at the default speed). */
const UNLOCK_STAGGER = 0.04;

/** Writes per turn: three each `PERIOD`, one every ~2.2s at the default speed. */
const WRITE_RATE = 1.5;

/**
 * Shares of a write: drawing an arc on (or erasing it) takes 0.2 (~440ms at the default speed) and the erase starts
 * at 0.55. Each ring starts 0.06 (~130ms) after the ring outside it, so 3–4 rings are moving at once.
 */
const WRITE_DRAW = 0.2;

const WRITE_ERASE = 0.55;

const WRITE_STAGGER = 0.06;

/**
 * Each call's pace in turns per turn, by ring (repeating past six). Whole halves, so every ring has turned whole
 * turns when its clock wraps at `PERIOD`; neighbors differ so the calls read as independent.
 */
const TASK_PACE = [1, 1.5, 0.5, 1, 1.5, 0.5];

/** Surges each call's pace makes per `PERIOD`, by ring; whole numbers, so the surges repeat within it. */
const TASK_BEAT = [2, 3, 4, 3, 2, 4];

/** How far a call's pace swings either side of its own, as a share of it. Under 1, so no call ever runs backward. */
const TASK_SURGE = 0.6;

/** How much a finished call's ring dims: 0.35 drops it to about two-thirds of its resting opacity. */
const TASK_DIM = 0.35;

/** Opacity of the unlit track, as a share of the lit arcs'. */
const PROGRESS_TRACK = 0.22;

/**
 * The looping fill, in turns: the outer ring fills over 0.4 (~1.3s at the default speed), holds, and empties
 * from 0.5 the same way, once a turn.
 */
const PROGRESS_SWEEP = 0.4;

const PROGRESS_EMPTY = 0.5;

/** Where a ring's arcs sit in one animation. Animations are blended by mixing these. */
interface Pose {
    /** How far the first arc's middle has turned from the ring's resting offset, in radians, before direction. */
    turn: number;
    /** Length of every arc, in radians. */
    len: number;
    /** Radius change in px; negative pulls the ring inward. */
    dr: number;
    /** 0 = the ring's resting opacity, 1 = fully opaque. */
    glow: number;
    /** How much the arc fades from head to tail (0–1). */
    tail: number;
    /** 0 = the ring's opacity, 1 = dimmed by `TASK_DIM`. */
    dim: number;
    /** The lit stretch of the ring, as shares of a turn clockwise from 12 o'clock; outside it the arcs are faint. */
    litFrom: number;
    litTo: number;
}

function clamp01(t: number) {
    return Math.min(1, Math.max(0, t));
}

function frac(t: number) {
    return t - Math.floor(t);
}

/**
 * Adds to the path the pieces of the arc [from, from + len] that fall inside the window [at, at + span] (or outside
 * it, with `inside` false). Angles are in radians; `len` and `span` are at most a turn.
 */
function arcPart(ctx: CanvasRenderingContext2D, center: number, radius: number, from: number, len: number, at: number, span: number, inside: boolean) {
    const a = (((from - at) % TAU) + TAU) % TAU;
    // The arc can run past a whole turn from the window's start, so the window is checked a turn on as well.
    const windows = inside
        ? [
            [0, span],
            [TAU, TAU + span],
        ]
        : [
            [span, TAU],
            [TAU + span, 2 * TAU],
        ];
    for (const [lo, hi] of windows) {
        const s = Math.max(a, lo);
        const e = Math.min(a + len, hi);
        if (e <= s) continue;
        ctx.moveTo(center + Math.cos(at + s) * radius, center + Math.sin(at + s) * radius);
        ctx.arc(center, center, radius, at + s, at + e);
    }
}

/** 0 → 1 → 0 over the first `width` of each cycle, resting at 0 for the rest. */
function bump(t: number, width: number) {
    const u = frac(t) / width;
    return u < 1 ? 0.5 - 0.5 * Math.cos(TAU * u) : 0;
}

/**
 * Concentric rings, counted inward from the outer edge, each split into `cuts` equal arcs (the shape, so a cut
 * change cross-fades). `motion` says how much of each animation is on screen; it is read every frame, so a switch
 * can glide.
 */
function arcScene<S extends ArcSettings, K extends string>(motion: (v: Values<K | ArcKey>) => ArcMotion): Scene<S, K | ArcKey, number> {
    let turns = 0;
    // Each running call keeps its own clock, so a finished one can stop where it is and pick up there if it reopens.
    const taskClocks = TASK_PACE.map(() => 0);
    const pose: Pose = { turn: 0, len: 0, dr: 0, glow: 0, tail: 0, dim: 0, litFrom: 0, litTo: 0 };
    const turnOf = ARC_ANIMATIONS.map(() => 0);
    // A ring looks the same turned by a whole arc, so each animation's turn can drop whole arcs (`shifts`, per ring)
    // to start a switch within half an arc of the one on screen, and a reversal can turn about the nearest half arc
    // (`pivots`) instead of about 0, which is up to two turns away. Both are re-picked only while nothing is
    // blending, where changing them doesn't show; mid-blend they hold, so nothing jumps.
    const shifts: number[][] = [];
    const pivots: number[] = [];

    // Each animation's share this frame, reused so drawing allocates nothing.
    const weights: number[] = ARC_ANIMATIONS.map(() => 0);

    /** True when one animation is fully on screen and the rings' direction has settled. */
    const steadyAt = (v: Values<K | ArcKey>) => {
        if (Math.abs(v.direction) !== 1) return false;
        const mix = motion(v);
        // Exactly one animation on, and that one fully: counted in place rather than through a filtered list.
        let on = 0;
        let full = false;
        for (const name of ARC_ANIMATIONS) {
            if (!(mix[name] > 0)) continue;
            on++;
            full = mix[name] === 1;
        }
        return on === 1 && full;
    };

    return {
        advance(dt, { v }) {
            turns += dt * v.speed * v.rate;
            const steady = steadyAt(v);
            // Every turn jumps by whole arcs at the wrap, which only hides when nothing is blending.
            if (steady) turns %= PERIOD;
            for (let j = 0; j < taskClocks.length; j++) {
                taskClocks[j] += dt * v.speed * v.rate * (1 - clamp01(j + 1 - v.active));
                if (steady) taskClocks[j] %= PERIOD;
            }
        },
        draw(ctx, { v, size, layers }) {
            const lineWidth = Math.max(0, v.lineWidth);
            const spacing = Math.max(0, v.lineSpacing);
            const minOpacity = v.minOpacity;
            // Fractional while gliding: the ring past the whole count fades in or out.
            const count = Math.max(1, v.lines);
            const center = size / 2;
            const outer = Math.max(1, center - lineWidth);
            const color = rgb(v);

            const mix = motion(v);
            // The weights, their sum, and the first strongest, as `indexOf(Math.max(...weights))` would find it.
            let sum = 0;
            let active = 0;
            for (let a = 0; a < ARC_ANIMATIONS.length; a++) {
                sum += weights[a] = Math.max(0, mix[ARC_ANIMATIONS[a]]);
                if (weights[a] > weights[active]) active = a;
            }
            const total = sum || 1;
            const steady = steadyAt(v);

            ctx.lineWidth = lineWidth;
            ctx.lineCap = "round";

            for (let l = 0; l < layers.length; l++) {
                const { shape: cuts, fade: layerFade } = layers[l];
                // Only the newest layer re-picks shifts and pivots; the one fading out reuses them.
                const newest = l === layers.length - 1;
                const segment = TAU / cuts;
                const cut = Math.min(segment, (Math.max(0, v.cutSpacing) * Math.PI) / 180);

                for (let j = 0; j < Math.ceil(count); j++) {
                    const restRadius = outer - j * spacing;
                    if (restRadius <= lineWidth / 2) break;
                    const presence = Math.min(1, count - j);
                    const k = Math.max(0, 1 - j / Math.max(1, count - 1)); // 1 = outer, 0 = innermost
                    const spin = j % 2 === 0 ? 1 : v.direction;
                    // Round caps reach past the arc's ends, so pull them back to keep the cut its real width.
                    const cap = lineWidth / 2 / restRadius;
                    // The arc length that leaves exactly `cut` between neighbors, and the longest before caps touch.
                    const full = Math.max(0, segment - cut - 2 * cap);
                    const closed = Math.max(0, segment - 2 * cap);
                    // Each ring starts half a segment on from its neighbor, so the cuts don't line up.
                    const offset = j * (segment / 2) - Math.PI / 2;

                    pose.turn = pose.len = pose.dr = pose.glow = pose.tail = pose.dim = pose.litFrom = pose.litTo = 0;
                    for (let a = 0; a < ARC_ANIMATIONS.length; a++) {
                        const w = weights[a] / total;
                        let turn = turns * TAU;
                        let len = full;
                        let dr = 0;
                        let glow = 0;
                        let tail = 0;
                        let dim = 0;
                        let litFrom = 0;
                        let litTo = 1;

                        switch (ARC_ANIMATIONS[a]) {
                            case "work": {
                                // Two cycles a turn. The head runs out in the first half, the tail catches up in the second;
                                // a slow drift makes each cycle move the arcs on exactly one segment, so the loop is seamless.
                                // easeInOutCubic rather than the stronger easeInOut: head and tail hand over at rest while the
                                // drift keeps going, and a stronger curve stalls that hand-over into a stutter.
                                const x = turns * 2 - j * 0.08;
                                const n = Math.floor(x);
                                const u = x - n;
                                const min = full * CHASE_MIN;
                                const run = full - min;
                                const head = min + run * easeInOutCubic(clamp01(u / 0.5));
                                const back = run * easeInOutCubic(clamp01((u - 0.5) / 0.5));
                                const drift = (segment - run) * u;
                                len = head - back;
                                turn = n * segment + drift + (head + back) / 2 - full / 2;
                                break;
                            }
                            case "plan": {
                                // Two steps a turn. Each ring takes 40% of a cycle to move one arc, starting 12% after the ring
                                // outside it, so 3–4 rings are moving at once. The strong ease-in-out makes each step a dial's
                                // click: a quick turn that settles firmly onto the next arc.
                                const x = turns * 2 - j * 0.12;
                                const n = Math.floor(x);
                                const move = clamp01((x - n) / 0.4);
                                turn = (n + easeInOut(move)) * segment;
                                glow = Math.sin(Math.PI * move);
                                break;
                            }
                            case "assemble": {
                                // One wave a turn, travelling inward; the rings drift at half the spin speed.
                                const g = bump(turns - j * 0.15, 0.5);
                                turn = turns * TAU * 0.5;
                                len = full + (closed - full) * g;
                                glow = g;
                                break;
                            }
                            case "process": {
                                const pull = bump(turns - j * 0.12, 0.4);
                                turn = turns * TAU * 0.5;
                                dr = -Math.min(spacing * 0.6, restRadius * 0.5) * pull;
                                glow = pull;
                                break;
                            }
                            case "run": {
                                // Ring j turns (j + 1) half-turns for every half-turn of the outer ring. Taking the ring's offset
                                // back out leaves no offset between them, so every ring's cuts line up again whenever the outer
                                // ring has turned a whole number of arcs ÷ 2.
                                turn = turns * TAU * 0.5 * (j + 1) - j * (segment / 2);
                                break;
                            }
                            case "think":
                                tail = 1;
                                break;
                            case "search": {
                                // Every move is a whole number of arcs, except the line-up and the fall back, which are each half an
                                // arc times the ring index: that cancels the half-arc offset between neighbors, so the cuts align.
                                // Each move takes the strong ease-in-out of a dial clicking from one stop onto the next.
                                const u = ((turns % PERIOD) + PERIOD) % PERIOD - j * UNLOCK_STAGGER;
                                const moves = UNLOCK_TRIES[j % UNLOCK_TRIES.length];
                                const sum = moves.reduce((a, b) => a + b, 0);
                                const moveAt = (at: number, span: number) => clamp01((u - at) / span);
                                let arcs = 0;
                                let moving = 0;
                                for (let i = 0; i < moves.length; i++) {
                                    const m = moveAt(UNLOCK_AT[i], UNLOCK_TRY);
                                    arcs += moves[i] * easeInOut(m);
                                    moving = Math.max(moving, Math.sin(Math.PI * m));
                                }
                                const align = moveAt(UNLOCK_ALIGN, UNLOCK_SETTLE);
                                const release = moveAt(UNLOCK_RELEASE, UNLOCK_SETTLE);
                                arcs += (-sum - j / 2) * easeInOut(align) + (j / 2) * easeInOut(release);
                                turn = arcs * segment;
                                // A click glows a little; once lined up the rings glow fully until they fall back.
                                glow = Math.max(moving * 0.5, easeInOut(align) * (1 - easeInOut(release)));
                                break;
                            }
                            case "write": {
                                // The tail holds while the head draws the arc on, then the head holds while the tail erases it. Both
                                // are arriving and leaving, so they take the strong ease-out. Each write sits one arc further on,
                                // landing on the pattern; the empty arc slides across the cut between writes, where nothing shows.
                                const x = turns * WRITE_RATE - j * WRITE_STAGGER;
                                const n = Math.floor(x);
                                const u = x - n;
                                const drawn = easeOut(clamp01(u / WRITE_DRAW));
                                const erased = easeOut(clamp01((u - WRITE_ERASE) / WRITE_DRAW));
                                const across = clamp01((u - WRITE_ERASE - WRITE_DRAW) / (1 - WRITE_ERASE - WRITE_DRAW));
                                len = full * (drawn - erased);
                                turn = n * segment - full / 2 + full * erased + len / 2 + (segment - full) * across;
                                break;
                            }
                            case "parallel": {
                                // The ring's own clock stops as its call finishes, so the turn holds; the pace surges on its own beat.
                                const c = taskClocks[j % taskClocks.length];
                                const pace = TASK_PACE[j % TASK_PACE.length];
                                const beat = (TAU * TASK_BEAT[j % TASK_BEAT.length]) / PERIOD;
                                const done = clamp01(j + 1 - v.active);
                                turn = TAU * pace * (c + (TASK_SURGE / beat) * Math.sin(beat * c));
                                len = full + (closed - full) * done;
                                dim = done;
                                break;
                            }
                            case "transfer": {
                                // The outer ring holds with a cut at 12 o'clock so the fill starts there; the inner rings drift at half
                                // the spin speed. The loop fills and empties with the ease-in-out of something moving on screen.
                                if (j > 0) {
                                    turn = turns * TAU * 0.5;
                                    break;
                                }
                                turn = segment / 2;
                                const u = frac(turns);
                                const loopTo = easeInOut(clamp01(u / PROGRESS_SWEEP));
                                const loopFrom = easeInOut(clamp01((u - PROGRESS_EMPTY) / PROGRESS_SWEEP));
                                litFrom = (1 - v.determinate) * loopFrom;
                                litTo = v.determinate * v.progress + (1 - v.determinate) * loopTo;
                                break;
                            }
                        }

                        turnOf[a] = turn;
                        if (w <= 0) continue;
                        pose.len += len * w;
                        pose.dr += dr * w;
                        pose.glow += glow * w;
                        pose.tail += tail * w;
                        pose.dim += dim * w;
                        pose.litFrom += litFrom * w;
                        pose.litTo += litTo * w;
                    }

                    const shift = (shifts[j] ??= ARC_ANIMATIONS.map(() => 0));
                    if (steady && newest) for (let a = 0; a < ARC_ANIMATIONS.length; a++) shift[a] = Math.round((turnOf[a] - turnOf[active]) / segment);
                    for (let a = 0; a < ARC_ANIMATIONS.length; a++) {
                        if (weights[a] > 0) pose.turn += (turnOf[a] - shift[a] * segment) * (weights[a] / total);
                    }
                    if (steady && newest) pivots[j] = Math.round(pose.turn / (segment / 2));
                    // At a whole direction this is offset ± turn, give or take whole arcs; between, the ring slows through 0.
                    const pivot = (pivots[j] ?? 0) * (segment / 2);
                    const rot = offset + spin * (pose.turn - pivot) + pivot;

                    const radius = Math.max(lineWidth / 2, restRadius + pose.dr);
                    const len = Math.max(0, Math.min(closed, pose.len));
                    const rest = minOpacity + (1 - minOpacity) * k;
                    const opacity = (rest + (1 - rest) * clamp01(pose.glow)) * (1 - TASK_DIM * clamp01(pose.dim));
                    const alpha = v.alpha * layerFade * presence * opacity;

                    // An arc that fills its whole segment is drawn as a plain circle, so the caps don't stack up.
                    const whole = len >= closed - 1e-4 && cut <= 1e-4;
                    const start = rot - len / 2;
                    // The tail shrinks as a reversing ring slows and grows back as it speeds up the other way.
                    const fade = COMET_FADE * clamp01(pose.tail) * Math.min(1, Math.abs(spin));

                    if (fade > 1e-3 && !whole && len > 0) {
                        // A conic gradient per ring, repeating each segment: faint at the tail, full at the head.
                        // The head leads the way the ring turns, so a counter-rotating ring has it at the start.
                        const gradient = ctx.createConicGradient(start - cap, center, center);
                        const lead = spin >= 0;
                        const faint = `rgb(${v.red} ${v.green} ${v.blue} / ${1 - fade})`;
                        const span = (len + 2 * cap) / segment;
                        for (let i = 0; i < cuts; i++) {
                            const from = i / cuts;
                            const to = from + span / cuts;
                            gradient.addColorStop(from, lead ? faint : color);
                            gradient.addColorStop(Math.min(1, to), lead ? color : faint);
                            if (to < 1) gradient.addColorStop(Math.min(1, to + 1e-4), faint);
                        }
                        ctx.strokeStyle = gradient;
                    } else {
                        ctx.strokeStyle = color;
                    }

                    const litAt = -Math.PI / 2 + clamp01(pose.litFrom) * TAU;
                    const litSpan = clamp01(pose.litTo - clamp01(pose.litFrom)) * TAU;
                    if (litSpan >= TAU - 1e-4) {
                        ctx.globalAlpha = alpha;
                        ctx.beginPath();
                        if (whole) {
                            ctx.arc(center, center, radius, 0, TAU);
                        } else if (len > 0) {
                            for (let i = 0; i < cuts; i++) {
                                const from = start + i * segment;
                                ctx.moveTo(center + Math.cos(from) * radius, center + Math.sin(from) * radius);
                                ctx.arc(center, center, radius, from, from + len);
                            }
                        }
                        ctx.stroke();
                    } else if (len > 0) {
                        // Part of the ring is lit: the arcs are split at the window's edges, lit pieces first, then the faint track.
                        for (const inside of [true, false]) {
                            ctx.globalAlpha = inside ? alpha : alpha * PROGRESS_TRACK;
                            ctx.beginPath();
                            if (whole) arcPart(ctx, center, radius, start, TAU, litAt, litSpan, inside);
                            else for (let i = 0; i < cuts; i++) arcPart(ctx, center, radius, start + i * segment, len, litAt, litSpan, inside);
                            ctx.stroke();
                        }
                    }
                }
            }
        },
    };
}
