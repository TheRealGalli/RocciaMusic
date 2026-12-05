// Network fault tests for the player (WebKit, iPhone profile). Requires Playwright and WebKit.
// Run: node scripts/test_recovery.mjs (PLAYWRIGHT_MODULE can point to an installed package).
// The server cuts or freezes the first download of a song midway, as a mobile network,
// a Bluetooth/Wi-Fi handover or a sleeping radio can do; playback must resume by itself.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
const { webkit, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 18767;
const target = '/mp3 track/Niente - Gli Occhi.mp3';
const CUT_BYTES = 120 * 1024; // About seven seconds of this MP3.
let fault = 'none';
let songRequests = 0;
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    let filename = path.resolve(root, '.' + pathname);
    if (!filename.startsWith(root + path.sep) && filename !== root) { response.writeHead(403).end(); return; }
    let info = await stat(filename);
    if (info.isDirectory()) { filename = path.join(filename, 'index.html'); info = await stat(filename); }
    const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
    let start = 0, end = info.size - 1, code = 200;
    const headers = { 'Content-Type': types[path.extname(filename)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' };
    if (request.headers.range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range);
      if (!match || Number(match[1]) >= info.size) { response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end(); return; }
      start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), end) : end; code = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
    }
    const isSong = pathname === target;
    if (isSong) songRequests += 1;
    // fail: the song is unavailable for as long as the mode lasts (server down, 404...).
    if (isSong && fault === 'fail') { response.writeHead(503).end(); return; }
    // dead: after the first cut, every new download of the song stays silent forever.
    if (isSong && fault === 'dead-after-cut') { response.writeHead(code, { ...headers, 'Content-Length': end - start + 1 }); return; }
    headers['Content-Length'] = end - start + 1;
    response.writeHead(code, headers);
    // Fault only the first sizeable download of the song; later requests are healthy.
    const faulty = isSong && fault !== 'none' && end - start > CUT_BYTES;
    const stream = createReadStream(filename, { start, end: faulty ? start + CUT_BYTES - 1 : end });
    stream.on('error', () => response.destroy());
    response.on('close', () => stream.destroy());
    if (faulty) {
      const mode = fault === 'dead' ? 'hang' : fault;
      fault = fault === 'dead' ? 'dead-after-cut' : 'none';
      stream.on('data', (chunk) => response.write(chunk));
      // drop: the connection dies. hang: it stays open and silent, like a frozen radio.
      stream.on('end', () => { if (mode === 'drop') response.destroy(); });
    } else stream.pipe(response);
  } catch (_) { response.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
const browser = await webkit.launch();
const audioState = (page) => page.evaluate(() => {
  const audio = document.querySelector('#music-audio');
  return { time: audio.currentTime, paused: audio.paused, track: audio.dataset.track,
    playing: document.querySelector('[data-track-id="niente"]').classList.contains('is-playing') };
});
try {
  for (const mode of ['drop', 'hang']) {
    const context = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/cdnjs.cloudflare.com/**', (route) => route.abort());
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => document.querySelectorAll('.track-play-btn').length >= 12);
    fault = mode;
    songRequests = 0;
    await page.locator('[data-track-id="niente"] .track-play-btn').click();
    await page.waitForFunction(() => document.querySelector('#music-audio').currentTime > .1);
    // Well past the cut (~7 s): only a successful automatic reload can get here.
    await page.waitForFunction(() => document.querySelector('#music-audio').currentTime > 14, null, { timeout: 60000 })
      .catch(async (error) => {
        console.error(mode, 'state:', JSON.stringify(await page.evaluate(() => { const a = document.querySelector('#music-audio');
          return { time: a.currentTime, paused: a.paused, ready: a.readyState, net: a.networkState, error: a.error?.code }; })), 'requests:', songRequests);
        throw error;
      });
    const state = await audioState(page);
    assert.equal(state.track, 'niente');
    assert.equal(state.paused, false);
    assert.equal(state.playing, true, 'The card still shows playback');
    assert.ok(songRequests >= 2, 'The song was requested again after the fault');
    assert.equal(await page.locator('.track-playback-error').count(), 0, 'No error shown for a recovered fault');
    assert.deepEqual(errors, []);
    // Coming back online while music plays normally must not reload it.
    const beforeOnline = songRequests;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(1500);
    assert.equal(songRequests, beforeOnline, 'A healthy stream is not reloaded on "online"');
    assert.equal((await audioState(page)).paused, false);
    // A user pause must stay a pause: the watchdog never restarts it.
    await page.locator('[data-track-id="niente"] .track-play-btn').click();
    const pausedAt = (await audioState(page)).time;
    await page.waitForTimeout(4000);
    const after = await audioState(page);
    assert.equal(after.paused, true);
    assert.equal(after.time, pausedAt);
    console.log(`${mode}: playback resumed by itself at ${state.time.toFixed(1)} s (${songRequests} requests)`);
    await context.close();
  }
  {
    // A song that stays unavailable: a bounded number of retries, then the usual message.
    const context = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/cdnjs.cloudflare.com/**', (route) => route.abort());
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => document.querySelectorAll('.track-play-btn').length >= 12);
    fault = 'fail';
    songRequests = 0;
    await page.locator('[data-track-id="niente"] .track-play-btn').click();
    await page.waitForSelector('[data-track-id="niente"] .track-playback-error', { timeout: 40000 });
    const failed = await audioState(page);
    assert.equal(failed.playing, false, 'The card no longer claims playback');
    assert.equal(await page.evaluate(() => navigator.mediaSession.playbackState), 'paused');
    const attempts = songRequests;
    assert.ok(attempts >= 1 && attempts <= 12, `Bounded retries (${attempts} requests)`);
    await page.waitForTimeout(8000);
    assert.equal(songRequests, attempts, 'No retries after giving up');
    // Service is back: one tap on Play must work again on the same song.
    fault = 'none';
    await page.locator('[data-track-id="niente"] .track-play-btn').click();
    await page.waitForFunction(() => document.querySelector('#music-audio').currentTime > .5, null, { timeout: 20000 });
    assert.equal(await page.locator('.track-playback-error').count(), 0);
    assert.equal((await audioState(page)).playing, true);

    // Recovery near the end must still advance exactly once to the next song.
    await page.evaluate(() => { const a = document.querySelector('#music-audio'); a.currentTime = a.duration - 1.5; });
    await page.waitForFunction(() => document.querySelector('#music-audio').dataset.track !== 'niente' && document.querySelector('#music-audio').currentTime > .3, null, { timeout: 20000 });
    const ids = await page.locator('.giradischi-item:not([data-unreleased])').evaluateAll((items) => items.map((item) => item.dataset.trackId));
    assert.equal(await page.locator('#music-audio').getAttribute('data-track'), ids[(ids.indexOf('niente') + 1) % ids.length], 'Advanced exactly one song');
    assert.deepEqual(errors, []);
    console.log(`fail: gave up after ${attempts} requests with a message, then Play worked again and the playlist advanced once`);
    await context.close();
  }
  {
    // A connection that never comes back: bounded retries, then a visible stop, never a
    // silent player that still claims to be playing.
    const context = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/cdnjs.cloudflare.com/**', (route) => route.abort());
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => document.querySelectorAll('.track-play-btn').length >= 12);
    fault = 'dead';
    songRequests = 0;
    await page.locator('[data-track-id="niente"] .track-play-btn').click();
    await page.waitForSelector('[data-track-id="niente"] .track-playback-error', { timeout: 180000 });
    const state = await audioState(page);
    assert.equal(state.paused, true, 'The element is stopped');
    assert.equal(state.playing, false, 'The card no longer claims playback');
    assert.equal(await page.evaluate(() => navigator.mediaSession.playbackState), 'paused');
    const attempts = songRequests;
    assert.ok(attempts >= 4 && attempts <= 12, `Bounded reloads (${attempts} requests)`);
    await page.waitForTimeout(8000);
    assert.equal(songRequests, attempts, 'No retries after giving up');
    assert.deepEqual(errors, []);
    // Network is back: one tap resumes from where the music stopped (~7 s), not from zero.
    fault = 'none';
    await page.locator('[data-track-id="niente"] .track-play-btn').click();
    await page.waitForFunction(() => !document.querySelector('#music-audio').paused && document.querySelector('#music-audio').currentTime > 5, null, { timeout: 20000 });
    assert.equal(await page.locator('.track-playback-error').count(), 0);
    console.log(`dead: stopped visibly after ${attempts} requests, then one tap resumed from the saved position`);
    await context.close();
  }
  console.log('PASS: dropped, frozen and unavailable downloads; user pause respected; manual retry and next song after a failure.');
} finally {
  await browser.close();
  server.close();
}
