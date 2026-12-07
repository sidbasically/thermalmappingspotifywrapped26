# Thermal Grain Studio

A browser tool for making looping thermal-camera-style visuals with film grain. Export them as PNG, MP4 or GIF.

Everything lives in `index.html` (WebGL2 shader + UI). No build step.

## Run locally

```
python -m http.server 5173 --bind 127.0.0.1
```

Then open http://localhost:5173

MP4 export needs Chrome, Edge or Safari 17+ (WebCodecs).
