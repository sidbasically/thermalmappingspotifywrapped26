# Thermal Grain Studio

A browser tool for making looping thermal-camera-style visuals with film grain. Export them as PNG, MP4 or GIF.

Everything lives in `index.html` (WebGL2 shader + UI). No build step.

## Run locally

```
python -m http.server 5173 --bind 127.0.0.1
```

Then open http://localhost:5173

MP4 export needs Chrome, Edge or Safari 17+ (WebCodecs).

## Start the studio (Windows)

Double-click `start-studio.bat`. It starts the app at http://localhost:3000 and opens it in your browser. Close its window to stop the app.
