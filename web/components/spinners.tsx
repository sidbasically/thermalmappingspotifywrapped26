"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

// Unicode frame spinners: a React stand-in for <pf-spinner> / <pf-progress>
const FRAMES = {
  helix: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"],
  shimmer: ["░", "▒", "▓", "█", "▓", "▒"],
} as const

function useFrame(n: number, ms = 80) {
  const [i, setI] = React.useState(0)
  React.useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const t = setInterval(() => setI((x) => (x + 1) % n), ms)
    return () => clearInterval(t)
  }, [n, ms])
  return i
}

/** Unicode spinner with a label; `shimmer` sweeps a gradient across the label text. */
export function Spinner({ name = "helix", label, shimmer, colors = ["#0ea5e9", "#22d3ee"], className }: {
  name?: keyof typeof FRAMES; label?: string; shimmer?: boolean; colors?: string[]; className?: string
}) {
  const frames = FRAMES[name]
  const i = useFrame(frames.length)
  const grad = `linear-gradient(90deg, ${colors.join(", ")})`
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 font-mono text-xs", className)}>
      <span aria-hidden style={{ backgroundImage: grad }} className="bg-clip-text text-transparent">{frames[i]}</span>
      {label && (
        <span
          style={shimmer ? { backgroundImage: `linear-gradient(90deg, var(--muted-foreground) 30%, ${colors.at(-1)} 50%, var(--muted-foreground) 70%)` } : undefined}
          className={cn(shimmer && "animate-[shimmer_1.6s_linear_infinite] bg-size-[200%_100%] bg-clip-text text-transparent motion-reduce:animate-none")}
        >{label}</span>
      )}
    </span>
  )
}

/** Unicode block progress bar with percent and optional ETA in seconds. */
export function Progress({ value, label, eta, width = 20 }: { value: number; label?: string; eta?: number | null; width?: number }) {
  const f = Math.min(1, Math.max(0, value / 100))
  const filled = Math.round(f * width)
  return (
    <span role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}
      className="inline-flex items-center gap-2 font-mono text-xs tabular-nums">
      {label && <span>{label}</span>}
      <span aria-hidden className="tracking-[-0.05em]">
        <span className="text-foreground">{"█".repeat(filled)}</span>
        <span className="text-muted-foreground/40">{"░".repeat(width - filled)}</span>
      </span>
      <span>{Math.round(value)}%</span>
      {eta != null && <span className="text-muted-foreground">~{Math.ceil(eta)}s</span>}
    </span>
  )
}
