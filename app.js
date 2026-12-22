"use strict";
/* Interface do multiplayer: lobby (solo/anfitrião/cliente), renderização com
   interpolação de snapshots, entrada RTS por mouse e chat.
   A simulação roda só no anfitrião (sim.js); clientes enviam comandos. */
const $ = id => document.getElementById(id);
const SIM = window.HMP_SIM, NET = window.HMP_NET, REC = window.HMP_RECOLOR;
const AUDIO = window.HMP_AUDIO;
/* Dados gerados (data/*.js) podem não existir: é o caso do alfa só-código
   baixado do GitHub antes de rodar build/build_mp.py com a cópia original.
   Sem eles o menu precisa continuar vivo (navegação, Opções, Sobre) e
   mostrar o aviso "dados não gerados" — nunca morrer na inicialização. */
const HAS_DATA =
  typeof MP_MAPS !== "undefined" && Array.isArray(MP_MAPS) && MP_MAPS.length > 0 &&
  typeof MP_SHIRTS !== "undefined" && Array.isArray(MP_SHIRTS) && MP_SHIRTS.length > 0 &&
  typeof MP_EMBLEMS !== "undefined" && Array.isArray(MP_EMBLEMS) && MP_EMBLEMS.length > 0 &&
  typeof MP_SPRITES !== "undefined" && MP_SPRITES &&
    Array.isArray(MP_SPRITES.frames) && MP_SPRITES.frames.length > 0 &&
  typeof MP_SFX !== "undefined" && MP_SFX && Object.keys(MP_SFX).length > 0;
const MAPS = HAS_DATA ? MP_MAPS : [];
const STORY = HAS_DATA && typeof MP_STORY !== "undefined" && Array.isArray(MP_STORY)
  ? MP_STORY : [];
const SHIRTS = HAS_DATA ? MP_SHIRTS : Array.from({ length: 24 }, (_, i) => ({
  id: i, name: "Camisa " + (i + 1) + " (dados não gerados)", img: "",
  primary: "#8f1218", secondary: "#ffffff",
}));
/* Emblemas: 22 originais + 61 escudos de torcidas brasileiras enviados
   por Diego (21 dez 2026), separados nas categorias das imagens dele:
   União Dedo pro Alto, União Punho Cruzado, Lado A, Lado B e
   União Punho Colado (data/emblems_br.js, build/extract_br_emblems.py).
   Índices 0-21 continuam os originais; 22-82 os brasileiros; o
   aleatório é a opção seguinte ao último (83). */
const EMBLEM_ORIGINALS = HAS_DATA ? MP_EMBLEMS : Array.from({ length: 22 }, (_, i) => ({
  id: i, name: "Emblema " + (i + 1) + " (dados não gerados)",
  file: "team" + String(i).padStart(2, "0") + ".bmp", img: "",
}));
const EMBLEM_BR = HAS_DATA && typeof MP_EMBLEMS_BR !== "undefined" &&
  Array.isArray(MP_EMBLEMS_BR) ? MP_EMBLEMS_BR : [];
const EMBLEMS = [
  ...EMBLEM_ORIGINALS.map(e => ({ ...e, category: "Originais" })),
  ...EMBLEM_BR.map((e, i) => ({ ...e, id: EMBLEM_ORIGINALS.length + i })),
];
const EMBLEM_RANDOM = EMBLEMS.length; // opção aleatório, depois do último
const EMBLEM_CATEGORIES = [...new Set(EMBLEMS.map(e => e.category))];
const emblemAt = i => EMBLEMS[i] || EMBLEMS[0];
const emblemCategoryIndices = cat =>
  EMBLEMS.map((e, i) => e.category === cat ? i : -1).filter(i => i >= 0);
const SPR = HAS_DATA ? MP_SPRITES : { frames: [], anims: {} };
const sfx = new AUDIO.SfxPlayer({ sounds: HAS_DATA ? MP_SFX : {} }); // SFX + canto em loop (0.8.0) + audioloop só no menu (0.8.1)
/* Vista do mapa em pixels CSS (= pixels do mundo, sprites 1:1): muda com
   o tamanho da janela — a página ocupa a tela inteira e o canvas fica com
   o espaço que sobra acima do HUD. O backing store multiplica pelo
   devicePixelRatio para não borrar em tela retina. */
let W = 960, H = 540, viewDpr = 1;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let mode = "solo";                 // solo | host | client
let myShirt = 0;
let myEmblem = 0;
let myEmblemCategory = "Originais";
let host = null;                   // NET.HostSession (solo/host)
let client = null;                 // NET.ClientSession (client)
let myId = "p1";
let lobbyPlayers = [];             // última lista conhecida (host ou cliente)
let pendingPeers = [];             // convites aguardando resposta
let inviteGenerating = false, lastInviteMode = null;
let clientPeer = null;
let roomHost = null;               // NET.RoomHost (sala anunciada na lista)
let roomClient = null;             // NET.RoomClient
let roomBrowser = null;            // NET.RoomBrowser (lista de salas abertas)
let clientRoomCode = null;         // código da sala em que o cliente está
let clientReconnects = 0;
let clientLeaving = false;         // saída voluntária: não mostrar "conexão perdida"
let ownRoom = null;                // {code, hostId} da sala criada neste aparelho
let lastRooms = [];                // última lista Salas abertas renderizada
let joiningRoomCode = null;        // sala com join em andamento (feedback no cartão)
let joinWatchdog = null;           // timeout até o welcome (nunca silêncio)
let joinWatchdogMs = 45000;        // teto total do join; após answer, 30 s (relay aloca devagar)
let roomClientFactory = opts => new NET.RoomClient(opts);
let roomHostFactory = opts => new NET.RoomHost(opts);
let ready = false;

/* ---------------- depurador F2: editor manual de colisões ----------------
   A linha desenhada define os quadrados vermelhos (células 20×10):
   mode "block" bloqueia, "free" libera. Diego edita, exporta o arquivo
   JSON do mapa (SIM.buildCollisionExport, formato v2) e envia no chat
   para a edição entrar na versão seguinte; importar reaplica na hora.
   As edições NÃO persistem sozinhas ao recarregar a página: vivem só
   nesta sessão (voltar ao lobby e reentrar no mapa mantém) e só voltam
   depois de recarregar importando o arquivo exportado. A chave antiga
   de localStorage é removida para nenhuma edição velha ressuscitar. */
const GAME_VERSION = "0.8.11";
const DEBUG_STORAGE_KEY = "hooligans_mp_debug_lines_v1";
try {
  if (typeof localStorage !== "undefined" && localStorage.removeItem)
    localStorage.removeItem(DEBUG_STORAGE_KEY);
} catch (e) { /* sem armazenamento neste contexto */ }
let debugStore = { version: 2, maps: {} };
function saveDebugStore() { /* sessão apenas: nada de localStorage (acima) */ }
function storedDebugLines(mapId) {
  return (debugStore.maps[mapId] || []).map(l =>
    ({ id: l.id, mode: l.mode, shape: l.shape || "line", width: l.width,
       points: l.points.map(pt => [...pt]) }));
}

/* ---------------- imagens ----------------
   O atlas vai embutido em data/sprites.js (SPR.img, data URI) para a
   recolorização da camisa poder ler pixels também em file:// — com
   src="data/sprites.png" o Chrome marca o canvas como tainted e o
   getImageData lança SecurityError, abortando o desenho no meio. */
const atlasImg = new Image();
if (HAS_DATA) atlasImg.src = SPR.img || "data/sprites.png";
const shirtImgs = SHIRTS.map(s => { const im = new Image(); if (s.img) im.src = s.img; return im; });
const emblemImgs = EMBLEMS.map(e => { const im = new Image(); if (e.img) im.src = e.img; return im; });
/* Emoticon DRUNK original: drunkicn0002-0010 do Hooligans.x13 (manual,
   seção EMOTICONS: "DRUNK: displayed when drunk"). Não existe animação
   corporal de bêbado/cambaleando nos conjuntos U0xx (ações
   S/W/R/F/P/K/D/H/U/C), então o indicador é esse ícone, sem inventar sprite. */
const drunkImgs = [2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => {
  const im = new Image();
  if (HAS_DATA) im.src = "data/hud/drunk-" + n + ".png";
  return im;
});
/* Símbolozinho da pedra na mão sobre a cabeça (Diego): desenho original
   do manual (ibtbric.gif -> data/hud/icon-brick.png). */
const brickIconImg = new Image();
if (HAS_DATA) brickIconImg.src = "data/hud/icon-brick.png";
/* Ícone da taça original do manual (cup.gif -> data/hud/icon-cup.png):
   emoticon CUP, "displayed when holding the cup". */
const cupIconImg = new Image();
if (HAS_DATA) cupIconImg.src = "data/hud/icon-cup.png";
const MODE_NAMES = { lastman: "Last Man Standing", strategic: "Strategic Battle",
  holdcup: "Hold The Cup", drinkit: "Drink It!" };
const shirtPixels = new Array(24).fill(null);
let recolorUnavailable = false; // leitura de pixels bloqueada (file://)
function getShirtPixels(i) {
  if (shirtPixels[i]) return shirtPixels[i] === false ? null : shirtPixels[i];
  if (recolorUnavailable) return null;
  const im = shirtImgs[i];
  if (!im.complete || !im.naturalWidth) return null;
  try {
    const c = document.createElement("canvas"); c.width = c.height = 98;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(im, 0, 0);
    shirtPixels[i] = x.getImageData(0, 0, 98, 98);
  } catch (e) {
    // Nunca deixar a recolorização derrubar o render: sem ler pixels,
    // desenha o sprite original e os prédios continuam aparecendo.
    recolorUnavailable = true;
    shirtPixels[i] = false;
    return null;
  }
  return shirtPixels[i];
}
const bgImgs = {}, prevImgs = {};
function mapImg(map, prev) {
  const cache = prev ? prevImgs : bgImgs;
  if (!cache[map.id]) { const im = new Image(); im.src = "data/" + (prev ? map.prev : map.bg); cache[map.id] = im; }
  return cache[map.id];
}

/* cache de quadros recoloridos: kind|shirt|frame -> canvas */
const recolorCache = new Map();
function frameCanvas(kind, shirt, frameIdx) {
  if (kind === "police" || shirt === null || shirt === undefined ||
      recolorUnavailable) return null;
  const key = kind + "|" + shirt + "|" + frameIdx;
  if (recolorCache.has(key)) return recolorCache.get(key);
  const sp = getShirtPixels(shirt);
  if (!sp || !atlasImg.complete || !atlasImg.naturalWidth) return null;
  const frame = SPR.frames[frameIdx];
  if (!frame) return null;
  const [sx, sy, w, h] = frame;
  try {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(atlasImg, sx, sy, w, h, 0, 0, w, h);
    const img = x.getImageData(0, 0, w, h); // SecurityError em file://
    REC.recolorImageData(img, kind, sp);
    x.putImageData(img, 0, 0);
    if (recolorCache.size > 4000) recolorCache.clear();
    recolorCache.set(key, c);
    return c;
  } catch (e) {
    recolorUnavailable = true;
    recolorCache.clear();
    return null; // sprite original, sem abortar o resto do desenho
  }
}
function blitFrame(ctx, frameIdx, x, y, kind, shirt) {
  const frame = SPR.frames[frameIdx];
  if (!frame || !atlasImg.complete || !atlasImg.naturalWidth) return;
  const [sx, sy, w, h] = frame;
  const rc = kind ? frameCanvas(kind, shirt, frameIdx) : null;
  if (rc) ctx.drawImage(rc, Math.round(x), Math.round(y));
  else ctx.drawImage(atlasImg, sx, sy, w, h, Math.round(x), Math.round(y), w, h);
}

/* ---------------- SFX + música só do menu (0.8.1) ---------------- */
function renderSfxButtons() {
  document.querySelectorAll(".sfxToggle").forEach(b => {
    b.setAttribute("aria-pressed", sfx.muted ? "false" : "true");
    b.textContent = !HAS_DATA ? "🔇 SFX indisponível (dados não gerados)"
      : sfx.muted ? "🔇 SFX desligado" : "🔊 SFX ligado";
  });
}
function unlockAudio() { sfx.unlock(); }
window.addEventListener("pointerdown", unlockAudio);
window.addEventListener("keydown", unlockAudio);
document.querySelectorAll(".sfxToggle").forEach(b => b.onclick = () => {
  unlockAudio();
  sfx.toggleMuted();
  renderSfxButtons();
  if (typeof renderOptions === "function") renderOptions();
  if (!sfx.muted) sfx.uiClick();
});
function camCenter() {
  return { x: game.cam.x + W / 2, y: game.cam.y + H / 2 };
}
function voiceFor(kind, type, x, y, cat) {
  if (kind) sfx.voice(kind, type, x, y, game.on ? camCenter() : null, cat);
}
const ackPicker = AUDIO.makeAckPicker(); // rodízio de vozes (Diego)
function commandVoice(cmd) {
  // voz local de quem deu a ordem (host não gera evento: sem duplicar)
  const units = viewUnits().filter(u => (cmd.units || []).includes(u.id) && !u.dead);
  const first = ackPicker(units); // cada clique, outro hooligan confirma
  if (!first) return;
  const type = { move: "move", capture: "enter", attack: "fight",
    loot: "loot", thrashShop: "fight", brickShop: "brick",
    stop: "select", leaveShop: "move", turret: "brick",
    enterWeapon: "enter", leaveWeapon: "move",
    enterPub: "enter", leavePub: "move" }[cmd.t];
  if (type) voiceFor(first.kind, type, first.x, first.y, "ack");
}
function selectVoice(units) {
  const first = ackPicker(units.filter(u => u.owner === myId && !u.dead));
  if (first) voiceFor(first.kind, "select", first.x, first.y);
}

/* Regra geral de Diego: tudo que era janela flutuante/suspensa vira
   botão anterior + desenho/item no meio, no centro + botão seguinte.
   Vale mapa, camisa, emblema, missão da História e qualquer seletor
   (os <select> ficam ocultos só como estado; quem troca são as setas). */
function closePicks() { /* legado: sem suspensos de mapa/camisa/emblema */ }
function cycleShirt(d) {
  if (!HAS_DATA || !SHIRTS.length) return;
  myShirt = (myShirt + d + SHIRTS.length + 1) % (SHIRTS.length + 1); // última = aleatório
  buildShirtGrid(); syncProfile(); sfx.uiClick();
}
function cycleEmblem(d) {
  if (!HAS_DATA || !EMBLEMS.length) return;
  // setas trocam dentro da categoria; aleatório fica no fim dos Originais
  const slots = emblemCategoryIndices(myEmblemCategory);
  if (myEmblemCategory === "Originais") slots.push(EMBLEM_RANDOM);
  let pos = slots.indexOf(myEmblem);
  if (pos < 0) pos = 0;
  myEmblem = slots[(pos + d + slots.length) % slots.length];
  buildEmblemGrid(); syncProfile(); sfx.uiClick();
}
function cycleEmblemCategory(d) {
  if (!HAS_DATA || !EMBLEM_CATEGORIES.length) return;
  const i = Math.max(0, EMBLEM_CATEGORIES.indexOf(myEmblemCategory));
  myEmblemCategory =
    EMBLEM_CATEGORIES[(i + d + EMBLEM_CATEGORIES.length) % EMBLEM_CATEGORIES.length];
  myEmblem = emblemCategoryIndices(myEmblemCategory)[0];
  buildEmblemGrid(); syncProfile(); sfx.uiClick();
}
function cycleMap(d) {
  if (!HAS_DATA || !MAPS.length || !host) return;
  const i = Math.max(0, MAPS.findIndex(m => m.id === host.config.mapId));
  const next = MAPS[(i + d + MAPS.length) % MAPS.length];
  host.setConfig({ mapId: next.id });
  buildMapGrid(); renderHostLobby(); sfx.uiClick();
}
if ($("shirtPrev")) $("shirtPrev").onclick = () => cycleShirt(-1);
if ($("shirtNext")) $("shirtNext").onclick = () => cycleShirt(1);
if ($("emblemPrev")) $("emblemPrev").onclick = () => cycleEmblem(-1);
if ($("emblemNext")) $("emblemNext").onclick = () => cycleEmblem(1);
if ($("emblemCatPrev")) $("emblemCatPrev").onclick = () => cycleEmblemCategory(-1);
if ($("emblemCatNext")) $("emblemCatNext").onclick = () => cycleEmblemCategory(1);
if ($("mapPrev")) $("mapPrev").onclick = () => cycleMap(-1);
if ($("mapNext")) $("mapNext").onclick = () => cycleMap(1);

function syncSelectLabel(id) {
  const sel = $(id), label = $(id + "Label");
  if (!sel || !label) return;
  const opt = sel.options && sel.options[sel.selectedIndex];
  label.textContent = opt ? opt.textContent : String(sel.value || "");
}
function cycleSelect(id, d) {
  const sel = $(id);
  if (!sel || !sel.options || !sel.options.length) return;
  sel.selectedIndex = (sel.selectedIndex + d + sel.options.length) % sel.options.length;
  sel.value = sel.options[sel.selectedIndex].value;
  syncSelectLabel(id);
  if (sel.dispatchEvent && typeof Event !== "undefined")
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  else if (sel.dispatch) sel.dispatch("change");
  sfx.uiClick();
}
const ARROW_SELECTS = ["cfgGameType","cfgLeaders","cfgCash","cfgSlots",
  "cfgMode","cfgScore","cfgTime","debugWidth"];
if (typeof document !== "undefined" && document.querySelectorAll) {
  document.querySelectorAll("[data-arrow-for]").forEach(btn => {
    btn.onclick = () => cycleSelect(btn.dataset.arrowFor, +btn.dataset.arrowDir || 1);
  });
}
/* Dinheiro inicial padrão €1000 (print Diego: navegador restaurava 0) */
if ($("cfgCash") && $("cfgCash").options) {
  const cashOpts = [...$("cfgCash").options];
  const defCash = cashOpts.findIndex(o => o.value === "1000" || o.textContent === "1000");
  if (defCash >= 0) { $("cfgCash").selectedIndex = defCash; $("cfgCash").value = "1000"; }
}
ARROW_SELECTS.forEach(id => {
  syncSelectLabel(id);
  const sel = $(id);
  if (sel && sel.addEventListener) sel.addEventListener("change", () => syncSelectLabel(id));
});

/* ---------------- lobby: perfil, camisas e emblemas ---------------- */
function clientToken() {
  try {
    let t = localStorage.getItem("hooligans_mp_client_token");
    if (!t) {
      t = Math.random().toString(36).slice(2, 12) +
          Math.random().toString(36).slice(2, 8);
      localStorage.setItem("hooligans_mp_client_token", t);
    }
    return t;
  } catch (e) { return "aparelho-sem-storage"; }
}
/* Identidade do aparelho (não é segredo): abas do mesmo navegador
   compartilham; a presença leva o deviceId p/ a lista deduplicar
   salas do mesmo aparelho e marcar "sua sala" em qualquer aba. */
function deviceId() {
  try {
    let t = localStorage.getItem("hooligans_mp_device_id");
    if (!t || !/^[a-z0-9]{6,32}$/.test(t)) {
      t = Math.random().toString(36).slice(2, 12) +
          Math.random().toString(36).slice(2, 8);
      localStorage.setItem("hooligans_mp_device_id", t);
    }
    return t;
  } catch (e) { return null; }
}
function profile() {
  return { name: $("inName").value.trim() || "Jogador",
           team: $("inTeam").value.trim() || "Minha torcida",
           shirt: myShirt, emblem: myEmblem, token: clientToken() };
}
function buildShirtGrid() {
  if (!HAS_DATA) {
    $("shirtName").textContent =
      "As 24 camisas originais aparecem depois de gerar os dados (build/build_mp.py).";
    if (typeof updateProfilePreview === "function") updateProfilePreview();
    return;
  }
  const shirtRandom = myShirt >= SHIRTS.length;
  $("shirtName").textContent = shirtRandom
    ? "🎲 Aleatório · " + (SHIRTS.length + 1) + "/" + (SHIRTS.length + 1) + " (sorteia ao começar)"
    : SHIRTS[myShirt].name + " (mnshirt" + String(myShirt).padStart(2, "0") + ") · " +
      (myShirt + 1) + "/" + (SHIRTS.length + 1);
  const shirtPickImg = $("shirtPickImg");
  if (shirtPickImg) { shirtPickImg.hidden = shirtRandom; if (!shirtRandom) shirtPickImg.src = SHIRTS[myShirt].img; }
  if (typeof updateProfilePreview === "function") updateProfilePreview();
}
function buildEmblemGrid() {
  if (!HAS_DATA) {
    $("emblemName").textContent =
      "Os 22 emblemas originais aparecem depois de gerar os dados (build/build_mp.py).";
    if (typeof updateProfilePreview === "function") updateProfilePreview();
    return;
  }
  const emblemRandom = myEmblem >= EMBLEMS.length;
  if (!emblemRandom) myEmblemCategory = EMBLEMS[myEmblem].category;
  const catName = $("emblemCatName");
  if (catName) catName.textContent = myEmblemCategory + " · " +
    (EMBLEM_CATEGORIES.indexOf(myEmblemCategory) + 1) + "/" +
    EMBLEM_CATEGORIES.length;
  const slots = emblemCategoryIndices(myEmblemCategory);
  if (myEmblemCategory === "Originais") slots.push(EMBLEM_RANDOM);
  $("emblemName").textContent = emblemRandom
    ? "🎲 Aleatório · " + slots.length + "/" + slots.length + " (sorteia ao começar)"
    : EMBLEMS[myEmblem].name + " · " + EMBLEMS[myEmblem].category + " · " +
      (slots.indexOf(myEmblem) + 1) + "/" + slots.length;
  const emblemPickImg = $("emblemPickImg");
  if (emblemPickImg) { emblemPickImg.hidden = emblemRandom; if (!emblemRandom) emblemPickImg.src = EMBLEMS[myEmblem].img; }
  if (typeof updateProfilePreview === "function") updateProfilePreview();
}
function syncProfile() {
  if (host) { host.setHostProfile(profile()); renderHostLobby(); }
  if (client && client.yourId) client.setProfile(profile());
}
$("inName").addEventListener("change", syncProfile);
$("inTeam").addEventListener("change", syncProfile);

/* ---------------- menu principal: 5 funções ----------------
   Torcida (I.D.), História (Season), Briga MP (Riot), Opções e Sobre
   (no lugar do Exit, sem sair). Abertura do jogo cai sempre em
   Torcida (0.8.1, sem lembrar a última aba); voltar ao lobby após
   partida volta ao modo de onde saiu (História/Briga MP, 0.8.9). */
const PROFILE_STORAGE_KEY = "hooligans_mp_profile_v1";
const OPTIONS_STORAGE_KEY = "hooligans_mp_options_v1";
let menuPanel = "torcida";
let menuOptions = { collision: false, debugger: false, netMode: "lan" };
try {
  const savedOptions = typeof localStorage !== "undefined" &&
    JSON.parse(localStorage.getItem(OPTIONS_STORAGE_KEY) || "null");
  if (savedOptions && typeof savedOptions === "object") {
    menuOptions.collision = !!savedOptions.collision;
    menuOptions.debugger = !!savedOptions.debugger;
    menuOptions.netMode = NET.normalizeNetMode(savedOptions.netMode);
    /* 0.8.7 (Diego): opção de orientação removida de vez. Preferência
       antiga de layout forçado é apagada ao abrir — ninguém fica
       preso no vertical (bug: no vertical o seletor sumia). */
    if ("layout" in savedOptions && typeof localStorage !== "undefined") {
      const cleaned = { ...savedOptions };
      delete cleaned.layout;
      localStorage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(cleaned));
    }
  }
} catch (e) { /* opções corrompidas: usa o padrão */ }
function saveMenuOptions() {
  try {
    if (typeof localStorage !== "undefined")
      localStorage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(menuOptions));
  } catch (e) { /* sem persistência neste contexto */ }
}
function setMenuPanel(panel) {
  const known = ["torcida", "historia", "briga", "opcoes", "sobre"];
  menuPanel = known.includes(panel) ? panel : "torcida";
  document.querySelectorAll("[data-menu-panel]").forEach(b =>
    b.setAttribute("aria-pressed",
      b.dataset.menuPanel === menuPanel ? "true" : "false"));
  document.querySelectorAll("[data-menu-section]").forEach(section => {
    section.hidden = section.dataset.menuSection !== menuPanel;
  });
  closePicks();
  return menuPanel;
}
document.querySelectorAll("[data-menu-panel]").forEach(b => {
  b.onclick = () => { setMenuPanel(b.dataset.menuPanel); sfx.uiClick(); };
});
/* Menu nunca invisível: se uma imagem do menu falhar (caminho quebrado no
   empacotamento), ela some e fica o fallback desenhado em CSS — botão-pílula
   com rótulo em texto, fundo vermelho e painel claro. */
document.querySelectorAll("img[data-fallback-hide], img.panelArt, img.menuTitleImg").forEach(img => {
  const hide = () => {
    img.hidden = true;
    if (img.classList && img.classList.contains("menuTitleImg")) {
      const fallback = document.querySelector(".menuTitleFallback");
      if (fallback) fallback.hidden = false;
    }
  };
  img.addEventListener("error", hide);
  if (img.complete && img.naturalWidth === 0) hide();
});

/* Rede da Briga MP (caixa de seleção, pedido de Diego 20 dez 2026):
   LAN = mesmo Wi-Fi, só candidatos host (0.7.11, sem STUN/TURN);
   Web = redes diferentes, com STUN/TURN. Nos dois, se a ligação
   direta não abrir, a sala cai para o servidor de apresentação
   (reserva MQTT). Uma linha só de explicação (Diego, 21 dez:
   informações redundantes fora para poupar o layout). */
function netModeLabel(mode) {
  return NET.normalizeNetMode(mode) === "internet" ? "Web" : "LAN";
}
function renderNetMode() {
  const netMode = NET.normalizeNetMode(menuOptions.netMode);
  const sel = $("netModeSelect");
  if (sel) sel.value = netMode;
  $("netModeStatus").textContent = netMode === "internet"
    ? "Web: redes diferentes · direto, reserva se não abrir."
    : "LAN: mesmo Wi-Fi · direto, reserva se não abrir.";
  return netMode;
}
function setNetMode(netMode) {
  menuOptions.netMode = NET.normalizeNetMode(netMode);
  saveMenuOptions();
  renderNetMode();
  if (mode === "host" && roomHost && roomHost.opened &&
      roomHost.netMode !== menuOptions.netMode)
    openRoom(roomHost.code, { keepCpus: true }); // mesma sala, novo modo
  if (mode === "host" && $("offerCode").value &&
      lastInviteMode && lastInviteMode !== menuOptions.netMode)
    flowMsg("Você trocou o modo de rede: o convite gerado era do modo " +
      "anterior e não vale mais. Clique em Criar partida de novo para " +
      "gerar um convite no modo " +
      (menuOptions.netMode === "internet" ? "Web." : "LAN."), true);
  return menuOptions.netMode;
}
if ($("netModeSelect"))
  $("netModeSelect").onchange = e => {
    setNetMode(e.target.value); sfx.uiClick();
  };

/* Torcida: prévia grande, Confirmar salva e sincroniza; perfil salvo
   é restaurado ao abrir (antes de criar a sala). */
function updateProfilePreview() {
  const p = profile();
  const shirtPreview = $("profileShirtPreview"), emblemPreview = $("profileEmblemPreview");
  if (HAS_DATA) {
    shirtPreview.hidden = p.shirt >= SHIRTS.length;
    emblemPreview.hidden = p.emblem >= EMBLEMS.length;
    if (!shirtPreview.hidden) shirtPreview.src = SHIRTS[p.shirt].img;
    if (!emblemPreview.hidden) emblemPreview.src = EMBLEMS[p.emblem].img;
  } else {
    shirtPreview.hidden = true; emblemPreview.hidden = true;
    shirtPreview.removeAttribute && shirtPreview.removeAttribute("src");
    emblemPreview.removeAttribute && emblemPreview.removeAttribute("src");
  }
  shirtPreview.alt = "Camisa escolhida: " + (p.shirt >= SHIRTS.length ? "aleatória" : SHIRTS[p.shirt].name);
  emblemPreview.alt = "Emblema escolhido: " + (p.emblem >= EMBLEMS.length ? "aleatório" : EMBLEMS[p.emblem].name);
  $("profilePlayerPreview").textContent = p.name;
  $("profileTeamPreview").textContent = p.team;
}
function saveProfile() {
  try {
    if (typeof localStorage !== "undefined")
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ ...profile(), emblemV: 2 }));
  } catch (e) { /* sem persistência neste contexto */ }
}
function loadSavedProfile() {
  try {
    const raw = typeof localStorage !== "undefined" &&
      localStorage.getItem(PROFILE_STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || typeof saved !== "object") return false;
    if (typeof saved.name === "string" && saved.name.trim())
      $("inName").value = saved.name.slice(0, 24);
    if (typeof saved.team === "string" && saved.team.trim())
      $("inTeam").value = saved.team.slice(0, 24);
    if (Number.isInteger(saved.shirt) && saved.shirt >= 0 && saved.shirt <= SHIRTS.length)
      myShirt = saved.shirt;
    if (Number.isInteger(saved.emblem) && saved.emblem >= 0 && saved.emblem <= EMBLEMS.length)
      // perfil antigo: 22 era o aleatório (hoje 22 é o 1º escudo BR)
      myEmblem = saved.emblemV !== 2 && saved.emblem === 22 && EMBLEMS.length > 22
        ? EMBLEM_RANDOM : saved.emblem;
    return true;
  } catch (e) { return false; }
}
loadSavedProfile();
$("btnProfileConfirm").onclick = () => {
  saveProfile();
  syncProfile();
  updateProfilePreview();
  $("profileStatus").textContent =
    "Perfil confirmado e salvo neste aparelho: " + profile().team +
    " (" + profile().name + ").";
  sfx.uiClick();
};
["inName", "inTeam"].forEach(id =>
  $(id).addEventListener("input", updateProfilePreview));

/* História: as 11 fases pelos arquivos originais. Só a fase 1 existe
   jogável hoje, e fica na página single-player separada — aqui nada
   finge jogar nem inventa link. */
const STORY_PHASES = [
  "Going Dutch", "France", "Contained in England", "Urban Violence",
  "High Land", "Massive Kill", "Italian Blowups",
  "La Rue de Grande Vitesse", "Costa del Party", "City's Blowback",
  "Fase 11",
];
let storySelected = 0;
function renderStory() {
  const story = STORY.length ? STORY : STORY_PHASES.map((title, i) => ({
    id: "st" + (i + 1), title, objective: null, teams: null,
  }));
  if (storySelected >= story.length) storySelected = 0;
  const chosen = story[storySelected];
  $("storySelectedLabel").textContent = (storySelected + 1) + ". " + chosen.title + " (" + (storySelected + 1) + "/" + story.length + ")";
  const storyImg = $("storyPickImg");
  if (storyImg) {
    const prev = chosen.prev || ("maps/st" + (storySelected + 1) + "_prev.jpg");
    storyImg.hidden = false; storyImg.src = "data/" + prev;
  }
  const obj = chosen.objective;
  $("storyBriefing").textContent = obj
    ? obj.text + " Fonte: " + obj.source + "."
    : "Dados do jogo ainda não gerados — rode o build com a sua cópia original para liberar as 11 fases.";
  const rumble = $("btnStoryRumble");
  rumble.disabled = !STORY.length;
  rumble.title = STORY.length
    ? "Jogar a fase escolhida contra a torcida rival da CPU"
    : "Gere os dados do jogo (build) para liberar a História";
  const st = $("storyStatus");
  if (st) st.textContent = STORY.length
    ? STORY.length + " fases jogáveis contra a CPU rival."
    : "Dados não gerados.";
}
if ($("btnStoryRumble"))
  $("btnStoryRumble").onclick = () => { startStory(); sfx.uiClick(); };
function startStory() {
  if (!STORY.length) {
    const st = $("storyStatus");
    if (st) st.textContent = "Dados da História não gerados — " +
      "rode o build com a sua cópia original para liberar as fases.";
    flowMsg("Dados da História não gerados.", true);
    return;
  }
  const map = STORY[storySelected];
  mode = "solo"; myId = "p1";
  ensureHost();
  if (!host) return;
  const me = profile();
  const botTeam = map.teams && map.teams[2] ? map.teams[2] : null;
  const rival = {
    name: "CPU", team: (botTeam && botTeam.name) || "Torcida rival",
    shirt: ((myShirt % 24) + 6) % 24, emblem: ((myEmblem % 22) + 7) % 22,
    cpu: true, ready: true,
  };
  const players = host.startStory(map, me, rival);
  enterGame(map, players, storedDebugLines(map.id));
}
function cycleStory(d) {
  const n = STORY.length || STORY_PHASES.length;
  storySelected = (storySelected + d + n) % n;
  renderStory(); sfx.uiClick();
}
if ($("storyPrev")) $("storyPrev").onclick = () => cycleStory(-1);
if ($("storyNext")) $("storyNext").onclick = () => cycleStory(1);
renderStory();

/* Dois modelos de layout próprios: horizontal (computador) e
   vertical (smartphone). 0.8.7 (Diego): sem opção de orientação —
   o aparelho decide: computador renderiza horizontal, smartphone
   (Android/iPhone/qualquer) renderiza vertical, mesmo deitado.
   O modelo ativo vai em body[data-layout] e o CSS é separado. */
