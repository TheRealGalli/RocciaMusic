/* RocciaMusic.com · la cartella dell'MCP.
   In fondo alla pagina tutto diventa nero: un file disegnato in caratteri (rocciamusic-mcp) si scrive dall'alto,
   le frasi si decifrano, dietro il file si aprono occhi rossi, il file trema e si crepa, si strappa ed esce l'inferno,
   dal fuoco una spada rossa si materializza dalla punta, vola girando, passa sotto gli occhi e il taglio diventa una
   bocca che urla «ARGH»; la bocca si allarga in uno squarcio frastagliato su un'altra dimensione (blu elettrico e viola,
   contro il fuoco che resta in basso) e dentro c'è il comando da incollare in Claude Code.
   Tutto è guidato dallo scorrimento e reversibile. Il colpo di spada è a tempo: parte oltre la soglia e, quando si
   risale prima del finale, si riavvolge. Dopo il finale, risalendo, la scena non torna indietro: il ritorno è un'altra
   scena (occhi, una bocca che ride, «HA» che volano, fuoco dietro, frasi nuove) e il fuoco si raffredda nella cartella.
   Stesso linguaggio ASCII di RocciaKarats.com e RocciaTech.com: rampa, celle, fronte bianco, sfarfallio.
   Una sola tela, disegnata solo con la sezione in vista e con la scheda grafica (WebGL): tutta la griglia di caratteri
   è una texture e un quadro è una sola chiamata, qualunque sia il numero di celle. Senza WebGL, un drawImage per cella
   da un atlante disegnato una volta. */
