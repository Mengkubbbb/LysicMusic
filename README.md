🎵 LyricSync Studio

<p align="center">
  <b>Professional Offline Lyric Video Editor for Android</b>
  <br/>
  Create. Synchronize. Visualize.
  <br/>
  <i>Your music. Your lyrics. Your creativity.</i>
</p><div align="center">██╗  ██╗   ██╗██████╗ ██╗ ██████╗
██║  ██║   ██║██╔══██╗██║██╔════╝
██║  ██║   ██║██████╔╝██║██║
╚██╗ ██╔╝  ██║██╔══██╗██║██║
 ╚████╔╝   ██║██║  ██║██║╚██████╗
  ╚═══╝    ╚═╝╚═╝  ╚═╝╚═╝ ╚═════╝

       L Y R I C S Y N C   S T U D I O

  ┌────────────────────────────────────────┐
  │                                        │
  │       MUSIC × LYRICS × VIDEO           │
  │                                        │
  │       IMPORT → SYNC → CREATE           │
  │                                        │
  │          100% ON-DEVICE                │
  │                                        │
  └────────────────────────────────────────┘

"Android" (https://img.shields.io/badge/Platform-Android-3DDC84?style=for-the-badge&logo=android&logoColor=white)
"Kotlin" (https://img.shields.io/badge/Kotlin-Native-7F52FF?style=for-the-badge&logo=kotlin&logoColor=white)
"License" (https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)
"Offline" (https://img.shields.io/badge/Processing-Offline-success?style=for-the-badge)
"Architecture" (https://img.shields.io/badge/Architecture-Native%20Android-blue?style=for-the-badge)

</div>---

📖 Table of Contents

- "About" (#-about)
- "Why LyricSync Studio?" (#-why-lyricsync-studio)
- "Features" (#-features)
- "Synchronization System" (#-synchronization-system)
- "Audio Analysis" (#-audio-analysis)
- "Video Editor" (#-video-editor)
- "Rendering Engine" (#-rendering-engine)
- "Privacy and Offline Processing" (#-privacy-and-offline-processing)
- "Technology Stack" (#-technology-stack)
- "System Requirements" (#-system-requirements)
- "Installation" (#-installation)
- "Build From Source" (#-build-from-source)
- "Project Architecture" (#-project-architecture)
- "Project Structure" (#-project-structure)
- "Performance" (#-performance)
- "Roadmap" (#-roadmap)
- "Contributing" (#-contributing)
- "License" (#-license)

---

🎧 About

LyricSync Studio is a professional, native Android lyric video editor designed for music creators.

It allows users to import music, add lyrics, synchronize individual words with audio, customize visual effects, and render complete lyric videos directly on their Android devices.

Unlike traditional cloud-based editing platforms, LyricSync Studio is designed around local processing.

No mandatory AI APIs. No cloud rendering. No subscriptions required for core functionality.

Everything happens directly on your device.

The Workflow

       ┌─────────────────┐
       │   CREATE PROJECT│
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │   IMPORT MUSIC  │
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │   ADD LYRICS    │
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │  SYNCHRONIZATION│
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │   VISUAL EDITOR │
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │  VIDEO PREVIEW  │
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │   EXPORT MP4    │
       └─────────────────┘

💡 Why LyricSync Studio?

Most video editing applications are designed for general-purpose editing.

LyricSync Studio focuses on one particular experience: synchronizing lyrics with music.

The goal is to make precise lyric synchronization comfortable on a smartphone, without requiring a desktop computer or external AI services.

Core principles:

- Local-first processing.
- Accurate manual synchronization.
- Powerful editing tools.
- Simple mobile workflow.
- Efficient memory usage.
- No mandatory subscriptions.
- User-controlled creative freedom.

---

🚀 Features

🎵 Music Studio

Import and manage audio files directly from your device.

Supported formats:

Format| Support
MP3| Yes
WAV| Yes
FLAC| Yes
M4A| Yes
AAC| Yes
OGG| Yes

Audio controls:

- Real-time audio playback.
- Play / Pause.
- Seek and scrubbing.
- Playback speed adjustment.
- Volume control.
- Loop playback.
- Duration detection.
- Waveform visualization.
- Audio peak analysis.

📝 Lyrics Editor

A flexible lyrics editor designed for both simple and advanced synchronization.

Features:

- Manually enter lyrics.
- Import lyric text files.
- Edit individual lines.
- Split lyrics into sections.
- Reorder lyric lines.
- Duplicate lyric sections.
- Delete individual words or lines.
- Support Thai and English.
- Custom line spacing.
- Multiple lyric layers.

🎯 Synchronization Timeline

A visual timeline for aligning lyrics with audio.

Features:

- Audio waveform timeline.
- Individual lyric blocks.
- Start and end timestamps.
- Drag-and-drop positioning.
- Precision timestamp editing.
- Timeline zoom.
- Snap-to-beat assistance.
- Loop selected sections.
- Undo and Redo.

🎨 Visual Editor

Customize how lyrics appear in the final video.

Typography:

- Custom fonts.
- Font size.
- Font weight.
- Text color.
- Highlight color.
- Text alignment.
- Letter spacing.
- Line spacing.

Visual effects:

- Fade In / Fade Out.
- Word highlighting.
- Karaoke effects.
- Text transitions.
- Blur.
- Shadows.
- Outlines.
- Gradients.
- Background images.
- Background videos.
- Multiple text layers.

🎬 Video Preview

Preview the complete lyric video before exporting.

Supported aspect ratios:

Aspect Ratio| Usage
9:16| TikTok / Reels / Shorts
16:9| YouTube
1:1| Square videos

The preview should reproduce the final rendering as closely as possible.

📦 Export

Render completed lyric videos directly on Android.

Export options:

- MP4 container.
- H.264 video.
- AAC audio.
- 720p.
- 1080p.
- Optional 4K on supported hardware.
- Export progress.
- Export cancellation.
- Output file management.

---

🎯 Synchronization System

LyricSync Studio provides two synchronization modes.

1. Sentence Mode

Synchronize entire lyric lines.

Example:

[00:00.000] First lyric line
[00:04.250] Second lyric line
[00:08.500] Third lyric line

Each line has its own start and end timestamps.

2. Word Mode

Synchronize individual words.

Example:

[00:00.000 - 00:00.400] Hello
[00:00.400 - 00:00.800] World
[00:00.800 - 00:01.200] Again

Each word can have an independent timing range.

Tap-to-Sync

A synchronization workflow designed for mobile devices:

1. Select a lyric line.
2. Start playing the music.
3. Tap when the lyric begins.
4. Tap when the lyric ends.
5. Save the timing.
6. Repeat for the next lyric.

Manual adjustments are always available.

---

🔬 Audio Analysis

All supported analysis features run locally.

Feature| Description
Waveform| Visual audio representation
BPM Detection| Estimate song tempo
Beat Detection| Identify rhythmic events
Silence Detection| Find silent sections
Peak Detection| Analyze audio amplitude
Voice Activity Detection| Estimate speech or vocal activity

Automatic analysis provides assistance, not guaranteed perfect lyric recognition.

Human-controlled synchronization remains a core feature.

---

🎞️ Rendering Engine

The rendering system is designed to work directly on Android hardware.

Rendering technologies:

- Android MediaCodec.
- Android MediaMuxer.
- Android MediaExtractor.
- FFmpeg Android native build.
- OpenGL ES.

Rendering Pipeline

       AUDIO INPUT
            │
            ▼
      AUDIO PROCESSING
            │
            ▼
       LYRIC TIMELINE
            │
            ▼
      TEXT COMPOSITION
            │
            ▼
      VISUAL EFFECTS
            │
            ▼
      VIDEO ENCODING
            │
            ▼
       AUDIO ENCODING
            │
            ▼
       MEDIA MUXING
            │
            ▼
          MP4 FILE

The final export must be rendered independently from the preview.

The system must preserve audio/video synchronization and correctly handle frame timing.

---

🔒 Privacy and Offline Processing

Privacy is a core design principle.

LyricSync Studio is designed to perform its core operations entirely on-device.

Operation| Location
Music playback| Local device
Waveform analysis| Local device
BPM detection| Local device
Lyric editing| Local device
Synchronization| Local device
Visual effects| Local device
Video rendering| Local device
Project storage| Local device

Offline-first

The application must remain usable without an internet connection after installation.

No mandatory:

- Account registration.
- AI API keys.
- Cloud rendering.
- Remote project storage.
- Subscription services.

Your music. Your lyrics. Your device.

---

🛠️ Technology Stack

Technology| Purpose
Kotlin| Main programming language
Jetpack Compose| Native Android interface
Android Media3| Audio playback
MediaCodec| Video encoding
MediaMuxer| Audio/video multiplexing
MediaExtractor| Media extraction
FFmpeg| Media processing
OpenGL ES| Graphics rendering
Room| Local database
SQLite| Persistent storage
Kotlin Coroutines| Asynchronous processing
WorkManager| Persistent background tasks

Architecture Principles

- Modular architecture.
- Separation of UI and business logic.
- Local-first data management.
- Background media processing.
- Efficient memory management.
- Reusable rendering components.
- Testable synchronization logic.

---

📱 System Requirements

Minimum Requirements

- Android 10 or newer.
- ARM64-compatible device.
- Sufficient storage for media files.
- Hardware-compatible media codecs.

Recommended Requirements

Component| Recommendation
Android| 12+
RAM| 4 GB or more
CPU| Modern multi-core ARM64
Storage| 2 GB+ free
GPU| OpenGL ES compatible

Actual performance varies by device and export settings.

---

📥 Installation

Download APK

1. Visit the GitHub Releases page.
2. Download the latest APK.
3. Open the downloaded file.
4. Allow installation from the selected source if required.
5. Install and launch LyricSync Studio.

Build Variants

Variant| Description
Debug| Development and testing
Release| Distribution build
ARM64| 64-bit Android devices

---

🧰 Build From Source

Prerequisites

- Android Studio.
- Android SDK.
- JDK 17 or the version required by the project Gradle configuration.
- Android NDK if native components are enabled.
- CMake if native compilation is required.

Clone Repository

git clone https://github.com/YOUR_USERNAME/LyricSync-Studio.git

cd LyricSync-Studio

Build Debug APK

./gradlew assembleDebug

Build Release APK

./gradlew assembleRelease

Install on Connected Android Device

adb install -r app/build/outputs/apk/debug/app-debug.apk

APK Output

app/
└── build/
    └── outputs/
        └── apk/
            ├── debug/
            │   └── app-debug.apk
            │
            └── release/
                └── app-release.apk

Release builds must be signed with an appropriate signing key.

---

🏗️ Project Architecture

The project uses a modular structure to keep different application systems independent.

LyricSync Studio
│
├── Presentation Layer
│   ├── Home
│   ├── Music Player
│   ├── Lyrics Editor
│   ├── Timeline Editor
│   └── Video Editor
│
├── Core Layer
│   ├── Project Manager
│   ├── Media Manager
│   ├── Time Synchronization
│   └── Application Settings
│
├── Audio Layer
│   ├── Audio Playback
│   ├── Waveform Generator
│   ├── BPM Analyzer
│   └── Audio Analyzer
│
├── Lyrics Layer
│   ├── Lyrics Parser
│   ├── Word Segmentation
│   ├── Sentence Synchronization
│   └── Word Synchronization
│
├── Rendering Layer
│   ├── Frame Renderer
│   ├── Text Renderer
│   ├── Effects Engine
│   ├── Video Encoder
│   └── Audio Muxer
│
└── Storage Layer
    ├── Room Database
    ├── Project Repository
    └── Local Media References

Suggested Source Structure

LyricSync-Studio/
│
├── app/
│   └── src/main/
│       ├── java/com/lyricsync/studio/
│       │
│       │   ├── ui/
│       │   │   ├── screens/
│       │   │   ├── components/
│       │   │   └── theme/
│       │   │
│       │   ├── audio/
│       │   │   ├── player/
│       │   │   ├── waveform/
│       │   │   └── analysis/
│       │   │
│       │   ├── lyrics/
│       │   │   ├── parser/
│       │   │   ├── segmentation/
│       │   │   └── synchronization/
│       │   │
│       │   ├── timeline/
│       │   │
│       │   ├── editor/
│       │   │   ├── typography/
│       │   │   ├── effects/
│       │   │   └── backgrounds/
│       │   │
│       │   ├── rendering/
│       │   │   ├── renderer/
│       │   │   ├── encoder/
│       │   │   └── exporter/
│       │   │
│       │   ├── storage/
│       │   │   ├── database/
│       │   │   └── repository/
│       │   │
│       │   └── core/
│       │
│       ├── cpp/
│       └── res/
│
├── gradle/
├── build.gradle.kts
├── settings.gradle.kts
├── gradlew
├── README.md
├── LICENSE
└── .gitignore

---

⚡ Performance Optimization

LyricSync Studio targets real-world Android devices, including devices with limited memory.

Performance priorities:

- Avoid loading complete media files into RAM.
- Use buffered media processing.
- Generate waveform data incrementally.
- Use background workers.
- Release native resources correctly.
- Support export cancellation.
- Monitor memory usage.
- Reduce preview resolution when necessary.
- Preserve final export quality independently from preview quality.

Low-End Device Mode

A dedicated low-resource mode should provide:

- Reduced preview resolution.
- Limited simultaneous visual effects.
- Efficient waveform rendering.
- Reduced background processing.
- Controlled export memory usage.

The goal is to make editing accessible without requiring flagship hardware.

---

🗺️ Roadmap

Development progress:

Phase 1 — Foundation

- [ ] Native Android project.
- [ ] Jetpack Compose interface.
- [ ] Navigation system.
- [ ] Local project database.
- [ ] File import system.

Phase 2 — Audio Engine

- [ ] Audio playback.
- [ ] Waveform generation.
- [ ] Audio seeking.
- [ ] Loop playback.
- [ ] BPM detection.
- [ ] Silence detection.

Phase 3 — Lyrics Engine

- [ ] Lyrics editor.
- [ ] Thai text support.
- [ ] English text support.
- [ ] Sentence synchronization.
- [ ] Word synchronization.
- [ ] Timeline editing.

Phase 4 — Visual Editor

- [ ] Typography system.
- [ ] Text animations.
- [ ] Karaoke highlighting.
- [ ] Background editor.
- [ ] Visual effects.
- [ ] Video preview.

Phase 5 — Rendering Engine

- [ ] Native video encoding.
- [ ] Audio encoding.
- [ ] Audio/video synchronization.
- [ ] MP4 export.
- [ ] Export progress.
- [ ] Export cancellation.

Phase 6 — Release

- [ ] Offline testing.
- [ ] Low-memory testing.
- [ ] Android compatibility testing.
- [ ] Performance optimization.
- [ ] Release signing.
- [ ] Public APK release.

---

🧪 Testing

Before release, the application should be tested for:

- Audio playback accuracy.
- Waveform synchronization.
- Word timestamp accuracy.
- Thai text segmentation.
- Timeline interaction.
- Project saving and restoration.
- Offline functionality.
- Rendering stability.
- Audio/video synchronization.
- Memory usage during export.

---

🤝 Contributing

Contributions are welcome!

If you find bugs, have ideas, or want to improve the application:

1. Fork this repository.
2. Create a feature branch.
3. Make your changes.
4. Test your implementation.
5. Submit a Pull Request.

Please provide clear descriptions of changes and reproduction steps for bug reports.

---

📜 License

This project is licensed under the MIT License.

You are free to:

- Use the software.
- Modify the source code.
- Distribute copies.
- Use it for commercial purposes.
- Include it in other projects.

See the "LICENSE" (LICENSE) file for the complete license text.

Copyright (c) 2026 LyricSync Studio Contributors.

Third-party dependencies and bundled native libraries remain subject to their respective licenses.

---

💬 Philosophy

«Great music deserves great visuals.

Creativity should not depend on expensive subscriptions, cloud services, or powerful computers.»

We believe powerful creative tools should be accessible to everyone.

No unnecessary complexity. No mandatory cloud services. Just music, lyrics, and creativity.

---

<div align="center">╔══════════════════════════════════════╗
║                                      ║
║         L Y R I C S Y N C            ║
║                                      ║
║           S T U D I O                ║
║                                      ║
║      CREATE WITHOUT LIMITS.          ║
║                                      ║
╚══════════════════════════════════════╝

Made with ❤️ for music creators.

MIT Licensed · Native Android · Local-first

</div>
---

## Web app (PWA) on GitHub Pages

The LyricSync Studio web app is also public as an installable PWA:

**https://mengkubbbb.github.io/LysicMusic/**

- Every push to `main` builds and deploys the app with `.github/workflows/deploy.yml`.
- The production build lives under the `/LysicMusic/` subpath (set in `vite.config.ts`).
- Local run: `npm install`, then `npm run dev` (root) or `npm run build` and `npm run preview` (`/LysicMusic/`).
- Web app documentation: [docs/PWA.md](docs/PWA.md).