function isSmartphoneDevice(env) {
  const nav = (env && env.navigator) ||
    (typeof navigator !== "undefined" ? navigator : null);
  const ua = typeof env === "string" ? env
    : (env && env.userAgent) || (nav && nav.userAgent) || "";
  if (nav && nav.userAgentData && nav.userAgentData.mobile === true)
    return true;
  if (/iPhone|iPod|Windows Phone|webOS|BlackBerry|Opera Mini|IEMobile|Android.*Mobile|Mobile[^)]*Firefox/i.test(ua))
    return true;
  /* Smartphone em "modo desktop" do navegador: UA mente, mas a tela
     física pequena + toque grosso denunciam. PC com tela de toque
     tem lado menor bem maior que 540 px e não cai aqui. */
  const scr = (env && env.screen) ||
    (typeof screen !== "undefined" ? screen : null);
  const touch = (env && env.maxTouchPoints) ||
    (nav && nav.maxTouchPoints) || 0;
  const coarse = env && typeof env.coarsePointer === "boolean"
    ? env.coarsePointer
    : (typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia("(pointer: coarse)").matches : false);
  if (scr && touch > 0 && coarse &&
      Math.min(scr.width || 0, scr.height || 0) > 0 &&
      Math.min(scr.width || 0, scr.height || 0) <= 540)
    return true;
  return ua ? false : null; // sem UA (teste): quem chama usa a proporção
}
function applyLayout(winW, winH, env) {
  const w = winW !== undefined ? winW
    : (typeof window !== "undefined" && window.innerWidth) || 1280;
  const h = winH !== undefined ? winH
    : (typeof window !== "undefined" && window.innerHeight) || 720;
  const smartphone = isSmartphoneDevice(env);
  const mode = smartphone === true ? "vertical"
    : smartphone === false ? "horizontal"
    : (h > w || w <= 560 ? "vertical" : "horizontal");
  const prevMode = typeof document !== "undefined" && document.body &&
    document.body.dataset ? document.body.dataset.layout : null;
  if (typeof document !== "undefined" && document.body && document.body.dataset)
    document.body.dataset.layout = mode;
  if (mode === "vertical" && prevMode && prevMode !== mode &&
      typeof game !== "undefined" && game.on && game.debugOpen)
    toggleDebugger(false); // depurador desligado no smartphone vertical
  if (prevMode && prevMode !== mode && HAS_DATA &&
      typeof buildMapGrid === "function") buildMapGrid();
  return mode;
}
applyLayout();

/* Opções: som (SFX liga/desliga + volume persistido, tecla M continua,
   sem música de fundo) e toggles reais de entrada na partida. */
function renderOptions() {
  renderSfxButtons();
  const pct = Math.round(sfx.volume * 100);
  $("optVolume").value = String(pct);
  $("optVolumeValue").textContent = pct + "%";
  $("optCollision").checked = !!menuOptions.collision;
  $("optDebugger").checked = !!menuOptions.debugger;
}
$("optVolume").addEventListener("input", () => {
  unlockAudio();
  sfx.setVolume(Number($("optVolume").value) / 100);
  renderOptions();
  $("optionsStatus").textContent =
    "Volume dos SFX: " + Math.round(sfx.volume * 100) + "% (salvo).";
});
$("optVolume").addEventListener("change", () => { if (!sfx.muted) sfx.uiClick(); });
$("optCollision").addEventListener("change", () => {
  menuOptions.collision = !!$("optCollision").checked;
  saveMenuOptions();
  $("optionsStatus").textContent = menuOptions.collision
    ? "Overlay de colisão vai aparecer ao entrar na partida (C esconde)."
    : "Overlay de colisão desligado ao entrar (C mostra).";
});
$("optDebugger").addEventListener("change", () => {
  menuOptions.debugger = !!$("optDebugger").checked;
  saveMenuOptions();
  $("optionsStatus").textContent = menuOptions.debugger
    ? "Depurador vai abrir ao entrar na partida (F2 ou Ctrl+Shift+D fecha)."
    : "Depurador fechado ao entrar (F2 ou Ctrl+Shift+D abre, sem clicar em botões).";
});

/* ---------------- lobby: mapas e config (anfitrião) ---------------- */
function mapMetaText(m) {
  const pubs = m.props.filter(p => p.t === "pub" && p.access !== false).length;
  const shops = m.props.filter(p => p.t === "shop" && p.access !== false).length;
  const weapons = m.props.filter(p => p.t === "weapon" && p.access !== false).length;
  const buildings = m.props.filter(p => p.t === "building" && p.access !== false).length;
  return m.map_px[0] + "×" + m.map_px[1] + " · " + pubs + " pubs · " +
    shops + " lojas · " + buildings + " prédios/casas · 🔫 " + weapons + " armas · " +
    playableBricks(m).length + " pilhas 🧱";
}
function buildMapGrid() {
  const namesOnly = typeof document !== "undefined" && document.body &&
    document.body.dataset && document.body.dataset.layout === "vertical";
  if (!HAS_DATA) {
    $("mapPickName").textContent = "Mapas indisponíveis (dados não gerados)";
    return;
  }
  const selected = MAPS.find(m => host && host.config.mapId === m.id) || MAPS[0];
  if (selected) {
    $("mapPickName").textContent =
      selected.id.toUpperCase() + " — " + selected.title;
    const pickImg = $("mapPickImg"), previewImg = $("mapPreviewImg");
    if (namesOnly) {
      if (pickImg) pickImg.hidden = true;
      if (previewImg) previewImg.hidden = true;
    } else {
      if (pickImg) { pickImg.hidden = false; pickImg.src = "data/" + selected.prev; }
      if (previewImg) { previewImg.hidden = false; previewImg.src = "data/" + selected.prev; }
    }
    $("mapMeta").textContent = mapMetaText(selected);
  }
}
const SCORE_OPTIONS = {
  strategic: [[250000, "250 (×1000)"], [500000, "500 (×1000)"],
    [1000000, "1000 (×1000)"], [0, "Sem limite"]],
  holdcup: [[60, "60 s de taça"], [120, "120 s de taça"],
    [300, "300 s de taça"], [0, "Sem limite"]],
  drinkit: [[500, "€500 em cerveja"], [1000, "€1000 em cerveja"],
    [2500, "€2500 em cerveja"], [0, "Sem limite"]],
};
let lastCfgMode = null;
function syncConfig() {
  const mode = $("cfgMode") ? $("cfgMode").value : "lastman";
  const limited = !!SCORE_OPTIONS[mode]; // manual: score/tempo nos 3 modos
  if ($("cfgScore")) $("cfgScore").disabled = !limited;
  if ($("cfgTime")) $("cfgTime").disabled = !limited;
  if (limited && mode !== lastCfgMode && $("cfgScore")) {
    const sel = $("cfgScore");
    sel.innerHTML = SCORE_OPTIONS[mode].map(([v, t]) =>
      '<option value="' + v + '">' + t + "</option>").join("");
    sel.selectedIndex = mode === "strategic" ? 2 : 1;
    sel.value = sel.options[sel.selectedIndex].value;
    syncSelectLabel("cfgScore");
    if ($("cfgScoreName")) $("cfgScoreName").textContent =
      mode === "holdcup" ? "Limite de taça" :
      mode === "drinkit" ? "Limite de cerveja" : "Limite de score";
  }
  lastCfgMode = mode;
  if (!host) return;
  host.setConfig({
    leaders: +$("cfgLeaders").value, cash: +$("cfgCash").value,
    slots: +$("cfgSlots").value, police: $("cfgPolice").checked,
    mode: $("cfgMode").value, scoreLimit: +$("cfgScore").value,
    timeLimit: +$("cfgTime").value,
  });
  renderHostLobby();
}
["cfgLeaders", "cfgCash", "cfgSlots", "cfgPolice", "cfgMode", "cfgScore", "cfgTime"].forEach(id =>
  $(id).addEventListener("change", syncConfig));

function playerListHtml(players, removable) {
  return players.map(p => {
    const tags = [p.host ? "anfitrião" : p.cpu ? "CPU" : "jogador",
                  p.ready ? "pronto" : "aguardando"]
      .map((t, i) => '<span class="tag' + (i === 1 && p.ready ? " ready" : "") + '">' + t + "</span>").join(" ");
    const rm = removable && !p.host
      ? '<button data-remove="' + p.id + '" title="Remover">✕</button>' : "";
    return "<li><img class=\"emblem\" src=\"" + emblemAt(p.emblem || 0).img + "\" alt=\"\">" +
      "<img src=\"" + SHIRTS[p.shirt].img + "\" alt=\"\">" +
      '<div class="who"><b></b><span>' +
      (p.shirtRandom ? "🎲 camisa aleatória" : SHIRTS[p.shirt].name) + " · " +
      (p.emblemRandom ? "🎲 emblema aleatório" : emblemAt(p.emblem || 0).name) +
      "</span></div>" + tags + rm + "</li>";
  }).join("");
}
function fillPlayerNames(ul, players) {
  [...ul.querySelectorAll(".who b")].forEach((el, i) => {
    el.textContent = players[i].team + " (" + players[i].name + ")";
  });
}
function renderHostLobby() {
  if (!HAS_DATA) { applyDataState(); return; }
  if (!host) return;
  lobbyPlayers = host.lobbyState().players;
  const ul = $("playerList");
  ul.innerHTML = playerListHtml(lobbyPlayers, true);
  fillPlayerNames(ul, lobbyPlayers);
  ul.querySelectorAll("[data-remove]").forEach(b => b.onclick = () => {
    host.removePlayer(b.dataset.remove); renderHostLobby();
  });
  if (roomHost && roomHost.opened) roomHost.updateInfo();
  const requireTwoHumans = mode === "host";
  const can = host.canStart({ requireTwoHumans });
  /* Botão nunca mudo: fica clicável e o clique explica o motivo
     (21 dez: "botões de iniciar jogo não estão funcionando" era
     botão desabilitado sem explicação visível o bastante). */
  $("btnStart").disabled = !!host.game;
  const hp = lobbyPlayers.find(p => p.host);
  const hb = $("btnHostReady");
  if (hb) { hb.hidden = mode !== "host";
    hb.setAttribute("aria-pressed", hp && hp.ready ? "true" : "false");
    hb.textContent = hp && hp.ready ? "Pronto ✓ (clique para cancelar)" : "Estou pronto"; }
  $("startHint").textContent = can
    ? "Tudo pronto: clique em Começar partida."
    : (requireTwoHumans && host.humanCount() < 2
      ? "Aguardando outro jogador — a partida multiplayer precisa " +
        "de 2 jogadores (CPU não conta). Para jogar sozinho, use " +
        "Jogar sozinho (CPU)."
      : lobbyPlayers.length < 2
        ? "Esperando jogadores: envie o convite acima ou adicione uma CPU."
        : "Aguardando todos os jogadores marcarem pronto.");
}
let clientLobbyShown = false;
function renderClientLobby() {
  if (!client || !client.lobby) return;
  lobbyPlayers = client.lobby.players;
  $("clientLobby").hidden = false;
  /* 0.7.12 (Diego conectou e não achou o botão): conectado, a sala
     do convidado toma a tela — lista de salas sai da frente e o
     "Estou pronto" fica visível sem rolagem escondida, nos dois
     layouts. Antes ele morava na 2ª coluna, abaixo da lista, e no
     vertical caía para fora da tela. */
  $("clientPanel").classList.add("connected");
  const c = client.lobby.config;
  const map = MAPS.find(m => m.id === c.mapId);
  $("clientCfg").textContent = "Mapa: " + (map ? map.title : c.mapId) +
    " · líderes: " + c.leaders + " · dinheiro inicial: " + c.cash +
    " · slots: " + c.slots + " · polícia: " + (c.police ? "sim" : "não") +
    " · modo: " + (MODE_NAMES[c.mode] || c.mode);
  const ul = $("clientPlayers");
  ul.innerHTML = playerListHtml(lobbyPlayers, false);
  fillPlayerNames(ul, lobbyPlayers);
  const me = lobbyPlayers.find(p => p.id === client.yourId);
  if (me) { ready = !!me.ready;
    $("btnReady").setAttribute("aria-pressed", ready ? "true" : "false");
    $("btnReady").textContent = ready ? "Pronto ✓ (clique para cancelar)" : "Estou pronto";
  }
  if (!clientLobbyShown) { clientLobbyShown = true;
    try { $("btnReady").scrollIntoView({ block: "nearest" }); } catch (e) {} }
  if (me && !me.shirtRandom && me.shirt !== myShirt) { myShirt = me.shirt; buildShirtGrid(); }
  if (me && !me.emblemRandom && (me.emblem || 0) !== myEmblem) { myEmblem = me.emblem || 0; buildEmblemGrid(); }
}
function lobbyMsg(text) { $("lobbyMsg").textContent = text || ""; }
/* Diagnóstico copiável (0.7.2): o print cortava o fim; agora o
   texto inteiro vai para a área de transferência p/ colar no chat. */
let lastDiagText = "", lastHostDiagText = "";
async function copyDiagText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    if (btn) { const old = btn.textContent;
      btn.textContent = "✓ Diagnóstico copiado";
      setTimeout(() => { btn.textContent = old; }, 2500); }
  } catch (e) {
    if (btn) btn.textContent = "Não consegui copiar — print a tela";
  }
}
if ($("btnCopyDiag")) $("btnCopyDiag").onclick = e =>
  copyDiagText(lastDiagText, e.currentTarget || e.target);
if ($("btnCopyHostDiag")) $("btnCopyHostDiag").onclick = e =>
  copyDiagText(lastHostDiagText, e.currentTarget || e.target);
function chatLine(name, shirt, text, emblem) {
  const log = $("chatLog");
  const div = document.createElement("div");
  const b = document.createElement("b");
  b.textContent = name + ": ";
  if (shirt !== null && shirt !== undefined) b.style.color = SHIRTS[shirt].primary;
  if (emblem !== null && emblem !== undefined && EMBLEMS[emblem]) {
    const im = document.createElement("img");
    im.src = EMBLEMS[emblem].img; im.alt = "";
    im.style.cssText = "width:18px;height:18px;vertical-align:-4px;margin-right:4px";
    div.appendChild(im);
  }
  div.append(b, document.createTextNode(text));
  log.appendChild(div);
  while (log.children.length > 40) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}

/* ---------------- sessão anfitrião ---------------- */
function ensureHost() {
  if (!HAS_DATA) return null;
  if (host) return host;
  host = new NET.HostSession({
    host: profile(),
    debugLinesByMap: debugStore.maps,
    config: { mapId: "mp2", leaders: 1, cash: 1000, slots: 4, police: true, mode: "lastman", scoreLimit: 1000000, timeLimit: 0 },
    send: (clientId, msg) => {
      if (clientId === "host") { onHostLocalMsg(msg); return; }
      const pp = pendingPeers.find(x => x.clientId === clientId);
      if (pp) pp.peer.send(msg);
    },
    onEvent: ev => {
      if (ev.t === "returnLobby" && mode !== "client") {
        showLobbyAfterReturn("Partida encerrada — todos voltaram à sala. Clientes precisam marcar pronto de novo.");
        return;
      }
      if (ev.t === "notice") { lobbyMsg(ev.text); if (game.on) feed(ev.text); }
      if (ev.t === "chat" && game.on) { chatLine(ev.name, ev.shirt, ev.text, ev.emblem); sfx.chat(); }
      if (ev.t === "shirtChanged")
        lobbyMsg("Camisa repetida: " + ev.player.name + " ficou com " + SHIRTS[ev.to].name + ".");
      if (ev.t === "emblemChanged")
        lobbyMsg("Emblema repetido: " + ev.player.name + " ficou com " + emblemAt(ev.to).name + ".");
      renderHostLobby();
    },
  });
  myId = "p1";
  return host;
}
function onHostLocalMsg(msg) {
  if (msg.t === "lobby") renderHostLobby();
  if (msg.t === "notice") { lobbyMsg(msg.text); if (game.on) feed(msg.text); }
}
$("btnAddCpu").onclick = () => {
  if (!HAS_DATA) { applyDataState(); return; }
  ensureHost();
  if (!host.addCpu()) lobbyMsg("Sala cheia ou partida já começou.");
  renderHostLobby();
};
$("btnStart").onclick = () => {
  if (!HAS_DATA) { applyDataState(); return; }
  ensureHost(); syncConfig();
  let map = MAPS.find(m => m.id === host.config.mapId);
  if (!map) {
    /* História grava config.mapId = fase (st1…), que não é mapa MP:
       sem esta guarda o clique em Começar partida quebrava em
       map.id e o botão parecia morto (bug achado em teste, 0.7.10). */
    map = MAPS.find(m => m.id === "mp2") || MAPS[0];
    if (!map) {
      const msg = "Nenhum mapa multiplayer carregado — recarregue a página.";
      lobbyMsg(msg); flowMsg(msg, true); return;
    }
    host.setConfig({ mapId: map.id });
  }
  host.setDebugLines(map.id, storedDebugLines(map.id), map);
  const r = host.start(map, { requireTwoHumans: mode === "host" });
  if (!r.ok) { lobbyMsg(r.error); flowMsg(r.error, true); return; }
  enterGame(map, host.lobbyState().players);
};

/* convites P2P (LAN ou Web, código manual).
   Fluxo: clicar em "Criar partida" já gera o convite e rola até ele —
   nenhum clique extra escondido abaixo dos mapas. */
function flowMsg(text, isError) {
  const el = $("modeFlow");
  if (!el) return;
  el.textContent = text || "";
  el.classList.toggle("show", !!text);
  el.classList.toggle("error", !!isError);
}
function scrollToEl(el) {
  if (el && el.scrollIntoView)
    el.scrollIntoView({ behavior: "smooth", block: "start" });
}
function webRtcProblem() {
  if (typeof RTCPeerConnection !== "undefined" && RTCPeerConnection) return null;
  return "WebRTC indisponível neste navegador/contexto, então não dá para " +
    "criar a conexão P2P. Abra o jogo pelo arquivo local (index.html), " +
    "por http://localhost ou por uma página https — não por " +
    "http://IP-da-LAN. Enquanto isso, o modo Jogar sozinho (CPU) funciona.";
}
/* Convite simples (Diego, 18 dez 2026): criar gera e já copia;
   botões chamativos Copiar/Colar; o código longo fica escondido atrás
   de detalhe opcional, só para conferir/colar manualmente. */
const CODE_DETAILS = { offerCode: "offerDetails", answerCode: "answerDetails",
                       joinOffer: "joinOfferDetails",
                       joinAnswer: "joinAnswerDetails" };
function setCodeDetailsOpen(textareaId, open) {
  const details = $(CODE_DETAILS[textareaId]);
  if (details) details.open = !!open;
  if (open) { // o campo mora dentro do convite manual recolhido
    const manual = $(textareaId === "joinOffer" || textareaId === "joinAnswer"
      ? "manualInviteClient" : "manualInvite");
    if (manual) manual.open = true;
  }
}
async function copyCodeValue(text, btn, textareaId, auto) {
  const value = String(text || "").trim();
  if (!value) return false;
  let copied = false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard &&
        navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
      copied = true;
    }
  } catch (e) { copied = false; }
  if (!copied && !auto && textareaId) {
    // fallback manual: abre o detalhe, seleciona e usa execCommand
    setCodeDetailsOpen(textareaId, true);
    const el = $(textareaId);
    if (el && el.select) el.select();
    try { copied = !!(document.execCommand && document.execCommand("copy")); }
    catch (e) { copied = false; }
  }
  if (copied && btn) {
    btn.textContent = "Copiado!";
    setTimeout(() => { btn.textContent = btn.dataset.label; }, 1600);
  }
  return copied;
}
async function copyText(id, btn) {
  const el = $(id);
  if (!el || !String(el.value || "").trim()) {
    setCodeDetailsOpen(id, true);
    if (el && el.focus) el.focus();
    if (btn) {
      btn.textContent = "Sem código ainda";
      setTimeout(() => { btn.textContent = btn.dataset.label; }, 1600);
    }
    return false;
  }
  return copyCodeValue(el.value, btn, id, false);
}
async function pasteCode(targetId, statusId, okMsg, focusId) {
  let text = "";
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard &&
        navigator.clipboard.readText)
      text = await navigator.clipboard.readText();
  } catch (e) { text = ""; }
  text = String(text || "").trim();
  if (text) {
    $(targetId).value = text;
    setCodeDetailsOpen(targetId, false);
    if (statusId) $(statusId).textContent = okMsg;
    flowMsg(okMsg);
    const focusEl = focusId && $(focusId);
    if (focusEl && focusEl.focus) focusEl.focus();
    return true;
  }
  setCodeDetailsOpen(targetId, true);
  const msg = "Não consegui ler a área de transferência: cole o código " +
    "manualmente no campo que abri abaixo.";
  if (statusId) $(statusId).textContent = msg;
  flowMsg(msg, true);
  const el = $(targetId);
  if (el && el.focus) el.focus();
  return false;
}
/* Sala anunciada na lista Salas abertas: anfitrião cria, o outro
   aparelho toca na sala e entra (sem digitar nada). Sinalização via
   broker MQTT público; jogo direto P2P. O convite manual HMP2 fica
   recolhido, como reserva discreta (1.0.6, print PC do Diego). */
function wireHostPeer(peer, pp) {
  peer.onmessage = raw => {
    const msg = NET.parseMsg(raw);
    if (!msg) return;
    if (!pp.joined && msg.t === "hello") {
      const p = host.addClient(pp.clientId, msg);
      pp.joined = !!p;
      if (!p) peer.close();
      renderHostLobby();
      if (p) flowMsg(p.name + " entrou na sala. Quando todos estiverem " +
        "prontos, feche o convite e clique em Começar partida.");
    } else if (pp.joined) host.handle(pp.clientId, msg);
  };
  peer.onclose = () => {
    if (pp.joined) host.disconnect(pp.clientId);
    pendingPeers = pendingPeers.filter(x => x !== pp);
    renderHostLobby();
  };
  peer.ondiag = () => {
    if (pp.joined) return;
    lastHostDiagText = "HooligansRTS v" + GAME_VERSION + " anfitrião · " + peer.diagText();
    const b = $("btnCopyHostDiag"); if (b) b.hidden = false;
    if (["checking", "connected", "completed"].includes(peer.diag.iceState))
      $("roomStatus").textContent = "Ligando ao jogador… " + peer.diagText();
  };
  peer.onstate = st => {
    if (!pp.joined && ["checking", "connected", "completed"].includes(st))
      $("roomStatus").textContent = "Ligando ao jogador… " + peer.diagText();
    if (["failed", "closed"].includes(st) && !pp.joined) {
      const msg = "⚠ O jogador não conseguiu fechar a ligação (" + st +
        "). " + peer.diagText() +
        ". Peça para ele tocar na sua sala de novo na lista.";
      lastHostDiagText = "HooligansRTS v" + GAME_VERSION + " anfitrião · " + msg;
      const b = $("btnCopyHostDiag"); if (b) b.hidden = false;
      $("roomStatus").textContent = msg;
      flowMsg(msg, true);
    }
  };
}
function roomInfo() {
  const p = profile();
  const map = MAPS.find(m => host && host.config.mapId === m.id);
  return {
    name: p.name, team: p.team,
    gameMode: MODE_NAMES[$("cfgMode") ? $("cfgMode").value : "lastman"] || "",
    map: map ? map.title : "",
    players: host ? host.players.filter(p => !p.cpu).length : 1,
    cpus: host ? host.players.filter(p => p.cpu).length : 0,
    slots: host ? host.config.slots : 4,
    started: !!(host && host.game),
    version: GAME_VERSION,
  };
}
/* Lobby de salas abertas (1.0.5): lista ao vivo via presença MQTT;
   tocar numa sala preenche o código e entra. Texto via textContent
   (nome/time vêm da rede = entrada não confiável). */
function setJoinStatus(text, isError) {
  /* Status de entrada num lugar só, embaixo da lista de salas.
     Antes também ia para o banner do topo e o erro aparecia
     duplicado e cortado no celular (print Diego, 20 dez 2026). */
  const el = $("joinStatus");
  if (el) {
    el.textContent = text || "";
    el.classList.toggle("error", !!isError);
  }
  flowMsg("");
}
/* Diagnóstico da entrada numa linha só: o print do próximo teste
   diz em que etapa parou (pedido, resposta, candidatos, ICE). */
let joinDiag = null;
function joinDiagText() {
  if (!joinDiag) return "";
  const peerDiag = clientPeer && clientPeer.diagText
    ? clientPeer.diagText() : (joinDiag.ice || "");
  return joinDiag.stages.join(" ✓ ") +
    (peerDiag ? " · " + peerDiag : "");
}
function diagJoin(stage, detail) {
  if (!joinDiag) joinDiag = { stages: [], ice: "" };
  if (stage && !joinDiag.stages.includes(stage)) joinDiag.stages.push(stage);
  if (detail !== undefined) joinDiag.ice = detail;
  lastDiagText = "HooligansRTS v" + GAME_VERSION + " convidado · " + joinDiagText();
  const el = $("joinStatus");
  if (el) {
    el.classList.remove("error");
    el.textContent = "Entrando… " + joinDiagText();
  }
  const b = $("btnCopyDiag"); if (b) b.hidden = false;
  flowMsg("");
}
const candLabel = peer => peer && peer.diagText
  ? peer.diagText()
  : peer && peer.ice && peer.ice.candidateTypes.length
    ? "candidatos " + peer.ice.candidateTypes.join("/") : "candidatos ?";
function isOwnRoom(r) {
  if (!r) return false;
  if (ownRoom && r.code === ownRoom.code && r.hostId === ownRoom.hostId)
    return true;
  const dev = deviceId();
  return !!(dev && r.deviceId && r.deviceId === dev);
}
const roomCardByCode = new Map();
function renderRoomList(rooms) {
  const box = $("roomList"), st = $("roomListStatus");
  if (!box) return;
  lastRooms = rooms || [];
  if (!lastRooms.length) {
    for (const [code, b] of roomCardByCode) {
      if (b.remove) b.remove();
      const i = box.children.indexOf(b);
      if (i >= 0) box.children.splice(i, 1);
      roomCardByCode.delete(code);
    }
    if (st) st.textContent = "Nenhuma sala aberta agora. Peça ao anfitrião " +
      "para clicar em Criar partida — a sala aparece aqui sozinha.";
    return;
  }
  if (st) st.textContent = lastRooms.length + (lastRooms.length === 1
    ? " sala aberta — toque para entrar." : " salas abertas — toque para entrar.");
  const seen = new Set();
  for (const r of lastRooms) {
    seen.add(r.code);
    let b = roomCardByCode.get(r.code);
    if (!b) {
      b = document.createElement("button");
      b.type = "button"; b.className = "roomCard";
      b.setAttribute("role", "listitem");
      const top = document.createElement("span"); top.className = "roomCardTop";
      const who = document.createElement("span"); who.className = "roomCardWho";
      const act = document.createElement("span"); act.className = "roomCardAction";
      top.append(who, act);
      const meta = document.createElement("span"); meta.className = "roomCardMeta";
      b.append(top, meta);
      b._who = who; b._act = act; b._meta = meta;
      roomCardByCode.set(r.code, b);
      box.appendChild(b);
    }
    /* Nó reaproveitado entre heartbeats: o botão tocado não some
       no meio do gesto (causa do "nada acontece" no celular). */
    const own = isOwnRoom(r);
    const joining = joiningRoomCode === r.code;
    /* 0.7.11: desencontro de versão nunca passa despercebido
       (celular v0.7.9 x PC v0.7.10 no teste de Diego). */
    const versionMismatch = !own && r.version !== GAME_VERSION;
    b.dataset.code = r.code;
    b.dataset.hostId = r.hostId || "";
    b.disabled = joining;
    b.classList.toggle("ownRoom", own);
    b.classList.toggle("versionMismatch", versionMismatch);
    b.classList.toggle("joining", joining);
    b.setAttribute("aria-label", own
      ? "Sua sala neste aparelho"
      : joining ? "Entrando na sala" : "Entrar na sala");
    b._who.textContent = (r.team || "Torcida") +
      (r.name ? " (" + r.name + ")" : "");
    b._act.textContent = own ? "Sua sala neste aparelho"
      : joining ? "Entrando…"
      : versionMismatch ? "Versão diferente" : "Entrar →";
    b._meta.textContent = [r.gameMode, r.map,
      r.players + "/" + r.slots + " jogadores" +
        (r.cpus ? " (+" + r.cpus + " CPU)" : ""),
      netModeLabel(r.netMode),
      r.started ? "partida em andamento" : "aguardando",
      versionMismatch
        ? "⚠ sala em v" + (r.version || "?") + ", tu estás em v" +
          GAME_VERSION + " — atualiza/recarrega"
        : null].filter(Boolean).join(" · ");
    b.onclick = () => {
      if (own) {
        setJoinStatus("Essa é a sua sala, criada neste aparelho. " +
          "Para jogar com outra pessoa, ela entra pela lista no " +
          "aparelho dela; aqui você volta em Criar partida.", true);
        return;
      }
      if (versionMismatch) {
        setJoinStatus("⚠ Essa sala está em v" + (r.version || "?") +
          " e tu estás em v" + GAME_VERSION +
          " — atualiza/recarrega os dois aparelhos para a mesma " +
          "versão (confere o selo ao lado de STORM OVER EUROPE) " +
          "e toca na sala de novo.", true);
        return;
      }
      if (joiningRoomCode) {
        setJoinStatus("Já estou entrando numa sala — aguarde a " +
          "resposta ou o erro aparecer aqui.");
        return;
      }
      $("roomCodeInput").value = r.code;
      joinRoom(false, r);
    };
  }
  for (const [code, b] of [...roomCardByCode]) {
    if (seen.has(code)) continue;
    if (b.remove) b.remove();
    const i = box.children.indexOf(b);
    if (i >= 0) box.children.splice(i, 1);
    roomCardByCode.delete(code);
  }
}
function startRoomBrowser() {
  if (roomBrowser || !HAS_DATA) return;
  const st = $("roomListStatus");
  if (st) st.textContent = "Procurando salas abertas…";
  roomBrowser = new NET.RoomBrowser({
    onRooms: renderRoomList,
    onStatus: (status, info) => {
      if (!st) return;
      if (status === "error")
        st.textContent = "Não consegui listar as salas (" + info +
          "). Continuo tentando em segundo plano; confira a " +
          "internet ou use o convite manual.";
      else if (status === "listening" && !lastRooms.length)
        st.textContent = "Nenhuma sala aberta agora. Peça ao " +
          "anfitrião para clicar em Criar partida — a sala " +
          "aparece aqui sozinha.";
    },
  });
  roomBrowser.start();
}
function stopRoomBrowser() {
  if (roomBrowser) { roomBrowser.close(); roomBrowser = null; }
}
let roomOpening = false;
async function openRoom(code, opts) {
  if (!HAS_DATA) { applyDataState(); return; }
  if (roomOpening) return;
  ensureHost();
  const problem = webRtcProblem();
  if (problem) {
    $("roomStatus").textContent = "⚠ " + problem;
    flowMsg(problem, true);
    scrollToEl($("inviteBox"));
    return;
  }
  roomOpening = true;
  lobbyMsg(""); // status de sessão anterior não vaza p/ a sala nova
  /* Regra de Diego (21 dez 2026): criar sala multiplayer nasce só
     com o anfitrião humano — CPU herdada do solo sai de imediato,
     sem aviso vazando; CPU só entra pelo botão Adicionar CPU. */
  if (!(opts && opts.keepCpus) && host && !host.game) {
    host.removeCpus();
    renderHostLobby();
  }
  lastHostDiagText = "";
  const hb = $("btnCopyHostDiag"); if (hb) hb.hidden = true;
  const netMode = renderNetMode();
  if (roomHost) { roomHost.close(); roomHost = null; }
  roomHost = roomHostFactory({
    code: code || undefined, netMode, deviceId: deviceId(),
    version: GAME_VERSION,
    info: () => roomInfo(),
    onPeer: (peer, clientId) => {
      const pp = { peer, clientId, joined: false, answered: true };
      pendingPeers.push(pp);
      wireHostPeer(peer, pp);
      $("roomStatus").textContent = "Um jogador tocou na sua sala: " +
        "convite enviado (" + candLabel(peer) + "), aguardando a resposta…";
      flowMsg("Um jogador tocou na sua sala e está conectando…");
    },
    onStatus: (st, info) => {
      if (st === "answered") $("roomStatus").textContent =
        "Resposta recebida, abrindo a ligação direta…";
      if (st === "fallback" || st === "fallback-open") {
        const msg = "Ligação direta não abriu — ligação via " +
          "servidor de apresentação (reserva). O jogador entra " +
          "por esse canal; a partida segue igual.";
        $("roomStatus").textContent = msg;
        flowMsg(msg);
      }
      if (st === "peer-timeout") {
        const msg = "⚠ O jogador tocou na sala mas a ligação não " +
          "fechou (nem direta, nem reserva). " + info +
          ". Peça para ele tocar na sala de novo.";
        lastHostDiagText = "HooligansRTS v" + GAME_VERSION + " anfitrião · " + msg;
        const b = $("btnCopyHostDiag"); if (b) b.hidden = false;
        $("roomStatus").textContent = msg;
        flowMsg(msg, true);
      }
      if (st === "peer-error" || st === "answer-error")
        $("roomStatus").textContent = "⚠ " + info;
    },
  });
  ownRoom = { code: roomHost.code, hostId: roomHost.hostId };
  $("roomStatus").textContent = "Abrindo a sala (broker de sinalização)…";
  flowMsg("Criando a sala… ela aparece na lista Salas abertas do outro aparelho.");
  scrollToEl($("inviteBox"));
  try {
    await roomHost.open();
    const msg = "Sala aberta (" +
      (netMode === "internet" ? "Web, redes diferentes" : "LAN, mesmo Wi-Fi") +
      "): no celular/computador, Entrar numa partida e tocar na sua " +
      "sala em Salas abertas.";
    /* 0.8.6 (Diego): na caixa fica só "Sala criada — aguardando
       jogadores"; a instrução já está na faixa acima, sem repetir. */
    $("roomStatus").textContent = "";
    flowMsg(msg);
    scrollToEl($("inviteBox"));
  } catch (e) {
    const msg = "Não consegui abrir a sala: " + e.message +
      " Confira a internet dos dois aparelhos ou use o convite manual " +
      "de reserva abaixo.";
    $("roomStatus").textContent = "⚠ " + msg;
    flowMsg(msg, true);
  } finally { roomOpening = false; }
}
if (typeof window !== "undefined" && window.addEventListener) {
  // aba fechando/recarregando: limpa a presença retained na hora,
  // senão a sala fantasma fica na lista dos outros aparelhos
  window.addEventListener("pagehide", () => closeRoom());
}
function closeRoom() {
  if (roomHost) {
    ownRoom = { code: roomHost.code, hostId: roomHost.hostId };
    roomHost.close(); roomHost = null;
  }
}

