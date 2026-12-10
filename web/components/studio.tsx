"use client"

import * as React from "react"
import {
  BookOpenIcon, ChevronDownIcon, DownloadIcon, EraserIcon, Maximize2Icon, PauseIcon, PenLineIcon, PlayIcon, PlusIcon, ShuffleIcon, SparkleIcon, XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { createEngine, MODES, MOTIONS } from "@/lib/engine"
import { cn } from "@/lib/utils"
import { Progress, Spinner } from "@/components/spinners"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

type Engine = NonNullable<ReturnType<typeof createEngine>>
type Params = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// [key, label, min, max, step]
type Ctl = [string, string, number, number, number]
const SECTIONS: { title: string; open?: boolean; ctls: Ctl[] }[] = [
  { title: "Pen", open: true, ctls: [["brushSize", "Brush size", 0.01, 0.3, 0.005], ["brushHeat", "Brush heat", 0.02, 1, 0.01],
    ["cooling", "Cool down (per s)", 0, 1, 0.01], ["drawAmt", "Drawing strength", 0, 2, 0.01]] },
  { title: "Shape", ctls: [["count", "Count", 1, 18, 1], ["spacing", "Spacing", 0.01, 0.6, 0.005], ["size", "Size", 0.2, 2, 0.01], ["bend", "Bend", -1.5, 1.5, 0.01],
    ["soft", "Softness / blur", 0.3, 3, 0.01], ["stretch", "Stretch (vortex)", 0.2, 2, 0.01], ["breakup", "Organic breakup", 0, 1, 0.01]] },
  { title: "Transform", ctls: [["offsetX", "Offset X", -1.5, 1.5, 0.01], ["offsetY", "Offset Y", -1, 1, 0.01], ["rotation", "Rotation", -3.14, 3.14, 0.01], ["scale", "Scale", 0.3, 3, 0.01]] },
  { title: "Physics", ctls: [["flow", "Flow strength", 0, 1, 0.005], ["flowAngle", "Flow direction", -3.14, 3.14, 0.01], ["warp", "Turbulence", 0, 1, 0.005],
    ["warpScale", "Warp detail", 0.2, 6, 0.05], ["motion", "Wander", 0, 2, 0.01], ["rotWobble", "Sway", 0, 0.5, 0.005], ["smear", "Smear length", 0, 0.8, 0.005],
    ["smearAngle", "Smear angle", -3.14, 3.14, 0.01], ["seed", "Seed", 0, 100, 0.1]] },
  { title: "Tone", ctls: [["thresh", "Threshold", -0.3, 0.6, 0.005], ["gain", "Heat gain", 0.2, 3, 0.01], ["gamma", "Gamma", 0.3, 3, 0.01],
    ["heatNoise", "Heat noise", 0, 1, 0.01], ["halo", "Halo fade", 0, 1, 0.01], ["hardness", "Band hardness", 0, 1, 0.01], ["blend", "Contour blend", 0, 1, 0.01]] },
  { title: "Grain", ctls: [["grain", "Amount", 0, 0.3, 0.001], ["grainSize", "Size", 0.5, 5, 0.05], ["blurGrain", "Less on highlights", 0, 1, 0.01], ["vignette", "Vignette", 0, 1, 0.01]] },
]
const TEXT_CTLS: Ctl[] = [["textSize", "Size", 0.1, 0.8, 0.01], ["textSlant", "Slant", -0.5, 0.6, 0.01], ["textCondense", "Condense", 0.4, 1.4, 0.01],
  ["textTrack", "Letter spacing", -0.15, 0.3, 0.005], ["textHaloSize", "Glow size", 0, 0.2, 0.002], ["textHaloHeat", "Glow heat", 0, 1, 0.01],
  ["textMelt", "Melt", 0, 3, 0.01], ["textY", "Vertical position", -0.5, 0.5, 0.01]]
const RAMP_KEYS = new Set(["hardness", "blend"])
const RESOLUTIONS = ["1280x720", "1920x1080", "3840x2160"]
const TEMPLATES = ["16:9 canvas", "Poster pair", "Poster", "Story 9:16", "Square post", "Mixtape cover", "Gig bands", "Lineup poster", "Night flyer"] as const
type Template = (typeof TEMPLATES)[number]

const stamp = () => new Date().toISOString().slice(0, 10)
const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-")
const decimals = (step: number) => Math.max(0, -Math.floor(Math.log10(step)))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
function save(blob: Blob, name: string) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

// Every slot in a template is the same size: the engine renders once per frame and copies into each.
const Edit = ({ as: Tag, className, children }: { as: "h2" | "p"; className?: string; children: React.ReactNode }) => (
  <Tag className={className} contentEditable suppressContentEditableWarning spellCheck={false}>{children}</Tag>
)
function Mockup({ name }: { name: Template }) {
  switch (name) {
    case "Poster pair":
      return (
        <>
          <div className="m poster"><div className="txt"><Edit as="h2">Agents and<br />their heat</Edit><Edit as="p">yourname.com</Edit></div><canvas className="slot" /></div>
          <div className="m poster dark"><div className="txt"><Edit as="h2">Trace every<br />signal</Edit><Edit as="p">yourname.com</Edit></div><canvas className="slot" /></div>
        </>
      )
    case "Poster":
      return <div className="m poster bleed"><canvas className="slot" /><div className="txt"><Edit as="h2">Thermal<br />Grain</Edit><Edit as="p">Vol. 01 — 2026</Edit></div></div>
    case "Story 9:16":
      return <div className="m story bleed"><canvas className="slot" /><div className="txt"><Edit as="p">Your 2026 in review</Edit><Edit as="h2">You ran<br />hot all year</Edit></div></div>
    case "Square post":
      return <div className="m square bleed"><canvas className="slot" /><div className="txt"><Edit as="h2">Top genre:<br />Heat</Edit><Edit as="p">@yourhandle</Edit></div></div>
    case "16:9 canvas":
      return <div className="m full"><canvas className="slot" /></div>
    case "Mixtape cover":
      return (
        <div className="m mix">
          <canvas className="slot" />
          <div className="ov">
            <Edit as="h2" className="mix-word">cura</Edit>
            <Edit as="p" className="mix-title">Sentimento</Edit>
            <Edit as="p" className="mix-vol">Vol.1</Edit>
            <Edit as="p" className="mix-small">Weekly Playlist Nº1<br />1 February – 7 February<br />Duration 42 min</Edit>
            <Edit as="p" className="mix-sub">selects</Edit>
            <div className="mix-names">
              {["Bullion", "Daniel Avery", "Health", "Kelly Lee Owens", "Oneohtrix Point Never", "Carbou", "Darkside", "Il Quadro di Troisi", "Lewis Ofman", "Salem"].map((n) => (
                <Edit key={n} as="p">{n}</Edit>
              ))}
            </div>
          </div>
        </div>
      )
    case "Gig bands":
      return (
        <div className="m bands">
          <canvas className="slot" />
          <div className="ov">
            <Edit as="p" className="bands-host">Rose Avenue<br />&amp; Zamna present</Edit>
            <div className="bands-rule" />
            <Edit as="h2" className="bands-title">Rüfüs<br />du Sol</Edit>
            <Edit as="p" className="bands-dj">DJ set</Edit>
            <Edit as="p" className="bands-date">Thursday Jan 11<br />Zamna Tulum, MX</Edit>
            <Edit as="p" className="bands-lineup">+ Full<br />lineup TBA</Edit>
          </div>
        </div>
      )
    case "Lineup poster":
      return (
        <div className="m lineup">
          <canvas className="slot" />
          <div className="ov">
            <Edit as="p" className="lineup-presents">P-Rallel presents</Edit>
            <Edit as="h2" className="lineup-title">Nevermind</Edit>
            <div className="lineup-names">
              {["p→rallel", "A–Z", "Charisse C", "Jordss", "Nosa", "Scratchclart", "Tommy Gold", "+ Special guests"].map((n) => (
                <Edit key={n} as="p">{n}</Edit>
              ))}
            </div>
            <Edit as="p" className="lineup-date">Saturday 22nd October<br />Village Underground, London</Edit>
          </div>
        </div>
      )
    case "Night flyer":
      return (
        <div className="m flyer">
          <canvas className="slot" />
          <div className="ov">
            <Edit as="p" className="flyer-top">Primer The Room @ Noches de Sol</Edit>
            <div className="flyer-chips">
              <Edit as="p">8 de junio</Edit>
              <Edit as="p">Luz de Gas</Edit>
              <Edit as="p">00:00 till 05:00</Edit>
            </div>
            <Edit as="h2" className="flyer-title">The Room ®<br />Till Sunrise<br />@ Luz de Gas</Edit>
            <Edit as="p" className="flyer-foot">The Room</Edit>
          </div>
        </div>
      )
  }
}

// Each new template opens with the colour look from its reference
const TEMPLATE_LOOK: Partial<Record<Template, string>> = {
  "Mixtape cover": "Cura Haze",
  "Gig bands": "Prism Bands",
  "Lineup poster": "Acid Lime",
  "Night flyer": "Neon Red",
}

function Loader({ ready }: { ready: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const intro = React.useRef<Promise<unknown>>(Promise.resolve())
  const [gone, setGone] = React.useState(false)
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches
  React.useEffect(() => {
    if (calm()) return
    intro.current = import("animejs").then(({ animate, stagger }) => Promise.all([
      animate(".loader-ch", { opacity: [0, 1], translateY: ["0.6em", 0], delay: stagger(35), duration: 700, ease: "outExpo" }),
      animate(".loader-bar", { scaleX: [0, 1], duration: 1300, ease: "inOutQuad" }),
    ])).catch(() => {})
  }, [])
  React.useEffect(() => {
    if (!ready) return
    intro.current
      .then(() => calm() ? null : import("animejs").then(({ animate }) => animate(ref.current!, { opacity: 0, duration: 500, ease: "outQuad" })))
      .catch(() => {})
      .finally(() => setGone(true))
  }, [ready])
  if (gone) return null
  const title = "Thermal Grain Studio"
  return (
    <div ref={ref} role="status" aria-label="Loading Thermal Grain Studio" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-background">
      <h1 className="text-4xl font-semibold tracking-tight">
        {[...title].map((c, i) => <span key={i} className="loader-ch inline-block opacity-0 motion-reduce:opacity-100">{c === " " ? " " : c}</span>)}
      </h1>
      <Spinner label="Warming up the shader…" shimmer colors={["#ff8a73", "#32d97c", "#4fb4ff"]} className="text-muted-foreground" />
      <div className="loader-bar h-0.5 w-60 origin-left scale-x-0 rounded-full bg-[linear-gradient(90deg,#5a2c2a,#ff8a73,#32d97c,#4fb4ff,#bdb8ff)] motion-reduce:scale-x-100" />
    </div>
  )
}

// Collapsible right-panel section: small caps heading with a chevron, like the reference
function Section({ title, open: initial = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(initial)
  return (
    <div className="border-b">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-3 text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase hover:text-foreground"
      >
        {title}
        <ChevronDownIcon className={cn("size-4 transition-transform", !open && "-rotate-90")} />
      </button>
      {open && <div className="flex flex-col gap-4 px-4 pb-5">{children}</div>}
    </div>
  )
}

function RailIcon({ label, active, onClick, href, children }: {
  label: string; active?: boolean; onClick?: () => void; href?: string; children: React.ReactNode
}) {
  const cls = cn("flex size-10 items-center justify-center rounded-full transition-colors [&_svg:not([class*='size-'])]:size-5",
    onClick || href ? "hover:bg-white/10" : "", active && "bg-white/15")
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={cls}>{children}</a>
          : onClick ? <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} className={cls}>{children}</button>
          : <span aria-label={label} className={cls}>{children}</span>}
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={6}>{label}</TooltipContent>
    </Tooltip>
  )
}

