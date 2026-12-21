/* RocciaMusic.com · la cartella dell'MCP.
   In fondo alla pagina tutto diventa nero: una cartella blu disegnata in caratteri, come quelle del Mac, si forma dal
   buio (braci, il contorno a puntini, un fronte bianco che la scrive) e poi prende fuoco: le lingue nascono dal suo
   bordo basso e salgono intorno e dietro. La cartella non si consuma: resta blu, col bordo che si scalda. È il link
   al GitHub dell'MCP; sotto il puntatore, col focus o al tocco il fuoco divampa. Sotto la cartella, appena sotto il
   fuoco, si scrive il suo nome (Roccia MCP), come sul Mac: la cartella si clicca solo quando il nome c'è.
   Tutto è guidato dallo scorrimento e reversibile: scorrendo il fuoco cresce, risalendo si spegne e la cartella torna
   in braci. Il fuoco vive anche a scorrimento fermo.
   Stesso linguaggio ASCII di RocciaKarats.com e RocciaTech.com: rampa, celle, fronte bianco, sfarfallio.
   Una sola tela, disegnata solo con la sezione in vista e con la scheda grafica (WebGL): tutta la griglia di caratteri
   è una texture e un quadro è una sola chiamata, qualunque sia il numero di celle. Senza WebGL, un drawImage per cella
   da un atlante disegnato una volta.
   La scheda grafica si prende solo al primo quadro da disegnare e si restituisce appena lo schermo si spegne o si
   lascia la pagina: su iPhone l'audio di Safari vive nello stesso processo della grafica, e una tela WebGL viva (o
   ricostruita) a telefono bloccato può fermare la musica. A schermo spento la scena non si ricostruisce mai. */