async function generateInvite() {
  if (!HAS_DATA) { applyDataState(); return; }
  if (inviteGenerating) return;
  ensureHost();
  const problem = webRtcProblem();
  if (problem) {
    $("inviteStatus").textContent = "⚠ " + problem;
    flowMsg(problem, true);
    scrollToEl($("inviteBox"));
    return;
  }
  inviteGenerating = true;
  const netMode = renderNetMode();
  const waiting = netMode === "internet"
    ? "Partida criada. Descobrindo endereços de ligação para gerar o convite…"
    : "Partida criada. Gerando o código de convite…";
  $("inviteStatus").textContent = waiting;
  flowMsg(waiting);
  scrollToEl($("inviteBox"));
  try {
    const peer = await NET.createHostPeer({
      mode: netMode,
      onIceState: state => {
        if (state === "discovering")
          $("inviteStatus").textContent = "descobrindo endereços de ligação…";
      },
    });
    const clientId = "lan" + Math.random().toString(36).slice(2, 9);
    const pp = { peer, clientId, joined: false };
    pendingPeers.push(pp);
    wireHostPeer(peer, pp);
    $("offerCode").value = peer.offerCode;
    setCodeDetailsOpen("offerCode", false);
    setCodeDetailsOpen("answerCode", false);
    lastInviteMode = netMode;
    const copied = await copyCodeValue(peer.offerCode, $("btnCopyOffer"),
                                       "offerCode", true);
    const done = (peer.warning ? "⚠ " + peer.warning + " " : "") +
      "Convite pronto (" + netModeLabel(netMode) +
      ")" + (copied
        ? " e já copiado: envie ao outro jogador."
        : ": clique em Copiar convite e envie ao outro jogador.") +
      " Depois clique em Colar resposta e Conectar.";
    $("inviteStatus").textContent = done;
    flowMsg(done, !!peer.warning);
    scrollToEl($("inviteBox"));
    $("btnCopyOffer").focus && $("btnCopyOffer").focus();
  } catch (e) {
    $("offerCode").value = ""; // código velho/inútil não fica na tela
    const msg = "Não consegui gerar o convite: " + e.message +
      " Tente de novo; se continuar, abra o jogo pelo arquivo local, " +
      "http://localhost ou https, ou jogue sozinho contra a CPU.";
    $("inviteStatus").textContent = "⚠ " + msg;
    flowMsg(msg, true);
    scrollToEl($("inviteBox"));
  } finally {
    inviteGenerating = false;
  }
}
$("btnInvite").onclick = () => generateInvite();
$("btnInviteClose").onclick = () => {
  $("inviteBox").hidden = true;
  flowMsg("Sala pronta: jogadores e Começar partida aqui do lado. " +
    "O botão Convite reabre a sala/convite manual quando precisar.");
  sfx.uiClick();
};
$("btnShowInvite").onclick = () => {
  $("inviteBox").hidden = false;
  const manual = $("manualInvite");
  if (manual) manual.open = true;
  scrollToEl($("inviteBox"));
  sfx.uiClick();
};
$("btnConnect").onclick = async () => {
  const pp = pendingPeers.find(x => !x.joined && !x.answered);
  if (!pp) {
    const msg = "Nenhum convite aguardando resposta: clique em Criar partida " +
      "(ou Gerar outro convite) e envie o código primeiro.";
    $("connectStatus").textContent = msg; flowMsg(msg, true);
    scrollToEl($("inviteBox")); return;
  }
  try {
    await pp.peer.acceptAnswer($("answerCode").value);
    pp.answered = true;
    $("answerCode").value = "";
    $("connectStatus").textContent = "A ligar… o jogador aparece na sala quando conectar.";
    flowMsg("Resposta aceita, ligando… o jogador aparece em Jogadores na sala. " +
      "Quando estiver pronto, clique em Começar partida.");
    scrollToEl($("startRow"));
  } catch (e) {
    const msg = "Não consegui conectar com esse código de resposta: " +
      e.message + " Confira se colou o código inteiro e se os dois estão " +
      "no mesmo modo de rede (LAN ou Web).";
    $("connectStatus").textContent = "⚠ " + msg; flowMsg(msg, true);
  }
};
$("btnCopyOffer").dataset.label = "📋 Copiar convite";
$("btnCopyOffer").onclick = e => copyText("offerCode", e.currentTarget || e.target);
if ($("btnPasteAnswer"))
  $("btnPasteAnswer").onclick = () => pasteCode("answerCode", "connectStatus",
    "Resposta colada: clique em Conectar.", "btnConnect");
if ($("btnPasteInvite"))
  $("btnPasteInvite").onclick = () => pasteCode("joinOffer", "joinStatus",
    "Convite colado: clique em Gerar código de resposta.", "btnJoin");
$("btnCopyAnswer").dataset.label = "📋 Copiar resposta";
$("btnCopyAnswer").onclick = e => copyText("joinAnswer", e.currentTarget || e.target);

/* ---------------- sessão cliente ---------------- */
function clearJoinWatchdog() {
  if (joinWatchdog) { clearTimeout(joinWatchdog); joinWatchdog = null; }
}
function finishJoinAttempt() {
  clearJoinWatchdog();
  joiningRoomCode = null;
  renderRoomList(lastRooms);
}
function failJoinAttempt(message) {
  /* 1.0.8: todo caminho de falha termina em erro legível na tela.
     Antes, ICE failed no join por sala era suprimido
     (!clientRoomCode) e não havia timeout até o welcome: a
     sinalização podia responder, a ligação direta nunca abrir e
     a tela ficava muda — "toco em entrar e nada acontece". */
  clearJoinWatchdog();
  clientLeaving = true;
  try { if (clientPeer) clientPeer.close(); } catch (e) {}
  try { if (roomClient) roomClient.close(); } catch (e) {}
  clientPeer = null; roomClient = null;
  clientLeaving = false;
  clientRoomCode = null;
  joiningRoomCode = null;
  const diag = joinDiag && joinDiag.stages.length
    ? " Diagnóstico — " + joinDiagText() + "." : "";
  lastDiagText = "HooligansRTS v" + GAME_VERSION + " convidado · " + message + diag;
  setJoinStatus("⚠ " + message + diag, true);
  const b = $("btnCopyDiag"); if (b) b.hidden = false;
  renderRoomList(lastRooms);
}
function armJoinWatchdog(ms, phase) {
  clearJoinWatchdog();
  joinWatchdog = setTimeout(() => {
    if (client && client.yourId) return;
    failJoinAttempt("a sala não confirmou a entrada (" + phase + "). " +
      "Confirme que os dois aparelhos estão na mesma rede escolhida " +
      "(LAN = mesmo Wi-Fi; senão o anfitrião cria em Web) e " +
      "toque na sala de novo. Se continuar, use o convite manual.");
  }, ms);
  if (joinWatchdog && joinWatchdog.unref) joinWatchdog.unref();
}
function makeClientSession() {
  client = new NET.ClientSession({
    send: msg => clientPeer && clientPeer.send(msg),
    onEvent: msg => {
      if (msg.t === "welcome") {
        myId = msg.yourId;
        clientReconnects = 0;
        finishJoinAttempt();
        joinDiag = null;
        setJoinStatus("Conectado! Você entrou na sala. Marque Estou " +
          "pronto e aguarde o anfitrião começar.");
        renderClientLobby();
      } else if (msg.t === "lobby") renderClientLobby();
      else if (msg.t === "notice") { lobbyMsg(msg.text); if (game.on) feed(msg.text); }
      else if (msg.t === "error") { lobbyMsg(msg.text); setJoinStatus(msg.text, true); }
      else if (msg.t === "chat" && game.on) { chatLine(msg.name, msg.shirt, msg.text, msg.emblem); sfx.chat(); }
      else if (msg.t === "start") {
        const map = MAPS.find(m => m.id === msg.mapId);
        enterGame(map, msg.players);
      } else if (msg.t === "returnLobby") {
        ready = false;
        $("btnReady").setAttribute("aria-pressed", "false");
        $("btnReady").textContent = "Estou pronto";
        showLobbyAfterReturn("O anfitrião encerrou a partida — todos voltaram à sala. Marque pronto para a próxima.");
        renderClientLobby();
      } else if (msg.t === "snap") pushSnap(msg.snap);
    },
  });
  return client;
}
function wireClientPeer(peer) {
  peer.onopen = () => {
    if (!game.on) diagJoin("ligação aberta");
    if (client) client.hello(profile());
  };
  peer.onmessage = raw => client && client.handle(NET.parseMsg(raw));
  peer.onclose = () => {
    if (clientLeaving) return;
    if (client && !client.yourId && joiningRoomCode) {
      failJoinAttempt("a ligação com a sala fechou antes de entrar. " +
        "Toque na sala de novo na lista.");
      return;
    }
    // reconexão básica: sala por código tenta voltar sozinha (o
    // anfitrião reconhece o aparelho pelo token e devolve o time)
    if (clientRoomCode && clientReconnects < 5) {
      clientReconnects++;
      const wait = 1500 * clientReconnects;
      const msg = "Conexão caiu — tentando reconectar na sala (" +
        clientReconnects + "/5)…";
      if (game.on) feed(msg); else setJoinStatus(msg);
      flowMsg(msg);
      setTimeout(() => { if (!clientLeaving && clientRoomCode) joinRoom(true); }, wait);
      return;
    }
    if (game.on) showOverlay("Conexão perdida",
      "A ligação ao anfitrião caiu e a reconexão não deu certo. " +
      "Toque na sala de novo na lista para retomar seu time.");
    else setJoinStatus("Conexão fechada. Toque numa sala para entrar.", true);
  };
  peer.onstate = s => {
    if (!client || client.yourId) return;
    if (["checking", "connected", "completed"].includes(s))
      diagJoin(null, "ICE " + s);
    if (s === "failed") {
      failJoinAttempt("a ligação direta falhou (ICE failed). " +
        (renderNetMode() === "internet"
          ? "A ligação direta e o relay falharam. Tente de novo ou use o convite manual."
          : "Confirme que os dois estão no mesmo Wi-Fi — ou o anfitrião cria a sala em Web — e toque na sala de novo."));
    } else if (s === "disconnected") {
      diagJoin(null, "ICE disconnected, aguardando…");
    } else if (s === "closed" && joiningRoomCode) {
      failJoinAttempt("a ligação com a sala fechou antes de entrar. " +
        "Toque na sala de novo na lista.");
    }
  };
}
let roomJoining = false;
async function joinRoom(isReconnect, room) {
  if (!HAS_DATA) { applyDataState(); return; }
  if (roomJoining || joiningRoomCode) {
    setJoinStatus("Já estou entrando numa sala — aguarde a resposta " +
      "ou o erro aparecer aqui.");
    return;
  }
  if (room && isOwnRoom(room)) {
    setJoinStatus("Essa é a sua sala, criada neste aparelho. Para " +
      "jogar com outra pessoa, ela entra pela lista no aparelho " +
      "dela; aqui você volta em Criar partida.", true);
    return;
  }
  const code = NET.normalizeRoomCode(
    isReconnect ? clientRoomCode
      : room && room.code ? room.code : $("roomCodeInput").value);
  if (!code) {
    setJoinStatus("Toque numa sala da lista Salas abertas para entrar.", true);
    return;
  }
  const problem = webRtcProblem();
  if (problem) {
    setJoinStatus("⚠ " + problem, true);
    scrollToEl($("clientPanel")); return;
  }
  roomJoining = true;
  joiningRoomCode = code;
  clientRoomCode = code;
  if (!isReconnect) clientReconnects = 0;
  renderRoomList(lastRooms);
  joinDiag = null;
  diagJoin(isReconnect ? "reconectando" : "procurando a sala");
  armJoinWatchdog(joinWatchdogMs, "sem resposta da sala");
  try {
    clientLeaving = true;
    if (clientPeer) clientPeer.close();
    if (roomClient) roomClient.close();
    clientLeaving = false;
    makeClientSession();
    roomClient = roomClientFactory({
      code, version: GAME_VERSION,
      onPeer: peer => { clientPeer = peer; wireClientPeer(peer);
        peer.ondiag = () => { if (joiningRoomCode) diagJoin(null); }; },
      onStatus: st => {
        if (st === "found") diagJoin("sala achada, pedido enviado");
        else if (st === "answered")
          diagJoin("sala respondeu, resposta enviada");
        else if (st === "ack") diagJoin("anfitrião confirmou");
        else if (st === "fallback")
          diagJoin("ligação via servidor de apresentação (reserva)");
      },
    });
    const result = await roomClient.join();
    if (!joiningRoomCode) return; // watchdog/ICE já encerrou com erro visível
    // o modo de rede é o do anfitrião (LAN mesmo Wi-Fi ou Web)
    menuOptions.netMode = NET.normalizeNetMode(result.netMode);
    saveMenuOptions(); renderNetMode();
    diagJoin("ligando (" + netModeLabel(result.netMode) + ")",
      candLabel(clientPeer));
    /* Sinalização respondeu não é entrar: sem welcome em 15 s,
       erro visível e cartão liberado para tocar de novo. */
    armJoinWatchdog(Math.min(30000, joinWatchdogMs),
      "ligação direta não abriu");
    scrollToEl($("clientPanel"));
  } catch (e) {
    if (joiningRoomCode)
      failJoinAttempt("Não consegui entrar na sala: " + e.message);
  } finally { roomJoining = false; }
}

if ($("roomCodeInput")) {
  $("roomCodeInput").addEventListener("input", e => {
    e.target.value = String(e.target.value || "").replace(/\D/g, "").slice(0, 4);
  });
  $("roomCodeInput").addEventListener("keydown", e => {
    if (e.key === "Enter") joinRoom(false);
  });
}
$("btnJoin").onclick = async () => {
  if (!HAS_DATA) { applyDataState(); return; }
  const problem = webRtcProblem();
  if (problem) {
    $("joinStatus").textContent = "⚠ " + problem;
    flowMsg(problem, true); scrollToEl($("clientPanel")); return;
  }
  if (!$("joinOffer").value.trim()) {
    const msg = "Clique primeiro em Colar convite (ou cole manualmente " +
      "no detalhe), aí clique em Gerar código de resposta.";
    $("joinStatus").textContent = msg; flowMsg(msg, true);
    if ($("btnPasteInvite") && $("btnPasteInvite").focus)
      $("btnPasteInvite").focus();
    return;
  }
  const netMode = renderNetMode();
  $("joinStatus").textContent = netMode === "internet"
    ? "descobrindo endereços de ligação…"
    : "a gerar resposta…";
  try {
    clientLeaving = true;
    if (clientPeer) clientPeer.close();
    clientLeaving = false;
    clientRoomCode = null;
    makeClientSession();
    clientPeer = await NET.createClientPeer($("joinOffer").value, {
      mode: netMode,
      onIceState: state => {
        if (state === "discovering")
          $("joinStatus").textContent = "descobrindo endereços de ligação…";
      },
    });
    wireClientPeer(clientPeer);
    $("joinAnswer").value = clientPeer.answerCode;
    setCodeDetailsOpen("joinAnswer", false);
    const copied = await copyCodeValue(clientPeer.answerCode,
                                       $("btnCopyAnswer"), "joinAnswer", true);
    $("joinStatus").textContent = (clientPeer.warning
      ? "⚠ " + clientPeer.warning + " " : "") +
      "Resposta gerada (" + netModeLabel(netMode) +
      ")" + (copied
        ? " e já copiada: devolva ao anfitrião e aguarde ele conectar."
        : ": clique em Copiar resposta, devolva ao anfitrião e aguarde.");
    flowMsg($("joinStatus").textContent, !!clientPeer.warning);
    scrollToEl($("clientPanel"));
  } catch (e) {
    $("joinAnswer").value = ""; // resposta velha/inútil não fica na tela
    const msg = "Não consegui gerar a resposta: " + e.message +
      " Confira se colou o convite inteiro e se os dois estão no mesmo " +
      "modo de rede (LAN ou Web).";
    $("joinStatus").textContent = "⚠ " + msg; flowMsg(msg, true);
  }
};
$("btnReady").onclick = () => {
  ready = !ready;
  $("btnReady").setAttribute("aria-pressed", ready ? "true" : "false");
  $("btnReady").textContent = ready ? "Pronto ✓ (clique para cancelar)" : "Estou pronto";
  if (client) client.setReady(ready);
};
$("btnHostReady").onclick = () => {
  if (!host) return;
  const hp = host.lobbyState().players.find(p => p.host);
  host.setReady(!(hp && hp.ready));
  renderHostLobby();
};

/* modos */
document.querySelectorAll(".tabs button").forEach(b =>
  b.onclick = () => setMode(b.dataset.mode, true));
function setMode(m, fromClick) {
  mode = m;
  lobbyMsg(""); // aviso da sessão anterior não vaza p/ outra tela
  if (document.body && document.body.dataset)
    document.body.dataset.mpMode = m;
  document.querySelectorAll(".tabs button").forEach(b =>
    b.setAttribute("aria-pressed", b.dataset.mode === m ? "true" : "false"));
  $("hostPanel").hidden = m === "client";
  $("clientPanel").hidden = m !== "client";
  if (m === "client" && !(client && client.lobby)) {
    $("clientPanel").classList.remove("connected"); clientLobbyShown = false; }
  $("inviteBox").hidden = m !== "host";
  $("btnShowInvite").hidden = m !== "host";
  closePicks();
  if (m !== "client") {
    if (HAS_DATA) {
      ensureHost();
      if (m === "solo" && host.players.length < 2) host.addCpu();
      buildMapGrid(); renderHostLobby();
    } else {
      buildMapGrid(); applyDataState();
    }
  } else if (!HAS_DATA) {
    applyDataState();
  }
  if (!fromClick || !HAS_DATA) return;
  /* clique no modo já anda o fluxo: nada de ação escondida abaixo da dobra */
  if (m === "host") {
    if (roomHost && roomHost.opened) {
      flowMsg("Sala aberta: no outro aparelho, Entrar numa partida e " +
        "tocar na sua sala em Salas abertas.");
      scrollToEl($("inviteBox"));
    } else {
      openRoom(); // cria a sala e anuncia na lista de salas abertas
    }
  } else if (m === "solo") {
    closeRoom();
    flowMsg("Modo solo pronto: escolha o mapa com as setas anterior/seguinte " +
      "(se quiser trocar) e clique em Começar partida.");
    scrollToEl($("startRow"));
    $("btnStart").focus && $("btnStart").focus();
  } else if (m === "client") {
    closeRoom();
    startRoomBrowser();
    flowMsg("Salas abertas aparecem na lista: toque numa para entrar. " +
      "Depois marque Estou pronto.");
    scrollToEl($("clientPanel"));
  }
  if (m !== "client") stopRoomBrowser();
}

/* ================= JOGO ================= */
const cv = $("cv"), ctx = cv.getContext("2d");
const game = {
  on: false, map: null, players: [], cam: { x: 0, y: 0 },
  snapPrev: null, snap: null, snapPrevAt: 0, snapAt: 0,
  sel: new Set(), selPub: null, selShop: null, selWeapon: null, pubPopup: null,
  weaponPopup: null,
  drag: null, keys: new Set(), mouse: { x: 0, y: 0, in: false },
  hoverBrick: null, hoverPub: null, hoverWeapon: null, showCollision: false,
  debugOpen: false, debugTool: "home", debugWidth: 1,
  debugLayers: { shops: true, bars: true, bricks: true, weapons: true },
  debugLines: [], debugWalk: null, debugDraft: null, debugUndo: [],
  feed: [], markers: [], acc: 0, lastTs: 0, overShown: false,
  hudCollapsed: false, leadersCollapsed: false,
  radial: null, pendingRight: null, touchHold: null, touchRun: false,
  hudSig: "", leaderSig: "", initialCamCentered: false,
};
/* Recalcula a vista a partir do espaço real do palco (janela menos
   placar/HUD/depurador). Sem argumentos lê o layout; com argumentos é o
   caminho dos testes. Mantém o centro da câmera, a seleção e o estado. */
function resizeCanvas(stageW, stageH, dpr) {
  const stage = $("stage");
  const w = Math.round(stageW !== undefined ? stageW
    : (stage && stage.clientWidth) || 0);
  const h = Math.round(stageH !== undefined ? stageH
    : (stage && stage.clientHeight) || 0);
  if (!(w >= 200) || !(h >= 160)) return null; // palco ainda sem layout
  const ratio = clamp(dpr !== undefined ? dpr
    : (typeof window !== "undefined" && window.devicePixelRatio) || 1, 1, 2);
  const centerX = game.cam.x + W / 2, centerY = game.cam.y + H / 2;
  W = w; H = h; viewDpr = ratio;
  cv.width = Math.round(W * viewDpr);
  cv.height = Math.round(H * viewDpr);
  if (game.map) {
    game.cam.x = clamp(centerX - W / 2, 0,
      Math.max(0, game.map.map_px[0] - W));
    game.cam.y = clamp(centerY - H / 2, 0,
      Math.max(0, game.map.map_px[1] - H));
  }
  return { width: W, height: H, dpr: viewDpr,
           backingWidth: cv.width, backingHeight: cv.height };
}
function shirtOf(ownerId) {
  if (ownerId === "shopowner") return 0; // mnshirt00: família vermelha
  const p = game.players.find(x => x.id === ownerId);
  return p ? p.shirt : null;
}
function emblemOf(ownerId) {
  const p = game.players.find(x => x.id === ownerId);
  return p ? (p.emblem || 0) : null;
}
function enterGame(map, players, debugLines) {
  sfx.stopChant(); sfx.stopRave(); // canto/rave da partida anterior não vaza
  sfx.setMenuMusic(false); // 0.8.1: missão/partida SEM música (só menu)
  game.initialCamCentered = false; // 1º snapshot centra na própria torcida
  /* 0.8.9 (Diego): voltar ao lobby volta para a última tela/modo de
     onde saiu — História volta ao modo História, multiplayer ao
     Briga MP (substitui cair na tela inicial/Torcida). */
  game.returnPanel = map.story ? "historia" : "briga";
  game.on = true; game.map = map; game.players = players;
  game.snap = game.snapPrev = null; game.sel.clear();
  game.selPub = game.selShop = game.selWeapon = null; game.overShown = false;
  closePubPopup(false); closeWeaponPopup(false);
  game.feed = []; game.markers = []; game.drag = null; game.keys.clear();
  game.hoverBrick = null; game.hoverPub = null; game.hoverWeapon = null; game.acc = 0;
  game.hudCollapsed = false; game.leadersCollapsed = false;
  game.radial = null; game.pendingRight = null; game.touchHold = null;
  game.hudSig = ""; game.leaderSig = "";
  $("bottomBar").hidden = false;
  $("btnHudToggle").setAttribute("aria-pressed", "true");
  $("btnHudToggle").textContent = "HUD ▾";
  $("leaderBar").classList.remove("collapsed");
  $("radialMenu").hidden = true;
  game.debugOpen = false; game.debugTool = "home"; game.debugDraft = null;
  game.debugUndo = []; game.showCollision = !!menuOptions.collision;
  $("debugPanel").hidden = true;
  setGameDebugLines(debugLines !== undefined ? debugLines
    : storedDebugLines(map.id), false);
  if (menuOptions.debugger) toggleDebugger(true);
  $("lobby").hidden = true; $("game").hidden = false; $("overlay").hidden = true;
  hideConfirmBack();
  syncTouchBarVisibility();
  resizeCanvas(); // vista = palco real (tela menos placar/HUD), antes do spawn
  $("chatLog").innerHTML = "";
  $("chatInput").value = ""; $("chatInput").hidden = true;
  const slot = Math.max(0, players.findIndex(p => p.id === myId));
  const sp = map.spawns[slot % map.spawns.length];
  game.cam.x = clamp(sp.x - W / 2, 0, Math.max(0, map.map_px[0] - W));
  game.cam.y = clamp(sp.y - H / 2, 0, Math.max(0, map.map_px[1] - H));
  mapImg(map); mapImg(map, true);
  game.selCar = null; game.pushPending = null;
  // 0.8.9 (Diego): sem notificações de abertura — tela limpa
  cv.focus();
}
function messageLine(text) {
  const log = $("chatLog");
  if (!log) return;
  if (log.lastChild && log.lastChild.textContent === text) return; // sem repetir
  const div = document.createElement("div");
  div.textContent = text; // mensagem do jogo/peer: nunca via innerHTML
  log.appendChild(div);
  while (log.children.length > 40) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}
function feed(text) {
  // deduplicar: mesma linha repetida só renova o tempo (Diego)
  const dup = game.feed.find(f => f.text === text);
  if (dup) { dup.t = performance.now(); return; }
  game.feed.push({ text, t: performance.now() });
  if (game.feed.length > 5) game.feed.shift();
  messageLine(text);
}
/* 1.0.8 print Diego (Fase perdida): os botões touch ficavam por cima
   da tela de fim (z-index 6 contra overlay sem z-index), cobrindo o
   texto e o Voltar ao lobby. Touch só existe jogando, sem overlay de
   fim nem popup de menu (pub/loja de armas) aberto. */
function syncTouchBarVisibility() {
  const bar = $("touchBar");
  if (!bar) return;
  const overlayOpen = !$("overlay").hidden;
  const popupOpen = (game.pubPopup !== null && game.pubPopup !== undefined) ||
    (game.weaponPopup !== null && game.weaponPopup !== undefined);
  bar.hidden = !game.on || overlayOpen || popupOpen;
  if (overlayOpen) $("radialMenu").hidden = true;
}
function showOverlay(title, text, emblem) {
  $("overlayTitle").textContent = title;
  $("overlayText").textContent = text;
  const im = $("overlayEmblem");
  if (emblem !== null && emblem !== undefined && EMBLEMS[emblem]) {
    im.src = EMBLEMS[emblem].img;
    im.hidden = false;
  } else im.hidden = true;
  $("overlay").hidden = false;
  syncTouchBarVisibility();
}
/* Voltar ao lobby sem reload: solo/anfitrião encerra a partida e traz
   todos à mesma sala; cliente sai da partida (CPU assume o time lá) e
   volta ao lobby em modo cliente, pronto para um convite novo. */
function clearGameScreen() {
  sfx.stopChant(); sfx.stopRave(); // voltar ao lobby silencia canto/rave
  sfx.setMenuMusic(true); // 0.8.1: de volta ao menu/lobby, música volta
  game.initialCamCentered = false;
  game.on = false; game.map = null; game.players = [];
  game.snap = game.snapPrev = null; game.snapAt = game.snapPrevAt = 0;
  game.sel.clear(); game.selPub = game.selShop = game.selWeapon = null;
  closePubPopup(false); closeWeaponPopup(false);
  game.drag = null; game.keys.clear(); game.mouse.in = false;
  game.hoverBrick = null; game.hoverPub = null; game.hoverWeapon = null; game.feed = []; game.markers = [];
  game.radial = null; game.pendingRight = null; game.touchHold = null;
  game.hudSig = ""; game.leaderSig = "";
  game.debugOpen = false; game.debugTool = "home"; game.debugDraft = null;
  game.debugUndo = []; game.debugLines = []; game.debugWalk = null;
  game.showCollision = false;
  $("debugPanel").hidden = true;
  game.acc = 0; game.overShown = false; game.mini = null;
  $("overlay").hidden = true;
  hideConfirmBack();
  syncTouchBarVisibility();
  $("chatInput").value = ""; $("chatInput").hidden = true;
  $("chatLog").innerHTML = "";
  $("scoreboard").innerHTML = "";
  $("cashBox").textContent = "€ 0";
  $("recruitBox").innerHTML = "";
  $("unitPortraits").innerHTML = "";
  $("leaderPortraits").innerHTML = "";
  $("fragsValue").textContent = "0000";
  $("unitsValue").textContent = "0000";
  $("radialMenu").hidden = true;
  $("bottomBar").hidden = false;
  $("selInfo").textContent = "Selecione suas unidades com o botão esquerdo.";
  $("game").hidden = true;
  $("lobby").hidden = false;
}
function showLobbyAfterReturn(message) {
  const panel = game.returnPanel || "briga";
  clearGameScreen();
  // 0.8.9 (Diego): voltar para a última tela/modo de onde saiu —
  // História -> modo História, multiplayer -> Briga MP. (Substitui
  // o comportamento anterior de cair na tela inicial/Torcida.)
  setMenuPanel(panel);
  setMode(mode); // painéis corretos + sala preservada (host/solo) ou cliente
  if (mode === "client") {
    if (client && client.lobby) renderClientLobby();
    else $("clientLobby").hidden = true; clientLobbyShown = false;
    $("clientPanel").classList.remove("connected");
  }
  if (message) lobbyMsg(message);
}
function returnToLobby() {
  sfx.uiClick();
  if (mode === "client") {
    // anfitrião já voltou todos à sala: só volta localmente, sem sair da sala
    if (client && !client.started && client.lobby) {
      ready = false;
      $("btnReady").setAttribute("aria-pressed", "false");
      $("btnReady").textContent = "Estou pronto";
      showLobbyAfterReturn("Você já está de volta à sala. Marque pronto para a próxima partida.");
      renderClientLobby();
      return;
    }
    clientLeaving = true;
    clientRoomCode = null; clientReconnects = 0;
    if (roomClient) { roomClient.close(); roomClient = null; }
    if (client) client.leaveGame(); // avisa: CPU assume o time se a partida continua
    if (clientPeer) clientPeer.close();
    client = null; clientPeer = null;
    ready = false;
    $("btnReady").setAttribute("aria-pressed", "false");
    $("btnReady").textContent = "Estou pronto";
    lobbyPlayers = [];
    $("joinOffer").value = "";
    $("joinAnswer").value = "";
    $("clientLobby").hidden = true; clientLobbyShown = false;
    $("clientPanel").classList.remove("connected");
    $("joinStatus").textContent = "Você saiu da partida. Toque numa sala da lista para entrar.";
    showLobbyAfterReturn("Você voltou ao lobby. Toque numa sala da lista para entrar noutra partida.");
    return;
  }
  ensureHost();
  host.returnToLobby(); // broadcast returnLobby + onEvent mostra a sala aqui
  showLobbyAfterReturn("Partida encerrada — todos voltaram à sala. Clientes precisam marcar pronto de novo.");
}
/* 0.8.9 (Diego): antes de voltar, confirmação — "voltar ao lobby
   cancela a partida atual, continuar?" Sim/Não. Não = continua
   jogando; Sim = volta ao modo de onde saiu. */
function requestReturnToLobby() {
  sfx.uiClick();
  const box = $("confirmBack");
  if (!box) { returnToLobby(); return; }
  box.hidden = false;
  const no = $("btnBackNo");
  if (no && no.focus) no.focus();
}
function hideConfirmBack() { const box = $("confirmBack"); if (box) box.hidden = true; }
$("btnBack").onclick = requestReturnToLobby;
$("btnBackGame").onclick = requestReturnToLobby;
$("btnBackYes").onclick = () => { hideConfirmBack(); returnToLobby(); };
$("btnBackNo").onclick = () => {
  sfx.uiClick(); hideConfirmBack();
  if (game.on) cv.focus();
};

/* ---------------- depurador F2 (paleta + linha de colisão) ----------------
   Igual ao depurador do single-player, mas a ferramenta desenha uma
   LINHA: os quadrados vermelhos são as células 20×10 por onde ela passa.
   Só o anfitrião edita (aplica na simulação e transmite aos clientes);
   cliente abre para ver. Solo pausa com o depurador aberto; em LAN a
   partida continua para não travar os outros. */
