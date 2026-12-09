// Diagnosi del player: attiva solo con ?diagnosi nell'indirizzo. Ascolta soltanto, non comanda nulla.
(function () {
  if (!/[?&]diagnosi\b/.test(location.search)) return;
  const audio = document.getElementById('music-audio');
  if (!audio) return;
  const t0 = Date.now();
  const righe = [];
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;max-height:45vh;overflow:auto;margin:0;padding:8px 10px;background:rgba(0,0,0,.92);color:#7CFF8A;font:11px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap;border-top:1px solid #28A833';
  document.body.appendChild(box);
  const scrivi = (nome, extra) => {
    const s = ((Date.now() - t0) / 1000).toFixed(1).padStart(6);
    righe.push(`${s}s ${nome} t=${audio.currentTime.toFixed(1)} pronto=${audio.readyState} rete=${audio.networkState} ${audio.paused ? 'PAUSA' : 'suona'} ${document.hidden ? 'nascosta' : 'visibile'}${extra ? ' ' + extra : ''}`);
    if (righe.length > 60) righe.shift();
    box.textContent = 'DIAGNOSI player v1.8.1\n' + righe.join('\n');
    box.scrollTop = box.scrollHeight;
  };
  ['loadstart', 'emptied', 'play', 'playing', 'pause', 'waiting', 'stalled', 'suspend', 'abort', 'ended', 'canplay']
    .forEach((e) => audio.addEventListener(e, () => scrivi(e)));
  audio.addEventListener('error', () => scrivi('error', 'codice=' + (audio.error && audio.error.code)));
  document.addEventListener('visibilitychange', () => scrivi('visibilita'));
  ['pagehide', 'pageshow', 'blur', 'focus', 'online', 'offline'].forEach((e) => window.addEventListener(e, () => scrivi(e)));
  ['freeze', 'resume'].forEach((e) => document.addEventListener(e, () => scrivi(e)));
  setInterval(() => { if (!audio.paused || document.hidden) scrivi('battito'); }, 5000);
  scrivi('avvio');
})();
