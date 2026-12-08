// Thermal render engine: framework-free, ported from the original index.html.
import { VERT, FRAG, MODES, BASE, PRESETS } from "./engine-core"

export { MODES, PRESETS }

// e eases 0 -> 1 -> 0 over one loop, so every loop starts and ends at rest
export const MOTIONS = {
  None: () => {},
  "Heat up & cool": (P, e) => { P.gain *= e },
  Breathe: (P, e, a) => { P.scale *= 1 + 0.3 * a * e },
  Swing: (P, e, a) => { P.rotation += 1.2 * a * e },
  Melt: (P, e, a) => { P.warp += 0.5 * a * e; P.heatNoise += 0.5 * a * e },
  Drift: (P, e, a) => { P.offsetX += 0.7 * a * e },
  Smear: (P, e, a) => { P.smear += 0.6 * a * e },
  Bloom: (P, e, a) => { P.soft *= 1 + 0.8 * a * e; P.size *= 1 + 0.25 * a * e },
}

const UNIFORMS = ["uRes", "uFlow", "uPhase", "uFrame", "uFade", "uMode", "uOffset", "uRot", "uRotWobble", "uScale", "uStretch", "uWarp", "uWarpScale", "uMotion", "uSeed",
  "uCount", "uSpacing", "uSize", "uBend", "uSoft", "uBreakup", "uSmear", "uSmearAngle", "uThresh", "uHeatNoise", "uGain", "uGamma", "uHalo",
  "uGrain", "uGrainSize", "uVignette", "uBlurGrain", "uBg", "uRamp", "uDraw", "uDrawAmt",
  "uText", "uTextOn", "uTextHalo", "uTextY", "uTextMelt", "uTextCol"]
const TEXT_W = 1600, TEXT_H = 900 // text layer resolution (16:9; the shader keeps glyph proportions on any frame)
const DRAW_W = 640, DRAW_H = 360 // pen heat layer resolution
const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const tick = () => new Promise((r) => setTimeout(r, 0))

