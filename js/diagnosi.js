// Diagnosi del player: attiva solo con ?diagnosi nell'indirizzo. Ascolta soltanto, non comanda nulla.
// Serve a capire perché, a certe ore, la musica si ferma appena si blocca l'iPhone: mostra quanta parte del brano
// è già scaricata, la sessione audio di iOS e ogni evento del lettore con l'ora. Il registro resta nel telefono
// (localStorage) anche se la pagina si ricarica: la sessione precedente si legge sotto la riga «— prima —».
(function () {
  if (!/[?&]diagnosi\b/.test(location.search)) return;
  const audio = document.getElementById('music-audio');
  if (!audio) return;
  const CHIAVE = 'rocciamusic-diagnosi';
  let prima = [];
  try { prima = JSON.parse(localStorage.getItem(CHIAVE) || '[]'); } catch (_) {}
  const righe = [];
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;max-height:42vh;display:flex;flex-direction:column;background:rgba(0,0,0,.94);color:#7CFF8A;font:11px/1.35 ui-monospace,Menlo,monospace;border-top:1px solid #28A833';
  const stato = document.createElement('div');
  stato.style.cssText = 'padding:6px 10px;color:#fff;background:#0b2a10;white-space:pre-wrap';
  const registro = document.createElement('pre');
  registro.style.cssText = 'margin:0;padding:6px 10px;overflow:auto;white-space:pre-wrap;flex:1';
  box.append(stato, registro);
  document.body.appendChild(box);

  const ora = () => new Date().toTimeString().slice(0, 8);
  const mmss = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–');
  // fin dove il brano è scaricato, a partire dal punto che suona
  const bufferFino = () => {
    const b = audio.buffered, t = audio.currentTime;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) >= t) return b.end(i);
    return b.length ? b.end(b.length - 1) : 0;
  };
  const sessione = () => {
    const s = navigator.audioSession;
    return s ? `${s.type}/${s.state || '?'}` : 'n.d.';
  };
  const brano = () => (audio.dataset.track || '–');
  const aggiornaStato = () => {
    const d = audio.duration, fino = bufferFino();
    const perc = Number.isFinite(d) && d > 0 ? Math.round(fino / d * 100) : 0;
    const avanti = Math.max(0, fino - audio.currentTime);
    stato.textContent = `DIAGNOSI · ${brano()} · ${audio.paused ? 'PAUSA' : 'SUONA'} · scaricato ${perc}% (scorta ${Math.round(avanti)}s)\n`
      + `sessione audio ${sessione()} · ${document.hidden ? 'nascosta' : 'visibile'} · ${mmss(audio.currentTime)} / ${mmss(d)}`;
  };
  const salva = () => { try { localStorage.setItem(CHIAVE, JSON.stringify(righe.slice(-150))); } catch (_) {} };
  // il più recente in cima: è quello da fotografare
  const mostra = () => {
    registro.textContent = righe.slice().reverse().join('\n') + (prima.length ? '\n— prima —\n' + prima.slice(-40).reverse().join('\n') : '');
  };
  const scriviInCima = (nome, extra) => {
    const fino = bufferFino();
    righe.push(`${ora()} ${nome} t=${audio.currentTime.toFixed(1)} buf=${fino.toFixed(0)} pronto=${audio.readyState} rete=${audio.networkState} ${audio.paused ? 'PAUSA' : 'suona'} ${document.hidden ? 'nascosta' : 'visibile'} sess=${sessione()}${extra ? ' ' + extra : ''}`);
    if (righe.length > 150) righe.shift();
    aggiornaStato(); salva(); mostra();
  };

  ['loadstart', 'emptied', 'play', 'playing', 'pause', 'waiting', 'stalled', 'suspend', 'abort', 'ended', 'canplay', 'canplaythrough', 'seeking', 'seeked']
    .forEach((e) => audio.addEventListener(e, () => scriviInCima(e)));
  audio.addEventListener('error', () => scriviInCima('ERRORE', 'codice=' + (audio.error && audio.error.code) + ' ' + ((audio.error && audio.error.message) || '')));
  let ultimoProgresso = 0;
  audio.addEventListener('progress', () => {
    const adesso = Date.now();
    if (adesso - ultimoProgresso > 4000) { ultimoProgresso = adesso; scriviInCima('scarica'); } else aggiornaStato();
  });
  audio.addEventListener('timeupdate', aggiornaStato);
  document.addEventListener('visibilitychange', () => scriviInCima(document.hidden ? 'SCHERMO-VIA' : 'SCHERMO-TORNA'));
  ['pagehide', 'pageshow', 'online', 'offline'].forEach((e) => window.addEventListener(e, () => scriviInCima(e)));
  ['freeze', 'resume'].forEach((e) => document.addEventListener(e, () => scriviInCima(e)));
  try { navigator.audioSession?.addEventListener?.('statechange', () => scriviInCima('SESSIONE')); } catch (_) {}
  // i comandi che il lettore riceve (schermata bloccata, AirPods, auto) e le pause decise dal sito stesso
  window.addEventListener('rocciamusic:comando', (e) => scriviInCima('COMANDO', String(e.detail)));
  // il video decorativo della home: in risparmio energetico Safari non lo avvia da solo, parte al primo tocco
  const video = document.getElementById('hero-video');
  if (video) ['play', 'playing', 'pause'].forEach((e) => video.addEventListener(e, () => scriviInCima('VIDEO-' + e)));
  setInterval(() => { if (!audio.paused || document.hidden) scriviInCima('battito'); }, 5000);
  scriviInCima('avvio', navigator.userAgent.replace(/^.*?\(([^)]*)\).*?(Version\/[\d.]+)?.*$/, '$1 $2'));
})();
