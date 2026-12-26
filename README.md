# VoxLibro

An AI-powered audiobook reader PWA for **EPUB**, **PDF**, **TXT**, and **Markdown** books — featuring natural neural voices, expressive AI narration direction, synchronized highlighted reading, continuous mobile lock-screen playback with speed control, and full audiobook WAV export.

## Features

- **Multi-format book import:** Parse `.epub`, `.pdf`, `.txt`, and `.md` files into clean chapters and narrated segments.
- **Flexible AI voice & direction providers:**
  - **Free Edge Neural TTS** (no API key required, persistent per-voice WebSocket pool, PT-BR & EN neural voices).
  - **Google Gemini** (`gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts` for TTS; `gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-neon` for expressive narration direction via `speechMetadata.style`).
  - **Local / Self-hosted AI:** Ollama (for narration direction) and OpenAI-compatible TTS endpoints (e.g. Kokoro-FastAPI, Piper, OpenedAI Speech).
- **Fluid continuous playback:** Silence-trimmed multi-segment audio stitching (`seamless-stitcher.ts`) with natural breathing pauses and 0 ms intra-block switching.
- **Mobile lock-screen support:** Persistent single `<audio>` playback with background keep-alive and MediaSession playback speed controls (`0.75x`–`2.0x`).
- **Offline cache & export:** IndexedDB audio caching on-device plus full chapter/book WAV compilation.
- **Multi-user ready:** Per-user library & reading progress synchronization, per-user concurrency limiting, and device-only BYOK API key storage.

## Architecture

Structured using Clean Architecture with TypeScript across client, server, and shared contracts:

```text
src/
├── shared/                  # Domain models, settings, validation schemas
├── server/
│   ├── domain/ports/        # Interfaces for parsers, LLM directors, TTS synthesizers, auth
│   ├── application/         # Use cases and domain services (text cleaner, WAV encoder, concurrency limiter)
│   └── infrastructure/      # AI adapters (Edge TTS, Gemini, Ollama, OpenAI), parsers, Express routes
└── client/
    ├── audio/               # IndexedDB cache, silence-trimmed stitcher, lock-screen keep-alive, WAV compiler
    ├── components/          # Library, Reader, AudioPlayerBar, Settings, Export modals
    ├── firebase/            # Auth & cloud book repository
    ├── hooks/               # useAuth, useReaderPlayer
    └── services/            # API client & local-only BYOK credentials store
tests/                       # Vitest unit test suite
```

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm start
```

For local client HMR development:

```bash
npm run dev:client
```
