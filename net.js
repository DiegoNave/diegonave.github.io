"use strict";
/* Rede P2P LAN/Internet: WebRTC DataChannel em estrela, host
   autoritativo. Sala anunciada na lista Salas abertas: broker MQTT
   público sobre WebSocket só troca a sinalização (offer/answer)
   num tópico por sala; o jogo em si continua direto P2P, sem
   servidor próprio nem conta. Código manual HMP2 fica de reserva.
   LAN (mesmo Wi-Fi) e Web (redes diferentes) usam STUN público +
   TURN público de reserva (OpenRelay static auth, 0.7.6): o ICE prefere o par direto
   (host/srflx) e só cai para o relay se a ligação direta não abrir
   — candidato host do Chrome é nome mDNS (.local), que muito
   roteador/Android não resolve, e era a causa do "sala responde,
   ligação direta não abre" (0.7.1, print Diego 20 dez 2026). No
   relay, o tráfego do jogo passa cifrado (DTLS) pelo servidor de
   terceiros; sem relay, nenhum dado do jogo passa por servidor. A lógica de sessão
   (lobby/comandos/snapshots/chat) é pura e testável com canais mock;
   só createHostPeer/createClientPeer tocam no RTCPeerConnection. */
(function (root) {
  const SIM = (typeof module !== "undefined" && module.exports)
    ? require("./sim.js") : root.HMP_SIM;

  /* ---------- código de sinalização (copiar/colar) ---------- */
  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlDecode(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  const STUN_SERVERS = [
    { urls: ["stun:stun.l.google.com:19302",
             "stun:stun1.l.google.com:19302"] },
    { urls: "stun:stun.cloudflare.com:3478" },
  ];
  /* TURN público de reserva (OpenRelay static auth, 0.7.6): só
     entra se nenhum par direto conectar — prioridade ICE do relay
     é a menor. Portas 80/443 e TLS p/ redes que bloqueiam
     UDP/portas altas. O host antigo openrelay.metered.ca (usuário/
     senha fixos openrelayproject) saiu do ar / virou blackhole e
     só atrasava o ICE: removido. A rota documentada hoje é
     staticauth.openrelay.metered.ca com auth-secret: username =
     timestamp Unix de expiração, credential =
     base64(HMAC-SHA1(segredo público, username)). O segredo é
     público na página oficial do Open Relay — não é chave nossa. */
  const TURN_HOST = "staticauth.openrelay.metered.ca";
  const TURN_SECRET = "openrelayprojectsecret";
  const TURN_URLS = [
    "turn:" + TURN_HOST + ":80?transport=udp",
    "turn:" + TURN_HOST + ":443?transport=udp",
    "turn:" + TURN_HOST + ":80?transport=tcp",
    "turn:" + TURN_HOST + ":443?transport=tcp",
    "turns:" + TURN_HOST + ":443?transport=tcp",
  ];
  const TURN_SERVERS = [{ urls: [...TURN_URLS] }];
  /* HMAC-SHA1 síncrono em JS puro: a criação do peer é síncrona e
     crypto.subtle (WebCrypto) é assíncrono e nem sempre existe
     (contexto não-seguro/file:// em alguns navegadores). Gerar
     aqui garante credencial fresca a cada peer novo sem quebrar
     sem crypto.subtle. Conferido contra vetor independente
     (Python hmac + openssl) no teste. */
  function sha1Bytes(bytes) {
    const ml = bytes.length;
    const withPad = (((ml + 9 + 63) >> 6) << 6);
    const msg = new Uint8Array(withPad);
    msg.set(bytes); msg[ml] = 0x80;
    const dv = new DataView(msg.buffer);
    dv.setUint32(withPad - 4, (ml * 8) >>> 0);
    dv.setUint32(withPad - 8, Math.floor(ml / 0x20000000));
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe,
        h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Uint32Array(80);
    const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
    for (let off = 0; off < withPad; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 80; i++)
        w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      let a = h0, b = h1, c = h2, d = h3, e = h4;
      for (let i = 0; i < 80; i++) {
        let f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        const tmp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = rotl(b, 30); b = a; a = tmp;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    const out = new Uint8Array(20), odv = new DataView(out.buffer);
    [h0, h1, h2, h3, h4].forEach((h, i) => odv.setUint32(i * 4, h));
    return out;
  }
  function hmacSha1Base64(secret, message) {
    const enc = new TextEncoder();
    let key = enc.encode(String(secret));
    if (key.length > 64) key = sha1Bytes(key);
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      const kb = i < key.length ? key[i] : 0;
      ipad[i] = kb ^ 0x36; opad[i] = kb ^ 0x5c;
    }
    const msg = enc.encode(String(message));
    const inner = new Uint8Array(64 + msg.length);
    inner.set(ipad); inner.set(msg, 64);
    const innerHash = sha1Bytes(inner);
    const outer = new Uint8Array(64 + innerHash.length);
    outer.set(opad); outer.set(innerHash, 64);
    const digest = sha1Bytes(outer);
    let bin = "";
    digest.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  /* Credencial fresca: expira ~1 h depois da geração. nowMs é
     injetável para teste; em produção é chamado a cada peer novo
     via iceServersForMode, então nunca é constante velha. */
  function turnCredential(nowMs) {
    const now = typeof nowMs === "number" ? nowMs : Date.now();
    /* 0.7.10: username = só o timestamp de expiração, formato
       exato que o Nextcloud Talk gera para este mesmo host/segredo.
       O sufixo ":label" da 0.7.9 é convenção coturn válida em
       tese, mas nunca foi provado contra o servidor da Metered —
       e relay não alocou em nenhum aparelho de Diego. */
    const username = String(Math.floor(now / 1000) + 3600);
    return { username, credential: hmacSha1Base64(TURN_SECRET, username) };
  }
  const normalizeNetMode = mode => mode === "internet" ? "internet" : "lan";
  function iceServersForMode(mode, nowMs) {
    /* 0.7.11 (pedido de Diego): LAN de verdade enxuto — só
       candidatos host, sem STUN/TURN e sem espera por relay; a
       coleta fecha rápido. Web mantém STUN+TURN (credencial
       gerada na hora). LAN-only NÃO resolve o PC que gera zero
       candidatos host (print 21 dez 14:38): quem resolve é o
       canal de reserva MQTT da sala (FallbackPeer abaixo). */
    if (normalizeNetMode(mode) === "lan") return [];
    const cred = turnCredential(nowMs);
    return [
      ...STUN_SERVERS.map(s => ({
        urls: Array.isArray(s.urls) ? [...s.urls] : s.urls })),
      /* 0.7.10: uma entrada por URL TURN — agrupadas, um transporte
         que falha (turns com TLS, UDP bloqueado) pode envenenar o
         gathering inteiro em alguns Chrome; separadas, cada uma
         aloca ou falha sozinha. */
      ...TURN_URLS.map(url => ({ urls: url,
        username: cred.username, credential: cred.credential })),
    ];
  }
  /* Configuração de reserva para a segunda tentativa quando o
     gathering fecha com ZERO candidatos (print Diego 21 dez
     13:37: anfitrião gathering complete, nenhum candidato local,
     ICE new — sem candidato local não há par possível). Mínima:
     1 STUN + TURN só TCP/TLS 443 (atravessa UDP bloqueado). */
  function iceServersFallback(nowMs) {
    const cred = turnCredential(nowMs);
    return [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "turn:" + TURN_HOST + ":443?transport=tcp",
        username: cred.username, credential: cred.credential },
      { urls: "turns:" + TURN_HOST + ":443?transport=tcp",
        username: cred.username, credential: cred.credential },
    ];
  }
  function candidateTypes(sdp) {
    const types = new Set();
    for (const m of String(sdp || "").matchAll(/\btyp\s+(host|srflx|prflx|relay)\b/g))
      types.add(m[1]);
    return [...types];
  }
  const hasSrflx = sdp => candidateTypes(sdp).includes("srflx");
  /* Código curto HMP2 (pedido de Diego: "senhazinha"): só campos
     essenciais do SDP (ufrag/pwd/fingerprint/setup/candidatos UDP),
     deflate-raw + base64url. Leitura do HMP1 antigo mantida. Sem
     CompressionStream (navegador velho), vai compacto sem deflate. */
  function compactSdp(kind, description, mode, trickle) {
    const sdp = String(description.sdp || "");
    const get = re => (sdp.match(re) || [])[1] || "";
    const ufrag = get(/a=ice-ufrag:(\S+)/), pwd = get(/a=ice-pwd:(\S+)/);
    const fp = get(/a=fingerprint:(\S+)\s+(\S+)/) ;
    const fpVal = (sdp.match(/a=fingerprint:\S+\s+(\S+)/) || [])[1] || "";
    const setup = get(/a=setup:(\S+)/) || (kind === "offer" ? "actpass" : "active");
    if (!ufrag || !pwd || !fpVal) return null;
    /* Candidatos: teto antigo de 6 na ordem do SDP podia cortar o
       endereço útil (PC com várias interfaces/IPv6 enche a lista
       antes do host IPv4/srflx/relay). Agora até 12, em rodízio
       por tipo (host, srflx, relay) para garantir um de cada, e
       dentro do tipo IPv4/.local antes de IPv6, link-local por
       último. */
    const byType = { host: [], srflx: [], relay: [], prflx: [] };
    const addrRank = ip => /^fe80:/i.test(ip) ? 2 : ip.includes(":") ? 1 : 0;
    for (const m of sdp.matchAll(/a=candidate:(\S+)[^\S\r\n]+(\d+)[^\S\r\n]+(\S+)[^\S\r\n]+(\d+)[^\S\r\n]+(\S+)[^\S\r\n]+(\d+)[^\S\r\n]+typ[^\S\r\n]+(\S+)((?:[^\S\r\n]+\S+[^\S\r\n]+\S+)*)/g)) {
      /* 0.7.2: candidato relay via TURN/TCP ou TLS é "tcp" com
         tcptype — o filtro antigo só-UDP descartava justamente o
         relay de reserva das redes que bloqueiam UDP. */
      const ext = {};
      for (const e of (m[8] || "").matchAll(/(\S+)\s+(\S+)/g)) ext[e[1]] = e[2];
      const bucket = byType[m[7]] || (byType[m[7]] = []);
      bucket.push({ rank: addrRank(m[5]),
        text: [m[1], m[2], m[4], m[5], m[6], m[7], ext.raddr || "",
          ext.rport || "", m[3].toLowerCase(), ext.tcptype || ""].join(",") });
    }
    for (const bucket of Object.values(byType))
      bucket.sort((a, b) => a.rank - b.rank);
    const cands = [];
    for (let round = 0; cands.length < 12; round++) {
      let added = false;
      for (const type of ["host", "srflx", "relay", "prflx"]) {
        const c = (byType[type] || [])[round];
        if (c && cands.length < 12) { cands.push(c.text); added = true; }
      }
      if (!added) break;
    }
    /* Trickle (sala): SDP sai na hora, candidatos vão depois pelo
       broker — pode sair sem nenhum candidato ainda. Manual espera
       o gathering, então continua levando os candidatos no código. */
    if (!cands.length && !trickle) return null;
    return [kind === "offer" ? "o" : "a",
      normalizeNetMode(mode) === "internet" ? "i" : "l",
      ufrag, pwd, fp, fpVal.replace(/:/g, ""), setup,
      cands.join(";"), trickle ? "t" : ""].join("|");
  }
  function expandSdp(payload) {
    const f = String(payload).split("|");
    if (f.length !== 8 && f.length !== 9)
      throw new Error("código corrompido ou incompleto");
    const [k, net, ufrag, pwd, fpAlgo, fpHex, setup, cands, trickleFlag] = f;
    const trickle = trickleFlag === "t";
    if (!/^[0-9a-fA-F]+$/.test(fpHex) || fpHex.length % 2)
      throw new Error("código corrompido ou incompleto");
    const fp = fpHex.match(/../g).join(":").toUpperCase();
    const candLines = cands.split(";").filter(Boolean).map(c => {
      const [found, comp, prio, ip, port, typ, raddr, rport, proto, tcptype] =
        c.split(",");
      return "a=candidate:" + found + " " + comp + " " + (proto || "udp") +
        " " + prio + " " + ip + " " + port + " typ " + typ +
        (raddr ? " raddr " + raddr + " rport " + rport : "") +
        (tcptype ? " tcptype " + tcptype : "");
    });
    if (!candLines.length && !trickle)
      throw new Error("código corrompido ou incompleto");
    /* Trickle: SEM a=end-of-candidates — com ele o Chrome pode
       ignorar candidato que chega depois pelo broker. */
    const sdp = ["v=0", "o=- 0 0 IN IP4 127.0.0.1", "s=-", "t=0 0",
      "a=group:BUNDLE 0", "a=msid-semantic: WMS",
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
      "c=IN IP4 0.0.0.0", ...candLines,
      ...(trickle ? [] : ["a=end-of-candidates"]),
      "a=ice-ufrag:" + ufrag, "a=ice-pwd:" + pwd,
      "a=ice-options:trickle",
      "a=fingerprint:" + fpAlgo + " " + fp,
      "a=setup:" + setup, "a=mid:0", "a=sctp-port:5000",
      "a=max-message-size:262144", ""].join("\r\n");
    return { type: k === "o" ? "offer" : "answer",
      kind: k === "o" ? "offer" : "answer", sdp,
      net: net === "i" ? "internet" : "lan", trickle,
      candidateTypes: candidateTypes(sdp) };
  }
  async function deflateBytes(str) {
    if (typeof CompressionStream === "undefined") return null;
    const stream = new Blob([str]).stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function inflateBytes(bytes) {
    const stream = new Blob([bytes]).stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(stream).text();
  }
  const bytesToB64url = bytes => {
    let bin = "";
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const b64urlToBytes = s => {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  };
  async function encodeSignal(kind, description, mode, opts) {
    const trickle = !!(opts && opts.trickle);
    /* 0.7.3 (teste real no site 0.7.2): convite manual saiu como
       HMP1 sem NENHUM a=candidate — compactSdp devolvia null por
       falta de candidatos e o fallback HMP1 empacotava o SDP vazio
       do mesmo jeito: código inútil com cara de pronto. Manual é
       SDP fechado: sem candidato, erro claro em vez de código. */
    if (!trickle && !candidateTypes(description && description.sdp).length)
      throw new Error("nenhum candidato de rede (host/srflx/relay) foi " +
        "descoberto neste aparelho — o código sairia sem endereço " +
        "nenhum e nunca conectaria. Confira a rede/Wi-Fi e tente " +
        "gerar de novo, ou entre pela lista de salas.");
    const compact = compactSdp(kind, description, mode, trickle);
    if (!compact) // SDP sem campos essenciais: formato antigo inteiro
      return "HMP1." + b64urlEncode(JSON.stringify({
        v: 1, kind, net: normalizeNetMode(mode),
        type: description.type, sdp: description.sdp }));
    try {
      const z = await deflateBytes(compact);
      if (z) return "HMP2.z" + bytesToB64url(z);
    } catch (e) { /* cai para compacto sem deflate */ }
    return "HMP2.p" + b64urlEncode(compact);
  }
  async function decodeSignal(code, expectKind) {
    if (typeof code !== "string") throw new Error("código inválido");
    const clean = code.trim().replace(/\s+/g, "");
    let obj = null;
    try {
      if (clean.startsWith("HMP2.z"))
        obj = expandSdp(await inflateBytes(b64urlToBytes(clean.slice(6))));
      else if (clean.startsWith("HMP2.p"))
        obj = expandSdp(b64urlDecode(clean.slice(6)));
      else if (clean.startsWith("HMP1.")) {
        const o = JSON.parse(b64urlDecode(clean.slice(5)));
        if (!o || o.v !== 1 || typeof o.sdp !== "string" ||
            o.sdp.length > 65536 || !o.sdp.includes("m=application") ||
            !["offer", "answer"].includes(o.type))
          throw new Error("bad");
        /* HMP1 é sempre manual (trickle só existe no HMP2): sem
           candidato é o código inútil da 0.7.2 — rejeita com o
           motivo em vez de tentar conectar no vazio. */
        if (!candidateTypes(o.sdp).length)
          throw new Error("nocand");
        obj = { type: o.type, kind: o.kind, sdp: o.sdp,
          net: normalizeNetMode(o.net),
          candidateTypes: candidateTypes(o.sdp) };
      } else throw new Error("prefix");
    } catch (e) {
      if (e && e.message === "prefix")
        throw new Error("código não reconhecido (deve começar por HMP2. ou HMP1.)");
      if (e && e.message === "nocand")
        throw new Error("esse código não tem nenhum candidato de rede " +
          "(saiu sem endereço de ligação) — peça ao outro jogador " +
          "para gerar um código novo na versão atual.");
      throw new Error("código corrompido ou incompleto");
    }
    if (expectKind && obj.kind !== expectKind)
      throw new Error(expectKind === "answer"
        ? "esse código é um convite (offer), não uma resposta — peça o código de resposta ao outro jogador"
        : "esse código é uma resposta, não um convite — peça o código de convite ao anfitrião");
    return obj;
  }

  /* ---------- mensagens do protocolo ---------- */
  const MSG_TYPES = new Set(["hello", "welcome", "lobby", "ready", "shirt", "profile",
    "start", "cmd", "snap", "chat", "emoji", "notice", "error", "ping", "pong",
    "returnLobby", "leaveGame", "debugLines"]);
  /* Quadro de emotes do HUD (Diego 22 dez 2026 19:18-19:21):
     artwork no estilo do jogo, personagens do jogo em balão de fala
     (data/hud/emote-<id>.png HD 480x384, arte própria do build).
     Sincroniza pelo id do emote; lista fechada: o anfitrião só
     retransmite emote daqui. Limite (Diego 19:41): 1 emote a cada
     3 s por jogador, validado aqui por remetente. */
  const EMOTES = ["lider-canto", "hool-risada", "supporter-choro",
    "hool-soco", "hool-tijolo", "bulch-furia", "rat-medo",
    "raver-danca", "supporter-bebado", "police-preso", "riot-para",
    "biker-moto", "biker-atropela", "chick-coracao", "suit-dinheiro",
    "lider-taca", "rat-arromba", "hool-molotov"];
  const EMOTE_COOLDOWN_MS = 3000;
  function parseMsg(raw) {
    if (typeof raw !== "string" || raw.length > 262144) return null;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return null; }
    if (!m || !MSG_TYPES.has(m.t)) return null;
    return m;
  }
  const cleanName = (s, fallback) =>
    (String(s || "").replace(/[\x00-\x1f<>]/g, "").trim().slice(0, 24) || fallback);
  const cleanShirt = s => (Number.isInteger(s) && s >= 0 && s <= 24) ? s : 0; // 24 = aleatório
  /* 22 originais + 61 escudos brasileiros (categorias de Diego);
     EMBLEM_RANDOM é a opção aleatório, depois do último. */
  const EMBLEM_COUNT = 83, EMBLEM_RANDOM = 83;
  const cleanEmblem = s =>
    (Number.isInteger(s) && s >= 0 && s <= EMBLEM_RANDOM) ? s : 0;
  const cleanToken = s => (typeof s === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(s)) ? s : null;

  /* ---------- lobby / sessão do host ---------- */
  class HostSession {
    constructor(opts) {
      this.send = opts.send;             // (clientId, msgObj) => void; clientId 'host' = local
      this.onEvent = opts.onEvent || (() => {});
      this.config = Object.assign(
        { mapId: "mp2", leaders: 1, cash: 1000, slots: 4, police: true, mode: "lastman", scoreLimit: 1000000, timeLimit: 0 }, opts.config || {});
      this.players = [];
      this.game = null;
      // linhas do depurador F2 por mapa (só o anfitrião edita)
      this.debugLinesByMap = {};
      if (opts.debugLinesByMap && typeof opts.debugLinesByMap === "object")
        for (const [mapId, lines] of Object.entries(opts.debugLinesByMap))
          this.debugLinesByMap[String(mapId).slice(0, 32)] =
            SIM.validateDebugLines(lines);
      this._now = opts.now || (() => Date.now());
      this._emoteAt = new Map(); // playerId -> último emote (cooldown 3 s)
      this.seq = 1;
      const hp = this._addPlayer("host", opts.host || {}, true, false);
      hp.ready = true;
    }
    _resolveUnique(field, desired, total, excludeId) {
      const used = new Set(this.players.filter(p => p.id !== excludeId).map(p => p[field]));
      if (!used.has(desired)) return { value: desired, changed: false };
      for (let k = 1; k < total; k++) {
        const v = (desired + k) % total;
        if (!used.has(v)) return { value: v, changed: true };
      }
      return { value: desired, changed: false };
    }
    _randomFree(field, total, excludeId) {
      const used = new Set(this.players.filter(p => p.id !== excludeId).map(p => p[field]));
      const free = [...Array(total).keys()].filter(v => !used.has(v));
      return free.length ? free[Math.floor(Math.random() * free.length)] : 0;
    }
    _resolveShirt(desired, excludeId) {
      if (desired === 24) return { shirt: this._randomFree("shirt", 24, excludeId), changed: false, random: true };
      const r = this._resolveUnique("shirt", desired, 24, excludeId);
      return { shirt: r.value, changed: r.changed, random: false };
    }
    _resolveEmblem(desired, excludeId) {
      if (desired === EMBLEM_RANDOM) return { emblem: this._randomFree("emblem", EMBLEM_COUNT, excludeId), changed: false, random: true };
      const r = this._resolveUnique("emblem", desired, EMBLEM_COUNT, excludeId);
      return { emblem: r.value, changed: r.changed, random: false };
    }
    _rerollRandom() { // sorteia ao começar, sem repetir entre jogadores
      for (const p of this.players) {
        if (p.shirtRandom) p.shirt = this._randomFree("shirt", 24, p.id);
        if (p.emblemRandom) p.emblem = this._randomFree("emblem", EMBLEM_COUNT, p.id);
      }
    }
    _addPlayer(clientId, hello, isHost, cpu) {
      const id = isHost ? "p1" : "p" + (++this.seq);
      const desired = cleanShirt(hello.shirt);
      const { shirt, changed, random: shirtRandom } = this._resolveShirt(desired, null);
      const desiredEmblem = hello.emblem === undefined
        ? (this.players.length * 3) % 22 : cleanEmblem(hello.emblem);
      const er = this._resolveEmblem(desiredEmblem, null);
      const p = {
        id, clientId, host: !!isHost, cpu: !!cpu, ready: !!cpu,
        name: cleanName(hello.name, cpu ? "CPU" : "Jogador"),
        team: cleanName(hello.team, ""),
        shirt, emblem: er.emblem, shirtRandom: !!shirtRandom, emblemRandom: !!er.random,
        token: cleanToken(hello.token),
      };
      if (!p.team) p.team = p.name;
      this.players.push(p);
      if (changed)
        this.onEvent({ t: "shirtChanged", player: p, from: desired, to: shirt });
      if (er.changed)
        this.onEvent({ t: "emblemChanged", player: p, from: desiredEmblem, to: er.emblem });
      return p;
    }
    lobbyState() {
      return {
        config: Object.assign({}, this.config),
        started: !!this.game,
        players: this.players.map(p => ({
          id: p.id, name: p.name, team: p.team, shirt: p.shirt, emblem: p.emblem,
          shirtRandom: !!p.shirtRandom, emblemRandom: !!p.emblemRandom,
          cpu: p.cpu, host: p.host, ready: p.ready,
        })),
      };
    }
    broadcast(msg, exceptClientId) {
      for (const p of this.players) {
        if (p.cpu || p.clientId === exceptClientId) continue;
        this.send(p.clientId, msg);
      }
    }
    broadcastLobby() { this.broadcast({ t: "lobby", lobby: this.lobbyState() }); }
    notice(text) { this.broadcast({ t: "notice", text }); this.onEvent({ t: "notice", text }); }

    addClient(clientId, hello) {
      // reconexão básica: mesmo token (guardado no aparelho) retoma o
      // time, no lobby ou no meio da partida (CPU tinha assumido)
      const token = cleanToken(hello && hello.token);
      const back = token && this.players.find(x => !x.host && x.token === token);
      if (back) {
        back.clientId = clientId; back.cpu = false;
        this.send(clientId, { t: "welcome", yourId: back.id, lobby: this.lobbyState() });
        if (this.game) {
          const gp = this.game.players.find(x => x.id === back.id);
          if (gp) { gp.connected = true; gp.cpu = false; }
          this.send(clientId, { t: "start", mapId: this.config.mapId,
            config: Object.assign({}, this.config),
            players: this.lobbyState().players,
            debugLines: this.debugLinesFor(this.config.mapId) });
          this.send(clientId, { t: "snap", snap: SIM.snapshot(this.game) });
        }
        this.notice(back.name + " reconectou.");
        this.broadcastLobby();
        return back;
      }
      if (this.game) { this.send(clientId, { t: "error", text: "a partida já começou" }); return null; }
      if (this.players.length >= this.config.slots) {
        this.send(clientId, { t: "error", text: "sala cheia (" + this.config.slots + " jogadores)" });
        return null;
      }
      const p = this._addPlayer(clientId, hello || {}, false, false);
      this.send(clientId, { t: "welcome", yourId: p.id, lobby: this.lobbyState() });
      this.notice(p.name + " entrou na sala.");
      this.broadcastLobby();
      return p;
    }
    addCpu(hello) {
      if (this.game || this.players.length >= this.config.slots) return null;
      const names = ["CPU Riva", "CPU Bando", "CPU Torcida"];
      const p = this._addPlayer("cpu:" + this.seq,
        Object.assign({ name: names[this.players.length % names.length],
          shirt: this.players.length * 4, emblem: (this.players.length * 5 + 2) % 22 }, hello || {}),
        false, true);
      this.broadcastLobby();
      return p;
    }
    /* 0.7.11 (regra de Diego): sala multiplayer nasce sem CPU.
       Remove silencioso — sem notice ("CPU Bando saiu da sala."
       vazando era o sintoma) — e republica o lobby. */
    removeCpus() {
      const before = this.players.length;
      this.players = this.players.filter(p => !p.cpu || p.host);
      if (this.players.length !== before) this.broadcastLobby();
      return before - this.players.length;
    }
    removePlayer(playerId) {
      const i = this.players.findIndex(p => p.id === playerId && !p.host);
      if (i < 0 || this.game) return false;
      const [p] = this.players.splice(i, 1);
      if (!p.cpu) this.send(p.clientId, { t: "error", text: "você foi removido da sala pelo anfitrião" });
      this.notice(p.name + " saiu da sala.");
      this.broadcastLobby();
      return true;
    }
    setConfig(patch) {
      if (this.game) return false;
      const c = this.config;
      if (patch.mapId) c.mapId = String(patch.mapId);
      if (patch.leaders) c.leaders = Math.min(3, Math.max(1, patch.leaders | 0));
      if (patch.cash !== undefined) c.cash = Math.min(10000, Math.max(0, patch.cash | 0));
      if (patch.slots) c.slots = Math.min(4, Math.max(2, patch.slots | 0));
      if (patch.police !== undefined) c.police = !!patch.police;
      this.broadcastLobby();
      return true;
    }
    setHostProfile(profile) { this._setProfile(this.players[0], profile); }
    _setProfile(p, profile) {
      if (!p || this.game) return;
      if (profile.name !== undefined) p.name = cleanName(profile.name, p.name);
      if (profile.team !== undefined) p.team = cleanName(profile.team, p.team);
      if (profile.shirt !== undefined) {
        const desired = cleanShirt(profile.shirt);
        const { shirt, changed, random } = this._resolveShirt(desired, p.id);
        p.shirt = shirt; p.shirtRandom = !!random;
        if (changed) {
          const text = "Camisa já usada por outro jogador — " + p.name + " ficou com outra camisa.";
          this.send(p.clientId, { t: "notice", text });
          this.onEvent({ t: "notice", text });
        }
      }
      if (profile.emblem !== undefined) {
        const desired = cleanEmblem(profile.emblem);
        const { emblem, changed, random } = this._resolveEmblem(desired, p.id);
        p.emblem = emblem; p.emblemRandom = !!random;
        if (changed) {
          const text = "Emblema já usado por outro jogador — " + p.name + " ficou com outro emblema.";
          this.send(p.clientId, { t: "notice", text });
          this.onEvent({ t: "notice", text });
          this.onEvent({ t: "emblemChanged", player: p, from: desired, to: emblem });
        }
      }
      this.broadcastLobby();
    }
    /* Depurador F2: só o anfitrião define as linhas. Guardadas por mapa
       (valem na próxima partida e ao voltar ao lobby); durante a partida
       aplicam na simulação autoritativa e vão aos clientes. */
    setDebugLines(mapId, lines, map) {
      const id = String(mapId || (this.game && this.game.mapId) ||
        this.config.mapId).slice(0, 32);
      const clean = SIM.validateDebugLines(lines, map ||
        (this.game && this.game.mapId === id ? this.game.map : null));
      this.debugLinesByMap[id] = clean;
      if (this.game && this.game.mapId === id) {
        SIM.setDebugLines(this.game, clean);
        this.broadcast({ t: "debugLines", mapId: id, lines: clean });
      }
      this.onEvent({ t: "debugLines", mapId: id, lines: clean });
      return clean;
    }
    debugLinesFor(mapId) {
      return this.debugLinesByMap[mapId] || [];
    }
    humanCount() { return this.players.filter(p => !p.cpu).length; }
    /* 0.7.12: anfitrião também alterna o próprio pronto; broadcast
       reflete na lista dos convidados pelos dois transportes. */
    setReady(ready) {
      const hp = this.players.find(p => p.host);
      if (!hp || this.game) return false;
      hp.ready = !!ready;
      this.broadcastLobby();
      return true;
    }
    /* Regra de Diego (21 dez 2026): no multiplayer a partida só
       começa com 2 jogadores humanos; CPU na sala não substitui o
       segundo humano. Solo (Jogar sozinho) não usa esta trava. */
    canStart(opts) {
      if (this.game || this.players.length < 2 ||
          !this.players.every(p => p.cpu || p.ready)) return false;
      if (opts && opts.requireTwoHumans && this.humanCount() < 2)
        return false;
      return true;
    }
    start(map, opts) {
      if (opts && opts.requireTwoHumans && this.humanCount() < 2)
        return { ok: false, error: "Aguardando outro jogador — " +
          "a partida multiplayer precisa de 2 jogadores. " +
          "CPU na sala não conta como segundo jogador; para jogar " +
          "sozinho, use Jogar sozinho (CPU)." };
      if (!this.canStart(opts))
        return { ok: false, error: "faltam jogadores prontos (mínimo 2, todos prontos)" };
      this._rerollRandom();
      const debugLines = SIM.validateDebugLines(
        this.debugLinesByMap[map.id] || [], map);
      this.debugLinesByMap[map.id] = debugLines;
      this.game = SIM.createGame(map,
        { leaders: this.config.leaders, cash: this.config.cash, police: this.config.police,
          mode: this.config.mode, scoreLimit: this.config.scoreLimit,
          timeLimit: this.config.timeLimit, debugLines },
        this.players.map(p => ({ id: p.id, name: p.name, team: p.team, shirt: p.shirt,
          emblem: p.emblem, cpu: p.cpu })));
      this.broadcast({
        t: "start", mapId: this.config.mapId, config: Object.assign({}, this.config),
        players: this.lobbyState().players, debugLines,
      });
      this.onEvent({ t: "started" });
      return { ok: true };
    }
    /* História solo: jogador + torcida rival CPU da fase, unidades e
       dinheiro originais do arquivo. Sem clientes remotos. */
    startStory(map, me, rival) {
      this.game = null;
      this.players = [];
      this.seq = 1;
      const hp = this._addPlayer("host", me || {}, true, false);
      hp.ready = true;
      const rp = this._addPlayer("cpu-story", rival || {}, false, true);
      rp.ready = true;
      this._rerollRandom();
      this.config.mapId = map.id;
      const debugLines = SIM.validateDebugLines(
        this.debugLinesByMap[map.id] || [], map);
      this.debugLinesByMap[map.id] = debugLines;
      const cashOf = slot => map.teams && map.teams[slot]
        ? map.teams[slot].cash : 1000;
      this.game = SIM.createGame(map,
        { story: true, police: false, debugLines,
          cashById: { p1: cashOf(1), p2: cashOf(2) } },
        this.players.map(p => ({ id: p.id, name: p.name, team: p.team,
          shirt: p.shirt, emblem: p.emblem, cpu: p.cpu })));
      this.onEvent({ t: "started", story: true });
      return this.lobbyState().players;
    }
    /* Anfitrião encerra a partida e volta todos à mesma sala, sem fechar
       peers: perfil/camisa/emblema/mapa/config/CPU ficam; clientes humanos
       precisam marcar pronto de novo para a próxima partida. */
    returnToLobby() {
      const hadGame = !!this.game;
      this.game = null;
      this.players.forEach(p => { p.ready = !!(p.host || p.cpu); });
      const lobby = this.lobbyState();
      this.broadcast({ t: "returnLobby", lobby });
      this.onEvent({ t: "returnLobby", lobby });
      return { ok: true, hadGame };
    }
    handle(clientId, msg) {
      const p = this.players.find(x => x.clientId === clientId);
      if (!p || !msg) return;
      if (msg.t === "ready" && !this.game) { p.ready = !!msg.ready; this.broadcastLobby(); }
      else if (msg.t === "profile" || msg.t === "shirt") this._setProfile(p, msg);
      else if (msg.t === "chat") {
        const text = String(msg.text || "").replace(/[\x00-\x1f]/g, "").trim().slice(0, 200);
        if (text) {
          const m = { t: "chat", from: p.id, name: p.name, shirt: p.shirt, emblem: p.emblem, text };
          this.broadcast(m);
          this.onEvent(m);
        }
      } else if (msg.t === "emoji") {
        const now = this._now();
        if (EMOTES.includes(msg.emote) &&
            now - (this._emoteAt.get(p.id) || -EMOTE_COOLDOWN_MS) >=
              EMOTE_COOLDOWN_MS) {
          this._emoteAt.set(p.id, now);
          const m = { t: "emoji", from: p.id, name: p.name, shirt: p.shirt,
            emblem: p.emblem, emote: msg.emote };
          this.broadcast(m);
          this.onEvent(m);
        }
      } else if (msg.t === "cmd" && this.game) {
        const r = SIM.applyCommand(this.game, p.id, msg.cmd);
        if (!r.ok) this.send(clientId, { t: "notice", text: r.error });
      } else if (msg.t === "debugLines") {
        // cliente não edita o depurador: só o anfitrião define as linhas
        this.send(clientId, { t: "notice",
          text: "Depurador: só o anfitrião edita as linhas de colisão." });
      } else if (msg.t === "leaveGame") this.disconnect(clientId, true);
      else if (msg.t === "ping") this.send(clientId, { t: "pong", ts: msg.ts });
    }
    hostCommand(cmd) {
      if (!this.game) return { ok: false, error: "sem partida" };
      return SIM.applyCommand(this.game, "p1", cmd);
    }
    hostChat(text) { this.handle("host", { t: "chat", text }); }
    hostEmoji(emote) { this.handle("host", { t: "emoji", emote }); }
    tick(dt) {
      if (!this.game) return null;
      SIM.step(this.game, dt);
      const snap = SIM.snapshot(this.game);
      this.broadcast({ t: "snap", snap });
      return snap;
    }
    disconnect(clientId, voluntary) {
      const p = this.players.find(x => x.clientId === clientId);
      if (!p) return;
      if (!this.game) {
        this.players = this.players.filter(x => x !== p);
        this.notice(p.name + " saiu da sala.");
        this.broadcastLobby();
      } else {
        // não trava a partida: a CPU assume o time de quem caiu
        const gp = this.game.players.find(x => x.id === p.id);
        if (gp && gp.connected) {
          gp.connected = false; gp.cpu = true; p.cpu = true; p.ready = true;
          this.notice(p.name + (voluntary ? " voltou ao lobby" : " desconectou") +
            " — a CPU assumiu o time dele.");
        }
      }
    }
  }

  /* ---------- sessão do cliente ---------- */
  class ClientSession {
    constructor(opts) {
      this.send = opts.send;
      this.onEvent = opts.onEvent || (() => {});
      this.yourId = null;
      this.lobby = null;
      this.started = null;   // {mapId, config, players}
      this.snapPrev = null; this.snap = null; this.snapAt = 0;
      this.debugLines = []; this.debugMapId = null;
    }
    hello(profile) {
      this.send({ t: "hello", name: profile.name, team: profile.team,
        shirt: profile.shirt, emblem: profile.emblem,
        token: cleanToken(profile.token) || undefined });
    }
    setReady(ready) { this.send({ t: "ready", ready: !!ready }); }
    setProfile(profile) { this.send(Object.assign({ t: "profile" }, profile)); }
    command(cmd) { this.send({ t: "cmd", cmd }); }
    chat(text) { this.send({ t: "chat", text }); }
    emoji(emote) { this.send({ t: "emoji", emote }); }
    /* Cliente volta ao lobby por conta própria: avisa o anfitrião (CPU
       assume o time se a partida continua) e limpa a sessão local. */
    leaveGame() {
      try { this.send({ t: "leaveGame" }); } catch (e) { /* peer já fechado */ }
      this.yourId = null; this.lobby = null; this.started = null;
      this.snapPrev = null; this.snap = null; this.snapAt = 0;
      this.debugLines = []; this.debugMapId = null;
    }
    handle(msg) {
      if (!msg) return;
      if (msg.t === "welcome") { this.yourId = msg.yourId; this.lobby = msg.lobby; }
      else if (msg.t === "lobby") this.lobby = msg.lobby;
      else if (msg.t === "start") {
        this.started = msg;
        this.debugMapId = typeof msg.mapId === "string" ? msg.mapId : null;
        this.debugLines = SIM.validateDebugLines(msg.debugLines);
      } else if (msg.t === "debugLines") {
        // linhas do anfitrião: validar antes de aplicar/renderizar
        this.debugMapId = typeof msg.mapId === "string" ? msg.mapId : null;
        this.debugLines = SIM.validateDebugLines(msg.lines);
        msg.lines = this.debugLines;
      }
      else if (msg.t === "returnLobby") {
        this.lobby = msg.lobby; this.started = null;
        this.snapPrev = null; this.snap = null; this.snapAt = 0;
      }
      else if (msg.t === "snap") { this.snapPrev = this.snap; this.snap = msg.snap; this.snapAt = Date.now(); }
      this.onEvent(msg);
    }
  }

  /* ---------- WebRTC (browser) ---------- */
  function waitIce(pc, timeoutMs) {
    return new Promise(resolve => {
      if (pc.iceGatheringState === "complete")
        return resolve({ complete: true, timedOut: false });
      let done = false;
      const started = Date.now();
      const finish = timedOut => {
        if (done) return;
        done = true;
        clearTimeout(to); clearInterval(poll);
        resolve({ complete: pc.iceGatheringState === "complete", timedOut });
      };
      const to = setTimeout(() => finish(true), timeoutMs || 8000);
      pc.addEventListener("icegatheringstatechange", () => {
        if (pc.iceGatheringState === "complete") finish(false);
      });
      /* Convite manual (sem trickle): o SDP fechado precisa levar
         o relay junto. 0.7.2: host+srflx só sai após 5 s — a saída
         aos 3 s da 0.7.1 podia mandar o código antes de o TURN
         responder e a reserva nunca existia. Sala usa trickle e
         não passa por aqui. */
      const poll = setInterval(() => {
        const sdp = pc.localDescription && pc.localDescription.sdp;
        const types = candidateTypes(sdp);
        const elapsed = Date.now() - started;
        if (types.includes("relay") && elapsed >= 1200)
          finish(false);
        else if (types.includes("srflx") && elapsed >= 5000)
          finish(false);
      }, 150);
      if (poll.unref) poll.unref();
    });
  }
  const candTypeOf = cand => {
    const m = /\btyp\s+(host|srflx|prflx|relay)\b/.exec(String(cand || ""));
    return m ? m[1] : null;
  };
  function wirePeer(pc, channel, peer) {
    peer.channel = channel;
    channel.onopen = () => {
      peer.diag.channel = "open";
      peer._collectSelectedPair();
      peer.onopen && peer.onopen();
    };
    channel.onclose = () => peer.onclose && peer.onclose();
    channel.onerror = e => peer.onerror && peer.onerror(e);
    channel.onmessage = e => peer.onmessage && peer.onmessage(e.data);
    pc.onconnectionstatechange = () => {
      peer.diag.connState = pc.connectionState;
      peer.onstate && peer.onstate(pc.connectionState);
    };
    pc.oniceconnectionstatechange = () => {
      peer.diag.iceState = pc.iceConnectionState;
      peer.onstate && peer.onstate(pc.iceConnectionState);
    };
  }
  function basePeer(opts) {
    opts = opts || {};
    const mode = normalizeNetMode(opts.mode);
    const RTCPeerConnectionCtor = opts.RTCPeerConnection ||
      root.RTCPeerConnection ||
      (typeof RTCPeerConnection !== "undefined" ? RTCPeerConnection : null);
    if (!RTCPeerConnectionCtor)
      throw new Error("WebRTC não disponível neste navegador/contexto. Abra a página por file:// ou http://localhost (não por IP da LAN em http).");
    const pc = new RTCPeerConnectionCtor({
      iceServers: opts.iceServers || iceServersForMode(mode),
      /* 0.7.10: sem iceCandidatePoolSize. Com pool, o gathering
         começa na construção e candidato pré-colhido pode não
         virar evento onicecandidate em alguns Chrome — o peer
         fica com zero candidatos locais e gathering complete,
         exatamente o diagnóstico do anfitrião de Diego. Sem
         pool, gathering começa no setLocalDescription e todo
         candidato passa pelo handler abaixo. */
      iceCandidatePoolSize: 0,
    });
    const peer = {
      pc, channel: null, netMode: mode, ice: null, warning: null,
      transport: "webrtc",
      onopen: null, onclose: null, onmessage: null, onstate: null, onerror: null,
      onLocalCandidate: (opts && opts.onLocalCandidate) || null,
      localCandidates: [], _pendingRemote: [], _remoteSeen: new Set(),
      diag: { localTypes: [], remoteTypes: [], iceState: "new",
        connState: "new", gathering: "new", channel: "connecting",
        selectedPair: null, remoteAdded: 0, remoteErrors: 0,
        rawCandidates: 0, candErrors: [], retries: 0 },
      diagText() {
        const d = this.diag;
        return "modo " + (this.netMode === "internet" ? "Web" : "LAN") +
          " · transporte " + (this.transport === "mqtt"
            ? "servidor de apresentação (reserva)" : "WebRTC") +
          " · candidatos locais " + (d.localTypes.join("/") || "nenhum") +
          " · remotos " + (d.remoteTypes.join("/") || "nenhum") +
          " · relay local " +
          (d.localTypes.includes("relay") ? "sim" : "não") +
          " (" + d.remoteAdded + " aplicados" +
          (d.remoteErrors ? ", " + d.remoteErrors + " recusados" : "") + ")" +
          " · ICE " + d.iceState + " · conexão " + d.connState +
          " · gathering " + d.gathering +
          " · eventos cand " + d.rawCandidates +
          (d.retries ? " · retry " + d.retries : "") +
          (d.candErrors.length
            ? " · erros ICE " + d.candErrors.join(" | ") : "") +
          (d.selectedPair ? " · par " + d.selectedPair : "");
      },
      async _collectSelectedPair() {
        try {
          if (!pc.getStats) return;
          const stats = await pc.getStats();
          const byId = {};
          stats.forEach(r => { byId[r.id] = r; });
          stats.forEach(r => {
            if (r.type === "candidate-pair" &&
                (r.nominated || r.state === "succeeded") &&
                byId[r.localCandidateId] && byId[r.remoteCandidateId])
              this.diag.selectedPair =
                byId[r.localCandidateId].candidateType + "↔" +
                byId[r.remoteCandidateId].candidateType;
          });
          if (this.ondiag) this.ondiag(this.diagText());
        } catch (e) { /* diagnóstico é bônus */ }
      },
      /* Candidato trickle do outro lado: buffer até a descrição
         remota existir; duplicado (reenvio/multi-broker) ignorado. */
      async addRemoteCandidate(cand) {
        if (!cand || typeof cand.candidate !== "string" ||
            cand.candidate.length > 512 ||
            !cand.candidate.startsWith("candidate:")) return false;
        if (this._remoteSeen.has(cand.candidate)) return false;
        this._remoteSeen.add(cand.candidate);
        const t = candTypeOf(cand.candidate);
        if (t && !this.diag.remoteTypes.includes(t))
          this.diag.remoteTypes.push(t);
        if (!pc.remoteDescription) { this._pendingRemote.push(cand); return true; }
        return this._applyRemote(cand);
      },
      async _applyRemote(cand) {
        try {
          await pc.addIceCandidate({ candidate: cand.candidate,
            sdpMid: cand.sdpMid || "0",
            sdpMLineIndex: cand.sdpMLineIndex ?? 0,
            usernameFragment: cand.usernameFragment || undefined });
          this.diag.remoteAdded++;
          if (this.ondiag) this.ondiag(this.diagText());
          return true;
        } catch (e) {
          this.diag.remoteErrors++;
          if (this.ondiag) this.ondiag(this.diagText());
          return false;
        }
      },
      async _flushRemote() {
        const pending = this._pendingRemote.splice(0);
        for (const cand of pending) await this._applyRemote(cand);
      },
      ondiag: null,
      send(obj) {
        if (this.channel && this.channel.readyState === "open")
          this.channel.send(typeof obj === "string" ? obj : JSON.stringify(obj));
      },
      close() { try { this.channel && this.channel.close(); } catch (e) {} try { pc.close(); } catch (e) {} },
    };
    /* 0.7.10: erro de gathering (STUN/TURN recusando, DNS, 401
       de credencial) vai para o diagnóstico copiável — antes era
       só "relay local não", sem dizer por quê. */
    pc.onicecandidateerror = e => {
      if (!e) return;
      const host = String(e.url || "").replace(/^(turns?|stun):/, "")
        .split(/[?:]/)[0];
      const item = (e.errorCode || "?") + " " + (host || "ice") +
        (e.errorText ? ": " + String(e.errorText).slice(0, 60) : "");
      if (!peer.diag.candErrors.includes(item) &&
          peer.diag.candErrors.length < 4)
        peer.diag.candErrors.push(item);
      if (peer.ondiag) peer.ondiag(peer.diagText());
    };
    pc.onicecandidate = e => {
      peer.diag.rawCandidates++;
      if (!e || !e.candidate || !e.candidate.candidate) return;
      const cand = { candidate: e.candidate.candidate,
        sdpMid: e.candidate.sdpMid || "0",
        sdpMLineIndex: e.candidate.sdpMLineIndex ?? 0,
        usernameFragment: e.candidate.usernameFragment || undefined };
      if (!peer.localCandidates.some(c => c.candidate === cand.candidate))
        peer.localCandidates.push(cand);
      const t = candTypeOf(cand.candidate);
      if (t && !peer.diag.localTypes.includes(t)) peer.diag.localTypes.push(t);
      if (peer.ondiag) peer.ondiag(peer.diagText());
      if (peer.onLocalCandidate) peer.onLocalCandidate(cand);
    };
    pc.onicegatheringstatechange = () => {
      peer.diag.gathering = pc.iceGatheringState;
      if (peer.ondiag) peer.ondiag(peer.diagText());
    };
    return peer;
  }
  /* SDP manual com TODOS os candidatos colhidos: o localDescription
     nem sempre já traz os candidatos que chegaram por onicecandidate
     (0.7.3: convite saiu sem nenhum). Mescla os que faltam. */
  function sdpWithLocalCandidates(peer) {
    const desc = peer.pc.localDescription || {};
    let sdp = String(desc.sdp || "");
    for (const c of peer.localCandidates || []) {
      const line = "a=" + c.candidate;
      if (!sdp.includes(line))
        sdp = sdp.replace(/a=ice-ufrag:/, line + "\r\na=ice-ufrag:");
    }
    return { type: desc.type, sdp };
  }
  async function finishIce(peer, opts) {
    const mode = peer.netMode;
    if (opts && opts.onIceState)
      opts.onIceState(mode === "internet" ? "discovering" : "gathering");
    const timeout = opts && opts.iceTimeoutMs !== undefined
      ? opts.iceTimeoutMs : 8000;
    const result = await waitIce(peer.pc, timeout);
    const sdp = sdpWithLocalCandidates(peer).sdp;
    peer.ice = {
      mode, complete: result.complete, timedOut: result.timedOut,
      candidateTypes: candidateTypes(sdp), hasSrflx: hasSrflx(sdp),
      hasRelay: candidateTypes(sdp).includes("relay"),
    };
    if (!peer.ice.candidateTypes.length) {
      /* Gathering acabou (ou estourou o tempo) sem candidato
         nenhum: nem host. Código manual assim nunca conecta —
         falha clara em vez de código inútil (0.7.3). */
      peer.close();
      throw new Error("nenhum candidato de rede (host/srflx/relay) foi " +
        "descoberto neste aparelho — o código sairia sem endereço " +
        "nenhum e nunca conectaria. Confira a rede/Wi-Fi e tente " +
        "gerar de novo, ou entre pela lista de salas.");
    }
    if (mode === "internet" && !peer.ice.hasSrflx && !peer.ice.hasRelay) {
      peer.warning = "Só endereço local (STUN/TURN não responderam; " +
        "pode bloquear fora do mesmo Wi-Fi). Código gerado para tentar.";
    }
    if (opts && opts.onIceState) opts.onIceState("done", peer.ice);
    return peer.ice;
  }
  function assertModeMatches(signal, mode, what) {
    const expected = normalizeNetMode(mode);
    if (signal.net !== expected) {
      const label = m => m === "internet" ? "Web" : "LAN";
      throw new Error("modo de rede divergente: esse " + what + " foi gerado em " +
        label(signal.net) + ", mas você está em " + label(expected) +
        ". Selecione " + label(signal.net) + " na Briga MP e tente de novo.");
    }
  }

  /* Gathering fechou com zero candidatos locais? (print Diego
     21 dez 13:37: anfitrião "candidatos locais nenhum · gathering
     complete · ICE new" — sem candidato local o ICE nem começa e
     o convidado fica com "remotos nenhum".) Espera até 3 s pelo
     primeiro candidato; só declara zero se o gathering completar
     vazio — se ainda está colhendo (relay lento), segue trickle. */
  function gatheringClosedEmpty(peer, timeoutMs) {
    return new Promise(resolve => {
      const started = Date.now();
      const check = () => {
        if (peer.localCandidates.length) return resolve(false);
        if (peer.pc.iceGatheringState === "complete")
          return resolve(true);
        if (Date.now() - started > (timeoutMs || 3000))
          return resolve(false);
        setTimeout(check, 100);
      };
      check();
    });
  }
  async function createHostPeer(opts) {
    opts = opts || {};
    let peer = basePeer(opts);
    let channel = peer.pc.createDataChannel("hmp", { ordered: true });
    wirePeer(peer.pc, channel, peer);
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    if (opts.trickle && peer.netMode === "internet" && !opts._retried &&
        await gatheringClosedEmpty(peer)) {
      /* Zero candidatos: recria o peer com a configuração mínima
         de reserva antes de mandar a oferta — oferta sem nenhum
         candidato atrás nunca conecta. Erros da 1ª tentativa vão
         junto no diagnóstico. */
      const prevErrors = peer.diag.candErrors.slice();
      peer.close();
      peer = basePeer({ ...opts, iceServers: iceServersFallback() });
      peer.diag.retries = 1;
      peer.diag.candErrors = prevErrors;
      channel = peer.pc.createDataChannel("hmp", { ordered: true });
      wirePeer(peer.pc, channel, peer);
      await peer.pc.setLocalDescription(await peer.pc.createOffer());
      await gatheringClosedEmpty(peer);
    }
    if (opts.trickle)
      /* espera curta pelo 1º candidato: se a coleta fechar vazia
         (PC de Diego), marca já para a sala cair no reserva MQTT
         sem esperar o timeout do ICE. */
      peer.diag.gatheringEmpty =
        await gatheringClosedEmpty(peer, opts.gatherWaitMs || 1500);
    /* Sala (trickle): offer sai na hora e cada candidato — host,
       srflx e relay quando o TURN responder — vai pelo broker.
       Era o furo da 0.7.1: SDP fechado com saída antecipada do
       gathering, sem trickle, podia ir sem relay nenhum. */
    if (!opts.trickle) await finishIce(peer, opts);
    else peer.ice = { mode: peer.netMode, trickle: true,
      candidateTypes: peer.diag.localTypes };
    peer.offerCode = await encodeSignal("offer",
      opts.trickle ? peer.pc.localDescription : sdpWithLocalCandidates(peer),
      peer.netMode, { trickle: !!opts.trickle });
    peer.acceptAnswer = async code => {
      const signal = await decodeSignal(code, "answer");
      assertModeMatches(signal, peer.netMode, "código de resposta");
      for (const t of signal.candidateTypes)
        if (!peer.diag.remoteTypes.includes(t)) peer.diag.remoteTypes.push(t);
      await peer.pc.setRemoteDescription(signal);
      await peer._flushRemote();
    };
    return peer;
  }
  async function createClientPeer(offerCode, opts) {
    opts = opts || {};
    const signal = await decodeSignal(offerCode, "offer");
    assertModeMatches(signal, opts.mode, "convite");
    let peer = basePeer(opts);
    const wireClient = p => {
      p.pc.ondatachannel = e => wirePeer(p.pc, e.channel, p);
      for (const t of signal.candidateTypes)
        if (!p.diag.remoteTypes.includes(t)) p.diag.remoteTypes.push(t);
    };
    wireClient(peer);
    await peer.pc.setRemoteDescription(signal);
    await peer._flushRemote();
    await peer.pc.setLocalDescription(await peer.pc.createAnswer());
    if (opts.trickle && peer.netMode === "internet" && !opts._retried &&
        await gatheringClosedEmpty(peer)) {
      const prevErrors = peer.diag.candErrors.slice();
      const pending = peer._pendingRemote.slice();
      peer.close();
      peer = basePeer({ ...opts, iceServers: iceServersFallback() });
      peer.diag.retries = 1;
      peer.diag.candErrors = prevErrors;
      wireClient(peer);
      await peer.pc.setRemoteDescription(signal);
      for (const cand of pending) peer.addRemoteCandidate(cand);
      await peer._flushRemote();
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      await gatheringClosedEmpty(peer);
    }
    if (opts.trickle)
      /* espera curta pelo 1º candidato: se a coleta fechar vazia
         (PC de Diego), marca já para a sala cair no reserva MQTT
         sem esperar o timeout do ICE. */
      peer.diag.gatheringEmpty =
        await gatheringClosedEmpty(peer, opts.gatherWaitMs || 1500);
    if (!opts.trickle) await finishIce(peer, opts);
    else peer.ice = { mode: peer.netMode, trickle: true,
      candidateTypes: peer.diag.localTypes };
    peer.answerCode = await encodeSignal("answer",
      opts.trickle ? peer.pc.localDescription : sdpWithLocalCandidates(peer),
      peer.netMode, { trickle: !!opts.trickle });
    return peer;
  }

  /* ---------- sala anunciada na lista (MQTT público) ----------
     Sem servidor próprio: um broker MQTT público sobre WebSocket
     (EMQX/Mosquitto/HiveMQ, anônimo) só carrega a sinalização
     WebRTC num tópico por sala (chave interna, nunca mostrada).
     O jogo (comandos/snapshots) vai direto P2P. */
  /* 0.7.3: porta 443 primeiro (Eclipse Projects, wss 443/mqtt) —
     8081/8084/8884 são bloqueadas por muito firewall/operadora e a
     lista de salas nunca carregava nesses ambientes. EMQX (global
     e CN) é o que responde daqui; Mosquitto/HiveMQ ficam de reserva.
     Todos são tentados em paralelo e vale o primeiro que conectar;
     erro só aparece se todos falharem. */
  const MQTT_BROKERS = [
    "wss://mqtt.eclipseprojects.io:443/mqtt",
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker-cn.emqx.io:8084/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
    "wss://broker.hivemq.com:8884/mqtt",
  ];
  const normalizeRoomCode = s => {
    const d = String(s === undefined || s === null ? "" : s).replace(/\D/g, "");
    return d.length === 4 ? d : null;
  };
  const generateRoomCode = rand =>
    String(Math.floor((rand || Math.random)() * 10000)).padStart(4, "0");
  const ROOM_PRESENCE_WILDCARD = "hooligansrts/v1/room/+/presence";
  const roomTopics = code => ({
    presence: "hooligansrts/v1/room/" + code + "/presence",
    toHost: "hooligansrts/v1/room/" + code + "/to-host",
    toClient: nonce => "hooligansrts/v1/room/" + code + "/to-client/" + nonce,
    /* 0.7.11 reserva MQTT: tópico de dados por sala + sessão
       aleatória (gerada pelo anfitrião a cada entrada). */
    dataToHost: session =>
      "hooligansrts/v1/room/" + code + "/data/" + session + "/to-host",
    dataToClient: session =>
      "hooligansrts/v1/room/" + code + "/data/" + session + "/to-client",
  });
  const cleanVersion = v =>
    (typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v)) ? v : "";
  const randomId = () =>
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 6);

  /* MQTT 3.1.1 mínimo (QoS 0): CONNECT/SUBSCRIBE/PUBLISH/PING.
     Codec puro e testável; MqttSignaling é o transporte. */
  const mqttEncLen = n => {
    const out = [];
    do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; out.push(d); } while (n);
    return out;
  };
  const mqttEncStr = s => {
    const b = new TextEncoder().encode(String(s));
    return [b.length >> 8, b.length & 255, ...b];
  };
  const mqttPacket = (type, body) =>
    new Uint8Array([type, ...mqttEncLen(body.length), ...body]);
  const mqttConnectPacket = (clientId, keepAlive) => mqttPacket(0x10,
    [...mqttEncStr("MQTT"), 4, 2, (keepAlive || 30) >> 8, (keepAlive || 30) & 255,
     ...mqttEncStr(clientId)]);
  const mqttSubscribePacket = (id, topic) =>
    mqttPacket(0x82, [id >> 8, id & 255, ...mqttEncStr(topic), 0]);
  const mqttUnsubscribePacket = (id, topic) =>
    mqttPacket(0xa2, [id >> 8, id & 255, ...mqttEncStr(topic)]);
  const mqttPublishPacket = (topic, payload, retain) => mqttPacket(
    retain ? 0x31 : 0x30,
    [...mqttEncStr(topic), ...new TextEncoder().encode(String(payload))]);
  const mqttPingPacket = () => new Uint8Array([0xc0, 0]);
  const mqttDisconnectPacket = () => new Uint8Array([0xe0, 0]);
  function mqttDecode(buf) {
    const packets = [];
    let off = 0;
    while (off < buf.length) {
      if (buf.length - off < 2) break;
      let len = 0, mult = 1, i = off + 1, digit;
      do {
        if (i >= buf.length) return { packets, rest: buf.slice(off) };
        digit = buf[i++]; len += (digit & 127) * mult; mult *= 128;
        if (mult > 128 * 128 * 128) return { packets, rest: new Uint8Array(0) };
      } while (digit & 128);
      if (buf.length - i < len) break;
      const body = buf.slice(i, i + len);
      const type = buf[off] >> 4, flags = buf[off] & 15;
      const pkt = { type, flags, retain: !!(flags & 1) };
      if (type === 2) pkt.returnCode = body.length > 1 ? body[1] : 255;
      else if (type === 3 && body.length >= 2) {
        const tlen = (body[0] << 8) | body[1];
        let at = 2 + tlen;
        pkt.topic = new TextDecoder().decode(body.slice(2, at));
        if ((flags >> 1) & 3) at += 2; // packet id (QoS > 0)
        pkt.payload = new TextDecoder().decode(body.slice(at));
      }
      packets.push(pkt);
      off = i + len;
    }
    return { packets, rest: buf.slice(off) };
  }

  class MqttSignaling {
    constructor(opts) {
      opts = opts || {};
      this.brokers = (opts.brokers && opts.brokers.length) ? opts.brokers : MQTT_BROKERS;
      this.WebSocketCtor = opts.WebSocket || root.WebSocket ||
        (typeof WebSocket !== "undefined" ? WebSocket : null);
      this.onMessage = opts.onMessage || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.onReconnect = opts.onReconnect || (() => {});
      this.clientId = "hmp-" + randomId();
      this.subscriptions = new Set();
      this.ws = null; this.connected = false; this.broker = null;
      this.userClosed = false; this.attempt = 0; this.subId = 1;
      this._buf = new Uint8Array(0); this._ping = null; this._retry = null;
      this._connecting = null;
    }
    async connect() {
      if (this.connected) return this.broker;
      if (this._connecting) return this._connecting;
      if (!this.WebSocketCtor)
        throw new Error("WebSocket indisponível neste navegador/contexto.");
      this.userClosed = false;
      this._connecting = (async () => {
        let lastErr = null;
        for (let k = 0; k < this.brokers.length; k++) {
          const url = this.brokers[(this.attempt + k) % this.brokers.length];
          try { await this._connectOne(url); this.attempt += k; return url; }
          catch (e) { lastErr = e; }
        }
        throw lastErr || new Error("nenhum broker MQTT respondeu");
      })();
      try { return await this._connecting; }
      finally { this._connecting = null; }
    }
    _connectOne(url) {
      return new Promise((resolve, reject) => {
        let ws, settled = false;
        const fail = e => {
          if (settled) return; settled = true;
          clearTimeout(to);
          try { ws && ws.close(); } catch (x) {}
          reject(e instanceof Error ? e : new Error("broker não respondeu: " + url));
        };
        const to = setTimeout(() => fail(new Error("tempo esgotado no broker " + url)), 8000);
        try { ws = new this.WebSocketCtor(url, ["mqtt"]); }
        catch (e) { clearTimeout(to); reject(e); return; }
        ws.binaryType = "arraybuffer";
        this._buf = new Uint8Array(0);
        ws.onopen = () => { try { ws.send(mqttConnectPacket(this.clientId, 30)); } catch (e) { fail(e); } };
        ws.onerror = () => { if (!settled) fail(new Error("erro no broker " + url)); };
        ws.onclose = () => {
          if (!settled) { fail(new Error("broker fechou: " + url)); return; }
          if (this.ws === ws) this._onDrop();
        };
        ws.onmessage = ev => {
          const data = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data)
            : ArrayBuffer.isView(ev.data) ? new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength)
            : null;
          if (!data) return;
          const merged = new Uint8Array(this._buf.length + data.length);
          merged.set(this._buf); merged.set(data, this._buf.length);
          const { packets, rest } = mqttDecode(merged);
          this._buf = rest;
          for (const pkt of packets) {
            if (pkt.type === 2) { // CONNACK
              if (pkt.returnCode !== 0) { fail(new Error("broker recusou (código " + pkt.returnCode + ")")); return; }
              if (!settled) {
                settled = true; clearTimeout(to);
                this.ws = ws; this.connected = true; this.broker = url;
                for (const t of this.subscriptions) this._sendSubscribe(t);
                this._startPing();
                this.onStatus("connected", url);
                resolve(url);
              }
            } else if (pkt.type === 3 && pkt.topic !== undefined) {
              if (pkt.payload.length <= 16384)
                this.onMessage(pkt.topic, pkt.payload, pkt.retain);
            }
          }
        };
      });
    }
    _startPing() {
      this._stopPing();
      if (typeof setInterval === "undefined") return;
      this._ping = setInterval(() => {
        if (this.connected && this.ws) {
          try { this.ws.send(mqttPingPacket()); } catch (e) { this._onDrop(); }
        }
      }, 20000);
      if (this._ping && this._ping.unref) this._ping.unref();
    }
    _stopPing() { if (this._ping) { clearInterval(this._ping); this._ping = null; } }
    _onDrop() {
      if (!this.connected && !this.ws) return;
      this.connected = false; this.ws = null; this._stopPing();
      if (this.userClosed) return;
      this.onStatus("reconnecting");
      const delay = Math.min(10000, 1000 * Math.pow(2, Math.min(3, this.attempt)));
      this.attempt++;
      this._retry = setTimeout(async () => {
        if (this.userClosed) return;
        try { await this.connect(); this.onReconnect(); }
        catch (e) { this._onDrop(); }
      }, delay);
      if (this._retry && this._retry.unref) this._retry.unref();
    }
    _sendSubscribe(topic) {
      try { this.ws.send(mqttSubscribePacket(this.subId = (this.subId % 60000) + 1, topic)); }
      catch (e) { /* reconecta e reassina */ }
    }
    subscribe(topic) {
      this.subscriptions.add(topic);
      if (this.connected && this.ws) this._sendSubscribe(topic);
    }
    unsubscribe(topic) {
      this.subscriptions.delete(topic);
      if (this.connected && this.ws) {
        try { this.ws.send(mqttUnsubscribePacket(this.subId = (this.subId % 60000) + 1, topic)); }
        catch (e) {}
      }
    }
    publish(topic, payload, retain) {
      if (!this.connected || !this.ws) return false;
      try {
        this.ws.send(mqttPublishPacket(topic,
          typeof payload === "string" ? payload : JSON.stringify(payload), !!retain));
        return true;
      } catch (e) { return false; }
    }
    connectedBrokers() { return this.connected && this.broker ? [this.broker] : []; }
    publishToBroker(url, topic, payload) {
      if (!url || url !== this.broker) return false;
      return this.publish(topic, payload, false);
    }
    close() {
      this.userClosed = true;
      if (this._retry) { clearTimeout(this._retry); this._retry = null; }
      this._stopPing();
      if (this.ws) {
        try { this.ws.send(mqttDisconnectPacket()); } catch (e) {}
        try { this.ws.close(); } catch (e) {}
      }
      this.ws = null; this.connected = false;
    }
  }

  const parseSignalJson = raw => {
    if (typeof raw !== "string" || raw.length > 16384) return null;
    try { const o = JSON.parse(raw); return o && typeof o === "object" ? o : null; }
    catch (e) { return null; }
  };
  /* Relógio do celular pode estar adiantado/atrasado: aceita presença
     com ts até 10 min no futuro e até 2 min no passado (heartbeat 5 s).
     Antes era ±45 s — relógio torto fazia a sala "não existir". */
  const freshPresence = (o, now) => {
    if (!o || o.t !== "host" || typeof o.hostId !== "string" ||
        !/^[a-z0-9]{6,32}$/.test(o.hostId) || typeof o.ts !== "number")
      return false;
    const t = now || Date.now();
    return t - o.ts < 120000 && o.ts - t < 600000;
  };
  const cleanRoomText = (v, max) =>
    typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max || 40) : "";
  const sanitizeRoomInfo = info => {
    info = info && typeof info === "object" ? info : {};
    const num = (v, lo, hi) => Number.isFinite(+v)
      ? Math.max(lo, Math.min(hi, Math.round(+v))) : lo;
    return {
      name: cleanRoomText(info.name, 32), team: cleanRoomText(info.team, 40),
      gameMode: cleanRoomText(info.gameMode, 40),
      map: cleanRoomText(info.map, 48),
      players: num(info.players, 1, 8), cpus: num(info.cpus, 0, 8),
      slots: num(info.slots, 2, 8),
      started: !!info.started,
      version: cleanVersion(info.version),
    };
  };

  /* 1.0.5: publica/assina em TODOS os brokers ao mesmo tempo
     (dedupe), senão anfitrião num broker e celular em outro nunca
     se veem. 1.0.6 (testado de verdade: EMQX responde na hora,
     Mosquitto/HiveMQ dão timeout desta rede): connect() resolve no
     PRIMEIRO broker que conectar — não espera os lentos (timeout de
     8 s travava assinar/publicar). Os demais seguem em background
     (com nova tentativa se falharem) e, ao conectar cada um, as
     assinaturas já valem nele e a presença retained é republicada
     nele (onBrokerConnected avisa o RoomHost p/ republicar fresca). */
  class MultiBrokerSignaling {
    constructor(opts) {
      opts = opts || {};
      this.brokers = (opts.brokers && opts.brokers.length) ? opts.brokers : MQTT_BROKERS;
      this.onMessage = opts.onMessage || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.onReconnect = opts.onReconnect || (() => {});
      this.onBrokerConnected = opts.onBrokerConnected || (() => {});
      this.subscriptions = new Set();
      this._seen = new Map();
      this._retained = new Map(); // tópico -> payload (presença da sala)
      this._connecting = null; this._closed = false; this._retryTimers = [];
      this.retryMs = opts.brokerRetryMs === undefined ? 20000
        : opts.brokerRetryMs;
      this.children = this.brokers.map(url => new MqttSignaling({
        brokers: [url], WebSocket: opts.WebSocket,
        onMessage: (topic, payload, retain) => this._deliver(topic, payload, retain),
        onStatus: (st, info) => {
          if (st === "connected") {
            this._onChildConnected(url);
            if (this._onFirstConnected) this._onFirstConnected(url);
          }
          /* 0.7.3: um broker caindo/reconectando NÃO é erro para a
             tela se outro continua conectado — sala anunciada em
             pelo menos um broker é sala anunciada, sem aviso. */
          if (st === "reconnecting" && this.connected) return;
          this.onStatus(st, info);
        },
        onReconnect: () => this.onReconnect(),
      }));
    }
    get connected() { return this.children.some(c => c.connected); }
    get broker() {
      const c = this.children.find(x => x.connected);
      return c ? c.broker : null;
    }
    _onChildConnected(url) {
      const child = this.children.find(c => c.broker === url);
      if (this._closed) { if (child) child.close(); return; }
      if (child) {
        for (const t of this.subscriptions) child.subscribe(t);
        // presença republicada no broker que acabou de conectar
        for (const [t, p] of this._retained) child.publish(t, p, true);
      }
      this.onBrokerConnected(url);
    }
    _deliver(topic, payload, retain) {
      const key = topic + "\u0000" + payload;
      const now = Date.now();
      if (now - (this._seen.get(key) || 0) < 1500) return; // mesmo recado, outro broker
      this._seen.set(key, now);
      if (this._seen.size > 400)
        for (const [k, t] of this._seen) if (now - t > 10000) this._seen.delete(k);
      this.onMessage(topic, payload, retain);
    }
    _connectChild(child, onFirstFail) {
      child.connect().catch(e => {
        if (onFirstFail) onFirstFail(e);
        if (this._closed) return;
        // broker lento/fora: tenta de novo em background, sem travar
        // quem já conectou em outro
        const timer = setTimeout(() => {
          if (!this._closed && !child.connected) this._connectChild(child);
        }, this.retryMs);
        if (timer.unref) timer.unref();
        this._retryTimers.push(timer);
      });
    }
    connect() {
      if (this.connected) return Promise.resolve(this.broker);
      if (this._connecting) return this._connecting;
      this._closed = false;
      this._connecting = new Promise((resolve, reject) => {
        let failures = 0, settled = false, lastErr = null;
        this._onFirstConnected = url => {
          if (!settled) { settled = true; resolve(url); }
        };
        for (const child of this.children) {
          this._connectChild(child, e => {
            lastErr = e; failures++;
            if (!settled && failures >= this.children.length) {
              settled = true;
              /* Erro só quando TODOS falham, dizendo que tentou
                 todos (antes ia o erro de um broker só, como se
                 fosse o fim — 0.7.3). Os filhos seguem tentando
                 em background; quem chama pode manter a assinatura
                 viva e a lista acende quando um responder. */
              reject(new Error("nenhum dos " + this.children.length +
                " brokers de sinalização respondeu (tentei todos" +
                (lastErr ? "; último erro: " + lastErr.message : "") + ")"));
            }
          });
        }
        if (!this.children.length)
          reject(new Error("nenhum broker de sinalização configurado"));
      });
      const clear = () => { this._connecting = null; };
      this._connecting.then(clear, clear);
      return this._connecting;
    }
    subscribe(topic) {
      this.subscriptions.add(topic);
      for (const c of this.children) c.subscribe(topic);
    }
    unsubscribe(topic) {
      this.subscriptions.delete(topic);
      for (const c of this.children) c.unsubscribe(topic);
    }
    connectedBrokers() {
      return this.children.filter(c => c.connected).map(c => c.broker);
    }
    /* Reserva MQTT publica num broker só (o combinado com o outro
       lado): snapshot em todos os brokers multiplicaria o tráfego
       por 5 sem ganho — quem recebe assina em todos. */
    publishToBroker(url, topic, payload) {
      const child = this.children.find(c => c.connected && c.broker === url);
      return child ? child.publish(topic, payload, false) : false;
    }
    publish(topic, payload, retain) {
      if (retain) {
        const text = typeof payload === "string" ? payload
          : JSON.stringify(payload);
        if (text) this._retained.set(topic, text);
        else this._retained.delete(topic);
      }
      let any = false;
      for (const c of this.children) any = c.publish(topic, payload, retain) || any;
      return any;
    }
    close() {
      this._closed = true;
      for (const t of this._retryTimers) clearTimeout(t);
      this._retryTimers = [];
      for (const c of this.children) c.close();
    }
  }
  const defaultSignaling = opts =>
    opts.signaling || new MultiBrokerSignaling(opts);

  /* ---------- 0.7.11: canal de reserva pelo broker MQTT ----------
     Print Diego 21 dez 14:38: mesmo em LAN enxuto o PC anfitrião
     gera ZERO candidatos host (gathering complete, 1 evento, TURN
     701) e o WebRTC nunca começa — mas a sinalização MQTT funciona
     nos dois aparelhos. Reserva: as mensagens do jogo (as mesmas
     strings JSON do DataChannel) vão pelo broker público já usado
     na apresentação, num tópico por sala+sessão aleatória, num
     broker só combinado entre os lados. Anfitrião continua
     autoritativo; snapshot limitado a ~6-7/s (eventos dos quadros
     pulados são mesclados no próximo, nada se perde) e mensagem
     grande vai em partes (limite de 16 KB do broker/código).
     Fluxo: WebRTC primeiro; gathering vazio ou ICE sem abrir no
     prazo cai aqui automaticamente, com status visível. */
  const DATA_CHUNK = 9000, DATA_SNAP_MS = 150;
  class FallbackPeer {
    constructor(opts) {
      this.rtc = opts.rtc;
      this.signaling = opts.signaling;
      this.sendTopic = opts.sendTopic;
      this.broker = opts.broker || null;
      this.netMode = normalizeNetMode(opts.netMode);
      this.transport = "webrtc";
      this.fallbackActive = false;
      this.opened = false;
      this.closed = false;
      this.onopen = null; this.onclose = null; this.onmessage = null;
      this.onstate = null; this.onerror = null; this.ondiag = null;
      this.onTransportFail = opts.onTransportFail || null;
      this._seq = 0; this._expect = 1;
      this._seenSeq = new Set(); this._buffer = new Map();
      this._parts = new Map(); this._gapTimer = null;
      this._lastSnapAt = 0; this._pendingEvents = [];
      const rtc = this.rtc;
      if (!rtc.diag) rtc.diag = { localTypes: [], remoteTypes: [],
        iceState: "new", connState: "new", gathering: "new",
        channel: "connecting", remoteAdded: 0, remoteErrors: 0,
        rawCandidates: 0, candErrors: [], retries: 0 };
      this.diag = rtc.diag;
      rtc.onopen = () => {
        if (this.fallbackActive || this.opened || this.closed) return;
        this.opened = true;
        this.onopen && this.onopen();
      };
      rtc.onmessage = raw => {
        if (!this.fallbackActive && !this.closed)
          this.onmessage && this.onmessage(raw);
      };
      rtc.onclose = () => {
        if (!this.fallbackActive && !this.closed)
          this.onclose && this.onclose();
      };
      rtc.onerror = e => this.onerror && this.onerror(e);
      rtc.onstate = st => {
        if (this.fallbackActive || this.opened) return;
        if (["failed", "closed"].includes(st)) {
          /* Não mostra erro final ainda: a reserva assume. */
          if (this.onTransportFail) this.onTransportFail(st);
          return;
        }
        this.onstate && this.onstate(st);
      };
      rtc.ondiag = () => this.ondiag && this.ondiag(this.diagText());
    }
    get pc() { return this.rtc.pc; }
    get channel() {
      return this.fallbackActive ? { readyState: "open" } : this.rtc.channel;
    }
    get localCandidates() { return this.rtc.localCandidates || []; }
    get offerCode() { return this.rtc.offerCode; }
    get answerCode() { return this.rtc.answerCode; }
    acceptAnswer(code) { return this.rtc.acceptAnswer(code); }
    addRemoteCandidate(cand) {
      return this.rtc.addRemoteCandidate
        ? this.rtc.addRemoteCandidate(cand) : false;
    }
    diagText() {
      if (this.rtc.diagText) return this.rtc.diagText();
      return "modo " + (this.netMode === "internet" ? "Web" : "LAN") +
        " · transporte " + (this.transport === "mqtt"
          ? "servidor de apresentação (reserva)" : "WebRTC");
    }
    send(obj) {
      if (this.closed) return;
      if (!this.fallbackActive) { this.rtc.send && this.rtc.send(obj); return; }
      let msg = obj;
      if (msg && msg.t === "snap" && msg.snap) {
        const now = Date.now();
        if (now - this._lastSnapAt < DATA_SNAP_MS) {
          if (msg.snap.events && msg.snap.events.length)
            this._pendingEvents.push(...msg.snap.events);
          return;
        }
        this._lastSnapAt = now;
        if (this._pendingEvents.length) {
          msg = { t: "snap", snap: { ...msg.snap,
            events: [...this._pendingEvents, ...(msg.snap.events || [])] } };
          this._pendingEvents = [];
        }
      }
      const text = typeof msg === "string" ? msg : JSON.stringify(msg);
      const seq = ++this._seq;
      const parts = Math.max(1, Math.ceil(text.length / DATA_CHUNK));
      for (let part = 0; part < parts; part++) {
        const env = { t: "data", seq, part, parts,
          chunk: text.slice(part * DATA_CHUNK, (part + 1) * DATA_CHUNK) };
        const sent = this.signaling.publishToBroker
          ? this.signaling.publishToBroker(this.broker, this.sendTopic, env)
          : false;
        if (!sent) this.signaling.publish(this.sendTopic, env);
      }
    }
    receiveData(msg) {
      if (!msg || msg.t !== "data" || !Number.isInteger(msg.seq) ||
          msg.seq < 1 || !Number.isInteger(msg.parts) ||
          msg.parts < 1 || msg.parts > 64 ||
          !Number.isInteger(msg.part) || msg.part < 0 ||
          msg.part >= msg.parts || typeof msg.chunk !== "string" ||
          msg.chunk.length > DATA_CHUNK + 64) return;
      if (this._seenSeq.has(msg.seq)) return;
      let entry = this._parts.get(msg.seq);
      if (!entry) {
        entry = { parts: msg.parts, chunks: new Array(msg.parts), got: 0 };
        this._parts.set(msg.seq, entry);
      }
      if (entry.chunks[msg.part] === undefined) {
        entry.chunks[msg.part] = msg.chunk; entry.got++;
      }
      if (entry.got < entry.parts) return;
      this._parts.delete(msg.seq);
      this._seenSeq.add(msg.seq);
      if (this._seenSeq.size > 2000)
        for (const q of this._seenSeq) if (q < this._expect - 100)
          this._seenSeq.delete(q);
      this._buffer.set(msg.seq, entry.chunks.join(""));
      this._deliverOrdered();
    }
    _deliverOrdered() {
      while (this._buffer.has(this._expect)) {
        const text = this._buffer.get(this._expect);
        this._buffer.delete(this._expect);
        this._expect++;
        if (!this.closed) this.onmessage && this.onmessage(text);
      }
      if (this._buffer.size && !this._gapTimer) {
        /* QoS 0 pode perder um quadro: não trava a fila para
           sempre — após 400 ms entrega o que chegou, em ordem. */
        this._gapTimer = setTimeout(() => {
          this._gapTimer = null;
          const seqs = [...this._buffer.keys()].sort((a, b) => a - b);
          for (const q of seqs) {
            const text = this._buffer.get(q);
            this._buffer.delete(q);
            this._expect = q + 1;
            if (!this.closed) this.onmessage && this.onmessage(text);
          }
        }, 400);
        if (this._gapTimer.unref) this._gapTimer.unref();
      }
    }
    activate() {
      if (this.fallbackActive || this.opened || this.closed) return false;
      this.fallbackActive = true;
      this.transport = "mqtt";
      this.rtc.transport = "mqtt";
      this.diag.channel = "open";
      this.diag.iceState = "reserva-mqtt";
      try { this.rtc.close && this.rtc.close(); } catch (e) {}
      this.opened = true;
      if (this.ondiag) this.ondiag(this.diagText());
      this.onopen && this.onopen();
      return true;
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      if (this._gapTimer) clearTimeout(this._gapTimer);
      try { this.rtc.close && this.rtc.close(); } catch (e) {}
    }
  }

  class RoomHost {
    constructor(opts) {
      opts = opts || {};
      this.code = normalizeRoomCode(opts.code) || generateRoomCode(opts.rand);
      this.autoCode = !normalizeRoomCode(opts.code);
      this.netMode = normalizeNetMode(opts.netMode);
      this.hostId = opts.hostId || randomId();
      this.deviceId = typeof opts.deviceId === "string" &&
        /^[a-z0-9]{6,32}$/.test(opts.deviceId) ? opts.deviceId : null;
      this.signaling = defaultSignaling(opts);
      this.info = opts.info || null; // objeto ou função -> dados p/ lobby
      this.makePeer = opts.makePeer || (o => createHostPeer(o));
      this.onPeer = opts.onPeer || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.probeMs = opts.probeMs === undefined ? 600 : opts.probeMs;
      this.maxPeers = opts.maxPeers || 6;
      this.version = cleanVersion(opts.version);
      this.fallbackMs = opts.fallbackMs === undefined ? 8000 : opts.fallbackMs;
      this.peerTimeoutMs = opts.peerTimeoutMs || 35000;
      this.peers = new Map(); // nonce do cliente -> {peer, clientId, answered}
      this.opened = false; this._heartbeat = null; this._seenPresence = null;
      this.signaling.onMessage = (topic, payload) => this._onMessage(topic, payload);
      const prevReconnect = this.signaling.onReconnect;
      this.signaling.onReconnect = () => {
        if (this.opened) this._publishPresence();
        if (prevReconnect) prevReconnect();
      };
      // 1.0.6: broker que conecta depois (background) recebe a
      // presença na hora, sem esperar o próximo heartbeat
      const prevBroker = this.signaling.onBrokerConnected;
      this.signaling.onBrokerConnected = url => {
        if (this.opened) this._publishPresence();
        if (prevBroker) prevBroker(url);
      };
    }
    _roomInfo() {
      try {
        return sanitizeRoomInfo(typeof this.info === "function"
          ? this.info() : this.info);
      } catch (e) { return sanitizeRoomInfo(null); }
    }
    updateInfo(info) {
      if (info !== undefined) this.info = info;
      if (this.opened) this._publishPresence();
    }
    _publishPresence() {
      const t = roomTopics(this.code);
      const info = this._roomInfo();
      this.signaling.publish(t.presence,
        { t: "host", hostId: this.hostId, deviceId: this.deviceId || undefined,
          netMode: this.netMode,
          code: this.code, ...info,
          /* 0.7.11: versão na presença — lista avisa desencontro
             (celular em v0.7.9 contra PC em v0.7.10 passou batido).
             Brokers conectados p/ combinar o da reserva MQTT. */
          version: this.version || info.version || "",
          brokers: this.signaling.connectedBrokers
            ? this.signaling.connectedBrokers() : [],
          ts: Date.now() }, true);
    }
    _pickBroker(clientBrokers) {
      const mine = this.signaling.connectedBrokers
        ? this.signaling.connectedBrokers() : [];
      const theirs = Array.isArray(clientBrokers) ? clientBrokers : [];
      for (const url of MQTT_BROKERS)
        if (mine.includes(url) && theirs.includes(url)) return url;
      return mine[0] || theirs.find(u => MQTT_BROKERS.includes(u)) || null;
    }
    _activateFallback(from, entry) {
      if (!entry || !entry.peer || entry.peer.opened ||
          entry.peer.fallbackActive || entry.fallbackWanted) return;
      entry.fallbackWanted = true;
      this.onStatus("fallback", entry.clientId);
      const send = () => {
        if (entry.peer.fallbackActive || entry.peer.opened) {
          if (entry.fallbackTimer) {
            clearInterval(entry.fallbackTimer); entry.fallbackTimer = null;
          }
          return;
        }
        this.signaling.publish(roomTopics(this.code).toClient(from),
          { t: "fallback", hostId: this.hostId,
            session: entry.session, broker: entry.broker });
      };
      send();
      entry.fallbackTimer = setInterval(send, 1500);
      if (entry.fallbackTimer.unref) entry.fallbackTimer.unref();
    }
    _fallbackOpened(entry) {
      if (entry.fallbackTimer) {
        clearInterval(entry.fallbackTimer); entry.fallbackTimer = null;
      }
      if (entry.fallbackArmTimer) {
        clearTimeout(entry.fallbackArmTimer); entry.fallbackArmTimer = null;
      }
      if (entry.peer.activate()) this.onStatus("fallback-open", entry.clientId);
    }
    async open() {
      await this.signaling.connect();
      for (let attempt = 0; attempt < 6; attempt++) {
        const topics = roomTopics(this.code);
        this._seenPresence = null;
        this.signaling.subscribe(topics.presence);
        await new Promise(r => setTimeout(r, this.probeMs));
        const seen = this._seenPresence;
        if (seen && seen.hostId !== this.hostId && freshPresence(seen)) {
          this.signaling.unsubscribe(topics.presence);
          if (!this.autoCode)
            throw new Error("essa sala já está em uso; tente criar de novo");
          this.code = generateRoomCode();
          continue;
        }
        this.signaling.subscribe(topics.toHost);
        this.opened = true;
        this._publishPresence();
        if (typeof setInterval !== "undefined") {
          this._heartbeat = setInterval(() => this._publishPresence(), 5000);
          if (this._heartbeat.unref) this._heartbeat.unref();
        }
        this.onStatus("open", this.code);
        return this.code;
      }
      throw new Error("não achei uma sala livre; tente criar de novo");
    }
    async _onMessage(topic, payload) {
      const topics = roomTopics(this.code);
      const msg = parseSignalJson(payload);
      if (!msg) return;
      if (topic === topics.presence) {
        if (msg.hostId !== this.hostId) this._seenPresence = msg;
        return;
      }
      /* Reserva MQTT: dados do convidado no tópico da sessão. */
      for (const entry of this.peers.values()) {
        if (entry.session && topic === topics.dataToHost(entry.session)) {
          if (!entry.peer) return;
          if (msg.t === "data-ack") this._fallbackOpened(entry);
          else if (msg.t === "data") {
            if (!entry.peer.fallbackActive) this._fallbackOpened(entry);
            entry.peer.receiveData(msg);
          }
          return;
        }
      }
      if (topic !== topics.toHost || !this.opened) return;
      if (msg.hostId !== this.hostId) return;
      const from = typeof msg.from === "string" && /^[a-z0-9]{6,32}$/.test(msg.from)
        ? msg.from : null;
      if (!from) return;
      if (msg.t === "join") {
        this.onStatus("join", "room" + from);
        let entry = this.peers.get(from);
        if (!entry) {
          if (this.peers.size >= this.maxPeers) return;
          entry = { peer: null, clientId: "room" + from, answered: false,
            making: true, pendingCands: [], candN: 0, startedAt: Date.now(),
            session: randomId() + randomId(),
            broker: this._pickBroker(msg.brokers) };
          this.peers.set(from, entry);
          this.signaling.subscribe(topics.dataToHost(entry.session));
          try {
            const rtc = await this.makePeer({ mode: this.netMode,
              trickle: true,
              onLocalCandidate: cand => this._sendCandidate(from, entry, cand) });
            entry.peer = new FallbackPeer({ rtc, signaling: this.signaling,
              sendTopic: topics.dataToClient(entry.session),
              broker: entry.broker, netMode: this.netMode,
              onTransportFail: () => this._activateFallback(from, entry) });
          } catch (e) {
            this.peers.delete(from);
            this.onStatus("peer-error", e.message);
            return;
          }
          entry.making = false;
          for (const cand of entry.pendingCands.splice(0))
            entry.peer.addRemoteCandidate(cand);
          this.onPeer(entry.peer, entry.clientId);
          this._armPeerTimeout(from, entry);
        }
        if (entry.peer && !entry.answered) {
          this.signaling.publish(topics.toClient(from),
            { t: "offer", hostId: this.hostId, netMode: this.netMode,
              code: entry.peer.offerCode, session: entry.session,
              broker: entry.broker, version: this.version });
          this.onStatus("offer-sent", entry.clientId);
          // candidatos já colhidos vão junto (trickle + reenvio QoS 0)
          for (const cand of entry.peer.localCandidates || [])
            this._sendCandidate(from, entry, cand);
          /* Gathering fechou vazio neste PC: WebRTC nunca começa,
             cai já para a reserva MQTT sem esperar timeout. */
          if (entry.peer.diag && entry.peer.diag.gatheringEmpty)
            this._activateFallback(from, entry);
        } else if (entry.peer && entry.fallbackWanted &&
                   !entry.peer.fallbackActive) {
          entry.fallbackWanted = false;
          this._activateFallback(from, entry);
        }
      } else if (msg.t === "cand") {
        const entry = this.peers.get(from);
        if (!entry || !msg.cand) return;
        if (entry.peer) entry.peer.addRemoteCandidate(msg.cand);
        else entry.pendingCands.push(msg.cand);
      } else if (msg.t === "answer") {
        const entry = this.peers.get(from);
        if (!entry || !entry.peer) return;
        if (typeof msg.code !== "string" || msg.code.length > 8192 ||
            !msg.code.startsWith("HMP")) return;
        /* Answer é reenviado pelo convidado até o ack (QoS 0 pode
           perder o único envio e a ligação nunca abria): duplicado
           só confirma de novo, sem reaplicar a descrição. */
        if (entry.answered) {
          this.signaling.publish(topics.toClient(from),
            { t: "ack", hostId: this.hostId, n: msg.n || 0 });
          return;
        }
        try {
          await entry.peer.acceptAnswer(msg.code);
          entry.answered = true;
          // reenvia todos os candidatos locais: QoS 0 pode ter
          // perdido o trickle, e o relay é o que salva a ligação
          for (const cand of entry.peer.localCandidates || [])
            this._sendCandidate(from, entry, cand);
          this._armCandidateResend(from, entry);
          this.signaling.publish(topics.toClient(from),
            { t: "ack", hostId: this.hostId, n: msg.n || 0 });
          this.onStatus("answered", entry.clientId);
          /* ICE sem abrir no prazo: reserva MQTT assume. */
          if (!entry.peer.opened && !entry.fallbackArmTimer) {
            entry.fallbackArmTimer = setTimeout(() =>
              this._activateFallback(from, entry), this.fallbackMs);
            if (entry.fallbackArmTimer.unref) entry.fallbackArmTimer.unref();
          }
        } catch (e) { this.onStatus("answer-error", e.message); }
      } else if (msg.t === "fallback-request") {
        const entry = this.peers.get(from);
        if (entry) this._activateFallback(from, entry);
      }
    }
    _sendCandidate(from, entry, cand) {
      entry.candN = (entry.candN || 0) + 1;
      this.signaling.publish(roomTopics(this.code).toClient(from),
        { t: "cand", hostId: this.hostId, cand, n: entry.candN });
    }
    _armCandidateResend(from, entry) {
      if (entry.candTimer) return;
      const started = Date.now();
      entry.candTimer = setInterval(() => {
        const open = entry.peer && entry.peer.channel &&
          entry.peer.channel.readyState === "open";
        if (open || Date.now() - started > 30000) {
          clearInterval(entry.candTimer); entry.candTimer = null; return;
        }
        for (const cand of entry.peer.localCandidates || [])
          this._sendCandidate(from, entry, cand);
      }, 3000);
      if (entry.candTimer.unref) entry.candTimer.unref();
    }
    _armPeerTimeout(from, entry) {
      /* Anfitrião não fica "conectando..." para sempre: sem canal
         aberto em 35 s, avisa com o diagnóstico do peer. */
      entry.timeoutTimer = setTimeout(() => {
        const open = entry.peer && entry.peer.channel &&
          entry.peer.channel.readyState === "open";
        if (!open && this.peers.get(from) === entry) {
          this.onStatus("peer-timeout",
            entry.peer && entry.peer.diagText ? entry.peer.diagText() : "");
          this.peers.delete(from);
          try { entry.peer && entry.peer.close(); } catch (e) {}
        }
      }, this.peerTimeoutMs || 35000);
      if (entry.timeoutTimer.unref) entry.timeoutTimer.unref();
    }
    close() {
      if (this._heartbeat) { clearInterval(this._heartbeat); this._heartbeat = null; }
      for (const entry of this.peers.values()) {
        if (entry.candTimer) clearInterval(entry.candTimer);
        if (entry.timeoutTimer) clearTimeout(entry.timeoutTimer);
        if (entry.fallbackTimer) clearInterval(entry.fallbackTimer);
        if (entry.fallbackArmTimer) clearTimeout(entry.fallbackArmTimer);
        if (entry.session)
          this.signaling.unsubscribe(
            roomTopics(this.code).dataToHost(entry.session));
        try { entry.peer && entry.peer.close(); } catch (e) {}
      }
      if (this.opened)
        this.signaling.publish(roomTopics(this.code).presence, "", true);
      this.opened = false;
      this.signaling.close();
    }
  }

  class RoomClient {
    constructor(opts) {
      opts = opts || {};
      this.code = normalizeRoomCode(opts.code);
      if (!this.code) throw new Error("sala inválida");
      this.nonce = opts.nonce || randomId();
      this.signaling = defaultSignaling(opts);
      this.makePeer = opts.makePeer || ((code, o) => createClientPeer(code, o));
      this.onPeer = opts.onPeer || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.answerResendMs = opts.answerResendMs || 2000;
      this.version = cleanVersion(opts.version);
      this.fallbackMs = opts.fallbackMs === undefined ? 8000 : opts.fallbackMs;
      this.hostId = null; this.netMode = null; this.peer = null;
      this.hostVersion = ""; this._session = null; this._broker = null;
      this._pendingFallback = false; this._pendingData = [];
      this._waiters = []; this._pendingCands = []; this._candN = 0;
      this.signaling.onMessage = (topic, payload) => this._onMessage(topic, payload);
      const prevReconnect = this.signaling.onReconnect;
      this.signaling.onReconnect = () => {
        if (this.hostId && !this.peer) this._sendJoin();
        if (prevReconnect) prevReconnect();
      };
    }
    _sendJoin() {
      this.signaling.publish(roomTopics(this.code).toHost,
        { t: "join", from: this.nonce, hostId: this.hostId,
          version: this.version,
          brokers: this.signaling.connectedBrokers
            ? this.signaling.connectedBrokers() : [] });
    }
    _activateFallback() {
      if (!this.peer || this.peer.opened || this.peer.fallbackActive) return;
      const topics = roomTopics(this.code);
      if (this._session) {
        this.signaling.subscribe(topics.dataToClient(this._session));
        const ack = { t: "data-ack", from: this.nonce };
        const sent = this.signaling.publishToBroker
          ? this.signaling.publishToBroker(this._broker,
              topics.dataToHost(this._session), ack) : false;
        if (!sent) this.signaling.publish(topics.dataToHost(this._session), ack);
      }
      /* Pede ao anfitrião também: se o convite de reserva se
         perdeu, ele reenvia e ativa do lado dele no data-ack. */
      this.signaling.publish(topics.toHost,
        { t: "fallback-request", from: this.nonce, hostId: this.hostId });
      if (this.peer.activate()) this.onStatus("fallback", this.code);
      for (const m of this._pendingData.splice(0)) this.peer.receiveData(m);
    }
    _stopAnswerResend() {
      if (this._answerTimer) { clearInterval(this._answerTimer); this._answerTimer = null; }
    }
    _sendCandidate(cand) {
      this._candN++;
      this.signaling.publish(roomTopics(this.code).toHost,
        { t: "cand", from: this.nonce, hostId: this.hostId,
          cand, n: this._candN });
    }
    _sendAnswer() {
      /* n varia a cada envio: o dedupe multi-broker descarta
         payload idêntico em 1,5 s e o reenvio precisa passar. */
      this._answerN = (this._answerN || 0) + 1;
      this.signaling.publish(roomTopics(this.code).toHost,
        { t: "answer", from: this.nonce, hostId: this.hostId,
          code: this.peer.answerCode, n: this._answerN });
    }
    _onMessage(topic, payload) {
      const topics = roomTopics(this.code);
      const msg = parseSignalJson(payload);
      if (!msg) return;
      if (topic === topics.presence && freshPresence(msg) && !this.hostId) {
        this.hostId = msg.hostId;
        this.netMode = normalizeNetMode(msg.netMode);
        this.hostVersion = cleanVersion(msg.version);
        this._wake();
      } else if (this._session &&
                 topic === topics.dataToClient(this._session)) {
        if (msg.t === "data") {
          if (this.peer && this.peer.fallbackActive)
            this.peer.receiveData(msg);
          else if (this.peer) {
            this._activateFallback();
            this.peer.receiveData(msg);
          } else this._pendingData.push(msg);
        }
      } else if (topic === topics.toClient(this.nonce) &&
                 msg.t === "offer" && msg.hostId === this.hostId &&
                 typeof msg.code === "string" && msg.code.length <= 8192 &&
                 msg.code.startsWith("HMP") && !this._offer) {
        this._offer = msg;
        this._session = typeof msg.session === "string" &&
          /^[a-z0-9]{12,64}$/.test(msg.session) ? msg.session : null;
        this._broker = typeof msg.broker === "string" &&
          MQTT_BROKERS.includes(msg.broker) ? msg.broker : null;
        if (this._session)
          this.signaling.subscribe(topics.dataToClient(this._session));
        this._wake();
      } else if (topic === topics.toClient(this.nonce) &&
                 msg.t === "fallback" && msg.hostId === this.hostId) {
        if (typeof msg.session === "string" &&
            /^[a-z0-9]{12,64}$/.test(msg.session)) this._session = msg.session;
        if (typeof msg.broker === "string" &&
            MQTT_BROKERS.includes(msg.broker)) this._broker = msg.broker;
        if (this.peer) this._activateFallback();
        else this._pendingFallback = true;
      } else if (topic === topics.toClient(this.nonce) &&
                 msg.t === "cand" && msg.hostId === this.hostId && msg.cand) {
        if (this.peer) this.peer.addRemoteCandidate(msg.cand);
        else this._pendingCands.push(msg.cand);
      } else if (topic === topics.toClient(this.nonce) &&
                 msg.t === "ack" && msg.hostId === this.hostId) {
        this._acked = true;
        // timer segue reenviando candidatos até o canal abrir
        this.onStatus("ack", this.code);
      }
    }
    _wake() { this._waiters.splice(0).forEach(r => r()); }
    _waitUntil(cond, timeoutMs, what) {
      return new Promise((resolve, reject) => {
        const started = Date.now();
        const check = () => {
          if (cond()) { cleanup(); resolve(); }
          else if (Date.now() - started > timeoutMs) {
            cleanup(); reject(new Error(what));
          }
        };
        const timer = setInterval(check, 100);
        const cleanup = () => clearInterval(timer);
        this._waiters.push(check);
        check();
      });
    }
    async join(timeoutMs) {
      const timeout = timeoutMs || 20000;
      await this.signaling.connect();
      const topics = roomTopics(this.code);
      this.signaling.subscribe(topics.presence);
      this.signaling.subscribe(topics.toClient(this.nonce));
      this.onStatus("searching", this.code);
      await this._waitUntil(() => !!this.hostId, Math.min(timeout, 12000),
        "não achei a sala. Confira se o anfitrião já criou a " +
        "partida e toque na sala de novo na lista.");
      this.onStatus("found", this.code);
      this._sendJoin();
      const resend = setInterval(() => { if (!this._offer) this._sendJoin(); }, 3000);
      try {
        await this._waitUntil(() => !!this._offer, timeout,
          "a sala não respondeu. Peça ao anfitrião " +
          "para recriar a partida ou use o convite manual de reserva.");
      } finally { clearInterval(resend); }
      const rtc = await this.makePeer(this._offer.code,
        { mode: this.netMode, trickle: true,
          onLocalCandidate: cand => this._sendCandidate(cand) });
      this.peer = new FallbackPeer({ rtc, signaling: this.signaling,
        sendTopic: this._session
          ? topics.dataToHost(this._session) : topics.toHost,
        broker: this._broker, netMode: this.netMode,
        onTransportFail: () => this._activateFallback() });
      for (const cand of this._pendingCands.splice(0))
        this.peer.addRemoteCandidate(cand);
      this.onPeer(this.peer);
      this._sendAnswer();
      for (const cand of this.peer.localCandidates || [])
        this._sendCandidate(cand);
      /* QoS 0, envio único: se o answer se perdia (broker trocando,
         conexão caindo), o anfitrião nunca aplicava a descrição e
         a ligação direta nunca abria. Reenvia até o ack do
         anfitrião, o canal abrir ou 25 s. */
      const answerStarted = Date.now();
      this._answerTimer = setInterval(() => {
        const open = this.peer && this.peer.channel &&
          this.peer.channel.readyState === "open";
        if (open || Date.now() - answerStarted > 30000)
          this._stopAnswerResend();
        else {
          if (!this._acked) this._sendAnswer();
          // candidatos reenviados junto: relay perdido no QoS 0
          // era ligação morta sem reserva
          for (const cand of this.peer.localCandidates || [])
            this._sendCandidate(cand);
        }
      }, this.answerResendMs);
      if (this._answerTimer.unref) this._answerTimer.unref();
      this.onStatus("answered", this.code);
      /* Reserva: anfitrião já pediu (gathering vazio dele), este
         aparelho fechou vazio, ou ICE não abrir no prazo. */
      if (this._pendingFallback ||
          (this.peer.diag && this.peer.diag.gatheringEmpty))
        this._activateFallback();
      else if (!this.peer.opened) {
        this._fallbackTimer = setTimeout(() => {
          if (this.peer && !this.peer.opened) this._activateFallback();
        }, this.fallbackMs);
        if (this._fallbackTimer.unref) this._fallbackTimer.unref();
      }
      return { peer: this.peer, hostId: this.hostId, netMode: this.netMode,
        code: this.code, hostVersion: this.hostVersion };
    }
    close() {
      this._stopAnswerResend();
      if (this._fallbackTimer) clearTimeout(this._fallbackTimer);
      try { this.peer && this.peer.close(); } catch (e) {}
      this.signaling.close();
    }
  }

  /* Lobby de salas abertas (1.0.5, pedido de Diego): assina o
     curinga de presença em todos os brokers e lista as salas vivas.
     Tocar numa sala entra pelo código dela, sem digitar. */
  class RoomBrowser {
    constructor(opts) {
      opts = opts || {};
      this.signaling = defaultSignaling(opts);
      this.onRooms = opts.onRooms || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.rooms = new Map(); // código -> presença saneada
      this._prune = null; this.started = false; this._lastSig = "";
      this.signaling.onMessage = (topic, payload) => this._onMessage(topic, payload);
      const prevBroker = this.signaling.onBrokerConnected;
      this.signaling.onBrokerConnected = url => {
        if (this.started) {
          this.signaling.subscribe(ROOM_PRESENCE_WILDCARD);
          this.onStatus("listening", url);
        }
        if (prevBroker) prevBroker(url);
      };
    }
    list() {
      return [...this.rooms.values()].sort((a, b) =>
        a.code.localeCompare(b.code));
    }
    _emit() {
      /* 1.0.8 (print Diego): heartbeat de presença chega a cada 5 s
         (e duplicado por broker). Emitir sempre fazia a UI recriar
         os cartões da lista — toque que começava num botão removido
         no meio do gesto não virava clique: "vejo a sala, toco em
         entrar e nada acontece". Só emite quando algo visível muda
         (ts/seenAt fora da assinatura). */
      const rooms = this.list();
      const sig = rooms.map(r => [r.code, r.hostId, r.netMode, r.name,
        r.team, r.gameMode, r.map, r.players, r.cpus, r.slots, r.started, r.deviceId, r.version]
        .join("\u0000")).join("\u0001");
      if (sig === this._lastSig) return;
      this._lastSig = sig;
      this.onRooms(rooms);
    }
    _onMessage(topic, payload) {
      const m = /^hooligansrts\/v1\/room\/(\d{4})\/presence$/.exec(topic || "");
      if (!m) return;
      const code = m[1];
      if (!payload) { // presença limpa: sala fechou
        if (this.rooms.delete(code)) this._emit();
        return;
      }
      const msg = parseSignalJson(payload);
      if (!freshPresence(msg)) return;
      const now = Date.now();
      const deviceId = typeof msg.deviceId === "string" &&
        /^[a-z0-9]{6,32}$/.test(msg.deviceId) ? msg.deviceId : null;
      /* 0.7.9 (prints Diego 21 dez: 3 salas, 2 idênticas nos dois
         aparelhos): mesma sala/sessão anunciada sob códigos
         diferentes (aba antiga ainda aberta, recriar partida,
         retained de sessão anterior) aparecia duplicada. Dedupe
         por hostId e por deviceId (aparelho): vale a presença de
         ts mais novo; a antiga some da lista. */
      for (const [otherCode, r] of [...this.rooms]) {
        if (otherCode === code) continue;
        const sameHost = r.hostId === msg.hostId;
        const sameDevice = deviceId && r.deviceId === deviceId;
        if (!sameHost && !sameDevice) continue;
        if (msg.ts < r.ts) return; // anúncio velho da mesma sala/aparelho
        this.rooms.delete(otherCode);
      }
      const prev = this.rooms.get(code);
      this.rooms.set(code, {
        code, hostId: msg.hostId, deviceId,
        netMode: normalizeNetMode(msg.netMode),
        ...sanitizeRoomInfo(msg), ts: msg.ts, seenAt: now,
        // ts parado = retained de anfitrião morto sendo reentregue
        // a cada reconexão de broker; heartbeat vivo avança o ts
        tsChangedAt: prev && prev.ts === msg.ts ? prev.tsChangedAt : now,
      });
      this._emit();
    }
    async start() {
      if (this.started) return this.list();
      this.started = true;
      this.signaling.subscribe(ROOM_PRESENCE_WILDCARD);
      /* 0.7.3: todos os brokers fora no primeiro instante não mata
         a lista — avisa (onStatus "error", já dizendo que tentou
         todos) e os filhos seguem retentando em background; quando
         um conectar, "listening" limpa o erro e as salas chegam.
         Antes o start() lançava, a UI fechava a sinalização e o
         erro ficava persistente mesmo com a sala aberta. */
      this.signaling.connect()
        .then(url => { if (this.started) this.onStatus("listening", url); })
        .catch(e => { if (this.started) this.onStatus("error", e.message); });
      if (typeof setInterval !== "undefined") {
        this._prune = setInterval(() => {
          /* 0.7.9: heartbeat é 5 s; sala sem presença nova há
             20 s (ou com ts parado há 20 s = retained fantasma)
             sai da lista. Antes eram 150 s — sala de aba fechada
             ficava minutos parecendo viva. */
          const now = Date.now();
          let changed = false;
          for (const [code, r] of this.rooms)
            if (now - r.seenAt > 20000 ||
                now - (r.tsChangedAt || r.seenAt) > 20000) {
              this.rooms.delete(code); changed = true;
            }
          if (changed) this._emit();
        }, 2000);
        if (this._prune.unref) this._prune.unref();
      }
      return this.list();
    }
    close() {
      this.started = false;
      if (this._prune) { clearInterval(this._prune); this._prune = null; }
      this.signaling.close();
    }
  }

  /* ---------- contador de usuários online (Diego, 22 dez 19:00) ----------
     Sem servidor próprio: cada aba aberta (menu ou partida) publica
     presença retained num tópico próprio nos MESMOS brokers públicos
     do lobby e assina o wildcard; o número é a contagem de aparelhos
     distintos (deviceId) com heartbeat vivo — duas abas do mesmo
     navegador contam 1 usuário, PC + celular contam 2. Heartbeat
     10 s; some quem ficar 35 s sem heartbeat NOVO (ts parado =
     retained fantasma reentregue, igual às salas). Fechar a aba
     limpa a presença na hora (pagehide no app.js). É aproximação
     honesta, não censo: versão antiga sem contador não aparece,
     broker bloqueado não conta nem vê, e aba em segundo plano por
     muito tempo pode sair até voltar ao foco (app.js republica). */
  const ONLINE_WILDCARD = "hooligansrts/v1/online/+";
  const onlineTopic = tabId => "hooligansrts/v1/online/" + tabId;
  const ONLINE_HEARTBEAT_MS = 10000, ONLINE_EXPIRE_MS = 35000;
  /* Aviso de entrada no chat geral (Diego, 22 dez 19:34): uma vez
     por aparelho — presença retained na assinatura e os primeiros
     segundos são linha de base (quem já estava não é novidade),
     heartbeat/2ª aba/reconexão curta não repetem, e uma rajada de
     entradas não inunda o chat (teto por janela). */
  const ONLINE_JOIN_COOLDOWN_MS = 60000;
  const ONLINE_JOIN_BASELINE_MS = 4000;
  const ONLINE_JOIN_MAX = 6, ONLINE_JOIN_WINDOW_MS = 10000;
  class OnlineCounter {
    constructor(opts) {
      opts = opts || {};
      this.signaling = defaultSignaling(opts);
      this.onCount = opts.onCount || (() => {});
      this.onPlayers = opts.onPlayers || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.onJoin = opts.onJoin || (() => {});
      this.info = typeof opts.info === "function" ? opts.info : null;
      this.joinBaselineMs = opts.joinBaselineMs !== undefined
        ? opts.joinBaselineMs : ONLINE_JOIN_BASELINE_MS;
      this._startedAt = null;
      this._knownDevices = new Map(); // aparelho -> última vez visto
      this._joinNoticeAt = [];        // teto anti-rajada do aviso
      this.tabId = typeof opts.tabId === "string" &&
        /^[a-z0-9]{6,32}$/.test(opts.tabId) ? opts.tabId : randomId();
      this.deviceId = typeof opts.deviceId === "string" &&
        /^[a-z0-9]{6,32}$/.test(opts.deviceId) ? opts.deviceId : null;
      this.heartbeatMs = opts.heartbeatMs || ONLINE_HEARTBEAT_MS;
      this.expireMs = opts.expireMs || ONLINE_EXPIRE_MS;
      this._now = opts.now || (() => Date.now());
      this.entries = new Map(); // tabId -> {deviceId, ts, seenAt, tsChangedAt}
      this.started = false; this._heartbeat = null; this._prune = null;
      this._lastCount = null; this._lastPlayersSig = null;
      this.signaling.onMessage = (topic, payload, retain) =>
        this._onMessage(topic, payload, retain);
      const prevBroker = this.signaling.onBrokerConnected;
      this.signaling.onBrokerConnected = url => {
        if (this.started) {
          this.signaling.subscribe(ONLINE_WILDCARD);
          this.publish(); // presença fresca no broker que conectou
        }
        if (prevBroker) prevBroker(url);
      };
      const prevReconnect = this.signaling.onReconnect;
      this.signaling.onReconnect = () => {
        if (this.started) this.publish();
        if (prevReconnect) prevReconnect();
      };
    }
    /* Lista de jogadores online (Diego, 22 dez 20:43): mesma
       presença do contador 👥, um nome por aparelho — duas abas do
       mesmo navegador viram uma linha só (vale a presença mais
       recente), quem expira pelo heartbeat some, e quem está vendo
       aparece sempre, primeiro da lista. */
    players() {
      const now = this._now(), byDevice = new Map();
      for (const [tabId, e] of this.entries) {
        const fresh = now - e.seenAt <= this.expireMs &&
          now - (e.tsChangedAt || e.seenAt) <= this.expireMs;
        const isSelf = tabId === this.tabId ||
          !!(e.deviceId && e.deviceId === this.deviceId);
        if (!fresh && !isSelf) continue;
        const key = e.deviceId || tabId;
        const prev = byDevice.get(key);
        if (!prev || (e.ts || 0) > (prev.ts || 0) ||
            ((e.ts || 0) === (prev.ts || 0) && e.seenAt > prev.seenAt))
          byDevice.set(key, { name: e.name || "Jogador",
            team: e.team || "", isSelf, ts: e.ts, seenAt: e.seenAt });
        else if (isSelf) prev.isSelf = true;
      }
      return [...byDevice.values()]
        .map(({ name, team, isSelf }) => ({ name, team, isSelf }))
        .sort((a, b) => (b.isSelf - a.isSelf) ||
          a.name.localeCompare(b.name) ||
          a.team.localeCompare(b.team));
    }
    count() {
      // quem está vendo conta sempre, mesmo antes do 1º publish
      return Math.max(1, this.players().length);
    }
    _emit() {
      const players = this.players();
      const n = Math.max(1, players.length);
      if (n !== this._lastCount) {
        this._lastCount = n;
        this.onCount(n);
      }
      // heartbeat igual não redesenha; nome/equipe novo, sim
      const sig = JSON.stringify(players);
      if (sig !== this._lastPlayersSig) {
        this._lastPlayersSig = sig;
        this.onPlayers(players);
      }
    }
    publish() {
      const now = this._now();
      let name = "Jogador", team = "";
      try {
        const i = this.info ? this.info() : null;
        if (i) { name = cleanName(i.name, "Jogador");
                 team = cleanName(i.team, ""); }
      } catch (e) {}
      this.entries.set(this.tabId, { deviceId: this.deviceId,
        name, team, ts: now, seenAt: now, tsChangedAt: now });
      if (this.deviceId) this._knownDevices.set(this.deviceId, now);
      this.signaling.publish(onlineTopic(this.tabId),
        { t: "online", id: this.tabId,
          deviceId: this.deviceId || undefined, name, team,
          ts: now }, true);
      this._emit();
    }
    _onMessage(topic, payload, retain) {
      const m = /^hooligansrts\/v1\/online\/([a-z0-9]{6,32})$/
        .exec(topic || "");
      if (!m) return;
      const tabId = m[1];
      if (!payload) { // presença limpa: aba fechou
        const gone = this.entries.get(tabId);
        if (this.entries.delete(tabId)) {
          // saiu agora: voltar já já é reconexão curta, sem aviso
          const key = (gone && gone.deviceId) || tabId;
          const stillHere = [...this.entries.values()]
            .some(e => (e.deviceId || "") === key);
          if (!stillHere) this._knownDevices.set(key, this._now());
          this._emit();
        }
        return;
      }
      const msg = parseSignalJson(payload);
      if (!msg || msg.t !== "online" || msg.id !== tabId ||
          typeof msg.ts !== "number") return;
      const now = this._now();
      // relógio torto igual às salas: ts até 2 min atrás / 10 min
      // à frente; fantasma retained morre pelo ts parado (prune)
      if (now - msg.ts >= 120000 || msg.ts - now >= 600000) return;
      const deviceId = typeof msg.deviceId === "string" &&
        /^[a-z0-9]{6,32}$/.test(msg.deviceId) ? msg.deviceId : null;
      const prev = this.entries.get(tabId);
      if (prev && msg.ts < prev.ts) return; // recado velho (outro broker)
      const name = cleanName(msg.name, "Jogador");
      const team = cleanName(msg.team, "");
      const key = deviceId || tabId;
      const alreadyHere = [...this.entries.entries()].some(([id, e]) =>
        ((e.deviceId || id) === key) &&
        now - e.seenAt <= this.expireMs &&
        now - (e.tsChangedAt || e.seenAt) <= this.expireMs);
      const lastKnown = this._knownDevices.get(key);
      const recentlyKnown = lastKnown !== undefined &&
        now - lastKnown < ONLINE_JOIN_COOLDOWN_MS;
      const isOwn = tabId === this.tabId ||
        !!(deviceId && deviceId === this.deviceId);
      const baseline = !!retain || this._startedAt === null ||
        now - this._startedAt < this.joinBaselineMs;
      this.entries.set(tabId, { deviceId, name, team, ts: msg.ts,
        seenAt: now,
        tsChangedAt: prev && prev.ts === msg.ts ? prev.tsChangedAt : now });
      this._knownDevices.set(key, now);
      for (const [k, t] of this._knownDevices)
        if (now - t >= ONLINE_JOIN_COOLDOWN_MS &&
            ![...this.entries.entries()]
              .some(([id, e]) => (e.deviceId || id) === k))
          this._knownDevices.delete(k);
      this._emit();
      if (alreadyHere || recentlyKnown || isOwn || baseline) return;
      this._joinNoticeAt = this._joinNoticeAt
        .filter(t => now - t < ONLINE_JOIN_WINDOW_MS);
      if (this._joinNoticeAt.length >= ONLINE_JOIN_MAX) return;
      this._joinNoticeAt.push(now);
      this.onJoin({ name, team, deviceId, tabId });
    }
    start() {
      if (this.started) return this.count();
      this.started = true;
      this._startedAt = this._now();
      this.signaling.subscribe(ONLINE_WILDCARD);
      this.publish(); // 👥 1 já, mesmo antes do broker responder
      // broker fora não mata o contador: filhos retentam em
      // background e a contagem acende quando um responder
      Promise.resolve()
        .then(() => this.signaling.connect())
        .then(() => { if (this.started) this.publish(); })
        .catch(e => { if (this.started)
          this.onStatus("error", e && e.message); });
      if (typeof setInterval !== "undefined") {
        this._heartbeat = setInterval(() => this.publish(),
          this.heartbeatMs);
        if (this._heartbeat.unref) this._heartbeat.unref();
        this._prune = setInterval(() => {
          const now = this._now();
          let changed = false;
          for (const [tabId, e] of this.entries) {
            if (tabId === this.tabId) continue;
            if (now - e.seenAt > this.expireMs ||
                now - (e.tsChangedAt || e.seenAt) > this.expireMs) {
              this.entries.delete(tabId); changed = true;
            }
          }
          if (changed) this._emit();
        }, 2000);
        if (this._prune.unref) this._prune.unref();
      }
      return this.count();
    }
    close() {
      if (!this.started) return;
      this.started = false;
      if (this._heartbeat) clearInterval(this._heartbeat);
      if (this._prune) clearInterval(this._prune);
      this._heartbeat = this._prune = null;
      // limpa a presença retained: fechar a aba não vira fantasma
      try { this.signaling.publish(onlineTopic(this.tabId), "", true); }
      catch (e) {}
      try { this.signaling.unsubscribe(ONLINE_WILDCARD); } catch (e) {}
      this.signaling.close();
    }
  }

  /* ---------- chat geral do menu/lobby (Diego, 22 dez 19:23) ----------
     Todo mundo online conversa no menu/lobby pelo MESMO canal MQTT
     público da presença/contador (brokers do lobby), sem servidor
     próprio e sem histórico: tópico único não-retained, mensagem só
     existe ao vivo. Nome do jogador + torcida vêm do perfil; quem
     recebe limpa nome/texto (a tela monta com textContent, sem HTML).
     Anti-spam (Diego 19:24-19:25): no máximo 3 mensagens por segundo
     por usuário — vale no envio e, por remetente, também na recepção
     (cliente adulterado não inunda a tela dos outros); texto até 140
     caracteres. Dedupe por id da mensagem (mesmo recado chega por
     vários brokers). */
  const GLOBAL_CHAT_TOPIC = "hooligansrts/v1/chat";
  const GLOBAL_CHAT_MAX_TEXT = 140;
  const GLOBAL_CHAT_RATE = 3;        // mensagens por segundo por usuário
  const GLOBAL_CHAT_WINDOW_MS = 1000;
  class GlobalChat {
    constructor(opts) {
      opts = opts || {};
      this.signaling = defaultSignaling(opts);
      this.onMessage = opts.onMessage || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.tabId = typeof opts.tabId === "string" &&
        /^[a-z0-9]{6,32}$/.test(opts.tabId) ? opts.tabId : randomId();
      this._now = opts.now || (() => Date.now());
      this.started = false;
      this._sentAt = [];              // anti-spam do próprio envio
      this._seenIds = new Map();      // id -> ts (dedupe multi-broker)
      this._recvAt = new Map();       // remetente -> [ts] (anti-spam)
      this.signaling.onMessage = (topic, payload) =>
        this._onMessage(topic, payload);
      const prevBroker = this.signaling.onBrokerConnected;
      this.signaling.onBrokerConnected = url => {
        if (this.started) this.signaling.subscribe(GLOBAL_CHAT_TOPIC);
        if (prevBroker) prevBroker(url);
      };
    }
    start() {
      if (this.started) return;
      this.started = true;
      this.signaling.subscribe(GLOBAL_CHAT_TOPIC);
      Promise.resolve()
        .then(() => this.signaling.connect())
        .catch(e => { if (this.started)
          this.onStatus("error", e && e.message); });
    }
    /* Retorna {ok:true} ou {ok:false, reason:"empty"|"rate"|"offline"}.
       O eco local é responsabilidade de quem chama (só mostra se ok). */
    send(name, team, text) {
      const clean = String(text || "").replace(/[\u0000-\u001f\u007f]/g, "")
        .trim().slice(0, GLOBAL_CHAT_MAX_TEXT);
      if (!clean) return { ok: false, reason: "empty" };
      const now = this._now();
      this._sentAt = this._sentAt.filter(t => now - t < GLOBAL_CHAT_WINDOW_MS);
      if (this._sentAt.length >= GLOBAL_CHAT_RATE)
        return { ok: false, reason: "rate" };
      const msg = { t: "gchat", id: this.tabId + "-" + randomId(),
        from: this.tabId, name: cleanName(name, "Jogador"),
        team: cleanName(team, ""), text: clean, ts: now };
      if (!this.signaling.publish(GLOBAL_CHAT_TOPIC, msg, false))
        return { ok: false, reason: "offline" };
      this._sentAt.push(now);
      this._seenIds.set(msg.id, now); // o próprio eco do broker não duplica
      return { ok: true, msg };
    }
    _onMessage(topic, payload) {
      if (topic !== GLOBAL_CHAT_TOPIC || !payload) return;
      const msg = parseSignalJson(payload);
      if (!msg || msg.t !== "gchat" || typeof msg.id !== "string" ||
          !/^[a-z0-9]{6,32}-[a-z0-9]{6,32}$/.test(msg.id) ||
          typeof msg.from !== "string" ||
          !/^[a-z0-9]{6,32}$/.test(msg.from) ||
          msg.from === this.tabId) return;
      const now = this._now();
      if (this._seenIds.has(msg.id)) return;
      this._seenIds.set(msg.id, now);
      if (this._seenIds.size > 400)
        for (const [id, t] of this._seenIds)
          if (now - t > 60000) this._seenIds.delete(id);
      const text = String(msg.text || "")
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim().slice(0, GLOBAL_CHAT_MAX_TEXT);
      if (!text) return;
      const times = (this._recvAt.get(msg.from) || [])
        .filter(t => now - t < GLOBAL_CHAT_WINDOW_MS);
      if (times.length >= GLOBAL_CHAT_RATE) {
        this._recvAt.set(msg.from, times);
        return; // remetente acima de 3 msg/s: excedente não aparece
      }
      times.push(now);
      this._recvAt.set(msg.from, times);
      this.onMessage({ name: cleanName(msg.name, "Jogador"),
        team: cleanName(msg.team, ""), text });
    }
    close() {
      if (!this.started) return;
      this.started = false;
      try { this.signaling.unsubscribe(GLOBAL_CHAT_TOPIC); } catch (e) {}
      this.signaling.close();
    }
  }

  const api = {
    encodeSignal, decodeSignal, parseMsg, cleanName, cleanShirt, cleanEmblem,
    EMBLEM_COUNT, EMBLEM_RANDOM, EMOTES, EMOTE_COOLDOWN_MS,
    MQTT_BROKERS, normalizeRoomCode, generateRoomCode, roomTopics,
    mqttConnectPacket, mqttSubscribePacket, mqttPublishPacket, mqttDecode,
    MqttSignaling, MultiBrokerSignaling, RoomHost, RoomClient, RoomBrowser,
    OnlineCounter, ONLINE_WILDCARD, onlineTopic,
    GlobalChat, GLOBAL_CHAT_TOPIC, GLOBAL_CHAT_MAX_TEXT,
    GLOBAL_CHAT_RATE, GLOBAL_CHAT_WINDOW_MS,
    ONLINE_HEARTBEAT_MS, ONLINE_EXPIRE_MS,
    ONLINE_JOIN_COOLDOWN_MS, ONLINE_JOIN_BASELINE_MS,
    ONLINE_JOIN_MAX, ONLINE_JOIN_WINDOW_MS,
    ROOM_PRESENCE_WILDCARD, freshPresence, sanitizeRoomInfo,
    STUN_SERVERS, TURN_SERVERS, TURN_URLS, TURN_HOST, hmacSha1Base64, turnCredential,
    normalizeNetMode, iceServersForMode, iceServersFallback, cleanVersion,
    FallbackPeer,
    candidateTypes, hasSrflx,
    HostSession, ClientSession, createHostPeer, createClientPeer,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HMP_NET = api;
})(typeof window !== "undefined" ? window : globalThis);
