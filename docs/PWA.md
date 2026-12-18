# LyricSync Studio

Mobile-first PWA for making lyric videos on your phone. Import a song, paste or type lyrics, tap along to sync lines and words on a waveform, style the video, and export an MP4 fully on your device. No account, no cloud, no AI API keys.

## Features

- **Projects** – create, open, duplicate, delete, and export/import `.lsproj` project files (song, background and timings included). Autosave to IndexedDB with undo/redo.
- **Lyrics editor** – paste or type lyrics, sections (Verse, Chorus, Bridge, Custom), split lines, reorder lines, set text and background colors.
- **Auto-fit lyrics (no AI)** – the audio analysis finds syllable-like energy pulses in the vocal range. The app then lines up the syllables of your lyric text with those pulses, in order, and sets line and word timings. It skips pulses with no lyric (intros, instrumentals) by dynamic programming. It does not guess words: you paste or type the lyrics, and you review the result by ear.
- **Sync studio** – sentence tap-sync and word tap-sync, manual start/end fields, nudge buttons, edge-drag and block-drag on the waveform timeline, pinch zoom, snap to beat, A/B loop, auto-fit, and a rough spread for unsynced lines.
- **Local analysis** – waveform peaks, spectral-flux tempo/beat grid and energy-based vocal activity. This is signal analysis only; it does not recognise sung words.
- **Style studio** – aspect ratio (9:16, 16:9, 1:1), bundled fonts, weights, animation and transition, text/highlight colors, solid/gradient/image/video backgrounds with blur and opacity.
- **Live preview** – the same renderer (`src/export/render.ts`) draws the live preview and both export pipelines.
- **Export** – 720p, 1080p and (when the device supports it) 4K MP4 at 24 or 30 fps. Primary pipeline uses WebCodecs H.264 + AAC/Opus with `mp4-muxer`. Older browsers fall back to MediaRecorder + bundled FFmpeg.wasm (single-thread, no CDN).
- **PWA** – installable, app shell precached for offline use, all data stays on the device.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # typecheck + production PWA build in dist/ (base /LysicMusic/)
npm run preview    # serve dist/ on port 3000 at http://localhost:3000/LysicMusic/
npm run typecheck
npm run test-audio # writes .qa/test-song.wav (24 s, 100 BPM) for local testing
```

## Deploy (GitHub Pages)

The app is public at **https://mengkubbbb.github.io/LysicMusic/**.

- `.github/workflows/deploy.yml` builds the app and deploys `dist/` to GitHub Pages on every push to `main` (or by manual run).
- `vite.config.ts` sets `base: '/LysicMusic/'` for builds and previews, so assets, the manifest, the service worker and the FFmpeg core load from the subpath. The dev server stays at the root.
- In the repository settings, **Pages → Build and deployment → Source** must be **GitHub Actions**. The workflow tries to enable Pages itself with `actions/configure-pages`.
- Project data still stays in each browser's IndexedDB on the `mengkubbbb.github.io` origin. It is separate from any local dev data.

`npm run dev` and `npm run build` copy the FFmpeg core (~31 MB wasm) from `node_modules/@ffmpeg/core` to `public/ffmpeg`. The folder is generated and ignored by git.

## How to use

1. Tap **New lyric video**, pick a song (MP3, WAV, M4A, OGG/FLAC where the browser supports it), and wait for the waveform and beat analysis.
2. On **Lyrics**, paste lyrics with `[Verse]` / `[Chorus]` headers or add sections and lines by hand. Tap a line's text to select it.
3. On **Sync**, play and tap the big button to set line (or word) timings. Fine-tune with the time fields, the `-`/`+` nudges, timeline drags, or **Suggest** for a rough starting point. Snap to beat and loop help with tricky parts.
4. On **Style**, choose a template or tune aspect ratio, fonts, colors, animation and background. Image and video backgrounds can be uploaded and adjusted.
5. On **Export**, pick resolution and frame rate, then export. The MP4 is rendered on-device and can be downloaded or shared (where the browser supports sharing files).
6. The back arrow saves and returns to **Your projects**. Use the project menu on each card to export a `.lsproj` file, duplicate, or delete.

## Export pipelines

- **Fast (WebCodecs)** – decodes the song with Web Audio, renders frames with `OffscreenCanvas`/Canvas 2D, encodes H.264 with `VideoEncoder` (AAC preferred, Opus fallback) and muxes MP4 with `mp4-muxer`. Frame-accurate and much faster than real time when supported. Resolution support is probed at runtime; 4K is shown only when the encoder accepts it.
- **Fallback (FFmpeg.wasm)** – records the canvas and song in real time with MediaRecorder (WebM), then converts to H.264/AAC MP4 with the bundled FFmpeg core. This is slow (real-time recording plus WASM encoding, often several minutes for a full song), so it is only used when WebCodecs fails or is unavailable.

Video backgrounds export slower than images or gradients because every video frame is seeked to match the song clock.

## Limitations

- Beat/VAD analysis, auto-fit and the rough spread are signal-processing aids, not speech or word recognition. Auto-fit cannot write the lyrics for you, and its syllable counts are spelling-based estimates. Always review timings by ear.
- Auto-fit needs the new vocal pulse data in the audio analysis. Projects analyzed by an older version must be analyzed again on the Lyrics tab.
- AAC encoding depends on the browser/OS codec support; when AAC is not available the MP4 contains Opus audio. Most modern players and browsers play it, some older editors may not.
- Faces, scene cuts and lip motion are not detected; this is a lyric and beat sync tool, not a lip-sync video generator.
- Data is stored per browser/device in IndexedDB. Clearing site data deletes projects, so export `.lsproj` files for backups.
- FFmpeg fallback needs the local `/ffmpeg` files. They are server-side assets, cached after first use and not precached, so the first fallback export requires a network connection.
- Very large media files and 4K exports can exceed memory on low-end phones. 720p is recommended there.

## Tech stack

React 18, TypeScript, Vite 6, Tailwind CSS, Zustand, Web Audio API, Canvas 2D, IndexedDB, Web Workers, WebCodecs + `mp4-muxer`, MediaRecorder + `@ffmpeg/ffmpeg` / `@ffmpeg/core`, `vite-plugin-pwa`, bundled `@fontsource` fonts.

## Source layout

```
src/
  audio/        shared audio element, loop and playback clock
  components/   timeline, preview canvas, UI primitives
  export/       renderer, background controller, WebCodecs and FFmpeg exporters
  lib/          project operations, timing suggestions, project file IO, fonts
  screens/      Dashboard, Editor, Lyrics, Sync, Style, Export panels
  store/        editor, player and media/analysis stores
  workers/      waveform, tempo/beat and VAD analysis
```