const debugCanEdit = () => mode !== "client";
function setGameDebugLines(lines, authoritative) {
  if (!game.map) return [];
  const clean = SIM.validateDebugLines(lines, game.map);
  game.debugLines = clean;
  game.debugWalk = SIM.debugWalkRows(game.map, clean);
  if (authoritative && debugCanEdit()) {
    debugStore.maps[game.map.id] = clean;
    saveDebugStore();
    ensureHost();
    host.setDebugLines(game.map.id, clean, game.map); // sim + broadcast
  }
  updateDebugPanel();
  return clean;
}
function mutateDebugLines(next) {
  if (!debugCanEdit()) return false;
  game.debugUndo.push(JSON.parse(JSON.stringify(game.debugLines)));
  if (game.debugUndo.length > 50) game.debugUndo.shift();
  setGameDebugLines(next, true);
  return true;
}
function undoDebugLines() {
  if (!debugCanEdit() || !game.debugUndo.length) return false;
  setGameDebugLines(game.debugUndo.pop(), true);
  return true;
}
function isVerticalLayout() {
  return !!(document.body && document.body.dataset &&
    document.body.dataset.layout === "vertical");
}
function toggleDebugger(force) {
  if (!game.on) return false;
  /* 1.0.8 (Diego): depurador desligado no vertical smartphone —
     nem botão HUD, nem F2/Ctrl+Shift+D, nem abrir ao entrar. */
  if (isVerticalLayout() && force !== false) {
    game.debugOpen = false; game.debugDraft = null;
    $("debugPanel").hidden = true;
    renderDebuggerButton();
    return false;
  }
  game.debugOpen = force !== undefined ? !!force : !game.debugOpen;
  if (!game.debugOpen) game.debugDraft = null;
  $("debugPanel").hidden = !game.debugOpen;
  if (game.debugOpen) {
    feed(debugCanEdit()
      ? "Depurador aberto: ferramenta Colisões desenha a linha dos quadrados vermelhos." +
        (mode === "solo" ? " Simulação pausada enquanto edita." : "")
      : "Depurador aberto (só leitura: quem edita as linhas é o anfitrião).");
    cv.focus();
  }
  updateDebugPanel();
  resizeCanvas(); // paleta ao lado encolhe o palco, nunca empurra o HUD
  return game.debugOpen;
}
function setDebugTool(tool) {
  if (!["home", "block", "free", "erase"].includes(tool)) return;
  if (tool !== "home" && !debugCanEdit()) {
    feed("Depurador: só o anfitrião edita as linhas de colisão.");
    tool = "home";
  }
  if (tool === "home") game.debugDraft = null;
  game.debugTool = tool;
  updateDebugPanel();
}
function renderDebuggerButton() {
  const b = $("btnDebugger");
  if (b) {
    b.setAttribute("aria-pressed", game.debugOpen ? "true" : "false");
    b.textContent = game.debugOpen ? "🛠 Depurador aberto" : "🛠 Depurador";
  }
}
function updateDebugPanel() {
  const panel = $("debugPanel");
  if (!panel) return;
  panel.hidden = !game.debugOpen;
  renderDebuggerButton();
  const canEdit = debugCanEdit();
  $("debugRole").textContent = !game.map ? "" : canEdit
    ? "Você é o anfitrião: as linhas valem na hora para todos" +
      (mode === "solo" ? " (solo pausado com o depurador aberto)."
                       : " (a partida continua enquanto edita; o convidado " +
                         "recebe as linhas, sem dessincronizar).") +
      " Edições não ficam salvas ao recarregar: exporte o arquivo e " +
      "importe de novo para conferir."
    : "Você é cliente: pode ver e exportar as linhas, mas quem edita/" +
      "importa é o anfitrião (ele transmite para todos).";
  document.querySelectorAll("[data-debug-tool]").forEach(b => {
    b.setAttribute("aria-pressed",
      b.dataset.debugTool === game.debugTool ? "true" : "false");
    b.disabled = !canEdit && b.dataset.debugTool !== "home";
  });
  document.querySelectorAll("[data-debug-layer]").forEach(b => {
    b.setAttribute("aria-pressed",
      game.debugLayers[b.dataset.debugLayer] ? "true" : "false");
  });
  $("debugWidth").value = String(game.debugWidth);
  $("debugWidth").disabled = !canEdit;
  $("btnDebugUndo").disabled = !canEdit || !game.debugUndo.length;
  $("btnDebugClear").disabled = !canEdit || !game.debugLines.length;
  $("btnDebugImport").disabled = !canEdit;
  const applyTextBtn = $("btnDebugImportText");
  if (applyTextBtn) applyTextBtn.disabled = !canEdit;
  const n = game.debugLines.length;
  $("debugStatus").textContent = game.map
    ? game.map.title + ": " + n + (n === 1 ? " linha" : " linhas") +
      " de colisão (" +
      game.debugLines.filter(l => l.mode === "block").length + " bloqueando, " +
      game.debugLines.filter(l => l.mode === "free").length + " liberando)."
    : "";
  let warning = "";
  if (game.map && n) {
    const check = SIM.debugConnectivity(game.map, game.debugLines);
    if (!check.ok)
      warning = "⚠ As linhas desconectaram " + check.disconnected.map(t =>
        t.kind === "spawn" ? "o spawn " + (t.index + 1)
                           : "a porta do pub " + (t.index + 1)).join(", ") +
        ". A edição continua valendo — desfaça ou libere uma passagem se não era a intenção.";
  }
  $("debugWarning").textContent = warning;
}
function finishDebugDraft() {
  const d = game.debugDraft;
  if (!d || !d.points.length) { game.debugDraft = null; return false; }
  const line = {
    id: "line-" + Date.now().toString(36) + "-" +
      Math.floor(Math.random() * 1e6).toString(36),
    mode: d.mode, shape: "line", width: d.width, points: d.points,
  };
  game.debugDraft = null;
  const ok = mutateDebugLines([...game.debugLines, line]);
  if (ok) feed(line.mode === "block"
    ? "Linha de colisão aplicada: os quadrados vermelhos dela já bloqueiam."
    : "Linha de liberação aplicada: quadrados vermelhos apagados nela.");
  return ok;
}
function debugLineAt(wx, wy) {
  // linha mais perto do clique (para Apagar linhas), em px iso
  let best = null, bd = 18;
  const segDist = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = (by - ay) * 2;
    const t = Math.max(0, Math.min(1,
      ((px - ax) * dx + (py - ay) * 2 * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - (ax + dx * t), (py - (ay + dy * t / 2)) * 2);
  };
  for (const line of game.debugLines) {
    const pts = line.points;
    let d = pts.length === 1
      ? Math.hypot(pts[0][0] - wx, (pts[0][1] - wy) * 2) : 1e18;
    for (let i = 1; i < pts.length; i++)
      d = Math.min(d, segDist(wx, wy, pts[i - 1][0], pts[i - 1][1],
        pts[i][0], pts[i][1]));
    if (d < bd) { bd = d; best = line; }
  }
  return best;
}
/* Clique no mapa com o depurador aberto. Retorna true se consumiu. */
function debugCanvasMouse(button, wx, wy) {
  if (!game.debugOpen || game.debugTool === "home" || !debugCanEdit())
    return false;
  const x = Math.round(clamp(wx, 0, game.map.map_px[0]));
  const y = Math.round(clamp(wy, 0, game.map.map_px[1]));
  if (game.debugTool === "erase") {
    if (button !== 0) return true;
    const line = debugLineAt(x, y);
    if (line) {
      mutateDebugLines(game.debugLines.filter(l => l.id !== line.id));
      feed("Linha apagada (Ctrl+Z desfaz).");
    } else feed("Nenhuma linha aí — clique em cima de uma linha desenhada.");
    return true;
  }
  // block/free: esquerdo marca ponto, direito tira o último
  if (button === 2) {
    if (game.debugDraft) {
      game.debugDraft.points.pop();
      if (!game.debugDraft.points.length) game.debugDraft = null;
    }
    return true;
  }
  if (button !== 0) return true;
  if (!game.debugDraft || game.debugDraft.mode !== game.debugTool)
    game.debugDraft = { mode: game.debugTool, width: game.debugWidth, points: [] };
  game.debugDraft.width = game.debugWidth;
  const last = game.debugDraft.points[game.debugDraft.points.length - 1];
  if (!last || Math.hypot(last[0] - x, last[1] - y) > 2)
    game.debugDraft.points.push([x, y]);
  return true;
}
document.querySelectorAll("[data-debug-tool]").forEach(b =>
  b.onclick = () => { sfx.uiClick(); setDebugTool(b.dataset.debugTool); });
document.querySelectorAll("[data-debug-layer]").forEach(b =>
  b.onclick = () => {
    const k = b.dataset.debugLayer;
    game.debugLayers[k] = !game.debugLayers[k];
    sfx.uiClick(); updateDebugPanel();
  });
$("debugWidth").addEventListener("change", () => {
  game.debugWidth = [1, 2, 3].includes(+$("debugWidth").value)
    ? +$("debugWidth").value : 1;
  if (game.debugDraft) game.debugDraft.width = game.debugWidth;
});
$("btnDebugUndo").onclick = () => { if (undoDebugLines()) sfx.uiClick(); };
$("btnDebugClear").onclick = () => {
  if (game.debugLines.length && mutateDebugLines([])) {
    feed("Linhas do mapa limpas (Ctrl+Z desfaz).");
    sfx.uiClick();
  }
};
/* Exportar baixa o arquivo JSON do mapa aberto (nome
   colisoes-<mapa>-v<versão>.json) para Diego enviar no chat; a caixa
   de texto recebe o mesmo JSON como reserva (copiar/colar). Importar
   lê um arquivo e aplica na hora; arquivo de outro mapa ou inválido é
   recusado inteiro, com o motivo no painel, sem tocar na partida.
   Só solo/anfitrião importa (e transmite aos convidados); cliente só
   vê/exporta — edição local nunca dessincroniza a partida. */
function exportDebugCollisions() {
  if (!game.map) { feed("Exportar colisões: abra um mapa primeiro."); return null; }
  const data = SIM.buildCollisionExport(game.map, game.debugLines, GAME_VERSION);
  const text = JSON.stringify(data, null, 1);
  $("debugJson").value = text;
  const filename = "colisoes-" + game.map.id + "-v" + GAME_VERSION + ".json";
  let downloaded = false;
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    downloaded = true;
  } catch (e) { /* sem download neste contexto: fica a caixa de texto */ }
  feed(downloaded
    ? "Arquivo " + filename + " baixado (" + data.counts.total +
      " edições de " + game.map.id + "). Envie esse arquivo no chat."
    : "JSON das colisões de " + game.map.id +
      " na caixa do depurador (download indisponível aqui).");
  return data;
}
function applyCollisionImportText(text, sourceName) {
  if (!debugCanEdit()) {
    feed("Importar colisões: só o anfitrião importa (ele transmite para todos).");
    return false;
  }
  const parsed = SIM.parseCollisionImport(text, game.map);
  if (!parsed.ok) {
    $("debugWarning").textContent = "⚠ Importar recusado: " + parsed.error;
    feed("Importar recusado: " + parsed.error);
    return false;
  }
  game.debugUndo.push(JSON.parse(JSON.stringify(game.debugLines)));
  if (game.debugUndo.length > 50) game.debugUndo.shift();
  setGameDebugLines(parsed.lines, true);
  feed("Colisões importadas" + (sourceName ? " de " + sourceName : "") +
    " e aplicadas em " + game.map.id + ": " + parsed.lines.length +
    " edições (" + parsed.lines.filter(l => l.mode === "block").length +
    " bloqueando, " + parsed.lines.filter(l => l.mode === "free").length +
    " liberando)" +
    (parsed.gameVersion ? ", exportadas da v" + parsed.gameVersion : "") +
    ". Ctrl+Z desfaz.");
  return true;
}
$("btnDebugExport").onclick = () => { exportDebugCollisions(); sfx.uiClick(); };
$("btnDebugImport").onclick = () => {
  if (!debugCanEdit()) {
    feed("Importar colisões: só o anfitrião importa (ele transmite para todos).");
    return;
  }
  const input = $("debugFile");
  if (input) input.click();
};
const debugFileInput = $("debugFile");
if (debugFileInput) debugFileInput.addEventListener("change", async () => {
  const file = debugFileInput.files && debugFileInput.files[0];
  debugFileInput.value = ""; // permite importar o mesmo arquivo de novo
  if (!file) return;
  try {
    const text = typeof file.text === "function" ? await file.text()
      : await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(reader.error);
          reader.readAsText(file);
        });
    applyCollisionImportText(text, file.name || "arquivo");
  } catch (e) {
    $("debugWarning").textContent =
      "⚠ Importar recusado: não consegui ler o arquivo (" + e.message + ").";
    feed("Importar recusado: não consegui ler o arquivo.");
  }
});
const debugImportTextBtn = $("btnDebugImportText");
if (debugImportTextBtn) debugImportTextBtn.onclick = () => {
  if (applyCollisionImportText($("debugJson").value, "caixa de texto"))
    sfx.uiClick();
};

function pushSnap(snap) {
  game.snapPrev = game.snap; game.snapPrevAt = game.snapAt;
  game.snap = snap; game.snapAt = performance.now();
  // 0.8.1 (Diego): cada jogador começa com a câmera sobre a PRÓPRIA
  // torcida — no 1º snapshot após enterGame, centra uma única vez no
  // centroide das unidades vivas do próprio jogador (myId), valendo
  // anfitrião/convidado/solo/História; depois nunca recentra sozinho.
  if (!game.initialCamCentered && game.map) {
    const mine = viewUnits().filter(u => u.owner === myId && !u.dead);
    if (mine.length) {
      centerCameraOn(mine.reduce((a, u) => a + u.x, 0) / mine.length,
                     mine.reduce((a, u) => a + u.y, 0) / mine.length);
      game.initialCamCentered = true;
    }
  }
  // 0.8.0 canto contínuo: nó em loop por tipo a partir do estado
  // "chant" do snapshot (qualquer torcida; ordenado ou bêbado) —
  // apresentação local, fora da simulação. Fim de partida silencia.
  if (snap.over) { sfx.stopChant(); sfx.stopRave(); }
  else {
    sfx.updateChant(viewUnits(), camCenter());
    sfx.updateRave(viewUnits(), camCenter()); // u002x enquanto dançar
  }
  for (const ev of snap.events || []) {
    sfx.playEvent(ev, camCenter()); // host e clientes ouvem os eventos da simulação
    /* 0.8.9 (Diego: "vamos remover essas informações da tela, o jogo
       está muito poluido, não quero mais notificações do que
       aconteceu"): sem feed de eventos (derrubou, preso, saque...)
       nem marcadores flutuantes de acontecimento. Só o som fica.
       Retorno das ações do próprio jogador (erros/instruções) e o
       rótulo da van com unidade dele presa continuam. */
  }
  if (snap.story && snap.story.progress) {
    const txt = "★ " + snap.story.progress.text;
    if (game._storyTxt !== txt) {
      game._storyTxt = txt;
      const el = $("storyHud");
      if (el) { el.textContent = txt; el.hidden = false; }
    }
  }
  updateHud(snap);
  if (snap.over && !game.overShown) {
    game.overShown = true;
    closePubPopup(false); closeWeaponPopup(false);
    const w = game.players.find(p => p.id === snap.winner);
    if (game.map.story) {
      const won = snap.winner === myId;
      showOverlay(won ? "Fase vencida!" : "Fase perdida",
        (!won && snap.overReason === "allArrested"
          ? "Todos os hooligans foram presos — ninguém livre para " +
            "quebrar a van e resgatar. Game over em " + game.map.title + ". "
          : (won ? "Objetivo cumprido em " : "A torcida rival levou a fase em ") +
            game.map.title + ". ") +
          (snap.story ? snap.story.progress.text + "." : ""),
        w ? (w.emblem || 0) : null);
    } else
      showOverlay(snap.winner === myId ? "Vitória!" : "Fim da partida",
        (snap.overReason === "allArrested" && snap.winner !== myId
          ? "Todos os seus hooligans foram presos — ninguém livre para " +
            "resgatar. Game over! "
          : "") +
        (w ? w.team + " (" + w.name + ") venceu " +
          (MODE_NAMES[snap.mode] || "") + " em " + game.map.title + "."
          : "Ninguém restou de pé."),
        w ? (w.emblem || 0) : null);
  }
}
function sendCommand(cmd) {
  if (host && mode !== "client") {
    const r = host.hostCommand(cmd);
    if (!r.ok) { feed(r.error); return r; }
  } else if (client) client.command(cmd);
  commandVoice(cmd);
  return { ok: true };
}

/* HUD dentro do jogo (layout original): líderes no canto superior
   esquerdo, dinheiro+minimapa, infobox com retratos/contexto e
   mensagens/chat + FRAGS/#UNITS. Retratos ifup* originais. */
const portraitSrc = kind => "data/hud/portrait-" + ({skin:"hool",suit:"owner"}[kind]||kind) + ".png"; // skin sem sprite/retrato original
const led4 = n => String(Math.max(0, Math.min(9999, Number(n) || 0))).padStart(4, "0");
/* Prédio/casa/loja genérica saqueável (Diego): t="building" entra na mesma
   lista de estado das lojas (snap.shops), na ordem dos props. */
const isShopProp = p => p.t === "shop" || p.t === "building";
const BUILDING_LABELS = { shop: "Loja", home: "Casa", misc: "Prédio",
  pdept: "Delegacia", sex: "Bordel", dope: "Loja de dope", hotel: "Hotel" };
const buildingLabel = p => BUILDING_LABELS[p && p.kind] || "Prédio";
function propByIndex(type, idx) {
  let i = -1;
  for (const prop of (game.map ? game.map.props : [])) {
    if (type === "shop" ? !isShopProp(prop) : prop.t !== type) continue;
    i++;
    if (i === idx) return prop;
  }
  return null;
}
function centerCameraOn(x, y) {
  if (!game.map) return;
  game.cam.x = clamp(x - W / 2, 0, Math.max(0, game.map.map_px[0] - W));
  game.cam.y = clamp(y - H / 2, 0, Math.max(0, game.map.map_px[1] - H));
}
function toggleHud(force) {
  game.hudCollapsed = force !== undefined ? !!force : !game.hudCollapsed;
  $("bottomBar").hidden = game.hudCollapsed;
  $("btnHudToggle").setAttribute("aria-pressed",
    game.hudCollapsed ? "false" : "true");
  $("btnHudToggle").textContent = game.hudCollapsed ? "HUD ▸" : "HUD ▾";
  resizeCanvas(); // recolher devolve a área ao canvas; mostrar tira de volta
  return game.hudCollapsed;
}
function renderLeaderPortraits(units) {
  const leaders = units.filter(u => u.owner === myId && u.kind === "leader")
    .sort((a, b) => a.group - b.group || a.id - b.id);
  const sig = leaders.map(u =>
    [u.id, u.group, u.hp, u.dead ? 1 : 0, game.sel.has(u.id) ? 1 : 0].join(":")
  ).join("|");
  if (sig === game.leaderSig) return;
  game.leaderSig = sig;
  const box = $("leaderPortraits");
  box.innerHTML = "";
  for (const leader of leaders) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "leaderBtn" + (leader.dead ? " dead" : "");
    b.dataset.leader = String(leader.id);
    b.setAttribute("aria-pressed", game.sel.has(leader.id) ? "true" : "false");
    b.title = "Líder do grupo " + (leader.group + 1) +
      " — esquerdo seleciona líder+grupo, direito centraliza";
    const im = document.createElement("img");
    im.src = portraitSrc("leader"); im.alt = "Líder";
    const grp = document.createElement("span");
    grp.className = "grp"; grp.textContent = String(leader.group + 1);
    const hp = document.createElement("span");
    hp.className = "hpBar";
    hp.style.width = clamp(Number(leader.hp) || 0, 0, 100) + "%";
    hp.style.background = leader.hp > 45 ? "#58b368" : "#d9534f";
    b.append(im, grp, hp);
    b.onclick = () => {
      if (leader.dead) return;
      const group = viewUnits().filter(u =>
        isSelectableUnit(u) && u.group === leader.group);
      game.sel = new Set(group.map(u => u.id));
      game.selPub = game.selShop = game.selWeapon = null;
      updateSelInfo(viewUnits());
      selectVoice(group);
      if (game.snap) updateHud(game.snap);
    };
    b.oncontextmenu = e => {
      e.preventDefault();
      const current = viewUnits().find(u => u.id === leader.id) || leader;
      centerCameraOn(current.x, current.y);
    };
    box.appendChild(b);
  }
}
function renderUnitPortraits(units) {
  const selected = units.filter(u => game.sel.has(u.id) && !u.dead);
  const sig = selected.map(u =>
    [u.id, u.kind, u.hp, u.cons, u.stam, u.down, u.weapon, u.ammo,
     u.insideShop, u.insideWeapon, u.turret].join(":")).join("|");
  if (sig === game.hudSig) return;
  game.hudSig = sig;
  const box = $("unitPortraits");
  box.innerHTML = "";
  for (const u of selected.slice(0, 24)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "unitBtn";
    b.dataset.unit = String(u.id);
    b.setAttribute("aria-pressed", "true");
    const t = SIM.TYPES[u.kind], w = SIM.WEAPONS[u.kind];
    b.title = (t ? t.name : u.kind) + " · vida " + u.hp + " · consciência " + u.cons + " · stamina " + u.stam + (u.down ? " · DESMAIADO" : "") +
      (w && u.weapon > 0 ? " · " + w.name + " nível " + u.weapon +
        (w.ammoMax ? " · munição " + u.ammo + "/" + w.ammoMax : "") : "") +
      " — clique seleciona só este, Ctrl+clique tira da seleção";
    const im = document.createElement("img");
    im.src = portraitSrc(u.kind); im.alt = t ? t.name : u.kind;
    const hp = document.createElement("span");
    hp.className = "hpBar";
    hp.style.width = clamp(Number(u.hp) || 0, 0, 100) + "%";
    hp.style.background = u.hp > 45 ? "#58b368" : "#d9534f";
    const cons = document.createElement("span");
    cons.className = "hpBar consBar";
    cons.style.width = clamp(Number(u.cons) || 0, 0, 100) + "%";
    const stam = document.createElement("span");
    stam.className = "hpBar stamBar";
    stam.style.width = clamp(Number(u.stam) || 0, 0, 100) + "%";
    b.append(im, hp, cons, stam);
    if (u.weapon > 0) {
      const wpn = document.createElement("span");
      wpn.className = "wpn";
      wpn.textContent = "●".repeat(u.weapon);
      b.appendChild(wpn);
      if (w && w.ammoMax) {
        const am = document.createElement("span");
        am.className = "ammoBadge" + (u.ammo <= 0 ? " empty" : "");
        am.textContent = "🔫" + u.ammo + "/" + w.ammoMax;
        b.appendChild(am);
      }
    }
    b.onclick = e => {
      if (e.ctrlKey || e.metaKey) game.sel.delete(u.id);
      else game.sel = new Set([u.id]);
      updateSelInfo(viewUnits());
      if (game.snap) updateHud(game.snap);
    };
    box.appendChild(b);
  }
  if (selected.length > 24) {
    const more = document.createElement("span");
    more.className = "status";
    more.textContent = "+" + (selected.length - 24);
    box.appendChild(more);
  }
}
function updateHud(snap) {
  const sb = $("scoreboard");
  sb.innerHTML = game.players.map(p => {
    const s = snap.players.find(x => x.id === p.id) ||
      { alive: 0, eliminated: false, cash: 0, frags: 0 };
    return '<div class="chip' + (s.eliminated ? " dead" : "") + '" style="border-color:' +
      SHIRTS[p.shirt].primary + '"><img class="emblem" src="' + emblemAt(p.emblem || 0).img + '" alt="">' +
      '<img src="' + SHIRTS[p.shirt].img + '" alt="">' +
      '<span class="n"></span><span>€' + (Number(s.cash) || 0) + " · " +
      (snap.mode === "strategic"
        ? (Number(s.score) || 0).toLocaleString("pt-BR") + " pts · "
        : snap.mode === "holdcup"
          ? "🏆 " + (Number(s.cupTime) || 0) + " s · "
          : snap.mode === "drinkit"
            ? "🍺 €" + (Number(s.beerSpent) || 0) + " · " : "") +
      (Number(s.alive) || 0) + " hardcore · frags " +
      (Number(s.frags) || 0) + "</span></div>";
  }).join("");
  [...sb.querySelectorAll(".chip .n")].forEach((el, i) => {
    el.textContent = game.players[i].team + (game.players[i].id === myId ? " (você)" : "");
  });
  const me = snap.players.find(x => x.id === myId);
  const myPubs = snap.pubs.filter(p => p[0] === myId).length;
  $("cashBox").textContent = me ? "€" + (Number(me.cash) || 0) +
    " · pubs " + myPubs + (myPubs ? " (+" + myPubs * 300 + "/min)" : "") : "€ 0";
  $("fragsValue").textContent = led4(me ? me.frags : 0);
  $("unitsValue").textContent = led4(me ? me.alive : 0);
  const units = viewUnits();
  renderLeaderPortraits(units);
  renderUnitPortraits(units);
  updateSelInfo(units);
  renderRecruit(snap);
}

/* Menu do pub próprio: janela popup no centro da página, sobre o mapa.
   O jogo continua atrás (sem pausar, solo ou LAN). Ao abrir o popup
   (pub ou loja de armas) o HUD minimiza/some para visualizar as
   informações; ao fechar, o HUD volta como estava (Diego). Fecha pelo
   ×, pelo botão Fechar ou Esc; clicar fora é capturado pela camada do
   popup e nunca vira ordem de movimento. */
function hudParaPopup(abrir) {
  if (abrir) {
    if (game.hudAntesDoPopup === undefined) {
      game.hudAntesDoPopup = !!game.hudCollapsed;
      toggleHud(true);
    }
  } else if (game.hudAntesDoPopup !== undefined &&
             (game.pubPopup === null || game.pubPopup === undefined) &&
             (game.weaponPopup === null || game.weaponPopup === undefined)) {
    toggleHud(game.hudAntesDoPopup);
    game.hudAntesDoPopup = undefined;
  }
}
function openPubPopup(idx) {
  if (idx === null || idx === undefined) return;
  game.pubPopup = idx;
  hudParaPopup(true);
  game.selPub = idx; game.selShop = game.selWeapon = null;
  $("pubPopup").hidden = false;
  syncTouchBarVisibility();
  sfx.uiClick();
  if (game.snap) renderRecruit(game.snap);
  const b = $("btnPubPopupClose");
  if (b && b.focus) b.focus();
}
function closePubPopup(refocus) {
  const wasOpen = game.pubPopup !== null && game.pubPopup !== undefined;
  game.pubPopup = null;
  const pop = $("pubPopup");
  if (pop) pop.hidden = true;
  const body = $("pubPopupBody");
  if (body) { body.innerHTML = ""; body._pubSig = null; }
  hudParaPopup(false);
  syncTouchBarVisibility();
  if (wasOpen && refocus !== false && game.on) cv.focus();
}
$("btnPubPopupClose").onclick = () => { sfx.uiClick(); closePubPopup(); };
$("btnPubPopupClose2").onclick = () => { sfx.uiClick(); closePubPopup(); };
/* camada do popup captura o mouse: clique fora do cartão não chega ao
   canvas, então não seleciona nem manda mover por acidente */
$("pubPopup").addEventListener("mousedown", e => e.stopPropagation());
$("pubPopup").addEventListener("contextmenu", e => {
  e.preventDefault(); e.stopPropagation();
});
function openWeaponPopup(idx) {
  if (idx === null || idx === undefined) return;
  game.weaponPopup = idx;
  hudParaPopup(true);
  game.selWeapon = idx; game.selPub = game.selShop = null;
  $("weaponPopup").hidden = false;
  syncTouchBarVisibility();
  sfx.uiClick();
  if (game.snap) renderRecruit(game.snap);
  const b = $("btnWeaponPopupClose");
  if (b && b.focus) b.focus();
}
function closeWeaponPopup(refocus) {
  const wasOpen = game.weaponPopup !== null && game.weaponPopup !== undefined;
  game.weaponPopup = null;
  const pop = $("weaponPopup");
  if (pop) pop.hidden = true;
  const body = $("weaponPopupBody");
  if (body) { body.innerHTML = ""; body._weaponSig = null; }
  hudParaPopup(false);
  syncTouchBarVisibility();
  if (wasOpen && refocus !== false && game.on) cv.focus();
}
$("btnWeaponPopupClose").onclick = () => { sfx.uiClick(); closeWeaponPopup(); };
$("btnWeaponPopupClose2").onclick = () => { sfx.uiClick(); closeWeaponPopup(); };
$("weaponPopup").addEventListener("mousedown", e => e.stopPropagation());
$("weaponPopup").addEventListener("contextmenu", e => {
  e.preventDefault(); e.stopPropagation();
});
/* 0.8.9 (Diego): recruta comprado no bar vai para o líder
   específico selecionado. Líder selecionado = líder vivo meu na
   seleção, todos do mesmo grupo (retrato/tecla do grupo seleciona
   líder+grupo). Nenhum líder ou líderes de grupos diferentes
   (selecionar todos) = nenhum específico -> comportamento atual. */
