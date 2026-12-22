"use strict";
/* Simulação autoritativa do multiplayer (roda no host; clientes só renderizam
   snapshots). Sem DOM: testável em Node (test/test_mp.mjs).
   Stats de ataque/defesa, preços de recrutamento e vida 100 decifrados no
   Logix.dll (17 dez 2026; velocidade dos 6 hardcore é do manual original).
   Consciência+stamina: vida/consciência 100, dano saúde/consciência
   e stamina por tipo decifrados. Rodada 2 da 0.8.10 (escavação
   Logix/exe, proactivity/logix_dig_0810/ANALISE.md): desmaio por
   Cons (cai <=5, acorda >=50, regen 0,1 ponto/frame), restore do
   bordel €25, dano armor²/dope + fator do atacante, munição
   tetos 6/3 e recarga por bala, gás drenando Cons, poder
   percebido da arma, dope 0,33/dose, flirt 160px com limite por
   grade, Brick 18/40, fogo amigo de área, estoque finito do pub
   e dono de loja com memória de agressores — ver README 0.8.10.
   Soco/chute/arma (0.7.7): quem escolhe o golpe e a duração de cada move
   por tipo são decifrados (proactivity/punch_kick/ANALISE.md +
   movement_stamina). Rodada 1 da auditoria Logix (0.8.10): derrota
   por líderes por fase, alcance/raio/cooldowns de alcance, tabela
   de velocidade andar/correr (×0,5 de Diego), stamina por move com
   gate do exausto + passiva, dope real com overdose e renda de pub
   só no MP — ver README. Saque e CPU seguem palpite/adaptação.
   Beer real (0.7.8, proactivity/beer_effects/ANALISE.md): NÃO é
   resistência a dano (palpite de −35% removido); tick psíquico ~1×/s
   mexe em Fear/Anger/consciência, bêbado canta/cai sozinho e o
   Drink It! pontua pelo parâmetro 7. */
(function (root) {
  const CW = 20, CH = 10; // célula da grade lógica (px)
  const TYPES = {
    // atk/cons = dano saúde/consciência fixo do Logix.dll; def = % absorvida (armor, reduz os dois — inferência); stam = fator de stamina decifrado por classe (dono: 0,8 base, hipótese); spd = manual, só referência — velocidade real é MOVE_FRAMES_SPEED (0.8.10)
    leader:    { name: "Líder",     atk: 8,   def: 20, spd: 2.4, hardcore: true,  price: 1000, cons: 20, stam: 1.0 }, // preço €1000: palavra de Diego (21 dez 2026 23:25); nos bytes o líder cai no default 100 sem override (unit_stats) — regra dele manda, divergência registrada
    rat:       { name: "Rat",       atk: 2.5, def: 0,  spd: 4.0, hardcore: true,  price: 200, cons: 1, stam: 1.5 },
    raver:     { name: "Raver",     atk: 5,   def: 5,  spd: 3.0, hardcore: true,  price: 250, cons: 10, stam: 1.25 },
    hool:      { name: "Hooligan",  atk: 6,   def: 10, spd: 2.4, hardcore: true,  price: 300, cons: 13, stam: 1.25 },
    biker:     { name: "Biker",     atk: 7,   def: 15, spd: 2.0, hardcore: true,  price: 350, cons: 17, stam: 0.6 },
    bulch:     { name: "Bulch",     atk: 10,  def: 25, spd: 2.0, hardcore: true,  price: 500, cons: 30, stam: 0.5 },
    supporter: { name: "Supporter", atk: 3,   def: 0,  spd: 2.6, hardcore: false, price: 100, cons: 1, stam: 1.0 },
    suit:      { name: "Suit",      atk: 2.5, def: 0,  spd: 2.0, hardcore: true,  price: 5000, cons: 1, stam: 0.6 }, // tipo 4 (0.8.11)
    skin:      { name: "Skin",      atk: 7,   def: 0,  spd: 2.6, hardcore: false, price: 100, cons: 20, stam: 0.8 }, // tipo 8; Attack stub no original; REMOVIDO do jogo por hora (Diego, 21 dez 2026 22:25: sem foto/sprite no original) — tipo mantido só p/ unidade já existente não quebrar
    chick:     { name: "Chick",     atk: 2,   def: 0,  spd: 2.8, hardcore: false, price: 500, cons: 1, stam: 0.6 }, // U011; preço/dano/stamina 0,6 decifrados (0.8.10)
    police:    { name: "Polícia",   atk: 5,   def: 30, spd: 2.6, hardcore: false, price: 800, cons: 30, stam: 1.4 }, // stamina 1,4 decifrada (0.8.10) // NPC: não comprável (Diego, 21 dez 2026; substitui a regra €800 dele)
    // riot squad: atk/def/cons/stamina decifrados (5/35%/33/0,8)
    riot:      { name: "Riot Squad", atk: 5,  def: 35, spd: 2.8, hardcore: false, price: 0, cons: 33, stam: 0.8 }, // stamina 0,8 = classe MEUnit (0.8.10)
    // dono da loja de armas (manual: Gunsalesman, defesa Shotgun).
    // Sprite: corpo original do supporter/innocent (U000) com camisa
    // vermelha original — nenhum tipo U0xx isolado é o dono vermelho.
    owner:     { name: "Dono da loja", atk: 5, def: 0, spd: 2.6, hardcore: false, price: 0, cons: 1, stam: 0.8 },
    // inocente (U000 original): anda pela cidade e compra nas lojas,
    // enchendo o caixa dos prédios; não briga, foge de confusão.
    innocent:  { name: "Inocente", atk: 0, def: 0, spd: 2.2, hardcore: false, price: 0, cons: 1, stam: 0.8 }, // Def: stamina 0,8 decifrada (0.8.10)
  };
  const GROUP = ["leader", "rat", "raver", "hool", "biker", "bulch"]; // 1 de cada por líder (manual)
  /* Velocidade original (0.8.10, auditoria Logix §2.4/§2.24 +
     movement_stamina/ANALISE.md): tempo por célula em frames por tipo
     (Walk/Run, ortogonal). px/s = 20 px/célula × 12,05 frames/s
     (gate de 83 ms) / frames — andar ~30,1 px/s (polícia/chick 24,1,
     suit 26,8); correr rat 80,3, raver 60,3, leader/hool/supporter/
     riot/skin 48,2, biker/bulch/police 40,2, chick 34,4, suit 30,1.
     O 0,5× global é regra de Diego (não mexer): aplicado SOBRE a
     tabela original, então o efetivo em jogo é metade desses valores.
     Diagonal do original tem tabela própria; aqui o movimento é
     contínuo/euclidiano — adaptação declarada, sem tabela diagonal. */
  const MOVE_SPEED_MULT = 0.5;  // regra de Diego: movimento a 0,5x sobre a tabela original
  const LOGIC_FPS_REAL = 12.05; // gate de 83 ms do exe/XIIIGame.dll
  const MOVE_FRAMES_SPEED = { // frames/célula: andar/correr (bytes)
    leader: { walk: 8, run: 5 }, rat: { walk: 8, run: 3 },
    raver: { walk: 8, run: 4 }, hool: { walk: 8, run: 5 },
    biker: { walk: 8, run: 6 }, bulch: { walk: 8, run: 6 },
    supporter: { walk: 8, run: 5 }, suit: { walk: 9, run: 8 },
    police: { walk: 10, run: 6 }, riot: { walk: 8, run: 5 },
    skin: { walk: 8, run: 5 }, chick: { walk: 10, run: 7 },
    owner: { walk: 8, run: 5 }, innocent: { walk: 8, run: 5 },
  };
  const NPC_SPEED_MULT = 1.1; // Diego 23:15: +10% para todos os NPCs
  // Diego 22 dez 2026 18:48: +15% de velocidade de movimento para
  // TODAS as unidades, somando sobre o estado atual (jogador
  // inclusive; NPC mantém os +10% dele por baixo: efetivo NPC =
  // tabela × 0,5 × 1,1 × 1,15, jogador = tabela × 0,5 × 1,15).
  // Calibração dele, diferença de cada tipo preservada.
  const ALL_SPEED_MULT = 1.15;
  const unitSpeedPx = (kind, run, npc) => {
    const f = MOVE_FRAMES_SPEED[kind] || MOVE_FRAMES_SPEED.hool;
    // diferença de cada tipo preservada: multiplica a tabela
    return 20 * LOGIC_FPS_REAL / (run ? f.run : f.walk) * MOVE_SPEED_MULT *
      ALL_SPEED_MULT * (npc ? NPC_SPEED_MULT : 1);
  };
  // NPC = quem não é jogador humano: CPU rival, polícia, inocente
  // e dono de loja. Unidade de jogador humano não muda.
  const isNpcUnit = (st, u) => u.owner === "police" ||
    u.owner === "innocent" || u.owner === "shopowner" ||
    !!(st.players.find(p => p.id === u.owner) || {}).cpu;
  const ATK_RANGE = 30;         // px (com dy×2, projeção isométrica)
  const AGGRO_RANGE = 115;
  /* Desmaio por consciência (0.8.10 rodada 2, CONFIRMADO 0x1000c150):
     cai com Cons <= 0,05 (<=5 aqui), acorda com Cons >= 0,5 (>=50),
     sem cura de Hp ao acordar; regen +0,001/frame de lógica
     (0,1 ponto/frame ≈1,205/s), sem atraso. De 5 até 50 são ~450
     frames ≈37 s (chute até o piso: ~500 frames ≈41 s) — saiu o
     timer fixo de 8 s e o levantar com Cons cheia/stamina 20/
     Fear-Age metade, que era o restore do bordel (ver RESTORE).
     PlanOut de bêbado é tropeço curto separado: Fall por tipo
     (frames abaixo) + 4 Out ≈9–15 frames. Stamina: STAM_COST. */
  const CONS_DOWN_AT = 5, CONS_WAKE_AT = 50;
  const CONS_REGEN_PER_FRAME = 0.1; // pontos/frame (0,001 × 100)
  const CONS_REGEN_PER_S = CONS_REGEN_PER_FRAME * LOGIC_FPS_REAL;
  const FALL_FRAMES = { rat: 5, raver: 7, supporter: 8, suit: 5,
    police: 7, riot: 7, biker: 8, skin: 1, bulch: 8, leader: 11,
    chick: 6, hool: 9, owner: 8, innocent: 8 }; // default 8
  const drunkFallSec = kind =>
    ((FALL_FRAMES[kind] || 8) + 4) / LOGIC_FPS_REAL; // PlanOut
  /* Stamina original (0.8.10, movement_stamina): custo por MOVE,
     débito = custo/fator da classe (TYPES.stam), aqui em pontos
     0..100 (= 100× o float 0..1). Run +0,01/célula, Walk −0,005/
     célula (recupera), Fist/Weapon/Molotov +0,10, Kick +0,07,
     Throw +0,02, Rest −0,01. GATE confirmado: sem stamina p/ o
     custo, corrida vira Walk e qualquer outro move vira Rest
     (não bate). Passiva 1×/s no tick psíquico:
     Stamina += 0,01×F×(1−Stamina) + 0,2×Dope (teto 1). */
  const STAM_COST = { run: 1, walk: -0.5, fist: 10, weapon: 10,
    kick: 7, throw: 2, molotov: 10, rest: -1 }; // pontos ×(1/F)
  const stamCost = (kind, move) =>
    STAM_COST[move] / ((TYPES[kind] && TYPES[kind].stam) || 1);
  // Proteção da IA (pedido do Diego): NPC atacado revida e aliados do
  // mesmo time perto vão proteger. Raio/tempo são palpite declarado.
  const PROTECT_RADIUS = 260;   // px iso em volta do colega atacado
  const PROTECT_REACT_S = 0.25; // s para reagir ao primeiro golpe
  /* Canto (chant): manual confirma o botão no radial e o efeito —
     "Get your selection chanting to raise loyalty of your group and
     supporters" e a lealdade dos supporters só sobe com um líder
     cantando na vizinhança direta. Animação é a ação C (primeira do
     conjunto) de cada tipo nos dados extraídos. Taxa/raio/inicial de
     lealdade NÃO decifrados: palpites declarados, sem deserção ainda. */
  const CHANT_RADIUS = 260;     // px iso em volta do líder — palpite
  const CHANT_LOYALTY_RATE = 2; // pontos/s de lealdade — palpite
  const LOYALTY_START = 75;     // 0.8.3: Loyalty nasce 0,75 (confirmado);
                                // aqui escala 0..100, motivação = loyalty/100
  /* IA original (0.8.3, Diego aprovou implementar; fear_anger/ANALISE.md):
     sem berserk/limiar simples — Anger/Fear/Carefulness são motivações
     de plano competindo com a ordem do jogador (motivação = Loyalty).
     Confirmado: ataque espontâneo Anger>Carefulness, inimigo <10 tiles,
     m=(Anger-k*Care)*(10-dist)/10 (k=2 contra polícia), faixas
     0,2 tijolo / 0,35 andar / 0,6 correr; fuga motivação
     (11-dist)*Fear*0,1, corre se >0,5; Carefulness=max(0,E-0,5S) da
     percepção 1x/s; contágio de Anger 20%/tick; fatores por classe
     abaixo. Poder percebido CONFIRMADO (0.8.10 rodada 2, slot
     +0x100): poder = HealthDamage+ConsDamage da arma atual
     (grade>0) ou do golpe base; contribuição = poder×Hp/distância
     em tiles (dist 0 vira 0,1); aliado soma sem dividir. Reação ao
     dano usa o cons damage já com o fator do atacante
     (0,7×Anger+0,7; líder 1,0; depois Anger do atacante ×0,8).
     Polícia/riot sem fuga/ataque espontâneo (think só ambient);
     Fear deles pela fórmula MEUnit. */
  const ANGER_FACTOR = { rat: 2.0, raver: 1.75, biker: 1.5, suit: 1.2,
    police: 1.2, riot: 1.2, leader: 1.0, hool: 0.9, bulch: 0.85,
    chick: 0.8, supporter: 1.0, skin: 1.0, owner: 0, innocent: 0 };
  const FEAR_FACTOR = { owner: 2.0, bulch: 1.5, supporter: 1.5,
    chick: 1.2, rat: 1.0, raver: 1.0, leader: 1.0, hool: 0.8,
    police: 0.8, riot: 0.8, biker: 0.75, suit: 0.6, skin: 1.0, innocent: 1.0 };
  const TILE_PX = 20; // dist2 iso /20 = tiles (célula 20x10)
  const PUB_INCOME = 300 / 60;  // €5/bar a cada 12 frames = 300/min (manual MP); SÓ setup MP — História/SP não tem (0.8.10)
  const PUB_CAPTURE_S = 5;      // s parado na porta sem contestação para dominar — palpite
  const PUB_RADIUS = 78;        // px (dy×2) em volta da porta
  /* Pub por dentro (manual: unidades dentro, recrutar/supporters/rodada).
     Capacidade não achada nos registros/manual: 12 é PALPITE declarado
     (2 grupos de 6), constante única fácil de ajustar com dado novo.
     Rodada decifrada no Logix: slider em euros, padrão €50, passo €50,
     máximo €500 confirmado pela geometria do slider (0.7.8), debita do
     jogador, 1/4 vai ao caixa do pub, SupporterBeer acumula e cada €100
     gera 1 supporter (resto guardado); Beer de TODOS os contidos (sem
     filtro de dono, divisor = total de contidos) += fator da classe ×
     (valor/contidos inteiro) × 0,02, teto 1,0, sem curar vida. */
  const PUB_CAPACITY = 20; // MaxCarry genérico confirmado (0.8.11); era 12 palpite
  /* Estoque do pub (0.8.10 rodada 2, CONFIRMADO CountAvailableHC/
     AddAvailableHC): finito POR TIPO (tipos 1,2,7,8,9,12 do
     PubInfo; cruzando com os tipos recrutáveis daqui: rat, raver,
     biker, bulch, hool — o tipo 8 não foi cruzado com nome e
     líder/supporter não têm contador lido, então seguem sem
     estoque) e reposição capa em 10/tipo. Estoque inicial por
     fase é serializado e NÃO fechou: inicial 5/tipo e reposição
     +1/tipo a cada 60 s são PALPITE rotulado (mecanismo é o dado). */
  const PUB_STOCK_KINDS = ["rat", "raver", "hool", "biker", "bulch"]; // skin (tipo 8) fora por hora (Diego, 21 dez 2026 22:25)
  const PUB_STOCK_START = 4, PUB_STOCK_CAP = 10, PUB_STOCK_RESTOCK_S = 60;
  // estoque inicial 4/tipo: print original do Diego (23:39, painel
  // do pub AVAILABLE UNITS 04 em cada retrato); teto 10 confirmado
  const BEER_DEFAULT = 50, BEER_STEP = 50, BEER_MAX = 500;
  // Fatores confirmados (slot +0x174 por classe): chick 2,0 e
  // police/riot 0,9 corrigidos na 0.7.8 (riot = classe Police, hipótese);
  // innocent = MEUnit 0,9; owner = base HLUnit 2,0.
  const BEER_FACTOR = { leader: 1.0, rat: 1.5, raver: 1.75, hool: 1.25,
    biker: 0.75, bulch: 0.5, supporter: 1.4, chick: 2.0, police: 0.9,
    riot: 0.9, owner: 2.0, innocent: 0.9, suit: 1.25, skin: 2.0 };
  /* Efeitos reais do Beer (0.7.8, confirmado nos bytes — beer_effects):
     NÃO há resistência a dano (varredura completa: nenhuma leitura de
     Beer em combate; o palpite de −35% saiu). Tick psíquico 1×/12
     frames (~1×/s, escalonado por id), nesta ordem: Fear/Anger ×0,95;
     Beer −= 0,001 (piso 0); Fear −= 0,1×Beer (piso 0); Anger +=
     0,08×Beer (teto 1); Cons −= Cons×Beer×0,001 (aqui cons é 0..100,
     equivalente). Mesmo tick, só hardcore+supporter (+chick, subclasse
     HardCore): Beer > 0,3 → chance 0,01×Beer de canto espontâneo;
     senão Beer > 0,8 → chance adicional 0,01×Beer de queda/desmaio
     (PsychicPlanOut). Polícia/inocente sofrem o tick mas não cantam
     nem caem de bêbados. Fear/Anger ainda NÃO alimentam fuga/berserk
     aqui: os limiares de IA são hipótese aberta (não inventar). */
  const BEER_DECAY = 0.001, BEER_FEAR_CUT = 0.1, BEER_ANGER_GAIN = 0.08;
  const BEER_CONS_DRAIN = 0.001, EMOTION_DECAY = 0.95;
  const BEER_CHANT_MIN = 0.3, BEER_FALL_MIN = 0.8, BEER_PLAN_CHANCE = 0.01;
  // duração do canto espontâneo: período do plano não fechado em
  // segundos — calibração declarada (mesmos 6 s do canto ordenado no SP)
  const DRUNK_CHANT_S = 6;
  const BEER_HARDCORE = ["leader", "rat", "raver", "hool", "biker",
    "bulch", "chick", "suit"]; // subclasses HardCore (parâmetro 7 + planos)
  const beerPlanKind = kind => BEER_HARDCORE.includes(kind) ||
    kind === "supporter";
  /* Hold The Cup / Drink It! (0.7, manual interfaceGAMEPLAY): taça no
     meio do nível, ícone sobre a cabeça de quem segura, cai ao morrer,
     roubo no primeiro contato corporal ao atacar, 1 ponto por segundo
     de posse; Drink It! conta o dinheiro gasto em cerveja dos hardcore
     dentro do pub. Ambos com limite de score/tempo. PALPITES: raio de
     coleta/contato da taça e ritmo da CPU bebendo. */
  const CUP_PICKUP_R = 36, CUP_STEAL_R = 36;
  /* Dope/bordel/break-in (manual; dope/restore/flirt fechados na
     escavação 0.8.10 rodada 2): DOPE CONFIRMADO — dose soma
     0,33×fator×doses (AddDope 0x10014240; saiu o palpite 0,35),
     decai 0,001/tick psíquico, na passiva Stamina += 0,2×Dope,
     ≥1,15 MATA (overdose); 3 doses = 0,99, a 4ª mata. O fator
     por classe (slot +0x178) NÃO fechou: fator 1 p/ todos é
     hipótese rotulada (dopeFactor). Sem buff de dano/velocidade.
     RESTORE do bordel/sexshop CONFIRMADO (0x100142b0): €25,
     caixa +€6, Hp += 60% do faltante (enche se Hp>92), Cons
     cheia, Stamina FIXA em 20 (não cobra), Fear/Anger metade.
     NÃO é ao levantar do desmaio. Saquear sexshop aplica restore
     nos hardcore contidos antes de transferir o caixa
     (HLTSexShop::TakeMoney). FLIRT CONFIRMADO: alcance <=8 tiles
     =160px; limite de alvos por grade da chick 2/4/8 (grade 0
     aqui — chick não faz upgrade de arma); duração do controle
     NÃO fechou: FLIRT_S 10 s segue PALPITE rotulado. */
  const PILL_COST = 100, DOPE_DOSE = 0.33, DOPE_DECAY = 0.001,
        DOPE_OVERDOSE = 1.15;
  const dopeFactor = kind => 1; // slot +0x178 por classe: não fechou
  const addDope = (u, doses) => {
    u.dope = (u.dope || 0) + DOPE_DOSE * dopeFactor(u.kind) * (doses || 1);
  };
  const RESTORE_COST = 25, RESTORE_STAM = 20;
  const FLIRT_S = 10, FLIRT_RANGE = 8 * TILE_PX; // 160 px iso
  const FLIRT_MAX_TARGETS = [2, 4, 8]; // por grade da chick (0/1/2+)
  const flirtMaxTargets = u =>
    FLIRT_MAX_TARGETS[Math.min(2, u.weapon || 0)];
  /* Vida dos prédios (confirmado no Logix.dll/manual): Hp serializado
   1.0 em todos (=100 aqui), dano ao prédio 0.1 por golpe reduzido por
   (1-armour): loja comercial armour 0.6 -> 25 golpes; weaponshop
   armour 0.9 -> 100 golpes. Caixa nasce em 1 e enche com compras de
   inocentes (€10-55) no original; sem inocentes no MP, o loot fixo é
   palpite — weaponshop maior pelo risco (manual: "a lot of money"). */
  const SHOP_HP = 100, SHOP_LOOT = 300, SHOP_HIT = 10, SHOP_ARMOR = 0.6;
  /* Prédios genéricos saqueáveis (Diego, 18 dez 2026: todo sprite
     de edifício — prédio, loja e casa). Armour do manual:
     residencial 0.5, comercial 0.6, dope 0.9; genérico/misc usa o
     default 0.5 do config decifrado. Loot fixo é palpite declarado
     (caixa original é dinâmico): casa rende menos que loja
     (manual), dope/hotel mais pelo risco/valor. */
  const BUILDING_STATS = {
    shop:  { label: "Loja",        armor: 0.6, loot: 300 },
    home:  { label: "Casa",        armor: 0.5, loot: 150 },
    misc:  { label: "Prédio",      armor: 0.5, loot: 200 },
    pdept: { label: "Delegacia",   armor: 0.5, loot: 200 },
    sex:   { label: "Bordel",      armor: 0.9, loot: 600 }, // armour manual 0.9; loot palpite
    dope:  { label: "Loja de dope", armor: 0.9, loot: 600 },
    hotel: { label: "Hotel",       armor: 0.5, loot: 400 },
  };
  const buildingStats = kind => BUILDING_STATS[kind] || BUILDING_STATS.misc;
  const LOOT_TICK_S = 0.9, LOOT_PER_TICK = 18; // legado: saque agora é integral (0.6)
  /* Inocentes + caixa dinâmico (0.6, decifrado no Logix): caixa do
     prédio nasce em €1, enche com compras de inocentes de €10–55;
     em prédios especiais (armas/dope/bordel/pub) só 1/4 da venda vai
     ao caixa; sem teto achado. Saque transfere o caixa INTEIRO de
     uma vez. Estados INTACT/OPENED/TRASHED/REPAIRING; reparo devolve
     o prédio intacto com caixa €1. PALPITES: nº de inocentes, ritmo
     de compra/passeio, tempo de reparo (45 s) e fuga. */
  const BUY_MIN = 10, BUY_MAX = 55, SPECIAL_SHARE = 0.25;
  const REPAIR_S = 120, INNOCENT_FLEE_R = 130; // 0.8.4 reparo ~120 s (estados 2+3, building_money)
  const innocentCount = shops => Math.max(6, Math.min(16, Math.round(shops / 6)));
  const POLICE_COUNT = 6;       // palpite (MP); Diego 22 dez: aumentar um pouco (era 4)
  /* Prisão/van/riot (manual unitsOTHER/unitsVEHICLES): polícia
     prende, riot atira gás, presos vão para as vans (15 passageiros
     no manual). PALPITES rotulados que NÃO fecharam na escavação:
     3 riot por partida, vida/armor da van (serializados na fase),
     estado do preso ao libertar (Jailed/BringIn não fixam 30 —
     saiu o volta-com-30; mantém Hp/Cons atuais). Preso na van
     conta como vivo/resgatável.
     GÁS (0.8.10 rodada 2, CONFIRMADO HLPropagatorTearGas) —
     CORREÇÃO do achado da 0.8.2: a arma tem dano 0/0 na tabela,
     mas o PROPAGADOR drena Cons: raio SplatRange 5 tiles=100px,
     duração 125 frames ≈10,4 s, dentro da nuvem Cons -=
     0,02×(1−Dope) por frame de lógica (2 pontos/frame ≈24,1/s
     aqui), sem dano de Hp; dono 3 (polícia/riot) imune. A
     dispersão da 0.8.2 coexiste como reação (sair da nuvem);
     queda/fuga vêm dos sistemas normais. Cadência do propagador
     por frame é inferida (hipótese registrada). Um tiro por
     ordem do riot; reemissão é do bot (não fechou) — aqui o bot
     não empilha nuvem sobre nuvem (adaptação rotulada). */
  const RIOT_COUNT = 4, VAN_HP = 100, VAN_CAPACITY = 20; // Hp1,0/MaxCarry20 confirmados (0.8.11); riot 3->4 (Diego 22 dez)
  const GAS_RANGE = 300;              // AttackRange 15 tiles
  const GAS_RADIUS = 5 * TILE_PX;     // SplatRange 5 tiles = 100px
  const GAS_CLOUD_S = 125 / LOGIC_FPS_REAL; // Duration 125 frames
  const GAS_COOL = 0.67;              // duração do move (8f)
  const GAS_CONS_DRAIN_PER_FRAME = 2; // 0,02 × 100 pontos
  const GAS_CONS_DRAIN_PER_S = GAS_CONS_DRAIN_PER_FRAME * LOGIC_FPS_REAL;
  /* Alarme de loja comercial (Diego aprovou 21 dez 2026 19:17):
     CONFIRMADO no manual original — loja comercial tem alarme e a
     polícia reage ao saqueador ("They have an alarm, so watch out,
     the police isn't that kind to 'shoplifters'") — e no Logix.dll
     o plano PsychicPlanInvestigateAlarm é exclusivo da polícia
     (MEUnit; nos hooligans é stub). Quebrar a loja ou entrar para
     saquear dispara o chamado e a polícia mais perto vai INVESTIGAR
     a loja: desloca até a porta, espera quem está dentro sair (não
     esquece como antes) e reage ao saqueador ao sair. PALPITES
     rotulados (chamador/números moram no bot do executável, ainda
     não lido): raio do chamado, atraso, quantos respondem e a
     memória do alarme depois da saída. */
  /* Calibração Diego 22 dez 2026 19:16: policiais um pouco mais
     agressivos na reação ao feito do jogador, jogo um pouquinho
     mais difícil — só os números-palpite de reação sobem (alarme
     mais rápido, um respondente a mais, memória e alcance
     maiores); dano/velocidade/gás confirmados intactos, sem
     quebrar o tutorial (missão 1). */
  const ALARM_RADIUS = 1500;   // px iso — palpite (era 1200)
  const ALARM_DELAY_S = 1;     // s até responder — palpite (era 2)
  const ALARM_RESPONDERS = 3;  // policiais/riot mais perto — palpite (era 2)
  const ALARM_MEMORY_S = 35;   // s de memória do chamado — palpite (era 25)
  const ALARM_SUSPECT_R = 340; // px iso da porta p/ reagir — palpite (era 280)
  const POLICE_REACT_R = 380;  // px iso p/ reagir a briga perto — palpite (era 300)
  // Brickturret do manual: posicionar numa pilha de tijolos e defender a
  // área arremessando. Alcance confirmado no Logix (0.8.9 refeita,
  // Diego pediu comparar): HLWeapon slot 53 "Brick" tem AttackRange
  // 15 (a6 do ctor 0x1002bb80, getter 0x1002bca0), o mesmo campo/
  // valor das armas de alcance (pistola/explosivos/gás). As
  // coordenadas originais são células KM e dist2() já é a distância
  // KM x20 (dx px, dy px x2; célula 20x10), logo 15 células =
  // 300 px iso. Era 190 px (palpite) — curto demais.
  // Dano/ciclo CONFIRMADOS (0.8.10 rodada 2): Brick índice 53 é
  // 18 saúde / 40 consciência (saiu o dano 5 da torre). Ciclo da
  // torre: pegar põe timer 0,3+0,5×rand, arremessar põe
  // 0,4+rand; timer decrementa 0,1/execução do plano. Convertendo
  // execução=frame de lógica (hipótese registrada): espera =
  // timer/0,1 frames. ThrowBrick comum: 0,2+0,25×rand. Voo do
  // projétil segue palpite declarado.
  const TURRET_RADIUS = 36; // Diego: círculo só na área dos tijolos     // px iso em volta da pilha (área da torre)
  const BRICK_ATTACK_RANGE_CELLS = 15; // HLWeapon Brick AttackRange
  const TURRET_RANGE = BRICK_ATTACK_RANGE_CELLS * TILE_PX; // 300 px iso
  const TURRET_DMG = 18, TURRET_CONS = 40; // Brick 18/40
  const turretPickupCool = rng => (0.3 + 0.5 * rng()) / 0.1 / LOGIC_FPS_REAL;
  const turretThrowCool = rng => (0.4 + rng()) / 0.1 / LOGIC_FPS_REAL;
  const brickThrowCool = rng => (0.2 + 0.25 * rng()) / 0.1 / LOGIC_FPS_REAL;
  const TURRET_FLIGHT = 0.45;   // s de voo do tijolo
  /* Guardas do estádio, fase 1 História (Diego, 21 dez 2026):
     "quem está dentro do estadio (começa parado proximo da fase de
     avanço) deve continuar lá para proteger a area do jogador, se o
     jogador entrar na area de vitória o jogo vai acabar. Por isso
     essas unidades ficam lá" — posto fixo na praça do estádio:
     não saem para resgatar preso, capturar pub nem perseguir longe;
     defendem a área e voltam ao posto. Raio de defesa é calibração
     nossa (px iso a partir do posto inicial). */
  const GUARD_LEASH = 360;
  // Menu radial da loja (manual): Throw bricks só perto de pilha de
  // tijolos. Dano 18 é o dano de saúde do Brick nos registros HLWeapon;
  // alcance/cooldown/voo reusam os palpites da torre. Sem pilha perto
  // (ou loja fora do alcance a partir dela), o comando é recusado.
  const BRICK_SHOP_DMG = 18;
  const BRICK_PILE_NEAR = 48;   // px iso: área de slots em volta da pilha
  /* Tijolo na mão (Diego, 18 dez 2026; coleta corrigida em
     21 dez 2026): só arremessa quem coletou tijolo na torre; cada
     arremesso fora dela consome 1. Passar por cima/perto da área
     NÃO coleta — coleta só ao clicar na área de torre/pilha e
     entrar em posição; na torre a pilha repõe e, ao sair, a
     unidade leva 1 pedra. */
  const BRICK_CAPACITY = 1;
  const BRICK_COLLECT_RADIUS = 48; // coerente com o círculo desenhado // px iso em volta da pilha
  /* Loja de armas (HLTWeaponShop): arma de cada tipo, dano de saúde e
     preço dos 3 níveis decifrados do manual + HLWeapon no Logix.dll
     (saúde E consciência por nível, decifradas).
     Supporter/polícia não têm compra (preço 0 nos registros);
     chick não faz upgrade (confirmado). MUNIÇÃO CONFIRMADA
     (0.8.10 rodada 2): tetos líder 6 / hooligan 3; comprar arma
     que usa munição garante mínimo 3 balas (líder NÃO enche até
     6); recarga na loja enche até o teto cobrando POR BALA
     faltante — líder €15/bala, hooligan 83/250/500 conforme a
     grade (preço do explosivo/3); caixa recebe custo/4.
     AmmoCost=666 NÃO apareceu nos caminhos reais: saiu como
     preço de recarga. Biker 6 usos da corrente é pedido de Diego
     (manual não registra); recarga dele a €15/bala é palpite
     rotulado. Demais corpo a corpo infinitas; sem munição volta
     ao ataque base. */
  const WEAPONS = {
    leader: { name: "Pistola",    en: "Gun",      ranged: "gun",
              dmg: [100, 170, 400], cons: [0, 0, 0], price: [700, 1000, 1500], ammoMax: 6 },
    rat:    { name: "Faca",       en: "Knife",    ranged: null,
              dmg: [10, 15, 20], cons: [10, 35, 40], price: [25, 50, 100] },
    raver:  { name: "Cassetete",  en: "Bludgeon", ranged: null,
              dmg: [10, 15, 20], cons: [10, 35, 40], price: [25, 50, 100] },
    hool:   { name: "Explosivos", en: "Explosives", ranged: "explosive",
              dmg: [60, 100, 150], cons: [150, 100, 200], price: [250, 750, 1500], ammoMax: 3,
              radiusCells: [3, 4, 3] }, // SplatRange 3/4/3 (escavação corrigiu o 3/4/5)
    biker:  { name: "Corrente",   en: "Chain",    ranged: null,
              dmg: [15, 25, 30], cons: [30, 45, 50], price: [50, 100, 150], ammoMax: 6 },
    bulch:  { name: "Clava",      en: "Bludgeon", ranged: null,
              dmg: [20, 30, 42], cons: [40, 50, 70], price: [50, 100, 150] },
  };
  // preço por bala faltante na recarga (confirmado; biker palpite)
  const AMMO_PER_BULLET = { leader: 15, hool: [83, 250, 500], biker: 15 };
  const ammoReloadCost = u => {
    const w = weaponOf(u.kind);
    if (!w || !w.ammoMax || u.weapon < 1) return null;
    const missing = Math.max(0, w.ammoMax - (u.ammo || 0));
    const per = Array.isArray(AMMO_PER_BULLET[u.kind])
      ? AMMO_PER_BULLET[u.kind][u.weapon - 1] : AMMO_PER_BULLET[u.kind];
    return per === undefined ? null : { missing, per, total: missing * per };
  };
  /* AttackRange 15 células = 300 px iso; raio explosivo SplatRange
     3/4/3 células = 60/80/60 px (escavação corrigiu o 3/4/5 da
     rodada 1); cooldown = duração do move: pistola 15f=1,25 s,
     explosivo 10f=0,83 s (a 12 fps). Dano em área cai com
     1−min(1,dist/SplatRange)² e NÃO filtra dono (fogo amigo
     confirmado; gás só poupa polícia/riot). */
  const WEAPON_RANGE = 300;
  const GUN_COOL = 1.25;
  const EXP_COOL = 0.83;
  const EXP_RADIUS_PX = [60, 80, 60];
  WEAPONS.owner = { name: "Espingarda", en: "Shotgun", ranged: "gun",
                    dmg: [100, 100, 100], cons: [0, 0, 0], price: [0, 0, 0], ammoMax: 1 };
  const OWNER_SHOT_DMG = 100; // Gun nível 1 dos registros (manual: Shotgun)
  const OWNER_COOL = 13 / 12; // duração do move Weapon do dono (13f)
  const WEAPON_SHOP_HP = 100; // Hp 1.0 confirmado, igual às lojas
  const WEAPON_SHOP_ARMOR = 0.9; // manual interfaceBUILDINGS — confirmado
  const WEAPON_SHOP_LOOT = 900; // manual: "a lot of money" — valor palpite (3× a loja comum)
  const weaponOf = kind => WEAPONS[kind] || null;
  /* Soco/chute/arma (0.7.7, confirmado nos bytes — punch_kick/ANALISE.md):
     NÃO é aleatório nem alternância. A cada golpe o brain reavalia:
     alvo caindo/desmaiado (MoveFall/MoveOut) -> Kick 13 (10/20, vence
     até armado); senão grade de arma > 0 -> Weapon 11, grade 0 ->
     Fist 12. Conversões por classe: Leader/Hooligan Weapon->Fist no
     corpo a corpo (arma deles é alcance/explosivo, plano de tiro);
     Suit/Chick sempre Weapon (mesmo desarmado e com alvo caído);
     Police/Riot (MEUnit) só Fist/Kick aqui (Weapon é plano de tiro/
     gás); Skin/inocente/dono de loja: Attack é stub (retorna 32) —
     hipótese aberta se skin ataca por outro plano, não inventamos.
     Biker montado não ataca corpo a corpo no original; o MP não tem
     estado montado, então biker aqui é sempre a pé. Prédio por dentro
     (SubLoot): HardCore -> Kick, Suit -> Weapon; Supporter/MEUnit/
     base são stub nesse plano (buildingMove devolve null). Quebrar da
     porta/van/banco nas nossas engines é adaptação: quem já quebrava
     continua quebrando, com o gesto confirmado mais próximo
     (buildingGesture: chick Weapon, resto Kick) — rotulado adaptação.
     Duração do move por tipo em frames (movement_stamina/ANALISE.md);
     1 = default de move que o tipo não usa. Cooldown = duração do
     move, sem cooldown separado; conversão a 12 frames/s é a hipótese
     forte já registrada (manual), não constante dos bytes. */
  const LOGIC_FPS = 12;
  const MOVE_FRAMES = {
    leader: { fist: 6, kick: 6, weapon: 15 }, rat: { fist: 6, kick: 5, weapon: 12 },
    raver: { fist: 7, kick: 6, weapon: 8 }, hool: { fist: 10, kick: 8, weapon: 1 },
    biker: { fist: 8, kick: 9, weapon: 8 }, bulch: { fist: 7, kick: 8, weapon: 8 },
    supporter: { fist: 7, kick: 8, weapon: 1 }, suit: { fist: 9, kick: 8, weapon: 8 },
    chick: { fist: 1, kick: 1, weapon: 8 }, police: { fist: 8, kick: 8, weapon: 5 },
    riot: { fist: 9, kick: 7, weapon: 8 }, skin: { fist: 9, kick: 7, weapon: 1 },
    owner: { fist: 1, kick: 1, weapon: 13 }, innocent: { fist: 1, kick: 1, weapon: 13 },
  };
  const KICK_DMG = { hp: 10, cons: 20 }; // chute, todos os tipos (confirmado)
  const HARDCORE_KINDS = ["leader", "rat", "raver", "hool", "biker", "bulch"];
  function meleeMove(kind, targetDown, armed) {
    if (kind === "suit" || kind === "chick") return "weapon";
    if (kind === "police" || kind === "riot") return targetDown ? "kick" : "fist";
    if (kind === "skin" || kind === "innocent" || kind === "owner" || kind === "def")
      return null; // Attack stub no original
    if (targetDown) return "kick";
    if (kind === "leader" || kind === "hool") return "fist";
    return armed ? "weapon" : "fist";
  }
  function buildingMove(kind) { // SubLoot por dentro (confirmado)
    if (kind === "suit") return "weapon";
    if (HARDCORE_KINDS.includes(kind)) return "kick";
    return null; // supporter/MEUnit/base/chick: stub ou não rastreado
  }
  const buildingGesture = kind =>
    buildingMove(kind) || (kind === "chick" ? "weapon" : "kick"); // adaptação da porta
  const moveDurationSec = (kind, move) =>
    ((MOVE_FRAMES[kind] || MOVE_FRAMES.hool)[move] || 1) / LOGIC_FPS;
  const MOVE_LETTER = { fist: "P", kick: "K", weapon: "F" }; // animação original
  const isInside = u => u.insideShop !== null || u.insideWeapon !== null ||
    (u.insideLootWeapon !== null && u.insideLootWeapon !== undefined) ||
    (u.insidePub !== null && u.insidePub !== undefined) ||
    (u.insideService !== null && u.insideService !== undefined) ||
    (u.insideCar !== null && u.insideCar !== undefined) ||
    (u.insideVan !== null && u.insideVan !== undefined);
  /* Veículos/container: o Manta já foi transporte pilotável, mas
     Diego desativou a mecânica do automóvel por enquanto (22 dez
     2026 20:44): carro vira cenário como os outros, sem entrar,
     dirigir ou atropelar; visual, colisão do mapa e dano/quebra
     continuam. A trava única abaixo religa tudo depois, se ele
     pedir. Container Move840 é HLTPushableThing: só o bulch
     empurra (memória de Diego + classe Pushable). */
  const CAR_DRIVING_ENABLED = false;
  const CAR_CAPACITY = 5, CAR_SPEED = 150, CAR_HP = 300, PUSH_SPEED = 26 * 1.15; // push +15% junto (Diego 22 dez)

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist2 = (ax, ay, bx, by) => Math.hypot(bx - ax, (by - ay) * 2);
  /* Destravamento (Diego, 21 dez 2026 23:27): personagem preso na
     colisão vai dando a volta até achar caminho. Ponto de desvio
     determinístico: amostra em volta da unidade (raios crescentes,
     lado alternando a cada tentativa), exige ponto andável com
     linha livre até ele e prefere o que mais aproxima do destino
     sem voltar pelo mesmo bolso. */
  function detourPoint(st, u, dx, dy) {
    const attempt = (u._unstuckN = (u._unstuckN || 0) + 1);
    const baseAng = Math.atan2(dy - u.y, dx - u.x);
    let best = null, bestScore = 1e18;
    for (const r of [34, 52, 76, 108]) {
      for (let k = 0; k < 16; k++) {
        const side = attempt % 2 ? 1 : -1;
        const ang = baseAng + side * (k / 16) * Math.PI * 2;
        const x = u.x + Math.cos(ang) * r, y = u.y + Math.sin(ang) * r * 0.5;
        if (!st.nav.walkableAt(x, y)) continue;
        // nunca desviar para dentro da elipse do container: a
        // expulsão devolve a unidade à borda e vira loop preso
        if ((st.pushes || []).some(b =>
            ((x - b.x) / 56) ** 2 + ((y - b.y) / 34) ** 2 < 1)) continue;
        if (!st.nav.los(u.x, u.y, x, y, 3)) continue;
        const score = dist2(x, y, dx, dy) + r * 0.35 + k * 6;
        if (score < bestScore) { bestScore = score; best = [x, y]; }
      }
      if (best) break;
    }
    return best;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const dirOf = (dx, dy) => (((Math.round(Math.atan2(-dx, dy * 2) / (Math.PI / 4)) + 4) % 8) + 8) % 8;

  /* ---------------- depurador F2: linhas de colisão ----------------
     A linha desenhada define os quadrados vermelhos: as células 20×10
     atravessadas pelos segmentos viram bloqueio (mode "block") ou são
     liberadas (mode "free", inclusive da máscara original). A ordem das
     linhas importa: máscara final = original + block − free, em ordem.
     A mesma rasterização roda no app (prévia) e na simulação do host. */
  const DEBUG_MAX_LINES = 200, DEBUG_MAX_POINTS = 200;
  /* Colisões embutidas do mapa (map.embeddedDebugLines): edições do
     depurador que Diego aprovou como permanentes — fase 1 História,
     8 edições enviadas em 21 dez 2026 (colisoes-st1-v0.7.12.json).
     Aplicadas sempre, antes das linhas do depurador da partida, sem
     importar arquivo; limpar o depurador não as apaga. */
  function embeddedDebugLines(map) {
    return validateDebugLines(map && map.embeddedDebugLines, map);
  }
  function validateDebugLines(lines, map) {
    if (!Array.isArray(lines)) return [];
    const maxX = map && map.map_px ? map.map_px[0] : 10000;
    const maxY = map && map.map_px ? map.map_px[1] : 10000;
    const out = [], seen = new Set();
    for (const raw of lines.slice(0, DEBUG_MAX_LINES)) {
      if (!raw || typeof raw !== "object") continue;
      if (raw.mode !== "block" && raw.mode !== "free") continue;
      if (!Array.isArray(raw.points) || !raw.points.length) continue;
      const points = [];
      for (const pt of raw.points.slice(0, DEBUG_MAX_POINTS)) {
        const x = Array.isArray(pt) ? +pt[0] : +pt.x;
        const y = Array.isArray(pt) ? +pt[1] : +pt.y;
        if (!Number.isFinite(x) || !Number.isFinite(y)) { points.length = 0; break; }
        const p = [Math.round(clamp(x, 0, maxX)), Math.round(clamp(y, 0, maxY))];
        const last = points[points.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) points.push(p);
      }
      if (!points.length) continue;
      let id = typeof raw.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw.id)
        ? raw.id : "line-" + (out.length + 1);
      while (seen.has(id)) id += "-x";
      seen.add(id);
      out.push({ id, mode: raw.mode,
        shape: raw.shape === "polygon" && points.length >= 3 ? "polygon" : "line",
        width: [1, 2, 3].includes(raw.width | 0) ? raw.width | 0 : 1,
        points });
    }
    return out;
  }
  function rasterizeDebugLine(line, gw, gh) {
    const cells = new Set();
    if (!line || !Array.isArray(line.points) || !line.points.length) return cells;
    const width = [1, 2, 3].includes(line.width | 0) ? line.width | 0 : 1;
    const offsets = width === 1 ? [[0, 0]]
      : width === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]]
      : [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0],
         [-1, 1], [0, 1], [1, 1]];
    const mark = (x, y) => {
      const gx = Math.floor(x / CW), gy = Math.floor(y / CH);
      for (const [dx, dy] of offsets) {
        const nx = gx + dx, ny = gy + dy;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh) cells.add(ny * gw + nx);
      }
    };
    const pts = line.points.map(pt => Array.isArray(pt) ? pt : [pt.x, pt.y]);
    if (line.shape === "polygon" && pts.length >= 3) {
      // área fechada (ex.: colisão poligonal importada do SP v3):
      // bloqueia/libera as células cujo centro cai dentro do polígono
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const gx0 = Math.max(0, Math.floor(Math.min(...xs) / CW));
      const gx1 = Math.min(gw - 1, Math.floor(Math.max(...xs) / CW));
      const gy0 = Math.max(0, Math.floor(Math.min(...ys) / CH));
      const gy1 = Math.min(gh - 1, Math.floor(Math.max(...ys) / CH));
      for (let gy = gy0; gy <= gy1; gy++)
        for (let gx = gx0; gx <= gx1; gx++)
          if (pointInPoly(gx * CW + CW / 2, gy * CH + CH / 2, pts))
            cells.add(gy * gw + gx);
      return cells;
    }
    if (pts.length === 1) mark(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      for (let k = 0; k <= n; k++)
        mark(ax + (bx - ax) * k / n, ay + (by - ay) * k / n);
    }
    return cells;
  }
  function applyDebugLines(baseWalk, lines, gw, gh) {
    const walk = Uint8Array.from(baseWalk);
    for (const line of lines || []) {
      const v = line.mode === "free" ? 1 : 0;
      for (const idx of rasterizeDebugLine(line, gw, gh)) walk[idx] = v;
    }
    return walk;
  }

  /* ----- arquivo de edições de colisão (editor manual, Diego) -----
     Formato estável v2, um arquivo por mapa/fase, para Diego desenhar
     no depurador, exportar, enviar no chat e a edição ser embutida na
     versão seguinte (ou reimportada para conferir). Coordenadas em px
     do mapa (origem no canto superior esquerdo); células 20×10.
     edits[]: {id, mode:"block"|"free", shape:"line"|"polygon",
     width:1|2|3 (só linha), points:[[x,y],...]} — "block" adiciona
     colisão, "free" remove colisão (inclusive da máscara original),
     aplicadas na ordem sobre a máscara. Importar é estrito: arquivo
     de outro mapa ou inválido é recusado inteiro, sem aplicar nada.
     O formato antigo {version:1, maps:{mp1:[linhas]}} continua aceito
     se contiver o mapa atual. */
  const COLLISION_FORMAT = "hooligans-collision-edits";
  function buildCollisionExport(map, lines, gameVersion, exportedAt) {
    const edits = validateDebugLines(lines, map);
    return {
      format: COLLISION_FORMAT, version: 2, game: "HooligansRTS",
      gameVersion: String(gameVersion || ""),
      exportedAt: exportedAt || new Date().toISOString(),
      mapId: map ? map.id : "", mapTitle: map ? (map.title || map.id) : "",
      map: map ? { id: map.id, title: map.title || map.id,
                   file: map.file || "" } : null,
      coordinates: "map pixels, origin top-left; logical cells 20x10",
      counts: { total: edits.length,
        block: edits.filter(l => l.mode === "block").length,
        free: edits.filter(l => l.mode === "free").length },
      edits,
    };
  }
  function strictDebugLines(lines, map) {
    // como validateDebugLines, mas recusando em vez de descartar em
    // silêncio: importar arquivo errado não pode aplicar metade dele
    const fail = error => ({ ok: false, error });
    if (!Array.isArray(lines)) return fail("a lista de edições não é uma lista.");
    if (lines.length > DEBUG_MAX_LINES)
      return fail("edições demais (" + lines.length + " > " + DEBUG_MAX_LINES + ").");
    const maxX = map && map.map_px ? map.map_px[0] : 10000;
    const maxY = map && map.map_px ? map.map_px[1] : 10000;
    const seen = new Set();
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i], where = "edição " + (i + 1);
      if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return fail(where + " não é um objeto.");
      if (raw.mode !== "block" && raw.mode !== "free")
        return fail(where + ": mode tem de ser \"block\" ou \"free\".");
      const shape = raw.shape === undefined ? "line" : raw.shape;
      if (shape !== "line" && shape !== "polygon")
        return fail(where + ": shape tem de ser \"line\" ou \"polygon\".");
      if (raw.width !== undefined && ![1, 2, 3].includes(raw.width))
        return fail(where + ": width tem de ser 1, 2 ou 3.");
      if (raw.id !== undefined &&
          (typeof raw.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(raw.id)))
        return fail(where + ": id inválido.");
      if (raw.id !== undefined && seen.has(raw.id))
        return fail(where + ": id repetido (" + raw.id + ").");
      if (raw.id !== undefined) seen.add(raw.id);
      if (!Array.isArray(raw.points) || !raw.points.length ||
          raw.points.length > DEBUG_MAX_POINTS)
        return fail(where + ": points tem de ser lista de 1 a " +
          DEBUG_MAX_POINTS + " pontos.");
      if (shape === "polygon" && raw.points.length < 3)
        return fail(where + ": polígono precisa de pelo menos 3 pontos.");
      for (const pt of raw.points) {
        const x = Array.isArray(pt) ? pt[0] : pt && pt.x;
        const y = Array.isArray(pt) ? pt[1] : pt && pt.y;
        if (typeof x !== "number" || typeof y !== "number" ||
            !Number.isFinite(x) || !Number.isFinite(y))
          return fail(where + ": ponto sem coordenadas numéricas.");
        if (x < 0 || x > maxX || y < 0 || y > maxY)
          return fail(where + ": ponto (" + x + "," + y + ") fora do mapa " +
            (map ? map.id : "") + " (" + maxX + "×" + maxY + ").");
      }
    }
    return { ok: true, lines: validateDebugLines(lines, map) };
  }
  function parseCollisionImport(input, map) {
    const fail = error => ({ ok: false, error });
    if (!map) return fail("nenhum mapa aberto para importar.");
    let obj = input;
    if (typeof input === "string") {
      if (!input.trim()) return fail("arquivo vazio.");
      try { obj = JSON.parse(input); }
      catch (e) { return fail("não é JSON válido (" + e.message + ")."); }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj))
      return fail("o arquivo não contém um objeto de edições.");
    // formato antigo da caixa de texto: {version:1, maps:{mp1:[...]}}
    if (obj.version === 1 && obj.maps && typeof obj.maps === "object") {
      if (!Array.isArray(obj.maps[map.id]))
        return fail("arquivo antigo sem edições do mapa atual (" + map.id +
          "); ele traz: " + (Object.keys(obj.maps).join(", ") || "nenhum mapa") + ".");
      const strict = strictDebugLines(obj.maps[map.id], map);
      return strict.ok ? { ok: true, lines: strict.lines, mapId: map.id,
        gameVersion: "", legacy: true } : strict;
    }
    if (obj.format !== COLLISION_FORMAT)
      return fail("formato não reconhecido: esperado \"" + COLLISION_FORMAT +
        "\" (exporte pelo botão Exportar colisões do depurador).");
    if (obj.version !== 2)
      return fail("versão de formato " + JSON.stringify(obj.version) +
        " não suportada (esperado 2).");
    const fileMapId = typeof obj.mapId === "string" ? obj.mapId
      : obj.map && typeof obj.map.id === "string" ? obj.map.id : "";
    if (!fileMapId) return fail("arquivo sem mapId (mapa/fase).");
    if (fileMapId !== map.id)
      return fail("arquivo do mapa " + fileMapId +
        (obj.mapTitle ? " (" + obj.mapTitle + ")" : "") +
        ", mas o mapa aberto é " + map.id + " (" + (map.title || map.id) +
        "). Abra esse mapa/fase e importe de novo — nada foi aplicado.");
    const strict = strictDebugLines(obj.edits, map);
    return strict.ok ? { ok: true, lines: strict.lines, mapId: fileMapId,
      gameVersion: typeof obj.gameVersion === "string" ? obj.gameVersion : "",
      legacy: false } : strict;
  }

  /* -------- colisão diagonal isométrica (0.7.5, Diego) --------
     "as colisões devem ser diagonais, pois o jogo é isométrico.
     Alguns mapas tem colisões fantasma"
     Causas dos fantasmas: (1) retângulos extras da simulação em volta
     da âncora de prédio (3×4 células) e da grade (3 células) — a
     âncora muitas vezes fica na calçada, então bloqueava chão livre;
     (2) pegada do prédio rasterizada em células 20×10 — a faixa da
     fachada diagonal virava escada e a célula inteira bloqueava;
     (3) células isoladas/xadrez do KM (lampião, árvore, objeto
     pequeno) bloqueando o retângulo todo em rua/praça.
     Correção: map.walk volta a ser a máscara KM pura e a pegada vem
     como polígono diagonal em map.coll (paralelogramo isométrico da
     fachada, estruturas e estação de tile). O teste de ponto
     (walkableAt) interpola a máscara entre centros de célula
     (campo bilinear, limiar 0,5): a fronteira vira diagonal — o
     canto livre da célula bloqueada abre, o canto da célula livre
     encostado no prédio fecha (não corta a quina), e célula isolada
     vira um losango pequeno em volta do objeto. Grade/muro/mureta
     viram segmento fino diagonal (âncora até a outra ponta da base
     do sprite), não retângulo. A* continua na grade de centros
     (cellOK = KM sem centro dentro de polígono), determinístico. */
  function collPolys(map) {
    if (Array.isArray(map.coll) && map.coll.length) return map.coll;
    // mapas sintéticos/antigos sem coll: deriva da base+dir dos prédios
    const out = [];
    for (const prop of map.props || []) {
      if (!["shop", "pub", "weapon", "service", "building"].includes(prop.t) || !prop.base)
        continue;
      const [x0, , x1, y1] = prop.base;
      let p0, p1, vec;
      if (prop.dir === 1) { p0 = [x0, y1 - 40]; p1 = [x1, y1]; vec = [40, -20]; }
      else if (prop.dir === 7) { p0 = [x0, y1]; p1 = [x1, y1 - 40]; vec = [-40, -20]; }
      else { p0 = [x0, y1]; p1 = [x1, y1]; vec = [0, -40]; }
      out.push([p0, p1, [p1[0] + vec[0], p1[1] + vec[1]], [p0[0] + vec[0], p0[1] + vec[1]]]);
    }
    return out;
  }
  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi)
        inside = !inside;
    }
    return inside;
  }
  // índice espacial simples (baldes de 100 px) p/ polígonos e segmentos
  const EMPTY = [];
  function bucketIndex(items, bboxOf) {
    const B = 100, buckets = new Map();
    items.forEach((it, idx) => {
      const [x0, y0, x1, y1] = bboxOf(it);
      it._bb = [x0, y0, x1, y1];
      for (let by = Math.floor(y0 / B); by <= Math.floor(y1 / B); by++)
        for (let bx = Math.floor(x0 / B); bx <= Math.floor(x1 / B); bx++) {
          const k = (bx + 64) * 4096 + (by + 64);
          if (!buckets.has(k)) buckets.set(k, []);
          buckets.get(k).push(it);
        }
    });
    return (x, y) => buckets.get((Math.floor(x / B) + 64) * 4096 +
      (Math.floor(y / B) + 64)) || EMPTY;
  }
  function fenceSegs(map) {
    // grade/muro/mureta: segmento diagonal da âncora até a outra ponta
    // da base do sprite (inclinação isométrica ±1/2), espessura fina.
    const segs = [];
    for (const prop of map.props || []) {
      if (!/hek|muur|fence|barbwire|ruinwall|germanbridge/i.test(prop.res || ""))
        continue;
      const bb = prop.bb || [prop.ax - 20, prop.ay - 40, prop.ax + 20, prop.ay];
      const ex = (prop.ax - bb[0] > bb[2] - prop.ax) ? bb[0] : bb[2];
      segs.push([prop.ax, prop.ay, ex, prop.ay - Math.abs(ex - prop.ax) / 2]);
    }
    return segs;
  }
  function segDist(x, y, seg) {
    const dx = seg[2] - seg[0], dy = seg[3] - seg[1];
    const len2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - seg[0]) * dx + (y - seg[1]) * dy) / len2, 0, 1);
    return Math.hypot(x - (seg[0] + dx * t), y - (seg[1] + dy * t));
  }
  function navBaseWalk(map, opts) {
    const gw = map.grid.w, gh = map.grid.h;
    const base = new Uint8Array(gw * gh);
    map.walk.forEach((row, y) => {
      for (let x = 0; x < gw; x++) base[y * gw + x] = row[x] === "1" ? 1 : 0;
    });
    const polys = collPolys(map);
    if (polys.length) {
      const near = bucketIndex(polys, poly => [
        Math.min(...poly.map(pt => pt[0])), Math.min(...poly.map(pt => pt[1])),
        Math.max(...poly.map(pt => pt[0])), Math.max(...poly.map(pt => pt[1]))]);
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        if (!base[gy * gw + gx]) continue;
        const cx = gx * CW + CW / 2, cy = gy * CH + CH / 2;
        if (near(cx, cy).some(poly => cx >= poly._bb[0] && cx <= poly._bb[2] && cy >= poly._bb[1] && cy <= poly._bb[3] && pointInPoly(cx, cy, poly)))
          base[gy * gw + gx] = 0;
      }
    }
    // grade/muro fino: célula tocada pelo segmento sai do A*, senão a
    // aresta entre dois centros livres cruza a grade na diagonal
    const segs = (opts && opts.noFence) ? [] : fenceSegs(map);
    if (segs.length) {
      const nearSeg = bucketIndex(segs, seg => [
        Math.min(seg[0], seg[2]) - 12, Math.min(seg[1], seg[3]) - 12,
        Math.max(seg[0], seg[2]) + 12, Math.max(seg[1], seg[3]) + 12]);
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        if (!base[gy * gw + gx]) continue;
        const cx = gx * CW + CW / 2, cy = gy * CH + CH / 2;
        if (nearSeg(cx, cy).some(seg => segDist(cx, cy, seg) <= 10))
          base[gy * gw + gx] = 0;
      }
    }
    // portas/spawns nunca nascem dentro do bloqueio
    for (const prop of map.props || []) if (prop.door) {
      const gx = Math.floor(prop.door[0] / CW), gy = Math.floor(prop.door[1] / CH);
      if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) base[gy * gw + gx] = 1;
    }
    for (const sp of map.spawns || []) {
      const gx = Math.floor(sp.x / CW), gy = Math.floor(sp.y / CH);
      if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) base[gy * gw + gx] = 1;
    }
    return base;
  }
  function debugWalkRows(map, lines) {
    const gw = map.grid.w, gh = map.grid.h;
    const walk = applyDebugLines(
      applyDebugLines(navBaseWalk(map), embeddedDebugLines(map), gw, gh),
      validateDebugLines(lines, map), gw, gh);
    const rows = [];
    for (let y = 0; y < gh; y++) {
      let row = "";
      for (let x = 0; x < gw; x++) row += walk[y * gw + x] ? "1" : "0";
      rows.push(row);
    }
    return rows;
  }
  /* Aviso do depurador: as linhas desconectaram algum spawn ou porta de
     pub acessível? Não impede a edição, só avisa no painel. */
  function debugConnectivity(map, lines) {
    const nav = makeNav(map, lines), gw = nav.gw, gh = nav.gh;
    const targets = [];
    (map.spawns || []).forEach((s, i) =>
      targets.push({ kind: "spawn", index: i, x: s.x, y: s.y }));
    let pubIdx = -1;
    for (const p of map.props || []) {
      if (p.t !== "pub") continue;
      pubIdx++;
      if (p.access !== false)
        targets.push({ kind: "pub", index: pubIdx, x: p.door[0], y: p.door[1] });
    }
    const cellOf = t => [Math.floor(t.x / CW), Math.floor(t.y / CH)];
    const start = targets.find(t => nav.cellOK(...cellOf(t)));
    const seen = new Set();
    if (start) {
      const [sx, sy] = cellOf(start), stack = [[sx, sy]];
      seen.add(sy * gw + sx);
      while (stack.length) {
        const [cx, cy] = stack.pop();
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nav.cellOK(nx, ny) && !seen.has(ny * gw + nx)) {
            seen.add(ny * gw + nx); stack.push([nx, ny]);
          }
        }
      }
    }
    const disconnected = targets.filter(t => {
      const [gx, gy] = cellOf(t);
      return !nav.cellOK(gx, gy) || !seen.has(gy * gw + gx);
    });
    return { ok: disconnected.length === 0, disconnected };
  }

  /* ---------------- navegação (colisão diagonal + A*) ----------------
     map.walk = máscara KM pura (terreno andável E setor E sem
     ocupante); map.coll = polígonos diagonais da pegada. cellOK é o
     centro da célula (A*); walkableAt é o ponto exato com fronteira
     diagonal (ver bloco da colisão diagonal acima). As linhas do
     depurador F2 entram por cima da máscara de centros. */
  function makeNav(map, debugLines) {
    const gw = map.grid.w, gh = map.grid.h;
    const baseWalk = navBaseWalk(map);
    const sightWalk = navBaseWalk(map, { noFence: true }); // grade não cega tijolo/aggro
    const polys = collPolys(map);
    const nearPoly = bucketIndex(polys, poly => [
      Math.min(...poly.map(pt => pt[0])), Math.min(...poly.map(pt => pt[1])),
      Math.max(...poly.map(pt => pt[0])), Math.max(...poly.map(pt => pt[1]))]);
    const segs = fenceSegs(map);
    const exempt = [];
    for (const prop of map.props || []) if (prop.door) exempt.push(prop.door);
    for (const sp of map.spawns || []) exempt.push([sp.x, sp.y]);
    const nearExempt = bucketIndex(exempt, pt => [pt[0] - 14, pt[1] - 14, pt[0] + 14, pt[1] + 14]);
    const nearSeg = bucketIndex(segs, sg => [
      Math.min(sg[0], sg[2]) - 8, Math.min(sg[1], sg[3]) - 8,
      Math.max(sg[0], sg[2]) + 8, Math.max(sg[1], sg[3]) + 8]);
    const embedded = embeddedDebugLines(map);
    const embeddedWalk = applyDebugLines(baseWalk, embedded, gw, gh);
    let lines = validateDebugLines(debugLines, map);
    let walk = applyDebugLines(embeddedWalk, lines, gw, gh);
    function setDebugLines(next) {
      lines = validateDebugLines(next, map);
      walk = applyDebugLines(embeddedWalk, lines, gw, gh);
      return lines;
    }
    const cellOK = (gx, gy) => gx >= 0 && gy >= 0 && gx < gw && gy < gh && walk[gy * gw + gx] === 1;
    const walkableAt = (x, y) => {
      if (!(x >= 0 && y >= 0 && x < gw * CW && y < gh * CH)) return false;
      const gx = Math.floor(x / CW), gy = Math.floor(y / CH);
      // linha free do depurador libera o ponto mesmo dentro de polígono
      if (walk[gy * gw + gx] === 1 && baseWalk[gy * gw + gx] === 0) return true;
      // porta/spawn encostados na fachada diagonal continuam acessíveis
      if (nearExempt(x, y).some(pt => Math.hypot(x - pt[0], y - pt[1]) <= 14))
        return true;
      if (nearPoly(x, y).some(poly => x >= poly._bb[0] && x <= poly._bb[2] && y >= poly._bb[1] && y <= poly._bb[3] && pointInPoly(x, y, poly))) return false;
      for (const [ax, ay, bx, by] of nearSeg(x, y)) {
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / len2, 0, 1);
        if (Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) <= 7) return false;
      }
      // campo diagonal: interpola a máscara entre centros de célula;
      // fronteira reta entre centros vira diagonal isométrica e célula
      // isolada bloqueada vira losango pequeno (sem fantasma retangular)
      const fx = x / CW - 0.5, fy = y / CH - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const at = (cx, cy) => walk[clamp(cy, 0, gh - 1) * gw + clamp(cx, 0, gw - 1)];
      const v = at(x0, y0) * (1 - tx) * (1 - ty) + at(x0 + 1, y0) * tx * (1 - ty) +
                at(x0, y0 + 1) * (1 - tx) * ty + at(x0 + 1, y0 + 1) * tx * ty;
      return v > 0.5;
    };
    function snap(x, y) {
      const gx = clamp(Math.floor(x / CW), 0, gw - 1), gy = clamp(Math.floor(y / CH), 0, gh - 1);
      if (cellOK(gx, gy)) return [gx, gy];
      let best = null, bd = 1e18;
      for (let r = 1; r < 90 && !best; r++)
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (cellOK(gx + dx, gy + dy)) {
            const d = (dx * CW) ** 2 + (dy * CH) ** 2;
            if (d < bd) { bd = d; best = [gx + dx, gy + dy]; }
          }
        }
      return best || [gx, gy];
    }
    function los(ax, ay, bx, by, stepPx) {
      // amostragem a cada ~3 px: não cortar o canto diagonal da
      // pegada nem a grade fina (14 px de espessura) sem custar 1px
      const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / (stepPx || 3));
      for (let i = 1; i < n; i++) if (!walkableAt(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
      return true;
    }
    // Linha de visão para aggro/torre/polícia: prédio/muro/container
    // (trecho bloqueado longo) esconde; pilha de tijolos, lampião, árvore
    // ou grade fina (trecho curto) não — o tijolo voa em arco por cima.
    function sight(ax, ay, bx, by) {
      const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 3);
      let run = 0;
      for (let i = 1; i < n; i++) {
        const sx2 = Math.floor((ax + (bx - ax) * i / n) / CW);
        const sy2 = Math.floor((ay + (by - ay) * i / n) / CH);
        if (!(sx2 >= 0 && sy2 >= 0 && sx2 < gw && sy2 < gh &&
              sightWalk[sy2 * gw + sx2] === 1)) {
          if (++run > 6) return false; // > ~18 px bloqueados seguidos
        } else run = 0;
      }
      return true;
    }
    function findPath(sx, sy, tx, ty) {
      const s = snap(sx, sy), t = snap(tx, ty), start = s[1] * gw + s[0], goal = t[1] * gw + t[0];
      const N = gw * gh, g = new Float32Array(N).fill(1e18), f = new Float32Array(N);
      const from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
      const hh = i => Math.hypot(((i % gw) - t[0]) * CW, (((i / gw) | 0) - t[1]) * CH);
      const heap = [start]; g[start] = 0; f[start] = hh(start);
      const up = i => { while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const down = i => { for (;;) { let m = i, l = 2 * i + 1, r = l + 1; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } };
      while (heap.length) {
        const cur = heap[0], last = heap.pop();
        if (heap.length) { heap[0] = last; down(0); }
        if (closed[cur]) continue;
        closed[cur] = 1;
        if (cur === goal) break;
        const cx = cur % gw, cy = (cur / gw) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (!cellOK(nx, ny)) continue;
          // diagonal permitida mesmo com as ortogonais bloqueadas: as
          // calçadas diagonais do original são faixas de 1 célula e o
          // segmento entre centros só toca o canto das ortogonais.
          // A suavização por LOS é que impede cortar parede.
          const ni = ny * gw + nx;
          if (closed[ni]) continue;
          // diagonal espremida entre duas ortogonais bloqueadas (canto de
          // pegada de prédio) só se não houver volta: penalidade alta
          const squeezed = dx && dy && !cellOK(cx + dx, cy) && !cellOK(cx, cy + dy);
          const ng = g[cur] + Math.hypot(dx * CW, dy * CH) + (squeezed ? 60 : 0);
          if (ng < g[ni]) { g[ni] = ng; from[ni] = cur; f[ni] = ng + hh(ni); heap.push(ni); up(heap.length - 1); }
        }
      }
      if (from[goal] === -1 && goal !== start) return [];
      const chain = []; let k = goal;
      while (k !== start && k !== -1) { chain.push([(k % gw) * CW + CW / 2, ((k / gw) | 0) * CH + CH / 2]); k = from[k]; }
      chain.reverse();
      chain.push(walkableAt(tx, ty) ? [tx, ty] : [t[0] * CW + CW / 2, t[1] * CH + CH / 2]);
      let cur = [sx, sy], i = 0; const out = [];
      while (i < chain.length) {
        let j = chain.length - 1;
        while (j > i && (!los(cur[0], cur[1], chain[j][0], chain[j][1], 1.5) ||
               (j < chain.length - 1 && !walkableAt(chain[j][0], chain[j][1])))) j--;
        out.push(chain[j]); cur = chain[j]; i = j + 1;
      }
      return out;
    }
    return { gw, gh, cellOK, walkableAt, snap, los, sight, findPath,
      setDebugLines, get walk() { return walk; },
      get baseWalk() { return baseWalk; },
      get debugLines() { return lines; },
      get embeddedLines() { return embedded; } };
  }

  /* Caixa inicial variado por setor (Diego 21 dez 2026 21:23-21:24:
     "as lojas tinham um valor variado no começo e depois ia somando",
     "separado por setores, umas areas rendiam mais", todos os mapas).
     Nos arquivos e' 1 seco sem valor de area (pesquisa 4.1) — memoria
     dele vira regra, faixas/pesos sao CALIBRACAO rotulada. wealth e
     sector vem do build (setor real do KnowledgeMap). Variacao
     deterministica por hash mapId+propId (MP concorda). Compras de
     inocente somam 10-55 integral (confirmado), sem teto. */
  const CASH_RANGE = { home:[30,90], misc:[50,140], pdept:[50,140],
    shop:[90,320], pub:[120,380], weapon:[200,600], dope:[180,520],
    sex:[180,520], hotel:[160,480] };
  function initialMoney(mapId, prop, kind) {
    const r = CASH_RANGE[kind] || CASH_RANGE.misc;
    const w = prop && prop.wealth !== undefined ? prop.wealth : 0.5;
    let h = 2166136261; const key = String(mapId) + ":" + (prop && prop.id);
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    const variation = 0.85 + ((h >>> 0) % 1000) / 1000 * 0.30;
    return Math.max(1, Math.round((r[0] + (r[1] - r[0]) * w) * variation));
  }
  const newParams = cash => ({ moneySpend: 0, lootHome: 0, lootShop: 0,
    lootPub: 0, lootWeap: 0, lootDope: 0, lootSex: 0, thingTrashed: 0,
    carsTrashed: 0, burgles: 0, scoreOffset: -50 * cash });
  /* ---------------- criação da partida ---------------- */
  function createGame(map, config, players) {
    // config: {leaders, cash, police, debugLines}; players: [{id,name,team,shirt,cpu}]
    const nav = makeNav(map, config && config.debugLines);
    const st = {
      mapId: map.id, map, nav, debugLines: nav.debugLines,
      tick: 0, time: 0, over: false, winner: null, overReason: null,
      story: !!(config && config.story), storyBroken: {}, storyPubsPeak: 0,
      config: Object.assign({ leaders: 1, cash: 1000, police: true, mode: "lastman", scoreLimit: 1000000, timeLimit: 0 }, config || {}),
      players: players.map((p, i) => ({
        id: p.id, slot: i, name: p.name, team: p.team || p.name, shirt: p.shirt,
        emblem: Number.isInteger(p.emblem) ? p.emblem : 0,
        cpu: !!p.cpu, connected: true, cash: 0, eliminated: false, frags: 0, score: 0,
        cupTime: 0, beerSpent: 0,
        cpuT: i * 0.2, // escalonado, sem Math.random (0.9 determinístico)
      })),
      units: [], events: [], nextUnitId: 1,
      rng: mulberry32((config && config.seed) || 1234567),
      bricks: (map.bricks || []).filter(b => b.playable !== false)
        .map((b, i) => Object.assign({}, b, { idx: i, r: TURRET_RADIUS })),
      projectiles: [], nextProjectileId: 1,
      cars: map.props.filter(p => p.t === "car").map((p, i) => ({
        idx: i, propId: p.id, x: p.ax, y: p.ay, dir: p.dir || 0, res: p.res,
        owner: null, hp: CAR_HP, dest: null, path: [],
      })),
      pushes: map.props.filter(p => p.t === "push").map((p, i) => ({
        idx: i, propId: p.id, x: p.ax, y: p.ay, res: p.res,
      })),
      buses: map.props.filter(p => p.t === "bus").map((p, i) => ({
        idx: i, propId: p.id, x: p.ax, y: p.ay, res: p.res, hp: 600,
        maxHp: 600, broken: false,
      })),
      // vans-prisão: sprites MEbus do mapa (t="van") + uma no spawn da
      // polícia (manual: presos levados para as vans); sem polícia, sem
      // van. EXCEÇÃO fase 1 (Diego, 21 dez 2026): os dois HLTMEBus
      // (#63/#64) SÃO as duas vans — imóveis, só armazenam presos e ao
      // quebrar libertam; nada de terceira van no spawn da polícia.
      vans: [], gas: [], alarms: [],
      // Hold The Cup: taça no meio do nível (manual), em célula andável
      cup: (config && config.mode === "holdcup") ? (() => {
        const c = nav.snap((map.map_px ? map.map_px[0] : 1600) / 2,
                           (map.map_px ? map.map_px[1] : 800) / 2);
        return { x: c[0] * CW + CW / 2, y: c[1] * CH + CH / 2, holder: null };
      })() : null,
      // access=false: fachada sobreposta/sem piso plano à frente — é só
      // cenário, não domina/saqueia/recruta (build: access_metrics).
      pubs: map.props.filter(p => p.t === "pub").map((p, i) => ({
        idx: i, propId: p.id, x: p.door[0], y: p.door[1], ax: p.ax, ay: p.ay,
        sector: p.sector, wealth: p.wealth, money0: initialMoney(map.id, p, "pub"),
        access: p.access !== false,
        owner: null, capBy: null, cap: 0, recruitAt: 0,
        // estoque finito por tipo (inicial palpite, cap 10 confirmado)
        stock: Object.fromEntries(PUB_STOCK_KINDS.map(k => [k, PUB_STOCK_START])),
        stockT: PUB_STOCK_RESTOCK_S,
        money: initialMoney(map.id, p, "pub"), supporterBeer: 0, beerAmount: BEER_DEFAULT, state: "intact",
        // saque/quebra do pub (menu ao segurar, Diego 20 dez 2026):
        // hp 100, armor 0,8 confirmado; caixa = money
        kind: "pub", label: "Pub", hp: SHOP_HP, maxHp: SHOP_HP,
        armor: 0.8, broken: false, loot: initialMoney(map.id, p, "pub"), totalLoot: initialMoney(map.id, p, "pub"), // armor pub 0,8 confirmado (50 golpes)
        occupant: null, repairT: 0,
      })),
      // lojas comerciais + prédios genéricos (casa/prédio/dope/
      // bordel/hotel/delegacia): todos saqueáveis do mesmo jeito,
      // com armour/loot por tipo (BUILDING_STATS). Pub e loja de
      // armas ficam fora daqui, com a função especial deles.
      shops: map.props.filter(p => p.t === "shop" || p.t === "building")
        .map((p, i) => {
          const kind = p.kind || (p.t === "shop" ? "shop" : "misc");
          const bs = buildingStats(kind);
          return {
            idx: i, propId: p.id, x: p.door[0], y: p.door[1],
            ax: p.ax, ay: p.ay, kind, label: bs.label,
            sector: p.sector, wealth: p.wealth, money0: initialMoney(map.id, p, kind),
            access: p.access !== false,
            isWeapon: false,
            hp: SHOP_HP, maxHp: SHOP_HP, armor: bs.armor,
            broken: false, loot: initialMoney(map.id, p, kind), money: initialMoney(map.id, p, kind), totalLoot: initialMoney(map.id, p, kind), state: "intact", repairT: 0,
            occupant: null, // time com gente dentro saqueando
            ownerUnit: null, ownerAlert: false, service: kind === "dope" || kind === "sex",
          };
        }),
      // lojas de armas originais (HLTWeaponShop): serviço neutro, vários
      // times podem estar dentro ao mesmo tempo comprando
      weaponShops: map.props.filter(p => p.t === "weapon").map((p, i) => ({
        idx: i, propId: p.id, x: p.door[0], y: p.door[1], ax: p.ax, ay: p.ay,
        sector: p.sector, wealth: p.wealth, money0: initialMoney(map.id, p, "weapon"),
        access: p.access !== false, isWeapon: true,
        hp: WEAPON_SHOP_HP, maxHp: WEAPON_SHOP_HP, armor: WEAPON_SHOP_ARMOR, broken: false, loot: initialMoney(map.id, p, "weapon"), money: initialMoney(map.id, p, "weapon"), totalLoot: initialMoney(map.id, p, "weapon"), state: "intact", repairT: 0, occupant: null,
        ownerUnit: null, ownerAlert: false, upgraded: new Set(),
      })),
    };
    st.players.forEach(p => {
      p.cash = st.config.cashById && st.config.cashById[p.id] !== undefined
        ? st.config.cashById[p.id] : st.config.cash;
      p.params = newParams(p.cash);
    });
    const usedCells = new Set();
    function spawnPos(cx, cy, k) {
      // formação em volta do spawn original, só em célula andável
      const offs = [[0, 0], [-26, 8], [26, 8], [-14, 20], [14, 20], [0, 30],
                    [-40, 20], [40, 20], [-26, 34], [26, 34], [0, -16], [-40, -4], [40, -4]];
      for (let tries = 0; tries < 40; tries++) {
        const o = offs[(k + tries) % offs.length];
        const ring = Math.floor((k + tries) / offs.length);
        const x = cx + o[0] * (1 + ring * 0.7), y = cy + o[1] + ring * 12;
        const c = nav.snap(x, y), key = c[0] + "," + c[1];
        if (!usedCells.has(key) || tries > 20) {
          usedCells.add(key);
          return [c[0] * CW + CW / 2, c[1] * CH + CH / 2];
        }
      }
      const c = nav.snap(cx, cy);
      return [c[0] * CW + CW / 2, c[1] * CH + CH / 2];
    }
    function addUnit(owner, kind, x, y, group) {
      const u = {
        id: st.nextUnitId++, owner, kind, x, y, hp: 100, cons: 100, stam: 100, down: 0, dead: false,
        unconscious: false, drunkDownT: 0, flirtCount: 0, attackers: [],
        state: "idle", dir: 4, fr: 0, run: false, path: [], order: null,
        cool: 0, repath: 0, group: group || 0, home: [x, y],
        insideShop: null, insideWeapon: null, insideLootWeapon: null,
        insidePub: null, insideService: null, insideCar: null, insideVan: null, beer: 0, fear: 0, anger: 0, care: 0, loyalty: LOYALTY_START,
        pills: 0, dope: 0, charmT: 0,
        lootT: 0, turret: null, bricks: 0, // pedra na mão (coleta ao entrar na torre)
        throwT: 0, holdT: 0, weapon: 0, ammo: 0, atkMove: null, // nível 0–3 + munição; gesto do último golpe (P/K/F)
      };
      u.psychicT = (u.id % 12) / 12; // tick psíquico escalonado (0.7.8)
      st.units.push(u);
      return u;
    }
    st.addUnit = addUnit;
    if (st.story && Array.isArray(map.units) && map.units.length) {
      // História: unidades originais da fase nas posições do arquivo
      // (equipe 1 jogador, 2 rival CPU, MEUnit polícia), ajustadas
      // para a célula andável mais próxima da máscara de colisão.
      let leaderGroup = {};
      for (const su of map.units) {
        if (!TYPES[su.kind]) continue;
        const c = nav.snap(su.x, su.y);
        const g = su.kind === "leader"
          ? (leaderGroup[su.owner] = (leaderGroup[su.owner] || 0) + 1) - 1 : 0;
        const u = addUnit(su.owner, su.kind, c[0] * CW + CW / 2, c[1] * CH + CH / 2, g);
        // 0.8.9 (Diego): rival que começa na praça do estádio, perto
        // da área de vitória (container 630,355), é guarda de posto
        // fixo — fica lá protegendo a área (ver GUARD_LEASH).
        // Liberdade dele (21 dez 2026 18:55) p/ aplicar nas outras
        // fases: fase de área (area/busarea) — rival que começa
        // dentro/perto da área de vitória (bbox +180x/+90y iso) vira
        // guarda do mesmo jeito. Aplicado: st2 (6 rivais na área de
        // fuga). Conferido sem guarda: st3/st7/st11 (nenhum rival
        // começa perto da área). st1 mantém a regra da praça (29).
        if (su.owner === "p2" && map.id === "st1" &&
            su.x >= 600 && su.x <= 900 && su.y >= 180 && su.y <= 380)
          u.guardPost = [u.x, u.y];
        else if (su.owner === "p2" && map.id !== "st1" &&
                 map.objective && map.objective.bbox &&
                 (map.objective.type === "area" ||
                  map.objective.type === "busarea")) {
          const bb = map.objective.bbox;
          if (su.x >= bb[0] - 180 && su.x <= bb[2] + 180 &&
              su.y >= bb[1] - 90 && su.y <= bb[3] + 90)
            u.guardPost = [u.x, u.y];
        }
      }
    } else {
      st.players.forEach((p, pi) => {
        const sp = map.spawns[pi % map.spawns.length];
        let k = 0;
        for (let g = 0; g < st.config.leaders; g++)
          for (const kind of GROUP) {
            const [x, y] = spawnPos(sp.x, sp.y, k++);
            addUnit(p.id, kind, x, y, g);
          }
      });
    }
    if (st.config.police && !st.story) {
      for (let i = 0; i < POLICE_COUNT; i++) {
        const [x, y] = spawnPos(map.police.x, map.police.y, i);
        addUnit("police", "police", x, y, 0);
      }
      for (let i = 0; i < RIOT_COUNT; i++) {
        const [x, y] = spawnPos(map.police.x, map.police.y, POLICE_COUNT + i);
        addUnit("police", "riot", x, y, 0);
      }
    }
    if (st.story && st.units.some(u => u.owner === "police")) {
      // Diego 22 dez 2026: aumentar um pouco a polícia (extra 2->3;
      // os colocados pelo mapa original não mudam)
      for (let i = 0; i < 3; i++) {
        const [x, y] = spawnPos(map.police.x, map.police.y, 20 + i);
        addUnit("police", "riot", x, y, 0);
      }
    }
    if (st.units.some(u => u.owner === "police")) {
      if (st.buses.length) {
        // fase 1: as duas vans são os próprios HLTMEBus do mapa
        // (mesmo objeto: hp/quebra/presos e o objetivo leem o mesmo
        // estado; vida 600, a dos furgões originais no print dele)
        st.vans = st.buses;
      } else {
        map.props.filter(pr => pr.t === "van").forEach(pr => {
          st.vans.push({ idx: st.vans.length, propId: pr.id, x: pr.ax, y: pr.ay,
            res: pr.res, hp: VAN_HP, maxHp: VAN_HP, broken: false });
        });
        const c = nav.snap(map.police.x, map.police.y);
        st.vans.push({ idx: st.vans.length, propId: null,
          x: c[0] * CW + CW / 2, y: c[1] * CH + CH / 2,
          res: "Vehicle020-mebus", hp: VAN_HP, maxHp: VAN_HP, broken: false });
      }
    }
    // inocentes andando/comprando (0.6): nascem perto de lojas/pubs
    // acessíveis e passeiam comprando; caixa dinâmico enche com eles.
    {
      const spots = [...st.shops.filter(x => x.access), ...st.weaponShops.filter(x => x.access),
                     ...st.pubs.filter(x => x.access)];
      const n = config && config.innocents === false ? 0 : innocentCount(spots.length);
      for (let i = 0; i < n && spots.length; i++) {
        const spot = spots[Math.floor(st.rng() * spots.length)];
        const c = nav.snap(spot.x + (st.rng() - 0.5) * 160, spot.y + 20 + st.rng() * 60);
        const u = addUnit("innocent", "innocent", c[0] * CW + CW / 2, c[1] * CH + CH / 2, 0);
        u.inn = { phase: "walk", t: st.rng() * 4, tx: null, ty: null, shop: null };
      }
    }
    // MasterMind Patrol por setor (fases 1-3, tabelas confirmadas
    // pesquisa mecanicas 3.2-3.4): primeiros policiais da fase
    // patrulham os centroides dos setores da rota. Program/cordao
    // segue posto fixo atual; Avoid/Clear/Contain sem gerador lido.
    if (st.story && map.sectors) {
      const routes = { st1: [[5,11,36,12,14,1,2],[5,11,36,12,14,1,2]],
        st2: [[19,20,6],[19,20,6],[26,28]],
        st3: [[20]] }[map.id] || [];
      const cops = st.units.filter(u => u.owner === "police" && u.kind === "police");
      routes.forEach((route, i) => {
        if (cops[i]) cops[i].patrolRoute = route
          .map(sec => map.sectors[String(sec)])
          .filter(Boolean).map(c => [c[0], c[1]]);
      });
    }
    // Trafego fase 8 HLHighwayTraffic CONFIRMADO (6 pistas, carros
    // pre-colocados por id, WarpZ some 19fr no meio, StopTraffic
    // aos 4400fr). Carro cenario, nao pilotavel (regra Diego).
    st.traffic = [];
    if (st.story && map.id === "st8") {
      const lanes = [
        [146,-3,5,-1,145,112,[557,571,593,603,611,619,633,645,661]],
        [150,-3,5,3,145,118,[553,565,573,585,595,601,607,623,639,653,663]],
        [154,-3,5,7,145,126,[361,575,587,597,613,621,631,649,667]],
        [16,146,1,150,12,404,[561,569,579,581,591,605,615,629,643,651,657]],
        [20,146,1,150,16,396,[567,589,617,625,637,647,659]],
        [24,146,1,150,24,388,[577,583,599,609,627,635,641,655,665]],
      ];
      for (const [sx,sy,ori,ex,ey,travel,ids] of lanes)
        for (const id of ids) {
          const prop = map.props.find(q => q.id === id);
          if (prop) st.traffic.push({ propId:id, x:prop.ax, y:prop.ay,
            sx:sx*20, sy:sy*10, ex:ex*20, ey:ey*10, ori, travel,
            hidden:false, done:false });
        }
    }
    return st;
  }

  const playerById = (st, id) => st.players.find(p => p.id === id);
  /* Strategic Battle (manual): maior score vence; limite padrão
     1000 x1000 = 1 milhão, tempo opcional. Pesos decifrados do
     Logix: money 50, casa/coisa 50000, loja saqueada 75000, pub
     100000, armas/dope/sexo 150000. Kill e quebrar: palpite. */
  /* Score fiel (0.8.11, pesquisa economia §1): soma ponderada dos
     parâmetros 1-35. money/moneySpend 50, thing/cars/homes 50 mil,
     shops 75 mil, pubs 100 mil, weap/dope/sex 150 mil, offset 1,
     resto 0 (kill, conversão de pub e beer valem 0). Offset =
     -50 x cash inicial (padrão exato das 11 fases): começa em 0.
     Gastar é neutro; renda de pub MP desconta offset (neutra). */
  const SCORE = { home: 50000, shop: 75000, pub: 100000,
    special: 150000, thing: 50000, car: 50000, money: 50 };
  function spendCash(pl, amount) {
    if (!pl || !(amount > 0)) return;
    pl.cash -= amount;
    if (!pl.params) pl.params = newParams(0);
    pl.params.moneySpend += amount;
  }
  function lootParam(pl, category) {
    if (!pl) return;
    if (!pl.params) pl.params = newParams(0);
    const key = { home: "lootHome", shop: "lootShop", pub: "lootPub",
      weap: "lootWeap", dope: "lootDope", sex: "lootSex" }[category];
    if (key) pl.params[key] += 1;
  }
  const totalScore = (st, pl) => {
    const q = pl.params || newParams(pl.cash || 0);
    let score = Math.floor(pl.cash) * SCORE.money + q.moneySpend * SCORE.money +
      q.lootHome * SCORE.home + q.lootShop * SCORE.shop +
      q.lootPub * SCORE.pub + (q.lootWeap + q.lootDope + q.lootSex) * SCORE.special +
      q.thingTrashed * SCORE.thing + q.carsTrashed * SCORE.car + q.scoreOffset;
    // ScoreTriggerLvl4 CONFIRMADO: +1.000.000 por Target quebrado, so
    // eq1. Lista [300 posto,80/42 villas,204 pub delegacia] HIPOTESE
    // forte (nao serializada nos packs; pesquisa briefing 5.1).
    if (st && st.story && st.map && st.map.id === "st4" && pl.id === "p1") {
      const all=[...st.shops,...st.weaponShops,...st.pubs];
      score += [300,80,42,204].filter(id=>{
        const x=all.find(y=>y.propId===id); return x&&x.broken;}).length*1000000;
    }
    return score;
  };
  const unitById = (st, id) => st.units.find(u => u.id === id);
  const aliveHardcore = (st, pid) =>
    st.units.filter(u => u.owner === pid && !u.dead && TYPES[u.kind].hardcore).length;
  const isEnemy = (st, a, b) => a.owner !== b.owner;
  const insideUnits = (st, shopIdx) =>
    st.units.filter(u => !u.dead && u.insideShop === shopIdx);
  const insideWeaponUnits = (st, shopIdx) =>
    st.units.filter(u => !u.dead && u.insideWeapon === shopIdx);
  const insideLootWeaponUnits = (st, shopIdx) =>
    st.units.filter(u => !u.dead && u.insideLootWeapon === shopIdx);
  const insidePubUnits = (st, pubIdx) =>
    st.units.filter(u => !u.dead && u.insidePub === pubIdx);
  const insideServiceUnits = (st, shopIdx) =>
    st.units.filter(u => !u.dead && u.insideService === shopIdx);
  const shopOf = (st, cmd) => cmd && cmd.pub !== undefined && cmd.pub !== null
    ? st.pubs[cmd.pub]
    : cmd && cmd.weapon
    ? st.weaponShops[cmd.shop] : st.shops[cmd && cmd.shop];
  /* Arma à distância pronta para usar (líder pistola / hooligan
     explosivos, com nível e munição); null = corpo a corpo. */
  function rangedWeapon(u) {
    const w = weaponOf(u.kind);
    if (!w || !w.ranged || u.weapon < 1 || u.ammo <= 0) return null;
    return w;
  }

  const vanPrisoners = (st, idx) =>
    st.units.filter(u => !u.dead && u.insideVan === idx);
  /* Diego (21 dez 2026): "se todos os hooligans forem presos, é game
     over" — nenhum livre para quebrar a van e resgatar. Líder preso
     com torcida livre continua resgatável (não é derrota).
     Diego (22 dez 2026 00:05): supporter não conta como unidade, é
     só NPC de suporte — supporter livre NÃO segura o game over e
     supporter preso não entra na conta. Só conta unidade viva do
     jogador (sem supporter): preso é quem está dentro de van
     (insideVan), livre é qualquer outra. */
  function allArrested(st, pid) {
    const mine = st.units.filter(u => u.owner === pid && !u.dead &&
      u.kind !== "supporter");
    return mine.length > 0 &&
      mine.some(u => u.insideVan !== null && u.insideVan !== undefined) &&
      mine.every(u => u.insideVan !== null && u.insideVan !== undefined);
  }
  function arrestUnit(st, target, by) {
    // preso vai para a van intacta mais próxima com vaga (manual);
    // sem van/vaga, sai do jogo como antes. Na van conta vivo.
    let best = null, bd = 1e18;
    for (const v of st.vans) {
      if (v.broken || v.hp <= 0) continue;
      if (vanPrisoners(st, v.idx).length >= VAN_CAPACITY) continue;
      const d = dist2(target.x, target.y, v.x, v.y);
      if (d < bd) { bd = d; best = v; }
    }
    target.order = null; target.path = []; target.turret = null;
    target.run = false; target.down = 0;
    target.unconscious = false; target.drunkDownT = 0; target.beerDown = false;
    // 0.8.5 (Diego: polícia atirando na viatura de apreensão): preso
    // deixa de ser alvo na hora — ordens de ataque contra ele são
    // canceladas, senão o riot seguia mirando no preso já dentro da
    // van (posição dele = posição da van) e jogava gás nela.
    for (const w of st.units) {
      if (w.order && w.order.t === "attack" && w.order.target === target.id)
        { w.order = null; w.path = []; if (w.state === "fight") w.state = "idle"; }
      if (w.lastAttackerId === target.id) w.lastAttackerId = null;
    }
    if (best) {
      target.insideVan = best.idx; target.state = "arrested";
      target.x = best.x; target.y = best.y;
    } else {
      target.dead = true; target.state = "arrested";
    }
    st.events.push({ t: "arrested", x: target.x, y: target.y, by: by || "police",
      victim: target.owner, kind: target.kind,
      van: best ? best.idx : -1, prisoners: best ? vanPrisoners(st, best.idx).length : 0 });
    return best;
  }
  function damageVan(st, by, kind, van, dmg, move) {
    if (!van || van.broken) return false;
    van.hp -= dmg;
    st.events.push({ t: "vanHit", x: van.x, y: van.y, by, kind, van: van.idx,
      hp: Math.max(0, Math.ceil(van.hp)), move: move || null });
    if (van.hp <= 0) {
      van.hp = 0; van.broken = true;
      const freed = vanPrisoners(st, van.idx);
      freed.forEach((u, i) => {
        u.insideVan = null; u.order = null; u.path = [];
        // escavação: Jailed/BringIn não fixam Hp/Cons (saiu o 30/30);
        // mantém os atuais — Cons <=5 sai ainda inconsciente
        u.unconscious = (u.cons ?? 100) <= CONS_DOWN_AT;
        u.down = u.unconscious ? 1 : 0;
        u.state = u.unconscious ? "down" : "idle";
        const c = st.nav.snap(van.x + (i % 4 - 1.5) * 26,
                              van.y + 18 + Math.floor(i / 4) * 14);
        u.x = c[0] * CW + CW / 2; u.y = c[1] * CH + CH / 2;
      });
      st.events.push({ t: "vanBroken", x: van.x, y: van.y, by, kind,
        van: van.idx, freed: freed.length });
    }
    return true;
  }

  /* Dano (0.8.10 rodada 2, CONFIRMADO HurtHealth/HurtCons):
     as tabelas já estão em pontos (fração×100: hooligan base
     6+13=19 => poder 0,19), então arg em pontos entra direto:
       ΔHp   = argHp   × 0,5 × (1−Armor)² × (2−Dope)
       ΔCons = argCons × (1−Armor) × (1−Dope)
     com arg = dano da tabela × fator do atacante
     (0,7×Anger+0,7; líder 1,0). Conversão: com Armor 0 e Dope 0,
     ΔHp = argHp (0,5×2=1) — igual ao dano antigo sem defesa;
     armor agora reduz saúde duas vezes. Dono de loja: HurtCons
     sem fator de Dope. Golpe em prédio/van NÃO passa aqui
     (SHOP_HIT inalterado, golpes p/ quebrar conferidos intactos). */
  const attackerFactor = u =>
    u.kind === "leader" ? 1 : 0.7 * (u.anger || 0) + 0.7;
  function hurtAmounts(target, argHp, argCons) {
    const armor = (TYPES[target.kind] ? TYPES[target.kind].def : 0) / 100;
    const dope = target.dope || 0;
    return {
      hp: argHp * 0.5 * (1 - armor) * (1 - armor) * (2 - dope),
      cons: target.kind === "owner"
        ? argCons * (1 - armor)
        : argCons * (1 - armor) * (1 - dope),
    };
  }
  /* Restore do bordel/sexshop (confirmado, ver constantes). */
  function restoreUnit(u) {
    u.hp = u.hp > 92 ? 100 : u.hp + 0.6 * (100 - u.hp);
    u.cons = 100; u.stam = RESTORE_STAM;
    u.fear = (u.fear || 0) * 0.5; u.anger = (u.anger || 0) * 0.5;
    u.down = 0; u.unconscious = false; u.drunkDownT = 0; u.beerDown = false;
  }
  function knockOut(st, target, by, kind) {
    if (target.dead || target.down > 0) return false;
    dropCup(st, target, "knockout");
    target.down = 1; target.unconscious = true; target.state = "down";
    target.order = null; target.path = []; target.turret = null;
    target.run = false;
    st.events.push({ t: "knockout", x: target.x, y: target.y, by,
      victim: target.owner, kind: target.kind, attackerKind: kind || null });
    if (by === "police" && target.owner !== "police" &&
        target.owner !== "shopowner")
      arrestUnit(st, target, by); // desmaiado pela polícia: preso na van
    return true;
  }
  function dropCup(st, u, why) {
    if (!st.cup || st.cup.holder !== u.id) return;
    st.cup.holder = null; st.cup.x = u.x; st.cup.y = u.y;
    st.events.push({ t: "cupDrop", x: u.x, y: u.y, by: u.owner, why: why || "drop" });
  }
  // dmg/consDmg = arg em pontos (tabela × fator do atacante);
  // armor/dope aplicados aqui (hurtAmounts)
  function damageUnit(st, by, kind, target, dmg, eventT, attackerId, consDmg, move) {
    if (!target || target.dead || isInside(target)) return false;
    // Hold The Cup (manual): atacar rouba a taça no primeiro contato
    // corporal — tiro/tijolo de longe não rouba.
    if (st.cup && st.cup.holder === target.id && attackerId && by !== target.owner) {
      const atk = unitById(st, attackerId);
      if (atk && !atk.dead && !(atk.down > 0) && !isInside(atk) &&
          TYPES[atk.kind] && TYPES[atk.kind].hardcore && playerById(st, by) &&
          dist2(atk.x, atk.y, target.x, target.y) <= CUP_STEAL_R) {
        st.cup.holder = atk.id; st.cup.x = atk.x; st.cup.y = atk.y;
        st.events.push({ t: "cupSteal", x: atk.x, y: atk.y, by, victim: target.owner });
      }
    }
    // chute em caído já é o golpe forte confirmado (10/20), sem
    // multiplicador; Beer NÃO reduz dano (confirmado)
    const hurt = hurtAmounts(target, dmg || 0, consDmg || 0);
    target.hp -= hurt.hp;
    target.cons = Math.max(0, (target.cons ?? 100) - hurt.cons);
    // reação emocional (confirmado): dano passado é o cons damage
    // já com o fator do atacante, em fração (argCons/100) — saiu
    // a escala inventada dmg/500. HL ganha Fear; hardcore/
    // supporter também Anger x2,8; polícia/riot só Anger x2.
    if (by !== target.owner && (consDmg || 0) > 0) {
      const frac = (consDmg || 0) / 100;
      if (target.owner === "police") {
        target.anger = Math.min(1, (target.anger || 0) +
          (ANGER_FACTOR[target.kind] || 1) * (1 - (target.anger || 0)) * frac * 2);
      } else {
        target.fear = Math.min(1, (target.fear || 0) +
          (FEAR_FACTOR[target.kind] || 1) * (1 - (target.fear || 0)) * frac);
        if (beerPlanKind(target.kind))
          target.anger = Math.min(1, (target.anger || 0) +
            (ANGER_FACTOR[target.kind] || 1) * (1 - (target.anger || 0)) * frac * 2.8);
      }
    }
    target.lastHurtAt = st.time;
    if (attackerId && by !== target.owner) {
      target.lastAttackerId = attackerId;
      target.lastAttackAt = st.time;
      target.retaliateAt = st.time + PROTECT_REACT_S;
      // dono de loja: memória de agressores (confirmado Attackers)
      if (target.kind === "owner") {
        if (!Array.isArray(target.attackers)) target.attackers = [];
        if (!target.attackers.includes(attackerId))
          target.attackers.push(attackerId);
      }
    }
    st.events.push({ t: eventT, x: target.x, y: target.y, by,
      kind, victim: target.owner, victimKind: target.kind, move: move || null });
    if (target.hp > 0 && target.cons <= CONS_DOWN_AT)
      knockOut(st, target, by, kind); // Cons <=5: desmaia (não morre)
    if (target.hp <= 0 && !target.dead) {
      dropCup(st, target, "death");
      target.hp = 0; target.dead = true; target.state = "dead";
      const killer = playerById(st, by);
      // Diego (22 dez 2026 00:05): supporter é só NPC de suporte,
      // não conta como unidade — matar supporter não é frag
      // (score já não contava kill nem supporter, param 7 idem).
      if (killer && target.owner !== by && target.kind !== "supporter")
        { killer.frags = (killer.frags || 0) + 1; }
      target.order = null; target.path = []; target.turret = null;
      st.events.push({ t: "kill", x: target.x, y: target.y, by,
        victim: target.owner, kind: target.kind, attackerKind: kind });
    }
    return true;
  }

  /* ---------------- torre de tijolos (Brickturret) ---------------- */
  function brickAt(st, x, y) {
    let best = null, bd = 1e18;
    for (const b of st.bricks) {
      const d = dist2(x, y, b.x, b.y);
      if (d <= (b.r || TURRET_RADIUS) && d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function turretOccupant(st, brickIdx) {
    const u = st.units.find(x => !x.dead && !isInside(x) &&
      (x.turret === brickIdx ||
       (x.order && x.order.t === "turret" && x.order.brick === brickIdx)));
    return u ? u.owner : null;
  }
  function turretSlots(st, brick, count, reserved) {
    const candidates = [];
    for (let dx = -92; dx <= 92; dx += 14)
      for (let dy = -46; dy <= 46; dy += 7) {
        const d = dist2(brick.x + dx, brick.y + dy, brick.x, brick.y);
        if (d <= BRICK_COLLECT_RADIUS) candidates.push([brick.x + dx, brick.y + dy, d]);
      }
    candidates.sort((a, b) => a[2] - b[2]);
    const used = new Set(reserved || []);
    const slots = [];
    for (const [x, y] of candidates) {
      const c = st.nav.snap(x, y);
      const key = c[0] + "," + c[1];
      if (used.has(key)) continue;
      used.add(key);
      slots.push([c[0] * CW + CW / 2, c[1] * CH + CH / 2]);
      if (slots.length >= Math.max(count, 1)) break;
    }
    while (slots.length < count) {
      const c = st.nav.snap(brick.x, brick.y);
      slots.push([c[0] * CW + CW / 2, c[1] * CH + CH / 2]);
    }
    return slots;
  }
  function assignTurret(st, playerId, units, brick, run) {
    const occupant = turretOccupant(st, brick.idx);
    if (occupant && occupant !== playerId)
      return { ok: false, error: "pilha de tijolos ocupada por outro time em torre — ataque os ocupantes ou escolha outra pilha" };
    const staying = units.filter(u => u.turret === brick.idx);
    const moving = units.filter(u => u.turret !== brick.idx);
    const reserved = staying.map(u =>
      Math.floor(u.x / CW) + "," + Math.floor(u.y / CH));
    const slots = turretSlots(st, brick, moving.length, reserved);
    moving.forEach(u => {
      let best = 0, bd = 1e18;
      slots.forEach((s, i) => {
        const d = dist2(u.x, u.y, s[0], s[1]);
        if (d < bd) { bd = d; best = i; }
      });
      const [x, y] = slots.splice(best, 1)[0];
      leaveTurret(st, u);
      u.order = { t: "turret", brick: brick.idx, x, y, run: !!run, target: null };
      u.path = []; u.repath = 0;
    });
    staying.forEach(u => {
      if (!u.order || u.order.t !== "turretHold")
        u.order = { t: "turretHold", brick: brick.idx, target: null };
    });
    return { ok: true };
  }

  /* Sai da loja: aparece na porta, em célula andável, e limpa o ocupante
     quando o último saqueador sai. */
  function exitShop(st, u, slotHint) {
    if (u.insideShop === null || u.insideShop === undefined) return false;
    const shop = st.shops[u.insideShop];
    const slot = slotHint !== undefined ? slotHint
      : (u.order && u.order.slot !== undefined ? u.order.slot : 0);
    u.insideShop = null;
    u.lootT = 0;
    if (shop) {
      const dx = shop.x + ((slot % 4) - 1.5) * 14;
      const dy = shop.y + 4 + Math.floor(slot / 4) * 10;
      const c = st.nav.snap(dx, dy);
      u.x = c[0] * CW + CW / 2;
      u.y = c[1] * CH + CH / 2;
      if (!insideUnits(st, shop.idx).length) shop.occupant = null;
      st.events.push({ t: "exitShop", x: shop.x, y: shop.y, by: u.owner,
        kind: u.kind, shop: shop.idx, unit: u.id });
    }
    if (u.state === "inside") u.state = "idle";
    u.path = [];
    return true;
  }
  function exitAllFromShop(st, shop) {
    insideUnits(st, shop.idx).forEach((u, i) => {
      exitShop(st, u, i);
      u.order = null;
      u.state = "idle";
    });
    shop.occupant = null;
  }

  /* Sai da loja de armas: aparece na porta, em célula andável (mesma
     mecânica da loja saqueada/bar, mas sem dono: serviço neutro). */
  function exitWeapon(st, u, slotHint) {
    if (u.insideWeapon === null || u.insideWeapon === undefined) return false;
    const shop = st.weaponShops[u.insideWeapon];
    const slot = slotHint !== undefined ? slotHint
      : (u.order && u.order.slot !== undefined ? u.order.slot : 0);
    u.insideWeapon = null;
    if (shop) {
      const dx = shop.x + ((slot % 4) - 1.5) * 14;
      const dy = shop.y + 4 + Math.floor(slot / 4) * 10;
      const c = st.nav.snap(dx, dy);
      u.x = c[0] * CW + CW / 2;
      u.y = c[1] * CH + CH / 2;
      st.events.push({ t: "exitWeapon", x: shop.x, y: shop.y, by: u.owner,
        kind: u.kind, shop: shop.idx, unit: u.id });
    }
    if (u.state === "inside") u.state = "idle";
    u.path = [];
    return true;
  }

  /* Sai do pub: aparece na porta, em célula andável. */
  function exitPub(st, u, slotHint) {
    if (u.insidePub === null || u.insidePub === undefined) return false;
    const pub = st.pubs[u.insidePub];
    const slot = slotHint !== undefined ? slotHint
      : (u.order && u.order.slot !== undefined ? u.order.slot : 0);
    u.insidePub = null; u.lootingPub = false; u.lootT = 0;
    if (pub) {
      const c = st.nav.snap(pub.x + ((slot % 4) - 1.5) * 14,
        pub.y + 4 + Math.floor(slot / 4) * 10);
      u.x = c[0] * CW + CW / 2;
      u.y = c[1] * CH + CH / 2;
      st.events.push({ t: "exitPub", x: pub.x, y: pub.y, by: u.owner,
        kind: u.kind, pub: pub.idx, unit: u.id });
    }
    if (u.state === "inside") u.state = "idle";
    u.path = [];
    return true;
  }
  function exitAllFromPub(st, pub) {
    insidePubUnits(st, pub.idx).forEach((u, i) => {
      exitPub(st, u, i); u.order = null; u.state = "idle";
    });
  }

  function exitService(st, u, slot) {
    if (u.insideService === null || u.insideService === undefined) return false;
    const shop = st.shops[u.insideService]; slot = slot || 0;
    u.insideService = null;
    if (shop) {
      const c = st.nav.snap(shop.x + ((slot % 4) - 1.5) * 14, shop.y + 4 + Math.floor(slot / 4) * 10);
      u.x = c[0] * CW + CW / 2; u.y = c[1] * CH + CH / 2;
      st.events.push({ t: "exitService", x: shop.x, y: shop.y, by: u.owner, kind: u.kind, shop: shop.idx, unit: u.id });
    }
    if (u.state === "inside") u.state = "idle";
    return true;
  }
  function exitLootWeapon(st, u, slotHint) {
    if (u.insideLootWeapon === null || u.insideLootWeapon === undefined) return false;
    const shop = st.weaponShops[u.insideLootWeapon];
    const slot = slotHint !== undefined ? slotHint
      : (u.order && u.order.slot !== undefined ? u.order.slot : 0);
    u.insideLootWeapon = null; u.lootT = 0;
    if (shop) {
      const c = st.nav.snap(shop.x + ((slot % 4) - 1.5) * 14,
        shop.y + 4 + Math.floor(slot / 4) * 10);
      u.x = c[0] * CW + CW / 2; u.y = c[1] * CH + CH / 2;
      if (!insideLootWeaponUnits(st, shop.idx).length) shop.occupant = null;
      st.events.push({ t: "exitShop", x: shop.x, y: shop.y, by: u.owner,
        kind: u.kind, shop: shop.idx, weapon: true, unit: u.id });
    }
    if (u.state === "inside") u.state = "idle";
    u.path = [];
    return true;
  }
  function exitAllFromLootWeapon(st, shop) {
    insideLootWeaponUnits(st, shop.idx).forEach((u, i) => {
      exitLootWeapon(st, u, i); u.order = null; u.state = "idle";
    });
    shop.occupant = null;
  }
  /* Dono da loja de armas: aparece na porta no primeiro dano e defende
     com espingarda. Compradores dentro saem na hora (serviço fecha). */
  function alertWeaponOwner(st, shop, by) {
    if (!shop || !shop.isWeapon || shop.ownerAlert) return null;
    shop.ownerAlert = true;
    insideWeaponUnits(st, shop.idx).forEach((u, i) => {
      exitWeapon(st, u, i); u.order = null; u.state = "idle";
    });
    const c = st.nav.snap(shop.x, shop.y + 6);
    const owner = st.addUnit("shopowner", "owner",
      c[0] * CW + CW / 2, c[1] * CH + CH / 2, 0);
    owner.weapon = 1; owner.ammo = 1; owner.home = [owner.x, owner.y];
    owner.shopIdx = shop.idx;
    shop.ownerUnit = owner.id;
    st.events.push({ t: "weaponOwner", x: shop.x, y: shop.y, by,
      kind: "owner", shop: shop.idx, unit: owner.id });
    return owner;
  }

  /* Aplica linhas do depurador na simulação autoritativa: máscara nova
     na hora, quem ficou dentro de quadrado vermelho é empurrado para a
     célula livre mais próxima e caminhos em curso replanejam. */
  function setDebugLines(st, lines) {
    st.debugLines = st.nav.setDebugLines(lines);
    for (const u of st.units) {
      if (u.dead || isInside(u)) continue;
      if (!st.nav.walkableAt(u.x, u.y)) {
        const c = st.nav.snap(u.x, u.y);
        u.x = c[0] * CW + CW / 2;
        u.y = c[1] * CH + CH / 2;
      }
      u.path = [];
      u.repath = 0;
    }
    return st.debugLines;
  }

  /* Alarme de loja comercial: chamado p/ a polícia investigar
     (PsychicPlanInvestigateAlarm). Só loja comercial (kind shop);
     pub/loja de armas/serviço têm dono/defesa próprios. Chamado
     repetido na mesma loja só renova a memória. */
  function triggerShopAlarm(st, shop, by) {
    if (!shop || shop.kind !== "shop" || !shop.access) return null;
    if (!by || by === "police" || by === "innocent" || by === "shopowner")
      return null;
    if (!st.units.some(u => u.owner === "police" && !u.dead)) return null;
    st.alarms = (st.alarms || []).filter(a =>
      a.until > st.time || (st.shops[a.shop] && st.shops[a.shop].occupant));
    let alarm = st.alarms.find(a => a.shop === shop.idx);
    if (alarm) {
      alarm.by = by;
      alarm.until = Math.max(alarm.until, st.time + ALARM_MEMORY_S);
      return alarm;
    }
    const responders = st.units
      .filter(u => u.owner === "police" && !u.dead && !isInside(u))
      .map(u => [dist2(u.x, u.y, shop.x, shop.y), u.id])
      .filter(([d]) => d <= ALARM_RADIUS)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .slice(0, ALARM_RESPONDERS)
      .map(([, id]) => id);
    if (!responders.length) return null;
    alarm = { shop: shop.idx, x: shop.x, y: shop.y, by,
      at: st.time + ALARM_DELAY_S, until: st.time + ALARM_MEMORY_S,
      responders };
    st.alarms.push(alarm);
    st.events.push({ t: "shopAlarm", x: shop.x, y: shop.y, by,
      shop: shop.idx, responders: responders.slice() });
    return alarm;
  }

  function damageCar(st, by, kind, car, dmg) {
    if (!car || car.hp <= 0) return false;
    car.hp -= dmg;
    st.events.push({ t: "carHit", x: car.x, y: car.y, by, kind, car: car.idx });
    if (car.hp <= 0) {
      car.hp = 0; car.dest = null;
      const pl = playerById(st, by);
      if (pl && pl.params) pl.params.carsTrashed += 1;
      st.units.filter(u => u.insideCar === car.idx).forEach((u, i) => {
        u.insideCar = null; u.order = null; u.state = "idle";
        const c = st.nav.snap(car.x + (i % 3 - 1) * 24, car.y + 14);
        u.x = c[0] * CW + CW / 2; u.y = c[1] * CH + CH / 2;
      });
      st.events.push({ t: "carBroken", x: car.x, y: car.y, by, kind, car: car.idx });
    }
    return true;
  }
  const lootCategory = shop => shop.kind === "pub" ? "pub"
    : shop.isWeapon ? "weap" : shop.kind === "shop" ? "shop"
    : shop.kind === "dope" ? "dope" : shop.kind === "sex" ? "sex" : "home";
  /* TakeMoney fiel (0.8.11): transferência integral do caixa no
     golpe que quebra + contador da categoria. Sexshop: restore nos
     hardcore contidos antes. Pub: dono perde, contidos Beer+25. */
  function takeMoney(st, shop, by) {
    const player = playerById(st, by);
    const take = Math.floor(Math.max(shop.money || 0, shop.loot || 0)); shop.lastLoot = take;
    if (shop.kind === "sex")
      insideUnits(st, shop.idx)
        .filter(w => TYPES[w.kind] && TYPES[w.kind].hardcore)
        .forEach(w => restoreUnit(w));
    if (shop.kind === "pub")
      insidePubUnits(st, shop.idx)
        .filter(w => TYPES[w.kind] && TYPES[w.kind].hardcore)
        .forEach(w => { w.beer = Math.min(1, (w.beer || 0) + 0.25); });
    shop.money = 0; shop.loot = 0;
    if (player && take > 0) player.cash += take;
    if (player) lootParam(player, lootCategory(shop));
    st.events.push({ t: "loot", x: shop.x, y: shop.y, by,
      shop: shop.idx, weapon: !!shop.isWeapon, pub: shop.kind === "pub",
      amount: take });
    st.events.push({ t: "lootDone", x: shop.x, y: shop.y, by,
      shop: shop.idx, weapon: !!shop.isWeapon, pub: shop.kind === "pub" });
    return take;
  }
  /* Dano a uma loja: ao cruzar Hp<=0 quebra E saqueia na hora
     (TakeMoney original). Burgle do rat é caminho separado. */
  function damageShop(st, by, kind, shop, dmg, move) {
    if (!shop || shop.broken) return false;
    if (shop.isWeapon) alertWeaponOwner(st, shop, by);
    else if (shop.service && !shop.ownerAlert) {
      shop.ownerAlert = true;
      insideServiceUnits(st, shop.idx).forEach((u, i) => { exitService(st, u, i); u.order = null; u.state = "idle"; });
      const c = st.nav.snap(shop.x, shop.y + 6);
      const owner = st.addUnit("shopowner", "owner", c[0] * CW + CW / 2, c[1] * CH + CH / 2, 0);
      owner.weapon = 1; owner.ammo = 1; owner.home = [owner.x, owner.y];
      owner.shopIdx = shop.idx; owner.serviceShop = true; shop.ownerUnit = owner.id;
      st.events.push({ t: "serviceOwner", x: shop.x, y: shop.y, by, kind: "owner", shop: shop.idx, unit: owner.id });
    }
    // Hp -= (1-armour)×dano, como no HLTBuilding original
    shop.hp -= dmg * (1 - (shop.armor || 0));
    st.events.push({ t: "shopHit", x: shop.x, y: shop.y, by, kind,
      shop: shop.idx, weapon: !!shop.isWeapon, move: move || null });
    if (shop.hp <= 0) {
      shop.hp = 0;
      shop.broken = true; shop.state = "trashed";
      shop.repairT = REPAIR_S;
      // Diego (21:30): bar quebrado NÃO é saqueado — sem TakeMoney
      // no golpe; o caixa fica no bar até a opção "roubar" entrar
      // e transferir (insidePub/lootingPub). Loja comum segue fiel.
      if (shop.kind === "pub") shop.loot = Math.floor(shop.money || 0);
      else takeMoney(st, shop, by);
      if (shop.kind === "pub") {
        shop.owner = null; shop.cap = 0; shop.capBy = null;
        shop.occupant = null;
        exitAllFromPub(st, shop);
      }
      triggerShopAlarm(st, shop, by); // quebrou loja comercial: alarme
      if (by) st.storyBroken[by] = (st.storyBroken[by] || 0) + 1;
      { const pl=playerById(st,by); if(pl&&pl.params)pl.params.thingTrashed+=1; }
      st.events.push({ t: "shopBroken", x: shop.x, y: shop.y, by, kind,
        shop: shop.idx, weapon: !!shop.isWeapon });
    }
    return true;
  }
  /* Posições em volta de uma pilha de onde dá para arremessar na loja:
     dentro da área da pilha, andável, no alcance e com linha de visão. */
  function brickShopSlots(st, anchor, shop, count) {
    const candidates = [];
    for (let dx = -96; dx <= 96; dx += 14)
      for (let dy = -48; dy <= 48; dy += 7) {
        const x = anchor.x + dx, y = anchor.y + dy;
        if (dist2(x, y, anchor.x, anchor.y) > BRICK_PILE_NEAR) continue;
        if (dist2(x, y, shop.x, shop.y) > TURRET_RANGE) continue;
        const c = st.nav.snap(x, y);
        const sx = c[0] * CW + CW / 2, sy = c[1] * CH + CH / 2;
        if (!st.nav.walkableAt(sx, sy)) continue;
        if (!st.nav.sight(sx, sy, shop.x, shop.y)) continue;
        candidates.push([sx, sy, dist2(sx, sy, shop.x, shop.y)]);
      }
    candidates.sort((a, b) => a[2] - b[2]);
    const used = new Set(), slots = [];
    for (const [x, y] of candidates) {
      const key = Math.floor(x / CW) + "," + Math.floor(y / CH);
      if (used.has(key)) continue;
      used.add(key);
      slots.push([x, y]);
      if (slots.length >= Math.max(count, 1)) break;
    }
    return slots;
  }
  function brickShopPlan(st, units, shop) {
    // só arremessa quem tem pedra na mão (entrou na torre e saiu
    // com ela); o prédio precisa estar ao alcance a partir de onde a
    // unidade consegue se posicionar com visão da fachada
    const withBricks = units.filter(u => (u.bricks || 0) > 0);
    if (!withBricks.length)
      return { error: "sem pedra na mão — clique na torre de tijolos e saia com uma pedra primeiro" };
    const plan = [];
    for (const u of withBricks) {
      if (dist2(u.x, u.y, shop.x, shop.y) <= TURRET_RANGE &&
          st.nav.sight(u.x, u.y, shop.x, shop.y)) {
        plan.push({ u, slot: [u.x, u.y] });
        continue;
      }
      const slots = brickShopSlots(st, shop, shop, 1);
      if (slots.length) plan.push({ u, slot: slots[0] });
    }
    if (!plan.length)
      return { error: "prédio fora do alcance dos tijolos / sem linha de visão para a fachada" };
    return { plan };
  }
  /* Coleta de tijolos (Diego, 21 dez 2026): passar por cima da
     área NÃO coleta. Só coleta quem clicou na área de torre/pilha
     e entrou em posição de torre; aí a pilha repõe a pedra.
     Evento só quando coleta de verdade. */
  function collectBricks(st, u) {
    if (u.dead || isInside(u) || u.turret === null ||
        (u.bricks || 0) >= BRICK_CAPACITY)
      return false;
    u.bricks = BRICK_CAPACITY;
    st.events.push({ t: "collectBricks", x: u.x, y: u.y, by: u.owner,
      kind: u.kind, unit: u.id, bricks: u.bricks });
    return true;
  }
  /* Sair da torre por ordem/movimento: leva 1 pedra, mesmo se
     acabou de arremessar e a reposição do próximo passo ainda
     não aconteceu. Morte/prisão/desmaio não usam este caminho. */
  function leaveTurret(st, u) {
    if (u.turret === null) return false;
    u.turret = null;
    if (!u.dead && !isInside(u)) u.bricks = BRICK_CAPACITY;
    return true;
  }

  /* ---------------- comandos (validados no host) ---------------- */
  function applyCommand(st, playerId, cmd) {
    if (st.over) return { ok: false, error: "partida terminada" };
    const player = playerById(st, playerId);
    if (!player || player.eliminated) return { ok: false, error: "jogador inválido/eliminado" };
    if (!cmd || typeof cmd.t !== "string") return { ok: false, error: "comando inválido" };
    if (cmd.t === "recruit") {
      const pub = st.pubs[cmd.pub];
      const kind = cmd.kind;
      // 0.8.9 (Diego): garota de programa só no bordel, nunca no bar;
      // polícia/riot também não são unidades compráveis (substitui a
      // regra anterior dele de polícia recrutável a €800 no pub)
      if (kind === "chick") return { ok: false, error: "garota de programa só no bordel, não no bar" };
      if (kind === "police" || kind === "riot") return { ok: false, error: "polícia não é unidade que dá pra comprar" };
      if (kind === "suit") return { ok: false, error: "suit só se contrata no hotel" };
      if (kind === "skin") return { ok: false, error: "skin fora do jogo por hora" }; // Diego, 21 dez 2026 22:25
      if (!pub || !TYPES[kind] || kind === "innocent" || kind === "owner" || kind === "riot") return { ok: false, error: "recrutamento inválido" };
      if (!pub.access) return { ok: false, error: "pub sem acesso (fachada sobreposta) — não dá para dominar nem recrutar" };
      if (pub.owner !== playerId) return { ok: false, error: "o pub não é seu" };
      // Diego (22 dez 2026 00:00): no original comprar unidade não
      // tem tempo de espera — sem cooldown de recrutamento (o
      // intervalo de 5 s era palpite nosso). Estoque/preço seguem.
      // estoque finito por tipo (confirmado; inicial palpite)
      if (PUB_STOCK_KINDS.includes(kind) &&
          (!pub.stock || (pub.stock[kind] || 0) <= 0))
        return { ok: false, error: "sem " + TYPES[kind].name +
          " no pub agora (estoque por tipo esgotado; repõe com o tempo)" };
      const price = TYPES[kind].price;
      if (player.cash < price) return { ok: false, error: "dinheiro insuficiente" };
      spendCash(player, price);
      pub.money = (pub.money || 0) + Math.floor(price / 4); // caixa 1/4
      if (PUB_STOCK_KINDS.includes(kind)) pub.stock[kind] -= 1;
      /* 0.8.9 (Diego): "Quando o lider específico estiver selecionado,
         a unidade comprada no bar vai pra esse líder" — o cliente manda
         cmd.leader (id do líder selecionado) e o recruta entra no
         grupo dele. Sem líder específico (ou líder inválido/morto/de
         outro jogador), mantém o comportamento atual: grupo 0. */
      const found = cmd.leader !== undefined && cmd.leader !== null
        ? unitById(st, cmd.leader) : null;
      const leader = found && found.owner === playerId &&
        found.kind === "leader" && !found.dead ? found : null;
      const group = leader ? leader.group : 0;
      const c = st.nav.snap(pub.x + (st.rng() * 30 - 15), pub.y + 6 + st.rng() * 10);
      const u = st.addUnit(playerId, kind, c[0] * CW + CW / 2, c[1] * CH + CH / 2, group);
      st.events.push({ t: "recruit", player: playerId, kind, x: u.x, y: u.y,
        unit: u.id, group, leader: leader ? leader.id : null });
      return { ok: true, group };
    }
    if (cmd.t === "hireSuit") {
      const shop = st.shops[cmd.shop];
      if (!shop || shop.kind !== "hotel") return { ok: false, error: "suit só se contrata no hotel" };
      if (shop.broken) return { ok: false, error: "hotel quebrado" };
      if (shop.suitStock === undefined) shop.suitStock = 2; // estoque palpite
      if (shop.suitStock <= 0) return { ok: false, error: "sem suit no hotel agora" };
      if (player.cash < TYPES.suit.price) return { ok: false, error: "dinheiro insuficiente: suit custa €" + TYPES.suit.price };
      spendCash(player, TYPES.suit.price);
      shop.suitStock -= 1;
      shop.money = (shop.money || 0) + Math.floor(TYPES.suit.price / 4); shop.loot = shop.money;
      const c = st.nav.snap(shop.x + (st.rng() * 30 - 15), shop.y + 6 + st.rng() * 10);
      const u = st.addUnit(playerId, "suit", c[0] * CW + CW / 2, c[1] * CH + CH / 2, 0);
      u.loyalty = 110;
      st.events.push({ t: "hireSuit", x: u.x, y: u.y, by: playerId, kind: "suit", unit: u.id, shop: shop.idx });
      return { ok: true, unit: u.id };
    }
    if (cmd.t === "giveBeer") {
      // rodada de cerveja (Logix HLTPub::GiveBeer, ver constantes)
      const pub = st.pubs[cmd.pub];
      if (!pub || !pub.access) return { ok: false, error: "pub sem acesso" };
      if (pub.owner !== playerId) return { ok: false, error: "o pub não é seu" };
      const amount = Math.round(Number(cmd.amount) || 0);
      if (amount < BEER_STEP || amount > BEER_MAX || amount % BEER_STEP !== 0)
        return { ok: false, error: "rodada deve ser €" + BEER_STEP +
          "–€" + BEER_MAX + " em passos de €" + BEER_STEP };
      if (player.cash < amount)
        return { ok: false, error: "dinheiro insuficiente para a rodada (€" + amount + ")" };
      spendCash(player, amount);
      pub.beerAmount = amount;
      pub.money += Math.floor(amount / 4);
      pub.supporterBeer += amount;
      // GiveBeer original (0.7.8): TODOS os contidos bebem e entram no
      // divisor, sem filtro de dono — unidade alheia dentro dilui a
      // rodada e também ganha Beer. Parâmetro 7 (beer drunk, placar do
      // Drink It!): cada hardcore contido soma amount/contidos
      // (divisão inteira) ao SEU dono; supporter não pontua.
      const inside = insidePubUnits(st, pub.idx);
      let param7 = 0;
      if (inside.length) {
        const perUnit = Math.floor(amount / inside.length);
        for (const u of inside) {
          if (BEER_HARDCORE.includes(u.kind)) {
            const owner = playerById(st, u.owner);
            if (owner) {
              owner.beerSpent = (owner.beerSpent || 0) + perUnit;
              if (u.owner === playerId) param7 += perUnit;
            }
          }
          u.beer = Math.min(1, (u.beer || 0) +
            (BEER_FACTOR[u.kind] || 2.0) * perUnit * 0.02);
        }
      }
      let supporters = 0;
      while (pub.supporterBeer >= 100) {
        pub.supporterBeer -= 100;
        const c = st.nav.snap(pub.x + (st.rng() * 30 - 15),
          pub.y + 6 + st.rng() * 10);
        const u = st.addUnit(playerId, "supporter",
          c[0] * CW + CW / 2, c[1] * CH + CH / 2, 0);
        supporters++;
        st.events.push({ t: "beerSupporter", player: playerId,
          kind: "supporter", x: u.x, y: u.y, pub: pub.idx, unit: u.id });
      }
      st.events.push({ t: "giveBeer", x: pub.x, y: pub.y, by: playerId,
        pub: pub.idx, amount, inside: inside.length, supporters, param7,
        supporterBeer: pub.supporterBeer, money: pub.money });
      return { ok: true, amount, supporters, param7,
               supporterBeer: pub.supporterBeer, inside: inside.length };
    }
    if (cmd.t === "buyWeapon" || cmd.t === "buyAmmo") {
      // compra dentro da loja de armas, validada no host
      const shop = st.weaponShops[cmd.shop];
      const u = unitById(st, cmd.unit);
      if (!shop || !shop.access) return { ok: false, error: "loja de armas sem acesso" };
      if (shop.broken || shop.ownerAlert)
        return { ok: false, error: "loja de armas sendo saqueada/quebrada — o dono fechou o serviço" };
      if (!u || u.owner !== playerId || u.dead)
        return { ok: false, error: "unidade inválida" };
      if (u.insideWeapon !== shop.idx)
        return { ok: false, error: "a unidade precisa estar dentro da loja de armas para comprar" };
      const w = weaponOf(u.kind);
      if (!w) return { ok: false, error: TYPES[u.kind].name + " não compra arma" };
      if (cmd.t === "buyAmmo") {
        // recarga confirmada: enche até o teto (líder 6/hool 3),
        // cobrando por bala faltante; caixa recebe custo/4
        const reload = ammoReloadCost(u);
        if (!reload)
          return { ok: false, error: "só líder (pistola), biker (corrente) e hooligan (explosivos) usam munição — compre a arma primeiro; corpo a corpo dos outros é infinito" };
        if (reload.missing <= 0) return { ok: false, error: "munição já está cheia (" + w.ammoMax + ")" };
        if (player.cash < reload.total)
          return { ok: false, error: "dinheiro insuficiente para munição (€" +
            reload.total + " = " + reload.missing + " × €" + reload.per + ")" };
        spendCash(player, reload.total);
        shop.money = (shop.money || 0) + Math.floor(reload.total / 4);
        shop.loot = shop.money;
        u.ammo = w.ammoMax;
        st.events.push({ t: "buyAmmo", x: shop.x, y: shop.y, by: playerId,
          kind: u.kind, unit: u.id, ammo: u.ammo, price: reload.total, shop: shop.idx });
        return { ok: true, price: reload.total };
      }
      if (u.kind === "chick") // chick não faz upgrade (confirmado)
        return { ok: false, error: "chick não compra arma" };
      const weaponMax = st.story ? (st.map.num <= 2 ? 1 : st.map.num <= 5 ? 2 : 3) : 3;
      if (u.weapon >= weaponMax)
        return { ok: false, error: TYPES[u.kind].name + " já está com " + w.name + " nível máximo (3)" };
      const price = w.price[u.weapon];
      if (player.cash < price)
        return { ok: false, error: "dinheiro insuficiente: " + w.name +
          " nível " + (u.weapon + 1) + " custa €" + price };
      spendCash(player, price);
      shop.money = (shop.money || 0) + Math.floor(price / 4); // caixa 1/4
      shop.loot = shop.money;
      u.weapon += 1;
      // arma com munição garante mínimo 3 balas (confirmado);
      // corrente do biker vem cheia (regra de Diego)
      if (w.ammoMax)
        u.ammo = u.kind === "biker" ? w.ammoMax
          : Math.max(u.ammo || 0, 3);
      st.events.push({ t: "buyWeapon", x: shop.x, y: shop.y, by: playerId,
        kind: u.kind, unit: u.id, level: u.weapon, weapon: w.name,
        dmg: w.dmg[u.weapon - 1], price, shop: shop.idx });
      return { ok: true };
    }
    if (cmd.t === "buyPills" || cmd.t === "dopeUp" || cmd.t === "hireChick" || cmd.t === "restore") {
      const shop = st.shops[cmd.shop];
      if (!shop || !shop.service || !shop.access) return { ok: false, error: "estabelecimento inválido/sem acesso" };
      if (shop.broken || shop.ownerAlert) return { ok: false, error: shop.label + " sendo atacado(a) — serviço fechado, dono defendendo" };
      const insideMine = insideServiceUnits(st, shop.idx).filter(u => u.owner === playerId);
      if (!insideMine.length) return { ok: false, error: "entre no estabelecimento primeiro (direito simples)" };
      if (cmd.t === "buyPills") {
        if (shop.kind !== "dope") return { ok: false, error: "pílulas só na loja de dope" };
        const leader = insideMine.find(u => u.kind === "leader" && (cmd.unit === undefined || u.id === cmd.unit));
        if (!leader) return { ok: false, error: "o painel de dope só abre com um líder dentro (manual)" };
        const amount = [1,5,10].includes(cmd.amount) ? cmd.amount : 1;
        if (player.cash < PILL_COST * amount) return { ok: false, error: "dinheiro insuficiente: " + amount + " pílula(s) custam €" + PILL_COST * amount };
        spendCash(player, PILL_COST * amount); leader.pills = (leader.pills || 0) + amount;
        shop.money = (shop.money || 0) + 25 * amount; shop.loot = shop.money; // caixa 1/4
        st.events.push({ t: "buyPills", x: shop.x, y: shop.y, by: playerId, kind: "leader", unit: leader.id, amount, pills: leader.pills, shop: shop.idx });
        return { ok: true, pills: leader.pills };
      }
      if (cmd.t === "dopeUp") {
        if (shop.kind !== "dope") return { ok: false, error: "dopar a seleção só dentro da loja de dope" };
        const targets = insideMine.filter(u => u.kind !== "chick");
        if (player.cash < PILL_COST * targets.length) return { ok: false, error: "dinheiro insuficiente para dopar " + targets.length + " (€" + PILL_COST * targets.length + ")" };
        spendCash(player, PILL_COST * targets.length);
        shop.money = (shop.money || 0) + 25 * targets.length; shop.loot = shop.money;
        targets.forEach(u => addDope(u, 1)); // 0,33×fator; overdose mata no tick
        st.events.push({ t: "dopeUp", x: shop.x, y: shop.y, by: playerId, shop: shop.idx, amount: targets.length });
        return { ok: true, amount: targets.length };
      }
      if (cmd.t === "hireChick") {
        if (shop.kind !== "sex") return { ok: false, error: "chick só no bordel" };
        if (player.cash < TYPES.chick.price) return { ok: false, error: "dinheiro insuficiente: chick custa €" + TYPES.chick.price };
        spendCash(player, TYPES.chick.price);
        shop.money = (shop.money || 0) + Math.floor(TYPES.chick.price / 4); shop.loot = shop.money;
        const c = st.nav.snap(shop.x + (st.rng() * 30 - 15), shop.y + 6 + st.rng() * 10);
        const u = st.addUnit(playerId, "chick", c[0] * CW + CW / 2, c[1] * CH + CH / 2, 0);
        st.events.push({ t: "hireChick", x: u.x, y: u.y, by: playerId, kind: "chick", unit: u.id, shop: shop.idx });
        return { ok: true, unit: u.id };
      }
      // restore do bordel (confirmado): €25, caixa +€6, Hp +60%
      // do faltante (enche se >92), Cons cheia, stamina fixa 20,
      // Fear/Anger metade — não é cura cheia nem custo de stamina
      if (shop.kind !== "sex") return { ok: false, error: "restaurar saúde só no bordel" };
      const u = insideMine.find(x => x.id === cmd.unit) || insideMine[0];
      if (u.hp >= 100 && (u.cons ?? 100) >= 100) return { ok: false, error: TYPES[u.kind].name + " já está com saúde cheia" };
      if (player.cash < RESTORE_COST) return { ok: false, error: "dinheiro insuficiente: restaurar custa €" + RESTORE_COST };
      spendCash(player, RESTORE_COST);
      shop.money = (shop.money || 0) + 6; shop.loot = shop.money;
      restoreUnit(u);
      st.events.push({ t: "restore", x: shop.x, y: shop.y, by: playerId, kind: u.kind, unit: u.id, shop: shop.idx });
      return { ok: true };
    }
    if (cmd.t === "attackCar") {
      const car = st.cars[cmd.car];
      if (!car || car.hp <= 0) return { ok: false, error: "carro inválido/quebrado" };
      const ids2 = Array.isArray(cmd.units) ? cmd.units : [];
      ids2.map(id => unitById(st, id)).filter(u => u && u.owner === playerId && !u.dead && u.kind !== "supporter" && !isInside(u))
        .forEach((u, k) => { leaveTurret(st, u); u.order = { t: "attackCar", car: car.idx, slot: k, run: !!cmd.run }; u.path = []; u.repath = 0; });
      return { ok: true };
    }
    if (!CAR_DRIVING_ENABLED &&
        (cmd.t === "enterCar" || cmd.t === "driveCar"))
      return { ok: false,
        error: "carro é só cenário por enquanto — não dá para entrar/dirigir" };
    if (cmd.t === "driveCar") {
      const car = st.cars[cmd.car];
      if (!car || car.hp <= 0) return { ok: false, error: "carro inválido/quebrado" };
      const inside = st.units.filter(u => u.insideCar === car.idx && !u.dead);
      if (!inside.length || inside[0].owner !== playerId)
        return { ok: false, error: "coloque suas unidades dentro do carro primeiro (direito no carro)" };
      // Diego 23:41: carro só pode ser pilotado pelo biker
      if (!inside.some(u => u.kind === "biker"))
        return { ok: false, error: "só o biker pilota o carro — coloque um biker dentro" };
      car.owner = playerId;
      car.dest = [Number(cmd.x) || car.x, Number(cmd.y) || car.y];
      car.path = st.nav.findPath(car.x, car.y, car.dest[0], car.dest[1]);
      return { ok: true };
    }
    const ids = Array.isArray(cmd.units) ? cmd.units.slice(0, 64) : [];
    const direct = ["move","attack","attackVan","attackCar","turret","push","enterCar"].includes(cmd.t);
    const units = ids.map(id => unitById(st, id)).filter(u => u && u.owner === playerId && !u.dead && !(direct && u.kind === "supporter"));
    if (!units.length) return { ok: false, error: "supporter não é controlado diretamente — ele segue o líder" };
    if (cmd.t === "enterCar") {
      const car = st.cars[cmd.car];
      if (!car || car.hp <= 0) return { ok: false, error: "carro inválido/quebrado" };
      const inside = st.units.filter(u => u.insideCar === car.idx && !u.dead);
      if (inside.length && inside[0].owner !== playerId)
        return { ok: false, error: "carro ocupado por outra torcida" };
      const room = CAR_CAPACITY - inside.length;
      if (room <= 0) return { ok: false, error: "carro cheio (" + CAR_CAPACITY + ")" };
      // Diego 23:41: carro só acessível com biker na seleção
      // (ou já dentro); passageiros entram junto com ele
      if (!inside.some(u => u.kind === "biker") &&
          !units.some(u => u.kind === "biker" && !isInside(u)))
        return { ok: false, error: "carro só com biker na seleção (só ele pilota)" };
      units.filter(u => !isInside(u)).slice(0, room).forEach(u => {
        u.order = { t: "enterCar", car: car.idx, run: true };
        u.path = []; u.repath = 0; leaveTurret(st, u);
      });
      return { ok: true };
    }
    if (cmd.t === "exitCar") {
      const inside = units.filter(u => u.insideCar !== null && u.insideCar !== undefined);
      if (!inside.length) return { ok: false, error: "ninguém seu está dentro de carro" };
      inside.forEach((u, i) => {
        const car = st.cars[u.insideCar];
        u.insideCar = null; u.order = null; u.state = "idle";
        const c = st.nav.snap((car ? car.x : u.x) + (i % 3 - 1) * 24,
                              (car ? car.y : u.y) + 14 + Math.floor(i / 3) * 12);
        u.x = c[0] * CW + CW / 2; u.y = c[1] * CH + CH / 2;
      });
      return { ok: true };
    }
    if (cmd.t === "push") {
      const box = st.pushes[cmd.push];
      if (!box) return { ok: false, error: "container inválido" };
      const bulches = units.filter(u => u.kind === "bulch" && !isInside(u));
      if (!bulches.length)
        return { ok: false, error: "só o bulch empurra o container verde" };
      // Diego (0.8.1): a grade/container só é empurrado por 1
      // personagem — um único empurrador ativo por vez, seja do mesmo
      // jogador, rival ou CPU. Os demais bulches da seleção não somam
      // força nem animação; reordenar o MESMO empurrador só muda o destino.
      const active = st.units.find(u => !u.dead && u.order &&
        u.order.t === "push" && u.order.push === box.idx);
      const pusher = active && bulches.includes(active) ? active : bulches[0];
      if (active && active !== pusher)
        return { ok: false,
          error: "só um bulch empurra o container — já há um empurrando" };
      pusher.order = { t: "push", push: box.idx,
        x: Number(cmd.x) || box.x, y: Number(cmd.y) || box.y };
      pusher.path = []; pusher.repath = 0; leaveTurret(st, pusher);
      return { ok: true, pusher: pusher.id };
    }
    if (cmd.t === "attackVan") {
      const van = st.vans[cmd.van];
      if (!van) return { ok: false, error: "van inválida" };
      if (van.broken) return { ok: false, error: "van já quebrada — presos libertados" };
      units.filter(u => !isInside(u)).forEach((u, k) => {
        leaveTurret(st, u);
        u.order = { t: "attackVan", van: van.idx, slot: k, run: !!cmd.run };
        u.path = []; u.repath = 0;
      });
      return { ok: true, prisoners: vanPrisoners(st, van.idx).length };
    }
    if (cmd.t === "leaveShop") {
      const shop = shopOf(st, cmd);
      if (cmd.weapon) {
        const insideW = units.filter(u => u.insideLootWeapon !== null &&
          (cmd.shop === undefined || u.insideLootWeapon === cmd.shop));
        if (!insideW.length && cmd.shop !== undefined && shop)
          insideW.push(...insideLootWeaponUnits(st, shop.idx)
            .filter(u => u.owner === playerId));
        if (!insideW.length) return { ok: false, error: "ninguém seu está saqueando essa loja de armas" };
        insideW.forEach((u, i) => { exitLootWeapon(st, u, i); u.order = null; u.state = "idle"; });
        return { ok: true };
      }
      const inside = units.filter(u => u.insideShop !== null &&
        (cmd.shop === undefined || u.insideShop === cmd.shop));
      if (!inside.length && cmd.shop !== undefined && shop) {
        inside.push(...insideUnits(st, shop.idx).filter(u => u.owner === playerId));
      }
      if (!inside.length) return { ok: false, error: "ninguém seu está dentro dessa loja" };
      inside.forEach((u, i) => { exitShop(st, u, i); u.order = null; u.state = "idle"; });
      return { ok: true };
    }
    if (cmd.t === "leavePub") {
      const pub = st.pubs[cmd.pub];
      const inside = units.filter(u => u.insidePub !== null &&
        (cmd.pub === undefined || u.insidePub === cmd.pub));
      if (!inside.length && cmd.pub !== undefined && pub)
        inside.push(...insidePubUnits(st, pub.idx)
          .filter(u => u.owner === playerId));
      if (!inside.length)
        return { ok: false, error: "ninguém seu está dentro desse pub" };
      inside.forEach((u, i) => { exitPub(st, u, i); u.order = null; u.state = "idle"; });
      return { ok: true };
    }
    if (cmd.t === "leaveWeapon") {
      const shop = st.weaponShops[cmd.shop];
      const inside = units.filter(u => u.insideWeapon !== null &&
        (cmd.shop === undefined || u.insideWeapon === cmd.shop));
      if (!inside.length && cmd.shop !== undefined && shop)
        inside.push(...insideWeaponUnits(st, shop.idx)
          .filter(u => u.owner === playerId));
      if (!inside.length)
        return { ok: false, error: "ninguém seu está dentro dessa loja de armas" };
      inside.forEach((u, i) => { exitWeapon(st, u, i); u.order = null; u.state = "idle"; });
      return { ok: true };
    }
    if (cmd.t === "stop") {
      units.forEach(u => {
        if (u.insideShop !== null) exitShop(st, u);
        if (u.insideWeapon !== null) exitWeapon(st, u);
        if (u.insideLootWeapon !== null) exitLootWeapon(st, u);
        if (u.insidePub !== null) exitPub(st, u);
        if (u.insideService !== null && u.insideService !== undefined) exitService(st, u);
        if (u.turret !== null) u.holdT = 2.5; // sai da torre ficando no lugar
        leaveTurret(st, u);
        u.order = null; u.path = []; u.state = "idle";
      });
      return { ok: true };
    }
    // ordens para fora tiram a unidade da loja primeiro (aparece na porta)
    const exitsForOrder = () => units.forEach(u => {
      u.holdT = 0;
      if (u.insideShop !== null &&
          !(cmd.t === "loot" && u.insideShop === cmd.shop)) exitShop(st, u);
      if (u.insideWeapon !== null &&
          !(cmd.t === "enterWeapon" && u.insideWeapon === cmd.shop))
        exitWeapon(st, u);
      if (u.insideLootWeapon !== null &&
          !(cmd.weapon && cmd.t === "loot" && u.insideLootWeapon === cmd.shop))
        exitLootWeapon(st, u);
      if (u.insidePub !== null &&
          !(cmd.t === "enterPub" && u.insidePub === cmd.pub))
        exitPub(st, u);
      if (u.insideService !== null && u.insideService !== undefined &&
          !(cmd.t === "enterService" && u.insideService === cmd.shop))
        exitService(st, u);
    });
    if (cmd.t === "enterService" || cmd.t === "leaveService") {
      const shop = st.shops[cmd.shop];
      if (!shop || !shop.service) return { ok: false, error: "só loja de dope/bordel têm serviço" };
      if (cmd.t === "leaveService") {
        const inside = units.filter(u => u.insideService === shop.idx);
        if (!inside.length) inside.push(...insideServiceUnits(st, shop.idx).filter(u => u.owner === playerId));
        if (!inside.length) return { ok: false, error: "ninguém seu está dentro" };
        inside.forEach((u, i) => { exitService(st, u, i); u.order = null; u.state = "idle"; });
        return { ok: true };
      }
      if (!shop.access) return { ok: false, error: shop.label + " sem acesso (fachada sobreposta)" };
      if (shop.broken || shop.ownerAlert || shop.occupant) return { ok: false, error: shop.label + " sendo saqueado/atacado — serviço fechado" };
      exitsForOrder();
      units.forEach((u, k) => {
        if (u.insideService === shop.idx) { u.order = null; u.state = "inside"; return; }
        leaveTurret(st, u); u.order = { t: "service", shop: shop.idx, slot: k, run: !!cmd.run };
        u.path = []; u.repath = 0;
      });
      return { ok: true };
    }
    if (cmd.t === "giveDope") {
      const leader = units.find(u => u.kind === "leader" && (u.pills || 0) > 0 && !isInside(u));
      if (!leader) return { ok: false, error: "selecione um líder com pílulas (compre na loja de dope)" };
      const targets = units.filter(u => u !== leader && !isInside(u) && dist2(u.x, u.y, leader.x, leader.y) <= 260);
      if (!targets.length) return { ok: false, error: "nenhum colega selecionado perto do líder para receber dope" };
      let given = 0;
      for (const u of targets) { if (leader.pills <= 0) break; leader.pills--; addDope(u, 1); given++; }
      st.events.push({ t: "giveDope", x: leader.x, y: leader.y, by: playerId, kind: "leader", unit: leader.id, amount: given, pills: leader.pills });
      return { ok: true, amount: given, pills: leader.pills };
    }
    if (cmd.t === "flirt") {
      const chick = units.find(u => u.kind === "chick" && !isInside(u));
      const target = unitById(st, cmd.target);
      if (!chick) return { ok: false, error: "flirt é especial da chick (contrate no bordel)" };
      if (!target || target.dead || target.owner === playerId || isInside(target)) return { ok: false, error: "alvo inválido" };
      // limite de alvos por grade da chick (confirmado 2/4/8)
      if ((chick.flirtCount || 0) >= flirtMaxTargets(chick))
        return { ok: false, error: "chick já flertou com " +
          chick.flirtCount + " (limite da grade dela: " +
          flirtMaxTargets(chick) + ")" };
      exitsForOrder();
      leaveTurret(st, chick); chick.order = { t: "flirt", target: target.id, run: !!cmd.run }; chick.path = []; chick.repath = 0;
      return { ok: true };
    }
    if (cmd.t === "breakIn") {
      const shop = st.shops[cmd.shop];
      if (!shop || shop.kind !== "home") return { ok: false, error: "break-in do rat é em casa/residência (manual)" };
      if (!shop.access) return { ok: false, error: "casa sem acesso (fachada sobreposta)" };
      if (shop.loot <= 0) return { ok: false, error: "casa esgotada" };
      if (shop.occupant && shop.occupant !== playerId) return { ok: false, error: "casa ocupada por outro time" };
      const rats = units.filter(u => u.kind === "rat");
      if (!rats.length) return { ok: false, error: "break-in é especial do rat — selecione um rat" };
      exitsForOrder();
      rats.forEach((u, k) => { leaveTurret(st, u); u.order = { t: "breakIn", shop: shop.idx, slot: k, run: !!cmd.run }; u.path = []; u.repath = 0; });
      return { ok: true, rats: rats.length };
    }
    if (cmd.t === "chant") {
      // cantar: param onde estão e fazem a animação C; qualquer outra
      // ordem (mover/atacar/…) substitui e cancela o canto
      exitsForOrder();
      const CHANT_KINDS = ["rat", "raver", "supporter", "biker", "bulch", "leader", "hool"];
      units.filter(u => CHANT_KINDS.includes(u.kind)).forEach(u => {
        leaveTurret(st, u); u.path = []; u.run = false;
        u.order = { t: "chant" }; u.state = "chant";
      });
      st.events.push({ t: "chant", by: playerId,
        units: units.map(u => u.id), kinds: units.map(u => u.kind),
        kind: units.length ? units[0].kind : null,
        x: units.length ? units[0].x : 0, y: units.length ? units[0].y : 0 });
      return { ok: true };
    }
    if (cmd.t === "rave") {
      // Rave (especial do raver, manual): dança parado com o estéreo —
      // u002x em loop contínuo enquanto dançar (confirmado por Diego
      // jogando, 21 dez 2026; era a hipótese u002x=Rave). Só ravers da
      // seleção dançam; qualquer outra ordem substitui e para a música.
      const ravers = units.filter(u => u.kind === "raver");
      if (!ravers.length)
        return { ok: false, error: "Rave é especial do raver — selecione um raver" };
      exitsForOrder();
      ravers.forEach(u => {
        leaveTurret(st, u); u.path = []; u.run = false;
        u.order = { t: "rave" }; u.state = "rave";
      });
      st.events.push({ t: "rave", by: playerId,
        units: ravers.map(u => u.id), kind: "raver",
        x: ravers[0].x, y: ravers[0].y });
      return { ok: true, ravers: ravers.length };
    }
    if (cmd.t === "turret") {
      const brick = st.bricks[cmd.brick];
      if (!brick) return { ok: false, error: "pilha de tijolos inválida" };
      const occupant = turretOccupant(st, brick.idx);
      if (occupant && occupant !== playerId)
        return { ok: false, error: "pilha de tijolos ocupada por outro time em torre — ataque os ocupantes ou escolha outra pilha" };
      exitsForOrder();
      return assignTurret(st, playerId, units, brick, cmd.run);
    }
    if (cmd.t === "move") {
      const x = clamp(+cmd.x || 0, 0, st.map.map_px[0]), y = clamp(+cmd.y || 0, 0, st.map.map_px[1]);
      // clicar no chão dentro da área do entulho posiciona em torre
      const brick = brickAt(st, x, y);
      if (brick) {
        const occupant = turretOccupant(st, brick.idx);
        if (occupant && occupant !== playerId)
          return { ok: false, error: "pilha de tijolos ocupada por outro time em torre — ataque os ocupantes ou escolha outra pilha" };
        exitsForOrder();
        return assignTurret(st, playerId, units, brick, cmd.run);
      }
      exitsForOrder();
      units.forEach((u, k) => {
        const ang = k * 2.4, rad = k ? 9 + 7 * Math.sqrt(k) : 0;
        // destino/formação dentro de colisão: para na célula andável
        // mais próxima, sem atravessar parede para chegar lá
        let tx = x + Math.cos(ang) * rad, ty = y + Math.sin(ang) * rad * 0.55;
        if (!st.nav.walkableAt(tx, ty)) {
          const c = st.nav.snap(tx, ty);
          tx = c[0] * CW + CW / 2; ty = c[1] * CH + CH / 2;
        }
        leaveTurret(st, u); // clicar fora da área sai da torre
        u.order = { t: "move", x: tx, y: ty, run: !!cmd.run };
        u.path = []; u.repath = 0;
      });
      return { ok: true };
    }
    if (cmd.t === "attack") {
      const target = unitById(st, cmd.target);
      if (!target || target.dead || target.owner === playerId)
        return { ok: false, error: "alvo inválido" };
      if (isInside(target))
        return { ok: false, error: "o alvo está dentro de um estabelecimento — espere ele sair" };
      exitsForOrder();
      units.forEach(u => {
        if (u.turret !== null) {
          // em torre, ordem manual só foca o alvo: não sai da posição
          u.order = { t: "turretHold", brick: u.turret, target: target.id };
          u.path = [];
        } else {
          u.order = { t: "attack", target: target.id, run: !!cmd.run };
          u.path = []; u.repath = 0;
        }
      });
      return { ok: true };
    }
    if (cmd.t === "enterWeapon") {
      const shop = st.weaponShops[cmd.shop];
      if (!shop) return { ok: false, error: "loja de armas inválida" };
      if (!shop.access)
        return { ok: false, error: "loja de armas sem acesso (fachada sobreposta, sem piso plano à frente)" };
      if (shop.broken || shop.ownerAlert || shop.occupant)
        return { ok: false, error: "loja de armas sendo saqueada/quebrada — serviço fechado, o dono está defendendo" };
      exitsForOrder();
      units.forEach((u, k) => {
        if (u.insideWeapon === shop.idx) { u.order = null; u.state = "inside"; return; }
        leaveTurret(st, u);
        u.order = { t: "weapon", shop: shop.idx, slot: k, run: !!cmd.run };
        u.path = []; u.repath = 0;
      });
      return { ok: true };
    }
    if (cmd.t === "loot" || cmd.t === "thrashShop" || cmd.t === "brickShop") {
      // menu radial da loja: assaltar € (loot, padrão), quebrar sem
      // assaltar (punho) e jogar tijolo (só perto de pilha)
      const shop = shopOf(st, cmd);
      if (!shop) return { ok: false, error: "prédio inválido" };
      const isPub = cmd.pub !== undefined && cmd.pub !== null;
      const shopLabel = cmd.weapon ? "loja de armas"
        : isPub ? "pub" : (shop.label || "loja").toLowerCase();
      // Diego (21 dez 2026 21:30): clique/toque simples no pub =
      // entrar, nunca saquear/quebrar. Saquear SÓ pela opção
      // "roubar" do menu radial (cmd.rob); quebrar/tijolo pelo menu
      // quebra sem saquear — o caixa fica no bar.
      if (isPub && cmd.t === "loot" && !cmd.rob)
        return { ok: false, error: "bar só é saqueado pela opção roubar do menu (segurar)" };
      if (isPub && cmd.t !== "loot" && !cmd.viaMenu)
        return { ok: false, error: "pub: clique simples entra; quebrar só pela opção do menu (segurar)" };
      // Diego 22 dez 2026 18:47: entrar na loja de armas (e dope/
      // prostíbulo, mesmo caminho) para comprar NÃO é assalto — o
      // dono só reage a quebrar/saquear. Como no bar: saque/quebra/
      // tijolo em estabelecimento de serviço intacto só pela opção
      // do menu radial (segurar); já quebrado/defendido, o assalto
      // em curso continua sem menu. Clique simples/Ctrl+direito/
      // toque com Correr = entrar (app.js), nunca loot direto.
      if (!isPub && (cmd.weapon || shop.service) && !shop.broken &&
          !shop.ownerAlert && !cmd.viaMenu)
        return { ok: false, error: shopLabel +
          ": clique simples entra para comprar; saquear/quebrar só pela opção do menu (segurar)" };
      if (isPub) shop.loot = Math.floor(shop.money || 0);
      if (!shop.access)
        return { ok: false, error: shopLabel + " sem acesso (fachada sobreposta, sem piso plano à frente) — não dá para saquear" };
      if (shop.loot <= 0 && !(cmd.t === "loot" && shop.broken)) return { ok: false, error: shopLabel + (shop.broken ? " já quebrado(a) — caixa já transferido" : " esgotado(a)") };
      if (shop.occupant && shop.occupant !== playerId)
        return { ok: false, error: shopLabel + " ocupado(a) por outro time saqueando — espere eles saírem" };
      if (cmd.t === "brickShop") {
        if (shop.broken)
          return { ok: false, error: shopLabel + " já quebrado(a) — assalte (€) para pegar o dinheiro" };
        const planned = brickShopPlan(st, units, shop);
        if (planned.error) return { ok: false, error: planned.error };
        exitsForOrder();
        for (const { u, slot } of planned.plan) {
          leaveTurret(st, u);
          u.order = { t: "brickShop", shop: shop.idx, weapon: !!cmd.weapon,
                      pub: isPub, x: slot[0], y: slot[1], run: !!cmd.run };
          u.path = []; u.repath = 0;
        }
        return { ok: true };
      }
      if (cmd.t === "thrashShop" && shop.broken)
        return { ok: false, error: shopLabel + " já quebrado(a) — assalte (€) para pegar o dinheiro" };
      exitsForOrder();
      const orderT = cmd.t === "loot" ? "loot" : "thrash";
      units.forEach((u, k) => { leaveTurret(st, u); u.order = { t: orderT, shop: shop.idx, weapon: !!cmd.weapon, pub: isPub, slot: k, run: !!cmd.run }; u.path = []; u.repath = 0; });
      return { ok: true };
    }
    if (cmd.t === "enterPub") {
      const pub = st.pubs[cmd.pub];
      if (!pub) return { ok: false, error: "pub inválido" };
      if (!pub.access)
        return { ok: false, error: "pub sem acesso (fachada sobreposta) — não dá para entrar" };
      if (pub.broken)
        return { ok: false, error: "pub quebrado/neutro — repare antes de entrar" };
      // Diego (21 dez 2026): pub converte quando a torcida ENTRA
      // dentro, não capturando a área em volta.
      const inside = insidePubUnits(st, pub.idx);
      const heading = st.units.filter(u => !u.dead && u.owner === playerId &&
        u.order && u.order.t === "pub" && u.order.pub === pub.idx &&
        !units.includes(u)).length;
      let free = PUB_CAPACITY - inside.length - heading;
      const already = units.filter(u => u.insidePub === pub.idx);
      const candidates = units.filter(u => u.insidePub !== pub.idx);
      if (free <= 0 && !already.length)
        return { ok: false, error: "pub cheio (" + inside.length + "/" +
          PUB_CAPACITY + " — capacidade é palpite declarado)" };
      exitsForOrder();
      let accepted = 0;
      units.forEach((u, k) => {
        if (u.insidePub === pub.idx) { u.order = null; u.state = "inside"; return; }
        if (free <= 0) return; // excedente fica fora, sem ordem nova
        free--; accepted++;
        leaveTurret(st, u);
        u.order = { t: "pub", pub: pub.idx, slot: k, run: !!cmd.run };
        u.path = []; u.repath = 0;
      });
      return { ok: true, accepted, rejected: candidates.length - accepted,
               capacity: PUB_CAPACITY, inside: inside.length };
    }
    if (cmd.t === "capture") {
      // capturar = entrar (conversão acontece dentro do bar)
      return applyCommand(st, playerId,
        Object.assign({}, cmd, { t: "enterPub" }));
    }
    return { ok: false, error: "comando desconhecido" };
  }

  /* ---------------- CPU simples (teste solo / desconexão) ---------------- */
  /* ===== MasterMind fases 4–11 (0.8.12, Diego 21 dez 2026 23:23) =====
     Tabela serializada dos arquivos originais (logix_extract.py
     mastermind level4–11; fase 8 da pesquisa logix_0811_pesquisa_cpu
     §3, parser trava nela): [tipo, idx, jogador, Priority, lista]
     jogador 2 = rival CPU, 3 = polícia, 1 = jogador (objetivos do
     jogador NÃO comandam unidade humana — regra do Diego; ficam
     registrados e fora da arbitragem). Priority < 0 = desligado
     até gatilho BotObjective ligar (valor/100, "off" = −1).
     CONFIRMADO (pesquisa CPU, disassembly): replanejamento a cada
     16 frames lógicos (~1,33 s); proposições Defend/Party/Money/
     Trouble/Donut/Patrol com as prioridades abaixo; Check de
     criminoso 0,8; Arrest atan_norm(crime da crew, dobrado);
     crime +0,1 briga vista / +0,2 tiro / +0,5 dano / +1 gatilho.
     HIPÓTESE rotulada: geradores Avoid/Clear/Control/Enter/Backup/
     Destroy/Program não lidos por completo — comportamento pelo
     nome + lista serializada; setor da unidade por centroide mais
     próximo (grade KM não exportada); poder da crew
     (Health+Cons)×dano com escala atan_norm(x)=(2/π)·atan(x)
     (a leitura traz atan(1/x) com monotonicidade contrária —
     escala não fechada); crews por grupo, sem os ids de unidade
     originais (não exportados); gatilhos sem condição/Enable da
     sequência do script não modelados (spawn/tram/banco seguem no
     storyStep); MP tem MasterMind vazio nos arquivos — CPU do MP
     continua heurística, sem objetivo serializado inventado. */
  const MM_TABLE = {
    st4: [["Party",1,2,.5,[53,55]],["Defend",18,2,.35,[53,54,55]],
      ["Defend",11,2,-1,[0,1,2]],["Defend",12,2,-1,[4,36,37]],
      ["Defend",13,2,-1,[3,26]],["Defend",14,2,-1,[23,24,25]],
      ["Defend",15,2,-1,[63,64,65]],["Defend",16,2,-1,[21]],
      ["Defend",17,2,-1,[16,20]],["Defend",19,2,-1,[51]],
      ["Defend",21,2,-1,[17]],["Defend",22,2,-1,[13,15]],
      ["Defend",23,2,-1,[7]],["Defend",24,2,-1,[9,10]],
      ["Defend",25,2,-1,[48,49,5,6]],["Defend",26,2,-1,[40,44,45,46,47]],
      ["Defend",27,2,-1,[39,41,42]],["Defend",28,2,-1,[27]],
      ["Trouble",2,2,-1,[4,28,29,26,20,21,15,12,13,5,7,8,30,31,32,33,51,52,53,54,38,39]],
      ["Defend",20,2,.5,[55]],
      ["Program",2,3,-1,[]],["Program",3,3,-1,[]],
      ["Program",4,3,-1,[]],["Program",5,3,-1,[]],
      ["Trouble",9,2,.3,[19,20,15]],["Trouble",8,2,.3,[27,35,30]],
      ["Trouble",7,2,.3,[8,7,17]],["Defend",6,2,.5,[53,54,55]]],
    st5: [["Defend",1,2,.3,[4,6,7]],["Defend",2,2,.3,[2,1,3]],
      ["Defend",3,2,.3,[22,35]],["Destroy",8,1,.5,[27,28,29,30]],
      ["Defend",4,2,-1,[11]],["Defend",5,2,-1,[14]],
      ["Defend",6,2,-1,[18]],["Defend",7,2,-1,[34,38,21,31]],
      ["Trouble",10,2,-1,[5,4,27,25,6,7,23]],
      ["Defend",11,2,-1,[24,25,26]],["Destroy",12,2,-1,[354]],
      ["Defend",13,2,-1,[38]]],
    st6: [["Party",1,2,.5,[86,6,84]],
      ["Destroy",2,2,.35,[527,528,535,536,537,659,664,665,668,669,670,833,842,860,861,862]],
      ["Defend",3,1,1,[80]],
      ["Trouble",10,2,.35,[42,35,76,32,70,84,85,86,87,74]],
      ["Trouble",12,2,-1,[43,34,33,15,83,84,85]],
      ["Trouble",13,2,-1,[36,35,76,32,70,22,59,58,73,72]],
      ["Backup",20,3,-1,[20,935,204]],
      ["Patrol",21,3,.3,[5,51,7]],["Patrol",22,3,.25,[9,51,11]],
      ["Patrol",23,3,.3,[16,4,58]],["Patrol",26,3,.25,[2,44,0,1]],
      ["Patrol",27,3,.3,[77,79,80]],["Patrol",28,3,.3,[80,81,82]],
      ["Program",30,3,.02,[]],["Program",31,3,.02,[]],
      ["Defend",29,3,.3,[40]],["Avoid",4,2,.5,[78,79,80,81]],
      ["Patrol",32,3,.2,[15,70,71,13]],
      ["Defend",4,2,.3,[84,85,86,87,88,72]]],
    st7: [["Defend",1,2,.3,[73]],["Party",2,2,.2,[73,52,29]],
      ["Defend",3,2,.4,[96,44,45,46,47,48,49,50,51,52,53]],
      ["Backup",10,3,.02,[1011]],
      ["Patrol",11,3,.02,[2,3]],["Patrol",11,3,.02,[16,3]],
      ["Patrol",11,3,.02,[3,27,28]],["Patrol",11,3,.02,[26,27,28,29,30]],
      ["Patrol",11,3,.02,[31,36,37]],["Patrol",11,3,.02,[77,78,79,80]],
      ["Patrol",11,3,.02,[8,66,67]],["Patrol",11,3,.02,[66,24,25]],
      ["Backup",9,3,-1,[556,557]],
      ["Program",30,3,-1,[]],["Program",31,3,-1,[]],
      ["Defend",4,2,.3,[33]],["Donut",20,3,.1,[20,21]],
      ["Clear",19,3,-1,[5,47,53,52,96,46]],
      ["Program",20,2,-1,[]],["Destroy",21,2,-1,[716]],
      ["Defend",4,2,.4,[29,30]],
      ["Patrol",11,3,.02,[17,18]],
      ["Destroy",22,2,-1,[716]],["Destroy",23,2,-1,[922,923]]],
    st8: [["Destroy",1,2,.3,[528,529,530,531,532,533,534,535,536,537,538,539,540,541,542,543,544,545,546,547,548,549,550,551]],
      ["Avoid",9,2,1,[12]],["Avoid",8,2,1,[13]],
      ["Avoid",19,3,1,[12]],["Avoid",18,3,1,[13]],
      ["Trouble",2,2,.2,[41,42,43,53,54,55,56,57]],
      ["Money",3,2,.2,[7]],["Money",4,2,.2,[29,24,25]],
      ["Trouble",5,2,.3,[39,36,29,25]],
      ["Backup",11,3,-1,[]],
      ["Defend",10,3,-1,[12,13,55,34,27,28,29]],
      ["Patrol",12,3,-1,[6,7,8,9,41,42,43,53,54,55,56,57,58,59]],
      ["Patrol",13,3,-1,[27,28,29,30,31,32,33,34,35,44,45,46,47,48,49,50,51,52]]],
    st9: [["Trouble",1,2,.3,[5,11,34,32,82,84,96,92,75]],
      ["Trouble",3,2,.3,[86,37,39,41,89,81,44,45]],
      ["Trouble",5,2,.3,[53,54,56,63,67,68,70,71,72]],
      ["Destroy",10,2,.4,[56]],["Destroy",11,2,.4,[57]],
      ["Destroy",12,2,.4,[58]],["Destroy",13,2,-1,[307]],
      ["Party",7,2,.5,[1,2,4]],["Destroy",14,2,-1,[19]],
      ["Defend",101,1,.3,[75]],["Defend",102,1,.3,[74,94,95]],
      ["Party",8,2,.5,[56]],["Program",10,2,1,[56,57,58]]],
    st10: [["Party",1,2,.25,[9]],["Party",2,2,.25,[61]],
      ["Party",3,2,.25,[28]],["Party",4,2,.25,[44]],
      ["Party",5,2,.25,[15,16]],["Enter",6,2,.5,[898]],
      ["Enter",7,1,.5,[347]],["Avoid",8,2,.6,[75,76]],
      ["Control",9,2,.6,[305,293,314,1061,5,10,521]],
      ["Control",10,2,-1,[305,293,304,1061,5,10]],
      ["Destroy",11,2,-1,[1093]],
      ["Clear",20,3,-1,[2,75,76]],
      ["Clear",21,3,-1,[8,77,78,79,80,81,82,83,84]],
      ["Backup",22,3,-1,[579,925]],["Party",12,2,.1,[81]]],
    st11: [["Destroy",3,2,-1,[640,641,642,643,645,649,653,644]],
      ["Clear",2,3,-1,[7,71,85,84,70,76,83,84]],
      ["Defend",4,2,-1,[71,66,39,15]],
      ["Destroy",5,2,-1,[170,171,172,652,654,656]],
      ["Destroy",6,3,-1,[43,65]],
      ["Trouble",7,2,-1,[0,1,2,8,9,10,13,14,15]],
      ["Clear",1,3,-1,[5,66,39,15,14,13]],
      ["Backup",8,3,-1,[532,506,505]],
      ["Patrol",14,3,.02,[0,1,2,3,4,5,6,7,8,9,10]],
      ["Defend",9,2,-1,[81,82,83,84,85]],
      ["Backup",10,3,-1,[505,506,532]]],
  };
  /* Gatilhos BotObjective avaliáveis (dump dos corpos, 0.8.12):
     cond trashed = todos os prédios listados quebrados (hipótese
     "todos"); team = jogador no setor; fight = briga no setor;
     thing = coisa quebrada; flag = estado do storyStep.
     set: [idx, Priority] ("off" vira −1). Crime de gatilho soma
     +1 nas unidades do jogador nos setores listados. */
  const MM_TRIGGERS = {
    st4: [
      { trashed: [383,387,388,382,392,164,18], set: [[11,.60]] },
      { trashed: [384,386,360,248,362], set: [[12,.65]] },
      { trashed: [24,39,1,155], set: [[13,.55]] },
      { trashed: [265,40,30,19,38,8], set: [[14,.70]] },
      { trashed: [267,31,36,23,6,103], set: [[15,.65]] },
      { trashed: [2,4,9,21], set: [[16,.55]] },
      { trashed: [136,15,26,65,68], set: [[17,.65]] },
      { trashed: [72,10,92,67,74], set: [[18,.95]] },
      { trashed: [327,404,269,328], set: [[19,.60]] },
      { trashed: [76,78,266,70,60], set: [[20,.75]] },
      { trashed: [54,73,61,62], set: [[21,.70]] },
      { trashed: [64,34,59,191,43,394], set: [[22,.60]] },
      { trashed: [160,50,198,199,200], set: [[23,.60]] },
      { trashed: [51,204,11,212,57], set: [[24,.50]] },
      { trashed: [321,292,203,48,47], set: [[25,.50]] },
      { trashed: [277,276,81,300], set: [[26,.50]] },
      { trashed: [197,201,293,560], set: [[27,.50]] },
      { trashed: [158,53,80,42], set: [[28,.70]] }],
    st5: [
      { trashed: [27,28,29,30], set: [[4,.90]] },
      { trashed: [19,21,23,25,32], set: [[5,.90]] },
      { trashed: [33,34,36,152], set: [[6,.90]] }],
    st6: [ // spawn do tram rival liga os Trouble (hipótese de tempo)
      { flag: "_tramRival", set: [[13,.30],[12,.35]] }],
    st7: [
      { thing: 309, set: [[19,.30],[20,-1]] },
      { fight: [47,51,52,53,96,48,44,45,46,49], set: [[20,-1],[19,.50]] },
      { flag: "_bankCarrier", set: [[9,.50]] },
      { flag: "_ticketman", set: [[22,.50]] }],
    st8: [
      { team: [12,13], all: true,
        set: [[10,.50],[11,.50],[9,-1],[8,-1],[18,-1],[19,-1],
              [12,.35],[13,.35]], crime: [12,13] }],
    st9: [
      { thing: 307, set: [[13,.50]] },
      { thing: 19, set: [[14,.60]] }],
    st10: [
      { fight: [75,76,74,77,78,79,80,81,82,83,84],
        set: [[20,.30],[21,.30],[22,.30]], crime: [74,75,76,77,78,79,80,81,82,83,84] }],
    st11: [
      { team: [15], set: [[1,.50],[2,.50],[6,.80],[8,.50]],
        crime: [13,14,15] },
      { team: [82], set: [[3,.50],[4,.50],[5,.80],[7,.50]],
        crime: [80,81,82,83,84,85] },
      { team: [85], set: [[9,.30]] },
      { team: [84], set: [[9,.30]] },
      { vanBroken: true, set: [[10,.02]] }],
  };
  const atanNorm = x => (2 / Math.PI) * Math.atan(Math.max(0, x));
  function mmInit(st) {
    if (st.mm || !st.story) return st.mm;
    const table = MM_TABLE[st.map.id];
    if (!table) return null;
    st.mm = { t: 0, fired: new Set(),
      objs: table.map(([kind, idx, player, pri, list]) =>
        ({ kind, idx, player, pri, list })) };
    return st.mm;
  }
  function sectorOf(st, x, y) {
    const secs = st.map.sectors || {};
    let best = null, bd = 1e18;
    for (const k in secs) {
      const c = secs[k], d = dist2(x, y, c[0], c[1]);
      if (d < bd) { bd = d; best = +k; }
    }
    return best;
  }
  const sectorCenter = (st, s) => (st.map.sectors || {})[s] || null;
  function unitPower(u) {
    return ((u.hp || 0) + (u.cons || 0)) / 100 *
      (TYPES[u.kind] ? TYPES[u.kind].atk : 1);
  }
  function powerInSectors(st, sectors, owner) {
    let sum = 0;
    for (const u of st.units) {
      if (u.dead || isInside(u) || u.owner !== owner) continue;
      if (sectors.includes(sectorOf(st, u.x, u.y))) sum += unitPower(u);
    }
    return sum;
  }
  function enemiesInSectors(st, sectors, owner) {
    return st.units.filter(u => !u.dead && !isInside(u) &&
      u.owner !== owner && u.owner !== "innocent" &&
      u.owner !== "shopowner" &&
      sectors.includes(sectorOf(st, u.x, u.y)));
  }
  function propById(st, id) {
    return (st.map.props || []).find(p => p.id === id) || null;
  }
  function buildingByPropId(st, id) {
    const pub = st.pubs.find(p => p.propId === id);
    if (pub) return { type: "pub", b: pub };
    const shop = st.shops.find(p => p.propId === id);
    if (shop) return { type: "shop", b: shop };
    const weap = st.weaponShops.find(p => p.propId === id);
    if (weap) return { type: "weapon", b: weap };
    return null;
  }
  function mmTriggers(st) {
    const mm = st.mm, rules = MM_TRIGGERS[st.map.id] || [];
    rules.forEach((rule, ri) => {
      if (mm.fired.has(ri)) return;
      let okCond = false;
      if (rule.trashed)
        okCond = rule.trashed.every(id => {
          const hit = buildingByPropId(st, id);
          return hit ? hit.b.broken : false;
        });
      else if (rule.team) {
        const present = rule.team.filter(s => st.units.some(u =>
          u.owner === "p1" && !u.dead && !isInside(u) &&
          sectorOf(st, u.x, u.y) === s));
        okCond = rule.all ? present.length === rule.team.length
                           : present.length > 0;
      } else if (rule.fight)
        okCond = st.units.some(u => !u.dead && u.state === "fight" &&
          rule.fight.includes(sectorOf(st, u.x, u.y)));
      else if (rule.thing) {
        const hit = buildingByPropId(st, rule.thing);
        okCond = !!(hit && hit.b.broken) || !!st._bankCarrier &&
          rule.thing === 309;
      } else if (rule.flag) okCond = !!st[rule.flag];
      else if (rule.vanBroken) okCond = st.vans.some(v => v.broken);
      if (!okCond) return;
      mm.fired.add(ri);
      for (const [idx, pri] of rule.set)
        for (const o of mm.objs) if (o.idx === idx) o.pri = pri;
      if (rule.crime)
        for (const u of st.units)
          if (u.owner === "p1" && !u.dead &&
              rule.crime.includes(sectorOf(st, u.x, u.y)))
            u.crime = (u.crime || 0) + 1;
      st.events.push({ t: "mastermind", x: 0, y: 0, by: "mm",
        rule: ri, map: st.map.id });
    });
  }
  /* Proposições de um objetivo para uma crew. Cada proposição:
     {score, key, act(crew)} — score = prioridade da proposição
     (confirmada onde lida) + Priority do objetivo (adaptação:
     objetivo mais importante vence empate). */
  function mmPropositions(st, obj, crew, owner) {
    const props = [], list = obj.list;
    const enemyOwner = owner === "police" ? "p1" : "p1";
    const foes = () => enemiesInSectors(st, list, owner)
      .filter(u => owner === "police" ? u.owner !== "police"
                                      : u.owner === "p1");
    const center = () => {
      for (const s of list) { const c = sectorCenter(st, s); if (c) return c; }
      return null;
    };
    const moveTo = (x, y, run) => crewUnits => {
      if (owner === "police")
        crewUnits.forEach(u => { u.patrolRoute = [[x, y]]; u.patrolIdx = 0; });
      else applyCommand(st, owner, { t: "move",
        units: crewUnits.map(u => u.id), x, y, run: !!run });
    };
    const attack = target => crewUnits => {
      if (owner === "police")
        crewUnits.forEach(u => { u.order = { t: "attack", target: target.id, run: true }; });
      else applyCommand(st, owner, { t: "attack",
        units: crewUnits.map(u => u.id), target: target.id, run: true });
    };
    const add = (pri, key, act) =>
      props.push({ score: pri + obj.pri, key: obj.kind + obj.idx + key, act });
    switch (obj.kind) {
      case "Defend": {
        const enemies = foes();
        if (enemies.length) {
          const e = enemies[0];
          add(0.5 + atanNorm(unitPower(e) / 10), "atk" + e.id, attack(e));
        } else {
          const c = center();
          if (c) add(0.1 + 0.2 * atanNorm(
            powerInSectors(st, list, enemyOwner) / 10),
            "guard", moveTo(c[0], c[1], false));
        }
        break;
      }
      case "Trouble": {
        const enemies = foes();
        if (enemies.length) add(0.8, "atk" + enemies[0].id, attack(enemies[0]));
        else { const c = center(); if (c) add(0.4, "move", moveTo(c[0], c[1], true)); }
        break;
      }
      case "Party": {
        const pub = st.pubs.find(p => p.access && !p.broken &&
          p.owner !== owner && list.includes(sectorOf(st, p.x, p.y)));
        if (pub) add(0.7, "pub" + pub.idx, crewUnits =>
          applyCommand(st, owner, { t: "enterPub",
            units: crewUnits.map(u => u.id), pub: pub.idx, run: false }));
        const c = center();
        if (c) {
          const inSector = crew.some(u => list.includes(sectorOf(st, u.x, u.y)));
          if (inSector && crew.some(u => u.kind === "leader"))
            add(0.3, "chant", crewUnits => applyCommand(st, owner,
              { t: "chant", units: crewUnits.map(u => u.id) }));
          add(0.2, "move", moveTo(c[0], c[1], false));
        }
        break;
      }
      case "Money": {
        const shop = st.shops.find(s => s.access && !s.broken &&
          list.includes(sectorOf(st, s.x, s.y)));
        if (shop) add(1.0 - 0.5 * atanNorm(
          powerInSectors(st, list, owner) / 10), "loot" + shop.idx,
          crewUnits => applyCommand(st, owner, { t: "loot",
            units: crewUnits.map(u => u.id), shop: shop.idx, run: false }));
        const c = center();
        if (c) add(0.6 - 0.5 * atanNorm(
          powerInSectors(st, list, enemyOwner) / 10),
          "move", moveTo(c[0], c[1], false));
        break;
      }
      case "Donut": {
        const c = center();
        if (c) add(0.2, "ring", moveTo(c[0] + 60, c[1] + 30, false));
        break;
      }
      case "Patrol": {
        const criminal = st.units.filter(u => !u.dead && !isInside(u) &&
          u.owner !== "police" && u.owner !== "innocent" &&
          (u.crime || 0) > 0.1)
          .sort((a, b) => (b.crime || 0) - (a.crime || 0))[0];
        if (criminal) add(0.8, "check" + criminal.id, attack(criminal));
        const inSector = st.units.filter(u => !u.dead && !isInside(u) &&
          (u.crime || 0) > 0 && list.includes(sectorOf(st, u.x, u.y)))[0];
        if (inSector) add(atanNorm((inSector.crime || 0) * 2),
          "arrest" + inSector.id, attack(inSector));
        const route = list.map(s => sectorCenter(st, s)).filter(Boolean);
        if (route.length) add(0.5 * atanNorm(
          powerInSectors(st, list, "p1") / 10) + 0.1, "patrol",
          crewUnits => crewUnits.forEach(u => {
            u.patrolRoute = route; u.patrolIdx = u.patrolIdx || 0;
          }));
        break;
      }
      case "Avoid": { // hipótese: sair do setor evitado
        if (crew.some(u => list.includes(sectorOf(st, u.x, u.y)))) {
          const c = center();
          if (c) {
            const cx = crew[0].x + (crew[0].x - c[0] || 120);
            const cy = crew[0].y + (crew[0].y - c[1] || 60);
            add(1.0, "avoid", moveTo(cx, cy, true));
          }
        }
        break;
      }
      case "Clear": { // hipótese: limpar o setor de inimigos
        const enemies = foes();
        if (enemies.length) add(0.7, "atk" + enemies[0].id, attack(enemies[0]));
        else {
          const route = list.map(s => sectorCenter(st, s)).filter(Boolean);
          if (route.length) add(0.4, "clear", crewUnits =>
            crewUnits.forEach(u => { u.patrolRoute = route; u.patrolIdx = 0; }));
        }
        break;
      }
      case "Backup": { // hipótese: guardar a van alvo
        const van = st.vans.find(v => list.includes(v.propId));
        if (van) add(0.5, "van" + van.idx, moveTo(van.x + 40, van.y + 30, false));
        break;
      }
      case "Control": { // hipótese: tomar os pubs listados
        const pub = st.pubs.find(p => list.includes(p.propId) &&
          p.access && !p.broken && p.owner !== owner);
        if (pub) add(0.7, "pub" + pub.idx, crewUnits =>
          applyCommand(st, owner, { t: "enterPub",
            units: crewUnits.map(u => u.id), pub: pub.idx, run: false }));
        break;
      }
      case "Enter": { // hipótese: entrar/ir ao alvo (estádio)
        const prop = propById(st, list[0]);
        if (prop) add(0.6, "enter" + list[0],
          moveTo(prop.ax || prop.x || 0, prop.ay || prop.y || 0, false));
        break;
      }
      case "Destroy": { // hipótese: quebrar/saquear o alvo listado
        for (const id of list) {
          const hit = buildingByPropId(st, id);
          if (!hit || hit.b.broken || !hit.b.access) continue;
          add(0.7, "destroy" + id, crewUnits => applyCommand(st, owner,
            hit.type === "pub"
              ? { t: "loot", units: crewUnits.map(u => u.id),
                  shop: hit.b.idx, pub: true, rob: true, run: true }
              : { t: "loot", units: crewUnits.map(u => u.id),
                  shop: hit.b.idx, weapon: hit.type === "weapon",
                  viaMenu: true, run: true }));
          break;
        }
        break;
      }
      case "Program": { // só o Bomb da fase 9 é legível (pubs 56–58)
        if (list.length) {
          const pub = st.pubs.find(p => list.includes(p.propId) &&
            p.access && !p.broken);
          if (pub) add(0.7, "bomb" + pub.idx, crewUnits =>
            applyCommand(st, owner, { t: "loot",
              units: crewUnits.map(u => u.id), shop: pub.idx,
              pub: true, rob: true, run: true }));
        }
        break;
      }
    }
    return props;
  }
  function masterMindStep(st, dt) {
    if (!st.story || st.over) return;
    const mm = mmInit(st);
    if (!mm) return;
    mm.t -= dt;
    if (mm.t > 0) return;
    mm.t = 1.33; // 16 frames lógicos de 83 ms (confirmado)
    // crime percebido: briga vista pela polícia soma +0,1
    // (tiro +0,2) por replanejamento — cadência é adaptação
    for (const u of st.units) {
      if (u.dead || isInside(u) || u.owner === "police" ||
          u.owner === "innocent" || u.state !== "fight") continue;
      const seen = st.units.some(p => p.owner === "police" && !p.dead &&
        dist2(p.x, p.y, u.x, u.y) <= 340 &&
        st.nav.sight(p.x, p.y, u.x, u.y));
      if (seen) u.crime = (u.crime || 0) +
        (rangedWeapon(u) && u.weapon > 0 ? 0.2 : 0.1);
    }
    mmTriggers(st);
    for (const [player, owner] of [[2, "p2"], [3, "police"]]) {
      const objs = mm.objs.filter(o => o.player === player && o.pri >= 0);
      if (!objs.length) continue;
      const available = st.units.filter(u => u.owner === owner &&
        !u.dead && u.down <= 0 && !isInside(u) && !u.guardPost &&
        u.kind !== "supporter" && u.turret === null &&
        !(u.order && (u.order.t === "loot" || u.order.t === "thrash" ||
                      u.order.t === "pub" || u.order.t === "weapon")));
      if (!available.length) continue;
      // crews por grupo; grupo 0 vira crews de até 6 (hipótese)
      const crews = new Map();
      for (const u of available) {
        const key = owner === "police" ? "u" + u.id
          : u.group ? "g" + u.group : "pool";
        if (!crews.has(key)) crews.set(key, []);
        crews.get(key).push(u);
      }
      const crewList = [];
      for (const [key, units] of crews) {
        if (key === "pool")
          for (let i = 0; i < units.length; i += 6)
            crewList.push(units.slice(i, i + 6));
        else crewList.push(units);
      }
      const claimed = new Set();
      for (const crew of crewList) {
        let best = null;
        for (const obj of objs)
          for (const prop of mmPropositions(st, obj, crew, owner)) {
            const score = prop.score - (claimed.has(prop.key) ? 0.35 : 0);
            if (!best || score > best.score) best = { ...prop, score };
          }
        if (best && best.score > 0) {
          claimed.add(best.key);
          best.act(crew);
          crew.forEach(u => { u.mmObjective = best.key; });
        }
      }
    }
  }

  function cpuThink(st, player) {
    // 0.8.9 (Diego): guarda do estádio (fase 1) não recebe ordem da
    // CPU — nem resgate de preso na van, nem capturar pub/atacar
    // longe. Ela fica no posto protegendo a área de vitória; a
    // defesa local é do stepUnit (aggro com coleira GUARD_LEASH).
    const allMine = st.units.filter(u => u.owner === player.id && !u.dead &&
      !u.guardPost);
    // fase 1 (Diego): o bulch rival empurra o container verde em
    // direção à torcida do jogador, para atrapalhar
    if (st.story && st.map.id === "st1" && player.id === "p2" && st.pushes.length) {
      const bulch = allMine.find(u => u.kind === "bulch" && !isInside(u) &&
        (!u.order || u.order.t !== "push"));
      const mine = st.units.filter(u => u.owner === "p1" && !u.dead);
      if (bulch && mine.length) {
        const cx = mine.reduce((a, u) => a + u.x, 0) / mine.length;
        const cy = mine.reduce((a, u) => a + u.y, 0) / mine.length;
        applyCommand(st, player.id, { t: "push", units: [bulch.id],
          push: 0, x: cx, y: cy });
      }
    }
    // quem está dentro da loja saqueia até esgotar/sair sozinho: a CPU não
    // comanda essas unidades nem as conta para decidir (não fica presa).
    // Idem para quem está em torre/a caminho dela: defende sem ser puxado.
    // dentro da loja de armas: compra o nível 1 se der e sai na hora
    // (nunca fica presa lá dentro esperando dinheiro)
    for (const u of allMine.filter(x => x.insideWeapon !== null)) {
      const w = weaponOf(u.kind);
      if (w && u.weapon === 0 && player.cash >= w.price[0] + 100)
        applyCommand(st, player.id,
          { t: "buyWeapon", unit: u.id, shop: u.insideWeapon });
      applyCommand(st, player.id,
        { t: "leaveWeapon", units: [u.id], shop: u.insideWeapon });
    }
    if (st.config.mode === "drinkit") {
      // Drink It!: CPU fica dentro bebendo e paga rodada quando dá
      const pub = st.pubs.find(pb => pb.access && pb.owner === player.id &&
        allMine.some(u => u.insidePub === pb.idx && TYPES[u.kind].hardcore));
      if (pub && player.cash >= BEER_STEP && st.time >= (player.cpuBeerAt || 0)) {
        player.cpuBeerAt = st.time + 4; // ritmo da CPU: palpite
        applyCommand(st, player.id, { t: "giveBeer", pub: pub.idx,
          amount: Math.min(BEER_MAX, Math.floor(player.cash / BEER_STEP) * BEER_STEP) });
      }
    } else for (const u of allMine.filter(x => x.insidePub !== null))
      applyCommand(st, player.id,
        { t: "leavePub", units: [u.id], pub: u.insidePub });
    for (const u of allMine.filter(x => x.insideService !== null && x.insideService !== undefined))
      applyCommand(st, player.id, { t: "leaveService", units: [u.id], shop: u.insideService });
    const available = allMine.filter(u => !isInside(u) && u.kind !== "supporter");
    const turretUnits = available.filter(u => u.turret !== null ||
      (u.order && u.order.t === "turret"));
    const weaponUnits = available.filter(u => u.order && u.order.t === "weapon");
    const protectUnits = available.filter(u => u.order && u.order.protect &&
      (!u.order.until || st.time < u.order.until) &&
      unitById(st, u.order.target) && !unitById(st, u.order.target).dead);
    let mine = available.filter(u => (st.time > 240 || !turretUnits.includes(u)) &&
      !weaponUnits.includes(u) && !protectUnits.includes(u));
    // resgate: CPU com presos na van manda quem está livre quebrar a van
    const prisonVan = st.vans.find(v => !v.broken &&
      vanPrisoners(st, v.idx).some(u => u.owner === player.id));
    if (prisonVan && mine.length) {
      applyCommand(st, player.id, { t: "attackVan",
        units: mine.map(u => u.id), van: prisonVan.idx, run: true });
      return;
    }
    const enemies = st.units.filter(u => u.owner !== player.id && u.owner !== "police" && u.owner !== "innocent" &&
      !u.dead && !isInside(u));
    // recruta se tem pub e dinheiro
    const myPub = st.pubs.find(p => p.access && p.owner === player.id);
    // ritmo de decisão da CPU (não é espera do jogador: recrutamento
    // sem cooldown, Diego 22 dez 2026 — a CPU só não compra o
    // exército inteiro num tick de pensamento)
    if (st.time <= 240 && myPub && player.cash >= 250 && allMine.length < 12 &&
        st.time >= (player.cpuRecruitAt || 0)) {
      player.cpuRecruitAt = st.time + 5;
      const kind = player.cash >= 400 ? "bulch" : player.cash >= 300 ? "biker" : "hool";
      applyCommand(st, player.id, { t: "recruit", pub: myPub.idx, kind });
    }
    // CPU por objetivo (0.8.11): História persegue área/pub/score;
    // MP mantém heurística. Cerveja: rodada pequena se pub próprio.
    if(myPub&&player.cash>=100&&st.time>=(player.cpuBeerAt||0)&&allMine.some(u=>u.insidePub===myPub.idx)){
      player.cpuBeerAt=st.time+20;
      applyCommand(st,player.id,{t:"giveBeer",pub:myPub.idx,amount:50});
    }
    if (st.story && (st.map.num || 0) >= 4) return; // MasterMind comanda
    if(st.story&&mine.length){
      const obj=st.map.objective||{};
      if(obj.center&&mine.some(u=>!u.order)){applyCommand(st,player.id,{t:"move",units:mine.filter(u=>!u.order).map(u=>u.id),x:obj.center[0],y:obj.center[1],run:false});}
    }
    if (!mine.length) {
      // só restam defensores: se ninguém está ao alcance, saem para lutar
      // (a CPU nunca fica presa em torre nem trava a partida).
      const enRoute = turretUnits.some(u => u.turret === null);
      const inRange = turretUnits.some(u => u.turret !== null &&
        enemies.some(e => dist2(u.x, u.y, e.x, e.y) <= TURRET_RANGE));
      if (!enRoute && !inRange && enemies.length) {
        const cx0 = turretUnits.reduce((a, u) => a + u.x, 0) / turretUnits.length;
        const cy0 = turretUnits.reduce((a, u) => a + u.y, 0) / turretUnits.length;
        const target = enemies.slice().sort((a, b) =>
          dist2(cx0, cy0, a.x, a.y) - dist2(cx0, cy0, b.x, b.y))[0];
        applyCommand(st, player.id, { t: "attack",
          units: turretUnits.map(u => u.id), target: target.id, run: true });
      }
      return;
    }
    // com pub dominado e pilha perto, deixa 2 defensores em torre
    if (myPub && !turretUnits.length && mine.length >= 5 && st.bricks.length) {
      const brick = st.bricks
        .filter(b => { const occ = turretOccupant(st, b.idx);
                       return !occ || occ === player.id; })
        .sort((a, b) => dist2(myPub.x, myPub.y, a.x, a.y) -
                        dist2(myPub.x, myPub.y, b.x, b.y))[0];
      if (brick && dist2(myPub.x, myPub.y, brick.x, brick.y) <= 300) {
        const defenders = mine.slice().sort((a, b) =>
          dist2(brick.x, brick.y, a.x, a.y) - dist2(brick.x, brick.y, b.x, b.y))
          .slice(0, 2);
        const r = applyCommand(st, player.id, { t: "turret",
          units: defenders.map(u => u.id), brick: brick.idx, run: false });
        if (r.ok) mine = mine.filter(u => !defenders.includes(u));
      }
    }
    if (!mine.length) return;
    const cx = mine.reduce((a, u) => a + u.x, 0) / mine.length;
    const cy = mine.reduce((a, u) => a + u.y, 0) / mine.length;
    if (st.config.mode === "holdcup" && st.cup) {
      const holder = st.cup.holder !== null ? unitById(st, st.cup.holder) : null;
      if (holder && holder.owner !== player.id && !holder.dead) {
        applyCommand(st, player.id, { t: "attack",
          units: mine.map(u => u.id), target: holder.id, run: true });
        return;
      }
      if (!holder) {
        applyCommand(st, player.id, { t: "move",
          units: mine.map(u => u.id), x: st.cup.x, y: st.cup.y, run: true });
        return;
      }
      // segurando a taça: os outros protegem atacando quem chega perto
    }
    if (st.config.mode === "drinkit" && myPub && mine.length) {
      const hardcore = mine.filter(u => TYPES[u.kind].hardcore);
      if (hardcore.length) {
        applyCommand(st, player.id, { t: "enterPub",
          units: hardcore.map(u => u.id), pub: myPub.idx, run: true });
        return;
      }
    }
    // todo mundo é inimigo de todo mundo (Diego): alvo entre TODAS as
    // outras torcidas, com sorteio entre os próximos — sem focar o humano
    let near = null, nd = 1e18;
    for (const e of enemies) {
      const d = dist2(cx, cy, e.x, e.y);
      if (d < nd) { nd = d; near = e; }
    }
    if (near) {
      const cand = enemies.filter(e => dist2(cx, cy, e.x, e.y) <= nd + 140);
      near = cand[Math.floor(st.rng() * cand.length)];
      nd = dist2(cx, cy, near.x, near.y);
    }
    const idle = mine.filter(u => !u.order || u.order.t === "move");
    if (near && (nd < 520 || st.time > 150)) { // tarde na partida: caça
      // só defensores em torre e inimigo fora do alcance: ordem de
      // ataque em torre só FOCA (não sai) — sem isto dois times em
      // torre longe travam a partida para sempre (mp7). CPU sai da
      // torre e vai caçar (bot nosso, adaptação).
      if (mine.every(u => u.turret !== null) && nd > TURRET_RANGE)
        applyCommand(st, player.id, { t: "move", units: mine.map(u => u.id),
          x: near.x, y: near.y, run: true });
      else
        applyCommand(st, player.id, { t: "attack", units: mine.map(u => u.id), target: near.id, run: nd > 160 });
      return;
    }
    // com pub, dinheiro sobrando e loja de armas perto: manda 2 sem arma
    // comprar o nível 1 (os mais baratos) e voltar — sem esvaziar o caixa
    if (myPub && player.cash >= 500 && mine.length >= 5 && !weaponUnits.length &&
        st.weaponShops.length) {
      const shop = st.weaponShops.filter(w => w.access && !w.broken && !w.ownerAlert)
        .sort((a, b) => dist2(myPub.x, myPub.y, a.x, a.y) -
                        dist2(myPub.x, myPub.y, b.x, b.y))[0];
      const candidates = mine.filter(u => weaponOf(u.kind) && u.weapon === 0)
        .sort((a, b) => weaponOf(a.kind).price[0] - weaponOf(b.kind).price[0]);
      if (shop && candidates.length &&
          dist2(myPub.x, myPub.y, shop.x, shop.y) <= 950) {
        const buyers = candidates.slice(0, 2);
        const cost = buyers.reduce((a, u) => a + weaponOf(u.kind).price[0], 0);
        if (player.cash >= cost + 300) {
          const r = applyCommand(st, player.id, { t: "enterWeapon",
            units: buyers.map(u => u.id), shop: shop.idx, run: true });
          if (r.ok) {
            mine = mine.filter(u => !buyers.includes(u));
            if (!mine.length) return;
          }
        }
      }
    }
    // sem dinheiro e com loja livre por perto: quebra, entra e saqueia
    if (st.time <= 240 && player.cash < 150) {
      // CPU saqueia loja comercial quando pobre; prédio genérico
      // (casa/prédio) ela não quebra sem necessidade (regra nossa)
      const shops = st.shops.filter(sh => sh.kind === "shop" &&
          sh.access && sh.loot > 0 && dist2(cx, cy, sh.x, sh.y) < 520 &&
          (!sh.occupant || sh.occupant === player.id))
        .sort((a, b) => (b.loot - a.loot) ||
          dist2(cx, cy, a.x, a.y) - dist2(cx, cy, b.x, b.y));
      const alreadyLooting = mine.some(u => u.order && u.order.t === "loot");
      if (shops.length && dist2(cx, cy, shops[0].x, shops[0].y) < 520 && !alreadyLooting) {
        applyCommand(st, player.id,
          { t: "loot", units: mine.map(u => u.id), shop: shops[0].idx, run: true });
        return;
      }
      if (alreadyLooting) return;
    }
    // senão: pub mais próximo que não é seu (capturar/renda), com o grupo junto
    const pubs = st.pubs.filter(p => p.access && p.owner !== player.id)
      .sort((a, b) => dist2(cx, cy, a.x, a.y) - dist2(cx, cy, b.x, b.y));
    if (pubs.length && idle.length) {
      // só reordena se ainda não está a caminho desse pub
      const dest = pubs[0];
      const going = mine.some(u => u.order && u.order.t === "move" &&
        dist2(u.order.x, u.order.y, dest.x, dest.y) < 90);
      if (!going || dist2(cx, cy, dest.x, dest.y) < PUB_RADIUS) {
        if (!going) applyCommand(st, player.id, { t: "capture", units: mine.map(u => u.id), pub: dest.idx, run: true });
        return;
      }
      return;
    }
    if (near && idle.length) {
      // sem pub para capturar: briga aleatória com qualquer torcida
      const alvo = enemies[Math.floor(st.rng() * enemies.length)];
      applyCommand(st, player.id, { t: "attack", units: mine.map(u => u.id), target: alvo.id, run: true });
    }
  }

  /* ---------------- passo da simulação ---------------- */
  function stepUnit(st, u, dt) {
    if (u.dead) { u.state = "dead"; return; }
    collectBricks(st, u); // só em torre repõe; passar pela área não coleta
    u.cool = Math.max(0, u.cool - dt);
    u.throwT = Math.max(0, (u.throwT || 0) - dt);
    u.holdT = Math.max(0, (u.holdT || 0) - dt);
    const t = TYPES[u.kind];
    // regen de Cons confirmada: +0,001/frame (≈1,205 pontos/s),
    // sem atraso, inclusive desmaiado/dentro/preso
    if ((u.cons ?? 100) < 100)
      u.cons = Math.min(100, (u.cons ?? 100) + CONS_REGEN_PER_S * dt);
    if (u.down > 0) {
      u.state = "down"; u.path = []; u.run = false;
      if ((u.drunkDownT || 0) > 0) {
        // PlanOut: tropeço de bêbado curto (Fall+4 Out), não é o
        // desmaio por consciência; levanta com a Cons que tinha
        u.drunkDownT -= dt;
        if (u.drunkDownT <= 0) {
          u.drunkDownT = 0; u.down = 0; u.beerDown = false;
          u.state = "idle";
          st.events.push({ t: "wakeup", x: u.x, y: u.y, by: u.owner, kind: u.kind });
          if ((u.cons ?? 100) <= CONS_DOWN_AT && !isInside(u))
            knockOut(st, u, null, null);
        }
        return;
      }
      // inconsciente por Cons: acorda só com Cons >=50, sem cura
      // de Hp/stamina/emoções (isso é o restore do bordel)
      u.unconscious = true;
      if ((u.cons ?? 100) >= CONS_WAKE_AT) {
        u.down = 0; u.unconscious = false; u.state = "idle";
        st.events.push({ t: "wakeup", x: u.x, y: u.y, by: u.owner, kind: u.kind });
      }
      return;
    }
    // Cons cruzou o limiar fora de dano direto (gás/Beer): cai
    if ((u.cons ?? 100) <= CONS_DOWN_AT && !isInside(u) &&
        (u.insideVan === null || u.insideVan === undefined) &&
        (u.insideCar === null || u.insideCar === undefined)) {
      knockOut(st, u, null, null);
      return;
    }
    // gate de stamina (0.8.10): corrida só se cobre o custo da
    // próxima célula; senão o move vira Walk (e recupera andando)
    const canRun = (u.stam ?? 100) >= stamCost(u.kind, "run");
    if ((u.charmT || 0) > 0) { // flirt: sob controle de quem flertou
      u.charmT -= dt;
      if (u.charmT <= 0 && u.charmPrev) { // controle acaba: volta ao dono
        u.owner = u.charmPrev; u.charmPrev = null; u.order = null; u.path = [];
      }
    }
    const running = !!(u.run && canRun);
    const speed = unitSpeedPx(u.kind, running, isNpcUnit(st, u)); // tabela × 0,5; NPC +10% (Diego)
    /* Cobra o custo de um move de ataque/arremesso com o gate
       original: sem stamina, o move vira Rest (1 frame, recupera
       0,01/F) e NÃO acontece — exausto não bate. */
    function payMove(move) {
      const cost = stamCost(u.kind, move);
      if ((u.stam ?? 100) < cost) {
        u.cool = 1 / LOGIC_FPS; u.atkMove = null; u.state = "idle";
        u.stam = clamp((u.stam ?? 100) - stamCost(u.kind, "rest"), 0, 100);
        return false;
      }
      u.stam = clamp((u.stam ?? 100) - cost, 0, 100);
      return true;
    }
    // preso em canto diagonal bloqueado (formação/destino exato encostado
    // na fachada): sai para o centro andável mais próximo, sem teleporte
    if (!isInside(u) && u.turret === null && !st.nav.walkableAt(u.x, u.y)) {
      const c = st.nav.snap(u.x, u.y);
      const tx = c[0] * CW + CW / 2, ty = c[1] * CH + CH / 2;
      const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const sp = Math.min(speed * dt, d);
        u.x += dx / d * sp; u.y += dy / d * sp;
        u.state = "walk"; u.dir = dirOf(dx, dy); u.path = [];
        return;
      }
    }
    function followPath() {
      if (!u.path.length) return true;
      const [tx, ty] = u.path[0];
      const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
      const sp = speed * dt;
      u.state = "walk";
      // stamina por célula percorrida (0.8.10): distância iso/20 =
      // células; Run cobra 0,01/F por célula, Walk recupera
      // 0,005/F por célula. Corrida sem cobertura já virou Walk
      // em `running` (gate), então aqui cobra pelo move efetivo.
      const cells = Math.hypot(dx, dy * 2) > 0
        ? Math.min(sp, d) / Math.max(d, 0.001) *
          Math.hypot(dx, dy * 2) / TILE_PX : 0;
      u.stam = clamp((u.stam ?? 100) -
        stamCost(u.kind, running ? "run" : "walk") * cells, 0, 100);
      u.dir = dirOf(dx, dy);
      u.fr += sp / (running ? 7 : 5);
      if (d <= Math.max(sp, 2) && st.nav.walkableAt(tx, ty)) {
        u.x = tx; u.y = ty; u.path.shift(); return u.path.length === 0;
      }
      // colisão diagonal: desliza ao longo da face em vez de entrar
      // no polígono/canto cortado (destino final pode ser ponto exato
      // de inimigo/porta encostado na fachada). Perpendicular incluído:
      // encostado na quina, o deslize em X/Y pode não sair do bolso.
      const nx = u.x + dx / d * sp, ny = u.y + dy / d * sp;
      const px = -dy / d * sp, py = dx / d * sp;
      const inPush = (x, y) => (st.pushes || []).some(b =>
        !(u.order && u.order.t === "push" && u.order.push === b.idx) &&
        ((x - b.x) / 48) ** 2 + ((y - b.y) / 26) ** 2 < 1);
      if (st.nav.walkableAt(nx, ny) && !inPush(nx, ny)) { u.x = nx; u.y = ny; }
      else if (Math.abs(nx - u.x) > 0.01 && st.nav.walkableAt(nx, u.y)) u.x = nx;
      else if (Math.abs(ny - u.y) > 0.01 && st.nav.walkableAt(u.x, ny)) u.y = ny;
      else if (st.nav.walkableAt(u.x + px, u.y + py)) { u.x += px; u.y += py; }
      else if (st.nav.walkableAt(u.x - px, u.y - py)) { u.x -= px; u.y -= py; }
      else if (d < 26 && u.path.length === 1) { u.path.shift(); }
      else { u.path = []; u.repath = 0; }
      // preso deslizando na face diagonal sem aproximar do waypoint:
      // larga o caminho e dá a volta pelo ponto de desvio (23:27)
      const wpKey = tx + "," + ty;
      if (u._wpKey !== wpKey || u._wpD === undefined || d < u._wpD - 1.5) {
        u._wpKey = wpKey; u._wpD = d; u._wpT = 0;
      } else {
        u._wpT = (u._wpT || 0) + dt;
        if (u._wpT > 0.9 && u._dest && !u._detour) {
          const dp = detourPoint(st, u, u._dest[0], u._dest[1]);
          if (dp) u._detour = { x: dp[0], y: dp[1], until: st.time + 4 };
          u.path = []; u.repath = 0; u._wpT = 0; u._wpD = undefined;
        }
      }
      return false;
    }
    function goTo(x, y, run) {
      u.run = !!run;
      u.repath -= dt;
      u._dest = [x, y];
      if (u._detour) {
        if (dist2(u._detour.x, u._detour.y, x, y) >
            dist2(u.x, u.y, x, y) + 90) u._detour = null; // destino mudou
        else if (st.time > u._detour.until ||
            dist2(u.x, u.y, u._detour.x, u._detour.y) <= 16) {
          u._detour = null; u.path = []; u.repath = 0;
        } else if (dist2(u.x, u.y, x, y) > 20) {
          const d = u._detour;
          if (!u.path.length && u.repath <= 0) {
            u.path = st.nav.findPath(u.x, u.y, d.x, d.y);
            u.repath = 0.7;
            if (!u.path.length) u._detour = null;
          }
          if (u.path.length) return followPath();
          u.state = "idle"; return false;
        }
      }
      // alvo móvel: caminho velho termina longe do destino atual
      if (u.path.length && u.repath <= 0) {
        const end = u.path[u.path.length - 1];
        if (dist2(end[0], end[1], x, y) > 140) { u.path = []; }
      }
      // destino exato em canto diagonal bloqueado (inimigo/porta encostado
      // na fachada): chegar no centro andável mais próximo já é chegar —
      // sem isso a unidade replaneja para sempre a poucos px do alvo
      if (!st.nav.walkableAt(x, y)) {
        const c = st.nav.snap(x, y);
        if (dist2(u.x, u.y, c[0] * CW + CW / 2, c[1] * CH + CH / 2) <= 16) {
          u.path = []; u.state = "idle"; return true;
        }
      }
      if (!u.path.length && dist2(u.x, u.y, x, y) > 14) {
        if (u.repath <= 0) {
          u.path = st.nav.findPath(u.x, u.y, x, y);
          u.repath = 0.7;
          if (!u.path.length) {
            // destino inalcançável (ex.: dentro de prédio/rio): para
            // onde está, perto do obstáculo, sem tremer tentando passar
            u.state = "idle";
            return true;
          }
        }
      }
      if (u.path.length) return followPath();
      u.state = "idle";
      return dist2(u.x, u.y, x, y) <= 16;
    }
    function hit(target) {
      if (isInside(target)) return; // dentro de estabelecimento não é alvo
      // arma corpo a corpo comprada (faca/cassetete/corrente/clava);
      // corrente do biker consome munição (6, pedido de Diego) e sem
      // munição volta ao soco — adaptação nossa sobre o grade original
      const w = weaponOf(u.kind);
      const armed = !!(w && !w.ranged && u.weapon >= 1 &&
        (!w.ammoMax || u.ammo > 0));
      const move = meleeMove(u.kind, target.down > 0, armed);
      if (!move) { u.state = "idle"; return; } // Attack stub (skin/inocente/dono)
      u.state = "fight";
      u.dir = dirOf(target.x - u.x, target.y - u.y);
      u.fr += dt * 9;
      if (u.cool <= 0) {
        if (!payMove(move)) return; // exausto: Rest, não bate (0.8.10)
        u.atkMove = MOVE_LETTER[move]; u.fr = 0;
        u.cool = moveDurationSec(u.kind, move); // cooldown = duração do move
        if (move === "weapon" && w && w.ammoMax) u.ammo -= 1;
        const base = (move === "kick" ? KICK_DMG.hp
          : move === "weapon" && w ? w.dmg[u.weapon - 1] : t.atk);
        const consBase = move === "kick" ? KICK_DMG.cons
          : move === "weapon" && w ? (w.cons ? w.cons[u.weapon - 1] : 0) : t.cons;
        // arg = tabela × fator do atacante; armor/dope no damageUnit
        const factor = attackerFactor(u);
        damageUnit(st, u.owner, u.kind, target, base * factor, "hit", u.id,
          consBase * factor, move);
        u.anger = (u.anger || 0) * 0.8; // confirmado pós-golpe
      }
    }
    /* Tiro de pistola / arremesso explosivo: consome munição, projétil
       visível, dano de saúde da arma com defesa. Sem munição, o chamador
       volta ao corpo a corpo base. */
    function fireRanged(target) {
      const w = rangedWeapon(u);
      if (!w || u.cool > 0) return false;
      // stamina (0.8.10): explosivo é Molotov (+0,10, com gate);
      // pistola é DrawGun (−0,01, recupera, sem gate)
      if (w.ranged === "explosive" && !payMove("molotov")) return false;
      if (w.ranged === "gun")
        u.stam = clamp((u.stam ?? 100) - stamCost(u.kind, "rest"), 0, 100);
      u.state = "fight"; u.atkMove = "F";
      u.dir = dirOf(target.x - u.x, target.y - u.y);
      u.fr += 1; u.throwT = 0.35;
      u.ammo -= 1;
      const factor = attackerFactor(u); u.anger = (u.anger || 0) * 0.8;
      if (w.ranged === "gun") {
        u.cool = GUN_COOL;
        const d = Math.hypot(target.x - u.x, target.y - u.y);
        st.projectiles.push({
          id: st.nextProjectileId++, type: "bullet", owner: u.owner,
          kind: u.kind, from: u.id, target: target.id,
          sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
          tx: target.x, ty: target.y - 26, t: 0,
          dur: Math.max(0.08, d / 900), dmg: w.dmg[u.weapon - 1] * factor, cons: (w.cons ? w.cons[u.weapon - 1] : 0) * factor, radius: 0,
        });
        st.events.push({ t: "gunShot", x: u.x, y: u.y, by: u.owner,
          kind: u.kind, unit: u.id, target: target.id, ammo: u.ammo,
          victim: target.owner, victimKind: target.kind });
      } else {
        u.cool = EXP_COOL;
        st.projectiles.push({
          id: st.nextProjectileId++, type: "explosive", owner: u.owner,
          kind: u.kind, from: u.id, target: target.id,
          sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
          tx: target.x, ty: target.y, t: 0, dur: 0.7,
          dmg: w.dmg[u.weapon - 1] * factor, cons: (w.cons ? w.cons[u.weapon - 1] : 0) * factor, radius: EXP_RADIUS_PX[u.weapon - 1],
        });
        st.events.push({ t: "explosiveThrow", x: u.x, y: u.y, by: u.owner,
          kind: u.kind, unit: u.id, target: target.id, ammo: u.ammo,
          victim: target.owner, victimKind: target.kind });
      }
      return true;
    }
    /* Ataca o alvo do jeito certo: à distância se tiver arma/munição e
       alcance+visão; senão aproxima e bate corpo a corpo. */
    function engage(target, run) {
      const d = dist2(u.x, u.y, target.x, target.y);
      // pedra na mão (Diego): apedreja o inimigo à distância e consome a
      // pedra; sem pedra (ou colado no alvo) volta ao corpo a corpo
      if (!rangedWeapon(u) && (u.bricks || 0) > 0 && d > ATK_RANGE &&
          d <= TURRET_RANGE && st.nav.sight(u.x, u.y, target.x, target.y)) {
        u.path = []; u.run = false; u.state = "fight";
        u.dir = dirOf(target.x - u.x, target.y - u.y);
        if (u.cool <= 0 && payMove("throw")) {
          u.bricks -= 1;
          u.cool = brickThrowCool(st.rng); u.throwT = 0.35; u.fr += 1; u.atkMove = "F";
          const bf = attackerFactor(u); u.anger = (u.anger || 0) * 0.8;
          st.projectiles.push({
            id: st.nextProjectileId++, type: "brick", owner: u.owner,
            kind: u.kind, from: u.id, target: target.id,
            sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
            tx: target.x, ty: target.y - 26, t: 0, dur: TURRET_FLIGHT,
            dmg: TURRET_DMG * bf, cons: TURRET_CONS * bf, radius: 0,
          });
          st.events.push({ t: "brickThrow", x: u.x, y: u.y, by: u.owner,
            kind: u.kind, unit: u.id, target: target.id, bricks: u.bricks,
            victim: target.owner, victimKind: target.kind });
        }
        return;
      }
      if (rangedWeapon(u) && d <= WEAPON_RANGE &&
          st.nav.sight(u.x, u.y, target.x, target.y)) {
        u.path = []; u.run = false;
        if (!fireRanged(target)) {
          u.state = "fight";
          u.dir = dirOf(target.x - u.x, target.y - u.y);
        }
        return;
      }
      // alvo encostado em canto diagonal bloqueado: alcance ganha a
      // folga do canto, senão o atacante para a poucos px sem bater
      if (d <= ATK_RANGE || (d <= ATK_RANGE + 16 &&
          !st.nav.walkableAt(target.x, target.y))) { u.path = []; hit(target); }
      else goTo(target.x, target.y, run);
    }

    if (u.owner === "innocent") {
      // passeia, compra (enche caixa) e foge de briga perto
      if (!u.inn) u.inn = { phase: "walk", t: 0, tx: null, ty: null, shop: null };
      if (!st.nav.walkableAt(u.x, u.y)) { const c = st.nav.snap(u.x, u.y); u.x = c[0] * CW + CW / 2; u.y = c[1] * CH + CH / 2; u.path = []; }
      const inn = u.inn;
      // 0.8.3: fuga do inocente pela motivação original
      // (11-dist)*Fear*0,1 no tick psíquico — sem raio fixo inventado
      if (inn.phase === "flee") {
        inn.t -= dt;
        if (inn.tx !== null) goTo(inn.tx, inn.ty, !!inn.run);
        if (inn.t <= 0) { inn.phase = "walk"; inn.shop = null; u.path = []; }
        return;
      }
      if (inn.phase === "buy") {
        u.state = "idle"; u.path = []; inn.t -= dt;
        if (inn.t <= 0) { inn.phase = "walk"; inn.shop = null; }
        return;
      }
      if (!inn.shop) {
        // mecanismo confirmado: sorteia predio do mapa (exceto banco);
        // ponderacao por riqueza do setor e' a regra de Diego (area
        // rica recebe mais visitas e rende mais), rotulada.
        const spots = [...st.shops.filter(x => x.access && x.state === "intact"),
          ...st.weaponShops.filter(x => x.access && x.state === "intact"),
          ...st.pubs.filter(x => x.access && x.state === "intact")];
        if (!spots.length) { u.state = "idle"; return; }
        let total = 0;
        const weights = spots.map(x => {
          const w = (0.35 + 1.65 * (x.wealth ?? 0.5)) /
            (1 + dist2(u.x, u.y, x.x, x.y) / 600);
          total += w; return w;
        });
        let roll = st.rng() * total;
        inn.shop = spots[spots.length - 1];
        for (let i = 0; i < spots.length; i++) {
          roll -= weights[i];
          if (roll <= 0) { inn.shop = spots[i]; break; }
        }
        u.path = [];
      }
      const shop = inn.shop;
      if (shop.state && shop.state !== "intact") { inn.shop = null; u.path = []; return; }
      if (dist2(u.x, u.y, shop.x, shop.y) > 40) { goTo(shop.x, shop.y + 6, false); return; }
      // compra €10–55 (decifrado); especial só 1/4 ao caixa
      const amount = BUY_MIN + Math.floor(st.rng() * (BUY_MAX - BUY_MIN + 1));
      const gain = amount; // integral; 1/4 é só venda a jogador (0.8.11)
      shop.money = (shop.money || 0) + gain;
      if (shop.loot !== undefined) { shop.loot = shop.money; shop.totalLoot = Math.max(shop.totalLoot || 1, shop.loot); }
      st.events.push({ t: "buy", x: shop.x, y: shop.y, by: "innocent",
        kind: "innocent", amount, gain: Math.round(gain * 100) / 100, unit: u.id });
      inn.phase = "buy"; inn.t = 12 + st.rng() * 7; // timer confirmado 0,93/0,06 ~= 15,5s pos-compra
      return;
    }
    if (u.insideCar !== null && u.insideCar !== undefined) {
      const car = st.cars[u.insideCar];
      u.state = "inside"; u.path = [];
      if (car) { u.x = car.x; u.y = car.y; }
      return;
    }
    if (u.insideVan !== null && u.insideVan !== undefined) {
      const van = st.vans[u.insideVan];
      u.state = "arrested"; u.path = []; u.run = false;
      if (van) { u.x = van.x; u.y = van.y; }
      return;
    }
    if (u.order && u.order.t === "attackCar") {
      const car = st.cars[u.order.car];
      if (!car || car.hp <= 0) { u.order = null; u.state = "idle"; return; }
      if (dist2(u.x, u.y, car.x, car.y) > 52) { goTo(car.x, car.y + 14, u.order.run); return; }
      u.path = []; u.run = false; u.state = "fight";
      u.dir = dirOf(car.x - u.x, car.y - u.y); u.fr += dt * 9;
      if (u.cool <= 0) {
        const move = buildingGesture(u.kind);
        if (!payMove(move)) return;
        u.atkMove = MOVE_LETTER[move]; u.fr = 0;
        u.cool = moveDurationSec(u.kind, move);
        damageCar(st, u.owner, u.kind, car, SHOP_HIT);
        if (car.hp <= 0) { u.order = null; u.state = "idle"; }
      }
      return;
    }
    if (u.order && u.order.t === "attackVan") {
      const van = st.vans[u.order.van];
      if (!van || van.broken) { u.order = null; u.state = "idle"; return; }
      if (dist2(u.x, u.y, van.x, van.y) > 52) {
        const arrived = goTo(van.x, van.y + 14, u.order.run);
        // van encostada em grade/canto diagonal: chegou no centro
        // andável mais próximo e está perto — bate daí mesmo
        if (!arrived || dist2(u.x, u.y, van.x, van.y) > 140) return;
      }
      u.path = []; u.run = false; u.state = "fight";
      u.dir = dirOf(van.x - u.x, van.y - u.y); u.fr += dt * 9;
      if (u.cool <= 0) {
        const move = buildingGesture(u.kind); // hardcore chuta, suit/chick arma
        if (!payMove(move)) return; // exausto: Rest (0.8.10)
        u.atkMove = MOVE_LETTER[move]; u.fr = 0;
        u.cool = moveDurationSec(u.kind, move);
        damageVan(st, u.owner, u.kind, van, SHOP_HIT, move);
        if (van.broken) { u.order = null; u.state = "idle"; }
      }
      return;
    }
    if (u.order && u.order.t === "enterCar") {
      if (!CAR_DRIVING_ENABLED) { u.order = null; u.state = "idle"; return; }
      const car = st.cars[u.order.car];
      if (!car || car.hp <= 0) { u.order = null; u.state = "idle"; return; }
      if (dist2(u.x, u.y, car.x, car.y) <= 46) {
        const inside = st.units.filter(x => x.insideCar === car.idx && !x.dead);
        if (inside.length < CAR_CAPACITY &&
            (!inside.length || inside[0].owner === u.owner)) {
          u.insideCar = car.idx; u.order = null; u.state = "inside";
          u.x = car.x; u.y = car.y;
          st.events.push({ t: "enterCar", x: car.x, y: car.y, by: u.owner,
            kind: u.kind, car: car.idx, unit: u.id });
        } else { u.order = null; u.state = "idle"; }
        return;
      }
      goTo(car.x, car.y, true);
      return;
    }
    if (u.order && u.order.t === "push") {
      const box = st.pushes[u.order.push];
      if (!box) { u.order = null; u.state = "idle"; return; }
      // só 1 empurrador ativo (Diego 0.8.1): se outro bulch já empurra
      // este container, esta ordem cai sem mover nem animar empurrão
      if (st.units.some(o => o !== u && o.id < u.id && !o.dead && o.order &&
          o.order.t === "push" && o.order.push === box.idx)) {
        u.order = null; u.state = "idle"; return;
      }
      const tx = u.order.x, ty = u.order.y;
      if (dist2(box.x, box.y, tx, ty) <= 30) {
        u.order = null; u.state = "idle";
        st.events.push({ t: "pushDone", x: box.x, y: box.y, by: u.owner,
          kind: u.kind, push: box.idx });
        return;
      }
      // bulch fica atrás do container, do lado oposto ao destino
      const dx = tx - box.x, dy = (ty - box.y) * 2, d = Math.hypot(dx, dy) || 1;
      const behindX = box.x - dx / d * 50, behindY = box.y - dy / d * 25;
      if (dist2(u.x, u.y, behindX, behindY) > 26) { goTo(behindX, behindY, false); return; }
      u.state = "fight"; u.dir = dirOf(dx, dy); u.fr += dt * 6;
      const stepPx = PUSH_SPEED * dt;
      const nx = box.x + dx / d * stepPx, ny = box.y + dy / d * stepPx / 2;
      // a célula do container é bloqueada na máscara original (ocupante),
      // então empurrar não pode exigir célula andável — só limites do mapa
      if (nx > 20 && ny > 10 && nx < st.map.map_px[0] - 20 &&
          ny < st.map.map_px[1] - 10) {
        box.x = nx; box.y = ny;
        u.x = box.x - dx / d * 50; u.y = box.y - dy / d * 25;
      } else { u.order = null; u.state = "idle"; }
      return;
    }
    if (u.insideShop !== null) {
      const shop = st.shops[u.insideShop];
      u.state = "inside";
      u.path = [];
      if (!shop) {
        if (shop) exitAllFromShop(st, shop);
        else { u.insideShop = null; u.order = null; u.state = "idle"; }
        return;
      }
      u.lootT += dt;
      if (u.lootT >= (u.lootNeed || 3)) {
        // HLTSexShop::TakeMoney: restore nos hardcore contidos
        // antes de transferir o caixa (confirmado)
        if (shop.kind === "sex")
          insideUnits(st, shop.idx)
            .filter(w => TYPES[w.kind] && TYPES[w.kind].hardcore)
            .forEach(w => restoreUnit(w));
        // saque INTEGRAL (tempo dentro proporcional ao caixa: palpite) do caixa dinâmico (decifrado), de uma vez
        const player = playerById(st, u.owner);
        const take = Math.floor(shop.loot);
        shop.loot = 0; shop.money = 0; shop.state = "trashed"; shop.repairT = REPAIR_S;
        if (player) player.cash += take;
        st.events.push({ t: "loot", x: shop.x, y: shop.y, by: u.owner,
          kind: u.kind, shop: shop.idx, amount: take, inside: insideUnits(st, shop.idx).length });
        if (take > 0) lootParam(player, lootCategory(shop));
        st.events.push({ t: "lootDone", x: shop.x, y: shop.y, by: u.owner, shop: shop.idx });
        exitAllFromShop(st, shop);
      }
      return;
    }

    if (u.insideLootWeapon !== null) {
      const shop = st.weaponShops[u.insideLootWeapon];
      u.state = "inside"; u.path = [];
      if (!shop) {
        if (shop) exitAllFromLootWeapon(st, shop);
        else { u.insideLootWeapon = null; u.order = null; u.state = "idle"; }
        return;
      }
      u.lootT += dt;
      if (u.lootT >= (u.lootNeed || 3)) {
        const player = playerById(st, u.owner);
        const take = Math.floor(shop.loot);
        shop.loot = 0; shop.money = 0; shop.state = "trashed"; shop.repairT = REPAIR_S;
        if (player) player.cash += take;
        st.events.push({ t: "loot", x: shop.x, y: shop.y, by: u.owner,
          kind: u.kind, shop: shop.idx, weapon: true, amount: take,
          inside: insideLootWeaponUnits(st, shop.idx).length });
        if (take > 0) lootParam(player, "weap");
        st.events.push({ t: "lootDone", x: shop.x, y: shop.y, by: u.owner,
          shop: shop.idx, weapon: true });
        exitAllFromLootWeapon(st, shop);
      }
      return;
    }
    if (u.insideWeapon !== null) {
      u.state = "inside";
      u.path = [];
      return;
    }
    if (u.insidePub !== null && u.lootingPub) {
      const pub = st.pubs[u.insidePub];
      u.state = "inside"; u.path = [];
      if (!pub) {
        if (pub) { pub.occupant = null; }
        exitPub(st, u); u.order = null; u.state = "idle";
        return;
      }
      u.lootT += dt;
      if (u.lootT >= (u.lootNeed || 3)) {
        const player = playerById(st, u.owner);
        const take = Math.floor(pub.money || 0);
        pub.money = 0; pub.loot = 0; pub.state = "trashed";
        pub.broken = true; pub.hp = Math.min(pub.hp, 0);
        pub.repairT = REPAIR_S; pub.owner = null; pub.cap = 0; pub.capBy = null;
        if (player) player.cash += take;
        st.events.push({ t: "loot", x: pub.x, y: pub.y, by: u.owner,
          kind: u.kind, shop: pub.idx, pub: true, amount: take,
          inside: insidePubUnits(st, pub.idx).length });
        if (take > 0) lootParam(player, "pub");
        st.events.push({ t: "lootDone", x: pub.x, y: pub.y, by: u.owner,
          shop: pub.idx, pub: true });
        pub.occupant = null;
        insidePubUnits(st, pub.idx).forEach((w, i) => {
          exitPub(st, w, i); w.order = null; w.state = "idle";
        });
      }
      return;
    }
    if (u.insidePub !== null) {
      u.state = "inside";
      u.path = [];
      return;
    }
    if (u.insideService !== null && u.insideService !== undefined) {
      u.state = "inside"; u.path = []; return;
    }

    // a caminho da pilha: ao chegar ao slot, entra em posição de torre
    if (u.order && u.order.t === "turret") {
      const o = u.order;
      if (goTo(o.x, o.y, o.run) && dist2(u.x, u.y, o.x, o.y) <= 28) {
        u.turret = o.brick;
        collectBricks(st, u); // clicou na torre e entrou: coleta a pedra
        u.cool = Math.max(u.cool, turretPickupCool(st.rng)); // timer ao pegar
        u.order = { t: "turretHold", brick: o.brick, target: null };
        u.path = []; u.state = "turret"; u.run = false;
        st.events.push({ t: "turretEnter", x: u.x, y: u.y, by: u.owner,
          kind: u.kind, brick: o.brick, unit: u.id });
      }
      return;
    }
    // em torre: NÃO se move nem persegue; arremessa no rival mais próximo
    // dentro do alcance. Polícia só é alvo por ordem manual explícita.
    if (u.turret !== null) {
      u.state = "turret"; u.path = []; u.run = false;
      if (u.order && u.order.t !== "turretHold" && u.order.t !== "turret") {
        leaveTurret(st, u); // ordem nova (atacar/mover) sai da torre
      } else {
      if (!u.order || u.order.t !== "turretHold")
        u.order = { t: "turretHold", brick: u.turret, target: null };
      const reach = Math.max(TURRET_RANGE,
        rangedWeapon(u) ? WEAPON_RANGE : 0);
      let target = u.order.target ? unitById(st, u.order.target) : null;
      if (target && (target.dead || target.owner === u.owner ||
                     isInside(target))) {
        target = null; u.order.target = null;
      }
      if (!target || dist2(u.x, u.y, target.x, target.y) > reach) {
        /* 0.8.9 (Diego: "a torre não funciona de fato como uma
           torre, se uma unidade inimiga passar proximo dela não
           surte efeito dos hooligans atirando tijolos"): causa era
           a linha de visão — pilha fica junto a cerca/muro/prédio
           e o sight() bloqueava o arremesso na maioria dos ângulos
           (inimigo perto, no alcance, e nenhum tijolo). Tijolo voa
           em arco por cima: torre adquire e arremessa no rival
           mais perto dentro do alcance, sem exigir sight. */
        let best = null, bd = reach;
        for (const e of st.units) {
          if (e.owner === u.owner || e.owner === "police" ||
              e.owner === "shopowner" || e.owner === "innocent" || e.dead ||
              isInside(e)) continue;
          const d = dist2(u.x, u.y, e.x, e.y);
          if (d <= bd) { bd = d; best = e; }
        }
        if (best) target = best;
        else target = null; // focado ainda longe: espera sem sair da torre
      }
      if (target) {
        u.dir = dirOf(target.x - u.x, target.y - u.y);
        // com pistola/explosivos e munição, a torre usa a arma; sem
        // munição volta ao tijolo da pilha
        if (rangedWeapon(u) &&
            dist2(u.x, u.y, target.x, target.y) <= WEAPON_RANGE) {
          fireRanged(target);
        } else if (u.cool <= 0 && (u.bricks || 0) > 0 &&
                   dist2(u.x, u.y, target.x, target.y) <= TURRET_RANGE &&
                   payMove("throw")) {
          u.bricks -= 1; // consome; a pilha da torre repõe no próximo passo
          u.cool = turretThrowCool(st.rng);
          const bf = attackerFactor(u); u.anger = (u.anger || 0) * 0.8;
          u.throwT = 0.35; u.fr += 1;
          st.projectiles.push({
            id: st.nextProjectileId++, type: "brick", owner: u.owner,
            kind: u.kind, from: u.id, target: target.id,
            sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
            tx: target.x, ty: target.y - 26, t: 0, dur: TURRET_FLIGHT,
            dmg: TURRET_DMG * bf, cons: TURRET_CONS * bf, radius: 0,
          });
          st.events.push({ t: "brickThrow", x: u.x, y: u.y, by: u.owner,
            kind: u.kind, brick: u.turret, unit: u.id, target: target.id,
            victim: target.owner, victimKind: target.kind });
        }
      }
      return;
      }
    }

    if (u.owner === "shopowner") {
      const shop = u.serviceShop ? st.shops[u.shopIdx] : st.weaponShops[u.shopIdx];
      let target = null, bd = WEAPON_RANGE;
      const aggressor = u.lastAttackerId ? unitById(st, u.lastAttackerId) : null;
      if (aggressor && !aggressor.dead && !isInside(aggressor) &&
          dist2(u.x, u.y, aggressor.x, aggressor.y) <= WEAPON_RANGE &&
          st.nav.sight(u.x, u.y, aggressor.x, aggressor.y))
        { target = aggressor; bd = -1; }
      for (const e of st.units) {
        if (e.owner === "shopowner" || e.owner === "police" || e.owner === "innocent" || e.dead ||
            isInside(e)) continue;
        const attacking = e.order && shop &&
          (e.order.t === "loot" || e.order.t === "thrash" ||
           e.order.t === "brickShop" || e.order.t === "breakIn") &&
          e.order.shop === shop.idx && (!!e.order.weapon === !!shop.isWeapon);
        // memória de agressores (confirmado): quem bateu no dono
        // ou está atacando a loja dele; proximidade sozinha não
        const remembered = Array.isArray(u.attackers) &&
          u.attackers.includes(e.id);
        if (!attacking && !remembered) continue;
        const d = dist2(u.x, u.y, e.x, e.y);
        if (d <= bd && st.nav.sight(u.x, u.y, e.x, e.y)) { bd = d; target = e; }
      }
      if (target) {
        u.path = []; u.run = false; u.state = "fight";
        u.dir = dirOf(target.x - u.x, target.y - u.y);
        if (u.cool <= 0) {
          u.cool = OWNER_COOL; u.throwT = 0.35; u.fr += 1; u.atkMove = "F";
          u.ammo = 1; // SetAmmo(1) a cada disparo (confirmado)
          const of = attackerFactor(u); u.anger = (u.anger || 0) * 0.8;
          const d = Math.hypot(target.x - u.x, target.y - u.y);
          st.projectiles.push({
            id: st.nextProjectileId++, type: "bullet", owner: u.owner,
            kind: u.kind, from: u.id, target: target.id,
            sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
            tx: target.x, ty: target.y - 26, t: 0,
            dur: Math.max(0.08, d / 900), dmg: OWNER_SHOT_DMG * of, cons: 0, radius: 0,
          });
          st.events.push({ t: "gunShot", x: u.x, y: u.y, by: u.owner,
            kind: u.kind, unit: u.id, target: target.id,
            victim: target.owner, victimKind: target.kind, owner: true });
        }
      } else if (dist2(u.x, u.y, u.home[0], u.home[1]) > 30)
        goTo(u.home[0], u.home[1], false);
      else u.state = "idle";
      return;
    }
    if (u.owner === "police") {
      // polícia prende desmaiado perto: vai até ele e leva para a van
      let downed = null, dd = 340;
      for (const e of st.units) {
        if (e.owner === "police" || e.owner === "shopowner" || e.owner === "innocent" || e.dead ||
            isInside(e) || !(e.down > 0)) continue;
        const d = dist2(u.x, u.y, e.x, e.y);
        if (d < dd) { dd = d; downed = e; }
      }
      if (downed) {
        if (dist2(u.x, u.y, downed.x, downed.y) <= 36) {
          u.path = []; u.state = "fight";
          u.dir = dirOf(downed.x - u.x, downed.y - u.y);
          arrestUnit(st, downed, "police");
        } else goTo(downed.x, downed.y, true);
        return;
      }
      // alarme de loja (PsychicPlanInvestigateAlarm): quem foi
      // chamado investiga a loja — vai até a porta, espera quem
      // está dentro sair sem esquecer, e reage ao saqueador fora.
      st.alarms = (st.alarms || []).filter(a =>
        a.until > st.time || (st.shops[a.shop] && st.shops[a.shop].occupant));
      const alarm = st.alarms.find(a =>
        a.responders.includes(u.id) && st.time >= a.at);
      let alarmTarget = null;
      if (alarm) {
        const shop = st.shops[alarm.shop];
        if (shop && shop.occupant)
          alarm.until = Math.max(alarm.until, st.time + 5); // espera sair
        let bd2 = ALARM_SUSPECT_R;
        for (const e of st.units) {
          if (e.owner !== alarm.by || e.dead || isInside(e)) continue;
          const d = dist2(alarm.x, alarm.y, e.x, e.y);
          if (d < bd2) { bd2 = d; alarmTarget = e; }
        }
        if (!alarmTarget) {
          const slot = alarm.responders.indexOf(u.id);
          const dx = alarm.x + (slot - (alarm.responders.length - 1) / 2) * 30;
          const dy = alarm.y + 26;
          if (dist2(u.x, u.y, dx, dy) > 36) goTo(dx, dy, true);
          else {
            u.path = []; u.run = false; u.state = "idle";
            u.dir = dirOf(alarm.x - u.x, alarm.y - u.y);
          }
          return;
        }
      }
      // polícia neutra: guarda o spawn, reage a briga perto ou a agressão
      let target = alarmTarget ||
        (u.order && u.order.t === "attack" ? unitById(st, u.order.target) : null);
      // 0.8.5: alvo preso/dentro de estabelecimento não é alvo —
      // sem isto a ordem antiga sobrevivia à prisão e o gás ia na van
      if (target && (target.dead || isInside(target))) { target = null; u.order = null; }
      if (!target) {
        let best = null, bd = POLICE_REACT_R;
        for (const e of st.units) {
          if (e.owner === "police" || e.owner === "shopowner" || e.owner === "innocent" || e.dead || isInside(e)) continue;
          const fighting = e.state === "fight" ||
            (e.order && e.order.t === "attack") ||
            (e.turret !== null && e.throwT > 0);
          const d = dist2(u.x, u.y, e.x, e.y);
          if (fighting && d < bd && st.nav.sight(u.x, u.y, e.x, e.y)) { bd = d; best = e; }
        }
        if (best) { u.order = { t: "attack", target: best.id, run: true }; target = best; }
      }
      if (target) {
        const td = dist2(u.x, u.y, target.x, target.y);
        // riot squad: granada de gás lacrimogêneo à distância (manual)
        // 0.8.5: gás nunca na van-prisão nem em alvo colado nela
        // (preso sendo levado/desmaiado junto à van não vira alvo)
        const nearVan = st.vans.some(v => !v.broken &&
          dist2(target.x, target.y, v.x, v.y) <= GAS_RADIUS + 30);
        // um tiro por ordem; reemissão do bot não fechou — não
        // empilha nuvem sobre o alvo já coberto (adaptação)
        const alreadyGassed = st.gas.some(g =>
          dist2(g.x, g.y, target.x, target.y) <= g.r);
        if (u.kind === "riot" && td > 60 && td <= GAS_RANGE &&
            !(target.down > 0) && !nearVan && !alreadyGassed &&
            st.nav.sight(u.x, u.y, target.x, target.y)) {
          u.path = []; u.run = false; u.state = "fight";
          u.dir = dirOf(target.x - u.x, target.y - u.y);
          if (u.cool <= 0 && payMove("throw")) {
            u.cool = GAS_COOL; u.throwT = 0.35; u.fr += 1; u.atkMove = "F";
            st.projectiles.push({
              id: st.nextProjectileId++, type: "teargas", owner: u.owner,
              kind: u.kind, from: u.id, target: target.id,
              sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
              tx: target.x, ty: target.y, t: 0, dur: 0.7,
              dmg: 0, cons: 0, radius: GAS_RADIUS,
            });
            st.events.push({ t: "teargasThrow", x: u.x, y: u.y, by: u.owner,
              kind: u.kind, unit: u.id, target: target.id,
              victim: target.owner, victimKind: target.kind });
          }
        }
        else if (td <= ATK_RANGE) { u.path = []; hit(target); }
        else goTo(target.x, target.y, true);
      } else {
        // Patrulha/cordão (0.8.11): riot forma cordão perto da van/
        // objetivo; police patrulha setores em volta do posto.
        // Memória de crime: agressor lembrado vira alvo.
        const agg=u.lastAttackerId?unitById(st,u.lastAttackerId):null;
        if(agg&&!agg.dead&&!isInside(agg)&&st.time-(u.lastAttackAt||-99)<30){u.order={t:"attack",target:agg.id,run:true};}
        else if(u.patrolRoute&&u.patrolRoute.length){
          u.patrolIdx=u.patrolIdx||0;
          const dest=u.patrolRoute[u.patrolIdx%u.patrolRoute.length];
          if(dist2(u.x,u.y,dest[0],dest[1])<=50){u.patrolIdx++;u.path=[];}
          else goTo(dest[0],dest[1],false);
        }
        else{
          const anchor=u.home;
          const slot=(u.id%7)-3;
          const px=anchor[0]+slot*20, py=anchor[1]+((Math.floor(st.time/20)+u.id)%3-1)*12;
          if(dist2(u.x,u.y,px,py)>36)goTo(px,py,false);else u.state="idle";
        }
      }
      return;
    }

    const o = u.order;
    if (o && o.t === "chant") {
      u.state = "chant"; u.run = false; u.path = [];
      u.fr += dt * 6; // ritmo da animação C — palpite
      return;
    }
    if (o && o.t === "rave") {
      // dançando no lugar (animação X do raver); a música u002x em
      // loop é do controlador de áudio pelo estado "rave"
      u.state = "rave"; u.run = false; u.path = [];
      u.fr += dt * 8; // ritmo da dança — palpite
      return;
    }
    if (!o) {
      if (u.holdT > 0) { u.state = "idle"; return; }
      // reação automática: inimigo perto (ou no alcance da arma) e
      // unidade parada; sem linha de visão não reage sozinho
      // guarda de posto (Diego 23:31, print fase 1): parado no
      // posto é o esperado, mas ele defende a ÁREA — reage a
      // inimigo dentro da coleira do posto (360 iso), não só a
      // 115 px do corpo; senão a torcida do estádio nunca se move
      // com o jogador já na área de vitória.
      let best = null, bd = u.guardPost ? GUARD_LEASH : 0; // sem aggro idle inventado fora do posto
      for (const e of st.units) {
        if (e.owner === u.owner || e.owner === "innocent" ||
            e.owner === "police" || e.owner === "shopowner" ||
            e.dead || isInside(e)) continue;
        // 0.8.9: guarda do estádio só reage a inimigo dentro da
        // coleira do posto (defende a área, não persegue longe)
        if (u.guardPost && dist2(u.guardPost[0], u.guardPost[1], e.x, e.y) > GUARD_LEASH) continue;
        const d = dist2(u.x, u.y, e.x, e.y);
        if (d < bd && (st.nav.sight(u.x, u.y, e.x, e.y) ||
            (u.guardPost && d <= 200))) { bd = d; best = e; }
      }
      if (best) engage(best, false);
      else if (u.guardPost &&
               dist2(u.x, u.y, u.guardPost[0], u.guardPost[1]) > 36)
        goTo(u.guardPost[0], u.guardPost[1], false); // volta ao posto
      else u.state = "idle";
      return;
    }
    if (o.t === "move") {
      if (goTo(o.x, o.y, o.run)) { u.order = null; u.state = "idle"; }
    } else if (o.t === "attack") {
      const target = unitById(st, o.target);
      if (!target || target.dead || isInside(target)) {
        u.order = null; u.state = "idle"; return;
      }
      // 0.8.9: guarda não persegue alvo que saiu da coleira do posto
      if (u.guardPost && dist2(u.guardPost[0], u.guardPost[1],
                               target.x, target.y) > GUARD_LEASH) {
        u.order = null; u.path = []; u.state = "idle"; return;
      }
      engage(target, o.run);
    } else if (o.t === "brickShop") {
      const shop = o.pub ? st.pubs[o.shop]
        : o.weapon ? st.weaponShops[o.shop] : st.shops[o.shop];
      if (o.pub && shop) shop.loot = Math.floor(shop.money || 0);
      if (!shop || !shop.access || shop.broken || shop.loot <= 0 ||
          (u.bricks || 0) <= 0) {
        u.order = null; u.state = "idle"; return; // sem pedra na mão: para
      }
      if (dist2(u.x, u.y, o.x, o.y) > 24) { goTo(o.x, o.y, o.run); return; }
      u.path = []; u.run = false;
      u.state = "fight";
      u.dir = dirOf(shop.ax - u.x, shop.ay - u.y);
      if (dist2(u.x, u.y, shop.x, shop.y) > TURRET_RANGE ||
          !st.nav.sight(u.x, u.y, shop.x, shop.y)) {
        u.state = "idle"; return; // sem alcance/visão a partir da pilha: espera
      }
      if (u.cool <= 0 && payMove("throw")) {
        u.bricks -= 1; // cada arremesso consome 1 tijolo da mão
        u.cool = brickThrowCool(st.rng);
        u.throwT = 0.35; u.fr += 1;
        st.projectiles.push({
          id: st.nextProjectileId++, type: "brick", owner: u.owner,
          kind: u.kind, from: u.id, target: null, targetShop: shop.idx,
          targetWeapon: !!o.weapon, targetPub: !!o.pub,
          sx: u.x, sy: u.y - 34, x: u.x, y: u.y - 34, h: 0,
          tx: shop.x, ty: shop.y - 26, t: 0, dur: TURRET_FLIGHT,
          dmg: BRICK_SHOP_DMG, radius: 0,
        });
        st.events.push({ t: "brickThrow", x: u.x, y: u.y, by: u.owner,
          kind: u.kind, unit: u.id, shop: shop.idx, bricks: u.bricks });
      }
    } else if (o.t === "service") {
      const shop = st.shops[o.shop];
      if (!shop || !shop.access || shop.broken || shop.ownerAlert) { u.order = null; u.state = "idle"; return; }
      let dx = shop.x + ((o.slot % 4) - 1.5) * 12, dy = shop.y + Math.floor(o.slot / 4) * 9;
      if (!st.nav.walkableAt(dx, dy)) { const c = st.nav.snap(dx, dy); dx = c[0] * CW + CW / 2; dy = c[1] * CH + CH / 2; }
      if (dist2(u.x, u.y, dx, dy) > 34 && dist2(u.x, u.y, shop.x, shop.y) > 42) {
        if (goTo(dx, dy, o.run) && dist2(u.x, u.y, shop.x, shop.y) > 64) { u.order = null; u.state = "idle"; }
        return;
      }
      u.insideService = shop.idx; u.state = "inside"; u.x = shop.x; u.y = shop.y; u.order = null; u.path = [];
      st.events.push({ t: "enterService", x: shop.x, y: shop.y, by: u.owner, kind: u.kind, shop: shop.idx, unit: u.id, inside: insideServiceUnits(st, shop.idx).length });
    } else if (o.t === "flirt") {
      const target = unitById(st, o.target);
      if (!target || target.dead || isInside(target)) { u.order = null; u.state = "idle"; return; }
      if (dist2(u.x, u.y, target.x, target.y) > FLIRT_RANGE) { goTo(target.x, target.y, o.run); return; }
      u.path = []; u.state = "chant"; u.dir = dirOf(target.x - u.x, target.y - u.y); u.fr += dt * 6;
      // manual original: "get control over them for a while" — o alvo
      // passa ao controle do jogador da chick (duração palpite rotulado)
      if (!target.charmPrev) target.charmPrev = target.owner;
      u.flirtCount = (u.flirtCount || 0) + 1; // limite por grade
      target.owner = u.owner;
      target.charmT = [30,45,60][Math.min(2,u.weapon||0)]/12.05; // flirt ticks confirmados target.order = null; target.path = []; leaveTurret(st, target);
      st.events.push({ t: "flirt", x: target.x, y: target.y, by: u.owner, kind: "chick", unit: u.id, target: target.id, victim: target.owner, victimKind: target.kind });
      u.order = null;
    } else if (o.t === "loot" || o.t === "thrash" || o.t === "breakIn") {
      const shop = o.pub ? st.pubs[o.shop]
        : o.weapon ? st.weaponShops[o.shop] : st.shops[o.shop];
      if (o.pub && shop) shop.loot = Math.floor(shop.money || 0);
      if (!shop || !shop.access || (shop.loot <= 0 && !(shop.broken && o.t === "loot") && o.t !== "breakIn")) { u.order = null; u.state = "idle"; return; }
      // slot à frente da porta, ajustado para célula andável (a formação
      // pode cair dentro da fachada/colisão)
      let dx = shop.x + ((o.slot % 4) - 1.5) * 12, dy = shop.y + Math.floor(o.slot / 4) * 9;
      if (!st.nav.walkableAt(dx, dy)) {
        const c = st.nav.snap(dx, dy);
        dx = c[0] * CW + CW / 2; dy = c[1] * CH + CH / 2;
      }
      if (dist2(u.x, u.y, dx, dy) > 34 && dist2(u.x, u.y, shop.x, shop.y) > 42) {
        goTo(dx, dy, o.run); return;
      }
      u.path = [];
      if (shop.broken || o.t === "breakIn") {
        if (o.t === "thrash") {
          // quebrou sem assaltar: não entra, saque fica para depois
          u.order = null; u.state = "idle"; return;
        }
        if (shop.occupant && shop.occupant !== u.owner) {
          // outro time dentro: espera fora, sem misturar (entra quando liberar)
          u.state = "idle";
          u.dir = dirOf(shop.ax - u.x, shop.ay - u.y);
          return;
        }
        // entra pela porta e desaparece do mapa saqueando lá dentro
        shop.occupant = u.owner;
        if (o.pub) { u.insidePub = shop.idx; u.lootingPub = true; }
        else if (o.weapon) u.insideLootWeapon = shop.idx;
        else u.insideShop = shop.idx;
        u.state = "inside";
        u.x = shop.x; u.y = shop.y;
        u.lootT = 0; u.lootNeed = Math.max(3, Math.min(30, Math.max(shop.loot, shop.lastLoot || 0) / 20));
        if (o.t === "breakIn" && !shop.broken) {
          // burgle fiel: rat entra sem quebrar, TakeMoney integral
          takeMoney(st, shop, u.owner);
          const pl = playerById(st, u.owner);
          if (pl && pl.params) pl.params.burgles += 1;
          u.lootNeed = 3;
        }
        // manual (dicas): saquear a loja de armas dá upgrade grátis
        if (o.weapon && !shop.upgraded.has(u.id)) {
          shop.upgraded.add(u.id);
          const w = weaponOf(u.kind);
          if (w && u.weapon < 3) {
            u.weapon += 1;
            if (w.ranged) u.ammo = Math.max(u.ammo || 0, 3); // mínimo 3
            st.events.push({ t: "buyWeapon", x: shop.x, y: shop.y,
              by: u.owner, kind: u.kind, unit: u.id, level: u.weapon,
              weapon: w.name, dmg: w.dmg[u.weapon - 1], price: 0,
              shop: shop.idx, free: true });
          }
        }
        if (!o.pub && !o.weapon) triggerShopAlarm(st, shop, u.owner);
        st.events.push({ t: "enterShop", x: shop.x, y: shop.y, by: u.owner,
          kind: u.kind, shop: shop.idx, weapon: !!o.weapon, pub: !!o.pub, unit: u.id,
          inside: o.pub ? insidePubUnits(st, shop.idx).length
            : o.weapon ? insideLootWeaponUnits(st, shop.idx).length
                           : insideUnits(st, shop.idx).length });
        return;
      }
      u.state = "fight"; u.dir = dirOf(shop.ax - u.x, shop.ay - u.y); u.fr += dt * 9;
      if (u.cool <= 0) {
        const move = buildingGesture(u.kind); // hardcore chuta, suit/chick arma
        if (!payMove(move)) return; // exausto: Rest (0.8.10)
        u.atkMove = MOVE_LETTER[move]; u.fr = 0;
        u.cool = moveDurationSec(u.kind, move);
        damageShop(st, u.owner, u.kind, shop, SHOP_HIT, move);
        if (shop.broken && o.t === "thrash") {
          u.order = null; u.state = "idle";
        }
      }
    } else if (o.t === "pub") {
      const pub = st.pubs[o.pub];
      if (!pub || !pub.access || pub.broken) {
        u.order = null; u.state = "idle"; return;
      }
      let dx = pub.x + ((o.slot % 4) - 1.5) * 12,
          dy = pub.y + Math.floor(o.slot / 4) * 9;
      if (!st.nav.walkableAt(dx, dy)) {
        const c = st.nav.snap(dx, dy);
        dx = c[0] * CW + CW / 2; dy = c[1] * CH + CH / 2;
      }
      if (dist2(u.x, u.y, dx, dy) > 34 && dist2(u.x, u.y, pub.x, pub.y) > 42) {
        if (goTo(dx, dy, o.run) && dist2(u.x, u.y, pub.x, pub.y) > 64) {
          u.order = null; u.state = "idle";
        }
        return;
      }
      if (insidePubUnits(st, pub.idx).length >= PUB_CAPACITY) {
        u.order = null; u.state = "idle"; return; // encheu no caminho
      }
      if (pub.owner !== u.owner) {
        // conversão ao entrar: dono anterior sai, pub vira da torcida
        exitAllFromPub(st, pub);
        pub.owner = u.owner; pub.cap = 0; pub.capBy = null;
        // Diego (21:30): entrar/converter NÃO mexe no caixa — só a
        // opção "roubar" saqueia. (Antes zerava aqui: bug do €0.)
        pub.loot = Math.floor(pub.money || 0);
        st.events.push({ t: "pub", x: pub.x, y: pub.y, by: u.owner });
      }
      u.insidePub = pub.idx;
      u.state = "inside";
      u.x = pub.x; u.y = pub.y;
      u.order = null; u.path = [];
      st.events.push({ t: "enterPub", x: pub.x, y: pub.y, by: u.owner,
        kind: u.kind, pub: pub.idx, unit: u.id,
        inside: insidePubUnits(st, pub.idx).length });
    } else if (o.t === "weapon") {
      const shop = st.weaponShops[o.shop];
      // serviço fechou no caminho (quebrada/dono defendendo/saque
      // de outro time): não entra comprando no meio do assalto
      if (!shop || !shop.access || shop.broken || shop.ownerAlert ||
          (shop.occupant && shop.occupant !== u.owner)) {
        u.order = null; u.state = "idle"; return;
      }
      let dx = shop.x + ((o.slot % 4) - 1.5) * 12,
          dy = shop.y + Math.floor(o.slot / 4) * 9;
      if (!st.nav.walkableAt(dx, dy)) {
        const c = st.nav.snap(dx, dy);
        dx = c[0] * CW + CW / 2; dy = c[1] * CH + CH / 2;
      }
      if (dist2(u.x, u.y, dx, dy) > 34 && dist2(u.x, u.y, shop.x, shop.y) > 42) {
        if (goTo(dx, dy, o.run) && dist2(u.x, u.y, shop.x, shop.y) > 64) {
          u.order = null; u.state = "idle"; // porta inalcançável: desiste
        }
        return;
      }
      // entra pela porta e desaparece dentro comprando (serviço neutro)
      u.insideWeapon = shop.idx;
      u.state = "inside";
      u.x = shop.x; u.y = shop.y;
      u.order = null; u.path = [];
      st.events.push({ t: "enterWeapon", x: shop.x, y: shop.y, by: u.owner,
        kind: u.kind, shop: shop.idx, unit: u.id,
        inside: insideWeaponUnits(st, shop.idx).length });
    }
  }


  /* História: objetivo da fase (map.objective, lido dos gatilhos no
     build) + derrota por perder os líderes (param 16) ou todos os
     hardcore. Área (Diego, 21 dez 2026): TODAS as unidades do
     jogador dentro das células do setor; hooligan preso (na van)
     ou inconsciente (down) é IGNORADO na condição — não trava a
     vitória. Progresso vai no snapshot. */
  /* Textos originais da Historia (0.8.11 refeita): nome oficial
     MNSLVLN, curto MNSINF, briefing MNSINFBRF (= narracao BRFlvl,
     conferido nos .m13) e checklist MNO por vinkje — CONFIRMADO,
     transcricao literal do Hooligans.x13 guardada em
     STORY_TEXT_EN; STORY_TEXT e a traducao pt-BR pedida por
     Diego em 21 dez 2026 22:05, exibida na interface. O texto
     curto da missao 1 (tutorial/F8) foi removido nos dois
     idiomas a pedido de Diego em 21 dez 2026 22:14. */
  const STORY_TEXT = {
    "1": {
      "title": "Rumo à Holanda",
      "short": "",
      "objectives": [
        "Leva pelo menos 1 líder e 10 dos teus homens para dentro do estádio"
      ],
      "briefing": "TÁ AÍ? .. É O COMEÇO DA TEMPORADA E ESSA MISSÃO É BEM SIMPLES. CHEGA NO ESTÁDIO E ASSISTE AO JOGO. AGORA, SE PRECISAR DE GRANA, TU PODE QUEBRAR E SAQUEAR LOJAS E ENCHER A CARA DE CERVEJA NO BAR MAIS PERTO, ENTENDEU? A POLÍCIA TEM UM ESQUADRÃO DE CHOQUE ESPERANDO POR VOCÊS, MAS NADA PRA SE PREOCUPAR, NÉ? TEM DUAS ENTRADAS PRO ESTÁDIO E UMA TORCIDINHA ESPERANDO TUA CHEGADA. LEVA UM LÍDER E 10 HOMENS PRA DENTRO DO ESTÁDIO."
    },
    "2": {
      "title": "Frenesi na França",
      "short": "Tua chegada à França chamou a atenção dos hooligans rivais. Eles devem estar aprontando alguma coisa…",
      "objectives": [
        "Garante que o ônibus dos jogadores chegue bem ao hotel"
      ],
      "briefing": "AINDA BÊBADO? ISSO AQUI É A FRANÇA, MAS TEM UM PEQUENO PROBLEMA. ALÉM DELES BEBEREM VINHO AQUI EM VEZ DE CERVEJA, ALGUNS DOS CARAS FORAM PRESOS PELA POLÍCIA. O ÔNIBUS DOS JOGADORES DO TEU TIME TÁ A CAMINHO, MAS A TORCIDA RIVAL TÁ FAZENDO ARRUAÇA NAS RUAS E EM VOLTA DO HOTEL ONDE TEUS JOGADORES TÃO HOSPEDADOS. SE TU NÃO TOMAR CUIDADO, TEU TIME PODE FICAR COM MEDO E NÃO DORMIR DIREITO. SE ISSO ACONTECER, O JOGO DE AMANHÃ TÁ PRATICAMENTE PERDIDO. GARANTE QUE O ÔNIBUS DOS JOGADORES CHEGUE AO HOTEL SEM UM ARRANHÃO. BELEZA, CARA, BELEZA MESMO."
    },
    "3": {
      "title": "Contidos na Inglaterra",
      "short": "Grande parte da tua torcida tá detida numa área de contenção no terminal da balsa. Teu grupo pegou outro caminho, então vamos reagrupar e pegar o próximo trem pra fora daqui.",
      "objectives": [
        "Liberta o grupo detido",
        "Destrói o bar da praça",
        "Leva os dois líderes vivos até a estação de trem"
      ],
      "briefing": "DEUS SALVE A RAINHA… E A NOSSA TORCIDA! ISSO AQUI É A INGLATERRA. MAIS UM PROBLEMÃO TENTADOR PRA TU RESOLVER. TU VIAJOU SEPARADO DO RESTO, SÓ POR PRECAUÇÃO. E VALEU A PENA, COM CERTEZA. A POLÍCIA PRENDEU O PRIMEIRO GRUPO DOS TEUS HOMENS ASSIM QUE ELES DESCERAM DA BALSA. O SEGUNDO GRUPO NA BALSA TAMBÉM VAI SER PRESO, TU TEM QUE BOTAR UM FIM NESSA LOUCURA. TU VAI SER DEIXADO NA ENTRADA E VAI TER UMA PEQUENA EQUIPE CONTIGO. NÃO SEI COMO, MAS LIBERTA TEUS LÍDERES E CHEGA NA ESTAÇÃO DE TREM DA CIDADE. AQUELE TREM É TUA ÚNICA SAÍDA DAQUI SEM SER PRESO! FAZ ISSO, CARA!"
    },
    "4": {
      "title": "Violência na Cidade",
      "short": "Os tempos mudaram… Ano passado tu perdeu a batalha aqui, agora, este ano, faz eles pagarem por isso.",
      "objectives": [
        "Causa pelo menos 4.000.000 de euros de prejuízo à cidade",
        "Destrói o posto de gasolina",
        "Destrói a mansão dos dois lados",
        "Destrói o bar ao lado da delegacia",
        "Garante a tomada dos dois bares da praça principal"
      ],
      "briefing": "VINGANÇA.. É UMA COISA DOCE, NÉ? ANO PASSADO ELES PODEM TER TE DADO UMA SURRA, MAS ESTE ANO TU TÁ AQUI PRA ACERTAR AS CONTAS. A CIDADE NÃO SABE QUE TUA TORCIDA TÁ AQUI EM PESO. ELES DESTRUÍRAM TEU TERRITÓRIO ANO PASSADO. TU PRECISA DE TROCO! DESTRÓI O POSTO DE GASOLINA!… DESTRÓI A MANSÃO!… QUEBRA AQUELE BAR AO LADO DA DELEGACIA E GARANTE A POSSE DE DOIS BARES NA PRAÇA CENTRAL. TUA VINGANÇA VAI ESTAR COMPLETA QUANDO TU PASSAR DA MARCA DE 4 MILHÕES DE EUROS DE PREJUÍZO À CIDADE."
    },
    "5": {
      "title": "Flor de Droga",
      "short": "Esses holandeses sabem cuidar de uma fazenda! Ah, não tem nada como o cheiro de “flores” de manhã!",
      "objectives": [
        "Destrói a fazenda de drogas quebrando pelo menos 16 das estufas",
        "Garante que o ônibus não seja quebrado",
        "Foge limpo com teu ônibus"
      ],
      "briefing": "DROGA FAZ MAL, NÉ? BOM, JÁ QUE TU TÁ NA HOLANDA, VAMOS FAZER UM FAVOR AO GOVERNO HOLANDÊS. NA VOLTA DE UM JOGO FORA, TU RECEBEU UMA INFORMAÇÃO SOBRE UMA FAZENDA DE DROGAS DESSA TORCIDA HOLANDESA PODEROSA. FICAVA NO CAMINHO, ENTÃO QUE SE DANE, POR QUE NÃO FAZER UMA VISITA, HEIN? DESTRÓI A FAZENDA DE DROGAS E FOGE COM TEU ÔNIBUS. UM SERVIÇO BEM FÁCIL, ENTRA E SAI…"
    },
    "6": {
      "title": "Fortaleza na Alemanha",
      "short": "4 a 0! Teu time perdeu o jogo por 4 a 0! A única coisa que pode aliviar essa dor é muita cerveja e pancadaria!",
      "objectives": [
        "Destrói dois bares na praça central",
        "Foge de bonde para o norte com pelo menos 20 dos teus homens"
      ],
      "briefing": "VIVA A ALEMANHA! MAIS UMA RODADA PRO TEU TIME NO CAMPEONATO DA EUROLIGA. TU PERDEU O JOGO POR 4 A 0 PRA AQUELES DESGRAÇADOS! TU DECIDIU SAIR DO ESTÁDIO ANTES DO FIM DO JOGO E ALIVIAR TEUS SENTIMENTOS MAIS PROFUNDOS. DESTRÓI DOIS BARES NA PRAÇA CENTRAL E FOGE DE BONDE PARA O NORTE. LEMBRA! TU SAIU ANTES DO FIM DO JOGO, ENTÃO VAI TER UM TEMPO ANTES DA TORCIDA DELES COMEMORAR A VITÓRIA NA CIDADE…"
    },
    "7": {
      "title": "Explosões Italianas",
      "short": "Tu vai ter que se organizar de verdade pra conseguir isso! Com uma ajudinha, a Itália vai entrar numa situação bem “explosiva”, por assim dizer…",
      "objectives": [
        "Consegue o dinheiro dos ingressos",
        "Leva o dinheiro até o bordel",
        "Garante que o bordel esteja seguro o tempo todo",
        "Pega os ingressos no bordel com um dos teus líderes",
        "Leva os dois líderes até a lancha"
      ],
      "briefing": "SEM INGRESSO À VENDA, HEIN? MAS NINGUÉM IMPEDE VOCÊS DE ASSISTIR A UM JOGO IMPORTANTE DESSE, NÉ? ELES PODEM NÃO VENDER INGRESSO DO JEITO NORMAL, MAS TU E TUA TORCIDA FORAM PRA ITÁLIA E DESCOBRIRAM QUE, NO MERCADO NEGRO, DAVA PRA CONSEGUIR UMAS CENTENAS DE INGRESSOS. AGORA TU PRECISA DE GRANA PRA PAGAR ISSO, NÉ? O ÚNICO JEITO DE CONSEGUIR ESSA GRANA RÁPIDO É ROUBAR O BANCO LOCAL. ENTÃO ROUBA O BANCO AQUI E, ANTES DE SER PRESO OU ASSALTADO PELA TORCIDA LOCAL, CHEGA NO CAMBISTA LÁ! TU VEIO, TU VENCEU… TU ASSISTIU AO JOGO…"
    },
    "8": {
      "title": "Sem Gasolina",
      "short": "Que lugar estranho pra encontrar teus amigos, hein? Isso não é uma parada qualquer e certamente não é hora de descansar…",
      "objectives": [
        "Dá uma lição nos líderes rivais que eles nunca vão esquecer",
        "Limpa a área de todos os rivais",
        "Garante que os líderes inimigos não sejam presos"
      ],
      "briefing": "BOM, BOM, BOM. GRANA NO BOLSO E A CAMINHO DAS FÉRIAS… BOM TRABALHO. AGORA ESCUTA AQUI, TU RECEBEU UMA LIGAÇÃO DE UMA TORCIDA RIVAL LOCAL. ELES QUERIAM ENCONTRAR VOCÊS PRA UMA PEQUENA REUNIÃO. ELES TÃO NUM POSTO DE GASOLINA ESPERANDO POR VOCÊS, PRA ACERTAR AS CONTAS DE UMA VEZ POR TODAS. DETONA OS LÍDERES DELES E DÁ UM TRABALHO DAQUELES PRA ELES, SEU FRACO."
    },
    "9": {
      "title": "Férias, Enfim",
      "short": "Ainda não é hora de pegar sol… Mostra pro mundo que as Costas são teu território!",
      "objectives": [
        "Aguenta firme por 20 minutos",
        "Controla 3 bares depois de 20 minutos",
        "Garante que tua torcida SEMPRE controle 2 bares"
      ],
      "briefing": "É FÉRIAS! AAAH…. A PRAIA, AS MINAS E CERVEJA, EM ORDEM ALEATÓRIA. TU SE INSTALOU NUMA FAIXA DA PRAIA ONDE VEM FESTEJANDO NAS ÚLTIMAS SEMANAS. TU TEM SE COMPORTADO E TUDO, MAS DO NADA A TORCIDA LOCAL COMEÇOU A MEXER CONTIGO. ELES TIVERAM QUE SOLTAR OS CACHORROS E TÃO SE PREPARANDO PRA UMA BATALHA TOTAL. AGUENTA FIRME POR PELO MENOS 20 MINUTOS E, NO FIM, AINDA CONTROLA TRÊS BARES. GARANTE QUE TU SEMPRE CONTROLE PELO MENOS DOIS, TÁ.."
    },
    "10": {
      "title": "A Vingança da Cidade",
      "short": "É a final e eles tão tentando começar o jogo sem ti e sem tua torcida. Não dá pra deixar isso acontecer, né?",
      "objectives": [
        "Atrapalha o rival no caminho até o estádio pra não ficar em menor número durante o jogo",
        "Leva 100 homens pra dentro do estádio antes que a presença deles chegue a 150…"
      ],
      "briefing": "TU CONSEGUIU INGRESSOS PRA FINAL, A PRIMEIRA FINAL DO TEU TIME EM 60 ANOS! TU TÁ COM UMA EQUIPE BOA CONTIGO, MAS A CIDADE TÁ TOMADA POR TORCEDORES DA OUTRA TORCIDA. TU NÃO QUER FICAR EM MENOR NÚMERO DURANTE ESSE JOGO, NÉ? ATRAPALHA A OUTRA TORCIDA NO CAMINHO E GARANTE QUE PELO MENOS 100 HOMENS TEUS ENTREM NO ESTÁDIO, ANTES QUE A PRESENÇA DELES CHEGUE A 150!"
    },
    "11": {
      "title": "Pegue o Que É Seu",
      "short": "Surpresa, surpresa… Eles podem ter vencido a final, mas não venceram a guerra! Pegue o que é seu!",
      "objectives": [
        "Rouba a taça",
        "Garante que a taça chegue bem ao carro de fuga em frente ao bar"
      ],
      "briefing": "ELES ENTREGARAM A FINAL.. TU NÃO FICOU COM A TAÇA.. SEUS INÚTEIS… AGORA TU TEM QUE RESOLVER ISSO. TU VEIO AQUI PRA VENCER A TAÇA E TU VAI VENCER. O PLANO É SIMPLES. ROUBA A TAÇA E CHEGA NO CARRO DE FUGA. TU VAI VIRAR UMA LENDA HOOLIGAN SE CONSEGUIR. É O ÚNICO JEITO DE GARANTIR QUE TUA TORCIDA VOLTE PRA CASA COM A TAÇA. FRACASSAR NÃO É UMA OPÇÃO. HOOLIGANS PARA SEMPRE!"
    }
  };
  const STORY_TEXT_EN = {
    "1": {
      "title": "Going Dutch",
      "short": "",
      "objectives": [
        "Get at least 1 leader and 10 of your men into the stadium"
      ],
      "briefing": "YOU THERE? .. IT IS THE BEGINNING OF THE SEASON AND THIS MISSION IS QUITE SIMPLE. GET TO THE STADIUM AND WATCH THE GAME. NOW, IF YOU NEED MONEY, YOU CAN TRASH AND LOOT SHOPS AND YOU CAN GET TOTALLY WANKERED ON BEER AT THE NEAREST PUB, KNOW WHAT I MEAN? THE COPS HAVE GOT A RIOT SQUAD WAITING FOR YOU GEEZERS, BUT NOTHING TO GET WORRIED ABOUT, IS IT? THERE ARE TWO ENTRANCES TO THE STADIUM AND A SMALL FIRM IS WAITING FOR YOUR ARRIVAL. GET ONE LEADER AND 10 MEN INTO THE STADIUM."
    },
    "2": {
      "title": "Frenzy in France",
      "short": "Your arrival in France has stirred up the attention of the opposing hooligans. They must be up to something…",
      "objectives": [
        "Make sure the players bus arrives safely at the hotel"
      ],
      "briefing": "STILL PISSED? THIS IS FRANCE BUT THERE IS A SLIGHT PROBLEM. NOW, BESIDES THE FACT THAT THEY DRINK WINE HERE INSTEAD OF BEER, SOME OF THE GEEZERS HAVE BEEN ARRESTED BY THE FILTH. YOUR TEAM'S PLAYERS BUS IS ON ITS WAY BUT THE OPPOSING FIRM IS RIOTING ON THE STREETS AND AROUND THE HOTEL YOUR PLAYERS ARE STAYING IN. NOW, IF YOU DON'T WATCH OUT YOUR TEAM MIGHT GET SCARED AND NOT SLEEP TOO WELL. IF THAT HAPPENS TOMORROWS [sic] MATCH WILL BE AS GOOD AS LOST. MAKE SURE THE PLAYERS BUS GETS TO THE HOTEL UNHARMED. TIDY MAN, REAL TIDY."
    },
    "3": {
      "title": "Contained in England",
      "short": "A large part of your firm is being held at a containment area at the ferry terminal. Your group took another route, so let's regroup and take the next train out of here.",
      "objectives": [
        "Free the contained group",
        "Destroy the pub on the square",
        "Get both leaders into the train station alive"
      ],
      "briefing": "GOD SAVE THE QUEEN…AND OUR FIRM! THIS IS ENGLAND. ANOTHER TEMPTING PROBLEM TO BE SOLVED BY YOU. YOU TRAVELLED SEPERATELY [sic] FROM THE REST, JUST AS A PRECAUTION. AND IT PAYED [sic] OFF FOR SURE. NOW, THE COPS ARRESTED THE FIRST GROUP OF YOUR MEN JUST AS THEY GOT OFF THE FERRY. THE SECOND LOT ON THE FERRY IS GONNA GET NICKED AS WELL, YOU HAVE TO PUT A STOP TO THIS MADNESS. YOU'LL BE DROPPED OFF AT THE ENTRANCE AND YOU'LL HAVE A SMALL CREW WITH YOU. I DON'T KNOW HOW, BUT FREE YOUR RINGLEADERS AND MAKE IT TO THE TRAINSTATION IN TOWN. THAT TRAIN IS YOUR ONLY WAY TO GET OUT OF HERE WITHOUT GETTING NICKED! DO IT MAN!"
    },
    "4": {
      "title": "City Violence",
      "short": "Times have changed… Last year you lost the battle here, now this year make 'em pay for that.",
      "objectives": [
        "Get at least 4.000.000 Euro in damages to the town",
        "Destroy the gasstation",
        "Destroy the villa on both sides",
        "Destroy the pub next to the police station",
        "Make sure you take over the two pubs on the main square"
      ],
      "briefing": "REVENGE.. IS A SWEET THING, AIN'T IT? LAST YEAR THEY MIGHT HAVE KICKED YOUR ASS, BUT THIS YEAR YOU ARE HERE TO SETTLE. THE CITY IS UNAWARE THAT YOUR FIRM IS HERE IN NUMBERS. THEY ANNIHILATED YOUR MANOR LAST YEAR. YOU NEED PAYBACK! DESTROY THE GASSTATION! [sic]… DESTROY THE VILLA!… SMASH UP THAT PUB NEXT TO THE POLICE STATION AND MAKE SURE YOU POSSES [sic] TWO PUBS ON THE CENTRAL SQUARE. YOUR REVENGE WILL BE COMPLETE WHEN YOU EXCEED THE 4 MILLION EURO MARK IN DAMAGES TO THE TOWN."
    },
    "5": {
      "title": "Flower Dope",
      "short": "Them Dutchies know how to run a farm! Aah, there's nothing like the smell of \"flowers\" in the morning!",
      "objectives": [
        "Destroy the drugsfarm by trashing at least 16 of the glasshouses",
        "Make sure the bus doesn't get trashed",
        "Make a clean getaway with your bus"
      ],
      "briefing": "DRUGS ARE BAD FOR YOU, RIGHT? WELL, SINCE YOU'RE IN HOLLAND, LET'S DO THE DUTCH GOVERNMENT A FAVOR. ON THE WAY BACK FROM AN AWAY GAME YOU GOT SOME INFO ABOUT A DRUGFARM OF THIS BIG SHOT DUTCH FIRM. IT WAS ON ROUTE, SO WHAT THE HELL, WHY NOT PAY THEM A VISIT EH? DESTROY THE DRUGS FARM AND GET AWAY WITH YOUR BUS. A NICE AND EASY IN AND OUT JOB…"
    },
    "6": {
      "title": "Stronghold in Germany",
      "short": "4-0! Your team lost the match 4-0! The only thing that can ease that pain is a whole lotta beer and brawling!",
      "objectives": [
        "Destroy two pubs on the central square",
        "Get away with the tram to the north with at least 20 of your men"
      ],
      "briefing": "VIVA DEUTSCHLAND! ANOTHER ROUND FOR YOUR TEAM IN THE EUROLEAGUE CHAMPIONSHIPS. YOU LOST THE GAME 4-0 TO THOSE BASTARDS! YOU DECIDED TO LEAVE THE STADIUM BEFORE THE END OF THE GAME AND RELIEVE YOUR INNERMOST FEELINGS. DESTROY TWO PUBS ON THE CENTRAL SQUARE AND GET AWAY WITH A TRAM TO THE NORTH. REMEMBER! YOU LEFT BEFORE THE END OF THE GAME, SO YOU GONNA HAVE SOME TIME BEFORE THEIR FIRM CELEBRATES IT'S [sic] VICTORY IN TOWN…"
    },
    "7": {
      "title": "Italian Blowups",
      "short": "You will have to get real organised to pull this one off! With a little help, Italy will be in for quite an 'explosive' situation so to say…",
      "objectives": [
        "Get the money for the tickets",
        "Take the money to the brothel",
        "Make sure the brothel is safe at all times",
        "Collect the tickets in the brothel with one of your leaders",
        "Get both leaders to the speedboat"
      ],
      "briefing": "NO TICKETS FOR SALE, EH? BUT NOBODY KEEPS YOU GEEZERS FROM AN IMPORTANT MATCH LIKE THIS ONE, NOW DO THEY? THEY MIGHT NOT SELL TICKETS THE NORMAL WAY, BUT YOU AND YOUR FIRM WENT TO ITALY, GOT SOME INFO THAT ON THE BLACKMARKET, YOU COULD GET A COUPLE OF HUNDERED [sic] TICKETS. NOW, YOU NEED SOME DOUGH TO COVER THAT, DON'T YA? THE ONLY WAY TO GET THAT KIND OF BREAD QUICKLY, IS TO ROB THE LOCAL BANK. SO, ROB THE BANK HERE AND BEFORE YOU GET ARRESTED OR MUGGED BY THE LOCAL FIRM, GET TO THE TOUT OVERTHERE! YOU CAME, YOU WON … YOU WATCHED THE GAME…"
    },
    "8": {
      "title": "Low on Gas",
      "short": "Such a strange place to meet your friends, eh? This is no ordinary pitstop and certainly no time to rest…",
      "objectives": [
        "Teach the opponent leaders a lesson they will never forget",
        "Clear the area of all opponents",
        "Make sure the enemy leaders are not arrested"
      ],
      "briefing": "WELL, WELL, WELL. MONEY IN YOUR POCKET AND ON YOUR WAY FOR A HOLIDAY… GOOD JOB. NOW LISTEN 'ERE, YOU GOT A PHONECALL FROM A LOCAL OPPOSING FIRM. THEY WANTED TO MEET YOU GUYS FOR A LITTLE GET-TOGETHER. THEY'RE AT A GASSTATION [sic] WAITING FOR YOU GEEZERS, TO SETTLE THE SCORE ONCE AND FOR ALL. WHUP THEIR LEADERS AND GIVE THEM A GOOD RUN FOR THEIR MONEY, SLAG."
    },
    "9": {
      "title": "Vacation at Last",
      "short": "No time for tanning yet… Let the world know the Costas are your territory!",
      "objectives": [
        "Stand firm for 20 minutes",
        "Have control over 3 pubs after 20 minutes",
        "Make sure your firm ALWAYS controls 2 pubs"
      ],
      "briefing": "IT'S A HOLIDAY! AAAH…. THE BEACH, THE BIRDS AND BEER IN RANDOM ORDER. YOU HAVE TAKEN TO A STRIP ON THE BEACH WHERE YOU HAVE BEEN PARTYING THESE LAST WEEKS. YOU HAVE BEEN NICE AND ALL BUT OUT OF NOWHERE THE LOCAL FIRM STARTED MESSING ABOUT WITH YOU. THEY HAD TO SEND IN THE DOGS AND ARE PREPARING FOR A FULL OUT BATTLE. STAND FIRM FOR AT LEAST 20 MINUTES AND AT THE END STILL HAVE CONTROL OVER THREE PUBS. MAKE SURE YOU ALWAYS CONTROL AT LEAST TWO THOUGH.."
    },
    "10": {
      "title": "The City's Revenge",
      "short": "The finals and they are trying to start the match without you and your firm. Can't let that now happen, can you?",
      "objectives": [
        "Hinder the opponent on its way to the stadium to avoid being out numbered during the match",
        "Get 100 men into the stadium before their presence reaches 150…"
      ],
      "briefing": "YOU GOT TICKETS FOR THE FINAL GAME, THE FIRST FINAL IN 60 YEARS FOR YOUR TEAM! YOU GOT A NICE CREW WITH YOU, BUT THE TOWN IS OVERRUN BY SUPPORTERS FROM THE OTHER FIRM. YOU DON'T WANNA BE OUTNUMBERED DURING THAT MATCH NOW DO YOU? HINDER THE OTHER FIRM ON THEIR WAY AND MAKE SURE YOU GET AT LEAST 100 MEN INTO THE STADIUM, BEFORE THEIR PRESENCE REACHES 150!"
    },
    "11": {
      "title": "Take What Is Yours",
      "short": "Surprise, surprise… They may have won the finals, but they haven't won the war! Get what is yours!",
      "objectives": [
        "Steal the cup",
        "Make sure you get the cup safely to the getaway car in front of the pub"
      ],
      "briefing": "THEY BLEW THE FINALS.. YOU DIDN'T GET THE CUP.. WANKERS… NOW YOU HAVE TO SOLVE IT. YOU CAME HERE TO WIN THE CUP AND YOU WILL. THE PLAN IS SIMPLE. STEAL THE CUP AND MAKE IT TO THE GETAWAY CAR. YOU WILL BECOME A HOOLIGAN LEGEND IF YOU SUCCEED. IT IS THE ONLY WAY TO MAKE SURE YOUR FIRM COMES HOME WITH THE CUP. FAILURE IS NOT AN OPTION. HOOLIGANS FOREVER!"
    }
  };
  // Diego: área de vitória exige TODAS as unidades dentro,
  // ignorando presos (insideVan) e inconscientes (down) — esses
  // saem da conta dos dois lados. Morto também sai.
  // Diego (22 dez 2026 00:05): supporter NÃO conta como unidade
  // (só NPC de suporte) — fora da conta dos dois lados, dentro ou
  // fora da área, vivo ou preso. O follow atrás do líder continua
  // (ele acompanha, só não segura nem fecha a vitória).
  const areaCounted = u => u.owner === "p1" && !u.dead &&
    u.kind !== "supporter" &&
    u.down <= 0 && (u.insideVan === null || u.insideVan === undefined);
  const inObjCells = (cells, u) =>
    cells.has(Math.floor(u.x / CW) + "," + Math.floor(u.y / CH));
  function storyProgressArea(st, obj) {
    const cells = st._objCellSet || (st._objCellSet =
      new Set((obj.cells || []).map(c => c[0] + "," + c[1])));
    const mine = st.units.filter(areaCounted);
    /* Diego (22 dez 2026 00:00, fase 1 no celular: vitória não
       disparou): unidade dentro de carro/prédio conta pela
       POSIÇÃO — carro estacionado na área (ocupante vai junto,
       x/y = carro) e prédio cuja âncora cai na área estão dentro
       dela; antes isInside excluía e segurava a vitória para
       sempre. Quem está dentro de prédio/carro FORA da área
       continua segurando (regra dele: todas dentro), mas agora
       vai contado em `holding` para o progresso avisar quem
       falta sair, em vez de só mostrar 7/8 sem motivo. */
    const inside = mine.filter(u => inObjCells(cells, u)).length;
    const holding = mine.filter(u => isInside(u) &&
      !inObjCells(cells, u)).length;
    return { cur: inside, target: mine.length, holding };
  }
  const holdingNote = area => area && area.holding
    ? " · " + area.holding + " dentro de prédio/carro fora da área" : "";
  const phaseOf = st => st.map.num || parseInt(String(st.map.id).slice(2), 10);
  const paramsOf = (st,id) => { const p=playerById(st,id); return p&&p.params?p.params:newParams(0); };
  const lootCount = q => q.lootHome+q.lootShop+q.lootPub+q.lootWeap+q.lootDope+q.lootSex;
  const stadiumCount = (st,id) => st.units.filter(u=>u.owner===id&&!u.dead&&u.kind!=="supporter"&&
    ((st.map.objective&&st.map.objective.bbox&&u.x>=st.map.objective.bbox[0]&&u.x<=st.map.objective.bbox[2]&&u.y>=st.map.objective.bbox[1]&&u.y<=st.map.objective.bbox[3])||
     (st.map.objective&&st.map.objective.cells&&st.map.objective.cells.some(c=>Math.floor(u.x/CW)===c[0]&&Math.floor(u.y/CH)===c[1])))).length;
  function storyChecklist(st){
    // Checklist original MNO (textos confirmados); done mapeado dos
    // vinkjes/triggers (pesquisa briefing 4). Itens "make sure" sem
    // vinkje lido nascem ligados = HIPOTESE rotulada.
    const q=paramsOf(st,"p1"), ph=phaseOf(st);
    const pubs=st.pubs.filter(x=>x.owner==="p1").length;
    const leaders=st.units.filter(u=>u.owner==="p1"&&u.kind==="leader"&&!u.dead).length;
    const broken=id=>{const x=[...st.shops,...st.weaponShops,...st.pubs].find(y=>y.propId===id);return !!(x&&x.broken);};
    const pubOwner=id=>{const x=st.pubs.find(y=>y.propId===id);return x&&x.owner;};
    const area=st.map.objective?storyProgressArea(st,st.map.objective):{cur:0,target:0};
    const sc=playerById(st,"p1")?totalScore(st,playerById(st,"p1")):0;
    const done={
      1:[area.target>0&&area.cur>=area.target],
      2:[!!st._busArrived],
      3:[!!st._containedFree,broken(238)||pubOwner(238)===null&&!!st._pub238,leaders>=2&&area.cur>=Math.min(2,area.target)],
      4:[sc>3999999,broken(300),broken(80)&&broken(42),broken(204),pubOwner(10)==="p1"&&pubOwner(266)==="p1"],
      5:[q.lootShop>15,!(st.buses[0]&&st.buses[0].broken),!!st._busEscape],
      6:[q.lootPub>1,st.time>=624&&stadiumCount(st,"p1")>19],
      7:[!!st._bankMoneyZero,!!st._ticketman,!(st.shops.find(x=>x.propId===716)||{}).broken,!!st._bankLoot,leaders>=2&&area.target>0&&area.cur>=area.target],
      8:[!st.units.some(u=>u.owner==="p2"&&u.kind==="leader"&&!u.dead),aliveHardcore(st,"p2")<1,true],
      9:[st.time>=1195&&pubs>2,st.time>=1195&&pubs>2,pubs>=2||st.storyPubsPeak<2],
      10:[stadiumCount(st,"p2")<=149,stadiumCount(st,"p1")>99],
      11:[!!(st.cup&&unitById(st,st.cup.holder)&&unitById(st,st.cup.holder).owner==="p1"),
          !!(st.cup&&unitById(st,st.cup.holder)&&unitById(st,st.cup.holder).owner==="p1"&&unitById(st,st.cup.holder).x<240&&unitById(st,st.cup.holder).y<180)],
    }[ph]||[];
    const texts=(STORY_TEXT[ph]&&STORY_TEXT[ph].objectives)||[];
    return texts.map((text,i)=>({text,done:!!done[i]}));
  }
  function storyProgress(st) {
    const obj = st.map.objective || {};
    const mine = st.units.filter(areaCounted);
    if (obj.type === "area") {
      const area = storyProgressArea(st, obj);
      return { cur: area.cur, target: area.target, checklist: storyChecklist(st),
               text: "Torcida na área-objetivo: " + area.cur + "/" + area.target +
               holdingNote(area) +
               (obj.train_timer && !st._trainArrived
                 ? " · trem em " + Math.max(0, Math.ceil(obj.train_timer - st.time)) + "s" : "") };
    }
    if (obj.type === "trash") {
      const cur = st.storyBroken.p1 || 0;
      return { cur, target: obj.target,
               checklist: storyChecklist(st), text: "Prédios quebrados: " + cur + "/" + obj.target };
    }
    if (obj.type === "pubs") {
      const cur = st.pubs.filter(p => p.owner === "p1").length;
      const left = obj.time_limit
        ? " · tempo " + Math.max(0, Math.ceil(obj.time_limit - st.time)) + "s" : "";
      return { cur, target: obj.target,
               checklist: storyChecklist(st), text: "Pubs dominados: " + cur + "/" + obj.target + left };
    }
    if (obj.type === "bus" || obj.type === "busarea") {
      const bus = st.buses[0];
      const left = obj.time_limit
        ? Math.max(0, Math.ceil(obj.time_limit - st.time)) : 0;
      const area = obj.type === "busarea" ? storyProgressArea(st, obj) : null;
      return { cur: bus ? Math.ceil(bus.hp) : 0, target: 600, checklist: storyChecklist(st),
               text: (obj.type === "busarea"
                   ? "Vans-prisão: presos " +
                     st.vans.reduce((n, v) => n + vanPrisoners(st, v.idx).length, 0) +
                     " · vida " + st.vans.map(v => Math.max(0, Math.ceil(v.hp))).join("/")
                   : "Ônibus: vida " + (bus ? Math.ceil(bus.hp) : 0)) +
                 " · timer " + left + "s" +
                 (obj.type === "busarea" ? "" : " · proteja o ônibus") +
                 (area ? " · torcida na área " + area.cur + "/" + area.target +
                         holdingNote(area) : "") };
    }
    if (obj.type === "eliminate") {
      const left = aliveHardcore(st, "p2");
      return { cur: left, target: 0, checklist: storyChecklist(st),
               text: "Hardcore rivais vivos: " + left };
    }
    const ph=phaseOf(st), q=paramsOf(st,"p1");
    const base={checklist:storyChecklist(st)};
    if(ph===4){const sc=totalScore(st,playerById(st,"p1"));return {...base,cur:sc,target:4000000,text:"Score: "+sc+" / 4000000 + alvos"};}
    if(ph===5)return {...base,cur:lootCount(q),target:5,text:"Prédios tomados: "+lootCount(q)+"/5 · lojas "+q.lootShop+"/16"};
    if(ph===6)return {...base,cur:stadiumCount(st,"p1"),target:20,text:"Estádio: "+stadiumCount(st,"p1")+"/20 · pubs saqueados "+q.lootPub+"/2"};
    if(ph===10)return {...base,cur:stadiumCount(st,"p1"),target:100,text:"Estádio: "+stadiumCount(st,"p1")+"/100 · rival "+stadiumCount(st,"p2")+"/150"};
    if(ph===7)return {...base,cur:st._bankLoot?1:0,target:1,text:st._bankLoot?"Loot entregue: leve os líderes à área":"Banco: contrate suit, entre no banco/hotel e entregue no bordel"};
    if(ph===11){const h=st.cup&&unitById(st,st.cup.holder);return {...base,cur:h&&h.owner==="p1"?1:0,target:1,text:h?("Taça com "+h.owner):"Taça livre"};}
    if(ph===2)return {...base,cur:storyProgressArea(st,obj).cur,target:storyProgressArea(st,obj).target,text:"Fuga: torcida na área "+storyProgressArea(st,obj).cur+"/"+storyProgressArea(st,obj).target+(st._busArrived?" · ônibus chegou":" · ônibus em "+Math.max(0,Math.ceil(618-st.time))+"s")};
    return {...base,cur:0,target:0,text:""};
  }
  function storyStep(st) {
    if (!st.story || st.over) return false;
    const obj = st.map.objective || {};
    const leadersAlive = st.units.filter(u =>
      u.owner === "p1" && u.kind === "leader" && !u.dead).length;
    // líderes já registrados (param 15, nunca decrementa): conta
    // todos os líderes p1 que existem/existiram na fase, mortos
    // inclusive — é o "total" dos gatilhos da fase 1
    const leadersTotal = st.units.filter(u =>
      u.owner === "p1" && u.kind === "leader").length;
    const prog = storyProgress(st);
    let win = false, lose = false;
    const ph0=phaseOf(st);
    const spawnGroup=(owner,kinds,sp,group)=>{kinds.forEach((kind,i)=>{const c=st.nav.snap(sp.x+(i%5-2)*24,sp.y+Math.floor(i/5)*14);st.addUnit(owner,kind,c[0]*CW+CW/2,c[1]*CH+CH/2,group||0);});};
    if(ph0===1){
      if(!st._chantAt&&st.units.some(u=>u.owner==="p1"&&(u.state==="chant"||(u.order&&u.order.t==="chant"))))st._chantAt=st.time;
      const base=st._chantAt||0;
      if(!st._trainArrived&&st.time>=base+239){st._trainArrived=true;spawnGroup("p1",["bulch","bulch","biker","biker","raver","raver","rat","rat","supporter","supporter","supporter","supporter","supporter","supporter"],st.map.spawns[0],9);st.events.push({t:"train",x:st.map.spawns[0].x,y:st.map.spawns[0].y,by:"p1"});}
      if(!st._rivalTrain&&st.time>=base+359){st._rivalTrain=true;spawnGroup("p2",["leader","leader","bulch","bulch","bulch","bulch","biker","biker","biker","biker","hool","hool","hool","hool","rat","rat","rat","rat","rat","rat","raver","raver","raver","raver","raver"],st.map.spawns[1]||st.map.spawns[0],9);st.events.push({t:"train",x:(st.map.spawns[1]||st.map.spawns[0]).x,y:(st.map.spawns[1]||st.map.spawns[0]).y,by:"p2"});}
    }
    if(ph0===2&&!st._busArrived&&st.time>=618){st._busArrived=true;st.events.push({t:"bus",x:st.map.objective.center?st.map.objective.center[0]:0,y:st.map.objective.center?st.map.objective.center[1]:0,by:"p1"});}
    // Tram CONFIRMADO (pesquisa mecanicas 2.2): tempos em frames
    // (5100fr=423s, 4600fr=382s; antes comparava segundos e nunca
    // chegava), composicao exata com Leader, rival fase6 t4000fr
    // repete 1000fr 3x, vazio t7500fr so visual. Spawn no stop
    // (adaptacao: veiculo Vehicle023-tram ja e' prop do mapa).
    if(ph0===6){
      if(!st._tramDone&&st.time>=5100*0.083){st._tramDone=true;spawnGroup("p1",["leader","supporter","supporter","supporter","supporter","supporter","supporter","supporter","supporter","raver","rat","biker","bulch","hool","raver","rat"],{x:37*20,y:39*10},9);st.events.push({t:"tram",x:37*20,y:39*10,by:"p1"});}
      st._tramRival=st._tramRival||0;
      while(st._tramRival<3&&st.time>=(4000+st._tramRival*1000)*0.083){spawnGroup("p2",["bulch","bulch","biker","supporter","raver","rat","hool","raver","rat","hool","supporter","supporter","supporter"],{x:40*20,y:30*10},9);st.events.push({t:"tram",x:40*20,y:30*10,by:"p2"});st._tramRival++;}
      if(!st._tramEmpty&&st.time>=7500*0.083){st._tramEmpty=true;st.events.push({t:"tram",x:37*20,y:39*10,by:"p1"});}
    }
    if(ph0===10&&!st._tramDone&&st.time>=4600*0.083){st._tramDone=true;spawnGroup("p1",["leader","bulch","biker","raver","rat","hool","raver","rat","biker","supporter","supporter","supporter","supporter","supporter","supporter","supporter","supporter","supporter"],{x:150*20,y:100*10},9);st.events.push({t:"tram",x:150*20,y:100*10,by:"p1"});}
    if(ph0===8&&!st._mantaReinf&&aliveHardcore(st,"p2")<4){st._mantaReinf=true;spawnGroup("p2",["leader","bulch","biker","hool","raver","rat","raver","leader","bulch","bulch","biker","raver","hool","rat"],st.map.spawns[1]||st.map.spawns[0],9);}
    if(ph0===9){const waves=[[1800,16],[3600,17],[5400,21],[7200,10],[9000,20]];st._waves=st._waves||0;while(st._waves<waves.length&&st.time>=waves[st._waves][0]){spawnGroup("p2",Array.from({length:waves[st._waves][1]},(_,i)=>["hool","rat","raver","biker","bulch"][i%5]),st.map.spawns[1]||st.map.spawns[0],9);st._waves++;}}
    if(ph0===11&&!st.cup){const c=st.nav.snap(st.map.map_px[0]/2,st.map.map_px[1]/2);st.cup={x:c[0]*CW+CW/2,y:c[1]*CH+CH/2,holder:null};}
    if(ph0===7){
      // Banco/ticketman CONFIRMADO (pesquisa mecanicas 1.4): loot e'
      // flag no portador, nao dinheiro. Suit entra no banco 309 ->
      // portador + Riot x50; caixa zerado arma entrega; Suit dentro
      // do bordel 716 -> 2160fr -> ticketman anda de (200,182) ao
      // bordel; ticketman no retangulo arma lideres; lider dentro do
      // bordel vira portador; 2 lideres no setor 10 = vitoria.
      const bankProp=st.map.props.find(x=>x.id===309);
      const sex=st.shops.find(x=>x.propId===716)||st.shops.find(x=>x.kind==="sex");
      const suit=st.units.find(u=>u.owner==="p1"&&u.kind==="suit"&&!u.dead);
      if(suit&&bankProp&&!st._bankCarrier&&dist2(suit.x,suit.y,bankProp.ax,bankProp.ay)<110){
        st._bankCarrier=suit.id; st._bankMoneyZero=true;
        st.events.push({t:"bank",x:bankProp.ax,y:bankProp.ay,by:"p1"});
        // escalacao confirmada Riot x50 (2x25); spawn perto do banco
        for(let i=0;i<50;i++){const c=st.nav.snap(bankProp.ax+(i%10-5)*26,bankProp.ay+60+Math.floor(i/10)*16);
          const r=st.addUnit("police","riot",c[0]*CW+CW/2,c[1]*CH+CH/2,0); r.home=[r.x,r.y];}
      }
      const carrier=st._bankCarrier?unitById(st,st._bankCarrier):null;
      if(carrier&&carrier.dead)lose=true;
      if(carrier&&!carrier.dead&&carrier.y>25*10&&!st._bankPolice4){st._bankPolice4=true;
        for(let i=0;i<4;i++){const c=st.nav.snap(carrier.x+(i-2)*30,carrier.y+40);
          const r=st.addUnit("police","police",c[0]*CW+CW/2,c[1]*CH+CH/2,0);r.home=[r.x,r.y];}}
      if(carrier&&sex&&!st._bankSuitIn&&carrier.insideService===sex.idx)st._bankSuitIn=st.time;
      if(st._bankSuitIn&&!st._ticketman&&st.time>=st._bankSuitIn+2160*0.083){
        st._ticketman=true;
        const c=st.nav.snap(200*20,182*10);
        const tm=st.addUnit("innocent","suit",c[0]*CW+CW/2,c[1]*CH+CH/2,0);
        tm.ticketman=true; st._ticketmanId=tm.id; st._bankCarrier=tm.id;
        if(sex)tm.order={t:"move",x:sex.x,y:sex.y,run:false};
        st.events.push({t:"ticketman",x:tm.x,y:tm.y,by:"p1"});
        // rival ataca o bordel apos 720fr (Destroy 0,50)
        st._bankRivalAt=st.time+720*0.083;
      }
      if(st._bankRivalAt&&!st._bankRival&&st.time>=st._bankRivalAt){st._bankRival=true;
        if(sex)for(let i=0;i<12;i++){const c=st.nav.snap(sex.x+(i%6-3)*30,sex.y+90+Math.floor(i/6)*18);
          const r=st.addUnit("p2",["hool","rat","raver","biker","bulch"][i%5],c[0]*CW+CW/2,c[1]*CH+CH/2,9);
          r.order={t:"thrash",shop:sex.idx,pub:false,slot:i,run:true};}}
      const tm=st._ticketmanId?unitById(st,st._ticketmanId):null;
      if(tm&&tm.dead&&!st._bankLoot)lose=true;
      if(tm&&!tm.dead&&sex&&!st._ticketArrived&&tm.x>192*20&&tm.y>162*10&&tm.y<166*10)st._ticketArrived=true;
      if(st._ticketArrived&&sex&&!st._bankLoot){
        const leaderIn=st.units.find(u=>u.owner==="p1"&&u.kind==="leader"&&!u.dead&&u.insideService===sex.idx);
        if(leaderIn){st._bankLoot=true;st._bankCarrier=leaderIn.id;}
      }
      if(sex&&sex.broken&&!st._bankLoot)lose=true;
    }
    if (false && obj.train_timer) {
      st._trainArrived = true;
      const sp = st.map.spawns[0];
      for (const kind of GROUP) {
        const c = st.nav.snap(sp.x + (st.rng() * 60 - 30), sp.y + st.rng() * 30);
        st.addUnit("p1", kind, c[0] * CW + CW / 2, c[1] * CH + CH / 2, 9);
      }
      st.events.push({ t: "train", x: sp.x, y: sp.y, by: "p1" });
    }
    if (obj.type === "bus" || obj.type === "busarea") {
      const bus = st.buses[0];
      // busarea (fase 1): as vans são prisão — quebrar para libertar
      // presos NÃO é derrota (Diego, 21 dez 2026); só o tipo "bus"
      // puro perde com o ônibus destruído
      if (!bus || (obj.type === "bus" && bus.hp <= 0)) lose = true;
      else {
        // Diego (0.8.1, print fase 1): os dois furgões/ônibus HLTMEBus
        // (#63 1670,525 e #64 1570,535) ficam PARADOS lado a lado no
        // quadrado de colisão original (células KM bloqueadas) — não
        // andam sozinhos. Era bug nosso: o bus[0] dirigia até o centro
        // da área-objetivo desde o início. Rivais perto ainda batem
        // nele (proteger continua), mas ele não se move.
        for (const e of st.units) {
          if (e.owner !== "p2" || e.dead || isInside(e)) continue;
          if (!bus.broken && dist2(e.x, e.y, bus.x, bus.y) <= 95) {
            bus.hp -= 1.6 * 0.05 * 4;
            if (bus.hp <= 0) damageVan(st, "p2", e.kind, bus, 0, null);
          }
        }
        if (obj.type === "busarea") {
          const area = storyProgressArea(st, obj);
          win = area.target > 0 && area.cur >= area.target;
        } else win = true;
        /* SEM timer na fase 1 (Diego 23:32, derrota fantasma):
           o time_limit 420 do objetivo era nosso, não gatilho da
           fase — ele perdia aos 7 min sem saber por quê. Derrota
           na fase 1 é só líderes desmaiados/mortos (regra dele) ou
           todos presos. Área 0/32 e rival na área não derrotam. */
      }
    }
    if (obj.type === "area")
      win = prog.target > 0 && prog.cur >= prog.target;
    else if (obj.type === "trash" || obj.type === "pubs")
      win = prog.cur >= prog.target;
    else if (obj.type === "eliminate")
      win = prog.cur === 0;
    if (obj.type === "pubs") {
      st.storyPubsPeak = Math.max(st.storyPubsPeak || 0, prog.cur);
      if (st.storyPubsPeak >= 2 && prog.cur < 2) lose = true; // gatilho 20
      if (obj.time_limit && st.time > obj.time_limit) lose = true;
    }
    /* Derrota por líderes por fase (0.8.10, auditoria §2.1;
       param_investigation: param 15=total, 16=vivos; líder preso
       na van conta vivo/resgatável, pois só `dead` tira da conta):
       fases 3/5/7: vivos<2 (perder 1 de 2 já perde); fase 4:
       vivos<3 (perder 1 de 3 perde); fase 1: total==2 e vivos<1
       (gatilho 6; antes do trem, total==1, o gatilho 5 original é
       inalcançável — mantemos vivos==0 como derrota também aí,
       senão perder o único líder antes do trem não perderia nada:
       adaptação declarada, igual ao SP aprovado por Diego).
       Outras fases (2/6/8/9/10/11): sem gatilho de líderes
       decifrado p/ o jogador — mantém a regra atual vivos==0.
       Não se aplica ao MP (storyStep só roda na História). */
    const phaseNum = phaseOf(st);
    const q1=paramsOf(st,"p1");
    if(phaseNum===4){const sc=totalScore(st,playerById(st,"p1"));const pubsOk=[10,266].every(id=>{const x=st.pubs.find(y=>y.propId===id);return x&&x.owner==="p1";});const all=[...st.shops,...st.weaponShops,...st.pubs];const targetsOk=[300,80,42,204].every(id=>{const x=all.find(y=>y.propId===id);return x&&x.broken;});win=sc>3999999&&pubsOk&&targetsOk;}
    if(phaseNum===5){win=lootCount(q1)>4&&q1.lootShop>15;}
    if(phaseNum===6){win=q1.lootPub>1&&st.time>=624&&stadiumCount(st,"p1")>19;}
    if(phaseNum===7){const area=storyProgressArea(st,obj);win=!!st._bankLoot&&area.target>0&&area.cur>=area.target;}
    if(phaseNum===8){win=!!st._mantaReinf&&aliveHardcore(st,"p2")<1;}
    if(phaseNum===9){const pubs=st.pubs.filter(x=>x.owner==="p1").length;win=pubs>2&&st.time>=1195;if(st.time>1196)lose=true;}
    if(phaseNum===10){win=stadiumCount(st,"p1")>99;if(stadiumCount(st,"p2")>149)lose=true;}
    if(phaseNum===11){const h=st.cup&&unitById(st,st.cup.holder);win=!!h&&h.owner==="p1"&&h.x<240&&h.y<180;}
    if(phaseNum===2){const area=storyProgressArea(st,obj);win=area.target>0&&area.cur>=area.target;}
    // fase 1 (Diego 23:32): rival só vence desmaiando TODOS os
    // líderes — líder desmaiado/preso/morto não está de pé
    const leadersStanding = st.units.filter(u => u.owner === "p1" &&
      u.kind === "leader" && !u.dead && !(u.down > 0)).length;
    // líder preso na van não derrota: dá p/ resgatar (só todos
    // presos, sem ninguém livre, é game over — regra anterior)
    const leaderLose =
      (phaseNum === 3 || phaseNum === 5 || phaseNum === 7) ? leadersAlive < 2
      : phaseNum === 4 ? leadersAlive < 3
      : phaseNum === 1 ? (leadersTotal > 0 && leadersStanding === 0)
      : leadersAlive === 0;
    if (leaderLose) { lose = true; st.overReason = "leaders"; }
    else if (aliveHardcore(st, "p1") === 0) {
      lose = true; st.overReason = st.overReason || "eliminated";
    }
    if (lose && !st.overReason) st.overReason = "objective";
    // todos presos e ninguém livre p/ resgatar: game over (Diego)
    if (!win && allArrested(st, "p1")) {
      lose = true; st.overReason = "allArrested";
    }
    if (win || lose) {
      st.over = true;
      /* 0.8.7 refeita (Diego): "a equipe CPU só tem a condição de vitória
         se destruir todas as unidades do jogador" e "eles não
         vencem ao pisar na area de vitória". Área-objetivo só
         conta torcida do jogador (storyProgressArea, dono p1) —
         rival pisando nela não vence nada. Derrota da fase por
         outro gatilho (tempo, líderes, todos presos) continua
         fase perdida, mas NÃO é vitória da CPU: winner só é p2
         com todas as unidades do jogador destruídas. */
      // supporter vivo não impede: não conta como unidade (Diego
      // 22 dez 2026 00:05, só NPC de suporte)
      const allPlayerDestroyed =
        st.units.some(u => u.owner === "p1" && u.kind !== "supporter") &&
        !st.units.some(u => u.owner === "p1" && !u.dead &&
          u.kind !== "supporter");
      st.winner = win ? "p1" : (allPlayerDestroyed ? "p2" : null);
      st.events.push({ t: "win", player: st.winner, story: true,
                       reason: st.overReason || null });
      return true;
    }
    return false;
  }

  /* Tick psíquico 1x/s escalonado por id (0.7.8 Beer + 0.8.3 IA
     original, ordem do Logix): decaimento/Beer -> percepção
     (Carefulness/Fear) -> contágio de Anger -> checks fuga/ataque
     espontâneo por motivação -> canto/queda de bêbado.
     Motivação da ordem atual: plano espontâneo guarda a sua;
     ordem do jogador/CPU vale Loyalty (0,75 no início); sem ordem
     vale 0. Plano novo entra se motivação >= atual (confirmado). */
  function perceivedPower(u) {
    // poder confirmado (slot +0x100): HealthDamage+ConsDamage da
    // arma atual (grade>0) ou do golpe base, × Hp (fração)
    const w = weaponOf(u.kind);
    const dmg = w && u.weapon >= 1
      ? w.dmg[u.weapon - 1] + (w.cons ? w.cons[u.weapon - 1] : 0)
      : (TYPES[u.kind] ? TYPES[u.kind].atk + TYPES[u.kind].cons : 0);
    return dmg / 100 * Math.max(0, u.hp) / 100;
  }
  /* 0.8.7 refeita (Diego: "o sistema de medo está fazendo as unidades
     inimigas se afastarem automaticamente"): causa era unidade sem
     ordem valer motivação 0 aqui — qualquer Fear>0 inseria fuga
     longa, renovada a cada tick, e o inimigo parado recuava
     sozinho sem parar. No original, unidade idle tem plano
     ambient/idle com motivação 0–0,25 (fear_anger §2) e a fuga só
     entra vencendo essa competição; medo baixo não move ninguém,
     pânico (motivação alta) continua fugindo. Sem ordem = 0,25. */
  const AMBIENT_MOTIVATION = 0.25;
  function currentMotivation(u) {
    if (!u.order) return AMBIENT_MOTIVATION;
    if (typeof u.order.motivation === "number") return u.order.motivation;
    return (u.loyalty ?? LOYALTY_START) / 100;
  }
  function insertPlan(st, u, order, motivation) {
    if (u.guardPost) return false; // 0.8.9: guarda não abandona o posto (medo/raiva)
    if (motivation < 0 || motivation < currentMotivation(u)) return false;
    // adaptação declarada: ordem comprometida (saque/compra/torre) e
    // Parar recente (holdT) não são sequestrados por plano espontâneo
    if (u.holdT > 0) return false;
    if (u.order && ["loot", "thrash", "weapon", "service", "pub",
      "brickShop", "turret", "turretHold", "chant", "rave"].includes(u.order.t) &&
        !u.order.spontaneous) return false;
    u.order = Object.assign({}, order, { motivation, spontaneous: true });
    u.path = []; u.repath = 0;
    return true;
  }
  function emotionTick(st, u) {
    u.fear = (u.fear || 0) * EMOTION_DECAY;
    u.anger = (u.anger || 0) * EMOTION_DECAY;
    u.beer = Math.max(0, (u.beer || 0) - BEER_DECAY);
    u.fear = Math.max(0, u.fear - BEER_FEAR_CUT * u.beer);
    u.anger = Math.min(1, u.anger + BEER_ANGER_GAIN * u.beer);
    u.cons = Math.max(0, (u.cons ?? 100) *
      (1 - BEER_CONS_DRAIN * u.beer));
    /* Passiva de stamina + dope (0.8.10, ordem do tick original
       0x1000d2a0–0x1000d376): Stamina += 0,01×F×(1−Stamina) +
       0,2×Dope (teto 1; aqui pontos 0..100); Dope −= 0,001
       (piso 0); Dope ≥ 1,15 mata (overdose). Roda p/ toda unidade
       viva, inclusive dentro de estabelecimento/preso — o tick
       original não pula por contenção (adaptação: desmaiado idem). */
    if (!u.dead) {
      const F = (TYPES[u.kind] && TYPES[u.kind].stam) || 1;
      const stam01 = (u.stam ?? 100) / 100;
      u.stam = clamp((stam01 + 0.01 * F * (1 - stam01) +
        0.2 * (u.dope || 0)) * 100, 0, 100);
      u.dope = Math.max(0, (u.dope || 0) - DOPE_DECAY);
      if ((u.dope || 0) >= DOPE_OVERDOSE) {
        dropCup(st, u, "overdose");
        u.hp = 0; u.dead = true; u.state = "dead"; u.down = 0; u.unconscious = false; u.drunkDownT = 0;
        u.order = null; u.path = []; u.turret = null; u.run = false;
        st.events.push({ t: "overdose", x: u.x, y: u.y, by: u.owner,
          kind: u.kind, unit: u.id });
        return;
      }
    }
    if (u.dead || u.down > 0 || isInside(u) || u.turret !== null ||
        u.insideCar !== null && u.insideCar !== undefined ||
        u.insideVan !== null && u.insideVan !== undefined) return;
    // percebidos: unidades de pé fora de estabelecimento a <10 tiles
    const seen = [];
    for (const e of st.units) {
      if (e === u || e.dead || e.down > 0 || isInside(e)) continue;
      const dTiles = dist2(u.x, u.y, e.x, e.y) / TILE_PX;
      if (dTiles < 10) seen.push({ e, d: Math.max(dTiles, 0.1) });
    }
    const isPolice = u.owner === "police";
    if (isPolice) {
      // MEUnit/Police (confirmado): ameaça/amigos -> Fear; sem fuga
      let threat = 0, friends = 1;
      for (const { e, d } of seen) {
        if (e.owner === "police") friends++;
        else if (e.owner !== "innocent" && e.owner !== "shopowner")
          threat += perceivedPower(e) * (13 - d) / 13;
      }
      const target = Math.max(0, Math.min(1,
        1 - 1 / (1 + 4 * threat / friends)));
      u.fear = (u.fear || 0) + 0.4 * (target - (u.fear || 0));
      u.care = 0;
    } else {
      // percepção HL (confirmado): E inimigos, S aliados (começa no
      // próprio poder), F medo; polícia conta dobrado
      let E = 0, S = perceivedPower(u), F = 0, n = 0;
      for (const { e, d } of seen) {
        const r = perceivedPower(e) / d;
        if (e.owner === u.owner) { S += (1 - S) * r; continue; }
        if (u.owner === "innocent") {
          if (e.owner !== "innocent" && e.owner !== "police") {
            E += (1 - E) * r; F += 4 * r; n++;
          }
          continue;
        }
        if (e.owner === "innocent" || e.owner === "shopowner") continue;
        E += (1 - E) * r; F += 5 * (e.anger || 0) * r; n++;
        if (e.owner === "police") {
          E += 4 * (1 - E) * r; F += 2 * (e.anger || 0) * r; n++;
        }
      }
      u.care = Math.max(0, E - 0.5 * S);
      if (n > 0) u.fear = Math.min(1, Math.max(u.fear || 0, F / n));
      // contágio de Anger (hardcore+supporter, confirmado)
      if (beerPlanKind(u.kind)) {
        let wSum = 0, aSum = 0, Y = 0;
        for (const { e, d } of seen) {
          if (e.owner === u.owner && d < 8) {
            const w = 8 - d; wSum += w; aSum += (e.anger || 0) * w;
          } else if (e.owner !== u.owner && e.owner !== "innocent" &&
                     e.owner !== "shopowner") {
            Y += 0.1 * (e.anger || 0) * (0.8 - Y);
            if (e.owner === "police") Y += 0.5 * (0.8 - Y);
          }
        }
        const A = wSum > 0 ? aSum / wSum : 0;
        const goal = A + (1 - A) * Math.min(1,
          (ANGER_FACTOR[u.kind] || 1) * Y);
        u.anger = Math.max(0, Math.min(1,
          (u.anger || 0) + 0.2 * (goal - (u.anger || 0))));
      }
    }
    // checks de plano (polícia/riot e dono não têm; dono think stub)
    if (!isPolice && u.owner !== "shopowner") {
      // fuga: inimigo percebido mais perto <10 tiles
      let near = null, nd = 10;
      for (const { e, d } of seen) {
        if (e.owner === u.owner || e.owner === "innocent" ||
            e.owner === "shopowner") continue;
        if (u.owner === "innocent" && e.owner === "police") continue;
        if (d < nd) { nd = d; near = e; }
      }
      let fled = false;
      if (near && (u.fear || 0) > 0) {
        const mot = (11 - nd) * u.fear * 0.1;
        const run = mot > 0.5;
        if (u.owner === "innocent") {
          if (!u.inn) u.inn = { phase: "walk", t: 0, tx: null, ty: null, shop: null };
          if (mot > 0) {
            const dx = u.x - near.x, dy = (u.y - near.y) * 2;
            const dl = Math.hypot(dx, dy) || 1;
            u.inn.phase = "flee"; u.inn.t = 2.5; u.inn.run = run;
            u.inn.tx = u.x + dx / dl * 160;
            u.inn.ty = u.y + dy / dl * 80;
            u.path = []; fled = true;
            st.events.push({ t: "flee", x: u.x, y: u.y, by: u.owner,
              kind: u.kind, unit: u.id, motivation: Math.round(mot * 100) / 100 });
          }
        } else if (!(u.order && u.order.flee && mot <= 0.5)) {
          // 0.8.7 refeita: já fugindo, não renova o destino a cada tick (era
          // o recuo infinito); só pânico (mot>0,5, corre) reorienta.
          // Recuo curto: movimento do plano Flee original não foi
          // aberto (fear_anger §6) — distância é calibração nossa.
          const dx = u.x - near.x, dy = (u.y - near.y) * 2;
          const dl = Math.hypot(dx, dy) || 1;
          let dest = null;
          for (let k = 0; k < 8 && !dest; k++) {
            const a = Math.atan2(dy, dx) + k * Math.PI / 4 * (k % 2 ? 1 : -1);
            const fd = mot > 0.5 ? 140 : 80;
            const tx = u.x + Math.cos(a) * fd, ty = u.y + Math.sin(a) * fd / 2;
            if (st.nav.walkableAt(tx, ty)) dest = [tx, ty];
          }
          if (dest && insertPlan(st, u,
              { t: "move", x: dest[0], y: dest[1], run, flee: true }, mot)) {
            fled = true;
            st.events.push({ t: "flee", x: u.x, y: u.y, by: u.owner,
              kind: u.kind, unit: u.id, motivation: Math.round(mot * 100) / 100 });
          }
        }
      }
      // ataque espontâneo (hardcore+supporter)
      if (!fled && beerPlanKind(u.kind) && u.owner !== "innocent") {
        const curAttack = u.order && u.order.t === "attack";
        if (curAttack || (u.anger || 0) > (u.care || 0)) {
          let best = null, bp = 0, bd = 0;
          for (const { e, d } of seen) {
            if (e.owner === u.owner || e.owner === "innocent" ||
                e.owner === "shopowner") continue;
            const p = (10 - d) * 0.1;
            if (p > bp) { bp = p; best = e; bd = d; }
          }
          if (best) {
            const k = best.owner === "police" ? 2 : 1;
            const m = ((u.anger || 0) - k * (u.care || 0)) * bp;
            if (m > 0.6 || (m > 0.35 && m <= 0.6) ||
                (m > 0.2 && m <= 0.35 && (u.bricks || 0) > 0)) {
              if (insertPlan(st, u,
                  { t: "attack", target: best.id, run: m > 0.6 }, m))
                st.events.push({ t: "spontaneousAttack", x: u.x, y: u.y,
                  by: u.owner, kind: u.kind, unit: u.id, target: best.id,
                  motivation: Math.round(m * 100) / 100 });
            }
          } else if (u.lastAttackerId) {
            // agressor lembrado: motivação Anger-Care, corre se Anger>0,7
            const agg = unitById(st, u.lastAttackerId);
            if (agg && !agg.dead && !isInside(agg) &&
                agg.owner !== u.owner && agg.owner !== "innocent") {
              const m = (u.anger || 0) - (u.care || 0);
              if (insertPlan(st, u,
                  { t: "attack", target: agg.id, run: (u.anger || 0) > 0.7 }, m))
                st.events.push({ t: "spontaneousAttack", x: u.x, y: u.y,
                  by: u.owner, kind: u.kind, unit: u.id, target: agg.id,
                  motivation: Math.round(m * 100) / 100 });
            }
          }
        }
      }
    }
    // canto/queda de bêbado (0.7.8)
    if (u.guardPost) return; // 0.8.9: guarda fica no posto
    if (u.beer <= BEER_CHANT_MIN || !beerPlanKind(u.kind)) return;
    const r = st.rng();
    if (r < BEER_PLAN_CHANCE * u.beer) {
      if (u.order && u.order.t === "chant") return;
      u.order = { t: "chant", drunk: true }; u.state = "chant";
      u.path = []; u.run = false; u.drunkChantT = DRUNK_CHANT_S;
      st.events.push({ t: "drunkChant", x: u.x, y: u.y, by: u.owner,
        kind: u.kind, unit: u.id, beer: Math.round(u.beer * 100) / 100 });
    } else if (u.beer > BEER_FALL_MIN && r < 2 * BEER_PLAN_CHANCE * u.beer) {
      dropCup(st, u, "drunkFall");
      // PlanOut: tropeço curto (Fall por tipo + 4 Out), separado
      // do desmaio por consciência
      u.down = 1; u.drunkDownT = drunkFallSec(u.kind);
      u.beerDown = true; u.state = "down";
      u.order = null; u.path = []; u.run = false; u.drunkChantT = 0;
      st.events.push({ t: "drunkFall", x: u.x, y: u.y, by: u.owner,
        kind: u.kind, unit: u.id, beer: Math.round(u.beer * 100) / 100 });
    }
  }
  const beerPsychicTick = emotionTick; // compat (testes/exports 0.7.8)

  function step(st, dt) {
    if (st.over) return;
    st.tick++; st.time += dt;
    masterMindStep(st, dt);
    for (const p of st.players) {
      if (p.cpu && !p.eliminated) {
        p.cpuT -= dt;
        if (p.cpuT <= 0) { p.cpuT = 1.0; cpuThink(st, p); }
      }
    }
    // Anti-travamento (Diego 23:27): preso na colisão vai dando a
    // volta até achar caminho — janela de 2,5 s com deslocamento
    // <12 px força repath + ponto de desvio lateral (lado alterna);
    // CPU só larga a ordem após 4 voltas sem sair. Humano nunca
    // perde a ordem. Captura/canto/torre/briga parados são
    // legítimos e ficam de fora. Proteção da IA expira em 20 s.
    for (const u of st.units) {
      if (u.order && u.order.protect && u.order.until && st.time >= u.order.until) {
        u.order = null; u.path = []; u.repath = 0;
      }
      const moving = u.order && ["move", "attack", "loot", "thrash",
        "weapon", "turret", "enterCar", "attackVan", "brickShop",
        "breakIn"].includes(u.order.t);
      if (u.dead || u.down > 0 || isInside(u) || !moving ||
          u.state === "fight" || u.turret !== null) {
        u._stillT = 0; u._px = u.x; u._py = u.y; continue;
      }
      u._stillT = (u._stillT || 0) + dt;
      if (u._stillT >= 2.5) {
        const moved = Math.hypot(u.x - (u._px ?? u.x), (u.y - (u._py ?? u.y)) * 2);
        u._stillT = 0; u._px = u.x; u._py = u.y;
        if (moved < 12) {
          u.path = []; u.repath = 0;
          const dest = u._dest || [u.x + 60, u.y];
          const dp = detourPoint(st, u, dest[0], dest[1]);
          if (dp) u._detour = { x: dp[0], y: dp[1], until: st.time + 4 };
          const pl = playerById(st, u.owner);
          if (pl && pl.cpu && (u._unstuckN || 0) >= 4) {
            u.order = null; u._unstuckN = 0; u._detour = null;
          }
          st.events.push({ t: "unstuck", x: u.x, y: u.y, by: u.owner, kind: u.kind });
        } else u._unstuckN = 0;
      }
    }
    // Bot Defend (0.8.11): CPU/polícia revida e aliado perto protege;
    // humano nunca é controlado. Guarda de posto não sai.
    for (const u of st.units) {
      if (u.dead || u.down > 0 || isInside(u) || u.guardPost || u.kind === "supporter") continue;
      const pl = playerById(st, u.owner);
      if (!(u.owner === "police" || (pl && pl.cpu))) continue;
      if (u.order && !u.order.spontaneous && u.order.t !== "move") continue;
      let agg = null;
      if (u.lastAttackerId && st.time - (u.lastAttackAt || -99) < 20)
        agg = unitById(st, u.lastAttackerId);
      if (!agg) {
        for (const w of st.units) {
          if (w.owner !== u.owner || w === u || !w.lastAttackerId) continue;
          if (st.time - (w.lastAttackAt || -99) >= 20) continue;
          if (dist2(u.x, u.y, w.x, w.y) > 260) continue;
          agg = unitById(st, w.lastAttackerId); if (agg) break;
        }
      }
      if (agg && !agg.dead && !isInside(agg) && agg.owner !== u.owner &&
          agg.owner !== "innocent" && !(u.order && u.order.target === agg.id))
        u.order = { t: "attack", target: agg.id, run: true, protect: true, until: st.time + 20 };
    }
    // Supporter fiel (0.8.11): loyalty decai 0,0003/s (escala
    // 0..100: 0,03/s), deserta <0,01 virando neutro, segue o
    // líder mais perto do mesmo dono; canto do líder sobe loyalty.
    for (const u of st.units) {
      if (u.kind !== "supporter" || u.dead || isInside(u) || u.guardPost) continue;
      if (u.owner === "innocent") continue;
      u.loyalty = Math.max(0, (u.loyalty ?? LOYALTY_START) - 0.03 * dt);
      const leaderChanting = st.units.some(l =>
        l.kind === "leader" && l.owner === u.owner && !l.dead &&
        !isInside(l) && l.order && l.order.t === "chant" &&
        dist2(l.x, l.y, u.x, u.y) <= CHANT_RADIUS);
      if (leaderChanting)
        u.loyalty = Math.min(100, u.loyalty + CHANT_LOYALTY_RATE * dt);
      if (u.loyalty < 1) {
        st.events.push({ t: "desert", x: u.x, y: u.y, by: u.owner,
          kind: u.kind, unit: u.id });
        u.owner = "innocent"; u.order = null; u.path = [];
        u.inn = { phase: "walk", t: 0, tx: null, ty: null, shop: null };
        continue;
      }
      if (!u.order || u.order.follow) {
        let leader = null, bd = 1e9;
        for (const l of st.units) {
          if (l.kind !== "leader" || l.owner !== u.owner || l.dead || isInside(l)) continue;
          const d = dist2(l.x, l.y, u.x, u.y);
          if (d < bd) { bd = d; leader = l; }
        }
        /* Diego (22 dez 2026 00:00/00:05): supporter não é
           selecionável e NÃO conta como unidade na área de vitória
           (só NPC de suporte), mas o follow atrás do líder fica:
           com o líder dentro da área-objetivo ele segue até entrar
           também, acompanhando a torcida sem segurar a vitória. */
        const obj = st.story ? (st.map.objective || {}) : {};
        const cells = obj.cells && obj.cells.length
          ? (st._objCellSet || (st._objCellSet =
              new Set(obj.cells.map(c => c[0] + "," + c[1])))) : null;
        const mustJoin = !!(leader && cells && u.owner === "p1" &&
          inObjCells(cells, leader) && !inObjCells(cells, u));
        if (leader && (bd > 110 || mustJoin))
          u.order = { t: "move", x: leader.x, y: leader.y, run: bd > 260, follow: true };
        else if (u.order && u.order.follow) u.order = null;
      }
    }
    // tick psíquico do Beer (0.7.8): 1×/s por unidade, escalonado por
    // id como no original ((frame+índice)%12); RNG é o da simulação
    // (semeado), então canto/queda são determinísticos no MP.
    for (const u of st.units) {
      if (u.drunkChantT > 0) {
        u.drunkChantT -= dt;
        if (u.drunkChantT <= 0 && u.order && u.order.drunk) {
          u.order = null; if (u.state === "chant") u.state = "idle";
        }
      }
      if (u.dead) continue;
      u.psychicT = (u.psychicT || 0) + dt;
      while (u.psychicT >= 1) { u.psychicT -= 1; beerPsychicTick(st, u); }
    }
    for (const u of st.units) stepUnit(st, u, dt);
    // container empurrável é obstáculo dinâmico (bug Diego 21 dez:
    // "o bulch fica bugado no container", gente dentro/sobreposta):
    // quem não é o empurrador único é expulso da elipse do sprite
    // para a borda andável mais próxima, sem travar preso dentro.
    for (const box of st.pushes) {
      for (const u of st.units) {
        if (u.dead || isInside(u) || u.insideCar !== null && u.insideCar !== undefined ||
            u.insideVan !== null && u.insideVan !== undefined) continue;
        if (u.order && u.order.t === "push" && u.order.push === box.idx) continue;
        const ex = (u.x - box.x) / 48, ey = (u.y - box.y) / 26;
        if (ex * ex + ey * ey >= 1) continue;
        let ang = Math.atan2(ey, ex);
        if (!isFinite(ang) || (ex === 0 && ey === 0)) ang = Math.PI / 2;
        for (let k = 0; k < 16; k++) {
          const a = ang + k * Math.PI / 8 * (k % 2 ? 1 : -1);
          const tx = box.x + Math.cos(a) * 52, ty = box.y + Math.sin(a) * 30;
          if (st.nav.walkableAt(tx, ty)) { u.x = tx; u.y = ty; break; }
        }
      }
    }
    // projéteis: tijolo/explosivo em arco, bala rápida e reta. Alvo que
    // entra num estabelecimento ou morre deixa de ser atingido.
    for (const pr of st.projectiles) {
      pr.t += dt;
      const target = unitById(st, pr.target);
      if (target && !target.dead && !isInside(target) && pr.type !== "explosive") {
        pr.tx = target.x; pr.ty = target.y - 26;
      }
      const k = Math.min(1, pr.t / pr.dur);
      pr.x = pr.sx + (pr.tx - pr.sx) * k;
      pr.y = pr.sy + (pr.ty - pr.sy) * k;
      pr.h = pr.type === "bullet" ? 0 : Math.sin(k * Math.PI) * 38;
      if (k >= 1) {
        pr.done = true;
        if (pr.type === "teargas") {
          st.gas.push({ x: pr.tx, y: pr.ty, r: pr.radius || GAS_RADIUS,
            until: st.time + GAS_CLOUD_S });
          st.events.push({ t: "teargas", x: pr.tx, y: pr.ty, by: pr.owner,
            kind: pr.kind, radius: pr.radius || GAS_RADIUS });
          // sem burst no impacto (arma 0/0); o propagador drena
          // Cons de quem ficar dentro (bloco abaixo)
        } else if (pr.type === "explosive") {
          // área CONFIRMADA: fogo amigo (não filtra dono, nem o
          // próprio atirador), queda 1−min(1,dist/raio)²; dentro
          // de estabelecimento não é atingido (contenção nossa)
          st.events.push({ t: "explosion", x: pr.tx, y: pr.ty, by: pr.owner,
            kind: pr.kind, radius: pr.radius });
          for (const e of st.units) {
            if (e.dead || isInside(e)) continue;
            const d = dist2(pr.tx, pr.ty, e.x, e.y);
            if (d <= pr.radius) {
              const fall = 1 - Math.pow(Math.min(1, d / pr.radius), 2);
              damageUnit(st, pr.owner, pr.kind, e, pr.dmg * fall,
                "explosionHit", pr.from, (pr.cons || 0) * fall);
            }
          }
        } else if (pr.targetShop !== undefined && pr.targetShop !== null) {
          // tijolo na loja: danifica o prédio, sem entrar nem saquear
          damageShop(st, pr.owner, pr.kind,
            pr.targetPub ? st.pubs[pr.targetShop]
            : pr.targetWeapon ? st.weaponShops[pr.targetShop]
                            : st.shops[pr.targetShop], pr.dmg);
        } else if (target && !target.dead && !isInside(target)) {
          damageUnit(st, pr.owner, pr.kind, target, pr.dmg,
            pr.type === "bullet" ? "gunHit" : "brickHit", pr.from,
            pr.cons || 0);
        }
      }
    }
    st.projectiles = st.projectiles.filter(pr => !pr.done);
    // nuvens de gás (0.8.10 rodada 2, CONFIRMADO propagador):
    // dentro da nuvem Cons -= 0,02×(1−Dope) por frame de lógica
    // (2 pontos/frame), sem dano de Hp; polícia/riot (dono 3)
    // imune — dono de loja/inocente NÃO são imunes no original.
    // Dispersão (sair da nuvem, correndo) coexiste como reação;
    // destino é calibração nossa. Cons <=5 derruba (knockOut).
    st.gas = st.gas.filter(g => st.time < g.until);
    for (const g of st.gas) {
      for (const e of st.units) {
        if (e.owner === "police" || e.dead || isInside(e)) continue;
        if (dist2(g.x, g.y, e.x, e.y) > g.r) continue;
        e.cons = Math.max(0, (e.cons ?? 100) -
          GAS_CONS_DRAIN_PER_S * dt * (1 - (e.dope || 0)));
        if (e.down > 0) continue;
        if ((e.cons ?? 100) <= CONS_DOWN_AT) {
          knockOut(st, e, null, "riot"); // polícia prende ao chegar perto
          continue;
        }
        if (e.order && e.order.gasFlee) continue; // já saindo
        let dx = e.x - g.x, dy = (e.y - g.y) * 2;
        const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        let dest = null;
        for (const rot of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
          const a = Math.atan2(dy, dx) + rot;
          const tx = g.x + Math.cos(a) * (g.r + 110);
          const ty = g.y + Math.sin(a) * (g.r + 110) / 2;
          if (st.nav.walkableAt(tx, ty)) { dest = [tx, ty]; break; }
        }
        if (!dest) dest = [g.x + dx * (g.r + 110), g.y + dy * (g.r + 110) / 2];
        e.order = { t: "move", x: dest[0], y: dest[1], run: true, gasFlee: true };
        e.path = []; e.repath = 0; leaveTurret(st, e);
        st.events.push({ t: "gasFlee", x: e.x, y: e.y, by: e.owner, kind: e.kind });
      }
    }
    // Reparo máquina de estados fiel (0.8.11): intacto regenera
    // +0,0001/tick; quebrado +0,0005 até 3% e +0,0007 até 100%
    // (~120 s total), caixa volta a €1. Vale p/ quebrado sem saque.
    for (const shop of [...st.shops, ...st.weaponShops, ...st.pubs]) {
      const tick = dt * LOGIC_FPS_REAL;
      if (!shop.broken) {
        if (shop.hp < shop.maxHp)
          shop.hp = Math.min(shop.maxHp, shop.hp + 0.01 * tick);
        if (shop.hp >= shop.maxHp * 0.95 && shop.state !== "intact")
          shop.state = "intact";
        continue;
      }
      if (!Number.isFinite(shop.hp)) shop.hp = 0;
      // Diego (21:47): depois de roubar e reformar, o bar tem que
      // voltar a funcionar. Quem ficou dentro sem estar saqueando
      // (ou morto lá dentro) não pode segurar o reparo para sempre:
      // bar quebrado expulsa quem não está no saque.
      if (shop.kind === "pub") {
        for (const u of st.units) {
          if (u.insidePub !== shop.idx) continue;
          if (u.dead) { u.insidePub = null; u.lootingPub = false; }
          else if (!u.lootingPub) { exitPub(st, u); u.order = null; u.state = "idle"; }
        }
      }
      const insideHere = shop.kind === "pub" ? insidePubUnits(st, shop.idx)
        : shop.isWeapon ? insideLootWeaponUnits(st, shop.idx)
        : insideUnits(st, shop.idx);
      if (insideHere.length) continue;
      shop.state = shop.hp < shop.maxHp * 0.03 ? "trashed" : "repairing";
      shop.hp += (shop.hp < shop.maxHp * 0.03 ? 0.05 : 0.07) * tick;
      shop.repairT = Math.max(0, (shop.maxHp - shop.hp) / (0.07 * LOGIC_FPS_REAL));
      if (shop.hp >= shop.maxHp) {
        shop.state = "intact"; shop.broken = false; shop.hp = shop.maxHp;
        // pub quebrado sem "roubar": caixa continua lá depois do
        // reparo (Diego 21:30); roubado/esvaziado volta a €1.
        if (!(shop.kind === "pub" && (shop.money || 0) > 1)) {
          // reparo volta a 50% do caixa inicial daquele predio
          // (calibracao da regra de Diego; original voltava ao config)
          const back = Math.max(1, Math.round((shop.money0 || 2) / 2));
          shop.loot = back; shop.money = back; shop.totalLoot = back;
        } else {
          shop.loot = Math.floor(shop.money);
          shop.totalLoot = Math.max(shop.totalLoot || 1, shop.loot);
        }
        shop.ownerAlert = false; shop.ownerUnit = null; shop.occupant = null;
        shop.repairT = 0;
        if (shop.kind === "pub") {
          // reformado = neutro e utilizável de novo: entrar converte,
          // recrutar e roubar outra vez (Diego 21:47)
          shop.owner = null; shop.cap = 0; shop.capBy = null;
          shop.recruitAt = 0;
        }
        if (shop.upgraded) shop.upgraded.clear();
        st.events.push({ t: "repaired", x: shop.x, y: shop.y, shop: shop.idx, weapon: !!shop.isWeapon });
      }
    }
    // pubs: renda + captura (sem acesso = cenário, nunca domina/rende)
    // 0.8.10: renda de pub é só do setup MP (TriggerMoneyMakinPub);
    // na História não existe. Solo contra CPU no Briga MP é setup
    // MP (st.story=false) e mantém a renda.
    for (const pub of st.pubs) {
      if (!pub.access) continue;
      // reposição do estoque por tipo, cap 10 (mecanismo
      // confirmado; ritmo é palpite rotulado)
      if (pub.stock) {
        pub.stockT = (pub.stockT ?? PUB_STOCK_RESTOCK_S) - dt;
        if (pub.stockT <= 0) {
          pub.stockT = PUB_STOCK_RESTOCK_S;
          for (const k of PUB_STOCK_KINDS)
            if ((pub.stock[k] || 0) < PUB_STOCK_CAP) pub.stock[k] += 1;
        }
      }
      if (pub.owner && !st.story) {
        const owner = playerById(st, pub.owner);
        if (owner && !owner.eliminated) {
          owner.cash += PUB_INCOME * dt;
          if (owner.params) owner.params.scoreOffset -= PUB_INCOME * dt * SCORE.money;
        }
      }
      // sem captura por área: conversão só entrando (Diego)
    }
    // carros pilotados seguem o caminho; passageiros vão junto.
    // Desativado por enquanto (Diego 20:44): Manta é cenário parado.
    for (const car of st.cars) {
      if (!CAR_DRIVING_ENABLED) { car.dest = null; car.path = []; continue; }
      if (!car.dest || car.hp <= 0) continue;
      if (!car.path.length)
        car.path = st.nav.findPath(car.x, car.y, car.dest[0], car.dest[1]);
      if (!car.path.length) { car.dest = null; continue; }
      const [tx, ty] = car.path[0];
      const dx = tx - car.x, dy = ty - car.y, d = Math.hypot(dx, dy);
      const sp = CAR_SPEED * dt;
      car.dir = dirOf(dx, dy);
      if (d <= Math.max(sp, 2)) { car.x = tx; car.y = ty; car.path.shift(); }
      else { car.x += dx / d * sp; car.y += dy / d * sp; }
      if (!car.path.length && dist2(car.x, car.y, car.dest[0], car.dest[1]) <= 30)
        car.dest = null;
      for (const u of st.units)
        if (u.insideCar === car.idx) { u.x = car.x; u.y = car.y; }
    }
    // Hold The Cup: coleta, posse (1 ponto/s) e queda
    if (st.cup && !st.story) {
      const holder = st.cup.holder !== null ? unitById(st, st.cup.holder) : null;
      if (holder && (holder.dead || holder.down > 0 || isInside(holder) ||
          !playerById(st, holder.owner) || playerById(st, holder.owner).eliminated))
        dropCup(st, holder, "lost");
      else if (holder) {
        st.cup.x = holder.x; st.cup.y = holder.y;
        const pl = playerById(st, holder.owner);
        if (pl) pl.cupTime = (pl.cupTime || 0) + dt;
      } else {
        let best = null, bd = 1e18;
        for (const u of st.units) {
          if (u.dead || u.down > 0 || isInside(u) || !TYPES[u.kind].hardcore) continue;
          if (!playerById(st, u.owner)) continue;
          const d = dist2(u.x, u.y, st.cup.x, st.cup.y);
          if (d <= CUP_PICKUP_R && d < bd) { bd = d; best = u; }
        }
        if (best) {
          st.cup.holder = best.id;
          st.events.push({ t: "cupPickup", x: best.x, y: best.y, by: best.owner });
        }
      }
    }
    // trafego fase 8: anda inicio->destino no tempo travel (frames),
    // some 19fr no meio (WarpZ), recicla; apos StopTraffic (4400fr)
    // nao renasce, termina o trajeto e some.
    if (st.traffic && st.traffic.length) {
      const stopped = st.time >= 4400 * 0.083;
      for (const car of st.traffic) {
        if (car.done) { car.hidden = true; continue; }
        const dx = car.ex - car.x, dy = car.ey - car.y;
        const d = Math.hypot(dx, dy * 2);
        const total = Math.hypot(car.ex - car.sx, (car.ey - car.sy) * 2) || 1;
        const speed = total / (car.travel * 0.083);
        if (d <= Math.max(speed * dt, 4)) {
          if (stopped) { car.done = true; car.hidden = true; }
          else { car.x = car.sx; car.y = car.sy; }
          continue;
        }
        car.x += dx / d * speed * dt;
        car.y += dy / d * speed * dt / 2;
        const prog = 1 - d / total;
        car.hidden = prog > 0.5 && prog < 0.5 + 19 / car.travel;
      }
    }
    if (storyStep(st)) return;
    // eliminação / vitória Last Man Standing (hardcore vivos)
    let alivePlayers = 0, lastAlive = null;
    for (const p of st.players) {
      // supporter livre não conta como unidade livre (Diego
      // 22 dez 2026 00:05): todos os hardcore presos = eliminado
      // mesmo com supporter solto no mapa
      const free = st.units.some(u => u.owner === p.id && !u.dead &&
        u.kind !== "supporter" && u.insideVan === null);
      const n = free ? aliveHardcore(st, p.id) : 0;
      if (n === 0 && !p.eliminated) {
        p.eliminated = true;
        // motivo: todos presos sem ninguém livre p/ resgatar (Diego)
        p.eliminatedReason = allArrested(st, p.id) ? "allArrested" : null;
        st.events.push({ t: "eliminated", player: p.id,
                         reason: p.eliminatedReason });
        for (const pub of st.pubs) if (pub.owner === p.id) { pub.owner = null; pub.cap = 0; pub.capBy = null; }
        st.units.filter(u => u.owner === p.id && isInside(u))
          .forEach((u, i) => {
            if (u.insideShop !== null) exitShop(st, u, i);
            if (u.insideWeapon !== null) exitWeapon(st, u, i);
            if (u.insideLootWeapon !== null) exitLootWeapon(st, u, i);
            if (u.insidePub !== null) exitPub(st, u, i);
            if (u.insideService !== null && u.insideService !== undefined)
              exitService(st, u, i);
            if (u.insideCar !== null && u.insideCar !== undefined)
              u.insideCar = null;
            u.order = null; u.state = "idle";
          });
      }
      if (n > 0) { alivePlayers++; lastAlive = p; }
    }
    if (!st.story && st.players.length >= 2 &&
        ["strategic", "holdcup", "drinkit"].includes(st.config.mode)) {
      // manual: os três modos aceitam limite de score e de tempo;
      // métrica: pontos (strategic), segundos de taça (holdcup),
      // € gastos em cerveja (drinkit)
      const metric = pl => st.config.mode === "holdcup" ? Math.floor(pl.cupTime || 0)
        : st.config.mode === "drinkit" ? (pl.beerSpent || 0) : totalScore(st, pl);
      const ranked = [...st.players].sort((a, b) => metric(b) - metric(a));
      const hitLimit = st.config.scoreLimit > 0 && metric(ranked[0]) >= st.config.scoreLimit;
      const hitTime = st.config.timeLimit > 0 && st.time >= st.config.timeLimit;
      if (hitLimit || hitTime || alivePlayers <= 1) {
        st.over = true; st.winner = ranked[0].id;
        const loser = st.players.find(pl => pl.id !== st.winner &&
          pl.eliminatedReason === "allArrested");
        if (loser) st.overReason = "allArrested";
        st.events.push({ t: "win", player: st.winner, mode: st.config.mode,
                         reason: st.overReason || null });
      }
    } else if (!st.story && st.players.length >= 2 && alivePlayers <= 1) {
      st.over = true;
      st.winner = lastAlive ? lastAlive.id : null;
      const loser = st.players.find(pl => pl.id !== st.winner &&
        pl.eliminatedReason === "allArrested");
      if (loser) st.overReason = "allArrested";
      st.events.push({ t: "win", player: st.winner,
                       reason: st.overReason || null });
    }
  }

  function snapshot(st) {
    return {
      tick: st.tick, time: Math.round(st.time * 10) / 10,
      over: st.over, winner: st.winner, overReason: st.overReason || null,
      mode: st.config.mode || "lastman",
      cup: st.cup ? [Math.round(st.cup.x), Math.round(st.cup.y), st.cup.holder] : null,
      story: st.story ? Object.assign({ objective: st.map.objective || null },
        storyProgress(st)) : null,
      players: st.players.map(p => ({
        id: p.id, cash: Math.floor(p.cash), alive: aliveHardcore(st, p.id),
        eliminated: p.eliminated, eliminatedReason: p.eliminatedReason || null,
        connected: p.connected, cpu: p.cpu,
        frags: p.frags || 0, score: totalScore(st, p),
        cupTime: Math.floor(p.cupTime || 0), beerSpent: p.beerSpent || 0,
      })),
      units: st.units.map(u => [
        u.id, u.owner, u.kind, Math.round(u.x * 10) / 10, Math.round(u.y * 10) / 10,
        Math.ceil(u.hp), u.state, u.dir, Math.round(u.fr * 10) / 10, u.run ? 1 : 0, u.group,
        u.insideShop === null ? -1 : u.insideShop,
        u.turret === null ? -1 : u.turret,
        u.weapon, u.ammo,
        u.insideWeapon === null ? -1 : u.insideWeapon,
        u.insideLootWeapon === null || u.insideLootWeapon === undefined
          ? -1 : u.insideLootWeapon,
        u.insidePub === null || u.insidePub === undefined ? -1 : u.insidePub,
        Math.round((u.beer || 0) * 100) / 100,
        Math.round(u.loyalty ?? LOYALTY_START),
        u.bricks || 0,
        u.insideCar === null || u.insideCar === undefined ? -1 : u.insideCar,
        Math.ceil(u.cons ?? 100), Math.round(u.stam ?? 100), u.down > 0 ? 1 : 0,
        u.insideService === null || u.insideService === undefined ? -1 : u.insideService,
        u.pills || 0, Math.round((u.dope || 0) * 100), Math.ceil(u.charmT || 0), // campo 27: nível de dope ×100 (0.8.10; era segundos)
        u.insideVan === null || u.insideVan === undefined ? -1 : u.insideVan,
        st.cup && st.cup.holder === u.id ? 1 : 0,
        u.atkMove || "", // gesto do golpe p/ animação (P soco/K chute/F arma)
        Math.round((u.fear || 0) * 100) / 100,   // 0.7.8 emoções do Beer
        Math.round((u.anger || 0) * 100) / 100,
        Math.round((u.care || 0) * 100) / 100, // 0.8.3 Carefulness
      ]),
      bricks: st.bricks.map(b => turretOccupant(st, b.idx)),
      cars: st.cars.map(c => [Math.round(c.x), Math.round(c.y), c.dir,
        c.owner, Math.ceil(c.hp),
        st.units.filter(u => u.insideCar === c.idx && !u.dead).length]),
      pushes: st.pushes.map(b => [Math.round(b.x), Math.round(b.y)]),
      traffic: (st.traffic || []).map(c => [c.propId, Math.round(c.x), Math.round(c.y), c.hidden ? 1 : 0]),
      vans: st.vans.map(v => [Math.round(v.x), Math.round(v.y),
        Math.max(0, Math.ceil(v.hp)), v.maxHp, v.broken ? 1 : 0,
        vanPrisoners(st, v.idx).length, v.propId]),
      gas: st.gas.map(g => [Math.round(g.x), Math.round(g.y), g.r,
        Math.max(0, Math.round((g.until - st.time) * 10) / 10)]),
      buses: st.buses.map(b => [Math.round(b.x), Math.round(b.y), Math.ceil(b.hp)]),
      story: st.story ? { objective: st.map.objective,
                          progress: storyProgress(st) } : null,
      projectiles: st.projectiles.map(pr => [
        pr.id, pr.owner, Math.round(pr.x * 10) / 10, Math.round(pr.y * 10) / 10,
        Math.round(pr.h * 10) / 10, pr.target, pr.kind, pr.type || "brick",
        pr.radius || 0,
      ]),
      pubs: st.pubs.map(p => [p.owner, p.capBy, Math.round(p.cap * 100) / 100,
        p.access ? 1 : 0, Math.floor(p.money || 0), p.supporterBeer || 0,
        insidePubUnits(st, p.idx).length, PUB_CAPACITY,
        p.beerAmount || BEER_DEFAULT,
        // 0.8.8: hp/broken/state p/ o tileset quebrado do bar (p.S)
        Math.max(0, Math.ceil(p.hp)), p.broken ? 1 : 0, p.state || "intact",
        // 0.8.10: estoque por tipo (índice 12, objeto kind->n)
        p.stock ? Object.assign({}, p.stock) : null]),
      shops: st.shops.map(s => [Math.max(0, Math.ceil(s.hp)), s.broken ? 1 : 0,
        s.access ? s.loot : 0,
        s.occupant, insideUnits(st, s.idx).length, s.totalLoot,
        s.access ? 1 : 0, insideServiceUnits(st, s.idx).length,
        s.ownerAlert ? 1 : 0, s.state || "intact", Math.floor(s.money || 0)]),
      weaponShops: st.weaponShops.map(w => {
        const inside = insideWeaponUnits(st, w.idx);
        const owners = {};
        for (const u of inside) owners[u.owner] = (owners[u.owner] || 0) + 1;
        const ownerU = w.ownerUnit ? unitById(st, w.ownerUnit) : null;
        return [w.access ? 1 : 0, inside.length, owners,
          Math.max(0, Math.ceil(w.hp)), w.broken ? 1 : 0,
          w.access ? w.loot : 0, w.totalLoot, w.occupant,
          insideLootWeaponUnits(st, w.idx).length,
          ownerU && !ownerU.dead ? 1 : 0, w.ownerAlert ? 1 : 0,
          w.state || "intact", Math.floor(w.money || 0)];
      }),
      events: st.events.splice(0, st.events.length),
    };
  }

  const api = {
    TYPES, GROUP, STORY_TEXT, STORY_TEXT_EN, initialMoney, PUB_INCOME, PUB_CAPTURE_S, PUB_RADIUS, PUB_CAPACITY,
    PUB_STOCK_KINDS, PUB_STOCK_START, PUB_STOCK_CAP, PUB_STOCK_RESTOCK_S,
    BEER_DEFAULT, BEER_STEP, BEER_MAX, BEER_FACTOR,
    BEER_DECAY, BEER_FEAR_CUT, BEER_ANGER_GAIN, BEER_CONS_DRAIN,
    EMOTION_DECAY, BEER_CHANT_MIN, BEER_FALL_MIN, BEER_PLAN_CHANCE,
    DRUNK_CHANT_S, BEER_HARDCORE, beerPlanKind, beerPsychicTick, emotionTick,
    ANGER_FACTOR, FEAR_FACTOR, currentMotivation, insertPlan, perceivedPower,
    ATK_RANGE, LOGIC_FPS, MOVE_FRAMES, KICK_DMG,
    meleeMove, buildingMove, buildingGesture, moveDurationSec,
    MOVE_SPEED_MULT, NPC_SPEED_MULT, ALL_SPEED_MULT, POLICE_COUNT, LOGIC_FPS_REAL, MOVE_FRAMES_SPEED, unitSpeedPx, isNpcUnit, SHOP_LOOT, LOOT_TICK_S, LOOT_PER_TICK,
    TURRET_RADIUS, BRICK_ATTACK_RANGE_CELLS, TURRET_RANGE, TURRET_DMG, TURRET_CONS, TURRET_FLIGHT,
    turretPickupCool, turretThrowCool, brickThrowCool, attackerFactor, hurtAmounts, restoreUnit,
    BRICK_SHOP_DMG, BRICK_PILE_NEAR, BRICK_CAPACITY, BRICK_COLLECT_RADIUS,
    BUILDING_STATS, PILL_COST, DOPE_DOSE, DOPE_DECAY, DOPE_OVERDOSE, dopeFactor, addDope,
    RESTORE_COST, RESTORE_STAM, FLIRT_S, FLIRT_RANGE, FLIRT_MAX_TARGETS, flirtMaxTargets, CAR_DRIVING_ENABLED, CAR_CAPACITY, CAR_SPEED, CAR_HP, PUSH_SPEED,
    WEAPONS, AMMO_PER_BULLET, ammoReloadCost, WEAPON_RANGE, GUN_COOL, EXP_COOL, EXP_RADIUS_PX,
    OWNER_SHOT_DMG, OWNER_COOL, WEAPON_SHOP_HP, WEAPON_SHOP_LOOT, SHOP_HP, SHOP_ARMOR, WEAPON_SHOP_ARMOR, SHOP_HIT,
    PROTECT_RADIUS, PROTECT_REACT_S, CHANT_RADIUS, CHANT_LOYALTY_RATE, LOYALTY_START,
    CONS_DOWN_AT, CONS_WAKE_AT, CONS_REGEN_PER_FRAME, CONS_REGEN_PER_S,
    FALL_FRAMES, drunkFallSec, STAM_COST, stamCost,
    BUY_MIN, BUY_MAX, SPECIAL_SHARE, REPAIR_S, innocentCount,
    RIOT_COUNT, VAN_HP, VAN_CAPACITY,
    GAS_RANGE, GAS_RADIUS, GAS_CLOUD_S, GAS_COOL,
    GAS_CONS_DRAIN_PER_FRAME, GAS_CONS_DRAIN_PER_S,
    ALARM_RADIUS, ALARM_DELAY_S, ALARM_RESPONDERS, ALARM_MEMORY_S, ALARM_SUSPECT_R, POLICE_REACT_R, triggerShopAlarm,
    makeNav, createGame, applyCommand, step, snapshot, MM_TABLE, MM_TRIGGERS, masterMindStep, sectorOf, aliveHardcore, allArrested, dirOf, dist2, storyProgress,
    validateDebugLines, embeddedDebugLines, rasterizeDebugLine, applyDebugLines, debugWalkRows,
    collPolys, fenceSegs, pointInPoly, navBaseWalk,
    debugConnectivity, setDebugLines, DEBUG_MAX_LINES, DEBUG_MAX_POINTS,
    COLLISION_FORMAT, buildCollisionExport, parseCollisionImport,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HMP_SIM = api;
})(typeof window !== "undefined" ? window : globalThis);
