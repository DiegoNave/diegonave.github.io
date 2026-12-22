"use strict";
/* SFX originais do multiplayer + música SÓ do menu inicial (0.8.1,
   pedido de Diego: missões/partidas sem música). Os dados vêm de
   data/sounds.js (MP_SFX, gerado por build/build_mp.py a partir de
   Hooligans.x13/resource.x13, excluindo fightloop/stadium/crowd/
   mnvictory/mndefeat). Efeitos pontuais: vozes hsNN por tipo,
   efeitos uNNN de golpe/morte e sons de loja/pub/UI. Exceções ao
   "pontual": o canto (0.8.0) — nó persistente em loop por tipo, como o
   HGChantController original — e o audioloop, nó persistente em loop
   que só toca no menu/lobby (setMenuMusic), nunca em partida nem via
   playEvent/play (segue no BANNED dos SFX pontuais).
   Testável em Node (test/test_mp.mjs). */
(function (root) {
  // falas hsNN (mesmo mapa do engine_v3; rat=01 é o que faltava lá)
  const VOICE_CODE = {
    supporter: "00", rat: "01", raver: "02", police: "05", riot: "05", // riot sem hs06 completo (só hs06die0): voz da polícia
    biker: "07", bulch: "09", leader: "10", hool: "12",
  };
  // efeitos uNNN (p=soco, k=chute, h=levar, f=cair, x=morrer).
  // supporter não tem u000 no original: cai para u001, como no v3.
  const EFFECT_CODE = {
    supporter: "001", rat: "001", raver: "002", police: "005", riot: "005",
    biker: "007", bulch: "009", leader: "010", hool: "012",
  };
  // BANNED = nunca como SFX pontual/evento. O audioloop está aqui para
  // play/playCandidates/playEvent/chant o recusarem sempre; ele só sai
  // pelo nó de música do menu (setMenuMusic, 0.8.1).
  const BANNED = ["audioloop", "fightloop", "stadium1", "stadium3",
    "mnvictory", "mndefeat", "mnvictoryloop", "mndefeatloop", "mnpubsplash"];
  const MENU_MUSIC_ID = "audioloop"; // a música do protótipo SP (engine_v3)
  const MENU_MUSIC_GAIN = 0.25;      // ganho próprio, sob o master (mute/volume)

  const voiceIds = (kind, type) => {
    const c = VOICE_CODE[kind];
    if (!c) return [];
    return [0, 1, 2].map(i => "hs" + c + type + i);
  };
  const effectId = (kind, suffix) => "u" + (EFFECT_CODE[kind] || "012") + suffix;
  // Canto original por tipo (uNNNc, ~4,3 s cada; análise 19 dez 2026 em
  // proactivity/chant_audio): rat u001c, raver u002c, supporter u003c,
  // biker u007c, bulch u009c, leader u010c, hooligan u012c. Tipos sem
  // ação C no original (suit/police/riot/chick) não têm uNNNc nem cantam.
  // u002x = música do Rave do raver (estéreo, 4,83 s): hipótese da
  // análise do canto CONFIRMADA por Diego jogando em 21 dez 2026.
  // Não é som de morte: o kill do raver usa u002f (ver eventSounds).
  const CHANT_CODE = { supporter: "003", rat: "001", raver: "002",
    biker: "007", bulch: "009", leader: "010", hool: "012" };
  const chantId = kind => CHANT_CODE[kind] ? "u" + CHANT_CODE[kind] + "c" : null;
  const RAVE_ID = "u002x"; // estéreo do raver na ação Rave (Diego, 21 dez 2026)
  const isRaving = u => !!u && u.kind === "raver" && u.state === "rave" &&
    !u.dead && !(u.down === true || u.down > 0) &&
    INSIDE_FIELDS.every(f => u[f] === null || u[f] === undefined);
  /* Grupo do Rave: todos os ravers dançando (qualquer torcida) num nó
     só — contagem + centroide, volume/posição pelo grupo. */
  function raveGroup(units) {
    let count = 0, x = 0, y = 0;
    for (const u of units || []) {
      if (!isRaving(u)) continue;
      count++; x += u.x || 0; y += u.y || 0;
    }
    return count ? { id: RAVE_ID, count, x: x / count, y: y / count } : null;
  }
  /* Volume do nó de canto pela contagem de cantores do tipo — fórmula
     decifrada do exe (HGChantController): 0,2 + 0,8/(1+e^-n).
     n=1 ≈0,78 · n=2 ≈0,90 · n=6 ≈1,0. */
  const chantVolume = n =>
    n > 0 ? 0.2 + 0.8 / (1 + Math.exp(-n)) : 0;
  const INSIDE_FIELDS = ["insideShop", "insideWeapon", "insideLootWeapon",
    "insidePub", "insideCar", "insideService", "insideVan"];
  const isChanting = u => !!u && u.state === "chant" && !u.dead &&
    !(u.down === true || u.down > 0) && !!CHANT_CODE[u.kind] &&
    INSIDE_FIELDS.every(f => u[f] === null || u[f] === undefined);
  /* Agrupa quem está cantando por TIPO (todas as torcidas, incl. canto
     espontâneo de bêbado — o estado "chant" do snapshot já cobre os
     dois): contagem + centroide, como o nó por tipo do original. */
  function chantGroups(units) {
    const groups = new Map();
    for (const u of units || []) {
      if (!isChanting(u)) continue;
      let g = groups.get(u.kind);
      if (!g) {
        g = { kind: u.kind, id: chantId(u.kind), count: 0, x: 0, y: 0 };
        groups.set(u.kind, g);
      }
      g.count++; g.x += u.x || 0; g.y += u.y || 0;
    }
    for (const g of groups.values()) { g.x /= g.count; g.y /= g.count; }
    return groups;
  }
  /* Confirmação de ordem (Diego): cada clique direito, um hooligan
     DIFERENTE da seleção faz o som — rodízio entre as unidades/tipos,
     nunca o mesmo duas vezes seguidas havendo alternativa. */
  function makeAckPicker() {
    let idx = 0, lastId = null, lastKind = null;
    return units => {
      const list = (units || []).filter(u => u && !u.dead);
      if (!list.length) return null;
      for (let k = 0; k < list.length; k++) {
        const u = list[(idx + k) % list.length];
        if (list.length > 1 && (u.id === lastId || u.kind === lastKind) &&
            list.some(o => o.id !== lastId && o.kind !== lastKind)) continue;
        idx = (idx + k + 1) % list.length;
        lastId = u.id; lastKind = u.kind;
        return u;
      }
      return list[0];
    };
  }

  /* Mapeamento evento da simulação -> sons. Devolve lista de
     {ids:[candidatos], vol, delay, cat, x, y}. O player escolhe um candidato
     que exista no pacote e aplica throttle por categoria. */
  function eventSounds(ev) {
    if (!ev || !ev.t) return [];
    const at = (ids, vol, cat, delay) =>
      ({ ids: Array.isArray(ids) ? ids : [ids], vol, cat, delay: delay || 0, x: ev.x, y: ev.y });
    switch (ev.t) {
      case "brickThrow":
        return [at(["brick1", "brick2", "brick3", "brick4"], 0.55, "brick"),
                at(voiceIds(ev.kind, "brick"), 0.8, "voice-brick")];
      case "brickHit":
        return [at(["brick1", "brick2", "brick3", "brick4"], 0.7, "brick"),
                at(effectId(ev.victimKind, "h"), 0.7, "hurt")];
      case "turretEnter":
        return [at(voiceIds(ev.kind, "brick"), 0.75, "voice-brick")];
      case "hit": {
        // 0.7.7: som acompanha o golpe (move da simulação): chute = k
        // (polícia/riot = polkick1, não há u005k/u006k no pacote),
        // soco/arma = p. Sem move (evento antigo) mantém candidatos p/k.
        const out = [];
        if (ev.move === "kick")
          out.push(at((ev.kind === "police" || ev.kind === "riot")
            ? "polkick1" : effectId(ev.kind, "k"), 0.8, "hit"));
        else if (ev.move === "fist" || ev.move === "weapon")
          out.push(at(effectId(ev.kind, "p"), 0.75, "hit"));
        else if (ev.kind === "police") out.push(at("polkick1", 0.8, "hit"));
        else out.push(at([effectId(ev.kind, "p"), effectId(ev.kind, "k")], 0.75, "hit"));
        if (ev.victimKind) out.push(at(effectId(ev.victimKind, "h"), 0.6, "hurt", 0.11));
        return out;
      }
      case "kill":
        // raver: u002x é a música do Rave, não morte — cai p/ u002f
        return [
          at(ev.kind === "raver" ? [effectId(ev.kind, "f")]
            : [effectId(ev.kind, "x"), effectId(ev.kind, "f")], 0.8, "die"),
          at(voiceIds(ev.kind, "die"), 0.9, "voice", 0.15),
        ];
      case "shopHit":
        return [at(["brick1", "brick2", "brick3", "brick4"], 0.65, "shop")];
      case "shopBroken":
        return [
          at("spc1", 0.95, "shop"),
          at("obstglass1", 0.9, "glass"),
          at("alarm", 0.4, "alarm", 0.1),
        ];
      case "shopAlarm":
        // alarme da loja comercial chamando a polícia (manual +
        // PsychicPlanInvestigateAlarm); throttle da categoria evita
        // duplicar com o alarm do shopBroken no mesmo instante
        return [at("alarm", 0.5, "alarm")];
      case "enterShop":
        return [
          at("spb1", 0.7, "door"),
          at(voiceIds(ev.kind, "enter"), 0.85, "voice", 0.08),
        ];
      case "exitShop":
        return [at("spb1", 0.6, "door")];
      case "loot":
        // dentro da loja: abafado e espaçado pelo throttle de categoria
        return [
          at(["brick2", "brick3"], 0.35, "loot"),
          at(voiceIds(ev.kind, "loot"), 0.55, "lootvoice", 0.05),
        ];
      case "lootDone":
        return [at("spd1", 0.9, "shop")];
      case "teargasThrow":
        // 0.8.2 (Diego): grenade.wav original (2,57 s, Hooligans.x13)
        // a cada disparo de gás, posicionado na câmera (playAt)
        return [at("grenade", 0.9, "grenade")];
      case "gunShot":
        return [at("shotgun", 0.9, "gun")];
      case "gunHit":
        return [at(effectId(ev.victimKind, "h"), 0.8, "hurt")];
      case "explosiveThrow":
        return [at(["molotov", "bomb"], 0.8, "explosive"),
                at(voiceIds(ev.kind, "fight"), 0.8, "voice", 0.05)];
      case "explosion":
        return [at("explode", 0.95, "explosion")];
      case "explosionHit":
        return [at(effectId(ev.victimKind, "h"), 0.7, "hurt")];
      case "enterWeapon":
        return [at("spb1", 0.7, "door"),
                at(voiceIds(ev.kind, "enter"), 0.85, "voice", 0.08)];
      case "exitWeapon":
        return [at("spb1", 0.6, "door")];
      case "buyWeapon":
      case "buyAmmo":
        return [at("bell", 0.8, "pub"),
                at(["mnbtclick2", "mnbtclick3"], 0.7, "ui", 0.06)];
      case "pub":
        return [at("bell", 0.85, "pub")];
      case "enterPub":
        return [at("spb1", 0.7, "door"),
                at(voiceIds(ev.kind, "enter"), 0.85, "voice", 0.08)];
      case "exitPub":
        return [at("spb1", 0.6, "door")];
      case "giveBeer":
        return [at("bell", 0.9, "pub")];
      case "beerSupporter":
        return [at(voiceIds("supporter", "select"), 0.8, "voice", 0.05)];
      case "recruit":
        return [
          at("bell", 0.8, "pub"),
          at(voiceIds(ev.kind, "select"), 0.85, "voice", 0.12),
        ];
      case "drunkChant": // canto espontâneo (Beer > 0,3): entra no
        return [];       // controlador pelo estado "chant", sem disparo
      case "drunkFall": // 0.7.8: queda de bêbado (Beer > 0,8) — som de cair
        return [at(effectId(ev.kind, "f"), 0.8, "hurt")];
      case "rave":
        // quem toca é o controlador do Rave (updateRave): nó em loop
        // u002x enquanto houver raver dançando, sem disparo único
        return [];
      case "chant":
        // 0.8.0: nada de disparo único — quem toca é o controlador de
        // canto (updateChant), nó em loop por tipo enquanto cantarem.
        // Era o bug relatado por Diego: cantava uma vez e silenciava.
        return [];
      case "eliminated":
        return [at("runaway", 0.7, "ui")];
      case "win":
        return [at("bell", 0.9, "pub")]; // sino pontual, nunca trilha de vitória
      default:
        return [];
    }
  }

  const THROTTLE_MS = { voice: 450, "voice-brick": 900, brick: 180,
    lootvoice: 1400, hit: 90, hurt: 110,
    shop: 140, loot: 650, door: 200, glass: 300, alarm: 2500, die: 160,
    pub: 400, ui: 120, select: 300, ack: 150, gun: 220, explosive: 500,
    explosion: 350, grenade: 300 }; // canto fora do throttle: é nó persistente
  const MAX_ACTIVE = 14;
  /* Pan suave: nunca jogar a fonte mono num ouvido só. No fone, pan ±1
     some com o outro lado (relato do Diego); ±0,6 mantém direção sem
     perder o som no outro ouvido, e o centro sai igual nos dois. */
  const MAX_PAN = 0.6;
  const clampPan = pan => {
    const v = Number(pan);
    return Number.isFinite(v) ? Math.max(-MAX_PAN, Math.min(MAX_PAN, v)) : 0;
  };

  function b64ToBuf(b64) {
    const bin = atob(b64);
    const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a.buffer;
  }

  class SfxPlayer {
    constructor(opts) {
      opts = opts || {};
      this.sounds = opts.sounds || {};
      this.AudioContextCtor = opts.AudioContextCtor ||
        (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext));
      this.storage = opts.storage !== undefined ? opts.storage
        : (typeof localStorage !== "undefined" ? localStorage : null);
      this.now = opts.now || (() => Date.now());
      this.random = opts.random || Math.random;
      this.ctx = null;
      this.master = null;
      this.buffers = {};
      this.decoding = null;
      this.active = 0;
      this.chantNodes = new Map(); // kind -> nó de canto em loop (0.8.0)
      this._chantUnits = null;     // último estado pedido (pré-decode)
      this._chantCam = null;
      this.raveNode = null;        // nó em loop do u002x (Rave, 0.8.1)
      this._raveUnits = null;
      this._raveCam = null;
      this.menuMusicWanted = false; // menu/lobby quer música (0.8.1)
      this.musicEnabled = true;     // preferência do jogador (0.8.13)
      this.menuMusicNode = null;    // nó em loop do audioloop, ou null
      this.lastByCat = {};
      this.lastById = {};
      this.muted = false;
      this.volume = 0.9;
      try {
        this.muted = !!this.storage &&
          this.storage.getItem("hooligans_mp_sfx_muted") === "1";
        this.musicEnabled = !this.storage ||
          this.storage.getItem("hooligans_mp_music_enabled") !== "0";
        const savedVolume = this.storage &&
          this.storage.getItem("hooligans_mp_sfx_volume");
        if (savedVolume !== null && savedVolume !== undefined &&
            Number.isFinite(Number(savedVolume)))
          this.volume = Math.max(0, Math.min(1, Number(savedVolume)));
      } catch (e) { this.muted = false; this.volume = 0.9;
                    this.musicEnabled = true; }
    }
    has(id) { return Object.prototype.hasOwnProperty.call(this.sounds, id); }
    available(ids) { return (ids || []).filter(id => this.has(id) && !BANNED.includes(id)); }

    /* Desbloqueia no primeiro gesto do usuário e decodifica o pacote. */
    unlock() {
      if (!this.AudioContextCtor) return Promise.resolve(false);
      if (!this.ctx) {
        this.ctx = new this.AudioContextCtor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended" && this.ctx.resume) this.ctx.resume();
      if (!this.decoding) {
        // decodifica SFX pontuais + audioloop (música do menu, 0.8.1);
        // os demais loops/trilhas do BANNED nem entram no pacote
        const ids = Object.keys(this.sounds).filter(id =>
          id === MENU_MUSIC_ID || !BANNED.includes(id));
        let i = 0;
        const next = () => {
          if (i >= ids.length) return Promise.resolve(true);
          const id = ids[i++];
          return new Promise(resolve => {
            let done = false;
            const finish = buf => {
              if (done) return;
              done = true;
              if (buf) this.buffers[id] = buf;
              resolve(next());
            };
            try {
              const p = this.ctx.decodeAudioData(b64ToBuf(this.sounds[id]), finish, () => finish(null));
              if (p && p.then) p.then(finish, () => finish(null));
            } catch (e) { finish(null); }
          });
        };
        // 4 decodificações em paralelo bastam e não travam o lobby
        this.decoding = Promise.all([next(), next(), next(), next()])
          .then(() => {
            // canto já ativo antes do decode terminar começa agora,
            // sem precisar de nova ordem/snapshot
            if (this._chantUnits)
              this.updateChant(this._chantUnits, this._chantCam);
            if (this._raveUnits)
              this.updateRave(this._raveUnits, this._raveCam);
            // música do menu pedida antes do 1º gesto/decode começa
            // agora (0.8.1); em partida menuMusicWanted é false
            if (this.menuMusicWanted) this._startMenuMusic();
            return true;
          });
      }
      return this.decoding;
    }
    setMuted(muted) {
      this.muted = !!muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
      try {
        if (this.storage) this.storage.setItem("hooligans_mp_sfx_muted", this.muted ? "1" : "0");
      } catch (e) { /* preferência é opcional */ }
      return this.muted;
    }
    toggleMuted() { return this.setMuted(!this.muted); }
    setVolume(volume) {
      const v = Number(volume);
      this.volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.9;
      if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
      try {
        if (this.storage)
          this.storage.setItem("hooligans_mp_sfx_volume", String(this.volume));
      } catch (e) { /* preferência é opcional */ }
      return this.volume;
    }

    play(id, opts) {
      opts = opts || {};
      if (this.muted || !this.ctx || !this.buffers[id] || BANNED.includes(id)) return false;
      const cat = opts.cat || "ui";
      const now = this.now();
      const throttle = THROTTLE_MS[cat] !== undefined ? THROTTLE_MS[cat] : 80;
      if (this.lastByCat[cat] && now - this.lastByCat[cat] < throttle) return false;
      if (this.lastById[id] && now - this.lastById[id] < 60) return false;
      if (this.active >= MAX_ACTIVE) return false;
      this.lastByCat[cat] = now;
      this.lastById[id] = now;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[id];
      src.loop = false; // SFX pontual: nunca loop/música
      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, opts.vol === undefined ? 1 : opts.vol));
      src.connect(gain);
      if (this.ctx.createStereoPanner && opts.pan !== undefined) {
        const pan = this.ctx.createStereoPanner();
        pan.pan.value = clampPan(opts.pan);
        gain.connect(pan);
        pan.connect(this.master);
      } else {
        gain.connect(this.master);
      }
      this.active++;
      src.onended = () => { this.active = Math.max(0, this.active - 1); };
      const when = this.ctx.currentTime + (opts.delay || 0);
      src.start(when);
      return true;
    }
    playCandidates(ids, opts) {
      const avail = this.available(ids).filter(id => this.buffers[id]);
      if (!avail.length) return false;
      const id = avail[Math.floor(this.random() * avail.length) % avail.length];
      return this.play(id, opts);
    }
    /* Posicional: volume cai com a distância à câmera e pan segue o x. */
    playAt(ids, x, y, camCenter, opts) {
      opts = Object.assign({}, opts || {});
      let vol = opts.vol === undefined ? 1 : opts.vol;
      let pan = 0;
      if (camCenter && typeof x === "number" && typeof y === "number") {
        const dx = x - camCenter.x;
        const dy = (y - camCenter.y) * 2;
        const d = Math.hypot(dx, dy);
        const att = Math.max(0, 1 - d / 950);
        if (att < 0.03) return false;
        vol *= att;
        pan = clampPan(dx / 900);
      }
      return this.playCandidates(ids, Object.assign(opts, { vol, pan }));
    }
    playEvent(ev, camCenter) {
      let played = 0;
      for (const s of eventSounds(ev)) {
        if (this.playAt(s.ids, s.x, s.y, camCenter,
          { vol: s.vol, cat: s.cat, delay: s.delay })) played++;
      }
      return played;
    }
    /* ---- Controlador de canto (0.8.0, HGChantController original) ----
       Um nó persistente POR TIPO em loop (src.loop) enquanto houver
       cantor daquele tipo — qualquer torcida, canto ordenado ou
       espontâneo de bêbado (estado "chant" do snapshot). Volume pela
       fórmula original × atenuação/pan do centroide até a câmera.
       Áudio é apresentação local: fora da simulação/snapshot, o
       determinismo e a rede não mudam. Mute/volume SFX valem pelo
       master (nó continua rodando mudo e volta ao desmutar). */
    updateChant(units, camCenter) {
      this._chantUnits = units || [];
      this._chantCam = camCenter || null;
      const groups = chantGroups(this._chantUnits);
      // tipo que ficou sem cantor (parou/moveu/morreu/saiu): nó morre
      for (const [kind, node] of [...this.chantNodes])
        if (!groups.has(kind)) this._stopChantNode(kind, node);
      for (const g of groups.values()) {
        let vol = chantVolume(g.count), pan = 0;
        if (camCenter) {
          const dx = g.x - camCenter.x, dy = (g.y - camCenter.y) * 2;
          // mesma atenuação/pan do playAt; longe = ganho ~0, mas o nó
          // segue em loop (aproximar a câmera ouve sem reiniciar)
          vol *= Math.max(0, 1 - Math.hypot(dx, dy) / 950);
          pan = clampPan(dx / 900);
        }
        let node = this.chantNodes.get(g.kind);
        if (!node) {
          if (!this.ctx || !this.buffers[g.id] || BANNED.includes(g.id))
            continue; // sem decode ainda: próximo update/unlock cria
          const src = this.ctx.createBufferSource();
          src.buffer = this.buffers[g.id];
          src.loop = true; // contínuo enquanto a ação estiver ativa
          const gain = this.ctx.createGain();
          gain.gain.value = vol;
          src.connect(gain);
          let panNode = null;
          if (this.ctx.createStereoPanner) {
            panNode = this.ctx.createStereoPanner();
            panNode.pan.value = pan;
            gain.connect(panNode);
            panNode.connect(this.master);
          } else gain.connect(this.master);
          node = { kind: g.kind, id: g.id, src, gain, panNode,
                   count: g.count, vol, pan, x: g.x, y: g.y };
          this.chantNodes.set(g.kind, node);
          src.start(this.ctx.currentTime);
        } else {
          node.count = g.count; node.vol = vol; node.pan = pan;
          node.x = g.x; node.y = g.y;
          const t = this.ctx.currentTime;
          if (node.gain.gain.setTargetAtTime)
            node.gain.gain.setTargetAtTime(vol, t, 0.08);
          else node.gain.gain.value = vol;
          if (node.panNode) {
            if (node.panNode.pan.setTargetAtTime)
              node.panNode.pan.setTargetAtTime(pan, t, 0.08);
            else node.panNode.pan.value = pan;
          }
        }
      }
      return this.chantNodes.size;
    }
    _stopChantNode(kind, node) {
      this.chantNodes.delete(kind);
      try { node.src.stop(); } catch (e) { /* já parado */ }
      for (const n of [node.src, node.gain, node.panNode])
        try { if (n && n.disconnect) n.disconnect(); } catch (e) {}
    }
    stopChant() {
      this._chantUnits = null; this._chantCam = null;
      for (const [kind, node] of [...this.chantNodes])
        this._stopChantNode(kind, node);
    }
    chantState() {
      return [...this.chantNodes.values()].map(n => ({
        kind: n.kind, id: n.id, count: n.count, vol: n.vol, pan: n.pan,
        x: n.x, y: n.y, loop: !!n.src.loop }));
    }
    /* ---- Controlador do Rave (0.8.1, confirmado por Diego) ----
       u002x em loop contínuo num nó persistente enquanto houver
       raver dançando (estado "rave", qualquer torcida); volume pela
       contagem do grupo (fórmula do canto) × atenuação/pan do
       centroide até a câmera. Para quando o último raver sai da ação
       (mover/parar/morrer). Canto u002c é nó separado. */
    updateRave(units, camCenter) {
      this._raveUnits = units || [];
      this._raveCam = camCenter || null;
      const g = raveGroup(this._raveUnits);
      if (!g) { this._stopRaveNode(); return 0; }
      let vol = chantVolume(g.count), pan = 0;
      if (camCenter) {
        const dx = g.x - camCenter.x, dy = (g.y - camCenter.y) * 2;
        vol *= Math.max(0, 1 - Math.hypot(dx, dy) / 950);
        pan = clampPan(dx / 900);
      }
      if (!this.raveNode) {
        if (!this.ctx || !this.buffers[RAVE_ID] || BANNED.includes(RAVE_ID))
          return 0; // sem decode ainda: próximo update/unlock cria
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers[RAVE_ID];
        src.loop = true; // contínuo enquanto dançar
        const gain = this.ctx.createGain();
        gain.gain.value = vol;
        src.connect(gain);
        let panNode = null;
        if (this.ctx.createStereoPanner) {
          panNode = this.ctx.createStereoPanner();
          panNode.pan.value = pan;
          gain.connect(panNode);
          panNode.connect(this.master);
        } else gain.connect(this.master);
        this.raveNode = { id: RAVE_ID, src, gain, panNode,
                          count: g.count, vol, pan, x: g.x, y: g.y };
        src.start(this.ctx.currentTime);
      } else {
        const node = this.raveNode;
        node.count = g.count; node.vol = vol; node.pan = pan;
        node.x = g.x; node.y = g.y;
        const t = this.ctx.currentTime;
        if (node.gain.gain.setTargetAtTime)
          node.gain.gain.setTargetAtTime(vol, t, 0.08);
        else node.gain.gain.value = vol;
        if (node.panNode) {
          if (node.panNode.pan.setTargetAtTime)
            node.panNode.pan.setTargetAtTime(pan, t, 0.08);
          else node.panNode.pan.value = pan;
        }
      }
      return 1;
    }
    _stopRaveNode() {
      const node = this.raveNode;
      this.raveNode = null;
      if (!node) return;
      try { node.src.stop(); } catch (e) { /* já parado */ }
      for (const n of [node.src, node.gain, node.panNode])
        try { if (n && n.disconnect) n.disconnect(); } catch (e) {}
    }
    stopRave() {
      this._raveUnits = null; this._raveCam = null;
      this._stopRaveNode();
    }
    raveState() {
      const n = this.raveNode;
      return n ? { id: n.id, count: n.count, vol: n.vol, pan: n.pan,
                   x: n.x, y: n.y, loop: !!n.src.loop } : null;
    }
    /* ---- Música do menu inicial (0.8.1, pedido de Diego) ----
       audioloop em loop SÓ no menu/lobby; missão/partida sem música.
       Nó persistente próprio (nunca via play/playEvent, onde o
       audioloop segue no BANNED), ganho ~0,25 sob o master — mute e
       volume das Opções valem como nos SFX. Pedir antes do 1º gesto
       só registra a vontade: começa no unlock/decode, sem erro; pedir
       de novo já tocando não duplica nem reinicia. */
    /* Liga/desliga SÓ a música do menu (Diego, 22 dez 19:35):
       SFX, canto e rave intactos; preferência persistida. */
    setMusicEnabled(on) {
      this.musicEnabled = !!on;
      try {
        if (this.storage) this.storage.setItem(
          "hooligans_mp_music_enabled", this.musicEnabled ? "1" : "0");
      } catch (e) { /* preferência é opcional */ }
      if (this.musicEnabled) this._startMenuMusic();
      else this._stopMenuMusic();
      return this.musicEnabled;
    }
    toggleMusicEnabled() { return this.setMusicEnabled(!this.musicEnabled); }
    setMenuMusic(on) {
      this.menuMusicWanted = !!on;
      if (this.menuMusicWanted) this._startMenuMusic();
      else this._stopMenuMusic();
      return this.menuMusicState();
    }
    _startMenuMusic() {
      if (!this.menuMusicWanted || !this.musicEnabled ||
          this.menuMusicNode) return false;
      if (!this.ctx || !this.master || !this.buffers[MENU_MUSIC_ID])
        return false; // sem gesto/decode ainda: unlock() chama de novo
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers[MENU_MUSIC_ID];
        src.loop = true;
        const gain = this.ctx.createGain();
        gain.gain.value = MENU_MUSIC_GAIN;
        src.connect(gain);
        gain.connect(this.master);
        this.menuMusicNode = { id: MENU_MUSIC_ID, src, gain,
                               vol: MENU_MUSIC_GAIN };
        src.start(this.ctx.currentTime);
        return true;
      } catch (e) { this.menuMusicNode = null; return false; }
    }
    _stopMenuMusic() {
      const node = this.menuMusicNode;
      this.menuMusicNode = null;
      if (!node) return false;
      try { node.src.stop(); } catch (e) { /* já parado */ }
      for (const n of [node.src, node.gain])
        try { if (n && n.disconnect) n.disconnect(); } catch (e) {}
      return true;
    }
    menuMusicState() {
      const node = this.menuMusicNode;
      return { wanted: this.menuMusicWanted,
               enabled: this.musicEnabled, playing: !!node,
               id: node ? node.id : null,
               loop: node ? !!node.src.loop : false,
               vol: node ? node.vol : 0 };
    }
    voice(kind, type, x, y, camCenter, cat) {
      let ids = voiceIds(kind, type);
      if (type === "brick" && !this.available(ids).length)
        ids = voiceIds(kind, "fight"); // supporter não tem voz brick no pacote
      return this.playAt(ids, x, y, camCenter,
        { vol: 0.9, cat: cat || (type === "select" ? "select" : "voice") });
    }
    uiClick() {
      return this.playCandidates(["mnbtclick2", "mnbtclick3"], { vol: 0.55, cat: "ui" });
    }
    chat() {
      return this.playCandidates(["mnbtclick3"], { vol: 0.5, cat: "ui" });
    }
  }

  const api = { VOICE_CODE, EFFECT_CODE, CHANT_CODE, BANNED, MAX_PAN,
    MENU_MUSIC_ID, MENU_MUSIC_GAIN,
    clampPan, voiceIds, effectId, chantId, chantVolume, chantGroups,
    isChanting, RAVE_ID, isRaving, raveGroup,
    eventSounds, SfxPlayer, makeAckPicker };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HMP_AUDIO = api;
})(typeof window !== "undefined" ? window : globalThis);