function selectedLeader(units) {
  const leaders = (units || viewUnits()).filter(u =>
    u.owner === myId && u.kind === "leader" && !u.dead && game.sel.has(u.id));
  if (!leaders.length) return null;
  const groups = new Set(leaders.map(u => u.group));
  return groups.size === 1 ? leaders[0] : null;
}
function renderPubPanel(box, snap, idx, visualW) {
  const pub = snap.pubs[idx];
  const me = snap.players.find(x => x.id === myId);
  const cash = me ? Number(me.cash) || 0 : 0;
  const prop = propByIndex("pub", idx);
  const owner = pub && pub[0] ? game.players.find(p => p.id === pub[0]) : null;
  const capturing = pub && pub[1] ? game.players.find(p => p.id === pub[1]) : null;
  const disputed = !!(owner && owner.id === myId && capturing &&
    capturing.id !== myId && Number(pub[2]) > 0);
  const state = !pub ? "—"
    : pub[3] === 0 ? "sem acesso"
    : disputed ? "dominado — sendo disputado"
    : owner ? "dominado"
    : capturing && Number(pub[2]) > 0 ? "sendo dominado"
    : "livre";
  const allUnits = viewUnits();
  const insideMine = allUnits.filter(u =>
    u.owner === myId && !u.dead && u.insidePub === idx);
  const selectedOutside = allUnits.filter(u =>
    game.sel.has(u.id) && u.owner === myId && !u.dead &&
    u.insideShop === null && u.insideWeapon === null &&
    u.insideLootWeapon === null && u.insidePub === null);
  const recruitLeader = selectedLeader(allUnits);
  const pubMoney = pub && pub[4] !== undefined ? Number(pub[4]) || 0 : 0;
  const supporterBeer = pub && pub[5] !== undefined ? Number(pub[5]) || 0 : 0;
  const insideCount = pub && pub[6] !== undefined ? Number(pub[6]) || 0
    : insideMine.length;
  const capacity = pub && pub[7] ? Number(pub[7]) : SIM.PUB_CAPACITY;
  const stock = pub && pub[12] ? pub[12] : null; // estoque por tipo
  const beerAmount = box._beerAmount || (pub && pub[8]) || SIM.BEER_DEFAULT;
  const nearMine = prop ? allUnits.filter(u =>
    u.owner === myId && !u.dead && u.insideShop === null &&
    u.insideWeapon === null && u.insidePub === null &&
    SIM.dist2(u.x, u.y, prop.door[0], prop.door[1]) <= SIM.PUB_RADIUS) : [];
  const factsHtml = () =>
    "🍺 <b>€300/min</b> · " + state +
    (capturing && Number(pub[2]) > 0
      ? " " + Math.round(Number(pub[2]) * 100) + "%" : "") +
    " · caixa <b>€" + cash + "</b> (pub €" + pubMoney + ")" +
    "<br>Dentro <b>" + insideCount + "/" + capacity + "</b> · porta <b>" +
    nearMine.length + "</b> · supporter <b>" + supporterBeer + "/100</b>";
  let html = '<div class="pubPanel"><div>' +
    "<h3>PUB</h3>" +
    '<div class="pubName"></div>' +
    '<div class="pubIcon" aria-hidden="true">🍺</div>' +
    '<div class="pubFacts">' + factsHtml() + "</div>" +
    '<div class="row"><button data-select-all-pub="1">SELECIONAR TODOS</button></div>' +
    '<div class="pubFeedback" role="status"></div>';
  if (!pub || pub[3] === 0) {
    html += '<span class="status">Pub sem acesso (fachada sobreposta) — ' +
      "é só cenário, não dá para dominar nem recrutar.</span>";
  } else if (pub[0] !== myId) {
    html += '<span class="status">' +
      (owner ? "Pub de outro jogador — fique na porta sem contestação para tomar."
             : "Pub livre — fique na porta com suas unidades para dominar.") +
      "</span>";
  } else {
    if (disputed)
      html += '<span class="status">⚠ Rival na porta disputando este pub — ' +
        "defenda ou ele muda de dono.</span>";
    const insideList = insideMine.length
      ? insideMine.map(u => SIM.TYPES[u.kind].name +
          " 🍺" + Math.round((u.beer || 0) * 100) + "%").join(", ")
      : "ninguém dentro — direito no pub manda a seleção entrar";
    html += '<div class="pubInside"><b>Dentro (' + insideMine.length + "/" +
      capacity + '):</b> <span class="pubInsideList"></span></div>' +
      '<div class="row pubActions">' +
      '<button data-enter-pub="1"' + (selectedOutside.length ? "" : " disabled") +
      ">Entrar com a seleção (" + selectedOutside.length + ")</button>" +
      '<button data-leave-pub="1"' + (insideMine.length ? "" : " disabled") +
      ">Sair do pub</button>" +
      '<button data-select-pub-inside="1"' + (insideMine.length ? "" : " disabled") +
      ">Selecionar quem está dentro</button></div>" +
      '<div class="beerRound"><label>Rodada de cerveja ' +
      '<input type="range" data-beer-slider="1" min="' + SIM.BEER_STEP +
      '" max="' + SIM.BEER_MAX + '" step="' + SIM.BEER_STEP +
      '" value="' + beerAmount + '"> ' +
      '<b data-beer-amount="1">€' + beerAmount + "</b></label>" +
      '<button data-give-beer="1" class="primary">🔔 Pagar rodada</button></div>' +
      '<p class="hint beerHint">Slider em euros (padrão €50, passo €50): ' +
      "1/4 vai ao caixa do pub, cada €100 acumulados gera 1 supporter e " +
      "quem está dentro ganha Beer sem curar vida. Bêbado canta e cai " +
      "sozinho e fica mais bravo e menos medroso (original); Beer não " +
      "reduz dano. Capacidade " + capacity +
      " também é palpite.</p>" +
      '<p class="hint recruitLeaderHint">' + (recruitLeader
        ? "Recrutas vão para o <b>líder " + (recruitLeader.group + 1) +
          "</b> (selecionado)."
        : "Selecione um líder (retrato/tecla do grupo) e os recrutas " +
          "vão para ele.") + "</p>" +
      '<div class="row recruitGrid">' +
      Object.entries(SIM.TYPES)
        // chick fora do bar (só no bordel) e polícia/riot fora de
        // qualquer compra (Diego, 21 dez 2026)
        .filter(([k]) => k !== "innocent" && k !== "owner" && k !== "riot" && k !== "chick" && k !== "police" && k !== "suit")
        .map(([k, t]) => {
          const n = stock && SIM.PUB_STOCK_KINDS.includes(k)
            ? Number(stock[k]) || 0 : null;
          return '<button data-recruit="' + k + '" title="' + t.name +
            " €" + t.price + (n !== null ? " · estoque " + n : "") +
            '" aria-label="Recrutar ' + t.name + '"' +
            (cash < t.price || n === 0 ? " disabled" : "") +
            '><img src="' + portraitSrc(k) + '" alt="' + t.name +
            '"><span>€' + t.price +
            (n !== null ? " · " + n : "") + "</span></button>";
        })
        .join("") + "</div>";
  }
  html += '</div><div class="pubVisual"><span>AAAH... VAMOS TOMAR UMA CERVEJA?</span></div></div>';
  /* DOM estável: o popup atualiza a cada snapshot (20x/s); reconstruir
     o innerHTML trocava os botões entre o mousedown e o mouseup e o
     clique nunca completava (botões mortos). Com a mesma estrutura,
     só textos/disabled mudam — os botões são os mesmos elementos. */
  const sig = [idx, pub && pub[0], pub && pub[3], disputed, state,
    insideMine.map(u => u.id + ":" + Math.round((u.beer || 0) * 100)).join(","),
    selectedOutside.length, supporterBeer, pubMoney,
    stock ? SIM.PUB_STOCK_KINDS.map(k => stock[k]).join(",") : "",
    recruitLeader ? recruitLeader.id : ""].join("|");
  box._nearMine = nearMine;
  box._insideMine = insideMine;
  box._selectedOutside = selectedOutside;
  box.dataset.cash = cash;
  if (box._pubSig === sig && box.querySelector("[data-select-all-pub]")) {
    const facts = box.querySelector(".pubFacts");
    if (facts) facts.innerHTML = factsHtml();
    const nameEl = box.querySelector(".pubName");
    if (nameEl) nameEl.textContent = owner
      ? "“" + owner.team + "”"
      : capturing ? "“disputado por " + capturing.team + "”" : "“pub livre”";
    box.querySelectorAll("[data-recruit]").forEach(b => {
      const t = SIM.TYPES[b.dataset.recruit];
      const n = stock && SIM.PUB_STOCK_KINDS.includes(b.dataset.recruit)
        ? Number(stock[b.dataset.recruit]) || 0 : null;
      if (t) b.disabled = cash < t.price || n === 0;
    });
    return;
  }
  box._pubSig = sig;
  const scroll = box.scrollTop || 0;
  box.innerHTML = html;
  box.scrollTop = scroll; // atualização ao vivo sem pular a rolagem
  const pubName = box.querySelector(".pubName");
  if (pubName) pubName.textContent = owner
    ? "“" + owner.team + "”"
    : capturing ? "“disputado por " + capturing.team + "”" : "“pub livre”";
  const visual = box.querySelector(".pubVisual");
  if (visual && prop && game.map) {
    // recorte real do pub a partir do fundo do mapa
    const w = visualW || 150;
    const scaleX = w / Math.max(1, prop.bb[2] - prop.bb[0]);
    visual.style.backgroundImage = "url(data/" + game.map.prev + ")";
    visual.style.backgroundSize =
      Math.round(game.map.map_px[0] * scaleX) + "px auto";
    visual.style.backgroundPosition =
      Math.round(-prop.bb[0] * scaleX) + "px " +
      Math.round(-prop.bb[1] * scaleX) + "px";
  }
  const feedback = text => {
    box._pubFeedback = text;
    const el = box.querySelector(".pubFeedback");
    if (el) el.textContent = text;
  };
  const selectAll = box.querySelector("[data-select-all-pub]");
  if (selectAll) selectAll.onclick = () => {
    const near = box._nearMine || [];
    const chosen = (near.length ? near
      : viewUnits()).filter(isSelectableUnit);
    game.sel = new Set(chosen.map(u => u.id));
    updateSelInfo(viewUnits());
    selectVoice(chosen);
    feedback(chosen.length + " unidade(s) selecionada(s).");
    if (game.snap) updateHud(game.snap);
  };
  const insideListEl = box.querySelector(".pubInsideList");
  if (insideListEl) insideListEl.textContent = insideMine.length
    ? insideMine.map(u => SIM.TYPES[u.kind].name +
        " 🍺" + Math.round((u.beer || 0) * 100) + "%").join(", ")
    : "ninguém dentro — direito no pub manda a seleção entrar";
  const enterPub = box.querySelector("[data-enter-pub]");
  if (enterPub) enterPub.onclick = () => {
    sfx.uiClick();
    const ids = (box._selectedOutside || []).map(u => u.id);
    const r = sendCommand({ t: "enterPub", units: ids, pub: idx });
    feedback(r && r.ok === false ? r.error
      : "Entrando no pub…" + (r && r.rejected
          ? " (" + r.rejected + " ficou/foram fora: pub cheio)" : ""));
  };
  const leavePub = box.querySelector("[data-leave-pub]");
  if (leavePub) leavePub.onclick = () => {
    sfx.uiClick();
    const ids = (box._insideMine || []).map(u => u.id);
    const r = sendCommand({ t: "leavePub", units: ids, pub: idx });
    feedback(r && r.ok === false ? r.error : "Saindo do pub…");
  };
  const selectInside = box.querySelector("[data-select-pub-inside]");
  if (selectInside) selectInside.onclick = () => {
    const inside = box._insideMine || [];
    game.sel = new Set(inside.map(u => u.id));
    updateSelInfo(viewUnits()); selectVoice(inside);
    feedback(inside.length + " unidade(s) de dentro selecionada(s).");
    if (game.snap) updateHud(game.snap);
  };
  const beerSlider = box.querySelector("[data-beer-slider]");
  const beerAmountEl = box.querySelector("[data-beer-amount]");
  if (beerSlider) beerSlider.oninput = () => {
    box._beerAmount = Number(beerSlider.value) || SIM.BEER_DEFAULT;
    if (beerAmountEl) beerAmountEl.textContent = "€" + box._beerAmount;
  };
  const giveBeer = box.querySelector("[data-give-beer]");
  if (giveBeer) giveBeer.onclick = () => {
    sfx.uiClick();
    const amount = box._beerAmount ||
      (beerSlider ? Number(beerSlider.value) : SIM.BEER_DEFAULT);
    const r = sendCommand({ t: "giveBeer", pub: idx, amount });
    feedback(r && r.ok === false ? "Não deu para pagar a rodada: " + r.error
      : "Rodada de €" + amount + " paga! 🍺");
  };
  box.querySelectorAll("[data-recruit]").forEach(b => b.onclick = () => {
    sfx.uiClick();
    const t = SIM.TYPES[b.dataset.recruit];
    // líder lido no clique (seleção pode ter mudado com o popup aberto)
    const leader = selectedLeader();
    const cmd = { t: "recruit", pub: idx, kind: b.dataset.recruit };
    if (leader) cmd.leader = leader.id;
    const r = sendCommand(cmd);
    feedback(r && r.ok === false
      ? "Não deu para recrutar: " + r.error
      : "Recrutando " + (t ? t.name : b.dataset.recruit) +
        (leader ? " para o líder " + (leader.group + 1) : "") + "…");
  });
}
/* popup ao vivo: dinheiro/renda/recrutamento atualizam a cada snapshot;
   se o pub deixar de ser seu, fecha avisando em vez de recrutar no vazio */
function renderPubPopup(snap) {
  if (game.pubPopup === null || game.pubPopup === undefined) return;
  const pub = snap.pubs[game.pubPopup];
  if (!pub || pub[0] !== myId || pub[3] === 0) {
    closePubPopup();
    feed("🍺 Você perdeu o pub — menu fechado.");
    return;
  }
  $("pubPopup").hidden = false;
  renderPubPanel($("pubPopupBody"), snap, game.pubPopup, 190);
}


/* Menu da loja de armas igual ao do pub: popup central, DOM estável
   entre snapshots (botões não morrem no meio do clique), compra por
   unidade, munição, sair, entrar com a seleção e assaltar (radial). */
function renderWeaponPanel(box, snap, idx) {
  const ws = (snap.weaponShops || [])[idx];
  if (!ws) { box.innerHTML = ""; return; }
  const me = snap.players.find(x => x.id === myId);
  const cash = me ? Number(me.cash) || 0 : 0;
  const units = viewUnits();
  const insideMine = units.filter(u =>
    u.owner === myId && !u.dead && u.insideWeapon === idx);
  const lootingMine = units.filter(u =>
    u.owner === myId && !u.dead && u.insideLootWeapon === idx);
  const selectedOutside = units.filter(u =>
    game.sel.has(u.id) && u.owner === myId && !u.dead &&
    u.insideShop === null && u.insideWeapon === null &&
    u.insideLootWeapon === null);
  const broken = ws[4] === 1, alert = ws[10] === 1, ownerAlive = ws[9] === 1;
  const loot = Number(ws[5]) || 0, total = Number(ws[6]) || 600;
  const state = ws[0] === 0 ? "sem acesso"
    : broken ? (loot > 0 ? "quebrada — saqueável" : "esgotada")
    : alert ? "dono defendendo com espingarda"
    : "aberta (serviço neutro)";
  const sig = [idx, ws[0], broken, alert, ownerAlive, loot > 0,
    insideMine.map(u => u.id + ":" + u.weapon + ":" + u.ammo).join(","),
    lootingMine.length, selectedOutside.length > 0].join("|");
  box._weaponCash = cash;
  if (box._weaponSig === sig && box.querySelector(".weaponFacts")) {
    const facts = box.querySelector(".weaponFacts");
    if (facts) facts.innerHTML =
      "Estado: <b>" + state + "</b> · Caixa: <b>€" + loot +
      "</b> de €" + total + "<br>Seu caixa: <b>€" + cash + "</b>" +
      "<br>Suas unidades dentro: <b>" + insideMine.length + "</b>" +
      (lootingMine.length ? " · saqueando: <b>" + lootingMine.length + "</b>" : "");
    box.querySelectorAll("[data-buy-weapon]").forEach(b => {
      const u = insideMine.find(x => x.id === Number(b.dataset.buyWeapon));
      const w = u && SIM.WEAPONS[u.kind];
      if (w) b.disabled = cash < w.price[u.weapon] || broken || alert;
    });
    box.querySelectorAll("[data-buy-ammo]").forEach(b => {
      const u = insideMine.find(x => x.id === Number(b.dataset.buyAmmo));
      const reload = u && SIM.ammoReloadCost(u);
      b.disabled = !reload || cash < reload.total || broken || alert;
    });
    return;
  }
  box._weaponSig = sig;
  let html = "<h3>🔫 LOJA DE ARMAS</h3>" +
    '<div class="pubFacts weaponFacts">Estado: <b>' + state +
    "</b> · Caixa: <b>€" + loot + "</b> de €" + total +
    "<br>Seu caixa: <b>€" + cash + "</b>" +
    "<br>Suas unidades dentro: <b>" + insideMine.length + "</b>" +
    (lootingMine.length ? " · saqueando: <b>" + lootingMine.length + "</b>" : "") +
    "</div>" +
    '<div class="weaponFeedback" role="status"></div>';
  if (ws[0] === 0) {
    html += '<span class="status">Loja de armas sem acesso (fachada ' +
      'sobreposta) — é só cenário.</span>';
  } else {
    if (alert && ownerAlive)
      html += '<span class="status">⚠ Dono de camiseta vermelha defendendo ' +
        'com espingarda (dano ' + SIM.OWNER_SHOT_DMG + '). Derrube ele ' +
        'para saquear em paz.</span>';
    if (!insideMine.length && !broken && !alert)
      html += '<span class="status">Selecione unidades e entre para ' +
        'comprar a arma de cada hooligan.</span>';
    for (const u of insideMine) {
      const t = SIM.TYPES[u.kind], w = SIM.WEAPONS[u.kind];
      if (!t) continue;
      html += '<div class="weaponRow"><img class="weaponFace" src="' +
        portraitSrc(u.kind) + '" alt="' + t.name + '" title="' + t.name +
        '"><span class="status">' + t.name +
        (w ? " · " + w.name + (u.weapon
          ? " nível " + u.weapon + " (dano " + w.dmg[u.weapon - 1] + ")"
          : " (sem arma)") +
          (w.ammoMax && u.weapon ? " · munição " + u.ammo + "/" + w.ammoMax : "")
          : ": sem arma para comprar") + "</span>";
      if (w && u.weapon < 3)
        html += '<button data-buy-weapon="' + u.id + '"' +
          (cash < w.price[u.weapon] || broken || alert ? " disabled" : "") +
          ' title="Comprar ' + w.name + " nível " + (u.weapon + 1) +
          " (dano " + w.dmg[u.weapon] + ')">' + w.name + " nv" +
          (u.weapon + 1) + " €" + w.price[u.weapon] + "</button>";
      else if (w) html += '<span class="status">nível máximo</span>';
      const reload = SIM.ammoReloadCost(u);
      if (w && reload && reload.missing > 0)
        html += '<button data-buy-ammo="' + u.id + '"' +
          (cash < reload.total || broken || alert ? " disabled" : "") +
          ' title="Recarga por bala faltante (original)">' +
          "Munição €" + reload.total + " (" + reload.missing +
          "×€" + reload.per + ")</button>";
      html += "</div>";
    }
    html += '<div class="row">';
    if (!broken && !alert)
      html += '<button data-enter-weapon="1"' +
        (selectedOutside.length ? "" : " disabled") +
        ">Entrar com a seleção (" + selectedOutside.length + ")</button>";
    if (insideMine.length)
      html += '<button data-leave-weapon="1">Sair da loja</button>' +
        '<button data-select-weapon-inside="1">Selecionar quem está dentro</button>';
    if (lootingMine.length)
      html += '<button data-leave-loot-weapon="1">Sair do saque</button>';
    if (loot > 0)
      html += '<button data-assault-weapon="1">Assaltar loja €</button>';
    html += "</div>";
  }
  const scroll = box.scrollTop || 0;
  box.innerHTML = html;
  box.scrollTop = scroll;
  const feedback = text => {
    const el = box.querySelector(".weaponFeedback");
    if (el) el.textContent = text;
  };
  box.querySelectorAll("[data-buy-weapon]").forEach(b => b.onclick = () => {
    sfx.uiClick();
    const r = sendCommand({ t: "buyWeapon",
      unit: Number(b.dataset.buyWeapon), shop: idx });
    feedback(r && r.ok === false ? "Não deu para comprar: " + r.error
      : "Arma comprada.");
  });
  box.querySelectorAll("[data-buy-ammo]").forEach(b => b.onclick = () => {
    sfx.uiClick();
    const r = sendCommand({ t: "buyAmmo",
      unit: Number(b.dataset.buyAmmo), shop: idx });
    feedback(r && r.ok === false ? "Não deu para comprar: " + r.error
      : "Munição reposta.");
  });
  const enter = box.querySelector("[data-enter-weapon]");
  if (enter) enter.onclick = () => {
    const ids = viewUnits().filter(u => game.sel.has(u.id) &&
      u.owner === myId && !u.dead && u.insideWeapon === null &&
      u.insideShop === null && u.insideLootWeapon === null).map(u => u.id);
    const r = sendCommand({ t: "enterWeapon", units: ids, shop: idx });
    feedback(r && r.ok === false ? r.error : "Entrando na loja…");
  };
  const leave = box.querySelector("[data-leave-weapon]");
  if (leave) leave.onclick = () => {
    const ids = viewUnits().filter(u =>
      u.owner === myId && u.insideWeapon === idx).map(u => u.id);
    sendCommand({ t: "leaveWeapon", units: ids, shop: idx });
    feedback("Saindo da loja…");
  };
  const leaveLoot = box.querySelector("[data-leave-loot-weapon]");
  if (leaveLoot) leaveLoot.onclick = () => {
    const ids = viewUnits().filter(u =>
      u.owner === myId && u.insideLootWeapon === idx).map(u => u.id);
    sendCommand({ t: "leaveShop", units: ids, shop: idx, weapon: true });
    feedback("Saindo do saque…");
  };
  const selIn = box.querySelector("[data-select-weapon-inside]");
  if (selIn) selIn.onclick = () => {
    const inside = viewUnits().filter(u =>
      u.owner === myId && u.insideWeapon === idx);
    game.sel = new Set(inside.map(u => u.id));
    updateSelInfo(viewUnits()); selectVoice(inside);
    feedback(inside.length + " unidade(s) selecionada(s).");
  };
  const assault = box.querySelector("[data-assault-weapon]");
  if (assault) assault.onclick = () => {
    const ids = [...game.sel];
    if (!ids.length) { feedback("Selecione unidades primeiro."); return; }
    closeWeaponPopup(false);
    openShopRadial(idx, ids, false, W / 2, H / 2, true);
  };
}
function renderWeaponPopup(snap) {
  if (game.weaponPopup === null || game.weaponPopup === undefined) return;
  $("weaponPopup").hidden = false;
  renderWeaponPanel($("weaponPopupBody"), snap, game.weaponPopup);
}

function renderRecruit(snap) {
  const box = $("recruitBox");
  if (!snap) { box.innerHTML = ""; return; }
  renderPubPopup(snap); renderWeaponPopup(snap);
  if (game.selWeapon !== null && game.selWeapon !== undefined) {
    const ws = (snap.weaponShops || [])[game.selWeapon];
    if (!ws) { box.innerHTML = ""; return; }
    if (ws[0] === 0) {
      box.innerHTML = '<span class="status">🔫 Loja de armas sem acesso ' +
        '(fachada sobreposta) — é só cenário.</span>';
      return;
    }
    const insideMine = viewUnits().filter(u =>
      u.owner === myId && !u.dead && u.insideWeapon === game.selWeapon);
    box.innerHTML = '<span class="status">🔫 <b>Loja de armas</b> — ' +
      (ws[4] ? "quebrada · €" + (Number(ws[5]) || 0) + " para saquear"
        : ws[10] ? "dono defendendo com espingarda"
        : insideMine.length + " unidade(s) sua(s) dentro") + ". " +
      (game.weaponPopup === game.selWeapon
        ? "Menu aberto no centro (×, Fechar ou Esc volta)."
        : "Clique na loja para abrir o menu e comprar.") + "</span>" +
      (game.weaponPopup === game.selWeapon ? ""
        : '<button data-open-weapon="1">Abrir menu da loja de armas</button>');
    const openBtn = box.querySelector("[data-open-weapon]");
    if (openBtn) openBtn.onclick = () => openWeaponPopup(game.selWeapon);
    return;
  }
  if (game.selShop !== null && game.selShop !== undefined) {
    const shop = snap.shops[game.selShop];
    if (!shop) { box.innerHTML = ""; return; }
    if (shop[6] === 0) {
      box.innerHTML = '<span class="status">' + buildingLabel(propByIndex("shop", game.selShop)) + ' sem acesso (fachada sobreposta, ' +
        'sem piso plano à frente) — é só cenário, não dá para saquear.</span>';
      return;
    }
    const occupant = shop[3], inside = Number(shop[4]) || 0, loot = Number(shop[2]) || 0, total = Number(shop[5]) || 300;
    if (!shop[1]) {
      const propS = propByIndex("shop", game.selShop);
      if (propS && (propS.kind === "dope" || propS.kind === "sex")) {
        const idx = game.selShop, isDope = propS.kind === "dope";
        const insideMine = viewUnits().filter(u => u.owner === myId && !u.dead && u.insideService === idx);
        const leader = insideMine.find(u => u.kind === "leader");
        const hurt = insideMine.find(u => u.hp < 100);
        let html = '<span class="status"><b>' + (isDope ? "💊 LOJA DE DOPE" : "💋 BORDEL") + '</b> · ' +
          insideMine.length + ' sua(s) dentro' +
          (shop[8] === 1 ? ' · <b>dono defendendo</b>' : ' · direito simples entra, segurar abre radial') +
          (isDope ? (leader ? ' · líder com <b>' + leader.pills + ' pílula(s)</b>' : ' · leve um líder (€' + SIM.PILL_COST + '/pílula)')
                  : ' · chick €' + SIM.TYPES.chick.price + ', restaurar €' + SIM.RESTORE_COST) + '</span>' +
          '<button data-enter-service="1">Entrar com a seleção</button>';
        if (isDope && leader) html += '<button data-buy-pills="1">1 pílula €' + SIM.PILL_COST + '</button><button data-buy-pills="5">5 pílulas €' + SIM.PILL_COST * 5 + '</button><button data-dope-up="1">💊 Dopar quem está dentro</button>';
        if (!isDope && insideMine.length) html += '<button data-hire-chick="1">💋 Contratar chick €' + SIM.TYPES.chick.price + '</button>' +
          (hurt ? '<button data-restore="' + hurt.id + '">Restaurar ' + SIM.TYPES[hurt.kind].name + ' (' + hurt.hp + ')</button>' : '');
        if (insideMine.length) html += '<button data-leave-service="1">Sair</button>';
        box.innerHTML = html;
        const on = (sel, fn) => box.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
        on("[data-enter-service]", () => sendCommand({ t: "enterService", units: [...game.sel], shop: idx }));
        on("[data-buy-pills]", b => sendCommand({ t: "buyPills", unit: leader && leader.id, shop: idx, amount: Number(b.dataset.buyPills) }));
        on("[data-dope-up]", () => sendCommand({ t: "dopeUp", shop: idx }));
        on("[data-hire-chick]", () => sendCommand({ t: "hireChick", shop: idx }));
        on("[data-restore]", b => sendCommand({ t: "restore", unit: Number(b.dataset.restore), shop: idx }));
        on("[data-leave-service]", () => sendCommand({ t: "leaveService", units: insideMine.map(u => u.id), shop: idx }));
        return;
      }
      const propH = propByIndex("shop", game.selShop);
      if (propH && propH.kind === "hotel" && !shop[1]) {
        box.innerHTML = '<span class="status"><b>HOTEL</b> · Suit €' + SIM.TYPES.suit.price + ' (só aqui)</span>' +
          '<button data-hire-suit="1">Contratar suit €' + SIM.TYPES.suit.price + '</button>';
        const b=box.querySelector("[data-hire-suit]"); if(b)b.onclick=()=>sendCommand({t:"hireSuit",shop:game.selShop});
        return;
      }
      box.innerHTML = '<span class="status"><b>' + buildingLabel(propByIndex("shop", game.selShop)).toUpperCase() + '</b> · Caixa: <b>€' + loot +
        '</b> (inocentes comprando enchem) · Estado: <b>' + ({intact:"intacta",opened:"aberta",trashed:"saqueada",repairing:"em reparo"}[shop[9]] || "intacta") + '</b> (vida ' + (Number(shop[0]) || 0) +
        ") — direito abre o radial; Ctrl+direito assalta direto " +
        "(jogar tijolo / assaltar € / quebrar sem assaltar).</span>";
      return;
    }
    if (loot <= 0) {
      box.innerHTML = '<span class="status">Caixa vazio — prédio em reparo, volta intacto com €1.</span>';
      return;
    }
    const who = occupant ? game.players.find(p => p.id === occupant) : null;
    let html = '<span class="status"><b>' + buildingLabel(propByIndex("shop", game.selShop)).toUpperCase() + '</b> · Caixa: <b>€' + loot +
      '</b> de €' + total + ' · Estado: <b>quebrada</b> · ' +
      (who ? 'Saqueando lá dentro: <b class="lootWho"></b> · ' + inside + " unidade(s)."
        : "ninguém dentro — botão direito para entrar e assaltar.") +
      "</span>";
    if (occupant === myId && inside > 0) {
      html += '<button data-leave-shop="1">Sair</button>' +
        '<button data-select-inside="1">Selecionar quem está dentro</button>';
    }
    box.innerHTML = html;
    const lootWho = box.querySelector(".lootWho");
    if (lootWho && who) lootWho.textContent = who.team; // nome do peer: nunca via innerHTML
    const leave = box.querySelector("[data-leave-shop]");
    if (leave) leave.onclick = () => {
      const ids = viewUnits()
        .filter(u => u.owner === myId && u.insideShop === game.selShop).map(u => u.id);
      sendCommand({ t: "leaveShop", units: ids, shop: game.selShop });
    };
    const selIn = box.querySelector("[data-select-inside]");
    if (selIn) selIn.onclick = () => {
      const insideUnits = viewUnits()
        .filter(u => u.owner === myId && u.insideShop === game.selShop);
      game.sel = new Set(insideUnits.map(u => u.id));
      updateSelInfo(viewUnits());
      selectVoice(insideUnits);
    };
    return;
  }
  if (game.selPub === null) {
    // contexto padrão/torre: parar e sair sem perder função no HUD
    const selected = viewUnits().filter(u => game.sel.has(u.id) && !u.dead);
    const inTurret = selected.filter(u => u.turret !== null).length;
    if (!selected.length) { box.innerHTML = ""; return; }
    box.innerHTML = (inTurret
      ? '<span class="status">🧱 <b>Torre de tijolos</b> — ' + inTurret +
        " posicionado(s), arremessando sem se mover. Direito fora da área sai.</span>"
      : "") +
      '<button data-stop-selected="1">' +
      (inTurret ? "Sair da torre (X)" : "Parar (X)") + "</button>" +
      (selected.some(u => u.kind === "leader" && u.pills > 0)
        ? '<button data-give-dope="1">💊 Dar dope à seleção</button>' : "");
    const dopeBtn = box.querySelector("[data-give-dope]");
    if (dopeBtn) dopeBtn.onclick = () => sendCommand({ t: "giveDope", units: [...game.sel] });
    const stopBtn = box.querySelector("[data-stop-selected]");
    if (stopBtn) stopBtn.onclick = () =>
      sendCommand({ t: "stop", units: [...game.sel] });
    return;
  }
  const pub = snap.pubs[game.selPub];
  if (pub && pub[0] === myId && pub[3] !== 0) {
    // pub seu: o menu completo vive no popup central; aqui só o atalho
    box.innerHTML = '<span class="status">🍺 <b>Seu pub</b> — renda ' +
      "<b>€300/min</b>. " +
      (game.pubPopup === game.selPub
        ? "Menu aberto no centro da tela (×, Fechar ou Esc volta ao jogo)."
        : "Clique no pub para abrir o menu e recrutar.") + "</span>" +
      (game.pubPopup === game.selPub ? ""
        : '<button data-open-pub="1">Abrir menu do pub</button>');
    const openBtn = box.querySelector("[data-open-pub]");
    if (openBtn) openBtn.onclick = () => openPubPopup(game.selPub);
    return;
  }
  // pub neutro/inimigo/sem acesso: informação no infobox, sem popup
  renderPubPanel(box, snap, game.selPub, 150);
}
/* unidades interpoladas para render/input */
function viewUnits() {
  if (!game.snap) return [];
  const span = Math.max(1, game.snapAt - game.snapPrevAt);
  const alpha = game.snapPrev ? clamp((performance.now() - game.snapAt) / span, 0, 1) : 1;
  const prev = new Map((game.snapPrev ? game.snapPrev.units : []).map(u => [u[0], u]));
  return game.snap.units.map(u => {
    const p = prev.get(u[0]);
    const x = p ? p[3] + (u[3] - p[3]) * alpha : u[3];
    const y = p ? p[4] + (u[4] - p[4]) * alpha : u[4];
    const insideShop = u[11] === undefined || u[11] < 0 ? null : u[11];
    const turret = u[12] === undefined || u[12] < 0 ? null : u[12];
    const weapon = Math.max(0, Math.min(3, Number(u[13]) || 0));
    const ammo = Math.max(0, Number(u[14]) || 0);
    const insideWeapon = u[15] === undefined || u[15] < 0 ? null : u[15];
    const insideLootWeapon = u[16] === undefined || u[16] < 0 ? null : u[16];
    const insidePub = u[17] === undefined || u[17] < 0 ? null : u[17];
    const beer = Math.max(0, Math.min(1, Number(u[18]) || 0));
    const loyalty = u[19] === undefined ? SIM.LOYALTY_START
      : Math.max(0, Math.min(100, Number(u[19]) || 0));
    const bricks = Math.max(0, Number(u[20]) || 0); // pedra na mão (0/1)
    const insideCar = u[21] === undefined || u[21] < 0 ? null : u[21];
    const cons = u[22] === undefined ? 100 : Math.max(0, Math.min(100, Number(u[22]) || 0));
    const stam = u[23] === undefined ? 100 : Math.max(0, Math.min(100, Number(u[23]) || 0));
    const down = !!u[24];
    const insideService = u[25] === undefined || u[25] < 0 ? null : u[25];
    const pills = Math.max(0, Number(u[26]) || 0), dopeLvl = Math.max(0, Number(u[27]) || 0), charmT = Math.max(0, Number(u[28]) || 0);
    const insideVan = u[29] === undefined || u[29] < 0 ? null : u[29];
    const inside = insideShop !== null || insideWeapon !== null ||
      insideLootWeapon !== null || insidePub !== null || insideCar !== null || insideService !== null || insideVan !== null;
    return { id: u[0], owner: u[1], kind: u[2],
             x: inside ? u[3] : x, y: inside ? u[4] : y,
             hp: u[5], state: u[6], dir: u[7], fr: u[8], run: !!u[9], group: u[10],
             dead: u[6] === "dead", insideShop, insideWeapon, insideLootWeapon,
             insidePub, insideCar, insideService, insideVan, pills, dopeLvl, charmT, beer, loyalty, turret, weapon, ammo, bricks, cons, stam, down, hasCup: !!u[30],
             atkMove: ["P", "K", "F"].includes(u[31]) ? u[31] : null,
             fear: Math.max(0, Math.min(1, Number(u[32]) || 0)),
             anger: Math.max(0, Math.min(1, Number(u[33]) || 0)) };
  });
}
function viewProjectiles() {
  if (!game.snap || !game.snap.projectiles) return [];
  const span = Math.max(1, game.snapAt - game.snapPrevAt);
  const alpha = game.snapPrev ? clamp((performance.now() - game.snapAt) / span, 0, 1) : 1;
  const prev = new Map(((game.snapPrev && game.snapPrev.projectiles) || [])
    .map(p => [p[0], p]));
  return game.snap.projectiles.map(p => {
    const q = prev.get(p[0]);
    return { id: p[0], owner: p[1],
      x: q ? q[2] + (p[2] - q[2]) * alpha : p[2],
      y: q ? q[3] + (p[3] - q[3]) * alpha : p[3],
      h: q ? q[4] + (p[4] - q[4]) * alpha : p[4],
      target: p[5], kind: p[6],
      type: ["brick", "bullet", "explosive", "teargas"].includes(p[7]) ? p[7] : "brick",
      radius: Number(p[8]) || 0 };
  });
}
const ACTIONS = {
  idle: ["S"], walk: ["W"], fight: ["P", "K", "F"], dead: ["D"], down: ["D"],
  turret: ["F", "P", "S"],
  // canto: ação C, a primeira animação do conjunto de cada tipo
  // (C5 líder/hooligan/raver/biker, C3 rat/supporter, C4 bulch)
  chant: ["C"],
  // rave: animação X do raver (U002X4, 31 frames); C é reserva
  rave: ["X", "C"],
};
function unitFrame(u) {
  const A = SPR.anims[u.kind] || (u.kind === "innocent"||u.kind==="skin" ? SPR.anims.supporter : u.kind==="suit" ? (SPR.anims.suit||SPR.anims.owner) : null);
  if (!A) return null;
  let acts = ACTIONS[u.state] || ["S"];
  if (u.state === "walk" && u.run) acts = ["R", "W"];
  // 0.7.7: animação acompanha o golpe escolhido na simulação
  // (P soco, K chute, F arma — suit/chick só têm F, como no original)
  if ((u.state === "fight" || u.state === "turret") && u.atkMove)
    acts = [u.atkMove, ...acts.filter(a => a !== u.atkMove)];
  for (const act of acts) {
    for (const d of [u.dir, (u.dir + 1) % 8, (u.dir + 7) % 8, (u.dir + 2) % 8, (u.dir + 6) % 8,
                     (u.dir + 3) % 8, (u.dir + 5) % 8, (u.dir + 4) % 8]) {
      const list = A[act + d];
      if (list && list.length) {
        const i = act === "S" ? 0 : act === "D" ? Math.min(Math.floor(u.fr), list.length - 1)
          : Math.floor(u.fr) % list.length;
        return list[i]; // [frame, ox, oy]
      }
    }
  }
  const any = A.S4 || A.S0 || Object.values(A)[0];
  return any ? any[0] : null;
}