(function () {
  'use strict';
  const scena = document.getElementById('mcp');
  if (!scena) return;
  const palco = scena.querySelector('.mcp-palco');
  let tela = scena.querySelector('.mcp-tela');
  let gl = null, cx = null;
  const aura = scena.querySelector('.mcp-aura');
  const varco = scena.querySelector('.mcp-varco');
  const taglioEl = scena.querySelector('.mcp-taglio');
  const lampoEl = scena.querySelector('.mcp-lampo');
  const fine = scena.querySelector('.mcp-fine');
  const cartella = scena.querySelector('.mcp-cartella');
  const titoloEl = scena.querySelector('#mcp-titolo');
  const fermo = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- segni, colori, tempi
  const RAMPA = ' .·:-=+*1R#E%0@';                          // dal vuoto al pieno, la stessa di Karats
  const NOME = 'rocciamusic-mcp', APRI = 'apri su github ↗';
  const PIENI = new Set(['█']);                              // disegnato largo quanto la cella
  const SEGNI = [...new Set([...RAMPA, ...NOME, ...APRI, ...'/\\|_█'])];
  const IDX = new Map(SEGNI.map((c, i) => [c, i]));
  const g = (c) => IDX.get(c) || 0;

  const COLORI = ['#FFFFFF', '#FF1E1E', '#8E0B0B', '#FF6A1A', '#FFD23F', '#FFB4A8', '#74C4F6', '#C2E8FF', '#2F7FC6', '#3D7BFF', '#A26BFF'];
  const BIANCO = 0, ROSSO = 1, ROSSO_SCURO = 2, ARANCIO = 3, GIALLO = 4, ROSA = 5, BLU = 6, BLU_HI = 7, BLU_SCURO = 8, ELETTRICO = 9, VIOLA = 10;

  // in "schermi di scorrimento": 0 = la sezione entra dal basso, 1 = il palco si ferma, 4 = la sezione se ne va
  const T = {
    scan: [0.6, 1.06], nome: [0.98, 1.14], frase1: [1.04, 1.38], frase2: [1.3, 1.7],
    occhi: [1.62, 2.2], trema: [1.9, 2.86], crepe: [2.2, 2.86],
    apre: [2.84, 3.1], fuoco: [2.8, 3.28], brucia: [2.96, 3.3], via: [2.9, 3.1],
    spada: [3.06, 3.42], colpo: 3.5,
  };
  const FI = -0.2;                                           // inclinazione del taglio (radianti): quasi una bocca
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
  // segno, colore e opacità di ogni cella stanno in un solo blocco, una riga di celle dopo l'altra: la scheda grafica
  // lo legge così com'è, come una texture alta tre griglie
  let ultimoDisegno = -1e9;
  let celle = new Uint8Array(0), G = celle, K = celle, A = new Uint8ClampedArray(0), calore = new Uint8Array(0);
  const CALDO = 36, MAX_CELLE = 12000;
  let atlante = null, aw = 0, ah = 0, colX = new Int32Array(0), rigaY = new Int32Array(0);
  // ogni colore in LIVELLI trasparenze già nell'atlante: il disegno è solo un drawImage per cella, mai un cambio di globalAlpha
  const LIVELLI = 12, LIV = new Uint8Array(256);
  for (let a = 0; a < 256; a++) LIV[a] = clamp(Math.round(a / 255 * LIVELLI) - 1, 0, LIVELLI - 1);
  // il file
  let FW = 0, FH = 0, fx0 = 0, fy0 = 0, fApre = 0, sopra = false;
  let fG, fK, fA, fMask, fBordo, fDavanti, vG, vK, vA;
  let crepe = [], geo = null;
  const scintille = [];
  const scuoti = [0, 0];
  let fuocoVivo = false;
  let verso = 0, seme = 2463534242;                                             // il colpo: 1 avanza, -1 si riavvolge

  // ---------- WebGL: un triangolo copre la tela; ogni pixel trova la sua cella, legge segno, colore e opacità e prende
  // il pixel del segno dall'atlante. Le celle e i loro bordi sono quelli del disegno 2D, pixel per pixel.
  let prog = null, texGriglia = null, texAtlante = null, U = null;
  const FS = `precision highp float;
uniform sampler2D griglia,segni;uniform vec2 cella,passo,dim,atl;uniform float alto;
void main(){
  vec2 p=vec2(gl_FragCoord.x,alto-gl_FragCoord.y),c=floor(p/cella);
  gl_FragColor=vec4(0.);
  if(c.x>=dim.x||c.y>=dim.y)return;
  float x=(c.x+.5)/dim.x,y=(c.y+.5)/(3.*dim.y),terzo=1./3.;
  float s=floor(texture2D(griglia,vec2(x,y)).r*255.+.5),a=texture2D(griglia,vec2(x,y+2.*terzo)).r;
  if(s<.5||a<2.5/255.)return;
  float k=floor(texture2D(griglia,vec2(x,y+terzo)).r*255.+.5);
  vec2 l=floor(p)-floor(c*cella+.5);
  gl_FragColor=texture2D(segni,(vec2(s,k)*passo+l+.5)/atl)*a;
}`;
  const iniziaGL = () => {
    const shader = (tipo, testo) => { const sh = gl.createShader(tipo); gl.shaderSource(sh, testo); gl.compileShader(sh); return sh; };
    const pr = gl.createProgram();
    gl.attachShader(pr, shader(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    U = {};
    ['griglia', 'segni', 'cella', 'passo', 'dim', 'atl', 'alto'].forEach((k) => { U[k] = gl.getUniformLocation(pr, k); });
    gl.uniform1i(U.griglia, 0); gl.uniform1i(U.segni, 1);
    const texture = (unita) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unita); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    texAtlante = texture(1); texGriglia = texture(0);         // la griglia resta sull'unità 0, quella attiva
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.BLEND);                                    // ogni pixel è scritto a ogni quadro: niente da fondere
    prog = pr;
    return true;
  };
  const misuraGL = () => {
    if (!prog) return;
    gl.viewport(0, 0, tela.width, tela.height);
    gl.bindTexture(gl.TEXTURE_2D, texGriglia);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, col, rig * 3, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, celle);
    gl.uniform2f(U.cella, cw * dpr, ch * dpr); gl.uniform2f(U.dim, col, rig); gl.uniform1f(U.alto, tela.height);
  };
  // una tela che ha già un contesto non ne dà un altro: per cambiare strada serve una tela nuova, uguale
  const cambiaTela = () => { const nuova = tela.cloneNode(false); tela.replaceWith(nuova); tela = nuova; };
  const prendiContesto = (webgl) => {                        // WebGL se c'è e compila, altrimenti 2D
    gl = webgl ? tela.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }) : null;
    if (gl && iniziaGL()) { ascoltaGL(tela); return; }
    if (gl) cambiaTela();
    gl = null; prog = null; cx = tela.getContext('2d');
  };
  // il telefono può togliere la scheda grafica alla pagina (memoria, app in pausa). Se non la ridà in fretta, la scena
  // passa a una tela nuova invece di restare ferma sull'ultimo quadro; dopo due perdite, alla tela 2D
  let perdite = 0, attesa = 0;
  const rinasci = () => {
    if (document.hidden) { attesa = setTimeout(rinasci, 1000); return; }
    cambiaTela(); prendiContesto(perdite < 3);
    if (W) { misura(true); ultimoDisegno = -1e9; }
  };
  const ascoltaGL = (questa) => {
    questa.addEventListener('webglcontextlost', (e) => {
      if (questa !== tela) return;
      e.preventDefault(); prog = null; perdite++;
      clearTimeout(attesa); attesa = setTimeout(rinasci, 1500);
    });
    questa.addEventListener('webglcontextrestored', () => {
      if (questa !== tela) return;
      clearTimeout(attesa);
      if (!iniziaGL()) { rinasci(); return; }
      if (W) { costruisciAtlante(); misuraGL(); ultimoDisegno = -1e9; disegna(); }
    });
  };
  prendiContesto(true);

  // ---------- atlante: ogni segno in ogni colore, disegnato una volta
  // le tele di lavoro sono sempre le stesse: su iPhone la memoria di una tela buttata torna tardi, e rifarle a ogni
  // misura la esaurisce
  const lavagnaAtlante = document.createElement('canvas');
  const costruisciAtlante = () => {
    aw = Math.ceil(cw * dpr); ah = Math.ceil(ch * dpr);
    const base = lavagnaAtlante;
    base.width = aw * SEGNI.length; base.height = ah * COLORI.length;
    const c = base.getContext('2d');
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
    if (gl) {                                                // alla scheda grafica basta un colore per riga: l'opacità la moltiplica lei
      if (!prog) return;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texAtlante);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, base);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(U.passo, aw, ah); gl.uniform2f(U.atl, base.width, base.height);
      return;
    }
    const a = atlante || document.createElement('canvas');
    a.width = base.width; a.height = ah * COLORI.length * LIVELLI;
    const d = a.getContext('2d');
    d.clearRect(0, 0, a.width, a.height);
    for (let k = 0; k < COLORI.length; k++) for (let lv = 0; lv < LIVELLI; lv++) {
      d.globalAlpha = (lv + 1) / LIVELLI;
      d.drawImage(base, 0, k * ah, base.width, ah, 0, (k * LIVELLI + lv) * ah, base.width, ah);
    }
    d.globalAlpha = 1;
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
    // il finale: il taglio passa dove avrebbe la bocca, sotto gli occhi; lì si apre lo squarcio con dentro il comando
    geo.cx = W / 2; geo.cy = clamp(geo.ey + eh * 2.7, H * 0.46, H * 0.64);
    geo.L0 = Math.min(H * 0.64, 760); geo.Lf = geo.L0 * 0.86;
    geo.a1 = W * 0.34; geo.a2 = -(W / 2 + geo.Lf * 0.75);
    geo.tI = 0.55 + 0.17 * geo.a1 / (geo.a1 - geo.a2);       // quando la spada passa sotto gli occhi
    geo.apri = Math.max(H * 0.2, 150); geo.lungo = Math.max(W * 0.62, H * 0.45);
    if (scena.classList.contains('mcp--vivo')) {
      taglioEl.style.top = `${geo.cy}px`;
      geo.lw = taglioEl.offsetWidth || Math.max(innerWidth, innerHeight) * 1.7;
      Object.assign(varco.style, { top: `${geo.cy}px`, width: `${geo.lungo * 2}px`, height: `${geo.apri * 2.6}px`, transform: `translate(-50%,-50%) rotate(${FI}rad)` });
      fine.style.top = `${geo.cy}px`;
      lampoEl.style.background = `radial-gradient(circle at 50% ${(geo.cy / H * 100).toFixed(1)}%,#fff,rgba(255,60,40,.85) 34%,rgba(110,0,0,.5))`;
    }
    // il collegamento al GitHub sta esattamente sopra la cartella e il suo nome
    if (cartella) Object.assign(cartella.style, { display: 'block', left: `${tela.offsetLeft + fx0 * cw}px`, top: `${tela.offsetTop + (fy0 - 1) * ch}px`, width: `${FW * cw}px`, height: `${(FH + 3.5) * ch}px` });
  };

  const misura = (forza = false) => {
    const w = tela.clientWidth, h = tela.clientHeight;
    if (!w || !h) return false;
    // sugli schermi grandi i caratteri crescono, così le celle restano al più MAX_CELLE (il fuoco e le forme si
    // calcolano cella per cella), e la tela non supera i 9 milioni di pixel
    const d = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(9e6 / (w * h))));
    if (!forza && w === W && h === H && d === dpr) return true;   // niente è cambiato: griglia e fuoco restano come sono
    W = w; H = h; dpr = d;
    fs = Math.max(W < 560 ? 9 : W < 1000 ? 10 : 11.5, Math.sqrt(W * H / (0.75 * MAX_CELLE)));
    col = Math.max(24, Math.floor(W / (fs * 0.75))); cw = W / col;
    rig = Math.max(24, Math.floor(H / fs)); ch = H / rig;
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
    n = col * rig;
    celle = new Uint8Array(n * 3);
    G = celle.subarray(0, n); K = celle.subarray(n, 2 * n); A = new Uint8ClampedArray(celle.buffer, 2 * n, n); calore = new Uint8Array(n);
    fuocoVivo = false; scintille.length = 0;
    colX = new Int32Array(col); rigaY = new Int32Array(rig);
    for (let q = 0; q < col; q++) colX[q] = Math.round(q * cw * dpr);
    for (let r = 0; r < rig; r++) rigaY[r] = Math.round(r * ch * dpr);
    costruisciAtlante();
    if (gl) misuraGL();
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

  const spada = (px, py, L, ang, alfa, tick, rivela = 2, ardore = 0) => {   // rivela: da 0 a 1 si fa dalla punta al pomo; ardore: la lama diventa bianca
    const ca = Math.cos(ang), sa = Math.sin(ang), R = L * 0.9;
    const q0 = Math.max(0, Math.floor((px - R) / cw)), q1 = Math.min(col - 1, Math.ceil((px + R) / cw));
    const r0 = Math.max(0, Math.floor((py - R) / ch)), r1 = Math.min(rig - 1, Math.ceil((py + R) / ch));
    const bordo = cw * 1.05 / L, soglia = 1 - rivela * 1.06;
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
      const dx = (q + 0.5) * cw - px, dy = (r + 0.5) * ch - py;
      const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      const tt = 0.14 - ly / L, ax = Math.abs(lx) / L;     // tt: 0 pomo, 1 punta
      const alone = (1.3 + ardore) * cw / L;
      if (tt < -alone || tt > 1 + alone || tt < soglia) continue;
      let s = 0, k = ROSSO, a = 255;
      if (tt < 0.05) { if (ax / 0.044 + Math.abs(tt - 0.025) / 0.025 < 1) { s = 14; k = ROSSO; } }
      else if (tt < 0.215) { if (ax < 0.027) { s = ((tt * L / ch + lx / cw) | 0) % 2 ? 10 : 5; k = ROSSO_SCURO; } }
      else if (tt < 0.25) { if (ax < 0.2) { s = ax > 0.18 ? 14 : 13; k = ROSSO; } }
      else if (ax > 0.15 && ax < 0.205 && tt < 0.25 + (ax - 0.15) * 2.2) { s = 13; k = ROSSO; }   // le corna della guardia
      else {
        const hw = tt < 0.86 ? 0.05 : 0.05 * (1 - tt) / 0.14;
        if (ax < hw) {
          const h = hash(q * 7 + r, tick);
          if (hw - ax < bordo) { s = 14; k = ardore > 0.5 ? BIANCO : ROSA; }
          else if (ax < hw * 0.22) { s = g('|'); k = ardore > 0.5 ? GIALLO : ROSSO_SCURO; }
          else { s = [10, 12, 13, 11][(h * 4) | 0]; k = h < ardore * 0.7 ? BIANCO : h < ardore ? GIALLO : ROSSO; }
        }
      }
      if (s && tt < soglia + 0.035) { s = 11 + ((hash(q, r + tick) * 4) | 0); k = hash(r, q + tick) < 0.5 ? BIANCO : GIALLO; }   // il fronte che la materializza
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

  // lo squarcio: una lente lungo il taglio. Prima è una bocca (denti, gola rossa), poi uno strappo frastagliato
  // su un'altra dimensione: blu elettrico e viola, stelle che corrono verso i bordi. Niente fuoco, lì dentro.
  const strappo = (u, lato) => {                             // il bordo strappato: una spezzata a caso, diversa sopra e sotto
    const x = (u + 1) * 8 + lato * 0.37, k = Math.floor(x), f = x - k, a = hash(k, 40 + lato), b = hash(k + 1, 40 + lato);
    return a + (b - a) * f;
  };
  const squarcio = (open, half, denti, blu, t, tick) => {
    if (open < 1 || half < 4) return;
    const dX = Math.cos(FI), dY = Math.sin(FI), glow = ch * 3;
    const ex = Math.abs(dX) * half + Math.abs(dY) * (open * 1.3 + glow), ey = Math.abs(dY) * half + Math.abs(dX) * (open * 1.3 + glow);
    const q0 = Math.max(0, Math.floor((geo.cx - ex) / cw)), q1 = Math.min(col - 1, Math.ceil((geo.cx + ex) / cw));
    const r0 = Math.max(0, Math.floor((geo.cy - ey) / ch)), r1 = Math.min(rig - 1, Math.ceil((geo.cy + ey) / ch));
    const vola = t * 7, raggioMax = Math.max(half, open), lampo = Math.floor(t * 9);
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
      const px = (q + 0.5) * cw - geo.cx, py = (r + 0.5) * ch - geo.cy;
      const u = (px * dX + py * dY) / half; if (u <= -1 || u >= 1) continue;
      const v = -px * dY + py * dX, av = Math.abs(v), lato = v < 0 ? 0 : 1;
      const x2 = Math.sqrt(1 - u * u);
      let w = open * x2 * Math.sqrt(x2);                    // (1 - u²)^0.75
      if (blu > 0) w *= 1 + blu * ((strappo(u, lato) - 0.5) * 0.5 + 0.04 * Math.sin(t * 5 + u * 9 + lato * 2));
      if (av > w + glow) continue;
      const i = r * col + q;
      if (av > w) {                                          // fuori dal bordo: un filo nero che lo stacca dal fuoco, poi la luce che ne esce
        if (av - w < ch * 1.1) { G[i] = 0; continue; }
        const f = 1 - (av - w) / glow;
        if (blu > 0.3 && hash(q, r + tick) < 0.55 * f) { G[i] = 2 + ((hash(r, q + tick) * 3) | 0); K[i] = hash(q, r) < 0.5 ? ELETTRICO : VIOLA; A[i] = 255 * f * blu; }
        continue;
      }
      const dentro = w - av;
      if (dentro < ch * 0.95) {                              // il bordo vivo
        G[i] = 11 + ((hash(q, r + tick) * 4) | 0);
        K[i] = hash(q + 3, r + tick) < blu ? (hash(r, q + lampo) < 0.6 ? BIANCO : BLU_HI) : hash(r, q) < 0.3 ? BIANCO : ROSSO;
        A[i] = 255; continue;
      }
      if (denti > 0.02) {                                    // i denti: sopra pendono, sotto salgono
        const dente = 1 - Math.abs((((u + 1) * 3.6 + lato * 0.5) % 1) * 2 - 1);
        const lungo = w * 0.8 * denti * Math.min(1, dente * 1.25);
        if (dentro < ch * 0.6 + lungo) { G[i] = dentro > lungo ? g('@') : g('█'); K[i] = dentro > lungo * 0.75 ? ROSA : BIANCO; A[i] = 255 * Math.min(1, denti * 2); continue; }
      }
      if (hash(q * 3 + 1, r) >= blu) {                       // la gola: buia al centro, rossa verso il bordo
        const f = av / w;
        if (f < 0.35) { G[i] = 0; continue; }
        G[i] = 2 + Math.round(f * 7); K[i] = f > 0.75 ? ARANCIO : ROSSO_SCURO; A[i] = 120 + 120 * f; continue;
      }
      // l'altra dimensione. Vicino al bordo la luce entra: scariche elettriche e viola; al centro, buio per il comando
      if (dentro < ch * 3.4 && hash(q, r + lampo) < 0.95 - dentro / (ch * 3.6)) {
        G[i] = 4 + ((hash(r + lampo, q) * 8) | 0); K[i] = dentro < ch * 2 ? (hash(q, r + lampo) < 0.4 ? BLU_HI : ELETTRICO) : hash(r, q + lampo) < 0.6 ? VIOLA : ELETTRICO; A[i] = 255 - 40 * dentro / ch; continue;
      }
      const rad = Math.sqrt(px * px + py * py * 2.56), fr = Math.min(1, rad / raggioMax), th = Math.atan2(py, px);
      const settore = Math.floor((th + Math.PI) * 30 / Math.PI), z = rad / ch * 0.55 - vola * (0.6 + hash(settore, 7) * 0.8);
      if (fr > 0.2 && hash(settore, Math.floor(z)) < 0.1 + 0.14 * fr) {   // stelle in corsa
        const cx_ = Math.cos(th), cy_ = Math.sin(th);
        G[i] = g(Math.abs(cy_) < 0.4 ? '-' : Math.abs(cx_) < 0.4 ? '|' : cx_ * cy_ > 0 ? '\\' : '/');
        K[i] = fr > 0.7 ? BIANCO : fr > 0.45 ? BLU_HI : ELETTRICO; A[i] = 110 + 145 * fr; continue;
      }
      if (hash(q, r) < 0.03 + 0.05 * fr) { G[i] = hash(r, q) < 0.5 ? 2 : 6; K[i] = hash(q, r + 9) < 0.4 ? BLU_HI : VIOLA; A[i] = 100 + 150 * Math.abs(Math.sin(t * 3 + q * 1.7 + r)); continue; }
      if (fr > 0.5 && hash(q + tick, r) < 0.22) { G[i] = 1 + ((hash(r, q + tick) * 2) | 0); K[i] = hash(r, q) < 0.5 ? ELETTRICO : VIOLA; A[i] = 170 * fr; continue; }
      G[i] = 0;                                              // il vuoto
    }
  };

  // la spada nel colpo: sale girando due volte, poi parte di punta lungo il taglio, sotto gli occhi, e esce dallo schermo
  const statoSpada = (tau, t) => {
    const dX = Math.cos(FI), dY = Math.sin(FI), L0 = geo.L0, Lf = geo.Lf;
    const angT = Math.atan2(-dX, dY) + Math.PI * 4;           // la punta in avanti lungo il taglio, dopo due giri
    let x, y, L, ang, lungo = NaN;
    if (tau < 0.55) {
      const e = tau / 0.55, f = e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2;
      const x0 = W / 2, y0 = H * 0.62 + Math.sin(t * 1.6) * ch * 0.25 - 0.41 * L0;
      const x1 = geo.cx + dX * geo.a1, y1 = geo.cy + dY * geo.a1, kx = W * 0.62, ky = H * 0.04;
      x = (1 - f) * (1 - f) * x0 + 2 * f * (1 - f) * kx + f * f * x1;
      y = (1 - f) * (1 - f) * y0 + 2 * f * (1 - f) * ky + f * f * y1;
      L = L0 + (Lf - L0) * f; ang = angT * f;
    } else {
      const e = clamp((tau - 0.55) / 0.17);
      lungo = geo.a1 + (geo.a2 - geo.a1) * e;
      x = geo.cx + dX * lungo; y = geo.cy + dY * lungo; L = Lf; ang = angT;
    }
    const d = 0.41 * L;
    return { px: x - d * Math.sin(ang), py: y + d * Math.cos(ang), L, ang, lungo };
  };
  const fasiColpo = (tau) => ({
    apri: dolce(clamp((tau - 0.74) / 0.14)),                 // il taglio si apre: la bocca, per la prima volta
    passa: dolce(clamp((tau - 1.05) / 0.85)),                // la bocca diventa lo squarcio
    urlo: clamp((tau - 0.76) / 0.06) * (1 - clamp((tau - 1.15) / 0.25)),
  });

  const componi = (p, t, tau, tick) => {
    G.fill(0);
    disegnaFuoco();
    const c = tau > 0 ? fasiColpo(tau) : null;
    if (c && c.apri > 0) {                                   // la bocca che urla, poi l'altra dimensione
      const mw = geo.dx + geo.ew * 0.85, urla = c.urlo * (1 - c.passa);
      const open = (geo.eh * 1.45 * c.apri * (1 + 0.1 * Math.sin(t * 38) * urla)) * (1 - c.passa) + geo.apri * c.passa;
      squarcio(open, mw * 1.15 + (geo.lungo - mw * 1.15) * c.passa, c.apri * (1 - clamp(c.passa / 0.4)), clamp((c.passa - 0.05) / 0.45), t, tick);
    }
    if (p.occhi > 0) {
      let ap = p.occhi * batti(t, 4.6, 0), pu = (1 - p.trema) * 0.28 * Math.sin(t * 0.9), ox = 0;
      if (tau > 0) {
        if (tau >= geo.tI && tau < geo.tI + 0.1) ap = 0.12;   // il colpo li prende: si chiudono di scatto
        else if (tau >= geo.tI + 0.1) {                      // poi sbarrati mentre urla, finché lo squarcio non li inghiotte
          ap = 1.05 * (1 - clamp((tau - 1.2) / 0.4)); pu = 0;
          ox = (hash(tick, 5) - 0.5) * cw * 2 * (c ? c.urlo : 0);
        }
      }
      if (ap > 0.02) {
        occhio(geo.ex - geo.dx + ox, geo.ey, geo.ew, geo.eh, -1, ap, pu, 1);
        occhio(geo.ex + geo.dx + ox, geo.ey, geo.ew, geo.eh, 1, ap, pu, 1);
      }
    }
    if (c && c.urlo > 0.01) {                                // «ARGH», sopra gli occhi, che trema
      const jx = (hash(tick, 11) - 0.5) * cw * 4 * c.urlo, jy = (hash(tick, 12) - 0.5) * ch * 1.6 * c.urlo;
      const k = tick % 4 ? ROSSO : BIANCO;                   // tutta la parola dello stesso colore, che lampeggia: si legge
      disegnaParola(argh, W / 2 + jx, geo.ey - geo.eh * 1.4 - argh.h * ch * 0.5 + jy, c.urlo, (q, r, a, forza) =>
        metti(q, r, a > 0.7 ? 14 : a > 0.45 ? 13 : 12, k, 255 * forza * (0.6 + 0.4 * a)));
    }
    if (p.scan > 0 && tau < 0) disegnaFile(p, t, tick);
    if (p.spada > 0 && tau < 0) {                            // sospesa: si fa dalla punta al pomo
      const L = geo.L0, py = H * 0.62 + (1 - p.spada) * H * 0.05 + Math.sin(t * 1.6) * ch * 0.25;
      spada(W / 2, py, L, Math.sin(t * 1.1) * 0.03, 1, tick, p.spada);
    } else if (tau > 0 && tau < 0.78) {                      // in volo, con le scie
      for (let k = 3; k >= 1; k--) {
        const tk = tau - k * 0.028; if (tk <= 0) continue;
        const st = statoSpada(tk, t); spada(st.px, st.py, st.L, st.ang, [0, 0.45, 0.28, 0.14][k], tick, 2, clamp((tk - 0.3) / 0.2));
      }
      if (tau < 0.74) { const st = statoSpada(tau, t); spada(st.px, st.py, st.L, st.ang, 1, tick, 2, clamp((tau - 0.38) / 0.17)); }
    }
    disegnaScintille();
  };


  // ---------- il ritorno: risalendo dopo il finale la scena non si riavvolge, il King ride
  const sale = (s, a, b) => clamp((a - s) / (a - b));       // 0 sopra a, 1 sotto b: cresce risalendo
  const fasiRitorno = (s) => ({
    cta: tra(s, [3.2, 3.5]),
    occhi: sale(s, 3.45, 3.2) * (1 - sale(s, 1.5, 1.25)),
    risata: sale(s, 3.3, 3.0) * (1 - sale(s, 2.3, 2.0)),
    mani: sale(s, 3.28, 2.98) * (1 - sale(s, 2.35, 2.05)),
    corna: sale(s, 3.22, 2.9) * (1 - sale(s, 2.3, 2.0)),
    fuoco: sale(s, 3.35, 3.0) * (1 - sale(s, 2.2, 1.75)),
    f1: sale(s, 3.15, 2.85), f2: sale(s, 2.95, 2.65), via: sale(s, 1.65, 1.35),
    forma: sale(s, 2.15, 1.55),
  });

  // parole grandi in caratteri («HA», «ARGH»): disegnate una volta in Anton, allargate, poi lette cella per cella
  const lavagnaParole = document.createElement('canvas'), penna = lavagnaParole.getContext('2d', { willReadFrequently: true });
  const parola = (testo, righe, massimo, largo = 1.35) => {
    const c = lavagnaParole, x = penna;
    x.setTransform(1, 0, 0, 1, 0, 0);
    const famiglia = 'Anton, Impact, "Arial Narrow", sans-serif', lettere = [...testo];
    x.font = `400 100px ${famiglia}`;
    const su = x.measureText(testo).actualBoundingBoxAscent || 72;    // la scritta riempie le righe, qualunque font arrivi
    let h = righe, font = '', pos = [], w = 4;
    for (let giro = 0; giro < 2; giro++) {
      font = `400 ${Math.round(100 * h * ch * 0.94 / su)}px ${famiglia}`; x.font = font;
      pos = []; let p = cw * 0.5;
      for (const l of lettere) { pos.push(p); p += x.measureText(l).width * largo + cw * 1.3; }   // lettere larghe e staccate: i buchi restano aperti
      w = Math.max(4, Math.ceil((p - cw * 1.3) / cw) + 1);
      if (w * cw <= massimo || giro) break;
      h = Math.max(6, Math.floor(h * massimo / (w * cw)));    // non ci sta: più bassa
    }
    c.width = w; c.height = h;
    x.setTransform(largo / cw, 0, 0, 1 / ch, 0, 0); x.font = font; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    lettere.forEach((l, k) => x.fillText(l, pos[k] / largo, h * ch * 0.97));
    const d = x.getImageData(0, 0, w, h).data, mask = [], alone = [];
    const pieno = (q, r) => q >= 0 && r >= 0 && q < w && r < h && d[(r * w + q) * 4 + 3] > 120;
    for (let r = -1; r <= h; r++) for (let q = -1; q <= w; q++) {
      if (pieno(q, r)) mask.push(q, r, d[(r * w + q) * 4 + 3] / 255);
      else if (pieno(q - 1, r) || pieno(q + 1, r) || pieno(q, r - 1) || pieno(q, r + 1)) alone.push(q, r);   // il bordo nero
    }
    return { mask, alone, w, h };
  };
  const disegnaParola = (pw, x, y, forza, tinta) => {        // x, y: il centro, in pixel
    const q0 = Math.round(x / cw - pw.w / 2), r0 = Math.round(y / ch - pw.h / 2);
    if (forza > 0.45) for (let m = 0; m < pw.alone.length; m += 2) {   // il bordo nero la stacca dal fuoco
      const q = q0 + pw.alone[m], r = r0 + pw.alone[m + 1];
      if (q >= 0 && r >= 0 && q < col && r < rig) G[r * col + q] = 0;
    }
    for (let m = 0; m < pw.mask.length; m += 3) tinta(q0 + pw.mask[m], r0 + pw.mask[m + 1], pw.mask[m + 2], forza);
  };
  let ha = { mask: [], alone: [], w: 4, h: 9 }, argh = ha, haW = 4, haH = 9;
  const costruisciRisata = () => {
    ha = parola('HA', clamp(Math.round(rig * 0.1), 9, 11), W * 0.45);   // mai sotto le 9 righe: sotto, le lettere si impastano
    argh = parola('ARGH', clamp(Math.round(rig * 0.17), 12, 18), W * 0.92, 1.7);
    haW = ha.w; haH = ha.h;
  };
  const risate = [];
  const ride = (x, y, vx, vy) => { if (risate.length < 8) risate.push({ x, y, vx, vy, v: 1.3, m: 1.3, k: Math.random() < 0.5 ? ROSSO : ARANCIO }); };

  // tubi: tratti spessi che si assottigliano, riempiti a caratteri (dita, artigli, corna); pts = x, y, raggio in pixel
  let luceX = 0, luceY = -1, tuboBox = new Float32Array(64);                               // da dove arriva la luce sui tubi
  const tubo = (pts, tinta, piu = 0) => {                   // piu: allarga il tratto (per l'alone nero)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < pts.length; k += 3) {
      const r = pts[k + 2] + cw + piu;
      if (pts[k] - r < x0) x0 = pts[k] - r;
      if (pts[k] + r > x1) x1 = pts[k] + r;
      if (pts[k + 1] - r < y0) y0 = pts[k + 1] - r;
      if (pts[k + 1] + r > y1) y1 = pts[k + 1] + r;
    }
    const q0 = Math.max(0, Math.floor(x0 / cw)), q1 = Math.min(col - 1, Math.floor(x1 / cw));
    const r0 = Math.max(0, Math.floor(y0 / ch)), r1 = Math.min(rig - 1, Math.floor(y1 / ch));
    const ns = pts.length / 3 - 1, minimo = cw * 0.5;
    const sx0 = tuboBox.length < ns * 4 ? (tuboBox = new Float32Array(ns * 4 + 64)) : tuboBox;   // il riquadro di ogni tratto
    for (let k = 0, j = 0; k < ns; k++, j += 3) {
      const rr = Math.max(minimo, pts[j + 2], pts[j + 5]) + piu;
      sx0[k * 4] = Math.min(pts[j], pts[j + 3]) - rr; sx0[k * 4 + 1] = Math.max(pts[j], pts[j + 3]) + rr;
      sx0[k * 4 + 2] = Math.min(pts[j + 1], pts[j + 4]) - rr; sx0[k * 4 + 3] = Math.max(pts[j + 1], pts[j + 4]) + rr;
    }
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
      const px = (q + 0.5) * cw, py = (r + 0.5) * ch;
      let best = 0, lungo = 0, lux = 0;
      for (let k = 0, j = 0; k < ns; k++, j += 3) {
        if (px < sx0[k * 4] || px > sx0[k * 4 + 1] || py < sx0[k * 4 + 2] || py > sx0[k * 4 + 3]) continue;
        const ax = pts[j], ay = pts[j + 1], vx = pts[j + 3] - ax, vy = pts[j + 4] - ay;
        const u = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1));
        const rr = Math.max(minimo, pts[j + 2] + (pts[j + 5] - pts[j + 2]) * u) + piu;
        const ddx = px - ax - vx * u, ddy = py - ay - vy * u, f = 1 - Math.sqrt(ddx * ddx + ddy * ddy) / rr;
        if (f > best) { best = f; lungo = (k + u) / ns; lux = (ddx * luceX + ddy * luceY) / rr; }
      }
      if (best > 0) tinta(lungo, best, r * col + q, q, r, lux);
    }
  };

  // le mani: in primo piano, in basso, escono dal fuoco; solo le dita ad artiglio, che sbattono per terra
  const DITA = [   // nocca (x verso fuori), altezza, dove cade l'artiglio, pendenza, spessore: in unità della mano
    [-0.66, 0.5, -0.3, 0.14, 0.1],                           // il pollice, verso il centro
    [-0.31, 0.84, 0.22, 0.06, 0.112],
    [0.03, 0.97, 0.3, 0, 0.118],
    [0.37, 0.86, 0.36, -0.06, 0.11],
    [0.69, 0.64, 0.4, -0.12, 0.095],
  ];
  let alfaMano = 1, tickMano = 0;
  const buca = (lungo, f, i, q, r) => { if (sfuma(r) > 0.6) G[i] = 0; };   // l'alone nero che stacca le dita dal fuoco, non sul fondo
  const sfuma = (r) => clamp((H - (r + 0.5) * ch) / (ch * 3));   // verso il fondo le dita si perdono nel fuoco
  const dito = (lungo, f, i, q, r, lux) => {
    const a = 255 * alfaMano * sfuma(r); if (a < 3) return;
    if (f < 0.2) { G[i] = 11 + ((hash(q, r + tickMano) * 4) | 0); K[i] = ROSSO; A[i] = a; return; }          // bordo vivo che sfarfalla
    if (f > 0.3 && Math.abs(lungo - 0.67) < 0.035) { G[i] = g('='); K[i] = ROSSO; A[i] = a; return; }   // la piega della nocca
    if (lux > 0.25 && f < 0.7) { G[i] = 13; K[i] = ROSSO; A[i] = a; }                       // il lato in luce
    else if (lux < -0.3) { G[i] = 12; K[i] = ROSSO_SCURO; A[i] = a * 0.75; }               // il lato in ombra
    else { G[i] = 10; K[i] = ROSSO_SCURO; A[i] = a * 0.95; }
  };
  const unghia = (lungo, f, i, q, r, lux) => {
    const a = 255 * alfaMano * sfuma(r); if (a < 3) return;
    if (f < 0.22) { G[i] = 12; K[i] = ROSA; }
    else { const luce = lux > 0.1 || lungo > 0.82; G[i] = luce ? 14 : 13; K[i] = luce ? BIANCO : ROSA; }
    A[i] = a;
  };
  const alzata = (ph) => (ph < 0.5 ? dolce(ph / 0.5) : ph < 0.86 ? 1 : 1 - ((ph - 0.86) / 0.14) ** 2);
  const posaMano = (lato, t, rp) => {                        // la sinistra sbatte sulle risate pari, la destra sulle dispari
    const U = Math.min(W * 0.34, H * 0.34), V = Math.min(H * 0.3, U * 1.45);   // largo e alto: sul telefono le dita si allungano
    const ph = (t * 1.2 + (lato > 0 ? 0.5 : 0)) % 1;
    const x = W / 2 + lato * Math.min(W * 0.29, W / 2 - 0.45 * U);
    const y = H - ch * 2.6 - alzata(ph) * V * 0.3 + (1 - rp.mani) * V * 1.4;   // dove gli artigli toccano terra
    return { x, y, U, V, ph };
  };
  const unghie = [];                                         // le punte, per le crepe dell'urto
  const mano = (m, dy, lato, alfa, tick, alone) => {
    alfaMano = alfa; tickMano = tick; luceX = -lato * 0.55; luceY = -0.83;   // luce dall'alto, dal lato del viso
    const { x: hx, U, V } = m, gy = m.y + dy, X = (x) => hx + x * U * lato, Y = (y) => gy - y * V;
    const corpi = [], punte = [];
    unghie.length = 0;
    for (const [ox, hk, rx, pende, sp] of DITA) {
      const r = sp * U;
      corpi.push([X(ox - pende), Y(-0.9), r, X(ox - pende * 0.4), Y(hk * 0.55), r * 0.95, X(ox), Y(hk), r * 0.88, X(ox + rx * 0.5), Y(hk * 0.92), r * 0.75]);
      punte.push([X(ox + rx * 0.45), Y(hk * 0.92), r * 0.7, X(ox + rx * 0.9), Y(hk * 0.55), r * 0.5, X(ox + rx * 1.02), Y(-0.01), 0]);   // l'uncino
      unghie.push(X(ox + rx * 1.02), Y(0));
    }
    if (alone) { for (const p of corpi) tubo(p, buca, cw * 0.9); for (const p of punte) tubo(p, buca, cw * 0.7); }
    for (const p of corpi) tubo(p, dito);
    for (const p of punte) tubo(p, unghia);                  // gli artigli davanti alle dita
    luceX = 0; luceY = -1;
  };
  const urti = [{ t: -9 }, { t: -9 }];
  let tUrto = -9;

  // le corna: escono dall'ombra sopra gli occhi e salgono dietro al titolo
  const misuraCorna = () => {
    const tr = titoloEl ? titoloEl.getBoundingClientRect() : null, pr = palco.getBoundingClientRect();
    const base = geo.ey - geo.eh * 1.1;
    geo.cornaY = tr && tr.height ? Math.min(tr.top - pr.top + tr.height * 0.05, base - geo.ew * 1.2) : base - geo.ew * 2;
  };
  const corno = (lato, c, dy, tick) => {
    const bx = geo.ex + lato * geo.dx * 0.72, by = geo.ey - geo.eh * 1.25 + dy, largo = W / 2 - geo.ew * 0.3;
    const alto = Math.min(by - geo.cornaY, geo.ew * 3.3), giu = (1 - c) * alto * 0.7;
    const kx = geo.ex + lato * Math.min(geo.dx * 2.2, largo), ky = by - alto * 0.42, tx = geo.ex + lato * Math.min(geo.dx * 1.6, largo - geo.ew * 0.2), ty = by - alto;
    const pts = [], rb = geo.ew * 0.48;
    for (let k = 0; k <= 12; k++) {
      const u = k / 12, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u;
      pts.push(a * bx + b * kx + d * tx, a * by + b * ky + d * ty + giu, rb * Math.pow(1 - u, 0.85));
    }
    tubo(pts, (lungo, f, i) => { if (lungo > 0.3 && c > 0.5) G[i] = 0; }, cw * 0.9);
    tubo(pts, (lungo, f, i, q, r) => {
      const ombra = clamp(lungo / 0.26) * c;                 // la base sfuma nel buio
      if (ombra <= 0.02) return;
      let sg, k, a;
      if ((lungo * 9) % 1 < 0.2 && lungo < 0.86 && f > 0.2) { sg = g('='); k = ROSSO; a = 230; }   // gli anelli
      else if (f < 0.32) { sg = 11 + ((hash(q, r + tick) * 4) | 0); k = lungo > 0.8 ? ROSA : ROSSO; a = 255; }
      else { sg = f > 0.6 ? 10 : 12; k = lungo > 0.8 ? ROSSO : ROSSO_SCURO; a = 240; }
      G[i] = sg; K[i] = k; A[i] = a * ombra;
    });
  };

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
    if (rp.cta > 0.01) squarcio(geo.apri * dolce(rp.cta), geo.lungo * (0.35 + 0.65 * dolce(rp.cta)), 0, 1, t, tick);   // lo squarcio si richiude
    for (const e of risate) {                                // le «HA» stanno dietro al viso
      const f = e.v / e.m, sx = ((hash(tick, e.m * 97) * 3) | 0) - 1, k = f > 0.8 ? GIALLO : e.k;
      disegnaParola(ha, e.x + sx * cw, e.y, Math.min(1, f * 1.6), (q, r, a, forza) => metti(q, r, a > 0.7 ? 14 : a > 0.45 ? 13 : 12, k, 255 * forza * (0.55 + 0.45 * a)));
    }
    const ridi = rp.risata * battito;
    if (rp.corna > 0.01) { const dy = -ridi * ch * 0.6; corno(-1, rp.corna, dy, tick); corno(1, rp.corna, dy, tick); }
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
    if (rp.mani > 0.01) for (const lato of [-1, 1]) {      // le mani, davanti a tutto
      const m = posaMano(lato, t, rp), alfa = clamp(rp.mani * 1.5), lift = m.V * 0.3;
      if (m.ph > 0.86) { mano(m, -lift * 0.7, lato, alfa * 0.14, tick, false); mano(m, -lift * 0.35, lato, alfa * 0.3, tick, false); }   // la scia mentre sbatte
      mano(m, 0, lato, alfa, tick, true);
      const u = urti[lato > 0 ? 1 : 0], e = (t - u.t) / 0.32;   // l'urto: raggi obliqui da ogni artiglio
      if (e >= 0 && e < 1) {
        const a = 255 * (1 - e), colore = e < 0.22 ? BIANCO : e < 0.5 ? GIALLO : ARANCIO;
        const L = u.U * (0.18 + 0.72 * dolce(Math.min(1, e * 1.8))), da = L * (0.12 + 0.72 * e), passo = Math.min(cw, ch) * 0.85;
        for (let p = 0; p < u.punte.length; p += 2) for (let j = 0; j < 3; j++) {   // tre raggi a ventaglio per artiglio, inclinati verso fuori
          const ang = (-90 + (j - 1) * 34 + (p / 2 - 2) * 9 * u.lato + (hash(p, j) - 0.5) * 16) * Math.PI / 180, dx = Math.cos(ang), dy = Math.sin(ang);
          const sg = g(Math.abs(dx) < 0.38 ? '|' : Math.abs(dy) < 0.38 ? '-' : dx * dy < 0 ? '/' : '\\');
          for (let d = da; d <= L * (j === 1 ? 1.3 : 1); d += passo) {
            const k = (d - da) / Math.max(1, L - da);        // la testa del raggio è più chiara della coda
            metti(Math.round((u.punte[p] + dx * d) / cw), Math.round((u.punte[p + 1] + dy * d) / ch), sg, k > 0.6 ? colore : e < 0.5 ? ARANCIO : ROSSO, a * (0.45 + 0.55 * k));
          }
        }
      }
    }
    disegnaScintille();
  };

  const disegna = () => {
    if (gl) {
      if (!prog || gl.isContextLost()) return;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, col, rig * 3, gl.LUMINANCE, gl.UNSIGNED_BYTE, celle);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    cx.clearRect(0, 0, tela.width, tela.height);
    const passo = LIVELLI * ah;
    for (let r = 0, i = 0; r < rig; r++) {
      const y = rigaY[r];
      for (let q = 0; q < col; q++, i++) {
        const sg = G[i]; if (!sg) continue;
        const a = A[i]; if (a < 3) continue;
        cx.drawImage(atlante, sg * aw, K[i] * passo + LIV[a] * ah, aw, ah, colX[q], y, aw, ah);
      }
    }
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
    const statico = (forza) => { if (!misura(forza === true)) return; componi(fasi(1.6), 0.3, -1, 0); disegna(); };
    new ResizeObserver(statico).observe(tela);
    document.fonts?.load('500 12px RocciaMono').then(() => statico(true), () => {});
    return;
  }

  // ---------- versione viva
  // la scena è alta quanto lo schermo, ma sui telefoni l'altezza resta ferma quando le barre del browser vanno e
  // vengono: nel browser di Instagram la pagina cambia altezza a ogni su e giù, e la scena si rifarebbe ogni volta.
  // Cambia solo se il telefono gira o lo spazio cambia davvero.
  const tocco = matchMedia('(hover: none) and (pointer: coarse)').matches;
  let bloccoW = 0, bloccoH = 0;
  const blocca = () => {
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight;
    if (!w || !h) return;
    if (tocco && w === bloccoW && Math.abs(h - bloccoH) < bloccoH * 0.25) return;
    bloccoW = w; bloccoH = h; scena.style.setProperty('--mcp-h', `${h}px`);
  };
  blocca();
  addEventListener('resize', blocca, { passive: true });
  scena.classList.add('mcp--vivo');
  fine.inert = true;
  let modo = 'andata', ultimaRisata = -1, intatta = false;
  // la tela si ridisegna al più 60 volte al secondo, anche sugli schermi a 120 Hz
  // (se l'orologio torna indietro si disegna lo stesso: la scena non resta mai ferma ad aspettare)
  const ridisegna = (adesso) => {
    const passato = adesso - ultimoDisegno;
    if (passato >= 0 && passato < 1000 / 60 - 3) return false;
    ultimoDisegno = adesso; return true;
  };
  let cartellaAttiva = true, vista = false, id = 0, ultimo = 0, accFuoco = 0, tScuoti = 0, colpoT = 0, sparato = false, apriPrima = 0, alto = 0, finale = false;

  const scossa = (ax, ay) => {                              // trema ma si ingrandisce quanto basta: i bordi neri non si vedono mai
    const x = (Math.random() * 2 - 1) * ax, y = (Math.random() * 2 - 1) * ay, k = 1 + (2 * Math.max(ax, ay) + 2) / Math.min(W, H);
    return `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${k.toFixed(4)})`;
  };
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
    while (accFuoco > 1 / 30) {
      accFuoco -= 1 / 30;
      const f = rp.fuoco, pieno = Math.max(0.14, 0.95 - 0.8 * f);
      if (s > 3) { const basso = Math.max(0.05, CALDO / (rig * 0.3) - 0.5); passoFuoco(0.92 - 0.2 * f, basso + (pieno - basso) * f, 0, false); }   // dal fuoco basso del finale
      else passoFuoco(f * 0.72, f > 0 ? pieno : 1.4, 0, false);
    }
    if (geo.cornaY === undefined) misuraCorna();
    const nr = Math.floor(t * 2.4);                          // a ogni risata sbatte una mano, a turno, e ne vola via un «HA»
    if (nr !== ultimaRisata) {
      ultimaRisata = nr;
      const lato = nr % 2 ? 1 : -1, m = posaMano(lato, t, rp);
      if (rp.mani > 0.5) {
        tUrto = t;
        urti[lato > 0 ? 1 : 0] = { t, x: m.x, y: m.y, U: m.U, V: m.V, lato, punte: DITA.flatMap(([ox, , rx]) => [m.x + (ox + rx * 1.02) * m.U * lato, m.y]) };
        for (const [ox, , rx] of DITA) {                     // scintille da ogni artiglio
          const px = m.x + (ox + rx * 1.02) * m.U * lato;
          for (let k = 0; k < 5; k++) scintilla(px, m.y - ch * 0.5, (Math.random() - 0.5) * 260, -(60 + Math.random() * 200), 0.3 + Math.random() * 0.5);
        }
        const r = Math.min(rig - 1, Math.round(m.y / ch));   // una fiammata lungo la terra colpita
        for (let q = Math.max(0, Math.floor((m.x - m.U * 0.9) / cw)); q <= Math.min(col - 1, Math.floor((m.x + m.U * 0.9) / cw)); q++) if (Math.random() < 0.7) calore[r * col + q] = CALDO;
        fuocoVivo = true;
      }
      if (rp.risata > 0.35) ride(clamp(m.x - lato * m.U * 0.1, haW * cw * 0.5, W - haW * cw * 0.5), m.y - m.V * 1.05 - haH * ch * 0.5, lato * (20 + Math.random() * 50), -(70 + Math.random() * 60));
    }
    if (rp.cta > 0.5 && Math.random() < dt * 5) scintilla(Math.random() * W, H + 4, (Math.random() - 0.5) * 16, -(20 + Math.random() * 40), 3 + Math.random() * 3);
    aggiornaScintille(dt);
    if (ridisegna(adesso)) { componiRitorno(rp, t, tick, battito); disegna(); }
    stile(aura, 'opacity', (Math.max(rp.fuoco * 0.75, rp.risata * 0.6, rp.occhi * 0.3) + 0.12 * rp.cta).toFixed(2));
    stile(taglioEl, 'opacity', '0');
    stile(varco, 'opacity', dolce(rp.cta).toFixed(2));
    stile(lampoEl, 'opacity', '0');
    const amp = rp.risata * battito * 3 + 10 * clamp(1 - (t - tUrto) / 0.16) * rp.mani;
    stile(tela, 'transform', amp > 0.4 ? scossa(amp, amp) : '');
    attivaCartella(rp.forma >= 1 && rp.occhi < 0.05);
    mostraFine(rp.cta > 0.5);
  };

  const quadro = (adesso) => {
    const t = adesso / 1000, dt = ultimo ? clamp((adesso - ultimo) / 1000, 0, 0.05) : 0.016;
    ultimo = adesso;
    const s = 1 - scena.getBoundingClientRect().top / (alto || innerHeight);
    if (modo === 'andata' && finale && s < T.colpo - 0.04) entraRitorno();   // visto il finale, risalire è un'altra scena
    if (modo === 'ritorno') { quadroRitorno(s, t, dt, adesso); return; }
    // il colpo avanza oltre la soglia e si riavvolge (un po' più svelto) quando si risale; in mezzo continua dov'era
    if (s >= T.colpo) verso = 1; else if (s < T.colpo - 0.04) verso = -1;
    colpoT = clamp(colpoT + (verso > 0 ? dt : verso < 0 ? -dt * 1.4 : 0), 0, 2.6);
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
      const base = Math.max(0.04, 0.95 - 0.9 * p.fuoco);
      if (tau < 0.6) passoFuoco(p.fuoco * 0.92, base, p.apre, true);
      else {                                                 // il colpo lo schiaccia: l'inferno resta acceso, ma in basso, sotto lo squarcio
        const giu = dolce(clamp((tau - 0.6) / 0.3));
        passoFuoco(p.fuoco * 0.92, base + (Math.max(base, CALDO / (rig * 0.3) - 0.5) - base) * giu, 0, false);
      }
    }
    // scintille: dal fuoco, dalla cartella che si apre, dal colpo
    if (p.apre >= 0.08 && apriPrima < 0.08) for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 260;
      scintilla((fx0 + FW / 2) * cw, (fy0 + fApre) * ch, Math.cos(a) * v, Math.sin(a) * v - 60, 0.6 + Math.random() * 0.9);
    }
    apriPrima = p.apre;
    if (p.fuoco > 0.1) for (let k = Math.random() * 40 * p.fuoco * dt * (W / 700); k > Math.random(); k--) {
      scintilla(Math.random() * W, H - Math.random() * H * 0.55 * p.fuoco, (Math.random() - 0.5) * 40, -(40 + Math.random() * 110), 0.7 + Math.random() * 1.4);
    }
    const dX = Math.cos(FI), dY = Math.sin(FI), nX = -dY, nY = dX;
    if (tau < 0 && p.spada > 0.02 && p.spada < 1 && Math.random() < dt * 40) {   // scintille dal fronte che materializza la spada
      const y = H * 0.62 - (1 - p.spada * 1.06 - 0.14) * geo.L0;
      scintilla(W / 2 + (Math.random() - 0.5) * geo.L0 * 0.1, y, (Math.random() - 0.5) * 60, -(20 + Math.random() * 60), 0.4 + Math.random() * 0.5);
    }
    if (tau >= 0.76 && !sparato && verso > 0) {              // l'urlo: la bocca sputa scintille
      sparato = true;
      const mw = geo.dx + geo.ew * 0.85;
      for (let k = 0; k < 70; k++) {
        const lato = Math.random() < 0.5 ? -1 : 1, along = lato * mw * (1.05 + Math.random() * 0.2), v = 140 + Math.random() * 320;
        scintilla(geo.cx + dX * along, geo.cy + dY * along, dX * v * lato + (Math.random() - 0.5) * 160, dY * v * lato + (Math.random() - 0.5) * 200 - 60, 0.4 + Math.random() * 0.7);
      }
    }
    aggiornaScintille(dt);
    if (ridisegna(adesso)) { componi(p, t, tau, tick); disegna(); }
    // luce, linea, lampo, scossa
    stile(aura, 'opacity', Math.max(p.trema * 0.5, p.fuoco * 0.85, p.spada).toFixed(2));
    // la linea rossa si disegna dietro la punta della spada, poi la bocca la prende
    const lw = geo.lw;
    let resta = 0;                                           // la parte di linea già tagliata, dalla destra fino all'elsa
    if (tau >= 0.72) resta = 1;
    else if (tau > 0.55) { const st = statoSpada(tau, t); resta = 1 - clamp((st.lungo + 0.3 * st.L + lw / 2) / lw); }
    stile(taglioEl, 'transform', `translate(-50%,-50%) rotate(${FI}rad) translateX(${(lw / 2 * (1 - resta)).toFixed(1)}px) scaleX(${resta.toFixed(3)})`);
    stile(taglioEl, 'opacity', tau < 0.55 ? '0' : (1 - clamp((tau - 0.78) / 0.2)).toFixed(2));
    stile(lampoEl, 'opacity', verso < 0 || tau < 0.76 ? '0' : (0.55 * (1 - clamp((tau - 0.76) / 0.2))).toFixed(2));
    stile(varco, 'opacity', tau < 1.05 ? '0' : dolce(clamp((tau - 1.05) / 0.85)).toFixed(2));
    let amp = 0;
    if (tau < 0) amp = Math.max(0, p.trema - 0.6) * 5 + (p.apre > 0 && p.apre < 1 ? 7 * (1 - p.apre) : 0);
    else if (verso > 0 && tau > 0.76 && tau < 1.3) amp = 11 * (1 - (tau - 0.76) / 0.54);   // l'urlo
    else if (tau > 0.55 && tau < 0.74) amp = 2;
    else if (tau > 1.05 && tau < 1.9) amp = 2.5;             // lo squarcio che si apre: un brontolio
    stile(tela, 'transform', amp > 0.3 ? scossa(amp, amp * 0.7) : '');
    const apribile = tau < 0 && p.scan >= 1 && p.apre < 0.05;
    attivaCartella(apribile);
    mostraFine(tau > 1.75);
  };
  // un quadro andato storto non ferma la scena: si rimisura tutto (al più ogni due secondi) e si va avanti
  let errori = 0, riparata = -1e9;
  const giro = (adesso) => {
    id = requestAnimationFrame(giro);
    try { quadro(adesso); }
    catch (err) {
      if (!errori++) console.error(err);
      if (adesso - riparata > 2000) { riparata = adesso; try { misura(true); ultimoDisegno = -1e9; } catch {} }
    }
  };

  ['pointerenter', 'focus'].forEach((e) => cartella.addEventListener(e, () => { sopra = cartellaAttiva; }));
  ['pointerleave', 'blur'].forEach((e) => cartella.addEventListener(e, () => { sopra = false; }));
  const ridimensiona = () => {
    alto = palco.clientHeight;
    const prima = `${W}x${H}x${dpr}`;
    if (misura() && vista && `${W}x${H}x${dpr}` !== prima) { ultimoDisegno = -1e9; quadro(ultimo || performance.now()); }   // lo stesso orologio dei quadri
  };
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
