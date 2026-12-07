"use client"

import * as React from "react"
import { DownloadIcon, EraserIcon, PauseIcon, PenLineIcon, PlayIcon, PlusIcon, ShuffleIcon, SparkleIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { createEngine, MODES, MOTIONS } from "@/lib/engine"
import { cn } from "@/lib/utils"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

type Engine = NonNullable<ReturnType<typeof createEngine>>
type Params = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// [key, label, min, max, step]
type Ctl = [string, string, number, number, number]
const CONTROLS: [string, Ctl[]][] = [
  ["Pen", [["brushSize", "Brush size", 0.01, 0.3, 0.005], ["brushHeat", "Brush heat", 0.02, 1, 0.01],
    ["cooling", "Cool down (per s)", 0, 1, 0.01], ["drawAmt", "Drawing strength", 0, 2, 0.01]]],
  ["Shape", [["count", "Count", 1, 18, 1], ["spacing", "Spacing", 0.01, 0.6, 0.005], ["size", "Size", 0.2, 2, 0.01], ["bend", "Bend", -1.5, 1.5, 0.01],
    ["soft", "Softness / blur", 0.3, 3, 0.01], ["stretch", "Stretch (vortex)", 0.2, 2, 0.01], ["breakup", "Organic breakup", 0, 1, 0.01]]],
  ["Transform", [["offsetX", "Offset X", -1.5, 1.5, 0.01], ["offsetY", "Offset Y", -1, 1, 0.01], ["rotation", "Rotation", -3.14, 3.14, 0.01], ["scale", "Scale", 0.3, 3, 0.01]]],
  ["Physics", [["speed", "Speed (0 = still)", 0, 4, 0.01], ["motionAmt", "Motion amount", 0, 3, 0.01], ["flow", "Flow strength", 0, 1, 0.005],
    ["flowAngle", "Flow direction", -3.14, 3.14, 0.01], ["warp", "Turbulence", 0, 1, 0.005], ["warpScale", "Warp detail", 0.2, 6, 0.05],
    ["motion", "Wander", 0, 2, 0.01], ["rotWobble", "Sway", 0, 0.5, 0.005], ["smear", "Smear length", 0, 0.8, 0.005],
    ["smearAngle", "Smear angle", -3.14, 3.14, 0.01], ["seed", "Seed", 0, 100, 0.1]]],
  ["Thermal mapping", [["thresh", "Threshold", -0.3, 0.6, 0.005], ["gain", "Heat gain", 0.2, 3, 0.01], ["gamma", "Gamma", 0.3, 3, 0.01],
    ["heatNoise", "Heat noise", 0, 1, 0.01], ["halo", "Halo fade", 0, 1, 0.01], ["hardness", "Band hardness", 0, 1, 0.01], ["blend", "Contour blend", 0, 1, 0.01]]],
  ["Film grain", [["grain", "Amount", 0, 0.3, 0.001], ["grainSize", "Size", 0.5, 5, 0.05], ["blurGrain", "Less on highlights", 0, 1, 0.01], ["vignette", "Vignette", 0, 1, 0.01]]],
  ["Export", [["duration", "Loop length (s)", 1, 20, 0.5], ["fadeDur", "Fade length (s)", 0.1, 3, 0.05]]],
]
const RAMP_KEYS = new Set(["hardness", "blend"])
const RESOLUTIONS = ["1280x720", "1920x1080", "3840x2160"]
const TEMPLATES = ["16:9 canvas", "Poster pair", "Poster", "Story 9:16", "Square post"] as const
type Template = (typeof TEMPLATES)[number]

const stamp = () => new Date().toISOString().slice(0, 10)
const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-")
const decimals = (step: number) => Math.max(0, -Math.floor(Math.log10(step)))
function save(blob: Blob, name: string) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

// Every slot in a template is the same size: the engine renders once per frame and copies into each.
const Edit = ({ as: Tag, children }: { as: "h2" | "p"; children: React.ReactNode }) => (
  <Tag contentEditable suppressContentEditableWarning spellCheck={false}>{children}</Tag>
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
  }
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
      <div className="loader-bar h-0.5 w-60 origin-left scale-x-0 rounded-full bg-[linear-gradient(90deg,#5a2c2a,#ff8a73,#32d97c,#4fb4ff,#bdb8ff)] motion-reduce:scale-x-100" />
    </div>
  )
}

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
  const [res, setRes] = React.useState("1920x1080")
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    const e = createEngine(glRef.current!)
    if (!e) { setFailed(true); return }
    setThumbs(e.thumbs())
    e.applyPreset("Ember Arcs")
    setEng(e)
    return () => e.destroy()
  }, [])
  React.useEffect(() => {
    eng?.setSlots([...stageRef.current!.querySelectorAll<HTMLCanvasElement>("canvas.slot")])
  }, [eng, tpl])

  const p = (eng?.params ?? {}) as Params
  const set = (k: string, v: unknown) => {
    p[k] = v
    if (RAMP_KEYS.has(k)) eng!.buildRamp()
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

  async function runExport(kind: "PNG" | "MP4" | "GIF") {
    if (!eng || busy) return
    setBusy(true)
    const id = toast.loading(`Encoding ${kind}…`)
    const onProgress = (f: number) => toast.loading(`Encoding ${kind}… ${Math.round(f * 100)}%`, { id })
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
    <div className="flex h-svh flex-col bg-muted/50">
      <Loader ready={!!eng || failed} />

      <header className="flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2">
        <div className="mr-auto flex items-center gap-2 text-sm font-semibold">
          <SparkleIcon data-icon="inline-start" />
          Thermal Grain Studio
        </div>
        <Toggle variant="outline" size="sm" pressed={penOn} onPressedChange={setPenOn} aria-label="Pen tool: draw heat">
          <PenLineIcon data-icon="inline-start" />Pen
        </Toggle>
        <Button variant="outline" size="sm" onClick={() => { eng?.clearDrawing() }}>
          <EraserIcon data-icon="inline-start" />Clear drawing
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <Button variant="outline" size="sm" onClick={() => { eng?.randomize(); bump() }}>
          <ShuffleIcon data-icon="inline-start" />Randomize
        </Button>
        <Button variant="outline" size="sm" onClick={() => { eng?.setPaused(!paused); setPaused(!paused) }}>
          {paused ? <PlayIcon data-icon="inline-start" /> : <PauseIcon data-icon="inline-start" />}
          {paused ? "Play" : "Pause"}
        </Button>
        <Select
          value={p.motionPreset ?? "None"}
          onValueChange={(v) => { set("motionPreset", v); if (v !== "None" && p.speed < 1) set("speed", 1); eng?.restart() }}
        >
          <SelectTrigger size="sm" className="w-40" aria-label="Motion preset"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectGroup>{Object.keys(MOTIONS).map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectGroup>
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" disabled={!eng || busy}><DownloadIcon data-icon="inline-start" />Export</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Resolution (PNG / MP4)</DropdownMenuLabel>
              {RESOLUTIONS.map((r) => (
                <DropdownMenuItem key={r} onSelect={(e) => { e.preventDefault(); setRes(r) }} className={cn(r === res && "font-semibold")}>
                  {r.replace("x", " × ")}{r === res && " ✓"}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => runExport("PNG")}>Download PNG</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => runExport("MP4")}>Download MP4</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => runExport("GIF")}>Download GIF</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 p-3 max-md:flex-col max-md:overflow-y-auto">
          <aside className="flex w-64 shrink-0 flex-col rounded-xl border bg-background max-md:h-80 max-md:w-auto">
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-3 p-4">
                <h2 className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Looks</h2>
                <ToggleGroup
                  type="single"
                  value={look}
                  onValueChange={(v) => {
                    if (!v || !eng) return
                    eng.applyPreset(v); setLook(v); bump()
                    if (eng.params.mode === "Drawing only") setPenOn(true)
                  }}
                  className="flex-wrap"
                >
                  {thumbs.map((t) => (
                    <Tooltip key={t.name}>
                      <TooltipTrigger asChild>
                        <ToggleGroupItem value={t.name} aria-label={t.name} className="size-12 overflow-hidden rounded-full p-0 data-[state=on]:ring-2 data-[state=on]:ring-foreground">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={t.url} alt="" className="size-full object-cover" />
                        </ToggleGroupItem>
                      </TooltipTrigger>
                      <TooltipContent>{t.name}</TooltipContent>
                    </Tooltip>
                  ))}
                </ToggleGroup>
                <Separator />
                <h2 className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Templates</h2>
                <ToggleGroup type="single" variant="outline" orientation="vertical" value={tpl} onValueChange={(v) => v && setTpl(v as Template)} className="w-full">
                  {TEMPLATES.map((t) => <ToggleGroupItem key={t} value={t} className="justify-start">{t}</ToggleGroupItem>)}
                </ToggleGroup>
              </div>
            </ScrollArea>
          </aside>

        <main
          ref={stageRef}
          {...pen}
          className={cn(
            "@container relative flex min-w-0 flex-1 items-center justify-center gap-7 overflow-hidden rounded-xl border-[6px] border-foreground bg-muted p-8 max-md:min-h-[70vh]",
            penOn && "[&_canvas.slot]:cursor-crosshair [&_canvas.slot]:touch-none"
          )}
        >
          {failed ? <p className="text-sm text-muted-foreground">WebGL2 is not available in this browser.</p> : <Mockup name={tpl} />}
        </main>

        {eng && (
          <aside className="flex w-80 shrink-0 flex-col rounded-xl border bg-background max-md:h-96 max-md:w-auto">
            <ScrollArea className="min-h-0 flex-1">
              <Accordion type="multiple" defaultValue={["Pen", "Shape"]} className="px-4">
                <AccordionItem value="Shape-mode">
                  <AccordionTrigger>Mode & colours</AccordionTrigger>
                  <AccordionContent>
                    <FieldGroup className="gap-4">
                      <Field>
                        <FieldLabel>Shape</FieldLabel>
                        <Select value={p.mode} onValueChange={(v) => set("mode", v)}>
                          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectGroup>{Object.keys(MODES).map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectGroup></SelectContent>
                        </Select>
                      </Field>
                      <Field orientation="horizontal">
                        <FieldLabel htmlFor="bg">Background</FieldLabel>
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
                    </FieldGroup>
                  </AccordionContent>
                </AccordionItem>
                {CONTROLS.map(([group, ctls]) => (
                  <AccordionItem key={group} value={group}>
                    <AccordionTrigger>{group}</AccordionTrigger>
                    <AccordionContent>
                      <FieldGroup className="gap-4">
                        {ctls.map(([k, label, min, max, step]) => (
                          <Field key={k}>
                            <div className="flex items-center justify-between">
                              <FieldLabel htmlFor={k}>{label}</FieldLabel>
                              <span className="text-xs text-muted-foreground tabular-nums">{Number(p[k]).toFixed(decimals(step))}</span>
                            </div>
                            <Slider id={k} min={min} max={max} step={step} value={[p[k]]} onValueChange={([v]) => set(k, v)} />
                          </Field>
                        ))}
                        {group === "Export" && (
                          <>
                            <Field orientation="horizontal">
                              <FieldLabel htmlFor="fade">Fade in / out</FieldLabel>
                              <Switch id="fade" checked={p.fade} onCheckedChange={(v) => set("fade", v)} />
                            </Field>
                            <Field>
                              <FieldLabel>Frame rate</FieldLabel>
                              <Select value={String(p.fps)} onValueChange={(v) => set("fps", Number(v))}>
                                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                                <SelectContent><SelectGroup>{[12, 15, 24, 30, 60].map((f) => <SelectItem key={f} value={String(f)}>{f} fps</SelectItem>)}</SelectGroup></SelectContent>
                              </Select>
                            </Field>
                            <Field>
                              <FieldLabel>GIF width</FieldLabel>
                              <Select value={String(p.gifWidth)} onValueChange={(v) => set("gifWidth", Number(v))}>
                                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                                <SelectContent><SelectGroup>{[480, 640, 800, 960, 1280].map((w) => <SelectItem key={w} value={String(w)}>{w}px</SelectItem>)}</SelectGroup></SelectContent>
                              </Select>
                            </Field>
                          </>
                        )}
                      </FieldGroup>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </ScrollArea>
          </aside>
        )}
      </div>
      <canvas ref={glRef} hidden />
    </div>
  )
}