function playableBricks(map) {
  return (map && map.bricks ? map.bricks : []).filter(b => b.playable !== false);
}
/* 0.8.9 (Diego): logo da torcida maior sobre o bar dominado,
   flutuando suave (sobe/desce). Só apresentação local: o relógio
   é o do desenho (performance.now), sem tocar simulação/snapshot. */
const PUB_EMBLEM_SIZE = 56;
function drawPubEmblem(ownerId, dx, dy, alpha, now, phase) {
  const emblem = emblemOf(ownerId);
  const im = emblem !== null ? emblemImgs[emblem] : null;
  if (!im || !im.complete || !im.naturalWidth) return;
  const size = PUB_EMBLEM_SIZE;
  const t = now === undefined ? performance.now() : now;
  const bob = Math.sin(t / 520 + (phase || 0) * 1.7) * 5;
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  // sombra fica no prédio e encolhe quando a logo sobe
  const lift = (5 - bob) / 10; // 0 embaixo, 1 no topo da flutuação
  ctx.fillStyle = "rgba(0,0,0," + (0.38 - lift * 0.14).toFixed(3) + ")";
  ctx.beginPath();
  ctx.ellipse(dx, dy + 5, 20 - lift * 5, 6 - lift * 1.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, dx - size / 2, dy - size + 4 + bob, size, size);
  ctx.restore();
}

function drawTeamBadge(ownerId, sx, sy, text) {
  const emblem = emblemOf(ownerId);
  const shirt = shirtOf(ownerId);
  ctx.font = "bold 11px sans-serif";
  const tw = text ? ctx.measureText(text).width : 0;
  const w = 26 + (text ? tw + 8 : 0);
  ctx.fillStyle = "rgba(10,10,12,.78)";
  ctx.fillRect(sx - w / 2, sy - 13, w, 26);
  if (shirt !== null) {
    ctx.strokeStyle = SHIRTS[shirt].primary;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx - w / 2, sy - 13, w, 26);
  }
  const im = emblem !== null ? emblemImgs[emblem] : null;
  if (im && im.complete && im.naturalWidth)
    ctx.drawImage(im, sx - w / 2 + 2, sy - 11, 22, 22);
  if (text) {
    ctx.fillStyle = "#fff";
    ctx.textAlign = "left";
    ctx.fillText(text, sx - w / 2 + 27, sy + 4);
    ctx.textAlign = "center";
  }
}

/* Texto flutuante sobre o bar capturado: no pub da sua torcida convida
   a clicar para abrir o popup do menu; no pub rival mostra o nome da
   torcida dona. Só desenho no canvas — não bloqueia clique nenhum e
   não cobre o emblema na porta. Nome vindo de peer é texto não
   confiável: fillText é seguro e o tamanho exibido é limitado. */
function drawPubFloatLabel(idx, p, pub, now) {
  const ownerId = pub && pub[0];
  if (!ownerId || pub[3] === 0) return; // neutro ou sem acesso: sem texto
  if (game.pubPopup === idx) return; // menu já aberto neste pub
  if (game.hoverPub !== idx) return; // só no hover do mouse sobre o bar
  if (game.debugOpen || game.showCollision) return; // não poluir a edição
  const mine = ownerId === myId;
  let text = "Clique para abrir";
  if (!mine) {
    const owner = game.players.find(x => x.id === ownerId);
    text = String((owner && owner.team) || "").trim().slice(0, 18);
    if (!text) return;
  }
  const cam = game.cam;
  const cx = (p.bb[0] + p.bb[2]) / 2 - cam.x;
  if (cx < -90 || cx > W + 90) return; // fora da tela
  const bob = Math.sin(now / 450 + idx * 1.7) * 3; // flutuação suave
  const cy = Math.max(16, p.bb[1] - cam.y - 14 + bob);
  if (cy > H + 20) return;
  ctx.save();
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  const w = ctx.measureText(text).width + 18, h = 21;
  ctx.fillStyle = "rgba(10,10,12,.74)";
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  const shirt = shirtOf(ownerId);
  ctx.strokeStyle = mine ? "#ff9f43"
    : (shirt !== null && shirt !== undefined ? SHIRTS[shirt].primary : "#e4e6ea");
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
  ctx.fillStyle = mine ? "#ffd76a" : "#fff";
  ctx.fillText(text, cx, cy + 4.5);
  if (mine) {
    /* 0.8.5 (Diego: "a seta do bar está errado"): a ponta ia só até
       46 px do centro e 26 px abaixo do rótulo — apontava para o
       telhado/fachada, não para a entrada. Agora a seta vai do
       rótulo até a PORTA do bar (p.door), com a cabeça orientada
       na direção da porta. */
    const doorX = p.door ? p.door[0] - cam.x : cx;
    const doorY = p.door ? p.door[1] - cam.y : cy + 60;
    const bounce = Math.abs(Math.sin(now / 280 + idx * 1.7)) * 5;
    const tipX = doorX, tipY = doorY - 14 + bounce;
    const topY = cy + h / 2 + 3;
    const ang = Math.atan2(tipY - topY, tipX - cx);
    const hx = tipX - Math.cos(ang) * 12, hy = tipY - Math.sin(ang) * 12;
    ctx.strokeStyle = "#ffb25e"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, topY); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = "#ffb25e";
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(hx - Math.sin(ang) * 7, hy + Math.cos(ang) * 7);
    ctx.lineTo(hx + Math.sin(ang) * 7, hy - Math.cos(ang) * 7);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/* 0.8.9 (Diego): unidade do JOGADOR presa -> van mostra
   "destrua a van / para libertar unidade" (duas linhas). Sem
   unidade dele dentro, van sem rótulo (tela limpa). */
function myPrisonerInVan(vanIdx) {
  return viewUnits().some(u => u.owner === myId && u.insideVan === vanIdx);
}
/* 0.8.9 refeita (Diego, 21 dez 2026 19:41, print das duas vans):
   "o botão da van pode ser maior? faça com que o sprite inteiro
   seja um botão clicavel". Aviso maior (fonte 15, caixa 196x50,
   era 12/~140x34) e área clicável = retângulo INTEIRO do sprite
   (bb do prop / frame do atlas, 79x70) + o próprio aviso — antes
   era um círculo de raio 78 em volta da âncora (y*2), que deixava
   o topo e os cantos do sprite fora do clique. */
const VAN_LABEL_W = 196, VAN_LABEL_H = 50;
function vanSpriteRect(v) {
  if (!v || v[4]) return null; // quebrada: não é mais botão
  if (v[6] !== null && v[6] !== undefined && game.map) {
    const prop = game.map.props.find(q =>
      (q.t === "van" || q.t === "bus") && q.id === v[6]);
    if (prop && prop.bb) {
      const ox = v[0] - prop.ax, oy = v[1] - prop.ay;
      return [prop.bb[0] + ox, prop.bb[1] + oy,
              prop.bb[2] + ox, prop.bb[3] + oy];
    }
  }
  const vf = SPR.vanFrame, frame = vf && SPR.frames[vf[0]];
  if (frame) return [v[0] + vf[1], v[1] + vf[2],
                     v[0] + vf[1] + frame[2], v[1] + vf[2] + frame[3]];
  return [v[0] - 69, v[1] - 49, v[0] + 10, v[1] + 21]; // 79x70
}
function vanLabelRect(v, vi) {
  const r = vanSpriteRect(v);
  if (!r || !myPrisonerInVan(vi)) return null;
  const cx = (r[0] + r[2]) / 2;
  return [cx - VAN_LABEL_W / 2, r[1] - 4 - VAN_LABEL_H,
          cx + VAN_LABEL_W / 2, r[1] - 4];
}
/* van sob o ponto (sprite inteiro ou aviso); vans sobrepostas:
   vale a de centro mais perto do clique */
function vanAtPoint(wx, wy) {
  const list = game.snap && game.snap.vans ? game.snap.vans : [];
  let best = null, bd = Infinity;
  list.forEach((v, i) => {
    const r = vanSpriteRect(v);
    if (!r) return;
    const inSprite = wx >= r[0] - 4 && wx <= r[2] + 4 &&
                     wy >= r[1] - 4 && wy <= r[3] + 4;
    let hit = inSprite;
    if (!hit) { // aviso: só confere preso se o ponto cai na caixa
      const cx = (r[0] + r[2]) / 2;
      if (wx >= cx - VAN_LABEL_W / 2 && wx <= cx + VAN_LABEL_W / 2 &&
          wy >= r[1] - 4 - VAN_LABEL_H && wy <= r[1] - 4)
        hit = !!vanLabelRect(v, i);
    }
    if (!hit) return;
    const dd = Math.hypot((r[0] + r[2]) / 2 - wx, (r[1] + r[3]) / 2 - wy);
    if (dd < bd) { bd = dd; best = i; }
  });
  return best;
}
function drawVanRescueLabel(cx, topY) {
  const lines = ["destrua a van", "para libertar unidade"];
  ctx.save();
  ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center";
  const w = VAN_LABEL_W, h = VAN_LABEL_H, cy = topY - h / 2;
  ctx.fillStyle = "rgba(10,10,12,.82)";
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.strokeStyle = "#ff9f43"; ctx.lineWidth = 2;
  ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
  ctx.fillStyle = "#ffd76a";
  ctx.fillText(lines[0], cx, cy - 3);
  ctx.fillText(lines[1], cx, cy + 17);
  ctx.restore();
}
/* 0.8.9 (Diego): área de vitória com seta apontando "vitória",
   igual à seta dos bares (rótulo flutuante + seta laranja
   quicando até o centro da área). Sem quadrado desenhado. */
function drawVictoryArrow(now) {
  const obj = game.map && game.map.objective;
  if (!obj || (obj.type !== "area" && obj.type !== "busarea")) return;
  const center = obj.center || (obj.bbox
    ? [(obj.bbox[0] + obj.bbox[2]) / 2, (obj.bbox[1] + obj.bbox[3]) / 2]
    : null);
  if (!center) return;
  const cam = game.cam;
  const tipX = center[0] - cam.x, tipY0 = center[1] - cam.y;
  if (tipX < -90 || tipX > W + 90 || tipY0 < -40 || tipY0 > H + 120) return;
  const bob = Math.sin(now / 450) * 3;
  const cy = Math.max(16, tipY0 - 74 + bob);
  ctx.save();
  ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center";
  const text = "vitória";
  const w = ctx.measureText(text).width + 18, h = 21;
  ctx.fillStyle = "rgba(10,10,12,.74)";
  ctx.fillRect(tipX - w / 2, cy - h / 2, w, h);
  ctx.strokeStyle = "#ff9f43"; ctx.lineWidth = 1.5;
  ctx.strokeRect(tipX - w / 2, cy - h / 2, w, h);
  ctx.fillStyle = "#ffd76a";
  ctx.fillText(text, tipX, cy + 4.5);
  const bounce = Math.abs(Math.sin(now / 280)) * 5;
  const tipY = tipY0 - 10 + bounce;
  const topY = cy + h / 2 + 3;
  ctx.strokeStyle = "#ffb25e"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(tipX, topY); ctx.lineTo(tipX, tipY - 12); ctx.stroke();
  ctx.fillStyle = "#ffb25e";
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - 7, tipY - 12);
  ctx.lineTo(tipX + 7, tipY - 12);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* render */
const MINI = { w: 168, h: 0 };
/* Barra de vida do prédio atacado (Hp 1.0 original = 100 aqui):
   aparece quando a loja/loja de armas já tomou dano, até quebrar. */
function drawBuildingHpBar(cx, topY, hp, maxHp) {
  const frac = Math.max(0, Math.min(1, hp / (maxHp || 100)));
  ctx.fillStyle = "rgba(0,0,0,.68)";
  ctx.fillRect(cx - 29, topY - 5, 58, 8);
  ctx.fillStyle = frac > 0.5 ? "#58b368" : frac > 0.25 ? "#ffb25e" : "#ff3838";
  ctx.fillRect(cx - 27, topY - 3, 54 * frac, 4);
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 1;
  ctx.strokeRect(cx - 29, topY - 5, 58, 8);
}
/* Ponte do trem da fase 1 (Diego 0.8.1): o deck/trilho é tile do fundo,
   então quem atravessa EMBAIXO da ponte era desenhado SOBRE o trilho.
   Critério: pés dentro do polígono da via elevada (o mesmo polígono de
   colisão do build, TILE_STRUCTURE_POLYGONS st1) = embaixo da ponte —
   o deck volta por cima do sprite com alfa 0,65 (atrás da estrutura,
   mas legível, sem sumir). Fora do polígono (sobre/ao lado da ponte)
   o sprite fica na frente, como antes. */
/* 0.8.5 (Diego, zigzag): unidade TRANSPARENTE ao cruzar por baixo
   da ponte. 0.8.8 (Diego, print dos policiais transparentes no
   asfalto cinza): a faixa 0.8.7 (y=-0,5x+1510..1700) estava
   deslocada para noroeste e larga demais — cobria calçada/canal
   ao lado da ponte. A ponte é só a área MARROM (deck/trilhos):
   medido no mapa st1, borda NW do marrom y=-0,5x+1635 e borda
   SE (marrom/cano) y=-0,5x+1735. Só dentro do marrom a unidade
   fica transparente; asfalto/calçada dos dois lados, sólida. */
const BRIDGE_DECK_POLYGONS = {
  st1: [[710, 1280], [2560, 355], [2560, 455], [910, 1280]],
};
/* 0.8.9 (Diego, 21 dez 2026 18:52, print da fase 2): os 5 prédios
   marcados "casa/loja sem acesso" (ids 169, 170, 158, 161, 6) viraram
   acessíveis — pegada liberada nas colisões embutidas da st2 — e a
   unidade fica transparente ao cruzar a pegada, igual à ponte. */
const TRANSPARENT_ZONE_POLYGONS = {
  st2: [
    [[150, 746], [232, 706], [192, 686], [110, 726]],
    [[230, 705], [311, 665], [271, 645], [190, 685]],
    [[770, 706], [850, 746], [890, 726], [810, 686]],
    [[850, 746], [930, 786], [970, 766], [890, 726]],
    [[1191, 567], [1290, 607], [1330, 587], [1231, 547]],
  ],
};
const BRIDGE_UNIT_ALPHA = 0.45;
function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) &&
        px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function underBridgeDeck(map, x, y) {
  const poly = map && BRIDGE_DECK_POLYGONS[map.id];
  if (poly && pointInPolygon(x, y, poly)) return true;
  const zones = map && TRANSPARENT_ZONE_POLYGONS[map.id];
  return !!zones && zones.some(z => pointInPolygon(x, y, z));
}
/* Posição da caixa de notificações (feed): vertical no topo centrada
   (0.8.1, sem cobrir os botões touch de baixo); horizontal à direita
   no meio da tela, como antes. */
