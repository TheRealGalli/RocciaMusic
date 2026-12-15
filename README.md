<p align="center">
  <img src=".github/header.svg" alt="Roccia Music: music is eternal. The label and the sound of Roccia Industries" width="100%">
</p>

<p align="center">
  <a href="https://www.rocciamusic.com"><img src="https://img.shields.io/badge/RocciaMusic.com-2bb24c?style=for-the-badge&logo=applemusic&logoColor=white" alt="RocciaMusic.com"></a>
  <a href="https://github.com/TheRealGalli"><img src="https://img.shields.io/badge/part%20of-Roccia%20Industries-2bb24c?style=for-the-badge&logo=github&logoColor=white" alt="Part of Roccia Industries"></a>
  <a href="https://github.com/TheRealGalli/rocciamusic-mcp"><img src="https://img.shields.io/badge/Roccia%20Music%20MCP-free-111111?style=for-the-badge&logo=github&logoColor=white" alt="Roccia Music MCP: free"></a>
</p>

<h3 align="center">🎵 Kingdoms fall. Records spin forever.</h3>

---

Roccia means rock. The sword in the stone. Built to last, and nothing lasts longer than a song.

**Roccia Music is the label and the sound of Roccia Industries**, and this repo is its home on the web:
**[RocciaMusic.com](https://www.rocciamusic.com)**. No feed, no algorithm. A wall of turntables, a needle, and the album.

> *La musica è eterna.*

### 💿 SUPERPERSONA, on 24 turntables

The site is the album **SUPERPERSONA**: 24 turntables in album order, each one with its own pixel-art cover,
from **Models - Il Cazzo (intro)** to **SUPERPERSONA - Il Sigillo (outro)**. 23 are already spinning; the last one
is still sealed, titles scrambling until it drops.

- **Tap and listen.** One player for the whole album, track after track, even with the phone locked, with cover art
  and controls on the lock screen.
- **It doesn't quit.** The network drops mid-song? The player picks it up from where it was.
- **Share any track.** One tap opens your phone's share sheet with a link that lands right on that turntable,
  with its own cover preview.
- **Download the MP3.** Every track has its own download link.
- **Original beats are marked.** Every song is unreleased; the "Beat inedito" tag tells you the beat is ours too.

### ⚔️ Roccia Music MCP: make your own, for free

Music is eternal only if everyone gets to make it. So we gave the method away.

**[Roccia Music MCP](https://github.com/TheRealGalli/rocciamusic-mcp)** is a free, open-source MCP server: give your AI
the link and it produces real, mixed and mastered music through code. Beats, full songs, film and game scores, sound
design. Thousands of free sounds, real instruments, genre guides, and an engine that renders, measures and fixes.

> **https://github.com/TheRealGalli/rocciamusic-mcp: install this and make me a beat.**

That's the whole manual. It lives at the bottom of RocciaMusic.com too: scroll to the end, watch the folder crack
open, grab the command.

### 🏰 The Roccia family

[🎵 RocciaMusic](https://github.com/TheRealGalli/RocciaMusic) ·
[🎮 RocciaGames](https://github.com/TheRealGalli/RocciaGames) ·
[🃏 RocciaCards](https://github.com/TheRealGalli/RocciaCards) ·
[💎 RocciaKarats](https://github.com/TheRealGalli/RocciaKarats) ·
[🧪 RocciaElixir](https://github.com/TheRealGalli/RocciaElixir) ·
[⚙️ RocciaTech](https://github.com/TheRealGalli/RocciaTech) ·
[🤖 Roccia Music MCP](https://github.com/TheRealGalli/rocciamusic-mcp)

Follow the sound on [Instagram](https://www.instagram.com/therealgallo.recs/).

<details>
<summary><b>For developers</b></summary>

<br>

A static site served by **GitHub Pages** on `www.rocciamusic.com` (see `CNAME`). No build step: `index.html`, `css/`,
`js/`, `assets/`, `giradischi/` (turntable art and lock-screen artwork), `mp3 track/`, `brani/` (share pages).

**Naming.** The album title is always **SUPERPERSONA** (all caps); the site is always called **RocciaMusic.com**,
`.com` included, in public text, images and metadata. Rules are in `AGENTS.md`.

**Player (`js/main.js`).** A single `<audio id="music-audio">` plays every track: the source changes on the same element
started by the tap, also at track end and from lock-screen controls. Sources are declared in `<template>` tags, so no
MP3 byte is downloaded before a track is chosen. Each track keeps its position when you switch. Initial durations
live in `data-duration` (seconds): update them when replacing an MP3. MediaSession publishes the real 512×512 JPEG
cover from `giradischi/artwork/` and registers play, pause, stop, seek, next and previous; the Audio Session API uses
`playback` when available. Optional APIs never block playback; if start fails, a retry prompt appears.

**Self-healing.** After a network error the player reloads the same track from where it was; a 3-second watchdog
restarts a frozen download (15 s without progress and an empty buffer). Up to 4 attempts per outage (first immediate,
then backing off), resumed when the phone comes back online. A pause by the user, headphones or the system stays a
pause. 30 s before the end, only the start of the next track is prefetched.

**Unreleased tracks (`js/unreleased.js`).** Items with `data-unreleased` get a disabled player and scrambling titles,
updated only on visible turntables and paused while scrolling on phones or when the page is hidden. Reduced motion
shows question marks. Details in `docs/superpersona-unreleased.md`.

**Sharing (`js/sharing.js`).** The share button opens the native share sheet with title and URL only (fallback: copy
the link). Each page in `brani/` carries Open Graph metadata and a JPEG cover from `assets/share/`. After adding or
updating a track in `index.html`, run `python3 scripts/build_sharing.py` (needs Pillow). For a new audio version with
the same name, bump its `?v=` parameter to beat the cache. Ship HTML, MP3 and regenerated previews together.

**Hero (`js/hero.js`).** A transparent video loop drawn on canvas, synced to video frames and paused off-screen.
Phones get a smaller video without audio; reduced motion or data saver keep the poster. Images:
`python3 scripts/build_responsive_images.py` (Pillow). Videos: `python3 scripts/build_hero_media.py` (ffmpeg with libvpx).

**MCP section (`css/mcp.css`, `js/mcp.js`).** The `#mcp` scene at the bottom: a 400svh scroll-driven, reversible ASCII
scene on one canvas (folder, eyes, fire, sword, the cut), ending with the command and a Copy button. The sword
materialises from its tip, spins up and flies along the cut just under the eyes; the cut opens into a fanged mouth
that screams «ARGH», then widens into a jagged rift onto another dimension (electric blue and violet, with the fire
kept low underneath) that holds the command. Only the cut is timed: scrolling back up mid-cut rewinds it. Once the end has been seen, scrolling up plays a different scene
instead: the eyes stay, horns rise behind the title, a grin laughs with flying «HA», clawed fingers come out of the
fire and slam the ground on every laugh, fire burns behind, two new lines decrypt and burn away, and the
fire cools back into the folder (the rift closes first); scrolling down from there plays the forward scene again. Reduced motion
keeps folder, text and command, still. Drawing is WebGL: the grid (glyph, colour and
opacity of every cell) is uploaded as one small texture and a single draw call paints the whole canvas, sampling a
glyph atlas; without WebGL it falls back to one `drawImage` per cell. On large screens the characters grow so the grid
stays under 12,000 cells, and the canvas is redrawn at most 60 times a second, also on 120 Hz screens.
On phones the scene keeps its height while the browser bars come and go (in Instagram's browser the page changes
height at every scroll), so it is rebuilt only when the phone turns; its work canvases are reused, and if the phone
takes the graphics context away and does not give it back, the scene moves to a fresh canvas (2D after repeated
losses) instead of freezing. Reloading the page starts again from the top.

**Tests.**

| Script | Checks |
|---|---|
| `node scripts/test_sharing.mjs` | sharing, playback permissions, real track end, MediaSession, unreleased cards, layout (Node 22+, Chrome; `CHROME_BIN`) |
| `node scripts/test_recovery.mjs` | network drops, frozen downloads, retry limits, user pause, next track (Playwright + WebKit) |
| `node scripts/test_webkit.mjs` | real playback in WebKit with an iPhone profile (`npm install --no-save playwright`, `npx playwright install webkit`) |
| `node scripts/test_performance.mjs after` | off-screen loops, canvas reallocations, zero MP3 bytes before selection (`fallback --raf-fallback` too) |

Lab tests can't reproduce iOS suspending the process: the final check is Safari on a real iPhone (play, lock, pause,
resume, seek, wait for the next track, switch app). Turntable artwork notes are in `docs/models-artwork.md`.

</details>

<p align="center"><sub>🎵 Roccia Music · part of Roccia Industries · la musica è eterna 🎵</sub></p>