(function () {
  'use strict';
  const scena = document.getElementById('mcp');
  if (!scena) return;
  const palco = scena.querySelector('.mcp-palco');
  let tela = scena.querySelector('.mcp-tela');
  let gl = null, cx = null;                                  // nessun contesto finché la scena non disegna
  const aura = scena.querySelector('.mcp-aura');
  const cartella = scena.querySelector('.mcp-cartella');
  const fermo = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- segni, colori, tempi
  const RAMPA = ' .·:-=+*1R#E%0@';                          // dal vuoto al pieno, la stessa di Karats
  const NOME = 'Roccia MCP';                          // il nome sotto la cartella
  const SEGNI = [...new Set([...RAMPA, ...'/\\|_^~\'!', ...NOME, '█'])];   // poi: lingue, fumo, scintille, il nome e il cursore
  const IDX = new Map(SEGNI.map((c, i) => [c, i]));
  const g = (c) => IDX.get(c) || 0;

  const COLORI = ['#FFFFFF', '#FF1E1E', '#8E0B0B', '#FF6A1A', '#FFD23F', '#FFF3C4', '#D9420F', '#5C4A43',
    '#74C4F6', '#C2E8FF', '#4C9EE8', '#2F7FC6', '#123459'];
  const BIANCO = 0, ROSSO = 1, ROSSO_SCURO = 2, ARANCIO = 3, GIALLO = 4, CREMA = 5, BRACE = 6, FUMO = 7;   // il fuoco
  const BLU = 8, BLU_HI = 9, BLU_MEDIO = 10, BLU_SCURO = 11, BLU_NOTTE = 12;                                // la cartella

  // in "schermi di scorrimento": 0 = la sezione entra dal basso, 1 = il palco si ferma, 2 = la sezione finisce.
  // Metà per formarsi (mentre entra), metà per accendersi (col palco fermo); poi il fuoco cresce ancora un poco.
  // Il nome si scrive appena la cartella è finita, mentre il fuoco parte
  const T = { scan: [0.42, 1.05], nome: [1.03, 1.17], fuoco: [1.12, 1.6], cresce: [1.6, 2.0] };
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const tra = (s, [a, b]) => clamp((s - a) / (b - a));
  const dolce = (x) => x * x * (3 - 2 * x);
  const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // ---------- stato della griglia
  let W = 0, H = 0, dpr = 1, fs = 11, cw = 8, ch = 11, col = 0, rig = 0, n = 0;
  // segno, colore e opacità di ogni cella stanno in un solo blocco, una riga di celle dopo l'altra: la scheda grafica
  // lo legge così com'è, come una texture alta tre griglie
  let ultimoDisegno = -1e9;
  let celle = new Uint8Array(0), G = celle, K = celle, A = new Uint8ClampedArray(0), calore = new Uint8Array(0);
  const CALDO = 48, FIAMMA = 5, MAX_CELLE = 12000;          // sotto FIAMMA niente fiamma: i vuoti restano neri
  let atlante = null, aw = 0, ah = 0, colX = new Int32Array(0), rigaY = new Int32Array(0);
  // ogni colore in LIVELLI trasparenze già nell'atlante: il disegno è solo un drawImage per cella, mai un cambio di globalAlpha
  const LIVELLI = 12, LIV = new Uint8Array(256);
  for (let a = 0; a < 256; a++) LIV[a] = clamp(Math.round(a / 255 * LIVELLI) - 1, 0, LIVELLI - 1);
  // la cartella: misura, angolo in alto a sinistra, la riga del fuoco (sotto il suo bordo basso), quanto il fuoco la
  // deborda e la riga del nome (una riga vuota sotto quella del fuoco)
  let FW = 0, FH = 0, fx0 = 0, fy0 = 0, fondo = 0, margine = 0, rNome = 0, sopra = false;
  let fG, fK, fA, fMask, fBordo, dietro = new Uint8Array(0);   // dietro: 1 le celle coperte dalla cartella, 2 i suoi fianchi
  const scintille = [], scorta = [];                          // scorta: le scintille spente, riusate
  const spegniScintille = () => { while (scintille.length) scorta.push(scintille.pop()); };
  let fumo = new Uint8Array(0), passi = 0;                    // il fumo sopra il fuoco, un altro automa per cella
  let fuocoVivo = false, seme = 2463534242;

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
  // passa a una tela nuova invece di restare ferma sull'ultimo quadro; dopo due perdite, alla tela 2D.
  // A schermo spento invece non si chiede né si ricostruisce niente: la tela si libera e si riapre al ritorno
  let perdite = 0, attesa = 0;
  // restituisce la scheda grafica: la tela col contesto esce dalla pagina, al suo posto una vuota e uguale
  const libera = () => {
    clearTimeout(attesa);
    if (!gl && !cx) return;
    const vecchio = gl, vecchia = tela;
    gl = null; prog = null; cx = null;
    cambiaTela();                                            // prima il cambio: l'evento di perdita della vecchia va ignorato
    try { vecchio?.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {}
    vecchia.width = vecchia.height = 0;                      // su iPhone la memoria di una tela buttata torna tardi
  };
  // prende la scheda grafica quando c'è un quadro da disegnare, mai a schermo spento
  const apri = () => {
    if (gl || cx) return true;
    if (document.hidden) return false;
    prendiContesto(perdite < 3);
    if (W) { costruisciAtlante(); if (gl) misuraGL(); ultimoDisegno = -1e9; }
    return !!(gl || cx);
  };
  const rinasci = () => {
    if (document.hidden) return;                             // al ritorno a schermo la scena si riapre da sola
    libera(); apri();
  };
  const ascoltaGL = (questa) => {
    questa.addEventListener('webglcontextlost', (e) => {
      if (questa !== tela) return;
      prog = null; perdite++;
      clearTimeout(attesa);
      if (document.hidden) { libera(); return; }             // a telefono bloccato: niente richiesta di ridarla
      e.preventDefault(); attesa = setTimeout(rinasci, 1500);
    });
    questa.addEventListener('webglcontextrestored', () => {
      if (questa !== tela) return;
      clearTimeout(attesa);
      if (document.hidden) { libera(); return; }
      if (!iniziaGL()) { rinasci(); return; }
      if (W) { costruisciAtlante(); misuraGL(); ultimoDisegno = -1e9; disegna(); }
    });
  };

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
        c.save();
        c.beginPath(); c.rect(i * aw, k * ah, aw, ah); c.clip();
        c.fillText(SEGNI[i], i * aw + aw / 2, k * ah + ah / 2 + 0.5 * dpr);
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
    if (!cx) return;                                         // nessuna tela ancora: l'atlante si finisce aprendola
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

  // ---------- la cartella: blu come quelle del Mac. Dietro il dorso con la linguetta, più scuro; davanti il pannello
  // più chiaro con il bordo alto che brilla; angoli tondi (la sagoma è campionata 4×4 per cella: gli angoli e i bordi
  // prendono segni più leggeri). Il davanti è una sfumatura dall'alto in basso, retinata con ordine (Bayer 4×4).
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const retino = (i, j) => (BAYER[(j & 3) * 4 + (i & 3)] + 0.5) / 16;      // una soglia regolare per cella, 0..1
  const TONI = [[g('+'), BLU_SCURO, 220], [g('*'), BLU_MEDIO, 232], [g('#'), BLU_MEDIO, 240], [g('#'), BLU, 250], [g('#'), BLU, 255]];   // dal più scuro
  const costruisciFile = () => {
    FW = Math.max(24, Math.min(Math.round(col * 0.66), Math.round(rig * 0.4 * 1.34 * ch / cw), 54, col - 2));
    FH = Math.round(FW * cw / ch / 1.34);
    fx0 = Math.round((col - FW) / 2);
    // Reserve room below the name for the separate Studio link, even in landscape.
    const spazioLink = fermo ? 0 : Math.ceil(52 / ch);
    fy0 = Math.max(0, Math.min(Math.round(rig * 0.6 - FH / 2), rig - FH - 3 - spazioLink));
    fondo = Math.min(rig - 1, fy0 + FH); margine = Math.max(3, Math.round(FW * 0.14)); rNome = Math.min(rig - 1, fondo + 2);
    const lingR = Math.max(2, Math.round(FH * 0.1)), lingW = Math.round(FW * 0.38);
    const fApre = lingR + Math.max(2, Math.round(FH * 0.12));   // dove il davanti si stacca dal dorso
    const m = FW * FH, hF = FH - fApre;
    fG = new Uint8Array(m); fK = new Uint8Array(m); fA = new Uint8ClampedArray(m); fMask = new Uint8Array(m); fBordo = new Uint8Array(m);
    // la sagoma, in pixel
    const Wp = FW * cw, Hp = FH * ch, yb = lingR * ch, yf = fApre * ch, R = Math.min(Wp, Hp) * 0.08, Rf = R * 0.55;
    const xl = lingW * cw, sl = ch * 1.5, rl = Math.min(R, yb * 0.7);
    const tondo = (x, y, x0, y0, x1, y1, a, b, c, d) => {     // un rettangolo con i quattro angoli tondi (a b c d dall'alto a sinistra)
      if (x < x0 || x > x1 || y < y0 || y > y1) return false;
      if (x < x0 + a && y < y0 + a) return (x - x0 - a) ** 2 + (y - y0 - a) ** 2 <= a * a;
      if (x > x1 - b && y < y0 + b) return (x - x1 + b) ** 2 + (y - y0 - b) ** 2 <= b * b;
      if (x > x1 - c && y > y1 - c) return (x - x1 + c) ** 2 + (y - y1 + c) ** 2 <= c * c;
      if (x < x0 + d && y > y1 - d) return (x - x0 - d) ** 2 + (y - y1 + d) ** 2 <= d * d;
      return true;
    };
    const dorso = (x, y) => y >= yb ? tondo(x, y, 0, yb, Wp, Hp, 0, R, R, R)
      : tondo(x, y, 0, 0, xl + sl * dolce(clamp(y / yb)), yb + 1, rl, rl * 0.6, 0, 0);   // la linguetta scende morbida nel dorso
    const davanti = (x, y) => tondo(x, y, 0, yf, Wp, Hp, Rf, Rf, R, R);
    const copre = new Float32Array(m * 2);                     // quanto della cella è davanti, quanto è dorso
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      let nF = 0, nB = 0;
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
        const x = (i + (a + 0.5) / 4) * cw, y = (j + (b + 0.5) / 4) * ch;
        if (davanti(x, y)) nF++; else if (dorso(x, y)) nB++;
      }
      copre[(j * FW + i) * 2] = nF / 16; copre[(j * FW + i) * 2 + 1] = nB / 16;
    }
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      const k = j * FW + i, cF = copre[k * 2], cB = copre[k * 2 + 1];
      if (cF + cB < 0.2) continue;
      fMask[k] = 1;
      let s, c, a;
      if (cF >= cB) {                                        // il davanti
        if (j === fApre) { s = g(cF > 0.7 ? '=' : '-'); c = BLU_HI; a = 255; }                 // il bordo alto che brilla
        else if (j === FH - 1) { s = g(cF > 0.7 ? '=' : '.'); c = BLU_SCURO; a = 200; }        // il fondo, più scuro
        else {
          const v = (j + 0.5 - fApre) / hF, L = 0.98 - 0.6 * v;
          const t = TONI[clamp(Math.round(L * (TONI.length - 1) + retino(i, j) - 0.5), 0, TONI.length - 1)];
          s = t[0]; c = t[1]; a = t[2];
        }
        if (cF < 0.7) { s = g(cF < 0.45 || j === fApre ? '.' : ':'); a = 200; }
      } else {                                               // il dorso e la linguetta: più scuri, il filo alto più chiaro
        const alto = !dorso((i + 0.5) * cw, (j - 0.3) * ch);
        const angolo = i === 0 || i === FW - 1 || copre[(k - 1) * 2 + 1] + copre[(k - 1) * 2] < 0.2 || copre[(k + 1) * 2 + 1] + copre[(k + 1) * 2] < 0.2;
        if (alto) { s = g(cB > 0.6 && !angolo ? '-' : '.'); c = BLU; a = 225; }
        else { s = g(cB > 0.6 ? '#' : ':'); c = BLU_SCURO; a = cB > 0.6 ? 225 : 190; }
      }
      fG[k] = s; fK[k] = c; fA[k] = a;
    }
    dietro = new Uint8Array(n);
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {   // il bordo: celle che toccano il fuori
      const k = j * FW + i;
      if (fMask[k] && (i === 0 || j === 0 || i === FW - 1 || j === FH - 1 || !fMask[k - 1] || !fMask[k + 1] || !fMask[k - FW] || !fMask[k + FW])) fBordo[k] = 1;
      if (fMask[k] && fy0 + j >= 0 && fy0 + j < rig && fx0 + i >= 0 && fx0 + i < col) dietro[(fy0 + j) * col + fx0 + i] = 1;
    }
    for (let r = Math.max(0, fy0); r < Math.min(rig, fy0 + FH); r++) for (let q = 0; q < col; q++) {   // due celle accanto ai fianchi
      if (!dietro[r * col + q] && ((q > 0 && dietro[r * col + q - 1] === 1) || (q > 1 && dietro[r * col + q - 2] === 1) || (q < col - 1 && dietro[r * col + q + 1] === 1) || (q < col - 2 && dietro[r * col + q + 2] === 1))) dietro[r * col + q] = 2;
    }
    // il collegamento al GitHub sta esattamente sopra la cartella e il suo nome; la luce calda dietro, nel mezzo del fuoco
    if (cartella) Object.assign(cartella.style, { display: 'block', left: `${tela.offsetLeft + fx0 * cw}px`, top: `${tela.offsetTop + fy0 * ch}px`, width: `${FW * cw}px`, height: `${(rNome + 1 - fy0) * ch}px` });
    palco.style.setProperty('--mcp-link-y', `${tela.offsetTop + (rNome + 1) * ch}px`);
    if (aura) aura.style.top = `${tela.offsetTop + (fy0 + FH * 0.45) * ch}px`;
  };

  const misura = (forza = false) => {
    const w = tela.clientWidth, h = tela.clientHeight;
    if (!w || !h) return false;
    // sugli schermi grandi i caratteri crescono, così le celle restano al più MAX_CELLE (il fuoco si calcola cella per
    // cella), e la tela non supera i 9 milioni di pixel
    const d = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(9e6 / (w * h))));
    if (!forza && w === W && h === H && d === dpr) return true;   // niente è cambiato: griglia e fuoco restano come sono
    W = w; H = h; dpr = d;
    fs = Math.max(W < 560 ? 9 : W < 1000 ? 10 : 11.5, Math.sqrt(W * H / (0.75 * MAX_CELLE)));
    col = Math.max(24, Math.floor(W / (fs * 0.75))); cw = W / col;
    rig = Math.max(24, Math.floor(H / fs)); ch = H / rig;
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
    n = col * rig;
    celle = new Uint8Array(n * 3);
    G = celle.subarray(0, n); K = celle.subarray(n, 2 * n); A = new Uint8ClampedArray(celle.buffer, 2 * n, n); calore = new Uint8Array(n); fumo = new Uint8Array(n);
    fuocoVivo = false; spegniScintille();
    colX = new Int32Array(col); rigaY = new Int32Array(rig);
    for (let q = 0; q < col; q++) colX[q] = Math.round(q * cw * dpr);
    for (let r = 0; r < rig; r++) rigaY[r] = Math.round(r * ch * dpr);
    costruisciAtlante();
    if (gl) misuraGL();
    costruisciFile();
    costruisciFreddo();
    return true;
  };

  // ---------- scrittura nella griglia
  const metti = (q, r, s, k, a) => {
    if (q < 0 || r < 0 || q >= col || r >= rig) return;
    const i = r * col + q; G[i] = s; K[i] = k; A[i] = a;
  };
  const S_FUSO = [...'#%@='].map(g), S_STELLA = g('*'), S_APOS = g('\''), PUNTINO = g('·'), PUNTO = g('.');

  // la scrittura: prima il contorno a puntini nel buio, poi il fronte bianco che scende e decifra le righe.
  // Col fuoco dietro il bordo si scalda: arancio dove le lingue lo lambiscono, di più in basso; il blu resta
  const DECIFRA = [0, 0.7, 0.4, 0.14];                       // quanto sfarfallano le righe appena scritte, dal fronte in su
  const fronteDi = (scan) => (scan >= 1 ? 1e9 : Math.floor(clamp((scan - 0.16) / 0.84) * (FH + 4) - 1));
  const disegnaFile = (p, tick) => {
    const contorno = clamp(p.scan / 0.2), fronte = fronteDi(p.scan), caldo = Math.min(1, p.fuoco) * (1 + 0.35 * p.vampa);
    for (let j = 0; j < FH; j++) {
      const r = fy0 + j; if (r < 0 || r >= rig) continue;
      const d = fronte - j, basso = 0.25 + 0.75 * j / FH;   // quante righe sopra il fronte; il basso è più vicino al fuoco
      for (let i = 0; i < FW; i++) {
        const k = j * FW + i, q = fx0 + i;
        if (!fMask[k] || q < 0 || q >= col) continue;
        const ii = r * col + q;
        if (d < 0) {                                         // non ancora scritta: solo il contorno, a puntini
          if (contorno > 0 && fBordo[k] && !((i + j) & 1)) { G[ii] = PUNTINO; K[ii] = BLU_SCURO; A[ii] = 120 * contorno; }
          continue;
        }
        if (d === 0) {                                       // il fronte: una riga bianca che scrive
          G[ii] = S_FUSO[(hash(k, tick) * 4) | 0]; K[ii] = hash(tick, k) < 0.25 ? BLU_HI : BIANCO; A[ii] = 255; continue;
        }
        let s = fG[k], c = fK[k], a = fA[k];
        if (d < 4) {                                         // appena scritte: si decifrano
          if (hash(k, tick) < DECIFRA[d]) { s = 3 + ((hash(tick, k) * 11) | 0); c = BLU_HI; }
          else if (d === 1) c = BLU_HI;
        }
        if (caldo > 0 && fBordo[k]) {
          const x = caldo * basso * 0.7 + calore[ii] / CALDO * 0.4 + (hash(k, tick >> 1) - 0.5) * 0.2;
          if (x > 0.32) { c = x > 0.95 ? GIALLO : x > 0.6 ? ARANCIO : BRACE; a = 230; }
        }
        G[ii] = s; K[ii] = c; A[ii] = a;
      }
    }
    if (fronte >= 0 && fronte < FH) for (let e = 1; e <= 3; e++) {   // il fronte deborda un poco, come un raggio
      metti(fx0 - e, fy0 + fronte, g('-'), BLU_HI, 210 - 60 * e); metti(fx0 + FW - 1 + e, fy0 + fronte, g('-'), BLU_HI, 210 - 60 * e);
    }
    if (fronte >= FH) {                                      // l'ombra sotto, morbida; il fuoco la prende
      const om = clamp((fronte - FH + 1) / 2), r = fy0 + FH;
      for (let i = 0; i < FW; i++) {
        const u = (i + 0.5 - FW / 2) / (FW / 2 + 1), e = 1 - u * u, q = fx0 + i;
        if (e > 0.08 && r < rig && calore[r * col + q] < FIAMMA) metti(q, r, g(e > 0.55 ? '=' : e > 0.25 ? '-' : '.'), BLU_NOTTE, 230 * e * om);
      }
    }
  };

  // ---------- il nome sotto la cartella: si batte lettera per lettera col cursore, e risalendo si cancella.
  // Bianco; sotto il puntatore azzurro. Sta sopra a tutto: scintille e braci non lo coprono
  const CURSORE = g('█');
  const disegnaNome = (p, tick) => {
    if (p.nome <= 0) return;
    const L = NOME.length, quanti = Math.round(p.nome * L), c0 = fx0 + Math.round((FW - L) / 2);
    for (let x = 0; x < quanti; x++) metti(c0 + x, rNome, g(NOME[x]), sopra ? BLU_HI : BIANCO, 240);
    if (quanti < L && (tick / 3 | 0) & 1) metti(c0 + quanti, rNome, CURSORE, BLU_HI, 210);
  };

  // ---------- le scintille: tipo 0 scintilla, tipo 1 brace lenta che ondeggia
  const scintilla = (x, y, vx, vy, vita, tipo = 0) => {
    if (scintille.length >= 340) return;
    const e = scorta.pop() || { x: 0, y: 0, vx: 0, vy: 0, v: 0, m: 0, tipo: 0, f: 0 };
    e.x = x; e.y = y; e.vx = vx; e.vy = vy; e.v = vita; e.m = vita; e.tipo = tipo; e.f = Math.random() * 6.283;
    scintille.push(e);
  };
  const aggiornaScintille = (dt) => {
    for (let k = scintille.length - 1; k >= 0; k--) {
      const e = scintille[k];
      e.v -= dt;
      if (e.v <= 0 || e.y < -20) { scorta.push(e); scintille[k] = scintille[scintille.length - 1]; scintille.pop(); continue; }
      if (e.tipo === 1) { e.f += dt * 2; e.vy -= 5 * dt; e.x += (e.vx + Math.sin(e.f) * 12) * dt; e.y += e.vy * dt; continue; }   // la brace sale piano e ondeggia
      e.vy -= 40 * dt; e.vx *= 0.985; e.x += e.vx * dt; e.y += e.vy * dt;
    }
  };
  // una testa che si raffredda (bianco caldo, giallo, arancio, rosso) con una scia lungo il moto; le braci sono punti
  // lenti che nascono e muoiono piano, e tremano. Stanno tutte dietro: dove c'è la cartella non si vedono
  const disegnaScintille = (piena) => {
    for (const e of scintille) {
      const f = e.v / e.m, q = Math.floor(e.x / cw), r = Math.floor(e.y / ch);
      if (e.tipo === 1) {                                    // la brace: solo nel buio
        if (q < 0 || r < 0 || q >= col || r >= rig || G[r * col + q]) continue;
        const lu = Math.sin(e.f * 3.1), a = 255 * Math.min(1, (1 - f) * 7, f * 2.5) * (0.65 + 0.35 * lu);
        metti(q, r, lu > 0.75 && f > 0.4 ? S_STELLA : f > 0.3 ? PUNTINO : PUNTO, f > 0.6 ? (lu > 0.5 ? GIALLO : ARANCIO) : f > 0.3 ? BRACE : ROSSO, a);
        continue;
      }
      if (piena && dentro(q, r)) continue;
      const v2 = e.vx * e.vx + e.vy * e.vy;
      if (v2 > 3600 && f > 0.2) {                            // la scia, una cella indietro
        const vl = Math.sqrt(v2), dx = e.vx / vl, dy = e.vy / vl;
        const qt = Math.floor((e.x - dx * cw * 1.1) / cw), rt = Math.floor((e.y - dy * ch * 1.1) / ch);
        if ((qt !== q || rt !== r) && !(piena && dentro(qt, rt))) metti(qt, rt, g(Math.abs(dx) < 0.38 ? (f > 0.5 ? '|' : ':') : Math.abs(dy) < 0.38 ? '-' : dx * dy < 0 ? '/' : '\\'), f > 0.5 ? BRACE : ROSSO, 120 * Math.min(1, f * 1.6));
      }
      const tw = 0.75 + 0.25 * Math.sin(e.f + e.v * 40);   // brillano
      metti(q, r, f > 0.78 ? S_STELLA : f > 0.5 ? S_APOS : f > 0.22 ? PUNTINO : PUNTO, f > 0.72 ? CREMA : f > 0.5 ? GIALLO : f > 0.28 ? ARANCIO : ROSSO, 255 * Math.min(1, f * 1.5) * tw);
    }
  };
  const dentro = (q, r) => { const i = q - fx0, j = r - fy0; return i >= 0 && j >= 0 && i < FW && j < FH && fMask[j * FW + i] === 1; };

  // ---------- fuoco: ogni cella prende il calore di quella sotto (un po' a destra o a sinistra) e si raffredda.
  // Il fondo è la riga sotto la cartella: macchie calde che scorrono piano fanno lingue alte con vuoti neri tra loro;
  // ogni riga ondeggia insieme, così le lingue si piegano. Dove una lingua muore nasce il fumo, che sale più lento.
  const FUMO_MAX = 12, FR_H = 64;
  let fumoVivo = false, freddo = new Uint8Array(0);
  // la mappa del freddo: macchie morbide che salgono insieme alle fiamme e le raffreddano di più; ne nascono le lingue
  // separate, con i buchi neri che salgono tra loro (alta FR_H righe, si ripete in verticale)
  const rumoreP = (x, y, P) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = dolce(x - x0), fy = dolce(y - y0), ya = (y0 % P) + 70, yb = ((y0 + 1) % P) + 70;
    const a = hash(x0, ya), b = hash(x0 + 1, ya), c = hash(x0, yb), d = hash(x0 + 1, yb);
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
  const costruisciFreddo = () => {
    freddo = new Uint8Array(col * FR_H);
    const gx = 30 / cw;
    for (let r = 0; r < FR_H; r++) for (let q = 0; q < col; q++) {
      const v = 0.65 * rumoreP(q / gx, r / 8, FR_H / 8) + 0.35 * rumoreP(q / (gx * 0.5) + 17, r / 4, FR_H / 4);
      freddo[r * col + q] = Math.round(Math.pow(clamp((v - 0.47) * 2.6), 1.2) * 255);
    }
  };
  // extra: quanto calore perde ogni riga oltre il mezzo di base (l'altezza tipica delle lingue); tetto: quante righe
  // sopra il fondo le lingue cominciano a morire svelte, così dove non c'è freddo non arrivano in cima allo schermo
  const passoFuoco = (forza, extra, tetto) => {
    if (!fuocoVivo && forza <= 0) return;
    const tf = ++passi / 30, rB = fondo;
    let vivo = 0, fv = 0;
    let z = seme, y = seme ^ 0x5bd1e995;                     // xorshift: numeri a caso per cella, senza Math.random
    for (let r = 1; r <= rB; r++) {                          // sotto il fondo non c'è fuoco
      const su = (r - 1) * col, base = r * col, fr = ((r + passi) % FR_H) * col;
      const ce = Math.max(0, rB - r - tetto) * 0.22, ci = Math.floor(ce + 0.35), cf = ((ce + 0.35 - ci) * 65536) | 0;   // il tetto (e dietro poco di più)
      const ex = Math.max(0, extra) + ce, ei = Math.floor(ex), ef = ((ex - ei) * 65536) | 0;
      const ond = 0.5 * Math.sin(r * 0.19 - tf * 2.1) + 0.3 * Math.sin(r * 0.07 + tf * 0.8);   // il vento di questa riga
      const pS = ((0.25 + 0.15 * ond) * 65536) | 0, pD = ((0.75 + 0.15 * ond) * 65536) | 0;
      for (let q = 0; q < col; q++) {
        z ^= z << 13; z ^= z >>> 17; z ^= z << 5;
        const u = z & 0xffff, qs = u < pS ? (q ? q - 1 : 0) : u >= pD ? (q < col - 1 ? q + 1 : q) : q;
        const h = calore[base + qs];
        if (!h) { calore[su + q] = 0; continue; }
        y ^= y << 13; y ^= y >>> 17; y ^= y << 5;
        // dietro la cartella le lingue si raffreddano poco: escono dal suo bordo alto ancora gialle e arancio; lungo i
        // fianchi un poco di più, così la lambiscono
        const d = dietro[su + q], fc = d === 1 ? cf : ef + freddo[fr + q] * (d ? 400 : 720);
        const giu = ((z >>> 16) & 1) + (d === 1 ? ci : ei) + (fc >>> 16) + ((fc & 0xffff) > (y & 0xffff) ? 1 : 0);
        const nh = h > giu ? h - giu : 0;
        calore[su + q] = nh;
        if (nh) vivo = 1;
        if (h >= FIAMMA && nh < FIAMMA && (z >>> 31) === 0) fumo[su + q] = FUMO_MAX - ((z >>> 20) & 3);   // la punta muore: fumo
      }
    }
    // il fumo: sale di una riga tre volte su quattro, scivola di lato, si dirada
    if (fumoVivo) {
      for (let q = 0; q < col; q++) fumo[q] = 0;
      for (let r = 1; r < rig; r++) {
        const su = (r - 1) * col, base = r * col;
        for (let q = 0; q < col; q++) {
          const v = fumo[base + q]; if (!v) continue;
          z ^= z << 13; z ^= z >>> 17; z ^= z << 5;
          fv = 1;
          if (!(z & 3)) { if (!((z >>> 2) & 3)) fumo[base + q] = v - 1; continue; }
          fumo[base + q] = 0;
          const sh = ((z >>> 4) & 3), qd = sh === 1 && q ? q - 1 : sh === 2 && q < col - 1 ? q + 1 : q;
          const nv = (z >>> 8) & 3 ? v - 1 : v;
          if (nv > fumo[su + qd]) fumo[su + qd] = nv;
        }
      }
    }
    // il fondo: sotto la cartella e un poco oltre i suoi fianchi, dove le lingue salgono più alte (le si vede intorno);
    // macchie calde larghe e strette che scorrono in versi opposti. Spento, si raffredda a metà per passo
    const ult = rB * col;
    if (forza > 0) {
      const k1 = cw / 52, k2 = cw / 21, mezzo = fx0 + FW / 2, largo = FW / 2 + margine, fianco = FW / 2 / largo;
      for (let q = Math.max(0, Math.floor(mezzo - largo)); q < Math.min(col, Math.ceil(mezzo + largo)); q++) {
        const u = Math.abs(q + 0.5 - mezzo) / largo, sf = (u - fianco) / 0.09;
        const orlo = dolce(clamp((1 - u) / 0.2)) * (1 + 0.2 * Math.exp(-sf * sf));
        const mc = clamp(0.5 + 0.34 * Math.sin(q * k1 + tf * 0.9) + 0.2 * Math.sin(q * k2 - tf * 1.7 + 1.3));
        z ^= z << 13; z ^= z >>> 17; z ^= z << 5;
        calore[ult + q] = Math.round(CALDO * forza * orlo * (0.45 + 0.55 * mc * mc * (3 - 2 * mc)) * (0.86 + 0.14 * (z & 255) / 255));
      }
      seme = z || 1;
    } else for (let q = 0; q < col; q++) calore[ult + q] >>= 1;
    fumoVivo = fv > 0 || vivo > 0;
    fuocoVivo = vivo > 0 || fv > 0 || forza > 0;
  };

  // il fuoco disegnato: poche fiamme forti, nere dove è freddo. Bianco caldo in fondo, poi giallo, arancio, rosso;
  // le punte delle lingue sono «^»; il fumo è radi segni scuri che salgono con lui
  const FUOCO_SEGNI = [...'.\':!|*#%@'].map(g), APICE = g('^'), SX = g('/'), DX = g('\\'), FUMI = [...'.·~:'].map(g);
  const disegnaFuoco = (vampa) => {                         // divampando le fiamme si schiariscono
    if (!fuocoVivo) return;
    const kc = (1 + 0.45 * vampa) / CALDO;
    const sc = Math.floor(passi * 0.75), nf = FUOCO_SEGNI.length, uq = col - 1;
    for (let r = 0, i = 0; r <= fondo; r++) {
      for (let q = 0; q < col; q++, i++) {
        const h = calore[i];
        if (h >= FIAMMA) {
          const f = Math.min(1, h * kc);
          // le punte e i fianchi delle lingue hanno il loro segno: «^» in cima, «/» e «\» dove il calore cambia di lato
          const hs = q ? calore[i - 1] : 0, hd = q < uq ? calore[i + 1] : 0, gx = hd - hs;
          const cima = r && calore[i - col] < FIAMMA && (!q || calore[i - col - 1] < FIAMMA) && (q === uq || calore[i - col + 1] < FIAMMA);
          G[i] = f > 0.58 ? FUOCO_SEGNI[Math.min(nf - 1, ((f - 0.1) * nf / 0.9) | 0)]
            : cima && (hs < FIAMMA || hd < FIAMMA) ? APICE : gx > 6 ? SX : gx < -6 ? DX : FUOCO_SEGNI[((f - 0.1) * nf / 0.9) | 0];
          K[i] = f > 0.82 ? CREMA : f > 0.64 ? GIALLO : f > 0.47 ? ARANCIO : f > 0.32 ? BRACE : f > 0.2 ? ROSSO : ROSSO_SCURO;
          A[i] = 255 * clamp((f - 0.08) * 2.4);
        } else if (fumo[i]) {
          const v = fumo[i], x = hash(q, r + sc) * FUMO_MAX;
          if (x < v * 0.5) { G[i] = FUMI[(x * 4 / FUMO_MAX * 2) & 3]; K[i] = FUMO; A[i] = 90 + 165 * v / FUMO_MAX; }
        }
      }
    }
  };

  // ---------- un fotogramma: prima il fuoco, sopra la cartella (il fuoco le sta dietro), poi le scintille
  const fasi = (s, o = {}) => {                              // o: l'oggetto da riempire (il quadro ne riusa uno)
    o.scan = tra(s, T.scan); o.nome = tra(s, T.nome); o.fuoco = dolce(tra(s, T.fuoco)) + 0.3 * dolce(tra(s, T.cresce)); o.vampa = 0;
    return o;
  };
  const componi = (p, tick) => {
    G.fill(0);
    disegnaFuoco(p.vampa);
    if (p.scan > 0) disegnaFile(p, tick);
    disegnaScintille(p.scan >= 1);
    disegnaNome(p, tick);
  };
  const disegna = () => {
    if (!apri()) return;                                     // la prima volta (e al ritorno a schermo) si prende la tela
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

  // ---------- schermo spento o pagina lasciata: la scheda grafica torna subito al telefono, anche a scena ferma
  document.addEventListener('visibilitychange', () => { if (document.hidden) libera(); });
  addEventListener('pagehide', libera);

  // ---------- versione ferma: movimento ridotto, la cartella blu e basta, senza fuoco
  if (fermo) {
    const FERMA = { scan: 1, nome: 1, fuoco: 0, vampa: 0 };
    const statico = (forza) => { if (!misura(forza === true)) return; G.fill(0); disegnaFile(FERMA, 0); disegnaNome(FERMA, 0); disegna(); };
    // la tela liberata a schermo spento è vuota: al ritorno la cartella si ridisegna
    document.addEventListener('visibilitychange', () => { if (!document.hidden) statico(true); });
    addEventListener('pageshow', (e) => { if (e.persisted) statico(true); });
    new ResizeObserver(statico).observe(palco);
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
  cartella.classList.remove('attiva');                       // nella scena viva si clicca solo col nome scritto
  // la tela si ridisegna al più 60 volte al secondo, anche sugli schermi a 120 Hz
  // (se l'orologio torna indietro si disegna lo stesso: la scena non resta mai ferma ad aspettare)
  const ridisegna = (adesso) => {
    const passato = adesso - ultimoDisegno;
    if (passato >= 0 && passato < 1000 / 60 - 3) return false;
    ultimoDisegno = adesso; return true;
  };
  let vista = false, id = 0, ultimo = 0, accFuoco = 0, alto = 0, sStoria = -99, vStoria = 0;
  let vampa = 0, spinta = 0, vampaPrima = false, accesoPrima = false, frontePrima = -1, cartellaAttiva = false;
  const FQ = fasi(0);
  const stili = new Map();
  const stile = (el, prop, val) => {                         // scrive nel DOM solo se il valore cambia
    let m = stili.get(el); if (!m) stili.set(el, (m = {}));
    if (m[prop] !== val) { m[prop] = val; el.style[prop] = val; }
  };
  const attivaCartella = (ok) => {                           // cliccabile solo col nome scritto; con la tastiera sempre
    if (ok === cartellaAttiva) return;
    cartellaAttiva = ok; cartella.classList.toggle('attiva', ok);
    if (!ok && document.activeElement !== cartella) sopra = false;   // il puntatore non la tiene accesa da sotto
  };
  const spegni = () => { calore.fill(0); fumo.fill(0); fuocoVivo = false; spegniScintille(); frontePrima = -1; vampa = spinta = 0; };
  // un soffio di scintille da dietro la cartella: dal bordo alto e dai fianchi
  const soffio = (quante, forza) => {
    for (let k = 0; k < quante; k++) {
      const lato = Math.random() < 0.45;
      const x = lato ? (Math.random() < 0.5 ? fx0 - margine * Math.random() : fx0 + FW + margine * Math.random()) : fx0 + FW * (0.08 + Math.random() * 0.84);
      const y = lato ? fy0 + FH * (0.3 + Math.random() * 0.7) : fy0 + Math.random() * 2;
      scintilla(x * cw, y * ch, (Math.random() - 0.5) * 60 * forza, -(60 + Math.random() * 170) * forza, 0.5 + Math.random() * 1.1);
    }
  };

  const quadro = (adesso) => {
    const t = adesso / 1000, dt = ultimo ? clamp((adesso - ultimo) / 1000, 0, 0.05) : 0.016;
    ultimo = adesso;
    const s = 1 - scena.getBoundingClientRect().top / (alto || innerHeight);
    // la storia segue lo scorrimento con una molla critica: la rotella e lo strappo del dito non fanno scatti
    if (sStoria < -9 || Math.abs(s - sStoria) > 1.5) { sStoria = s; vStoria = 0; }
    else { const w = 6, x = sStoria - s, kk = vStoria + w * x, e = Math.exp(-w * dt); sStoria = s + (x + kk * dt) * e; vStoria = (vStoria - w * kk * dt) * e; }
    const p = fasi(sStoria, FQ), tick = Math.floor(adesso / 80), acceso = p.fuoco > 0.02;
    // sopra la cartella (o col focus, o al tocco) il fuoco divampa: sale svelto, torna piano
    spinta = Math.max(0, spinta - dt / 1.2);
    const vuole = acceso ? Math.max(sopra ? 1 : 0, spinta) : 0;
    vampa += (vuole - vampa) * Math.min(1, dt * (vuole > vampa ? 7 : 1.6)); p.vampa = vampa;
    if (vuole > 0.5 && !vampaPrima) soffio(26, 1.2);
    vampaPrima = vuole > 0.5;
    if (acceso && !accesoPrima && p.scan >= 1) soffio(36, 0.9);   // si accende: un soffio di scintille
    accesoPrima = acceso;
    // fuoco a 30 passi al secondo. Le lingue nascono basse e crescono fin oltre il bordo alto (lingue: le più alte, in righe)
    const f = p.fuoco * (1 + 0.4 * vampa), forza = Math.min(1, f * 3.2) * (1 + 0.15 * Math.max(0, f - 1));
    const lingue = Math.min(fondo * (0.7 + 0.05 * vampa), FH * (0.4 + 1.15 * Math.min(f, 1) + 0.7 * Math.max(0, f - 1)));   // in cima resta il buio
    accFuoco += dt;
    while (accFuoco > 1 / 30) {
      accFuoco -= 1 / 30;
      passoFuoco(acceso ? forza : 0, CALDO * 0.75 * forza / Math.max(4, lingue * 0.85) - 1, lingue);
    }
    // le braci: entrando, nel buio, poche che salgono piano; col fuoco scintille dal bordo alto e dai fianchi
    if (s > 0.15 && p.fuoco < 0.5 && Math.random() < dt * 2.6 * (0.5 + W / 700)) {
      scintilla(Math.random() * W, H * (0.35 + Math.random() * 0.7), (Math.random() - 0.5) * 10, -(16 + Math.random() * 30), 3 + Math.random() * 4, 1);
    }
    if (acceso) {
      for (let k = Math.random() * (10 + 26 * vampa) * f * dt * (0.5 + FW / 60); k > Math.random(); k--) soffio(1, 0.8 + 0.4 * vampa);
      if (Math.random() < dt * 4 * f) {                      // e qualche brace lenta, intorno
        scintilla((fx0 - margine * 2 + Math.random() * (FW + margine * 4)) * cw, (fy0 + Math.random() * FH) * ch, (Math.random() - 0.5) * 14, -(18 + Math.random() * 30), 2 + Math.random() * 2, 1);
      }
    }
    // risalendo la cartella si disfa dal basso: le righe che il fronte lascia vanno in braci
    const fr = Math.min(FH, fronteDi(p.scan));
    if (frontePrima > fr) {
      for (let j = Math.min(frontePrima, FH - 1); j > fr && j >= 0; j--) for (let e = 0; e < FW * 0.3; e++) {
        const i = Math.floor(Math.random() * FW);
        if (!fMask[j * FW + i]) continue;
        scintilla((fx0 + i + 0.5) * cw, (fy0 + j + 0.5) * ch, (Math.random() - 0.5) * 30, -(12 + Math.random() * 40), 1 + Math.random() * 1.6, 1);
      }
    }
    frontePrima = fr;
    aggiornaScintille(dt);
    if (ridisegna(adesso)) { componi(p, tick); disegna(); }
    // la luce calda dietro respira col fuoco
    stile(aura, 'opacity', (Math.min(1, f) * 0.85 * (0.9 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 4.1))).toFixed(2));
    attivaCartella(p.nome >= 1);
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

  ['pointerenter', 'focus'].forEach((e) => cartella.addEventListener(e, () => { sopra = true; }));
  ['pointerleave', 'blur'].forEach((e) => cartella.addEventListener(e, () => { sopra = false; }));
  cartella.addEventListener('pointerdown', () => { spinta = 1; });   // al tocco: divampa e torna da solo
  // la misura costa (griglia, cartella, fuoco): con la sezione lontana si rimanda a un momento libero, e comunque si
  // fa prima del primo quadro in vista. Al caricamento della pagina l'osservatore non paga niente
  let daMisurare = 0, rimandata = false;                     // 1 misura, 2 misura forzata
  const misuraRimandata = () => { if (!daMisurare) return; const f = daMisurare === 2; daMisurare = 0; misura(f); };
  const rimanda = (f) => {
    if (daMisurare < f) daMisurare = f;
    if (rimandata) return;
    rimandata = true;
    (window.requestIdleCallback || ((cb) => setTimeout(cb, 400)))(() => { rimandata = false; if (!vista) misuraRimandata(); }, { timeout: 4000 });
  };
  const ridimensiona = () => {
    alto = palco.clientHeight;
    if (!vista) { rimanda(1); return; }
    const prima = `${W}x${H}x${dpr}`;
    if (misura() && vista && `${W}x${H}x${dpr}` !== prima) { ultimoDisegno = -1e9; quadro(ultimo || performance.now()); }   // lo stesso orologio dei quadri
  };
  new ResizeObserver(ridimensiona).observe(palco);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !vista) { misuraRimandata(); vista = true; ultimo = 0; id = requestAnimationFrame(giro); }
    else if (!e.isIntersecting && vista) {
      vista = false; cancelAnimationFrame(id);
      if (e.boundingClientRect.top > 0 && W) spegni();     // la sezione è sotto lo schermo: chi riscende la rivede formarsi
    }
  }).observe(scena);
  document.fonts?.load('500 12px RocciaMono').then(() => { if (W) { costruisciAtlante(); ultimoDisegno = -1e9; } }, () => {});
})();