function feedBoxPosition(boxW, boxH) {
  if (isVerticalLayout())
    return { boxX: Math.max(8, (W - boxW) / 2), boxY: 8 };
  return { boxX: W - boxW - 8, boxY: Math.max(8, H / 2 - boxH / 2) };
}
function draw() {
  const map = game.map;
  if (!map) return;
  const cam = game.cam;
  ctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
  ctx.imageSmoothingEnabled = false; // sprites 1:1, sem borrar no DPR
  ctx.fillStyle = "#101216"; ctx.fillRect(0, 0, W, H);
  const bg = mapImg(map);
  if (bg.complete && bg.naturalWidth) {
    // recorte preso ao mapa: vista maior que o mapa não estica o fundo
    const sw = Math.min(W, map.map_px[0] - cam.x);
    const sh = Math.min(H, map.map_px[1] - cam.y);
    if (sw > 0 && sh > 0)
      ctx.drawImage(bg, cam.x, cam.y, sw, sh, 0, 0, sw, sh);
  }
  /* 0.8.7 (Diego): área de vitória sem desenho na tela — a mecânica
     (objective.cells/bbox na simulação) continua valendo igual. */
  // overlay de conferência (tecla C ou depurador F2 aberto): vermelho =
  // ponto bloqueado no teste diagonal atual (0.7.5, amostrado a cada
  // 5 px — a fronteira aparece diagonal, não em escada de células);
  // ciano = polígonos da pegada; amarelo = grade/muro/mureta.
  if (game.showCollision || game.debugOpen) {
    // anfitrião usa o nav da simulação; convidado monta um local (cache)
    let nav = host && host.game && host.game.nav;
    if (!nav) {
      const key = map.id + ":" + game.debugLines.length;
      if (!game._navCache || game._navCache.key !== key)
        game._navCache = { key, nav: SIM.makeNav(map, game.debugLines) };
      nav = game._navCache.nav;
    }
    ctx.fillStyle = "rgba(255,40,40,.34)";
    for (let y = Math.floor(cam.y / 5) * 5; y < cam.y + H; y += 5)
      for (let x = Math.floor(cam.x / 5) * 5; x < cam.x + W; x += 5)
        if (!nav.walkableAt(x + 2, y + 2))
          ctx.fillRect(x - cam.x, y - cam.y, 5, 5);
    ctx.strokeStyle = "rgba(0,255,255,.85)"; ctx.lineWidth = 1.5;
    for (const poly of SIM.collPolys(map)) {
      ctx.beginPath();
      poly.forEach(([px, py], i) => i
        ? ctx.lineTo(px - cam.x, py - cam.y)
        : ctx.moveTo(px - cam.x, py - cam.y));
      ctx.closePath(); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,220,0,.9)"; ctx.lineWidth = 2;
    for (const [ax, ay, bx, by] of SIM.fenceSegs(map)) {
      ctx.beginPath();
      ctx.moveTo(ax - cam.x, ay - cam.y);
      ctx.lineTo(bx - cam.x, by - cam.y);
      ctx.stroke();
    }
  }
  // linhas do depurador + prévia da linha sendo desenhada
  if (game.debugOpen) {
    const drawLine = (line, draft) => {
      const pts = line.points.slice();
      if (draft && game.mouse.in)
        pts.push([game.mouse.x + cam.x, game.mouse.y + cam.y]);
      // quadrados que a linha define (prévia mais forte que o overlay)
      ctx.fillStyle = line.mode === "free"
        ? "rgba(60,255,120,.55)" : "rgba(255,30,30,.62)";
      for (const idx of SIM.rasterizeDebugLine(
          { mode: line.mode, width: line.width, points: pts },
          map.grid.w, map.grid.h)) {
        const gx = idx % map.grid.w, gy = (idx / map.grid.w) | 0;
        if (gx * 20 + 20 < cam.x || gx * 20 > cam.x + W ||
            gy * 10 + 10 < cam.y || gy * 10 > cam.y + H) continue;
        ctx.fillRect(gx * 20 - cam.x, gy * 10 - cam.y, 20, 10);
      }
      ctx.strokeStyle = line.mode === "free" ? "#3cff78" : "#ff3838";
      ctx.lineWidth = draft ? 2.5 : 2;
      ctx.setLineDash(draft ? [7, 4] : []);
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x - cam.x, y - cam.y);
        else ctx.lineTo(x - cam.x, y - cam.y);
      });
      if (pts.length === 1) ctx.lineTo(pts[0][0] - cam.x + 1, pts[0][1] - cam.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#fff";
      for (const [x, y] of line.points)
        ctx.fillRect(x - cam.x - 2, y - cam.y - 2, 4, 4);
    };
    for (const line of game.debugLines) drawLine(line, false);
    if (game.debugDraft) drawLine(game.debugDraft, true);
  }

  const units = viewUnits();
  const snap = game.snap;
  // canto: centroide/pan/volume seguem a câmera a cada quadro
  if (snap && !snap.over) {
    sfx.updateChant(units, camCenter());
    sfx.updateRave(units, camCenter());
  }
  // área das pilhas de tijolos: hover, pilha ocupada ou dos selecionados
  if (map.bricks) {
    const selectedPiles = new Set(units
      .filter(u => game.sel.has(u.id) && u.turret !== null).map(u => u.turret));
    playableBricks(map).forEach((b, i) => {
      const occupant = snap && snap.bricks ? snap.bricks[i] : null;
      if (game.hoverBrick !== i && !occupant && !selectedPiles.has(i) &&
          !(game.debugOpen && game.debugLayers.bricks)) return;
      const bx = b.x - cam.x, by = b.y - cam.y, r = SIM.BRICK_COLLECT_RADIUS; // círculo só nos tijolos (Diego)
      if (bx < -r || bx > W + r || by < -r || by > H + r) return;
      const shirt = occupant ? shirtOf(occupant) : null;
      ctx.save();
      ctx.strokeStyle = shirt !== null && shirt !== undefined
        ? SHIRTS[shirt].primary : "#ffd76a";
      ctx.fillStyle = "rgba(255,215,106,.10)";
      ctx.lineWidth = game.hoverBrick === i ? 2 : 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.ellipse(bx, by + 2, r, r / 2, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
      ctx.fillStyle = "rgba(0,0,0,.55)";
      const label = occupant ? "🧱 torre · pedra aqui" : "🧱 pegue a pedra aqui";
      ctx.fillRect(bx - 62, by - r / 2 - 20, 124, 15);
      ctx.fillStyle = "#fff"; ctx.fillText(label, bx, by - r / 2 - 9);
      ctx.restore();
    });
  }
  // itens ordenados por Y: props runtime + unidades (prédios cobrem quem está atrás)
  const items = [];
  let pubIdx = -1, shopIdx = -1, weaponIdx = -1;
  for (const p of map.props) {
    if (p.t === "pub") pubIdx++;
    if (isShopProp(p)) shopIdx++;
    if (p.t === "weapon") weaponIdx++;
    if (p.bb[2] < cam.x || p.bb[0] > cam.x + W || p.bb[3] < cam.y || p.bb[1] > cam.y + H) continue;
    items.push({ y: p.ay, prop: p, pub: p.t === "pub" ? pubIdx : -1,
      shop: isShopProp(p) ? shopIdx : -1,
      weapon: p.t === "weapon" ? weaponIdx : -1 });
  }
  for (const u of units) {
    if (u.insideShop !== null || u.insideWeapon !== null || u.insideLootWeapon !== null || u.insidePub !== null || u.insideCar !== null || u.insideService !== null || u.insideVan !== null) continue;
    items.push({ y: u.y, unit: u });
  }
  items.sort((a, b) => a.y - b.y);
  const pubLabels = []; // textos flutuantes, desenhados por cima de tudo

  for (const it of items) {
    if (it.prop) {
      const p = it.prop;
      let layers = p.L;
      if (p.S && snap) {
        let st = 0;
        if (it.shop >= 0) {
          const s = snap.shops[it.shop];
          st = s[1] ? (s[2] > 0 ? 2 : 3) : (s[0] < 100 ? 1 : 0);
        } else if (it.pub >= 0) {
          // 0.8.8 (Diego): bar tem tileset de quebrado igual às lojas
          // (p.S A/B/C/D exportado), mas só a loja trocava de estado —
          // pub quebrado/saqueado/em construção desenhava intacto.
          // Snapshot pub: [9]=hp, [10]=broken, [11]=state, [4]=money.
          const s = snap.pubs[it.pub] || [];
          st = s[10] ? ((Number(s[4]) || 0) > 0 && s[11] === "opened" ? 2 : 3)
                     : ((Number(s[9]) || 100) < 100 ? 1 : 0);
        } else if (it.weapon >= 0) {
          const s = (snap.weaponShops || [])[it.weapon] || [];
          st = s[4] ? ((Number(s[5]) || 0) > 0 && s[11] === "opened" ? 2 : 3)
                    : ((Number(s[3]) || 100) < 100 ? 1 : 0);
        }
        layers = [p.S[st]].concat(p.L.slice(1));
      }
      let ox = 0, oy = 0, dynLabel = null;
      if ((p.t === "car" || p.t === "push" || p.t === "bus" || p.t === "van") && snap) {
        const list = p.t === "car" ? snap.cars : p.t === "push" ? snap.pushes
          : p.t === "van" ? (snap.vans || []).filter(v => v[6] !== null && v[6] !== undefined)
          : snap.buses;
        const idx = map.props.filter(q => q.t === p.t).indexOf(p);
        const d = list && list[idx];
        if (d) {
          ox = d[0] - p.ax; oy = d[1] - p.ay;
          if (p.t === "car" && p.D) {
            // 0.8.2 (Diego): Manta com as 8 direcoes originais
            // (V022S0..S7; quebrado V022T0..T7) conforme a direcao
            // do movimento vinda no snapshot (d[2]=dir, d[4]=hp)
            const cdir = ((d[2] | 0) % 8 + 8) % 8;
            layers = [(d[4] <= 0 && p.DT ? p.DT : p.D)[cdir]];
          }
          if (p.t === "car") dynLabel = "🚗" + (d[5] ? " ×" + d[5] : "") +
            (game.selCar === idx ? " · direito dirige · E sai" : "");
          /* 0.8.7 (Diego): sem rótulo "bulch empurra" sobre o container */
          // 0.8.9 (Diego): van sem rótulo de presos/vida (tela
          // limpa); só "destrua a van / para libertar unidade"
          // quando há unidade do jogador presa nela
          if (p.t === "bus" || p.t === "van") {
            const vi = (snap.vans || []).findIndex(q => q[6] === p.id);
            const v = vi >= 0 ? snap.vans[vi] : null;
            if (v && !v[4] && myPrisonerInVan(vi)) dynLabel = "vanRescue";
          }
          // van quebrada: sprite destruído original V020T (Diego)
          const brokenVan = p.t === "van" ? d[4]
            : p.t === "bus" ? ((snap.vans || []).find(q => q[6] === p.id) || [])[4]
            : false;
          if (brokenVan && p.DT) layers = p.DT;
        }
      }
      for (const [f, lx, ly] of layers) blitFrame(ctx, f, p.ax + ox + lx - cam.x, p.ay + oy + ly - cam.y, null, null);
      if (dynLabel === "vanRescue") {
        drawVanRescueLabel((p.bb[0] + p.bb[2]) / 2 + ox - cam.x,
                           p.bb[1] + oy - cam.y - 4);
      } else if (dynLabel) {
        ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        const lx2 = p.ax + ox - cam.x, ly2 = p.bb[1] + oy - cam.y - 6;
        ctx.fillStyle = "rgba(0,0,0,.6)";
        ctx.fillRect(lx2 - 52, ly2 - 12, 104, 15);
        ctx.fillStyle = "#fff"; ctx.fillText(dynLabel, lx2, ly2);
      }
      if (it.pub >= 0 && snap) {
        const pub = snap.pubs[it.pub];
        if (pub) pubLabels.push({ idx: it.pub, p, pub });
        const dx = p.door[0] - cam.x, dy = p.door[1] - cam.y;
        // emblema em cima do prédio, na fachada superior (Diego)
        const ex = (p.bb[0] + p.bb[2]) / 2 - cam.x;
        const ey = p.bb[1] - cam.y + Math.min(64, (p.bb[3] - p.bb[1]) * 0.32);
        if (pub[0]) drawPubEmblem(pub[0], ex, ey + 34, undefined, performance.now(), it.pub);
        else if (pub[2] > 0 && pub[1])
          drawPubEmblem(pub[1], ex, ey + 34, 0.35 + 0.65 * Math.min(1, pub[2]), performance.now(), it.pub);
        if (pub[2] > 0 && pub[1]) {
          ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(dx - 18, dy - 42, 36, 6);
          ctx.fillStyle = SHIRTS[shirtOf(pub[1])].primary;
          ctx.fillRect(dx - 17, dy - 41, 34 * pub[2], 4);
        }
        if (game.selPub === it.pub) {
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.ellipse(dx, dy + 3, 20, 8, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      if (it.shop >= 0 && snap) {
        const shop = snap.shops[it.shop];
        if (shop && shop[0] < 100)
          drawBuildingHpBar((p.bb[0] + p.bb[2]) / 2 - cam.x,
            p.bb[1] - cam.y - 8, shop[0], 100);
        if (shop && shop[3] && shop[4] > 0) {
          const bx = (p.base[0] + p.base[2]) / 2 - cam.x;
          const by = p.bb[1] - cam.y - 18;
          drawTeamBadge(shop[3], bx, by, "×" + shop[4] + "  €" + shop[2]);
          const total = shop[5] || 300;
          ctx.fillStyle = "rgba(0,0,0,.6)";
          ctx.fillRect(bx - 30, by + 16, 60, 5);
          ctx.fillStyle = "#ffd76a";
          ctx.fillRect(bx - 29, by + 17, 58 * Math.max(0, shop[2]) / total, 3);
        }
      }
      if (it.shop >= 0 && game.selShop === it.shop) {
        ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 1.5;
        ctx.strokeRect(p.base[0] - cam.x, p.base[1] - cam.y,
          p.base[2] - p.base[0], p.base[3] - p.base[1]);
      }
      if (it.weapon >= 0 && p.access !== false) {
        const dx = p.door[0] - cam.x, dy = p.door[1] - cam.y;
        const ws = snap && snap.weaponShops ? snap.weaponShops[it.weapon] : null;
        if (ws && Number(ws[3]) < 100)
          drawBuildingHpBar((p.bb[0] + p.bb[2]) / 2 - cam.x,
            p.bb[1] - cam.y - 8, Number(ws[3]) || 0, 100);
        const inside = ws ? Number(ws[1]) || 0 : 0;
        const lootInside = ws ? Number(ws[8]) || 0 : 0;
        ctx.font = "13px sans-serif"; ctx.textAlign = "center";
        ctx.fillStyle = "rgba(10,10,12,.72)";
        ctx.beginPath(); ctx.ellipse(dx, dy - 8, inside || lootInside ? 22 : 13, 11, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ws && ws[10] ? "#ff3838" : "#ff9f43";
        ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.fillText(lootInside ? "€×" + lootInside + " €" + (Number(ws[5]) || 0)
          : inside ? "🔫×" + inside : "🔫", dx, dy - 3);
        if (game.hoverWeapon === it.weapon && game.weaponPopup !== it.weapon &&
            !game.debugOpen && !game.showCollision) {
          const label = ws && ws[4] ? "Clique para abrir · saqueável"
            : "Clique para abrir";
          const cx = (p.bb[0] + p.bb[2]) / 2 - cam.x;
          const bob = Math.sin(performance.now() / 450 + it.weapon) * 3;
          const cy = Math.max(16, p.bb[1] - cam.y - 14 + bob);
          ctx.font = "bold 12px sans-serif";
          const w = ctx.measureText(label).width + 16;
          ctx.fillStyle = "rgba(10,10,12,.74)";
          ctx.fillRect(cx - w / 2, cy - 10, w, 20);
          ctx.strokeStyle = "#ff9f43"; ctx.strokeRect(cx - w / 2, cy - 10, w, 20);
          ctx.fillStyle = "#ffd76a"; ctx.fillText(label, cx, cy + 4);
          const bounce = Math.abs(Math.sin(performance.now() / 280)) * 5;
          const tipY = Math.min(dy - 16, cy + 36) + bounce;
          ctx.strokeStyle = "#ffb25e"; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(cx, cy + 12 + bounce);
          ctx.lineTo(cx, tipY - 9); ctx.stroke();
          ctx.fillStyle = "#ffb25e";
          ctx.beginPath(); ctx.moveTo(cx, tipY);
          ctx.lineTo(cx - 7, tipY - 11); ctx.lineTo(cx + 7, tipY - 11);
          ctx.closePath(); ctx.fill();
        }
        if (game.selWeapon === it.weapon && p.base) {
          ctx.strokeStyle = "#ff9f43"; ctx.lineWidth = 1.5;
          ctx.strokeRect(p.base[0] - cam.x, p.base[1] - cam.y,
            p.base[2] - p.base[0], p.base[3] - p.base[1]);
        }
      }
    } else {
      const u = it.unit;
      const sx = u.x - cam.x, sy = u.y - cam.y;
      if (sx < -30 || sx > W + 30 || sy < -50 || sy > H + 20) continue;
      const shirt = shirtOf(u.owner);
      if (!u.dead && u.owner !== "police" && shirt !== null) {
        ctx.fillStyle = SHIRTS[shirt].primary;
        ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.ellipse(sx, sy + 2, 8, 3.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (game.sel.has(u.id) && !u.dead) {
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(sx, sy + 2, 11, 5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      const f = unitFrame(u);
      if (f) {
        // 0.8.5: dentro da faixa da ponte o sprite fica transparente
        const inBridge = underBridgeDeck(map, u.x, u.y);
        if (inBridge) ctx.globalAlpha = BRIDGE_UNIT_ALPHA;
        blitFrame(ctx, f[0], sx + f[1], sy + f[2], u.kind === "innocent" ? "supporter" : u.kind, u.owner === "innocent" ? null : shirt);
        if (inBridge) ctx.globalAlpha = 1;
      }
      if (f && underBridgeDeck(map, u.x, u.y) &&
          bg.complete && bg.naturalWidth) {
        // embaixo da ponte: trilho/estrutura por cima do sprite (alfa
        // 0,65 — atrás, mas legível); ícones/barras abaixo seguem na frente
        ctx.save();
        ctx.beginPath(); ctx.rect(sx - 17, sy - 47, 34, 52); ctx.clip();
        ctx.globalAlpha = 0.65;
        ctx.drawImage(bg, cam.x + sx - 17, cam.y + sy - 47, 34, 52,
                      sx - 17, sy - 47, 34, 52);
        ctx.restore();
      }
      if (!u.dead && u.owner === "shopowner") {
        ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,.65)";
        ctx.fillRect(sx - 34, sy - 54, 68, 15);
        ctx.fillStyle = "#ff8a8a";
        ctx.fillText("🔫 dono", sx, sy - 43);
      }
      if (!u.dead && (u.bricks || 0) > 0) {
        // símbolozinho da pedra na mão sobre a cabeça (Diego): desenho
        // original do manual; some ao arremessar, volta ao coletar
        const bob = Math.sin(performance.now() / 300 + u.id) * 1.2;
        ctx.fillStyle = "rgba(0,0,0,.55)";
        ctx.beginPath(); ctx.ellipse(sx + 11, sy - 42 + bob, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
        if (brickIconImg.complete && brickIconImg.naturalWidth) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(brickIconImg, sx + 11 - 7, sy - 42 + bob - 7, 14, 14);
          ctx.imageSmoothingEnabled = true;
        } else {
          ctx.font = "12px sans-serif"; ctx.textAlign = "center";
          ctx.fillText("🧱", sx + 11, sy - 38 + bob);
        }
      }
      if (!u.dead && u.hasCup) {
        // emoticon CUP original sobre a cabeça (manual)
        const bob = Math.sin(performance.now() / 300 + u.id) * 1.5;
        if (cupIconImg.complete && cupIconImg.naturalWidth) {
          const w = 18, h = Math.min(30, w * cupIconImg.naturalHeight / cupIconImg.naturalWidth);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(cupIconImg, sx - w / 2, sy - 62 + bob, w, h);
          ctx.imageSmoothingEnabled = true;
        } else { ctx.font = "16px sans-serif"; ctx.textAlign = "center";
          ctx.fillText("🏆", sx, sy - 48 + bob); }
      }
      if (!u.dead && u.weapon > 0) {
        ctx.fillStyle = "#ffd76a";
        for (let i = 0; i < u.weapon; i++) {
          ctx.beginPath();
          ctx.arc(sx - 8 + i * 8, sy - 42, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (!u.dead && (u.beer || 0) >= 0.5) {
        // Bêbado: emoticon DRUNK ORIGINAL (drunkicn0002-0010, fumacinha
        // amarelo/branco) em 3 frames alternando, ícone de ~15px sobre a
        // cabeça — decisão de Diego; sem animação corporal nos U0xx.
        const frames = [1, 4, 7]; // drunk-3, drunk-6, drunk-9
        const step = Math.floor(performance.now() / 280 + u.id) % 3;
        const img = drunkImgs[frames[step]];
        const bob = Math.sin(performance.now() / 320 + u.id) * 1.5;
        if (img && img.complete && img.naturalWidth) {
          const w = 15;
          const h = Math.min(20, w * img.naturalHeight / img.naturalWidth);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, sx + 6 - w / 2, sy - 50 + bob, w, h);
          ctx.imageSmoothingEnabled = true;
        } else {
          // fallback desenhado: fumacinha amarelo/branco em 3 frames
          ctx.save();
          for (let i = 0; i < 3; i++) {
            const yy = sy - 44 - i * 4 + bob - step;
            ctx.fillStyle = i % 2 ? "rgba(255,255,240,.85)"
              : "rgba(255,214,64,.8)";
            ctx.beginPath();
            ctx.arc(sx + 6 + (i - 1) * 2 + step - 1, yy, 3.2 - i * .6,
              0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      if (!u.dead && u.hp < 100) {
        ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(sx - 9, sy - 36, 18, 3.5);
        ctx.fillStyle = u.hp > 45 ? "#58b368" : "#d9534f";
        ctx.fillRect(sx - 8.5, sy - 35.5, 17 * u.hp / 100, 2.5);
      }
      if (!u.dead && (u.cons < 100 || u.down)) { // consciência (azul)
        ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(sx - 9, sy - 32, 18, 3.5);
        ctx.fillStyle = "#4da3ff";
        ctx.fillRect(sx - 8.5, sy - 31.5, 17 * (u.cons || 0) / 100, 2.5);
      }
      if (u.down) { ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        ctx.fillStyle = "#cfe6ff"; ctx.fillText("💤", sx, sy - 40); }
    }
  }

  // taça no chão (Hold The Cup): meio do nível até alguém pegar
  if (snap && snap.cup && (snap.cup[2] === null || snap.cup[2] === undefined)) {
    const gx = snap.cup[0] - cam.x, gy = snap.cup[1] - cam.y;
    if (gx > -60 && gx < W + 60 && gy > -60 && gy < H + 60) {
      const pulse = 1 + Math.sin(performance.now() / 280) * 0.12;
      ctx.strokeStyle = "rgba(255,215,106,.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(gx, gy + 2, 20 * pulse, 10 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
      if (cupIconImg.complete && cupIconImg.naturalWidth) {
        const w = 24, h = Math.min(40, w * cupIconImg.naturalHeight / cupIconImg.naturalWidth);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(cupIconImg, gx - w / 2, gy - h + 4, w, h);
        ctx.imageSmoothingEnabled = true;
      } else { ctx.font = "22px sans-serif"; ctx.textAlign = "center";
        ctx.fillText("🏆", gx, gy); }
      ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
      ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(gx - 34, gy + 8, 68, 15);
      ctx.fillStyle = "#ffd76a"; ctx.fillText("🏆 a taça", gx, gy + 19);
    }
  }
  // van-prisão do spawn da polícia (sem prop no mapa): sprite MEbus
  // original do atlas (SPR.vanFrame) + presos/vida; direito nela quebra
  if (snap && snap.vans) {
    snap.vans.forEach((v, vi) => {
      if (v[6] !== null && v[6] !== undefined) return; // prop já desenhado
      const vx = v[0] - cam.x, vy = v[1] - cam.y;
      if (vx < -90 || vx > W + 90 || vy < -90 || vy > H + 40) return;
      const vf = v[4] && SPR.vanFrameBroken ? SPR.vanFrameBroken : SPR.vanFrame;
      if (vf) blitFrame(ctx, vf[0], vx + vf[1], vy + vf[2], null, null);
      else { ctx.fillStyle = "#dfe6ee"; ctx.fillRect(vx - 34, vy - 26, 68, 26);
        ctx.fillStyle = "#2456a6"; ctx.fillRect(vx - 34, vy - 16, 68, 7); }
      // 0.8.9: só o rótulo de resgate, e só com unidade minha presa;
      // centrado no sprite, barra de vida acima dele quando aparece
      const vRect = vanSpriteRect(v);
      const vCx = vRect ? (vRect[0] + vRect[2]) / 2 - cam.x : vx;
      const vTop = vRect ? vRect[1] - cam.y : vy - 49;
      const showRescue = !v[4] && myPrisonerInVan(vi);
      if (showRescue) drawVanRescueLabel(vCx, vTop - 4);
      if (!v[4] && v[2] < v[3])
        drawBuildingHpBar(vCx, showRescue ? vTop - 4 - VAN_LABEL_H - 8
                                          : vTop - 8, v[2], v[3]);
    });
  }
  // nuvens de gás lacrimogêneo do riot: fumaça de partículas
  // (0.8.2, Diego achou o círculo chapado feio; sugeriu partículas
  // do emoji 🌫️ a 50% ou fumaça simulada — partículas desenhadas
  // ficam melhores e leves). Partículas suaves brancas/cinza claro
  // nascendo, expandindo e dissipando dentro da área, sem borda
  // dura. Apresentação local: fase pelo relógio visual e semente
  // pela posição da nuvem — simulação/determinismo intactos.
  if (snap && snap.gas) {
    const gasNow = performance.now() / 1000;
    for (const g of snap.gas) {
      const gx = g[0] - cam.x, gy = g[1] - cam.y, gr = g[2];
      if (gx < -gr * 1.6 || gx > W + gr * 1.6 || gy < -gr || gy > H + gr) continue;
      const seed = Math.abs(Math.sin(g[0] * 12.9898 + g[1] * 78.233) * 43758.5453) % 1;
      ctx.save();
      for (let i = 0; i < 26; i++) {
        const h1 = Math.abs(Math.sin(seed * 91.7 + i * 12.9898) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(seed * 47.3 + i * 78.233) * 12543.123) % 1;
        const h3 = Math.abs(Math.sin(seed * 23.9 + i * 39.425) * 9876.543) % 1;
        const life = (gasNow * (0.14 + h3 * 0.1) + h1) % 1; // nasce->dissipa
        const ang = h2 * Math.PI * 2 + life * 0.7;
        const dist = Math.sqrt(h1) * gr * (0.35 + 0.65 * life);
        const px = gx + Math.cos(ang) * dist;
        const py = gy + Math.sin(ang) * dist / 2 - life * 14;
        const pr = (7 + h3 * 13) * (0.5 + life * 1.1);
        const fade = Math.sin(life * Math.PI); // entra e sai suave
        for (const [scale, alpha] of [[1, 0.10], [0.68, 0.16], [0.4, 0.24]]) {
          ctx.fillStyle = "rgba(245,248,250," + (alpha * fade * 0.5 / 0.24 * 0.48).toFixed(3) + ")";
          ctx.beginPath();
          ctx.ellipse(px, py, pr * scale, pr * scale / 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
  // texto flutuante sobre os bares capturados (acima de prédios/unidades)
  const labelNow = performance.now();
  for (const l of pubLabels) drawPubFloatLabel(l.idx, l.p, l.pub, labelNow);

  // overlay C / depurador: lojas e bares (camadas) e sem acesso marcado
  if (game.showCollision || game.debugOpen) {
    ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
    for (const p of map.props) {
      if ((!isShopProp(p) && p.t !== "pub" && p.t !== "weapon") || !p.base) continue;
      if (game.debugOpen && !game.showCollision) {
        if (isShopProp(p) && !game.debugLayers.shops) continue;
        if (p.t === "pub" && !game.debugLayers.bars) continue;
        if (p.t === "weapon" && !game.debugLayers.weapons) continue;
        if (p.access !== false) {
          // camada ligada: contorno discreto + porta das acessíveis
          const bx0 = p.base[0] - cam.x, by0 = p.base[1] - cam.y;
          const bx1 = p.base[2] - cam.x, by1 = p.base[3] - cam.y;
          if (bx1 < 0 || bx0 > W || by1 < 0 || by0 > H) continue;
          ctx.strokeStyle = p.t === "pub" ? "rgba(88,179,104,.9)"
            : p.t === "weapon" ? "rgba(255,159,67,.95)"
            : "rgba(255,215,106,.9)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
          ctx.fillStyle = "#fff";
          ctx.fillRect(p.door[0] - cam.x - 2, p.door[1] - cam.y - 2, 4, 4);
          continue;
        }
      }
      if (p.access !== false) continue;
      const bx0 = p.base[0] - cam.x, by0 = p.base[1] - cam.y;
      const bx1 = p.base[2] - cam.x, by1 = p.base[3] - cam.y;
      if (bx1 < 0 || bx0 > W || by1 < 0 || by0 > H) continue;
      ctx.strokeStyle = "#ff2fd6"; ctx.lineWidth = 2;
      ctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
      ctx.beginPath();
      ctx.moveTo(bx0, by0); ctx.lineTo(bx1, by1);
      ctx.moveTo(bx0, by1); ctx.lineTo(bx1, by0);
      ctx.stroke();
      ctx.fillStyle = "rgba(0,0,0,.65)";
      ctx.fillRect((bx0 + bx1) / 2 - 42, by0 - 18, 84, 15);
      ctx.fillStyle = "#ff9df0";
      ctx.fillText((p.t === "pub" ? "pub" : p.t === "weapon" ? "armas"
        : buildingLabel(p).toLowerCase()) + " sem acesso",
        (bx0 + bx1) / 2, by0 - 7);
    }
  }
  // projéteis: tijolo/explosivo em arco, bala rápida e reta
  for (const pr of viewProjectiles()) {
    const px = pr.x - cam.x, py = pr.y - cam.y;
    if (pr.type === "bullet") {
      ctx.fillStyle = "#ffe28a";
      ctx.beginPath(); ctx.ellipse(px, py, 4, 2, 0, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.beginPath(); ctx.ellipse(px, py + 26, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(px, py - pr.h);
    ctx.rotate((pr.id % 7) * 0.6 + pr.h * 0.04);
    if (pr.type === "teargas") {
      ctx.fillStyle = "#f2f2f2";
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(220,220,220,.8)";
      ctx.beginPath(); ctx.arc(5, -4, 3.5, 0, Math.PI * 2); ctx.fill();
    } else if (pr.type === "explosive") {
      ctx.fillStyle = "#2e7d32";
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffb74d";
      ctx.fillRect(4, -7, 3, 5); // pavio aceso
    } else {
      ctx.fillStyle = "#b5522f";
      ctx.fillRect(-6, -3, 12, 6);
      ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1;
      ctx.strokeRect(-6, -3, 12, 6);
    }
    ctx.restore();
  }
  // marcadores flutuantes
  const now = performance.now();
  game.markers = game.markers.filter(m => now - m.t < 1400);
  ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center";
  for (const m of game.markers) {
    const k = (now - m.t) / 1400;
    ctx.fillStyle = "rgba(255,215,106," + (1 - k) + ")";
    ctx.fillText(m.text, m.x - cam.x, m.y - cam.y - 34 - k * 16);
  }
  // retângulo de seleção
  if (game.drag && game.drag.moved) {
    const d = game.drag;
    ctx.strokeStyle = "#7ee787"; ctx.lineWidth = 1;
    ctx.strokeRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1),
      Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
  }
  drawVictoryArrow(now); // 0.8.9: seta "vitória" na área-objetivo
  // feed: horizontal = caixa no lado direito, meio da tela (Diego);
  // vertical = caixa no TOPO, centrada (0.8.1), longe dos botões touch
  // que ficam embaixo. Texto quebra em no máximo 340px.
  ctx.textAlign = "left"; ctx.font = "13px sans-serif";
  game.feed = game.feed.filter(f => now - f.t < 7000);
  const feedBoxW = Math.min(340, Math.max(200, W - 24));
  const feedLines = [];
  for (const f of game.feed) {
    let line = "";
    for (const word of f.text.split(" ")) {
      const trial = line ? line + " " + word : word;
      if (ctx.measureText(trial).width > feedBoxW - 16 && line) { feedLines.push(line); line = word; }
      else line = trial;
    }
    if (line) feedLines.push(line);
  }
  if (feedLines.length) {
    const lh = 17, boxH = feedLines.length * lh + 12;
    const { boxX, boxY } = feedBoxPosition(feedBoxW, boxH);
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.fillRect(boxX, boxY, feedBoxW, boxH);
    ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1;
    ctx.strokeRect(boxX + .5, boxY + .5, feedBoxW - 1, boxH - 1);
    ctx.fillStyle = "#e4e6ea";
    feedLines.forEach((line, i) => ctx.fillText(line, boxX + 8, boxY + 18 + i * lh));
  }
  drawMinimap(units);
}
function drawMinimap(units) {
  const map = game.map;
  const mini = $("minimap");
  if (!mini || !map) return;
  const mw = 176, mh = Math.max(48, Math.round(mw * map.map_px[1] / map.map_px[0]));
  const bw = Math.round(mw * viewDpr), bh = Math.round(mh * viewDpr);
  if (mini.width !== bw) mini.width = bw;
  if (mini.height !== bh) mini.height = bh;
  const mctx = mini.getContext("2d");
  mctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
  const prev = mapImg(map, true);
  mctx.fillStyle = "#101216"; mctx.fillRect(0, 0, mw, mh);
  if (prev.complete && prev.naturalWidth) mctx.drawImage(prev, 0, 0, mw, mh);
  // pubs e lojas de armas como pontos de referência
  for (const prop of map.props) {
    if (prop.t !== "pub" && prop.t !== "weapon") continue;
    mctx.fillStyle = prop.t === "pub" ? "#ffd76a" : "#ff9f43";
    mctx.fillRect(prop.door[0] / map.map_px[0] * mw - 2,
                  prop.door[1] / map.map_px[1] * mh - 2, 4, 4);
  }
  for (const u of units) {
    if (u.dead || u.insideShop !== null || u.insideWeapon !== null || u.insideLootWeapon !== null || u.insidePub !== null || u.insideService !== null || u.insideVan !== null) continue;
    mctx.fillStyle = u.owner === "police" ? "#6ea8ff" : u.owner === "shopowner" ? "#ff3838" : u.owner === "innocent" ? "#d8d8c8" : SHIRTS[shirtOf(u.owner)].primary;
    mctx.fillRect(u.x / map.map_px[0] * mw - 1.5,
                  u.y / map.map_px[1] * mh - 1.5, 3, 3);
  }
  mctx.strokeStyle = "#fff"; mctx.lineWidth = 1.5;
  mctx.strokeRect(game.cam.x / map.map_px[0] * mw,
                  game.cam.y / map.map_px[1] * mh,
                  W / map.map_px[0] * mw, H / map.map_px[1] * mh);
  game.mini = { x0: 0, y0: 0, mw, mh };
}
function minimapWorld(e) {
  const mini = $("minimap");
  const r = mini.getBoundingClientRect();
  const x = (e.clientX - r.left) / Math.max(1, r.width) * game.map.map_px[0];
  const y = (e.clientY - r.top) / Math.max(1, r.height) * game.map.map_px[1];
  return { x: clamp(x, 0, game.map.map_px[0]),
           y: clamp(y, 0, game.map.map_px[1]) };
}
/* loop principal: host simula a 20 Hz; todos renderizam com interpolação */
function loop(ts) {
  requestAnimationFrame(loop);
  if (!game.on) return;
  const dt = Math.min(0.1, (ts - game.lastTs) / 1000 || 0);
  game.lastTs = ts;
  if (host && mode !== "client" && host.game &&
      !(mode === "solo" && game.debugOpen)) {
    game.acc += dt;
    while (game.acc >= 0.05) {
      game.acc -= 0.05;
      const snap = host.tick(0.05);
      if (snap) pushSnap(snap);
    }
  }
  // câmera
  const sp = 520 * dt;
  if (game.keys.has("a") || game.keys.has("arrowleft")) game.cam.x -= sp;
  if (game.keys.has("d") || game.keys.has("arrowright")) game.cam.x += sp;
  if (game.keys.has("w") || game.keys.has("arrowup")) game.cam.y -= sp;
  if (game.keys.has("s") || game.keys.has("arrowdown")) game.cam.y += sp;
  if (game.mouse.in && document.activeElement === cv) {
    if (game.mouse.x < 14) game.cam.x -= sp;
    if (game.mouse.x > W - 14) game.cam.x += sp;
    if (game.mouse.y < 14) game.cam.y -= sp;
    if (game.mouse.y > H - 14) game.cam.y += sp;
  }
  game.cam.x = clamp(game.cam.x, 0, Math.max(0, game.map.map_px[0] - W));
  game.cam.y = clamp(game.cam.y, 0, Math.max(0, game.map.map_px[1] - H));
  draw();
}
requestAnimationFrame(loop);
/* janela mudou de tamanho/rotação: vista acompanha na hora, sem perder
   câmera (centro mantido), seleção nem estado da partida */
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("resize", () => {
    applyLayout(); if (game.on) resizeCanvas();
  });
  window.addEventListener("orientationchange", () => {
    applyLayout(); if (game.on) resizeCanvas();
  });
}
if (typeof ResizeObserver !== "undefined") {
  const stageEl = $("stage");
  if (stageEl) new ResizeObserver(() => { if (game.on) resizeCanvas(); })
    .observe(stageEl);
}

/* entrada */
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / Math.max(1, r.width) * W,
           y: (e.clientY - r.top) / Math.max(1, r.height) * H };
}
cv.addEventListener("contextmenu", e => e.preventDefault());
cv.addEventListener("mousemove", e => {
  const p = canvasPos(e);
  game.mouse = { x: p.x, y: p.y, in: true };
  game.hoverBrick = game.on ? brickAt(p.x + game.cam.x, p.y + game.cam.y) : null;
  game.hoverPub = game.on ? pubHoverAt(p.x + game.cam.x, p.y + game.cam.y) : null;
  game.hoverWeapon = game.on ? weaponHoverAt(p.x + game.cam.x, p.y + game.cam.y) : null;
  cv.style.cursor = game.on && game.sel.size &&
    vanAtPoint(p.x + game.cam.x, p.y + game.cam.y) !== null
    ? "pointer" : "";
  if (game.radial) radialHoverAt(p.x, p.y);
  if (game.drag) {
    game.drag.x1 = p.x; game.drag.y1 = p.y;
    if (Math.hypot(p.x - game.drag.x0, p.y - game.drag.y0) > 6) game.drag.moved = true;
  }
});
cv.addEventListener("mouseleave", () => {
  game.mouse.in = false; game.hoverBrick = null; game.hoverPub = null; game.hoverWeapon = null; game.hoverWeapon = null;
});
/* pub sob o mouse: área do gráfico do prédio (bb) ou da porta — é o
   "botão" sobre o qual o texto flutuante + seta aparecem no hover */
function pubHoverAt(wx, wy) {
  if (!game.map) return null;
  let idx = -1, found = null;
  for (const p of game.map.props) {
    if (p.t !== "pub") continue;
    idx++;
    const bb = p.bb || p.base;
    if (bb && wx >= bb[0] && wx <= bb[2] && wy >= bb[1] && wy <= bb[3])
      found = idx;
    else if (p.door && Math.hypot(p.door[0] - wx, (p.door[1] - wy) * 2) <= 34)
      found = idx;
  }
  return found;
}
function weaponHoverAt(wx, wy) {
  if (!game.map) return null;
  let idx = -1, found = null;
  for (const p of game.map.props) {
    if (p.t !== "weapon") continue;
    idx++;
    const bb = p.bb || p.base;
    if (bb && wx >= bb[0] && wx <= bb[2] && wy >= bb[1] && wy <= bb[3])
      found = idx;
    else if (p.door && Math.hypot(p.door[0] - wx, (p.door[1] - wy) * 2) <= 34)
      found = idx;
  }
  return found;
}
function brickAt(wx, wy) {
  if (!game.map || !game.map.bricks) return null;
  let best = null, bd = 1e18;
  playableBricks(game.map).forEach((b, i) => {
    const d = Math.hypot(b.x - wx, (b.y - wy) * 2);
    const inBox = b.bb && wx >= b.bb[0] - 6 && wx <= b.bb[2] + 6 &&
      wy >= b.bb[1] - 6 && wy <= b.bb[3] + 10;
    if ((d <= (b.r || 56) || inBox) && d < bd) { bd = d; best = i; }
  });
  return best;
}
function pubShopAt(wx, wy) {
  let pubIdx = -1, shopIdx = -1, weaponIdx = -1;
  let foundPub = null, foundShop = null, foundWeapon = null;
  let pubAccess = true, shopAccess = true, weaponAccess = true;
  for (const p of game.map.props) {
    if (!p.base || wx < p.base[0] || wx > p.base[2] ||
        wy < p.base[1] || wy > p.base[3]) {
      if (p.t === "pub") pubIdx++;
      if (isShopProp(p)) shopIdx++;
      if (p.t === "weapon") weaponIdx++;
      continue;
    }
    if (p.t === "pub") { pubIdx++; foundPub = pubIdx; pubAccess = p.access !== false; }
    if (isShopProp(p)) { shopIdx++; foundShop = shopIdx; shopAccess = p.access !== false; }
    if (p.t === "weapon") { weaponIdx++; foundWeapon = weaponIdx; weaponAccess = p.access !== false; }
  }
  return { pub: foundPub, shop: foundShop, weapon: foundWeapon,
           pubAccess, shopAccess, weaponAccess };
}
/* Menu radial da loja: clique direito abre na hora os 3 botões
   laranja (25% menores, depois mais 10%), só com os desenhos
   originais e sem texto sobre o mapa — tijolo, € e punho. Clicar
   num botão executa; clique fora/Esc cancela. Ctrl+direito assalta
   direto. Toque longo abre no mobile.
   O menu de contexto do navegador é suprimido em toda a área do
   jogo (canvas, radial/ícones, popups, HUD, minimapa, retratos). */
const RADIAL_CENTERS = {
  brick: [-38, -33], loot: [0, 0], thrash: [-33, 32], breakIn: [33, -33],
};
function brickRadialState(shopIdx, unitIds, weapon) {
  // Pedra na mão (Diego): só apedreja quem entrou na torre e saiu
  // com a pedra (1 por boneco; jogou, acabou). Sem pedra, desabilitado.
  const selected = viewUnits().filter(u =>
    unitIds.includes(u.id) && u.owner === myId && !u.dead &&
    u.insideShop === null && u.insideWeapon === null && u.insideLootWeapon === null && u.insidePub === null);
  if (!selected.length)
    return { enabled: false, reason: "Selecione uma unidade" };
  if (!selected.some(u => (u.bricks || 0) > 0))
    return { enabled: false,
      reason: "Sem pedra na mão — clique na torre de tijolos e saia com uma pedra" };
  return { enabled: true, reason: "Jogar pedra (consome a pedra na mão)" };
}
function openShopRadial(shopIdx, unitIds, run, sx, sy, weapon) {
  const menu = $("radialMenu");
  const brickState = brickRadialState(shopIdx, unitIds, weapon);
  game.radial = { kind: "shop", shop: shopIdx, weapon: !!weapon,
                  units: [...unitIds], run: !!run, x: sx, y: sy,
                  hover: null, brickEnabled: brickState.enabled };
  menu.classList.remove("pileOnly", "chantOnly");
  menu.style.left = (clamp(sx, 65, W - 65) / W * 100) + "%";
  menu.style.top = (clamp(sy, 65, H - 76) / H * 100) + "%";
  menu.hidden = false;
  const prop = weapon ? null : propByIndex("shop", shopIdx);
  const canBreak = !!(prop && prop.kind === "home" &&
    viewUnits().some(u => unitIds.includes(u.id) && u.kind === "rat" && u.owner === myId));
  document.querySelectorAll("[data-radial]").forEach(b => {
    b.classList.remove("hover");
    b.hidden = b.dataset.radial === "chant" ||
      b.dataset.radial === "rave" ||
      (b.dataset.radial === "breakIn" && !canBreak);
    if (b.dataset.radial === "brick") {
      b.disabled = !brickState.enabled;
      b.title = brickState.reason;
      b.setAttribute("aria-label", "Jogar tijolo");
    }
  });
  sfx.uiClick();
  return game.radial;
}
/* Radial do pub (segurar): saquear €, quebrar sem saquear e
   tijolo — mesmos botões da loja (Diego, 20 dez 2026). */
function openPubRadial(pubIdx, unitIds, run, sx, sy) {
  const menu = $("radialMenu");
  const brickState = brickRadialState(pubIdx, unitIds, false);
  game.radial = { kind: "pub", shop: pubIdx, pub: pubIdx, weapon: false,
                  units: [...unitIds], run: !!run, x: sx, y: sy,
                  hover: null, brickEnabled: brickState.enabled };
  menu.classList.remove("pileOnly", "chantOnly");
  menu.style.left = (clamp(sx, 65, W - 65) / W * 100) + "%";
  menu.style.top = (clamp(sy, 65, H - 76) / H * 100) + "%";
  menu.hidden = false;
  document.querySelectorAll("[data-radial]").forEach(b => {
    b.classList.remove("hover");
    b.hidden = ["chant", "rave", "breakIn"].includes(b.dataset.radial);
    if (b.dataset.radial === "brick") {
      b.disabled = !brickState.enabled;
      b.title = brickState.reason;
      b.setAttribute("aria-label", "Jogar tijolo");
    }
  });
  sfx.uiClick();
  return game.radial;
}
/* Pilha de tijolos: radial mínimo com apenas o botão do tijolo
   (desenho original, sem texto, mesmo tamanho do radial da loja).
   Sem seleção o botão aparece desabilitado/esmaecido. Direito no
   chão dentro da área da pilha abre o mesmo botão único. */
function openBrickRadial(brickIdx, unitIds, run, sx, sy) {
  const menu = $("radialMenu");
  game.radial = { kind: "pile", brick: brickIdx, units: [...unitIds],
                  run: !!run, x: sx, y: sy, hover: null,
                  brickEnabled: unitIds.length > 0 };
  menu.classList.remove("chantOnly");
  menu.classList.add("pileOnly");
  menu.style.left = (clamp(sx, 28, W - 28) / W * 100) + "%";
  menu.style.top = (clamp(sy, 28, H - 28) / H * 100) + "%";
  menu.hidden = false;
  document.querySelectorAll("[data-radial]").forEach(b => {
    b.classList.remove("hover");
    const isBrick = b.dataset.radial === "brick";
    b.hidden = !isBrick;
    if (isBrick) {
      b.disabled = !unitIds.length;
      b.title = unitIds.length
        ? "Posicionar na torre de tijolos"
        : "Selecione unidades para posicionar na torre de tijolos";
      b.setAttribute("aria-label", "Posicionar na torre de tijolos");
    }
  });
  sfx.uiClick();
  return game.radial;
}
/* Canto: segurar o direito no chão (ou numa unidade selecionada)
   abre radial mínimo só com o botão original de canto (ibtchant do
   manual); direito simples continua mandando andar. */
function openChantRadial(unitIds, sx, sy) {
  const menu = $("radialMenu");
  // Rave ao lado do Cantar, só com raver na seleção (Diego, 0.8.1)
  const hasRaver = viewUnits().some(u => unitIds.includes(u.id) &&
    u.kind === "raver" && u.owner === myId && !u.dead);
  game.radial = { kind: "chant", units: [...unitIds], hasRaver,
                  x: sx, y: sy, hover: null, brickEnabled: false };
  menu.classList.remove("pileOnly");
  menu.classList.add("chantOnly");
  menu.style.left = (clamp(sx, 50, W - 50) / W * 100) + "%";
  menu.style.top = (clamp(sy, 28, H - 28) / H * 100) + "%";
  menu.hidden = false;
  document.querySelectorAll("[data-radial]").forEach(b => {
    b.classList.remove("hover");
    b.hidden = !["chant", "rave"].includes(b.dataset.radial);
    if (b.dataset.radial === "chant") b.disabled = !unitIds.length;
    if (b.dataset.radial === "rave") b.disabled = !hasRaver;
  });
  sfx.uiClick();
  return game.radial;
}
function closeShopRadial() {
  game.radial = null;
  const menu = $("radialMenu");
  menu.hidden = true;
  menu.classList.remove("pileOnly", "chantOnly");
  document.querySelectorAll("[data-radial]").forEach(b => {
    b.hidden = b.dataset.radial === "chant" || b.dataset.radial === "rave";
  });
}
function radialHoverAt(sx, sy) {
  if (!game.radial) return null;
  const pile = game.radial.kind === "pile" || game.radial.kind === "chant";
  const cx = clamp(game.radial.x, game.radial.kind === "chant" ? 50 : pile ? 28 : 65,
                   W - (game.radial.kind === "chant" ? 50 : pile ? 28 : 65));
  const cy = clamp(game.radial.y, pile ? 28 : 65, H - (pile ? 28 : 76));
  let best = null, bd = 32;
  const centers = game.radial.kind === "chant"
    ? { chant: [-24, 0], rave: [24, 0] }
    : pile ? { brick: [0, 0] } : RADIAL_CENTERS;
  for (const [key, [dx, dy]] of Object.entries(centers)) {
    if (key === "brick" && !game.radial.brickEnabled) continue;
    if (key === "rave" && !game.radial.hasRaver) continue;
    const d = Math.hypot(sx - (cx + dx), sy - (cy + dy));
    if (d < bd) { bd = d; best = key; }
  }
  game.radial.hover = best;
  document.querySelectorAll("[data-radial]").forEach(b =>
    b.classList.toggle("hover", b.dataset.radial === best));
  return best;
}
function chooseRadial(action) {
  if (!game.radial || !action) { closeShopRadial(); return false; }
  if (action === "brick" && !game.radial.brickEnabled) return false;
  if (game.radial.kind === "chant") {
    if (action !== "chant" && action !== "rave") return false;
    if (action === "rave" && !game.radial.hasRaver) return false;
    const { units } = game.radial;
    closeShopRadial();
    sendCommand({ t: action, units });
    return true;
  }
  if (game.radial.kind === "pile") {
    if (action !== "brick") return false;
    const { brick, units, run } = game.radial;
    closeShopRadial();
    sendCommand({ t: "turret", units, brick, run });
    game.selPub = game.selShop = game.selWeapon = null;
    if (game.snap) renderRecruit(game.snap);
    return true;
  }
  const { shop, units, run, weapon } = game.radial;
  const isPub = game.radial.kind === "pub";
  closeShopRadial();
  const cmdT = action === "loot" ? "loot" : action === "breakIn" ? "breakIn"
    : action === "thrash" ? "thrashShop" : "brickShop";
  if (isPub) sendCommand({ t: cmdT, units, pub: shop, run, viaMenu: true });
  else sendCommand({ t: cmdT, units, shop, run, weapon: !!weapon });
  if (isPub) { game.selPub = shop; game.selShop = game.selWeapon = null; }
  else if (weapon) { game.selWeapon = shop; game.selPub = game.selShop = null; }
  else { game.selShop = shop; game.selPub = game.selWeapon = null; }
  if (game.snap) renderRecruit(game.snap);
  return true;
}
document.querySelectorAll("[data-radial]").forEach(b => {
  b.onclick = () => chooseRadial(b.dataset.radial);
  // direito sobre o botão/ícone do radial nunca abre o menu do navegador
  b.addEventListener("contextmenu", e => e.preventDefault());
  b.addEventListener("mousedown", e => {
    if (e.button === 2) e.preventDefault();
  });
  const im = b.querySelector ? b.querySelector("img") : null;
  if (im) {
    im.draggable = false;
    im.addEventListener("contextmenu", e => e.preventDefault());
    im.addEventListener("dragstart", e => e.preventDefault());
  }
});
/* Menu de contexto do navegador suprimido em toda a área do jogo:
   canvas, radial e ícones, popups, HUD, minimapa e retratos. O clique
   direito de ordem/radial continua funcionando (mousedown), só o
   menu do Chrome não aparece por cima. */
$("game").addEventListener("contextmenu", e => e.preventDefault());
$("bottomBar").addEventListener("contextmenu", e => e.preventDefault());
$("leaderBar").addEventListener("contextmenu", e => e.preventDefault());
$("radialMenu").addEventListener("contextmenu", e => e.preventDefault());
$("radialMenu").addEventListener("mousedown", e => {
  if (e.button === 2) e.preventDefault();
});
cv.addEventListener("mousedown", e => {
  cv.focus();
  if (game.radial) { closeShopRadial(); return; } // clique fora cancela
  const p = canvasPos(e);
  const wx = p.x + game.cam.x, wy = p.y + game.cam.y;
  if (debugCanvasMouse(e.button, wx, wy)) return;
  if (e.button === 0) {
    game.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, moved: false, shift: e.shiftKey };
  } else if (e.button === 2) {
    orderAt(p, e.ctrlKey);
  }
});
/* Inocente não é selecionável (Diego, 20 dez 2026): clique/toque,
   caixa de seleção, selecionar todas e grupos nunca o incluem. */
/* Polícia/riot são NPC e não são compráveis (Diego, 21 dez 2026;
   substitui a regra anterior de polícia recrutável a €800):
   nunca selecionáveis, em nenhum caminho. */
const isSelectableUnit = u => !!u && u.owner === myId &&
  u.kind !== "innocent" && u.kind !== "police" && u.kind !== "riot" && u.kind !== "supporter" &&
  u.owner !== "innocent" &&
  u.owner !== "police" && u.owner !== "shopowner" && !u.dead;
const HOLD_MS = 400; // limiar único: curto = ordem, segurar = menu
function showHoldHint(x, y) {
  const el = $("holdHint"); if (!el) return;
  el.style.left = x + "px"; el.style.top = y + "px"; el.hidden = false;
}
function hideHoldHint() { const el = $("holdHint"); if (el) el.hidden = true; }
/* Ordem no ponto (botão direito do mouse e toque no chão/alvo):
   mover, atacar, dominar/entrar, radial da loja, carro, van etc.
   run = Ctrl+direito no mouse ou botão Correr ligado no toque. */
function orderAt(p, run, immediate) {
  const wx = p.x + game.cam.x, wy = p.y + game.cam.y;
  const units = viewUnits();
  const sel = [...game.sel];
  // pilha de tijolos (gráfico ou área): só o botão do tijolo;
  // sem seleção ele aparece desabilitado/esmaecido
  const brick = brickAt(wx, wy);
  if (brick !== null) {
    openBrickRadial(brick, sel, run, p.x, p.y);
    return;
  }
  // carro/container (Diego): direito no carro entra; com carro
  // selecionado, direito no chão dirige; bulch + container empurra
  const dynAt = type => {
    const list = type === "car" ? (game.snap && game.snap.cars)
      : (game.snap && game.snap.pushes);
    if (!list) return null;
    let best = null, bd = 70;
    list.forEach((d, i) => {
      const dd = Math.hypot(d[0] - wx, (d[1] - wy) * 2);
      if (dd < bd) { bd = dd; best = i; }
    });
    return best;
  };
  const carAt = dynAt("car"), pushAt = dynAt("push");
  if (game.pushPending !== null && game.pushPending !== undefined) {
    sendCommand({ t: "push", units: sel, push: game.pushPending, x: wx, y: wy });
    game.pushPending = null;
    feed("🟩 Bulch empurrando o container para lá.");
    return;
  }
  if (pushAt !== null) {
    game.pushPending = pushAt;
    feed("🟩 Container verde: agora clique direito no destino para o bulch empurrar.");
    return;
  }
  const vanAt = vanAtPoint(wx, wy); // sprite inteiro + aviso = botão
  if (vanAt !== null && sel.length) {
    sendCommand({ t: "attackVan", units: sel, van: vanAt, run });
    feed("🚐 Quebrando a van da polícia para libertar os presos!");
    return;
  }
  if (carAt !== null && sel.length) {
    sendCommand({ t: "enterCar", units: sel, car: carAt });
    game.selCar = carAt;
    feed("🚗 Entrando no carro (cabem 5). Esquerdo no carro seleciona; direito no chão dirige; E desembarca.");
    return;
  }
  if (game.selCar !== null && game.selCar !== undefined && !sel.length) {
    sendCommand({ t: "driveCar", car: game.selCar, x: wx, y: wy });
    return;
  }
  if (!sel.length) { feed("Selecione unidades primeiro (toque/clique esquerdo)."); return; }
  const enemy = units.filter(u => !u.dead && u.owner !== myId && u.insideShop === null && u.insideWeapon === null && u.insideLootWeapon === null && u.insidePub === null)
    .sort((a, b) => Math.hypot(a.x - wx, (a.y - wy) * 2) - Math.hypot(b.x - wx, (b.y - wy) * 2))[0];
  if (enemy && Math.hypot(enemy.x - wx, (enemy.y - wy) * 2) < 26) {
    const selUnits = units.filter(u => sel.includes(u.id));
    if (selUnits.length && selUnits.every(u => u.kind === "chick"))
      sendCommand({ t: "flirt", units: sel, target: enemy.id, run });
    else sendCommand({ t: "attack", units: sel, target: enemy.id, run });
    return;
  }
  const { pub, shop, weapon, pubAccess, shopAccess, weaponAccess } =
    pubShopAt(wx, wy);
  if (weapon !== null && !weaponAccess) {
    feed("🔫 Loja de armas sem acesso (fachada sobreposta) — é só cenário.");
    game.selPub = game.selShop = game.selWeapon = null; return;
  }
  if (pub !== null && !pubAccess) {
    feed("Pub sem acesso (fachada sobreposta) — não dá para dominar.");
    game.selPub = game.selShop = game.selWeapon = null; return;
  }
  if (shop !== null && !shopAccess) {
    feed("Loja sem acesso (fachada sobreposta, sem piso plano à frente) — não dá para saquear.");
    game.selPub = game.selShop = game.selWeapon = null; return;
  }
  if (weapon !== null) {
    const ws = game.snap && game.snap.weaponShops
      ? game.snap.weaponShops[weapon] : null;
    game.selWeapon = weapon; game.selPub = game.selShop = null;
    if (run) {
      // Ctrl+direito/Correr: assalta a loja de armas direto
      sendCommand({ t: "loot", units: sel, shop: weapon,
                    run: true, weapon: true });
    } else if (immediate) {
      // toque curto (Diego): entra; quebrada/defendida, saqueia
      if (ws && (ws[4] === 1 || ws[10] === 1))
        sendCommand({ t: "loot", units: sel, shop: weapon, run: false, weapon: true });
      else sendCommand({ t: "enterWeapon", units: sel, shop: weapon, run });
    } else {
      // direito simples entra para comprar; segurar abre o menu
      // de saque/quebrar (Diego, 20 dez 2026)
      showHoldHint(p.x, p.y);
      game.pendingRight = { weapon, units: sel, x: p.x, y: p.y,
        opened: false,
        timer: setTimeout(() => {
          if (!game.pendingRight) return;
          game.pendingRight.opened = true; hideHoldHint();
          openShopRadial(weapon, sel, false, p.x, p.y, true);
        }, HOLD_MS) };
    }
    return;
  }
  if (pub !== null) {
    const snapPub = game.snap && game.snap.pubs ? game.snap.pubs[pub] : null;
    const enterOrCapture = () =>
      sendCommand({ t: "enterPub", units: sel, pub, run });
    game.selPub = pub; game.selShop = game.selWeapon = null;
    if (run || immediate) { enterOrCapture(); return; }
    // clique simples entra/domina; segurar abre saque/quebrar
    showHoldHint(p.x, p.y);
    game.pendingRight = { pub, units: sel, x: p.x, y: p.y, opened: false,
      timer: setTimeout(() => {
        if (!game.pendingRight) return;
        game.pendingRight.opened = true; hideHoldHint();
        openPubRadial(pub, sel, false, p.x, p.y);
      }, HOLD_MS) };
    return;
  }
  if (shop !== null) {
    game.selShop = shop; game.selPub = game.selWeapon = null;
    const prop = propByIndex("shop", shop);
    const snapShop = game.snap && game.snap.shops ? game.snap.shops[shop] : null;
    const service = prop && (prop.kind === "dope" || prop.kind === "sex");
    const serviceOpen = service && snapShop &&
      snapShop[1] !== 1 && snapShop[8] !== 1;
    if (run) {
      // Ctrl+direito/Correr: assaltar direto, sem menu
      sendCommand({ t: "loot", units: sel, shop, run: true });
    } else if (immediate) {
      // toque curto (Diego): dope/prostíbulo entra; loja comum e
      // residência quebra e invade direto
      if (serviceOpen)
        sendCommand({ t: "enterService", units: sel, shop, run: false });
      else sendCommand({ t: "loot", units: sel, shop, run: false });
    } else {
      // clique simples: especial entra, comum saqueia; segurar
      // abre o menu (saquear/quebrar/tijolo)
      showHoldHint(p.x, p.y);
      game.pendingRight = { shop, service: serviceOpen ? shop : undefined,
        units: sel, x: p.x, y: p.y, opened: false,
        timer: setTimeout(() => { if (!game.pendingRight) return;
          game.pendingRight.opened = true; hideHoldHint();
          openShopRadial(shop, sel, false, p.x, p.y, false); }, HOLD_MS) };
    }
    return;
  }
  if (run) { // Ctrl+direito: correr direto, sem radial
    sendCommand({ t: "move", units: sel, x: wx, y: wy, run });
    return;
  }
  if (immediate) { // toque curto no chão: move na hora
    sendCommand({ t: "move", units: sel, x: wx, y: wy, run });
    return;
  }
  // chão/unidade: direito simples anda; segurar abre o radial de canto
  showHoldHint(p.x, p.y);
  game.pendingRight = { ground: true, units: sel, x: wx, y: wy,
    sx: p.x, sy: p.y, opened: false,
    timer: setTimeout(() => {
      if (!game.pendingRight) return;
      game.pendingRight.opened = true; hideHoldHint();
      openChantRadial(sel, p.x, p.y);
    }, HOLD_MS) };
}
cv.addEventListener("mouseup", e => {
  if (e.button === 2) {
    // soltou rápido na loja de armas intacta: entra para comprar;
    // se segurou, o radial já abriu e fica para clicar no botão
    const pending = game.pendingRight;
    game.pendingRight = null;
    hideHoldHint();
    if (pending) {
      if (pending.timer) clearTimeout(pending.timer);
      if (!pending.opened && !game.radial) {
        if (pending.ground)
          sendCommand({ t: "move", units: pending.units,
                        x: pending.x, y: pending.y, run: false });
        else if (pending.pub !== undefined) {
          const snapPub = game.snap && game.snap.pubs
            ? game.snap.pubs[pending.pub] : null;
          sendCommand({ t: "enterPub", units: pending.units, pub: pending.pub, run: false });
        }
        else if (pending.service !== undefined)
          sendCommand({ t: "enterService", units: pending.units, shop: pending.service, run: false });
        else if (pending.shop !== undefined)
          // loja comum/residência: clique simples quebra e invade
          sendCommand({ t: "loot", units: pending.units, shop: pending.shop, run: false });
        else
          sendCommand({ t: "enterWeapon", units: pending.units,
                        shop: pending.weapon, run: false });
      }
    }
    return;
  }
  if (game.debugOpen && game.debugTool !== "home" && debugCanEdit()) {
    game.drag = null; return;
  }
  if (e.button !== 0 || !game.drag) return;
  const d = game.drag; game.drag = null;
  const allMine = viewUnits().filter(isSelectableUnit);
  const units = allMine.filter(u => u.insideShop === null && u.insideWeapon === null && u.insidePub === null); // arrastar só pega quem está fora
  if (d.moved) {
    const x0 = Math.min(d.x0, d.x1) + game.cam.x, x1 = Math.max(d.x0, d.x1) + game.cam.x;
    const y0 = Math.min(d.y0, d.y1) + game.cam.y, y1 = Math.max(d.y0, d.y1) + game.cam.y;
    if (!d.shift) game.sel.clear();
    units.forEach(u => { if (u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1) game.sel.add(u.id); });
  } else {
    const wx = d.x0 + game.cam.x, wy = d.y0 + game.cam.y;
    // van é botão (Diego): esquerdo no sprite inteiro/aviso com
    // seleção manda quebrar; Shift+clique continua selecionando
    const vanClick = !d.shift ? vanAtPoint(wx, wy) : null;
    if (vanClick !== null) {
      if (game.sel.size) {
        sendCommand({ t: "attackVan", units: [...game.sel],
                      van: vanClick, run: false });
        feed("🚐 Quebrando a van da polícia para libertar os presos!");
      } else feed("Selecione unidades primeiro para quebrar a van.");
      updateSelInfo(allMine);
      if (game.snap) renderRecruit(game.snap);
      return;
    }
    const mine = units.sort((a, b) =>
      Math.hypot(a.x - wx, (a.y - wy) * 2) - Math.hypot(b.x - wx, (b.y - wy) * 2))[0];
    if (mine && Math.hypot(mine.x - wx, (mine.y - wy) * 2) < 24) {
      if (!d.shift) game.sel.clear();
      game.sel.add(mine.id);
      game.selPub = game.selShop = game.selWeapon = null;
    } else {
      const carList = game.snap && game.snap.cars ? game.snap.cars : [];
      let carSel = null, carBd = 70;
      carList.forEach((d, i) => {
        const dd = Math.hypot(d[0] - wx, (d[1] - wy) * 2);
        if (dd < carBd) { carBd = dd; carSel = i; }
      });
      if (carSel !== null) {
        game.selCar = carSel;
        const inside = allMine.filter(u => u.insideCar === carSel);
        game.sel.clear();
        inside.forEach(u => game.sel.add(u.id));
        feed(inside.length
          ? "🚗 Carro com " + inside.length + " dentro — direito no chão para dirigir, E para desembarcar."
          : "🚗 Carro bronze vazio — selecione unidades e clique direito nele para entrar.");
      }
      const { pub, shop, weapon, pubAccess, shopAccess, weaponAccess } =
        pubShopAt(wx, wy);
      if ((pub !== null && !pubAccess) || (shop !== null && !shopAccess) ||
          (weapon !== null && !weaponAccess)) {
        feed(weapon !== null && !weaponAccess
          ? "🔫 Loja de armas sem acesso (fachada sobreposta) — é só cenário."
          : pub !== null && !pubAccess
          ? "Pub sem acesso (fachada sobreposta) — é só cenário."
          : "Loja sem acesso (fachada sobreposta, sem piso plano à frente) — é só cenário.");
        game.selPub = game.selShop = game.selWeapon = null;
      } else {
        game.selPub = pub; game.selShop = shop; game.selWeapon = weapon;
        // esquerdo num pub seu / loja de armas: popup central
        if (pub !== null && pubAccess && game.snap &&
            game.snap.pubs[pub] && game.snap.pubs[pub][0] === myId) {
          closeWeaponPopup(false); openPubPopup(pub);
        } else if (weapon !== null && weaponAccess) {
          closePubPopup(false); openWeaponPopup(weapon);
        } else {
          if (game.pubPopup !== null) closePubPopup(false);
          if (game.weaponPopup !== null) closeWeaponPopup(false);
        }
      }
      if (pub === null && shop === null && weapon === null && !d.shift)
        game.sel.clear();
    }
  }
  updateSelInfo(allMine);
  if (game.sel.size) selectVoice(allMine.filter(u => game.sel.has(u.id)));
  if (game.snap) renderRecruit(game.snap);
});
cv.addEventListener("dblclick", () => {
  if (game.debugOpen && game.debugDraft) { finishDebugDraft(); return; }
  const mine = viewUnits().filter(isSelectableUnit);
  game.sel = new Set(mine.map(u => u.id)); // inclui quem está dentro da loja
  updateSelInfo(viewUnits());
  selectVoice(mine);
});
/* Controles touch (Diego, 1.0.6 — vertical/smartphone): toque
   seleciona unidade/prédio, toque no chão move a seleção (toque em
   inimigo ataca), toque longo abre o radial, arrastar move a
   câmera. Botões pequenos na tela: Correr (liga/desliga), Parar,
   Cantar, Selecionar todas e Soltar seleção (depurador desligado
   no vertical). Mouse continua como no original. */
function touchTapAt(p) {
  const wx = p.x + game.cam.x, wy = p.y + game.cam.y;
  if (debugCanvasMouse(0, wx, wy)) return "debug";
  // van é botão (Diego): toque no sprite inteiro/aviso ataca
  if (vanAtPoint(wx, wy) !== null) {
    if (game.sel.size) { orderAt(p, game.touchRun, true); return "order"; }
    feed("Selecione unidades primeiro para quebrar a van.");
    return "van";
  }
  const mine = viewUnits().filter(u => isSelectableUnit(u) &&
    u.insideShop === null && u.insideWeapon === null && u.insidePub === null)
    .sort((a, b) => Math.hypot(a.x - wx, (a.y - wy) * 2) -
                    Math.hypot(b.x - wx, (b.y - wy) * 2))[0];
  const { pub, shop, weapon } = pubShopAt(wx, wy);
  const onOwnUnit = mine && Math.hypot(mine.x - wx, (mine.y - wy) * 2) < 24;
  // toque curto em prédio com seleção = ordem direta (Diego):
  // loja comum/residência quebra e invade; pub/armas/dope/
  // prostíbulo entra. Sem seleção, toque seleciona/info.
  if (!onOwnUnit && game.sel.size &&
      (pub !== null || shop !== null || weapon !== null)) {
    orderAt(p, game.touchRun, true);
    return "order";
  }
  if (onOwnUnit || pub !== null || shop !== null || weapon !== null ||
      !game.sel.size) {
    game.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y,
                  moved: false, shift: false };
    cv.dispatchEvent(new MouseEvent("mouseup", { button: 0 }));
    return "select";
  }
  // toque no chão/alvo com seleção: ordem (mover/atacar/van/carro),
  // correndo se o botão Correr estiver ligado
  orderAt(p, game.touchRun, true); // toque curto: ordem na hora
  return "order";
}
function releaseSelection() { // como clique esquerdo no vazio
  game.sel.clear();
  game.selPub = game.selShop = game.selWeapon = null;
  game.selCar = null;
  if (game.pubPopup !== null) closePubPopup(false);
  if (game.weaponPopup !== null) closeWeaponPopup(false);
  updateSelInfo(viewUnits());
  if (game.snap) renderRecruit(game.snap);
}
function selectAllUnits() {
  const mine = viewUnits().filter(isSelectableUnit);
  game.sel = new Set(mine.map(u => u.id)); // inclui quem está dentro
  game.selPub = game.selShop = game.selWeapon = null;
  game.selCar = null;
  updateSelInfo(viewUnits());
  if (mine.length) selectVoice(mine);
  feed(mine.length + " unidade(s) selecionada(s).");
  return mine.length;
}
function setTouchRun(on) {
  game.touchRun = !!on;
  const b = $("btnTouchRun");
  if (b) b.setAttribute("aria-pressed", game.touchRun ? "true" : "false");
  return game.touchRun;
}
if ($("btnTouchRun")) $("btnTouchRun").onclick = () => {
  setTouchRun(!game.touchRun);
  feed(game.touchRun
    ? "🏃 Correr ligado: toque no chão/alvo para ir correndo."
    : "Correr desligado: toque no chão/alvo anda normal.");
  sfx.uiClick();
};
if ($("btnTouchStop")) $("btnTouchStop").onclick = () => {
  if (game.sel.size) sendCommand({ t: "stop", units: [...game.sel] });
  sfx.uiClick();
};
if ($("btnTouchChant")) $("btnTouchChant").onclick = () => {
  if (game.sel.size) sendCommand({ t: "chant", units: [...game.sel] });
  else feed("Selecione unidades para cantar.");
  sfx.uiClick();
};
if ($("btnTouchRave")) $("btnTouchRave").onclick = () => {
  if (game.sel.size) sendCommand({ t: "rave", units: [...game.sel] });
  else feed("Selecione um raver para o Rave.");
  sfx.uiClick();
};
if ($("btnTouchSelectAll")) $("btnTouchSelectAll").onclick = () => {
  selectAllUnits(); sfx.uiClick();
};
if ($("btnTouchRelease")) $("btnTouchRelease").onclick = () => {
  releaseSelection(); sfx.uiClick();
};
cv.addEventListener("touchstart", e => {
  if (!game.on || e.touches.length !== 1) return;
  const t = e.touches[0];
  const p = canvasPos(t);
  if (game.radial) { // toque fora fecha o radial, sem ordenar
    closeShopRadial();
    game.touchHold = { x: p.x, y: p.y, consumed: true, timer: null };
    return;
  }
  const wx = p.x + game.cam.x, wy = p.y + game.cam.y;
  const { pub, pubAccess, shop, shopAccess, weapon, weaponAccess } = pubShopAt(wx, wy);
  const brick = brickAt(wx, wy);
  const onVan = vanAtPoint(wx, wy) !== null;
  const sel = [...game.sel];
  game.touchHold = { x: p.x, y: p.y, lastX: p.x, lastY: p.y,
                     pub, shop, weapon, brick, timer: null, opened: false,
                     panned: false };
  if (!onVan && (brick !== null || sel.length)) {
    showHoldHint(p.x, p.y);
    game.touchHold.timer = setTimeout(() => {
      if (!game.touchHold || game.touchHold.panned) return;
      game.touchHold.opened = true; hideHoldHint();
      if (brick !== null) openBrickRadial(brick, sel, game.touchRun, p.x, p.y);
      else if (weapon !== null && weaponAccess)
        openShopRadial(weapon, sel, game.touchRun, p.x, p.y, true);
      else if (pub !== null && pubAccess)
        openPubRadial(pub, sel, game.touchRun, p.x, p.y);
      else if (shop !== null && shopAccess)
        openShopRadial(shop, sel, game.touchRun, p.x, p.y, false);
      else openChantRadial(sel, p.x, p.y);
    }, HOLD_MS);
  }
}, { passive: true });
cv.addEventListener("touchmove", e => {
  const hold = game.touchHold;
  if (!hold || hold.consumed || hold.opened || e.touches.length !== 1) return;
  const p = canvasPos(e.touches[0]);
  if (!hold.panned && Math.hypot(p.x - hold.x, p.y - hold.y) > 14) {
    hold.panned = true; hideHoldHint(); // arrastar = câmera, cancela toque longo
    if (hold.timer) { clearTimeout(hold.timer); hold.timer = null; }
  }
  if (hold.panned) {
    game.cam.x -= p.x - hold.lastX;
    game.cam.y -= p.y - hold.lastY;
    if (game.map) {
      game.cam.x = clamp(game.cam.x, 0, Math.max(0, game.map.map_px[0] - W));
      game.cam.y = clamp(game.cam.y, 0, Math.max(0, game.map.map_px[1] - H));
    }
  }
  hold.lastX = p.x; hold.lastY = p.y;
}, { passive: true });
cv.addEventListener("touchend", e => {
  if (!game.touchHold) return;
  e.preventDefault(); // sem clique de mouse emulado duplicando o toque
  const hold = game.touchHold;
  game.touchHold = null;
  if (hold.timer) clearTimeout(hold.timer);
  hideHoldHint();
  if (hold.consumed || hold.opened || hold.panned) return;
  touchTapAt({ x: hold.x, y: hold.y });
}, { passive: false });
cv.addEventListener("touchcancel", () => {
  hideHoldHint();
  if (game.touchHold && game.touchHold.timer)
    clearTimeout(game.touchHold.timer);
  game.touchHold = null;
}, { passive: true });

/* minimapa do HUD: esquerdo centraliza, direito manda mover */
$("minimap").addEventListener("contextmenu", e => e.preventDefault());
$("minimap").addEventListener("mousedown", e => {
  if (!game.on || !game.map) return;
  e.preventDefault();
  const w = minimapWorld(e);
  if (e.button === 2) {
    const sel = [...game.sel];
    if (!sel.length) { feed("Selecione unidades primeiro (botão esquerdo)."); return; }
    sendCommand({ t: "move", units: sel, x: w.x, y: w.y, run: e.ctrlKey });
  } else {
    centerCameraOn(w.x, w.y);
  }
  cv.focus();
});
$("btnHudToggle").onclick = () => { toggleHud(); cv.focus(); };
$("btnLeaderHandle").onclick = () => {
  game.leadersCollapsed = !game.leadersCollapsed;
  $("leaderBar").classList.toggle("collapsed", game.leadersCollapsed);
  $("btnLeaderHandle").setAttribute("aria-pressed",
    game.leadersCollapsed ? "true" : "false");
  $("btnLeaderHandle").textContent = game.leadersCollapsed ? "▸" : "◂";
  cv.focus();
};
$("btnStop").onclick = () => {
  if (game.sel.size) sendCommand({ t: "stop", units: [...game.sel] });
  cv.focus();
};
/* botão visível do depurador no HUD: editar o mapa jogando, sem atalho */
$("btnDebugger").onclick = () => { toggleDebugger(); sfx.uiClick(); };
function updateSelInfo(units) {
  const sel = units.filter(u => game.sel.has(u.id));
  const inside = sel.filter(u => u.insideShop !== null || u.insideLootWeapon !== null).length;
  const insideW = sel.filter(u => u.insideWeapon !== null).length;
  const insideP = sel.filter(u => u.insidePub !== null).length;
  const inTurret = sel.filter(u => u.turret !== null).length;
  const arrested = sel.filter(u => u.insideVan !== null && u.insideVan !== undefined).length;
  const label = u => {
    const t = SIM.TYPES[u.kind], w = SIM.WEAPONS[u.kind];
    if (!t) return "?";
    return t.name + (u.kind === "leader" && u.pills ? " 💊" + u.pills : "") +
      (u.dopeLvl > 0 ? " 💊dopado" : "") + (u.charmT > 0 ? " 💋" : "") + (w && u.weapon > 0
      ? " 🔫" + w.name + " nv" + u.weapon +
        (w.ammoMax ? " (" + u.ammo + "/" + w.ammoMax + " munição)" : "")
      : "");
  };
  $("selInfo").textContent = sel.length
    ? sel.length + " selecionado(s): " + sel.map(label).join(", ") +
      (inside ? " (" + inside + " dentro de loja saqueando)" : "") +
      (insideW ? " (" + insideW + " dentro da loja de armas)" : "") +
      (insideP ? " (" + insideP + " 🍺 dentro do pub)" : "") +
      (inTurret ? " (" + inTurret + " 🧱 em torre de tijolos)" : "") +
      (arrested ? " (" + arrested + " 🚔 preso(s) na van — quebre a van!)" : "") +
      " — direito (ou toque no chão/alvo) para mover/atacar/dominar/saquear/comprar arma 🔫/torre no entulho" +
      (inside || insideW || insideP ? "; mover/X faz quem está dentro sair" : "") +
      (inTurret ? "; direito fora da área ou X sai da torre" : "") + "."
    : "Selecione suas unidades com o botão esquerdo (ou toque).";
}
window.addEventListener("keydown", e => {
  // popup do pub aberto: Esc fecha e volta ao jogo; as outras teclas de
  // ordem/câmera ficam seguradas para nada acontecer por acidente atrás
  if (game.on && ((game.pubPopup !== null && game.pubPopup !== undefined) ||
      (game.weaponPopup !== null && game.weaponPopup !== undefined))) {
    if ((e.key === "e" || e.key === "E") && game.on && game.sel.size) {
    sendCommand({ t: "exitCar", units: [...game.sel] });
    return;
  }
  if (e.key === "Escape") {
      e.preventDefault();
      closePubPopup(); closeWeaponPopup();
      return;
    }
    if (e.key !== "Tab" && String(e.key).toLowerCase() !== "m") {
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"]
          .includes(String(e.key).toLowerCase())) e.preventDefault();
      return; // ordem/câmera seguradas com o popup aberto
    }
  }
  // Atalho do depurador sem clicar em botões: F2 ou Ctrl+Shift+D.
  // Funciona com o foco no jogo e mesmo se a opção "abrir ao entrar"
  // estiver desligada nas Opções.
  const debugShortcut = game.on && (e.key === "F2" ||
    ((e.ctrlKey || e.metaKey) && e.shiftKey &&
     String(e.key).toLowerCase() === "d"));
  if (debugShortcut) {
    e.preventDefault();
    toggleDebugger();
    return;
  }
  if (game.on && game.radial && e.key === "Escape") {
    e.preventDefault();
    closeShopRadial();
    return;
  }
  const typing = document.activeElement === $("chatInput") ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (typing) return;
  if (game.on && game.debugOpen) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undoDebugLines();
      return;
    }
    if (e.key === "Enter" && game.debugDraft) {
      e.preventDefault();
      finishDebugDraft();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (game.debugDraft) game.debugDraft = null; // cancela a linha
      else toggleDebugger(false);
      return;
    }
  }
  const k = e.key.toLowerCase();
  game.keys.add(k);
  if (k === "m") {
    unlockAudio();
    sfx.toggleMuted();
    renderSfxButtons();
    if (typeof renderOptions === "function") renderOptions();
    if (!sfx.muted) sfx.uiClick();
    return;
  }
  if (!game.on) return;
  if (k === " ") {
    e.preventDefault();
    toggleHud();
    feed(game.hudCollapsed
      ? "HUD recolhido (Espaço mostra de novo)."
      : "HUD visível (Espaço recolhe).");
  }
  else if (k === "c") {
    game.showCollision = !game.showCollision;
    feed(game.showCollision
      ? "Colisão visível (vermelho = bloqueado; rosa = loja/pub sem acesso). C esconde."
      : "Colisão escondida.");
  }
  else if (k === "t") { e.preventDefault(); $("chatInput").hidden = false; $("chatInput").focus(); }
  else if (k === "m") {
    unlockAudio();
    sfx.toggleMuted();
    renderSfxButtons();
    if (!sfx.muted) sfx.uiClick();
  } else if (k === "~" || k === "`") {
    const mine = viewUnits().filter(isSelectableUnit);
    game.sel = new Set(mine.map(u => u.id)); // inclui quem está dentro da loja
    updateSelInfo(viewUnits());
    selectVoice(mine);
  } else if (["1", "2", "3"].includes(k)) {
    const g = +k - 1;
    const grp = viewUnits()
      .filter(u => isSelectableUnit(u) && u.group === g);
    game.sel = new Set(grp.map(u => u.id));
    updateSelInfo(viewUnits());
    selectVoice(grp);
  } else if (k === "x" && game.sel.size) {
    sendCommand({ t: "stop", units: [...game.sel] });
  }
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
});
window.addEventListener("keyup", e => game.keys.delete(e.key.toLowerCase()));
$("chatInput").addEventListener("keydown", e => {
  if (e.key === "Enter") {
    const text = $("chatInput").value.trim();
    if (text) {
      sfx.chat();
      if (host && mode !== "client") host.hostChat(text);
      else if (client) client.chat(text);
    }
    $("chatInput").value = ""; $("chatInput").hidden = true; cv.focus();
  } else if (e.key === "Escape") {
    $("chatInput").value = ""; $("chatInput").hidden = true; cv.focus();
  }
  e.stopPropagation();
});

/* Estado sem dados gerados (alfa só-código): aviso visível e tudo que
   depende de data/ desabilitado com o motivo. Menu, Torcida (nick/time),
   História, Opções e Sobre continuam respondendo. */
function applyDataState() {
  const notice = $("dataMissingNotice");
  if (notice) notice.hidden = HAS_DATA;
  if (HAS_DATA) return true;
  const reason = "Dados não gerados: rode python build/build_mp.py com a sua cópia original e recarregue.";
  ["btnStart", "btnAddCpu", "btnInvite", "btnConnect", "btnJoin", "btnReady",
   "cfgGameType", "cfgLeaders", "cfgCash", "cfgSlots", "cfgPolice",
   "offerCode", "answerCode", "joinOffer", "joinAnswer"].forEach(id => {
    const el = $(id);
    if (el) { el.disabled = true; el.title = reason; }
  });
  $("startHint").textContent = reason;
  $("inviteStatus").textContent = reason;
  $("joinStatus").textContent = reason;
  lobbyMsg(reason);
  return false;
}

/* arranque */
sfx.setMenuMusic(true); // 0.8.1: menu inicial com música (toca após o 1º gesto/decode)
applyDataState();
buildShirtGrid();
buildEmblemGrid();
updateProfilePreview();
renderOptions();
renderNetMode();
setMenuPanel("torcida");
setMode("solo");
