/* RocciaMusic.com · la cartella dell'MCP.
   In fondo alla pagina tutto diventa nero: un file disegnato in caratteri (rocciamusic-mcp) si scrive dall'alto,
   le frasi si decifrano, dietro il file si aprono occhi rossi, il file trema e si crepa, si strappa ed esce l'inferno,
   dal fuoco sale una spada rossa e taglia la scena in due. Poi resta il comando da incollare in Claude Code.
   Tutto è guidato dallo scorrimento e reversibile. Il colpo di spada è a tempo: parte oltre la soglia e, quando si
   risale prima del finale, si riavvolge. Dopo il finale, risalendo, la scena non torna indietro: il ritorno è un'altra
   scena (occhi, una bocca che ride, «HA» che volano, fuoco dietro, frasi nuove) e il fuoco si raffredda nella cartella.
   Stesso linguaggio ASCII di RocciaKarats.com e RocciaTech.com: rampa, celle, fronte bianco, sfarfallio.
   Una sola tela, disegnata solo con la sezione in vista; i caratteri arrivano da un atlante disegnato una volta. */
(function () {
  'use strict';
  const scena = document.getElementById('mcp');
  if (!scena) return;
  const palco = scena.querySelector('.mcp-palco');
  const tela = scena.querySelector('.mcp-tela');
  const cx = tela.getContext('2d');
  const aura = scena.querySelector('.mcp-aura');
  const taglioEl = scena.querySelector('.mcp-taglio');
  const lampoEl = scena.querySelector('.mcp-lampo');
  const fine = scena.querySelector('.mcp-fine');
  const cartella = scena.querySelector('.mcp-cartella');
  const fermo = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- segni, colori, tempi
  const RAMPA = ' .·:-=+*1R#E%0@';                          // dal vuoto al pieno, la stessa di Karats
  const NOME = 'rocciamusic-mcp', APRI = 'apri su github ↗';
  const PIENI = new Set(['█']);                              // disegnato largo quanto la cella
  const SEGNI = [...new Set([...RAMPA, ...NOME, ...APRI, ...'/\\|_█'])];
  const IDX = new Map(SEGNI.map((c, i) => [c, i]));
  const g = (c) => IDX.get(c) || 0;

  const COLORI = ['#FFFFFF', '#FF1E1E', '#8E0B0B', '#FF6A1A', '#FFD23F', '#FFB4A8', '#74C4F6', '#C2E8FF', '#2F7FC6'];
  const BIANCO = 0, ROSSO = 1, ROSSO_SCURO = 2, ARANCIO = 3, GIALLO = 4, ROSA = 5, BLU = 6, BLU_HI = 7, BLU_SCURO = 8;

  // in "schermi di scorrimento": 0 = la sezione entra dal basso, 1 = il palco si ferma, 4 = la sezione se ne va
  const T = {
    scan: [0.6, 1.06], nome: [0.98, 1.14], frase1: [1.04, 1.38], frase2: [1.3, 1.7],
    occhi: [1.62, 2.2], trema: [1.9, 2.86], crepe: [2.2, 2.86],
    apre: [2.84, 3.1], fuoco: [2.8, 3.28], brucia: [2.96, 3.3], via: [2.9, 3.1],
    spada: [3.06, 3.42], colpo: 3.5,
  };
  const FI = -0.42;                                          // inclinazione del taglio (radianti)
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const tra = (s, [a, b]) => clamp((s - a) / (b - a));
  const dolce = (x) => x * x * (3 - 2 * x);
  const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const batti = (t, per, fase) => { const x = (t + fase) % per; return x < 0.18 ? Math.abs(x / 0.09 - 1) : 1; };

  // ---------- stato della griglia
  let W = 0, H = 0, dpr = 1, fs = 11, cw = 8, ch = 11, col = 0, rig = 0, n = 0;
  let G = new Uint8Array(0), K = new Uint8Array(0), A = new Uint8ClampedArray(0), calore = new Uint8Array(0);
  const CALDO = 36;
  let atlante = null, aw = 0, ah = 0;
  // il file
  let FW = 0, FH = 0, fx0 = 0, fy0 = 0, fApre = 0, sopra = false;
  let fG, fK, fA, fMask, fBordo, fDavanti, vG, vK, vA;
  let crepe = [], geo = null;
  const scintille = [];
  const scuoti = [0, 0];
  let fuocoVivo = false;
  let verso = 0, seme = 2463534242;                                             // il colpo: 1 avanza, -1 si riavvolge

  // ---------- atlante: ogni segno in ogni colore, disegnato una volta
  const costruisciAtlante = () => {
    aw = Math.ceil(cw * dpr); ah = Math.ceil(ch * dpr);
    const a = atlante || document.createElement('canvas');
    a.width = aw * SEGNI.length; a.height = ah * COLORI.length;
    const c = a.getContext('2d');
    c.clearRect(0, 0, a.width, a.height);
    c.font = `500 ${(fs * dpr).toFixed(2)}px RocciaMono, "JetBrains Mono", ui-monospace, Menlo, monospace`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    COLORI.forEach((colore, k) => {
      c.fillStyle = colore;
      for (let i = 1; i < SEGNI.length; i++) {
        const x = i * aw + aw / 2, y = k * ah + ah / 2 + 0.5 * dpr;
        c.save();
        c.beginPath(); c.rect(i * aw, k * ah, aw, ah); c.clip();
        if (PIENI.has(SEGNI[i])) { const w = c.measureText(SEGNI[i]).width || aw; c.translate(x, y); c.scale(aw / w * 1.02, 1); c.fillText(SEGNI[i], 0, 0); }
        else c.fillText(SEGNI[i], x, y);
        c.restore();
      }
    });
    atlante = a;
  };

  // ---------- la cartella: blu come quelle del Mac, linguetta in alto a sinistra, il nome sotto
  const costruisciFile = () => {
    FW = Math.max(24, Math.min(Math.round(col * 0.6), Math.round(rig * 0.38 * 1.34 * ch / cw), 50, col - 2));
    FH = Math.round(FW * cw / ch / 1.34);
    fx0 = Math.round((col - FW) / 2);
    fy0 = Math.round(rig * 0.6 - FH / 2);
    const lingR = Math.max(2, Math.round(FH * 0.1)), lingW = Math.round(FW * 0.38);
    fApre = lingR + Math.max(2, Math.round(FH * 0.12));       // dove il davanti si stacca dal dorso
    const m = FW * FH;
    fG = new Uint8Array(m); fK = new Uint8Array(m); fA = new Uint8ClampedArray(m);
    fMask = new Uint8Array(m); fBordo = new Uint8Array(m); fDavanti = new Uint8Array(m);
    vG = new Uint8Array(m); vK = new Uint8Array(m); vA = new Uint8ClampedArray(m);
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      const k = j * FW + i, h = hash(i + 11, j + 7);
      let tipo = j < lingR ? (i < lingW + Math.round(j / lingR * FW * 0.05) ? 1 : 0) : j < fApre ? 1 : 2;   // 1 dorso e linguetta, 2 davanti
      if ((i === 0 && j === 0) || (i === FW - 1 && j === lingR) || ((i === 0 || i === FW - 1) && j === FH - 1)) tipo = 0;   // angoli tondi
      if (tipo === 2 && j === fApre && (i === 0 || i === FW - 1)) tipo = 1;
      if (!tipo) continue;
      fMask[k] = 1;
      if (i === 0 || i === FW - 1 || j === 0 || j === FH - 1) fBordo[k] = 1;
      if (tipo === 1) {
        const filo = j === 0 || (j === lingR && i >= lingW);
        fG[k] = g(filo ? '0' : '#E%0'[(h * 4) | 0]); fK[k] = filo ? BLU : BLU_SCURO; fA[k] = 235;
      } else {
        fDavanti[k] = 1;
        if (j === fApre) { fG[k] = g('@'); fK[k] = BLU_HI; fA[k] = 255; }           // il bordo chiaro del davanti
        else if (j === FH - 1) { fG[k] = g('='); fK[k] = BLU_SCURO; fA[k] = 235; }
        else { fG[k] = g('0%#E@'[(h * 5) | 0]); fK[k] = BLU; fA[k] = 250 - 55 * (j - fApre) / (FH - fApre); }
      }
    }
    // le crepe: partono dai bordi e dalla linguetta e camminano verso l'interno
    crepe = [];
    let seme = 9;
    const rnd = () => (seme = (seme * 16807) % 2147483647) / 2147483647;
    [[lingW, lingR, 0.6, 1], [0, Math.round(FH * 0.65), 1, -0.3], [Math.round(FW * 0.3), FH - 1, 0.4, -1], [FW - 1, Math.round(FH * 0.6), -1, 0.2]].forEach(([i0, j0, dx, dy]) => {
      let x = i0, y = j0; const lungo = Math.round(FW * 0.5);
      for (let p = 0; p < lungo; p++) {
        const vx = dx + (rnd() - 0.5) * 1.4, vy = dy + (rnd() - 0.5) * 1.4;
        const sx = Math.abs(vx) < 0.35 ? 0 : Math.sign(vx), sy = Math.abs(vy) < 0.35 ? 0 : Math.sign(vy);
        if (!sx && !sy) continue;
        x += sx; y += sy;
        if (x < 0 || y < 0 || x >= FW || y >= FH) break;
        if (!fMask[y * FW + x]) continue;
        crepe.push({ k: y * FW + x, s: g(!sx ? '|' : !sy ? '-' : sx * sy < 0 ? '/' : '\\'), ord: p / lungo });
      }
    });
    // un solo paio di occhi, al centro, che spunta da dietro la cartella
    const fw = FW * cw, ew = Math.min(fw * 0.26, W * 0.2), eh = ew * 0.44;
    geo = { ex: (fx0 + FW / 2) * cw, dx: ew * 1.2, ey: fy0 * ch - eh * 0.4, ew, eh };
    // il collegamento al GitHub sta esattamente sopra la cartella e il suo nome
    if (cartella) Object.assign(cartella.style, { display: 'block', left: `${tela.offsetLeft + fx0 * cw}px`, top: `${tela.offsetTop + (fy0 - 1) * ch}px`, width: `${FW * cw}px`, height: `${(FH + 3.5) * ch}px` });
  };

  const misura = () => {
    W = tela.clientWidth; H = tela.clientHeight;
    if (!W || !H) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    fs = W < 560 ? 9 : W < 1000 ? 10 : 11.5;
    col = Math.max(24, Math.floor(W / (fs * 0.75))); cw = W / col;
    rig = Math.max(24, Math.floor(H / fs)); ch = H / rig;
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
    n = col * rig;
    G = new Uint8Array(n); K = new Uint8Array(n); A = new Uint8ClampedArray(n); calore = new Uint8Array(n);
    fuocoVivo = false; scintille.length = 0;
    costruisciAtlante();
    costruisciFile();
    costruisciRisata();
    return true;
  };

  // ---------- scrittura nella griglia
  const metti = (q, r, s, k, a) => {
    if (q < 0 || r < 0 || q >= col || r >= rig) return;
    const i = r * col + q; G[i] = s; K[i] = k; A[i] = a;
  };

  const occhio = (ex, ey, ew, eh, lato, aperto, pupilla, alfa) => {
    if (aperto <= 0.02) return;
    const q0 = Math.max(0, Math.floor((ex - ew) / cw)), q1 = Math.min(col - 1, Math.ceil((ex + ew) / cw));
    const r0 = Math.max(0, Math.floor((ey - eh * 1.6) / ch)), r1 = Math.min(rig - 1, Math.ceil((ey + eh * 1.6) / ch));
    const grande = ew > cw * 4;
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
      const u = ((q + 0.5) * cw - ex) / ew;
      if (u <= -1 || u >= 1) continue;
      const uo = u * lato, yc = ey - eh * 0.35 * uo;         // angolo esterno più alto: sguardo cattivo
      const v = ((r + 0.5) * ch - yc) / eh, meta = aperto * Math.pow(1 - u * u, 0.9), av = Math.abs(v);
      if (av >= meta) continue;
      const i = r * col + q;
      let s, k, a;
      if (grande) {
        const px = (u - pupilla) * ew, py = v * eh, ri = Math.hypot(px, py) / (eh * 0.92);
        const fessura = eh * 0.17 * Math.sqrt(Math.max(0, 1 - (py / (eh * 0.92)) ** 2));
        if (ri < 1 && Math.abs(px) < fessura && aperto > 0.3) { G[i] = 0; continue; }   // pupilla a fessura: buio
        if (ri < 1) { s = ri < 0.5 ? 14 : ri < 0.78 ? 13 : 11; k = ri < 0.5 ? GIALLO : ri < 0.78 ? ARANCIO : ROSSO; a = 255; }
        else if ((meta - av) * eh < ch * 0.95) { s = 11 + ((hash(q, r) * 4) | 0); k = ROSSO; a = 255; }
        else { const f = 1 - Math.abs(u); s = 3 + Math.round(f * 5); k = ROSSO_SCURO; a = 170 + 85 * f; }
      } else if (Math.abs(u) < 0.45) { s = 14; k = ARANCIO; a = 255; }
      else { s = 11 + ((hash(q, r) * 3) | 0); k = ROSSO; a = 235; }
      G[i] = s; K[i] = k; A[i] = a * alfa;
    }
  };

  const disegnaFile = (p, t, tick) => {
    vG.set(fG); vK.set(fK); vA.set(fA);
    const rosso = p.trema;
    if (p.crepe > 0) for (const c of crepe) {
      if (c.ord > p.crepe) continue;
      vG[c.k] = c.s; vK[c.k] = c.ord > p.crepe - 0.1 ? GIALLO : hash(c.k, 5) < 0.5 ? ARANCIO : ROSSO; vA[c.k] = 255;
    }
    const nR = FH + 2, fronte = p.scan >= 1 ? 1e9 : Math.floor(p.scan * (nR + 1));
    const cala = Math.round(p.apre * FH * 0.4), luce = sopra && p.trema < 0.02 && p.apre === 0;
    for (let j = 0; j < FH && j <= fronte; j++) for (let i = 0; i < FW; i++) {
      const k = j * FW + i;
      if (!fMask[k]) continue;
      const q = fx0 + i + scuoti[0], r = fy0 + j + scuoti[1] + (fDavanti[k] ? cala : 0);   // il davanti si abbassa: si apre
      if (p.brucia > 0) {                                    // brucia dall'apertura verso i bordi
        const soglia = (Math.abs(j - fApre) / FH) * 0.9 + (Math.abs(i - FW / 2) / FW) * 0.25 + hash(i, j + 99) * 0.12;
        if (p.brucia > soglia) continue;
        if (p.brucia > soglia - 0.07) {
          metti(q, r, 7 + ((hash(k, tick) * 8) | 0), hash(k, 3) < 0.5 ? GIALLO : ARANCIO, 255);
          if (q >= 0 && r >= 0 && q < col && r < rig) { calore[r * col + q] = CALDO; fuocoVivo = true; }
          continue;
        }
      }
      if (j === fronte) { metti(q, r, vG[k] || 2, BIANCO, 255); continue; }   // il fronte della scansione
      let s = vG[k], c = vK[k];
      const a = vA[k];
      if (s && hash(k, tick) < 0.02 + rosso * 0.07) s = 1 + ((hash(tick, k) * (RAMPA.length - 1)) | 0);   // sfarfallio
      if (luce && fDavanti[k] && c === BLU && hash(k, tick) < 0.45) c = BLU_HI;           // sotto il dito si accende
      if (s && c !== GIALLO && c !== ARANCIO && hash(k, 7) < rosso * 1.25 - (fBordo[k] ? 0 : 0.3)) {
        c = c === BLU_SCURO ? ROSSO_SCURO : c === BLU || c === BLU_HI ? ROSSO : c;
      }
      if (q < 0 || r < 0 || q >= col || r >= rig) continue;
      const ii = r * col + q; G[ii] = s; K[ii] = c; A[ii] = a;   // opaca: copre fuoco e occhi
    }
    // il nome sotto, come sul Mac; sotto il puntatore dice dove porta
    if (fronte > FH && p.apre < 0.5) {
      const testo = luce ? APRI : NOME, r = fy0 + FH + 1 + scuoti[1], c0 = fx0 + Math.round((FW - testo.length) / 2) + scuoti[0];
      const quanti = luce ? testo.length : Math.round(p.nome * testo.length), a = 240 * (1 - p.apre * 2);
      for (let x = 0; x < quanti; x++) metti(c0 + x, r, g(testo[x]), p.trema > 0.5 && hash(x, tick) < p.trema - 0.4 ? ROSSO : luce ? BLU_HI : BIANCO, a);
      if (quanti < testo.length && t % 0.5 < 0.25) metti(c0 + quanti, r, g('█'), BLU_HI, a * 0.85);
    }
  };

  const spada = (px, py, L, ang, alfa, tick) => {
    const ca = Math.cos(ang), sa = Math.sin(ang), R = L * 0.9;
    const q0 = Math.max(0, Math.floor((px - R) / cw)), q1 = Math.min(col - 1, Math.ceil((px + R) / cw));
    const r0 = Math.max(0, Math.floor((py - R) / ch)), r1 = Math.min(rig - 1, Math.ceil((py + R) / ch));
    const bordo = cw * 1.05 / L;
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
      const dx = (q + 0.5) * cw - px, dy = (r + 0.5) * ch - py;
      const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      const tt = 0.14 - ly / L, ax = Math.abs(lx) / L;     // tt: 0 pomo, 1 punta
      const alone = 1.3 * cw / L;
      if (tt < -alone || tt > 1 + alone) continue;
      let s = 0, k = ROSSO, a = 255;
      if (tt < 0.05) { if (ax / 0.044 + Math.abs(tt - 0.025) / 0.025 < 1) { s = 14; k = ROSSO; } }
      else if (tt < 0.215) { if (ax < 0.027) { s = ((tt * L / ch + lx / cw) | 0) % 2 ? 10 : 5; k = ROSSO_SCURO; } }
      else if (tt < 0.25) { if (ax < 0.2) { s = ax > 0.18 ? 14 : 13; k = ROSSO; } }
      else if (ax > 0.15 && ax < 0.205 && tt < 0.25 + (ax - 0.15) * 2.2) { s = 13; k = ROSSO; }   // le corna della guardia
      else {
        const hw = tt < 0.86 ? 0.05 : 0.05 * (1 - tt) / 0.14;
        if (ax < hw) {
          if (hw - ax < bordo) { s = 14; k = ROSA; }
          else if (ax < hw * 0.22) { s = g('|'); k = ROSSO_SCURO; }
          else { s = [10, 12, 13, 11][(hash(q * 7 + r, tick) * 4) | 0]; k = ROSSO; }
        }
      }
      if (s) metti(q, r, s, k, a * alfa);
      else if (alfa > 0.5) {                                  // appena fuori dalla sagoma: buio, così la spada si legge sul fuoco
        const hw = tt < 0.05 ? 0.046 : tt < 0.215 ? 0.028 : tt < 0.25 ? 0.205 : tt < 0.86 ? 0.05 : 0.05 * Math.max(0, 1 - tt) / 0.14;
        if (ax < hw + alone) G[r * col + q] = 0;
      }
    }
  };

  const scintilla = (x, y, vx, vy, vita) => { if (scintille.length < 340) scintille.push({ x, y, vx, vy, v: vita, m: vita }); };

  // ---------- fuoco: ogni cella prende il calore di quella sotto, un po' spostato e raffreddato
  const passoFuoco = (fonte, extra, apre, interno) => {
    if (!fuocoVivo && fonte <= 0 && !(interno && apre > 0.02)) return;
    let vivo = 0;
    const ei = Math.floor(extra), ef = ((extra - ei) * 65536) | 0;
    let z = seme;                                            // xorshift: un numero a caso per cella, senza Math.random
    for (let r = 1; r < rig; r++) {
      const base = r * col;
      for (let q = 0; q < col; q++) {
        const da = base + q, h = calore[da];
        if (!h) { calore[da - col] = 0; continue; }
        z ^= z << 13; z ^= z >>> 17; z ^= z << 5;
        const rn = z & 3, giu = (rn & 1) + ei + (((z >>> 8) & 0xffff) < ef ? 1 : 0);
        calore[da - col - rn + 1] = h > giu ? h - giu : 0;
        vivo = 1;
      }
    }
    seme = z || 1;
    const ult = (rig - 1) * col;
    for (let q = 0; q < col; q++) calore[ult + q] = fonte > 0 ? Math.round(CALDO * fonte * (0.78 + 0.22 * Math.random())) : calore[ult + q] >> 1;
    if (interno && apre > 0.02) {                            // dalla cartella aperta sale l'inferno
      const cala = Math.round(apre * FH * 0.4), h = CALDO * Math.min(1, apre * 1.4);
      for (let j = fApre; j <= fApre + cala; j++) {
        const r = fy0 + j + scuoti[1]; if (r < 0 || r >= rig) continue;
        const fondo = j >= fApre + cala - 1;
        for (let q = fx0 + 1 + scuoti[0]; q < fx0 + FW - 1 + scuoti[0]; q++) {
          if (q < 0 || q >= col || (!fondo && Math.random() > 0.25)) continue;
          calore[r * col + q] = Math.round(h * (fondo ? 0.82 : 0.4 + Math.random() * 0.42));
        }
      }
      vivo = 1;
    }
    fuocoVivo = vivo > 0 || fonte > 0;
  };

  // ---------- le frasi: si decifrano da sinistra, bruciano dalla fine; al ritorno dicono un'altra cosa
  const impostaTesto = (f, k) => {
    if (f.ora === k) return;
    f.ora = k; f.chiave = ''; f.celle = [];
    f.el.textContent = '';
    f.testi[k].split(' ').forEach((parola, w) => {
      if (w) f.el.append(' ');
      const p = document.createElement('span'); p.className = 'mcp-parola';
      for (const c of parola) { const sp = document.createElement('span'); sp.className = 'mcp-c n'; sp.textContent = c; p.append(sp); f.celle.push(sp); }
      f.el.append(p);
    });
  };
  const frasi = [...scena.querySelectorAll('[data-decifra]')].map((el) => {
    const f = { el, testi: [el.dataset.decifra, el.dataset.ritorno || el.dataset.decifra], celle: [], chiave: '', ora: -1 };
    impostaTesto(f, 0);
    return f;
  });
  const decifra = (f, dentro, via, tick) => {
    const nn = f.celle.length, banda = 6, fronte = dentro * (nn + banda), coda = via * (nn + banda);
    const chiave = `${Math.floor(fronte)}|${Math.floor(coda)}|${(dentro < 1 || (via > 0 && via < 1)) ? tick : ''}`;
    if (chiave === f.chiave) return;
    f.chiave = chiave;
    f.celle.forEach((c, k) => {
      let st = k >= fronte ? 0 : k >= fronte - banda ? 1 : 2;
      if (via > 0) { const kk = nn - 1 - k; if (kk < coda - banda) st = 0; else if (kk < coda) st = 3; }
      const cls = st === 0 ? 'mcp-c n' : st === 1 ? 'mcp-c x' : st === 3 ? 'mcp-c x b' : 'mcp-c';
      if (c.className !== cls) c.className = cls;
      if (st === 1 || st === 3) c.dataset.r = RAMPA[1 + ((hash(k, tick) * (RAMPA.length - 1)) | 0)];
    });
  };

  // ---------- un fotogramma
  const fasi = (s) => ({
    scan: tra(s, T.scan), nome: tra(s, T.nome), f1: tra(s, T.frase1), f2: tra(s, T.frase2), via: tra(s, T.via),
    occhi: dolce(tra(s, T.occhi)), trema: tra(s, T.trema), crepe: tra(s, T.crepe),
    apre: dolce(tra(s, T.apre)), fuoco: tra(s, T.fuoco), brucia: tra(s, T.brucia), spada: dolce(tra(s, T.spada)),
  });

  const disegnaFuoco = () => {
    if (fuocoVivo) for (let i = 0; i < n; i++) {
      const h = calore[i]; if (h < 3) continue;
      const f = h / CALDO;
      G[i] = 1 + Math.round(f * (RAMPA.length - 2));
      K[i] = f < 0.2 ? ROSSO_SCURO : f < 0.42 ? ROSSO : f < 0.64 ? ARANCIO : f < 0.88 ? GIALLO : BIANCO;
      A[i] = 105 + 150 * f;
    }
  };

  const disegnaScintille = () => {
    for (const e of scintille) {
      const f = e.v / e.m;
      metti(Math.floor(e.x / cw), Math.floor(e.y / ch), f > 0.7 ? 14 : f > 0.45 ? 7 : f > 0.2 ? 6 : 2, f > 0.6 ? GIALLO : f > 0.3 ? ARANCIO : ROSSO, 255 * Math.min(1, f * 1.4));
    }
  };

  const componi = (p, t, tau, tick) => {
    G.fill(0);
    const spento = tau < 0 ? 0 : clamp((tau - 0.24) / 0.4);
    disegnaFuoco();
    if (p.occhi > 0 && spento < 1) {
      const ap = p.occhi * batti(t, 4.6, 0) * (1 - spento), pu = (1 - p.trema) * 0.28 * Math.sin(t * 0.9);
      occhio(geo.ex - geo.dx, geo.ey, geo.ew, geo.eh, -1, ap, pu, 1);
      occhio(geo.ex + geo.dx, geo.ey, geo.ew, geo.eh, 1, ap, pu, 1);
    }
    if (p.scan > 0 && tau < 0) disegnaFile(p, t, tick);
    if (p.spada > 0 && tau < 0.9) {
      const L = Math.min(H * 0.64, 760), px = W / 2, py = H + L * 0.3 + (H * 0.62 - H - L * 0.3) * p.spada;
      const ang = tau < 0 ? 0 : dolce(clamp(tau / 0.2)) * 2.2;
      if (tau > 0 && tau < 0.32) {                          // la scia segue la lama, anche quando torna indietro
        const f = verso > 0 ? 1 - tau / 0.32 : tau < 0.24 ? clamp(tau / 0.08) : 0;
        if (f > 0) [0.28, 0.56, 0.84].forEach((d, k) => spada(px, py, L, clamp(ang - d * verso, 0, 2.2), (0.42 - k * 0.13) * f, tick));
      }
      spada(px, py, L, ang, Math.min(1, p.spada * 1.6), tick);
    }
    disegnaScintille();
  };

  // ---------- il ritorno: risalendo dopo il finale la scena non si riavvolge, il King ride
  const sale = (s, a, b) => clamp((a - s) / (a - b));       // 0 sopra a, 1 sotto b: cresce risalendo
  const fasiRitorno = (s) => ({
    cta: tra(s, [3.2, 3.5]),
    occhi: sale(s, 3.45, 3.2) * (1 - sale(s, 1.5, 1.25)),
    risata: sale(s, 3.3, 3.0) * (1 - sale(s, 2.3, 2.0)),
    fuoco: sale(s, 3.35, 3.0) * (1 - sale(s, 2.2, 1.75)),
    f1: sale(s, 3.15, 2.85), f2: sale(s, 2.95, 2.65), via: sale(s, 1.65, 1.35),
    forma: sale(s, 2.15, 1.55),
  });

  // «HA» grande, in caratteri: la scritta è disegnata una volta e poi letta cella per cella
  let haMask = [], haW = 0, haH = 0;
  const costruisciRisata = () => {
    haH = clamp(Math.round(rig * 0.1), 6, 12);
    const pxH = haH * ch, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    const famiglia = 'Anton, Impact, "Arial Narrow", sans-serif';
    x.font = `400 100px ${famiglia}`;
    const su = x.measureText('HA').actualBoundingBoxAscent || 72;    // la scritta riempie le righe, qualunque font arrivi
    const font = `400 ${Math.round(100 * pxH * 0.94 / su)}px ${famiglia}`;
    x.font = font;
    haW = Math.max(4, Math.ceil(x.measureText('HA').width / cw) + 1);
    c.width = haW; c.height = haH;
    x.scale(1 / cw, 1 / ch); x.font = font; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    x.fillText('HA', cw * 0.5, pxH * 0.97);
    const d = x.getImageData(0, 0, haW, haH).data;
    haMask = [];
    for (let r = 0; r < haH; r++) for (let q = 0; q < haW; q++) { const a = d[(r * haW + q) * 4 + 3] / 255; if (a > 0.22) haMask.push(q, r, a); }
  };
  const risate = [];
  const ride = (x, y, vx, vy) => { if (risate.length < 8) risate.push({ x, y, vx, vy, v: 1.3, m: 1.3, k: Math.random() < 0.5 ? ROSSO : ARANCIO }); };

  // la bocca: un ghigno con gli angoli in su, denti bianchi sopra e sotto, la gola che brucia
  const bocca = (mx, my, mw, mh, aperto, tick) => {
    const q0 = Math.max(0, Math.floor((mx - mw) / cw)), q1 = Math.min(col - 1, Math.ceil((mx + mw) / cw));
    const r0 = Math.max(0, Math.floor((my - mh * 1.2) / ch)), r1 = Math.min(rig - 1, Math.ceil((my + mh * 0.9) / ch));
    const dente = (u, o) => 1 - Math.abs((((u + 1) * 3.5 + o) % 1) * 2 - 1);
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
      const u = ((q + 0.5) * cw - mx) / mw;
      if (u <= -1 || u >= 1) continue;
      const c = my - mh * 0.55 * u * u, h = mh * (0.1 + 0.42 * aperto) * Math.sqrt(1 - u * u);
      const d = (r + 0.5) * ch - c, ad = Math.abs(d), i = r * col + q;
      if (ad > h + ch * 0.95) continue;
      if (ad > h) { G[i] = 11 + ((hash(q, r + tick) * 4) | 0); K[i] = ROSSO; A[i] = 255; continue; }
      if (d < -h + h * 0.62 * dente(u, 0) || d > h - h * 0.5 * dente(u, 0.5)) { G[i] = 13 + ((hash(q, r) * 2) | 0); K[i] = hash(q, r + 1) < 0.25 ? ROSA : BIANCO; A[i] = 245; continue; }
      const f = 1 - ad / h;
      G[i] = 2 + Math.round(f * 6); K[i] = f > 0.55 ? ARANCIO : ROSSO_SCURO; A[i] = 110 + 120 * f;
    }
  };

  // la cartella che torna: si forma dal basso, prima brace poi blu
  const cartellaDalFuoco = (forma, tick) => {
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      const k = j * FW + i; if (!fMask[k]) continue;
      const eta = forma * 1.18 - ((1 - j / FH) * 0.72 + hash(i + 5, j + 3) * 0.28);
      if (eta < 0) continue;
      const q = fx0 + i, r = fy0 + j; if (q < 0 || r < 0 || q >= col || r >= rig) continue;
      const ii = r * col + q;
      if (eta < 0.14) {
        G[ii] = 10 + ((hash(k, tick) * 5) | 0); K[ii] = eta < 0.04 ? BIANCO : eta < 0.08 ? GIALLO : eta < 0.11 ? ARANCIO : ROSSO; A[ii] = 255;
        if (eta < 0.05 && r > 0) { calore[ii - col] = Math.max(calore[ii - col], 22); fuocoVivo = true; }
      } else {
        G[ii] = fG[k] && hash(k, tick) < 0.02 ? 1 + ((hash(tick, k) * (RAMPA.length - 1)) | 0) : fG[k]; K[ii] = fK[k]; A[ii] = fA[k];
      }
    }
    if (forma > 0.92) {
      const testo = sopra ? APRI : NOME, r = fy0 + FH + 1, c0 = fx0 + Math.round((FW - testo.length) / 2), a = 240 * (forma - 0.92) / 0.08;
      for (let x = 0; x < testo.length; x++) metti(c0 + x, r, g(testo[x]), sopra ? BLU_HI : BIANCO, a);
    }
  };

  const componiRitorno = (rp, t, tick, battito) => {
    G.fill(0);
    disegnaFuoco();
    for (const e of risate) {                                // le «HA» stanno dietro al viso
      const f = e.v / e.m, sx = ((hash(tick, e.m * 97) * 3) | 0) - 1;
      const q0 = Math.round(e.x / cw - haW / 2) + sx, r0 = Math.round(e.y / ch - haH / 2);
      for (let m = 0; m < haMask.length; m += 3) {
        const a = haMask[m + 2];
        metti(q0 + haMask[m], r0 + haMask[m + 1], 1 + Math.round(a * (RAMPA.length - 2)), f > 0.8 ? GIALLO : e.k, 200 * Math.min(1, f * 1.6) * a);
      }
    }
    const ridi = rp.risata * battito;
    if (rp.occhi > 0) {                                      // a ogni risata gli occhi si stringono e saltano
      const ap = rp.occhi * batti(t, 3.7, 1.3) * (1 - 0.42 * ridi), dy = -ridi * ch * 0.6;
      occhio(geo.ex - geo.dx, geo.ey + dy, geo.ew, geo.eh, -1, ap, 0, 1);
      occhio(geo.ex + geo.dx, geo.ey + dy, geo.ew, geo.eh, 1, ap, 0, 1);
    }
    if (rp.risata > 0.02) {
      const mw = (geo.dx + geo.ew * 0.85) * (0.55 + 0.45 * rp.risata);
      bocca(geo.ex, geo.ey + geo.eh * 3.1 - ridi * ch * 0.4, mw, geo.eh * 1.5 * rp.risata, 0.15 + 0.85 * battito, tick);
    }
    if (rp.forma > 0) cartellaDalFuoco(rp.forma, tick);
    disegnaScintille();
  };

  const disegna = (taglio) => {
    cx.clearRect(0, 0, tela.width, tela.height);
    const cwd = cw * dpr, chd = ch * dpr;
    let ultimaA = -1;
    for (let r = 0, i = 0; r < rig; r++) for (let q = 0; q < col; q++, i++) {
      const sg = G[i]; if (!sg) continue;
      let x = q * cwd, y = r * chd, a = A[i];
      if (taglio) {
        const sotto = (x + cwd / 2 - taglio.lx) * taglio.nx + (y + chd / 2 - taglio.ly) * taglio.ny > 0;
        x += sotto ? taglio.ox : -taglio.ox; y += sotto ? taglio.oy : -taglio.oy; a *= taglio.a;
      }
      if (a < 3) continue;
      if (a !== ultimaA) { ultimaA = a; cx.globalAlpha = a / 255; }
      cx.drawImage(atlante, sg * aw, K[i] * ah, aw, ah, Math.round(x), Math.round(y), aw, ah);
    }
    cx.globalAlpha = 1;
  };

  // ---------- copia il comando
  const copia = scena.querySelector('.mcp-copia');
  copia?.addEventListener('click', async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(copia.dataset.copia); ok = true; }
    catch {
      const r = document.createRange(); r.selectNodeContents(scena.querySelector('.mcp-comando code'));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    }
    copia.textContent = ok ? 'Copiato' : 'Selezionato'; copia.classList.add('ok');
    setTimeout(() => { copia.textContent = 'Copia'; copia.classList.remove('ok'); }, 1800);
  });

  // ---------- versione ferma: movimento ridotto, il file e basta
  if (fermo) {
    frasi.forEach((f) => f.celle.forEach((c) => { c.className = 'mcp-c'; }));
    const statico = () => { if (!misura()) return; componi(fasi(1.6), 0.3, -1, 0); disegna(null); };
    new ResizeObserver(statico).observe(tela);
    document.fonts?.load('500 12px RocciaMono').then(statico, () => {});
    return;
  }

  // ---------- versione viva
  scena.classList.add('mcp--vivo');
  fine.inert = true;
  let modo = 'andata', ultimaRisata = -1, intatta = false;
  let cartellaAttiva = true, vista = false, id = 0, ultimo = 0, accFuoco = 0, tScuoti = 0, colpoT = 0, sparato = false, apriPrima = 0, alto = 0, finale = false;

  const stili = new Map();
  const stile = (el, prop, val) => {                         // scrive nel DOM solo se il valore cambia
    let m = stili.get(el); if (!m) stili.set(el, (m = {}));
    if (m[prop] !== val) { m[prop] = val; el.style[prop] = val; }
  };

  const aggiornaScintille = (dt) => {
    for (let k = scintille.length - 1; k >= 0; k--) {
      const e = scintille[k];
      e.v -= dt; if (e.v <= 0 || e.y < -20) { scintille.splice(k, 1); continue; }
      e.vy -= 40 * dt; e.vx *= 0.985; e.x += e.vx * dt; e.y += e.vy * dt;
    }
    for (let k = risate.length - 1; k >= 0; k--) {
      const e = risate[k];
      e.v -= dt; if (e.v <= 0) { risate.splice(k, 1); continue; }
      e.vy -= 30 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
    }
  };
  const attivaCartella = (ok) => {
    if (ok === cartellaAttiva) return;
    cartellaAttiva = ok; cartella.classList.toggle('attiva', ok); cartella.tabIndex = ok ? 0 : -1; if (!ok) sopra = false;
  };
  const mostraFine = (ok) => {
    if (ok === finale) return;
    finale = ok; scena.classList.toggle('mcp--finale', ok); fine.inert = !ok;
  };
  const entraRitorno = () => { modo = 'ritorno'; ultimaRisata = -1; frasi.forEach((f) => impostaTesto(f, 1)); };
  const tornaAndata = (cartellaIntera = false) => {       // si riparte dall'andata; uscendo dalla sezione, da capo
    modo = 'andata'; intatta = cartellaIntera; colpoT = 0; verso = 0; sparato = false; apriPrima = 0;
    frasi.forEach((f) => impostaTesto(f, 0));
    calore.fill(0); fuocoVivo = false; scintille.length = 0; risate.length = 0;
    mostraFine(false);
  };

  const quadroRitorno = (s, t, dt, adesso) => {
    if (s < 1.04) { tornaAndata(true); quadro(adesso); return; }   // la cartella è rifatta: da qui si riparte dall'andata
    const rp = fasiRitorno(s), tick = Math.floor(adesso / 80), tk = Math.floor(adesso / 70);
    decifra(frasi[0], rp.f1, rp.via, tk);
    decifra(frasi[1], rp.f2, rp.via, tk);
    const battito = Math.pow(Math.abs(Math.sin(t * Math.PI * 2.4)), 0.6);
    accFuoco += dt;
    while (accFuoco > 1 / 30) { accFuoco -= 1 / 30; passoFuoco(rp.fuoco * 0.72, rp.fuoco > 0 ? Math.max(0.14, 0.95 - 0.8 * rp.fuoco) : 1.4, 0, false); }
    const nr = Math.floor(t * 2.4);                          // un «HA» per risata, dagli angoli della bocca
    if (nr !== ultimaRisata) {
      ultimaRisata = nr;
      if (rp.risata > 0.35) {                                // dai lati del viso, verso fuori e in alto
        const lato = nr % 2 ? 1 : -1, fuori = geo.dx + geo.ew * 1.05 + haW * cw * 0.5;
        if (geo.ex + fuori + haW * cw * 0.5 < W) ride(geo.ex + lato * fuori, geo.ey + geo.eh * 2.6, lato * (30 + Math.random() * 70), -(70 + Math.random() * 70));
        else ride(geo.ex + lato * geo.dx * 0.75, geo.ey - geo.eh * 1.6 - haH * ch * 0.5, lato * (8 + Math.random() * 24), -(50 + Math.random() * 50));   // schermo stretto: sopra gli occhi
      }
    }
    if (rp.cta > 0.5 && Math.random() < dt * 5) scintilla(Math.random() * W, H + 4, (Math.random() - 0.5) * 16, -(20 + Math.random() * 40), 3 + Math.random() * 3);
    aggiornaScintille(dt);
    componiRitorno(rp, t, tick, battito);
    disegna(null);
    stile(aura, 'opacity', (Math.max(rp.fuoco * 0.75, rp.risata * 0.6, rp.occhi * 0.3) + 0.12 * rp.cta).toFixed(2));
    stile(taglioEl, 'transform', `translate(-50%,-50%) rotate(${FI}rad) scaleX(1)`);
    stile(taglioEl, 'opacity', (0.4 * rp.cta).toFixed(2));
    stile(lampoEl, 'opacity', '0');
    const amp = rp.risata * battito * 3;
    stile(tela, 'transform', amp > 0.4 ? `translate3d(${((Math.random() * 2 - 1) * amp).toFixed(1)}px,${((Math.random() * 2 - 1) * amp).toFixed(1)}px,0)` : '');
    attivaCartella(rp.forma >= 1 && rp.occhi < 0.05);
    mostraFine(rp.cta > 0.5);
  };

  const quadro = (adesso) => {
    const t = adesso / 1000, dt = Math.min(0.05, ultimo ? (adesso - ultimo) / 1000 : 0.016);
    ultimo = adesso;
    const s = 1 - scena.getBoundingClientRect().top / (alto || innerHeight);
    if (modo === 'andata' && finale && s < T.colpo - 0.04) entraRitorno();   // visto il finale, risalire è un'altra scena
    if (modo === 'ritorno') { quadroRitorno(s, t, dt, adesso); return; }
    // il colpo avanza oltre la soglia e si riavvolge (un po' più svelto) quando si risale; in mezzo continua dov'era
    if (s >= T.colpo) verso = 1; else if (s < T.colpo - 0.04) verso = -1;
    colpoT = clamp(colpoT + (verso > 0 ? dt : verso < 0 ? -dt * 1.4 : 0), 0, 1.6);
    if (!colpoT) sparato = false;
    const tau = colpoT > 0 ? colpoT : -1;
    const p = fasi(s), tick = Math.floor(adesso / 80);
    if (intatta) { p.scan = 1; p.nome = 1; }               // tornati dal ritorno: la cartella non si riscrive
    // frasi
    decifra(frasi[0], p.f1, p.via, Math.floor(adesso / 70));
    decifra(frasi[1], p.f2, p.via, Math.floor(adesso / 70));
    // tremore del file, a scatti di cella
    if (adesso - tScuoti > 50) {
      tScuoti = adesso;
      const a = p.trema * p.trema;
      scuoti[0] = Math.round((Math.random() * 2 - 1) * a * 2.4);
      scuoti[1] = Math.round((Math.random() * 2 - 1) * a * 0.9);
    }
    // fuoco a 30 passi al secondo
    accFuoco += dt;
    while (accFuoco > 1 / 30) {
      accFuoco -= 1 / 30;
      if (tau < 0.24) passoFuoco(p.fuoco * 0.92, Math.max(0.04, 0.95 - 0.9 * p.fuoco), p.apre, true);
      else passoFuoco(0, 2.6, 0, false);
    }
    // scintille: dal fuoco, dalla cartella che si apre, dal colpo
    if (p.apre >= 0.08 && apriPrima < 0.08) for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 260;
      scintilla((fx0 + FW / 2) * cw, (fy0 + fApre) * ch, Math.cos(a) * v, Math.sin(a) * v - 60, 0.6 + Math.random() * 0.9);
    }
    apriPrima = p.apre;
    if (tau < 0.3 && p.fuoco > 0.1) for (let k = Math.random() * 40 * p.fuoco * dt * (W / 700); k > Math.random(); k--) {
      scintilla(Math.random() * W, H - Math.random() * H * 0.55 * p.fuoco, (Math.random() - 0.5) * 40, -(40 + Math.random() * 110), 0.7 + Math.random() * 1.4);
    }
    if (tau > 1.1 && Math.random() < dt * 5) scintilla(Math.random() * W, H + 4, (Math.random() - 0.5) * 16, -(20 + Math.random() * 40), 3 + Math.random() * 3);
    const lx = W / 2, ly = H * 0.52, dX = Math.cos(FI), dY = Math.sin(FI), nX = -dY, nY = dX;
    if (tau >= 0.22 && !sparato && verso > 0) {
      sparato = true;
      for (let k = 0; k < 110; k++) {
        const along = (Math.random() - 0.5) * Math.max(W, H) * 1.3, lato = Math.random() < 0.5 ? -1 : 1, v = 60 + Math.random() * 280;
        scintilla(lx + dX * along, ly + dY * along, nX * v * lato + dX * (Math.random() - 0.5) * 200, nY * v * lato - 40, 0.4 + Math.random() * 0.8);
      }
    }
    aggiornaScintille(dt);
    componi(p, t, tau, tick);
    // il taglio: due metà che si separano lungo la linea e si spengono
    let taglio = null;
    if (tau >= 0.24) {
      const gap = dolce(clamp((tau - 0.24) / 0.5)) * 26 * dpr, scivola = dolce(clamp((tau - 0.3) / 0.9)) * 90 * dpr;
      taglio = { lx: lx * dpr, ly: ly * dpr, nx: nX, ny: nY, ox: nX * gap + dX * scivola, oy: nY * gap + dY * scivola, a: 1 - clamp((tau - 0.45) / 0.6) };
      if (tau > 1.1) taglio = null;                           // finito: restano solo le braci che salgono
    }
    disegna(taglio);
    // luce, linea, lampo, scossa
    const spento = tau < 0 ? 0 : clamp((tau - 0.24) / 0.5);
    stile(aura, 'opacity', (Math.max(p.trema * 0.5, p.fuoco * 0.85, p.spada) * (1 - spento) + (tau > 0.9 ? 0.12 : 0)).toFixed(2));
    const k = tau < 0 ? 0 : dolce(clamp((tau - 0.12) / 0.12));
    stile(taglioEl, 'transform', `translate(-50%,-50%) rotate(${FI}rad) scaleX(${k.toFixed(3)})`);
    stile(taglioEl, 'opacity', tau < 0 ? '0' : (1 - 0.6 * clamp((tau - 0.6) / 0.8)).toFixed(2));
    stile(lampoEl, 'opacity', verso < 0 || tau < 0.22 ? '0' : (0.85 * (1 - clamp((tau - 0.22) / 0.4))).toFixed(2));
    let amp = 0;
    if (tau < 0) amp = Math.max(0, p.trema - 0.6) * 5 + (p.apre > 0 && p.apre < 1 ? 7 * (1 - p.apre) : 0);
    else if (verso > 0 && tau > 0.22 && tau < 0.62) amp = 12 * (1 - (tau - 0.22) / 0.4);
    stile(tela, 'transform', amp > 0.3 ? `translate3d(${((Math.random() * 2 - 1) * amp).toFixed(1)}px,${((Math.random() * 2 - 1) * amp * 0.7).toFixed(1)}px,0)` : '');
    const apribile = tau < 0 && p.scan >= 1 && p.apre < 0.05;
    attivaCartella(apribile);
    mostraFine(tau > 0.75);
  };
  const giro = (adesso) => { id = requestAnimationFrame(giro); quadro(adesso); };

  ['pointerenter', 'focus'].forEach((e) => cartella.addEventListener(e, () => { sopra = cartellaAttiva; }));
  ['pointerleave', 'blur'].forEach((e) => cartella.addEventListener(e, () => { sopra = false; }));
  const ridimensiona = () => { alto = palco.clientHeight; if (misura() && vista) quadro(performance.now()); };
  new ResizeObserver(ridimensiona).observe(palco);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !vista) { vista = true; ultimo = 0; id = requestAnimationFrame(giro); }
    else if (!e.isIntersecting && vista) {
      vista = false; cancelAnimationFrame(id); stile(tela, 'transform', '');
      if (e.boundingClientRect.top > 0 && W) tornaAndata();  // la sezione è sotto lo schermo: chi riscende rivede l'andata
    }
  }).observe(scena);
  document.fonts?.load('500 12px RocciaMono').then(() => { if (W) costruisciAtlante(); }, () => {});
  document.fonts?.load('400 40px Anton').then(() => { if (W) costruisciRisata(); }, () => {});
})();