/** Returns null when WebGL2 is unavailable. `canvas` is the hidden render target. */
export function createEngine(canvas) {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false })
  if (!gl) return null

  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
    return s
  }
  const prog = gl.createProgram()
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT))
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
  gl.linkProgram(prog)
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aLoc = gl.getAttribLocation(prog, "a")
  gl.enableVertexAttribArray(aLoc)
  gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0)
  const U = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)]))

  const rampTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, rampTex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  const params = { ...BASE }
  let stops = []

  // Pen heat layer: a 2D canvas of white-on-black heat, uploaded as a texture when it changes
  const draw = Object.assign(document.createElement("canvas"), { width: DRAW_W, height: DRAW_H })
  const dctx = draw.getContext("2d", { willReadFrequently: true })
  dctx.fillStyle = "#000"; dctx.fillRect(0, 0, DRAW_W, DRAW_H)
  const drawTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, drawTex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  let drawDirty = true, pen = null, coolPending = 0
  function uploadDraw() {
    gl.bindTexture(gl.TEXTURE_2D, drawTex)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true) // canvas row 0 is the top; GL v = 0 is the bottom
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, draw)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    drawDirty = false
  }
  function dab(x, y) {
    const r = params.brushSize * DRAW_H
    const g = dctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(255,255,255,${params.brushHeat})`)
    g.addColorStop(1, "rgba(255,255,255,0)")
    dctx.globalCompositeOperation = "lighter"
    dctx.fillStyle = g
    dctx.fillRect(x - r, y - r, r * 2, r * 2)
    dctx.globalCompositeOperation = "source-over"
    drawDirty = true
  }
  // u, v in 0..1 of the slot. ponytail: ignores offset/rotation/scale, so strokes land under the cursor only at the default transform
  function strokeTo(u, v) {
    const x = u * DRAW_W, y = v * DRAW_H
    if (!pen) { dab(x, y); pen = { x, y }; return }
    const step = Math.max(1, params.brushSize * DRAW_H * 0.3)
    const n = Math.ceil(Math.hypot(x - pen.x, y - pen.y) / step)
    for (let i = 1; i <= n; i++) dab(pen.x + (x - pen.x) * i / n, pen.y + (y - pen.y) * i / n)
    pen = { x, y }
  }
  // Cooling subtracts whole 8-bit steps, so faded strokes reach true black instead of leaving ghosts
  function cool(dt) {
    coolPending += params.cooling * dt * 255
    if (coolPending < 2) return
    const k = Math.floor(coolPending); coolPending -= k
    const img = dctx.getImageData(0, 0, DRAW_W, DRAW_H), d = img.data
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, d[i] - k); d[i] = d[i + 1] = d[i + 2] = v }
    dctx.putImageData(img, 0, 0)
    drawDirty = true
  }
  // Text layer: red = sharp glyphs, green = blurred halo (two passes, wide + tight), added with "lighter"
  const tcan = Object.assign(document.createElement("canvas"), { width: TEXT_W, height: TEXT_H })
  const tctx = tcan.getContext("2d")
  const textTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, textTex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  let fontFamily = "system-ui, sans-serif", textDirty = true
  function drawText() {
    const t = tctx, str = params.text || ""
    t.setTransform(1, 0, 0, 1, 0, 0); t.filter = "none"; t.globalCompositeOperation = "source-over"
    t.fillStyle = "#000"; t.fillRect(0, 0, TEXT_W, TEXT_H)
    textDirty = true
    if (!str) return
    const setFont = (size) => { t.font = `900 ${size}px ${fontFamily}`; if ("letterSpacing" in t) t.letterSpacing = `${params.textTrack * size}px` }
    let size = params.textSize * TEXT_H
    setFont(size)
    // shrink to fit 94% of the width once condensed and slanted
    const w = t.measureText(str).width * params.textCondense + params.textSlant * size
    if (w > TEXT_W * 0.94) { size *= TEXT_W * 0.94 / w; setFont(size) }
    t.textAlign = "center"; t.textBaseline = "middle"
    t.setTransform(params.textCondense, 0, -params.textSlant, 1, TEXT_W / 2, TEXT_H / 2) // condense + italic shear
    t.globalCompositeOperation = "lighter"
    const blur = params.textHaloSize * TEXT_H
    // ponytail: ctx.filter blur needs Chrome/Edge/Firefox; Safari < 18 draws the halo unblurred
    for (const [style, b] of [["rgb(0,255,0)", blur], ["rgb(0,255,0)", blur * 0.4], ["rgb(255,0,0)", 0]]) {
      t.filter = b > 0 ? `blur(${b}px)` : "none"
      t.fillStyle = style
      t.fillText(str, 0, 0)
    }
    t.filter = "none"; t.globalCompositeOperation = "source-over"
  }
  drawText()

  const clearDrawing = () => { dctx.fillStyle = "#000"; dctx.fillRect(0, 0, DRAW_W, DRAW_H); drawDirty = true }
  // a figure-eight, drawn only for the Hand Drawn thumbnail
  function sampleDrawing() {
    params.brushSize = 0.07; params.brushHeat = 0.2
    for (let t = 0; t <= 1.0001; t += 0.01) { const a = t * Math.PI * 2; strokeTo(0.5 + 0.25 * Math.sin(a), 0.5 + 0.22 * Math.sin(2 * a)) }
    pen = null
  }

  function buildRamp() {
    const s = [...stops].sort((a, b) => a.pos - b.pos)
    const N = 512, data = new Uint8Array(N * 4)
    const k = 1 + params.hardness * 5 // band crispness
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1)
      let j = 0; while (j < s.length - 1 && t > s[j + 1].pos) j++
      const a = s[j], b = s[Math.min(j + 1, s.length - 1)]
      let f = b.pos > a.pos ? (t - a.pos) / (b.pos - a.pos) : 0
      f = Math.min(1, Math.max(0, f))
      f = Math.min(1, Math.max(0, (f - 0.5) * k + 0.5))
      f = f * f * (3 - 2 * f)
      const ca = hex(a.color), cb = hex(b.color)
      for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(ca[c] + (cb[c] - ca[c]) * f)
      data[i * 4 + 3] = 255
    }
    // contour blend: 3 box-blur passes along the ramp ~ gaussian, widens every color transition
    const r = Math.round(params.blend * 48)
    for (let pass = 0; pass < 3 && r > 0; pass++) {
      const src = data.slice()
      for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) {
        let sum = 0
        for (let j = -r; j <= r; j++) sum += src[Math.min(N - 1, Math.max(0, i + j)) * 4 + c]
        data[i * 4 + c] = sum / (2 * r + 1)
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, rampTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
  }

  function render(w, h, phase, frame, fade = 1) {
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    gl.viewport(0, 0, w, h)
    const P = { ...params }
    MOTIONS[params.motionPreset](P, 0.5 - 0.5 * Math.cos(phase), params.motionAmt)
    const ft = P.flow * phase * P.duration / (Math.PI * 2) // ponytail: flow drift is linear, so loops only stay seamless at flow 0
    gl.uniform2f(U.uRes, w, h)
    gl.uniform1f(U.uPhase, phase)
    gl.uniform2f(U.uFlow, Math.cos(P.flowAngle) * ft, Math.sin(P.flowAngle) * ft)
    gl.uniform1f(U.uFrame, frame % 997)
    gl.uniform1f(U.uFade, fade)
    gl.uniform1i(U.uMode, MODES[P.mode])
    gl.uniform2f(U.uOffset, P.offsetX, P.offsetY)
    gl.uniform1f(U.uRot, P.rotation)
    const f1 = { uRotWobble: "rotWobble", uScale: "scale", uStretch: "stretch", uWarp: "warp", uWarpScale: "warpScale", uMotion: "motion", uSeed: "seed",
      uCount: "count", uSpacing: "spacing", uSize: "size", uBend: "bend", uSoft: "soft", uBreakup: "breakup", uSmear: "smear", uSmearAngle: "smearAngle",
      uThresh: "thresh", uHeatNoise: "heatNoise", uGain: "gain", uGamma: "gamma", uHalo: "halo", uGrain: "grain", uGrainSize: "grainSize",
      uVignette: "vignette", uBlurGrain: "blurGrain" }
    for (const u in f1) gl.uniform1f(U[u], P[f1[u]])
    gl.uniform3fv(U.uBg, hex(P.bg).map((v) => v / 255))
    if (P.textOn && textDirty) {
      gl.bindTexture(gl.TEXTURE_2D, textTex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tcan)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      textDirty = false
    }
    gl.uniform1f(U.uTextOn, P.textOn ? 1 : 0)
    gl.uniform1f(U.uTextHalo, P.textHaloHeat)
    gl.uniform1f(U.uTextY, P.textY)
    gl.uniform1f(U.uTextMelt, P.textMelt)
    gl.uniform3fv(U.uTextCol, hex(P.textColor).map((v) => v / 255))
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, textTex)
    gl.uniform1i(U.uText, 2)
    if (drawDirty) uploadDraw()
    gl.uniform1f(U.uDrawAmt, P.drawAmt)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, drawTex)
    gl.uniform1i(U.uDraw, 1)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rampTex)
    gl.uniform1i(U.uRamp, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  // Preview loop: one render per frame, copied into every mockup slot (all slots in a template share a size)
  let paused = false, busy = false, frameCount = 0, simT = 0, last = performance.now(), slots = [], raf = 0
  const phaseNow = () => simT / params.duration * Math.PI * 2
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now
    if (params.speed > 0 && !paused) { simT += dt * params.speed; frameCount++ }
    if (!busy && params.cooling > 0 && !pen) cool(dt)
    if (!busy && slots.length) {
      const r = slots[0].c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr))
      render(w, h, phaseNow(), frameCount)
      for (const s of slots) { if (s.c.width !== w || s.c.height !== h) { s.c.width = w; s.c.height = h } s.ctx.drawImage(canvas, 0, 0) }
    }
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)

  // Text settings are the user's content, so they survive look changes (a look may still switch text on)
  function applyPreset(name) {
    const keepText = Object.fromEntries(Object.entries(params).filter(([k]) => k.startsWith("text")))
    Object.assign(params, BASE, keepText, PRESETS[name])
    delete params.stops
    stops = PRESETS[name].stops.map(([pos, color]) => ({ pos, color }))
    buildRamp()
  }

  // ponytail: speed rounds to whole cycles per export so the loop closes; speed 0 exports a still clip
  const exPhase = (i, n) => params.speed > 0 ? (i / n) * Math.PI * 2 * Math.max(1, Math.round(params.speed)) : phaseNow()
  const exFrame = (i) => params.speed > 0 ? i : frameCount
  function fadeAt(i, n) {
    if (!params.fade) return 1
    const fF = Math.max(1, Math.round(params.fadeDur * params.fps))
    const e = (x) => x * x * (3 - 2 * x)
    return Math.min(1, e(Math.min(1, i / fF)), e(Math.min(1, (n - 1 - i) / fF)))
  }
  const exclusive = (fn) => async (...a) => { busy = true; try { return await fn(...a) } finally { busy = false } }

  return {
    params,
    get stops() { return stops },
    setStops(next) { stops = next; buildRamp() },
    buildRamp,
    applyPreset,
    /** Renders each preset once and returns [{ name, url }] thumbnails. Leaves the last preset applied. */
    // the sample drawing appears only in the Hand Drawn thumbnail; the canvas starts empty
    thumbs() {
      const out = Object.keys(PRESETS).map((name) => {
        params.textOn = false // only looks that switch text on show it in their thumbnail
        applyPreset(name)
        if (params.mode === "Drawing only") sampleDrawing()
        render(160, 160, 0, 0)
        clearDrawing()
        return { name, url: canvas.toDataURL("image/jpeg", 0.85) }
      })
      params.textOn = false
      return out
    },
    /** Redraws the text layer; pass the page's font-family once fonts have loaded. */
    drawText(family) { if (family) fontFamily = family; drawText() },
    strokeTo,
    penUp() { pen = null },
    clearDrawing,
    setSlots(canvases) { slots = canvases.map((c) => ({ c, ctx: c.getContext("2d") })) },
    setPaused(p) { paused = p },
    time() { return simT % params.duration },
    restart() { simT = 0 },
    randomize() {
      const r = (a, b) => a + Math.random() * (b - a)
      Object.assign(params, { seed: r(0, 100), warp: r(0.05, 0.3), bend: r(-0.8, 0.9), rotation: r(-1.2, 1.2), count: Math.round(r(4, 14)),
        spacing: r(0.05, 0.5), soft: r(0.7, 1.6), breakup: r(0, 0.6) })
    },
    exportPNG: exclusive(async (w, h) => {
      render(w, h, phaseNow(), frameCount)
      return new Promise((r) => canvas.toBlob(r, "image/png"))
    }),
    exportMP4: exclusive(async (w, h, onProgress) => {
      if (!("VideoEncoder" in window)) throw new Error("MP4 export needs Chrome, Edge or Safari 17+ (WebCodecs).")
      const { Muxer, ArrayBufferTarget } = await import("mp4-muxer")
      const fps = params.fps, n = Math.round(params.duration * fps)
      const target = new ArrayBufferTarget()
      const muxer = new Muxer({ target, video: { codec: "avc", width: w, height: h }, fastStart: "in-memory" })
      let err = null
      const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { err = e } })
      enc.configure({ codec: w > 1920 ? "avc1.640033" : "avc1.640028", width: w, height: h, bitrate: w > 1920 ? 40e6 : 16e6, framerate: fps })
      for (let i = 0; i < n; i++) {
        render(w, h, exPhase(i, n), exFrame(i), fadeAt(i, n))
        const vf = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) })
        enc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close()
        if (err) throw err
        if (i % 5 === 0) { onProgress(i / n); await tick() }
        while (enc.encodeQueueSize > 8) await tick()
      }
      await enc.flush(); muxer.finalize()
      return new Blob([target.buffer], { type: "video/mp4" })
    }),
    exportGIF: exclusive(async (onProgress) => {
      const { GIFEncoder, quantize, applyPalette } = await import("gifenc")
      const gw = Number(params.gifWidth), gh = Math.round(gw * 9 / 16)
      const fps = Math.min(params.fps, 25), n = Math.round(params.duration * fps)
      const ctx = Object.assign(document.createElement("canvas"), { width: gw, height: gh }).getContext("2d", { willReadFrequently: true })
      const gif = GIFEncoder()
      for (let i = 0; i < n; i++) {
        render(gw, gh, exPhase(i, n), exFrame(i), fadeAt(i, n))
        ctx.drawImage(canvas, 0, 0)
        const { data } = ctx.getImageData(0, 0, gw, gh)
        const pal = quantize(data, 256)
        gif.writeFrame(applyPalette(data, pal), gw, gh, { palette: pal, delay: Math.round(1000 / fps) })
        if (i % 3 === 0) { onProgress(i / n); await tick() }
      }
      gif.finish()
      return new Blob([gif.bytes()], { type: "image/gif" })
    }),
    destroy() { cancelAnimationFrame(raf) },
  }
}