function SliderRow({ id, label, min, max, step, value, onChange }: {
  id: string; label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void
}) {
  return (
    <Field>
      <div className="flex items-center justify-between">
        <FieldLabel htmlFor={id} className="font-normal">{label}</FieldLabel>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{Number(value).toFixed(decimals(step))}</span>
      </div>
      <Slider id={id} min={min} max={max} step={step} value={[value]} onValueChange={([v]) => onChange(v)} />
    </Field>
  )
}

// Option tiles: the reference's STYLE grid. Selected tile inverts.
const tileClass = "h-auto min-h-9 w-full justify-center rounded-md border bg-transparent px-2 py-2 text-xs font-normal whitespace-normal data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background"

export function Studio() {
  const glRef = React.useRef<HTMLCanvasElement>(null)
  const stageRef = React.useRef<HTMLDivElement>(null)
  const [eng, setEng] = React.useState<Engine | null>(null)
  const [, bump] = React.useReducer((x: number) => x + 1, 0)
  const [thumbs, setThumbs] = React.useState<{ name: string; url: string }[]>([])
  const [look, setLook] = React.useState("Ember Arcs")
  const [tpl, setTpl] = React.useState<Template>("16:9 canvas")
  const [penOn, setPenOn] = React.useState(false)
  const [paused, setPaused] = React.useState(false)
  const [now, setNow] = React.useState(0)
  const [res, setRes] = React.useState("1920x1080")
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    const e = createEngine(glRef.current!)
    if (!e) { setFailed(true); return }
    setThumbs(e.thumbs())
    e.applyPreset("Ember Arcs")
    setEng(e)
    document.fonts.ready.then(() => e.drawText(getComputedStyle(document.body).fontFamily)) // canvas text in Geist
    return () => e.destroy()
  }, [])
  React.useEffect(() => {
    eng?.setSlots([...stageRef.current!.querySelectorAll<HTMLCanvasElement>("canvas.slot")])
  }, [eng, tpl])
  React.useEffect(() => {
    if (!eng) return
    const t = setInterval(() => setNow(eng.time()), 200)
    return () => clearInterval(t)
  }, [eng])

  const p = (eng?.params ?? {}) as Params
  const set = (k: string, v: unknown) => {
    p[k] = v
    if (RAMP_KEYS.has(k)) eng!.buildRamp()
    if (k.startsWith("text")) eng!.drawText()
    bump()
  }
  const setStops = (next: { pos: number; color: string }[]) => { eng!.setStops(next); bump() }

  // Pen: strokes on any mockup slot map to the shared heat layer by the slot's own 0..1 coordinates
  const penAt = (e: React.PointerEvent) => {
    const slot = (e.target as Element).closest?.("canvas.slot")
    if (!slot) return
    const r = slot.getBoundingClientRect()
    eng?.strokeTo((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  }
  const pen = penOn && eng ? {
    onPointerDown: (e: React.PointerEvent) => {
      if (!(e.target as Element).closest?.("canvas.slot")) return
      ;(e.target as Element).setPointerCapture(e.pointerId)
      penAt(e)
    },
    onPointerMove: (e: React.PointerEvent) => { if (e.buttons & 1) penAt(e) },
    onPointerUp: () => eng.penUp(),
    onPointerCancel: () => eng.penUp(),
  } : {}

  function togglePause() {
    const next = !paused
    eng?.setPaused(next)
    setPaused(next)
  }

  async function runExport(kind: "PNG" | "MP4" | "GIF") {
    if (!eng || busy) return
    setBusy(true)
    const id = toast.loading(<Spinner label={`Generating ${kind}…`} shimmer />)
    const t0 = performance.now()
    const onProgress = (f: number) => toast.loading(
      <Progress value={f * 100} label={kind} eta={f > 0.02 ? (performance.now() - t0) / f * (1 - f) / 1000 : null} />, { id })
    try {
      const [w, h] = res.split("x").map(Number)
      const blob = kind === "PNG" ? await eng.exportPNG(w, h) : kind === "MP4" ? await eng.exportMP4(w, h, onProgress) : await eng.exportGIF(onProgress)
      const name = `${stamp()}-thermal-${slug(look)}.${kind.toLowerCase()}`
      save(blob as Blob, name)
      toast.success(`Saved ${name}`, { id })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed", { id })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-svh bg-black p-2 pl-0 text-foreground">
      <Loader ready={!!eng || failed} />

      {/* Icon rail: tools up top, links at the bottom; the active tool sits in a round pill */}
      <nav className="flex w-16 shrink-0 flex-col items-center gap-2 py-3 text-white">
        <RailIcon label={`Thermal Grain Studio · ${look}`}><SparkleIcon className="size-6" /></RailIcon>
        <div className="h-3" />
        <RailIcon label="Pen: draw heat" active={penOn} onClick={() => setPenOn(!penOn)}><PenLineIcon /></RailIcon>
        <RailIcon label="Clear drawing" onClick={() => eng?.clearDrawing()}><EraserIcon /></RailIcon>
        <RailIcon label="Randomize" onClick={() => { eng?.randomize(); bump() }}><ShuffleIcon /></RailIcon>
        <RailIcon label={paused ? "Play" : "Pause"} onClick={togglePause}>{paused ? <PlayIcon /> : <PauseIcon />}</RailIcon>
        <RailIcon label="Download image" onClick={() => runExport("PNG")}><DownloadIcon /></RailIcon>
        <div className="mt-auto" />
        <RailIcon label="Source on GitHub" href="https://github.com/sidbasically/thermalmappingspotifywrapped26"><BookOpenIcon /></RailIcon>
        <RailIcon label="Fullscreen" onClick={() => stageRef.current?.requestFullscreen?.()}><Maximize2Icon /></RailIcon>
        <span aria-hidden className="mt-1 size-7 rounded-full bg-[conic-gradient(from_200deg,#ff4d6d,#ffb84d,#7ee0a1,#5b8cff,#c84dff,#ff4d6d)]" />
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[28px] border border-white/10 bg-background max-md:flex-col">
        <div className="flex min-w-0 flex-1 flex-col">
          <main
            ref={stageRef}
            {...pen}
            className={cn(
              "relative flex min-h-0 flex-1 items-center justify-center gap-7 overflow-hidden p-12 max-md:min-h-[70vh]",
              "bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[22px_22px]",
              penOn && "[&_canvas.slot]:cursor-crosshair [&_canvas.slot]:touch-none"
            )}
          >
            <div className="absolute top-4 left-4 rounded-md border bg-background/80 px-3 py-1.5 font-mono text-xs text-muted-foreground">
              {tpl} · {look} · {res.replace("x", "×")}
            </div>
            {failed ? <p className="text-sm text-muted-foreground">WebGL2 is not available in this browser.</p> : <Mockup name={tpl} />}

            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-background/90 px-2 py-1.5 backdrop-blur">
              <Button variant="ghost" size="icon-sm" onClick={togglePause} disabled={!eng} aria-label={paused ? "Play" : "Pause"}>
                {paused ? <PlayIcon /> : <PauseIcon />}
              </Button>
              <span className="min-w-10 font-mono text-xs text-muted-foreground tabular-nums">{clock(now)}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Fullscreen" onClick={() => stageRef.current?.requestFullscreen?.()}>
                <Maximize2Icon />
              </Button>
            </div>
          </main>

          <div className="shrink-0 border-t px-4 py-3">
            <div className="mb-2 flex items-baseline gap-3 text-[11px]">
              <span className="font-medium tracking-[0.12em] uppercase">Looks</span>
              <span className="text-muted-foreground">Each look is a preset. Click to apply.</span>
            </div>
            <ToggleGroup
              type="single"
              value={look}
              onValueChange={(v) => { if (!v || !eng) return; eng.applyPreset(v); setLook(v); bump(); if (eng.params.mode === "Drawing only") setPenOn(true) }}
              className="w-full justify-start gap-2 overflow-x-auto pb-1"
            >
              {thumbs.map((t) => (
                <ToggleGroupItem key={t.name} value={t.name} className="h-auto shrink-0 flex-col gap-1.5 rounded-md border bg-transparent p-1.5 data-[state=on]:border-foreground">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={t.url} alt="" className="h-14 w-24 rounded-sm object-cover" />
                  <span className="font-mono text-[10px] tracking-wide uppercase">{t.name}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>

        {eng && (
          <aside className="flex w-[300px] shrink-0 flex-col border-l max-md:w-auto">
            <ScrollArea className="min-h-0 flex-1">
              <Section title="Template" open>
                <ToggleGroup
                  type="single"
                  value={tpl}
                  onValueChange={(v) => {
                    if (!v) return
                    const t = v as Template
                    setTpl(t)
                    const suggested = TEMPLATE_LOOK[t]
                    if (suggested && eng) { eng.applyPreset(suggested); setLook(suggested); bump() }
                  }}
                  className="grid w-full grid-cols-2 gap-2"
                >
                  {TEMPLATES.map((t) => <ToggleGroupItem key={t} value={t} className={tileClass}>{t}</ToggleGroupItem>)}
                </ToggleGroup>
              </Section>

              <Section title="Style" open>
                <ToggleGroup type="single" value={p.mode} onValueChange={(v) => v && set("mode", v)} className="grid w-full grid-cols-3 gap-2">
                  {Object.keys(MODES).map((m) => <ToggleGroupItem key={m} value={m} className={tileClass}>{m}</ToggleGroupItem>)}
                </ToggleGroup>
              </Section>

              <Section title="Colours">
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="bg" className="font-normal">Background</FieldLabel>
                  <input id="bg" type="color" value={p.bg} onChange={(e) => set("bg", e.target.value)} className="size-8 cursor-pointer rounded-md border bg-transparent p-0.5" />
                </Field>
                <Separator />
                {eng.stops.map((s, i) => (
                  <Field key={i} orientation="horizontal">
                    <input type="color" aria-label={`Stop ${i + 1} colour`} value={s.color}
                      onChange={(e) => setStops(eng.stops.map((x, j) => j === i ? { ...x, color: e.target.value } : x))}
                      className="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5" />
                    <Slider aria-label={`Stop ${i + 1} position`} min={0} max={1} step={0.005} value={[s.pos]}
                      onValueChange={([v]) => setStops(eng.stops.map((x, j) => j === i ? { ...x, pos: v } : x))} />
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove stop ${i + 1}`} disabled={eng.stops.length <= 2}
                      onClick={() => setStops(eng.stops.filter((_, j) => j !== i))}>
                      <XIcon />
                    </Button>
                  </Field>
                ))}
                <Button variant="outline" size="sm" onClick={() => setStops([...eng.stops, { pos: 1, color: "#ffffff" }])}>
                  <PlusIcon data-icon="inline-start" />Add colour stop
                </Button>
              </Section>

              <Section title="Text" open={p.textOn}>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="textOn" className="font-normal">Show text</FieldLabel>
                  <Switch id="textOn" checked={p.textOn} onCheckedChange={(v) => set("textOn", v)} />
                </Field>
                <input aria-label="Text" value={p.text} onChange={(e) => set("text", e.target.value)} spellCheck={false}
                  className="h-8 w-full rounded-md border bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                {TEXT_CTLS.map(([k, label, min, max, step]) => (
                  <SliderRow key={k} id={k} label={label} min={min} max={max} step={step} value={p[k]} onChange={(v) => set(k, v)} />
                ))}
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="textColor" className="font-normal">Text colour</FieldLabel>
                  <input id="textColor" type="color" value={p.textColor} onChange={(e) => set("textColor", e.target.value)} className="size-8 cursor-pointer rounded-md border bg-transparent p-0.5" />
                </Field>
              </Section>

              <Section title="Animation" open>
                <Field>
                  <FieldLabel className="font-normal">Motion preset</FieldLabel>
                  <Select
                    value={p.motionPreset ?? "None"}
                    onValueChange={(v) => { set("motionPreset", v); if (v !== "None" && p.speed < 1) set("speed", 1); eng.restart() }}
                  >
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup>{Object.keys(MOTIONS).map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
                <SliderRow id="speed" label="Speed (0 = still)" min={0} max={4} step={0.01} value={p.speed} onChange={(v) => set("speed", v)} />
                <SliderRow id="motionAmt" label="Motion amount" min={0} max={3} step={0.01} value={p.motionAmt} onChange={(v) => set("motionAmt", v)} />
              </Section>

              {SECTIONS.map((s) => (
                <Section key={s.title} title={s.title} open={s.open}>
                  {s.ctls.map(([k, label, min, max, step]) => (
                    <SliderRow key={k} id={k} label={label} min={min} max={max} step={step} value={p[k]} onChange={(v) => set(k, v)} />
                  ))}
                </Section>
              ))}

              <Section title="Export">
                <Field>
                  <FieldLabel className="font-normal">Resolution (PNG / MP4)</FieldLabel>
                  <Select value={res} onValueChange={setRes}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup>{RESOLUTIONS.map((r) => <SelectItem key={r} value={r}>{r.replace("x", " × ")}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel className="font-normal">Frame rate</FieldLabel>
                  <Select value={String(p.fps)} onValueChange={(v) => set("fps", Number(v))}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup>{[12, 15, 24, 30, 60].map((f) => <SelectItem key={f} value={String(f)}>{f} fps</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
                <SliderRow id="duration" label="Loop length (s)" min={1} max={20} step={0.5} value={p.duration} onChange={(v) => set("duration", v)} />
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="fade" className="font-normal">Fade in / out</FieldLabel>
                  <Switch id="fade" checked={p.fade} onCheckedChange={(v) => set("fade", v)} />
                </Field>
                <SliderRow id="fadeDur" label="Fade length (s)" min={0.1} max={3} step={0.05} value={p.fadeDur} onChange={(v) => set("fadeDur", v)} />
                <Field>
                  <FieldLabel className="font-normal">GIF width</FieldLabel>
                  <Select value={String(p.gifWidth)} onValueChange={(v) => set("gifWidth", Number(v))}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup>{[480, 640, 800, 960, 1280].map((w) => <SelectItem key={w} value={String(w)}>{w}px</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
                <Button variant="outline" size="sm" disabled={busy} onClick={() => runExport("GIF")}>
                  <DownloadIcon data-icon="inline-start" />Download GIF
                </Button>
              </Section>
            </ScrollArea>

            <div className="grid shrink-0 grid-cols-1 gap-2 border-t p-4">
              <Button onClick={() => runExport("MP4")} disabled={!eng || busy}>
                <DownloadIcon data-icon="inline-start" />Download video
              </Button>
              <Button variant="outline" onClick={() => runExport("PNG")} disabled={!eng || busy}>
                <DownloadIcon data-icon="inline-start" />Download image
              </Button>
            </div>
          </aside>
        )}
      </div>
      <canvas ref={glRef} hidden />
    </div>
  )
}
