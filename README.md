# Torcidas RTS — variante multiplayer P2P LAN/Internet (engine_mp)

**Versão 0.8.13** — tarefas pendentes da auditoria do Logix
(Diego aprovou implementar na ordem de prioridade, 21 dez 2026;
rodada 1 em `~/workspace/proactivity/logix_audit/ANALISE.md` §2/§6.1,
rodada 2 em `~/workspace/proactivity/logix_dig_0810/ANALISE.md`),
local, sem upload (Diego sobe manualmente). Só correções de
número/regra já decifrado; regras de Diego intactas (chick só no
bordel, polícia/riot não compráveis e NPC não selecionável,
movimento a 0,5×, tela limpa, etc.).

## 0.8.13 refeita (22 dez 2026 20:43–20:44, jogadores online + carro cenário)
- Lista de nomes online à direita das mensagens do chat geral
  (Diego, print), com scroll próprio para ver os outros quando
  forem muitos. Mesma presença MQTT do contador 👥: um nome por
  aparelho (duas abas do mesmo navegador não duplicam), quem está
  vendo aparece primeiro com "(você)", entrada/saída/troca de
  nome atualizam ao vivo e presença expirada (35 s sem heartbeat)
  some da lista. Equipe no title do nome; horizontal e vertical
  respeitando a diagramação; PT/EN ("Jogadores online"/"Players
  online", "(você)"/"(you)"), nome próprio sem tradução.
- Automóvel desativado por enquanto (Diego 20:44): o Manta bronze
  vira cenário como os outros carros — sem selecionar para
  dirigir, entrar, radial entrar/sair, botão/tecla de sair,
  dirigir ou atropelar. Visual (inclusive sprite quebrado),
  colisão do mapa e dano/quebra do carro continuam. Trava única
  `CAR_DRIVING_ENABLED=false` no sim.js (interface lê a mesma),
  comandos enterCar/driveCar recusados na simulação; religar
  depois é trocar a trava, se ele pedir.

## 0.8.13 refeita (22 dez 2026 19:39–19:41, emotes HD + prévia + limite)
- Emotes em HD (Diego): os 18 desenhos refeitos como arte própria
  desenhada no build (build/emotes_hd.py), personagens do jogo em
  balão, 480x384 (4x a exibição de 120x96), traço limpo sem
  pixelado — os retratos originais eram pequenos demais para a
  exibição grande na tela/chat. Quadro usa a mesma arte reduzida;
  mesmos 18 ids.
- Prévia maior do emote (Diego): passar o mouse (ou focar) mostra
  o balão grande (240x192) com o nome antes de clicar; no vertical
  do smartphone, apertar/segurar mostra a prévia sem enviar, e
  toque/clique uma vez manda direto para a tela/chat.
- Limite de emote (Diego): 1 a cada 3 segundos por jogador, no
  envio e validado pelo anfitrião por remetente no MP, com aviso
  discreto ao tentar antes.

## 0.8.13 (22 dez 2026 19:34–19:35, aviso de entrada + música)
- Aviso de entrada no chat geral (Diego): quando alguém entra na
  página, linha discreta "👋 nome, torcedor membro da equipe,
  entrou" (EN: "a supporter/member of … joined"). A presença do
  contador passou a carregar nome do jogador + equipe do perfil.
  Uma vez por aparelho: quem já estava (presença retained/linha
  de base) não é novidade, heartbeat, 2ª aba do mesmo aparelho,
  aba própria e reconexão curta (60 s) não repetem, e rajada de
  entradas tem teto (6 avisos/10 s) para não inundar o chat.
- Na tela Torcida, o rótulo "Nome do time" virou "Nome da
  equipe" (EN: Team name).
- Botãozinho 🎵/🔇 à esquerda do selo de versão liga/desliga só
  a música do menu, sem desligar SFX (Diego); a mesma opção
  ("Música do menu ligada") entrou em Opções, sincronizada com o
  botão. Preferência persistida
  (hooligans_mp_music_enabled); tooltip PT/EN.

## 0.8.12b (22 dez 2026 19:21–19:28, emotes + chat geral + logo Torcidas RTS)
- Quadro de emotes (Diego, referência em balões de fala — só
  formato, nenhuma arte de terceiro): os emojis Unicode viraram
  artwork no estilo do jogo, personagens do jogo em balão
  (data/hud/emote-<id>.png; arte refeita em HD na 0.8.13
  refeita, ver acima). 18 emotes: líder cantando, hooligan rindo,
  supporter chorando, hooligan soco, hooligan tijolo, bulch
  furioso, rat com medo, raver dançando, supporter bêbado,
  polícia "preso!", riot "para!", biker de moto, biker
  atropelando, chick apaixonada, suit dinheiro, líder com a
  taça, rat arrombando, hooligan molotov. Apertar manda o balão
  para a tela com o nome do jogador; MP sincroniza pelo id
  (NET.EMOTES, lista fechada validada pelo anfitrião).
- Chat geral no menu/lobby (Diego): acima do botão Torcida, na
  coluna esquerda (marcação no print, referência de posição),
  todo mundo online pelo mesmo canal MQTT público da
  presença/contador — sem servidor próprio, sem histórico, só
  ao vivo. Nome do jogador + torcida do perfil, montado com
  textContent (sem HTML). Anti-spam: no máximo 3 mensagens por
  segundo por usuário (envio e, por remetente, recepção), texto
  até 140 caracteres, tela guarda as últimas 50, aviso discreto
  PT/EN ao bater no limite. No vertical vira caixa compacta
  acima dos botões, painel segue rolando; chat da partida
  (tecla T) intacto.
- Logo/nome visível Torcidas RTS (Diego, para evitar problemas):
  uma linha só, "Torcidas" em branco (contorno preto) e "RTS"
  em preto, mesma tipografia condensed bold ocupando o espaço
  do logo anterior (820x168, sem subtítulo em segunda linha).
  Título da aba, alt/fallback, Sobre e diagnósticos coerentes;
  créditos aos criadores originais no Sobre permanecem;
  repositório/arquivos internos sem renomear.

## 0.8.12 refeita (22 dez 2026 19:16–19:19, tutorial + emojis + polícia)
- História com tutorial (Diego por voz): missão 1 marcada
  "Rumo à Holanda — Tutorial" / "Going Dutch — Tutorial" no
  seletor (PT/EN), briefing intacto (texto curto/F8 segue fora,
  como ele pediu em 21 dez 22:14).
- Só a missão 1 ativa por enquanto (Diego: o jogo está bugado e
  a primeira funciona bem): missões 2–11 visíveis no seletor,
  transparentes/apagadas com "Em breve" / "Coming soon" por
  cima e botão de iniciar desligado (trava também no
  startStory). Dados, briefings e objetivos intactos, nada
  apagado — liberar depois é subir STORY_ACTIVE_PHASES.
- Quadro de emojis (Diego, prints da área preta do HUD ao lado
  de FRAGS/#UNITS): grade clicável de 18 emojis — reações
  tradicionais de provocação/risada/choro (😂🤣😜😎😤😡👎👍👏💪🔥😭)
  + emojis do jogo (🦹 bandido, 👮 polícia, 🚓 viatura, 🍺, 🧱,
  ⚽; sem emoji de videogame, correção dele). Clicar mostra
  nome do jogador + emoji grande na tela, onde ficavam as
  notificações (direita, some em ~3,5 s, empilha até 4). No MP
  sincroniza pelo protocolo (mensagem `emoji`, anfitrião valida
  na lista fechada e retransmite com o nome; o outro jogador
  vê nome+emoji); solo/História mostra local pelo mesmo caminho.
- Polícia um pouco mais agressiva (Diego, calibração rotulada):
  só os números-palpite de reação ao feito do jogador — alarme
  responde em 1 s (era 2), 3 respondentes (era 2), memória
  35 s (era 25), alcance do suspeito 340 (era 280), raio do
  chamado 1500 (era 1200) e reação a briga perto 380 px iso
  (era 300). Dano/velocidade/gás confirmados intactos, sem
  quebrar o tutorial.

## 0.8.12 refeita (22 dez 2026 19:00, contador de usuários)
- Diego: "você consegue colocar o números de usuarios na página?
  Isso funciona?" + formato 👥 N ao lado do selo de versão, sem
  texto longo. Funciona sem servidor próprio: cada aba aberta
  (menu ou partida) publica presença retained em
  `hooligansrts/v1/online/<aba>` nos mesmos brokers MQTT públicos
  do lobby e assina o wildcard; o número conta aparelhos distintos
  (deviceId) com heartbeat vivo — 2 abas do mesmo navegador = 1,
  PC + celular = 2. Heartbeat 10 s, expira em 35 s sem heartbeat
  novo (ts parado = retained fantasma, igual às salas); fechar a
  aba limpa a presença na hora (pagehide), voltar ao foco
  republica. Tooltip PT/EN explica; selo 👥 1 já no arranque.
- Limite honesto (aproximação, não censo): quem está em versão
  antiga sem contador não aparece; broker bloqueado/sem internet
  não conta nem vê os outros (mostra 👥 1); aba em segundo plano
  por muito tempo pode sair da conta até voltar ao foco.

## 0.8.12 refeita (22 dez 2026 18:47–18:48, loja de armas + van + ritmo)
- Loja de armas (Diego por voz): mandar a unidade entrar como no
  bar fazia o dono reagir como assalto. Causa: Ctrl+direito/toque
  com Correr ligado na loja de armas (e no dope/prostíbulo, mesmo
  caminho) virava loot direto em vez de entrar correndo; o
  primeiro dano chamava o dono. Correção: clique simples e
  correr = entrar para comprar (correndo), igual ao bar;
  quebrada/defendida segue saqueável no clique; assaltar intacta
  só pela opção do menu (segurar) — trava também na simulação
  (loot/quebrar/tijolo sem viaMenu em serviço intacto recusado,
  como o bar). Ordem de entrar cancela se a loja quebrar/dono
  alertar no caminho; plano espontâneo não sequestra ordem de
  entrar (weapon/service/pub).
- Van da polícia sobreposta nos prédios (Diego): camada um pouco
  abaixo da ponta dos prédios, passando por trás
  (VAN_LAYER_DROP=48 na chave de ordenação). Vale p/ van/bus de
  prop e p/ van do spawn da polícia, que era desenhada depois de
  tudo, sempre por cima — agora entra na mesma ordenação por Y.
- Mais policiais um pouco (Diego, calibração): MP 4 polícia +
  3 riot -> 6 + 4; História mantém os do mapa original e o riot
  extra no spawn sobe de 2 para 3.
- +15% de velocidade de movimento para TODAS as unidades
  (Diego, calibração), somando sobre o estado atual: jogador
  tabela × 0,5 × 1,15; NPC mantém os +10% dele por baixo
  (× 0,5 × 1,1 × 1,15). Diferença de cada tipo preservada;
  empurrar container acompanha.

## 0.8.12 refeita (22 dez 2026 13:48–13:49, escudo do bar)
- Escudo aparecia cortado nos bares (Diego, prints do Putty's
  Bar preto/branco e do escudo roxo): o centro era o do desenho
  inteiro (bb, inclui a lateral), não o da fachada. Bar alto:
  centro do escudo no centro da fachada (base) — face p/ direita
  (dir 7) desloca p/ direita, face p/ esquerda (dir 1) p/
  esquerda, centralizado e legível. Altura circulada antes
  (~48%) e bar baixo/beertent perto do estádio como estavam.
- Alternativa dele aplicada junto: logo em camada superior,
  acima de tudo o que for tileset — coletada durante os props e
  desenhada depois de props/unidades/vans/gás, nada corta o
  escudo (só rótulos de hover ficam acima).

## 0.8.12 refeita (22 dez 2026 13:44, símbolo do Rave)
- Símbolo de dançar estava trocado (Diego, print): o que estava
  no radial era atropelar com o carro. Conferido nos originais:
  dançar/Rave = `gbbr.bmp` (manual `ibtrave.gif`, boneco dançando
  com nota, print dele de 21 dez); atropelar = `rnvr.bmp`
  (manual `ibtrunover.gif`). `icon-rave.png` regenerado do
  `gbbr.bmp`; `icon-runover.png` gerado do `rnvr.bmp` e registrado
  no build/manifest — ainda não há ação de atropelar no jogo
  (dirigir é só `driveCar`), então o ícone fica guardado para
  quando essa ação existir, sem botão novo agora.

## 0.8.12 refeita (22 dez 2026 00:00–00:05, área fase 1 + recrutamento)
- Supporter não conta como unidade (Diego 00:05: "ele é apenas
  um NPC de suporte"): fora da contagem da área de vitória
  (cur/target, dentro ou fora, inclusive dentro de prédio/carro),
  de todos-presos (supporter livre não segura o game over nem
  conta como resgatador), da eliminação MP (supporter solto não
  é unidade livre), de "todas as unidades destruídas" (winner
  p2) e de frags (matar supporter não pontua; score já não
  contava kill nem supporter, param 7 idem, aliveHardcore e
  estádio já excluíam, seleção já não era). Follow atrás do
  líder mantido: com o líder na área-objetivo ele segue até
  entrar também, só acompanhando, sem segurar a vitória.
- Vitória da fase 1 não disparava no celular (Diego testando):
  área/faixa conferida certa (480–640 × 320–400, 64 células) e
  contagem 8/8 com todos dentro vence. Causas que seguravam:
  (1) supporter contava na área mas não é selecionável e o
  follow parava a 110 px iso do líder — resolvido pela regra
  acima (não conta) + follow até entrar. (2) Unidade dentro de carro/prédio era
  excluída mesmo com o carro estacionado dentro da área; agora
  conta pela posição. Quem está dentro de prédio/carro fora da
  área continua segurando (regra dele), mas o progresso avisa
  "N dentro de prédio/carro fora da área" em vez de só 7/8.
  Preso (van) e inconsciente fora da área seguem ignorados.
- Recrutamento sem tempo de espera (Diego: no original não tem;
  o intervalo de 5 s por pub era palpite nosso). Estoque 4/tipo
  e preço seguem; a CPU mantém ritmo próprio de decisão (5 s)
  para não comprar o exército num tick.

## 0.8.12 (21 dez 2026 23:22–23:39, menuzinho do bar + MasterMind)
- Menuzinho do bar próprio (Diego 23:22, celular): às vezes abria,
  às vezes não. Causas: (1) rótulo "Clique para abrir" prometia o
  desenho inteiro do prédio, mas o clique só valia na base/térreo
  recortado na diagonal — tocar fachada/logo caía no chão; (2) com
  seleção ativa, toque no bar próprio virava ordem de entrar, nunca
  popup; (3) toque >400 ms sem seleção só mostrava o rótulo e
  consumia o toque. Correção: pub/loja de armas clicáveis pelo
  desenho inteiro (calçada magenta fora, estabelecimento da frente
  ganha da fachada de trás, euro do caixa segue só no térreo);
  toque no bar próprio abre o menu sempre, preservando a seleção
  (entrar pelo botão do menu); bar neutro/rival segue toque curto
  entra/domina e segurar abre radial roubar/quebrar.
- MasterMind completo fases 4–11: tabela serializada dos arquivos
  (tipo/idx/jogador/Priority/setores-alvos; fase 8 da pesquisa,
  parser trava nela), Priority −1 desligado até gatilho
  BotObjective ligar, replanejamento ~1,33 s (16 frames lógicos),
  proposições Defend/Party/Money/Trouble/Donut/Patrol com
  prioridades lidas no disassembly, crime (+0,1 briga vista,
  +0,2 tiro, +1 gatilho), Check 0,8 e Arrest atan_norm(crime×2).
  HIPÓTESE rotulada: geradores Avoid/Clear/Control/Enter/Backup/
  Destroy/Program pelo nome+lista; setor por centroide mais
  próximo; escala de poder/atan_norm; crews por grupo sem ids
  originais; gatilhos sem condição da sequência do script não
  modelados. Objetivo do jogador não comanda unidade humana.
  MP tem MasterMind vazio nos arquivos: CPU do MP segue heurística.
- Líder €1000 (Diego 23:25; nos bytes cai no default 100 sem
  override — regra dele manda, divergência registrada).
- Movimento (Diego 23:27): preso na colisão vai dando a volta —
  sem progresso ao waypoint por 0,9 s ou janela de 2,5 s com
  deslocamento <12 px força repath + ponto de desvio lateral
  (lado alterna, nunca dentro da elipse do container); CPU só
  larga a ordem após 4 voltas, humano nunca perde a ordem.
- Guarda do estádio fase 1 (Diego 23:31): parado no posto é o
  esperado, mas defende a área — reage a inimigo dentro da
  coleira do posto (360 iso), não só a 115 px; não aggra polícia.
- Derrota fantasma fase 1 (Diego 23:32): era timer nosso de 420 s
  no objetivo, não gatilho da fase. Logix original: derrota só
  líderes (total 2 e vivos <1, gatilho 6) + container/todos
  presos. Agora: todos os líderes desmaiados/mortos (regra dele)
  ou todos presos, com motivo claro na tela. Sem timer, área
  0/32 e rival na área não derrotam.
- Estoque inicial do pub 4/tipo (Diego 23:39, print original
  AVAILABLE UNITS 04 em cada retrato); teto 10 confirmado.
- Símbolo do Rave (23:39, corrigido 22 dez 13:44): dançarino
  com nota musical é o `gbbr.bmp` original; `rnvr.bmp` é
  atropelar com o carro (ver 0.8.12 refeita 13:44).
- Carro só com biker (Diego 23:41): Manta só acessível com biker
  na seleção (ou já dentro), passageiros entram junto; dirigir
  exige biker dentro. Sem biker, recusa com motivo, sem travar.
  Símbolo entrar/sair conferido com o print dele: carro de frente
  com óculos/bigode é o entr/exit original já usado.

## 0.8.11 refeita (21 dez 2026 23:11, emblema do bar e Soltar seleção)
- Diego (print do celular, fase 1, depois print marcado com
  círculo vermelho na janela do 2º andar do bar Koude Hartjes):
  logo dos bares em prédio alto na altura da janela circulada —
  centro do emblema a ~48% da altura do prédio (altura >= 180,
  incluindo o CAFE Kanarie, circulado depois na fachada).
  A do bar perto do estádio (beertent, prédio baixo) está boa e
  não mexe (ey + 14, como antes). Flutuação e tamanho (56 px)
  iguais, também no emblema de captura.
- Inglês piscando pt/en corrigido: texto dinâmico reescrito em
  português a cada render pintava antes da tradução (observer
  com setTimeout de 30 ms) e nó reaproveitado revertia para o
  original velho. Agora o observer traduz no callback (antes da
  pintura, desconectando para não se auto-disparar) e texto novo
  do jogo vira o novo original.
- +10% de velocidade para todos os NPCs (CPU rival, polícia,
  inocente, dono de loja), multiplicando a tabela de cada tipo
  — diferença entre tipos preservada; jogador humano igual.
- Radial do carro ao segurar (direito segurado no PC, toque
  longo no celular) com os botõezinhos originais de entrar
  (entr.bmp) e sair (exit.bmp, carro com seta para baixo),
  conferidos nos arquivos originais; direito/toque curto no
  carro continua entrando direto. Comparação com os botões
  originais de comando (att/bike/bomb/brck/brgl/bsrk/chnt/cln/
  dope/entr/exit/flrt/grp/hjck/loot/mltv/move/rnvr/sht/turr):
  radial já usava tijolo/€/punho/canto/break-in originais e o
  Rave trocou o emoji pelo símbolo original gbbr.bmp (dançarino;
  rnvr.bmp é atropelar — correção de Diego, 22 dez 13:44),
  no radial; no botão touch do Android vai emoji de música (🎶), a pedido dele.
- Botão Sair do carro (touch) aparece com unidade selecionada
  dentro do Manta e desembarca a seleção (antes só tecla E no
  PC; no celular não havia opção de sair).
- Botão Rave (touch) só aparece quando tiver um raver no grupo
  selecionado (Diego, voz); sem raver na seleção, some da barra
  touch. Radial já só habilitava com raver, sem mudança.
- Botão touch "Soltar seleção": X (✕) no lugar da setinha (↩),
  para a pessoa pensar "aqui é pra soltar seleção"; tradução
  acompanha ("✕ Release selection").

## 0.8.11 refeita (21 dez 2026 22:47-22:49, scroll nos menus verticais)
- Diego (voz + prints Torcida/Briga MP/História no smartphone):
  scroll nos menus da versão vertical para selecionar as coisas;
  menu Torcida cobria áreas de informação; botões no topo na
  versão vertical; História também no topo.
- Só vertical: `.panelScroll` rola por dentro com o dedo
  (overflow-y:auto, touch-action:pan-y, barra fina visível) e o
  card cresce com o conteúdo (height:auto) — Torcida, História,
  Briga MP, Opções e Sobre alcançam tudo que cortava embaixo.
  Horizontal/PC intacto, sem rolagem como antes.
- Botões do menu (Torcida/História/Briga MP/Opções/Sobre) em
  linha fixa no topo, acima do painel que rola. Na História, o
  botão de começar (É CACETE) sobe para logo abaixo do seletor
  de missão, antes do briefing longo. No Briga MP, a linha de
  iniciar (Começar partida) sobe para o cabeçalho do painel,
  abaixo dos botões do menu (placeStartRow no applyLayout;
  horizontal devolve ao lugar). Opções também rola — vale para
  todos os painéis do vertical.

## 0.8.11 refeita (21 dez 2026 22:38, inglês completo)
- Diego: "algumas expressões ainda não foram traduzidas para
  inglês, quando eu mudo a língua" (print do painel PUB) e
  "não precisa colocar outros idiomas, apenas português e
  inglês são suficientes por hora". Só pt-BR e inglês.
- Auditoria de todas as telas/popups/HUD/canvas: dicionário
  de inglês completado (painel do pub/lojas/serviços, lobby/
  salas/convite/rede, depurador/colisões, perfil/camisa/
  emblema, erros da simulação e da rede, atributos/títulos).
  Troca de frase com limite de palavra (Simulação não vira
  Yesulação); nome de time/jogador e nome próprio de escudo
  brasileiro não traduzem; etiquetas da lista de jogadores
  (anfitrião/pronto/aguardando) traduzem. História em inglês
  segue no texto original (STORY_TEXT_EN).

## 0.8.11 refeita (21 dez 2026 22:25, skin fora do jogo por hora)
- Diego: "vamos remover ele do jogo por hora" (skin sem foto/
  sprite no original, quadrado preto no recrutamento). Fora da
  grade do bar e do estoque do pub; comando recruit com
  kind:"skin" recusado na simulação sem debitar. O tipo continua
  nos dados internos só para unidade skin já existente numa
  partida/save não quebrar.

## 0.8.11 refeita (21 dez 2026 22:15, botões do menu traduzíveis)
- Os 5 botões do menu (TORCIDA/HISTÓRIA/BRIGA MP/OPÇÕES/SOBRE)
  eram imagem com o texto desenhado e não mudavam com o idioma.
  Agora a imagem é só o fundo (forma + ícone, sem texto, gerada
  assim em build/build_mp.py) e o rótulo é texto HTML por cima
  (.menuBtnLabel, mesma posição/tamanho/cor do texto antigo),
  traduzindo pelo seletor: Firm/Story/MP Brawl/Options/About.
  Conferidos os outros botões-imagem: título (nome do jogo) e
  artes de painel são decorativos/originais, sem botão com texto.

## 0.8.11 refeita (21 dez 2026 22:14, briefing da missão 1)
- Removido, a pedido de Diego, o texto curto da missão 1
  ("A primeira partida da temporada! Um tutorial rápido… Para
  pular o tutorial, aperta F8…") e o equivalente em inglês.
  Título, objetivos e briefing longo da fase 1 ficam como estão;
  as outras fases não mudam.

## 0.8.11 refeita (21 dez 2026 22:02-22:04, área diagonal dos estabelecimentos)
- Prints do bar Koude Hartjes + lojas: os retângulos verde/amarelos
  ultrapassavam a linha ciano da frente diagonal e a calçada em
  frente às vitrines (magenta) contava como estabelecimento.
  Área clicável, hover, contorno do depurador e seleção recortados
  na diagonal isométrica (base limitada à aresta frontal dir 1/7,
  mesma do polígono de colisão), em todos os estabelecimentos com
  esse desenho, em todos os mapas. A colisão já era diagonal
  (map.coll) e a calçada já era andável (92% das amostras magenta
  andáveis no nav; fileira do print na fase 1: 99%) — o quadrado
  era clique/contorno.
- Euro do caixa só nas áreas amarelas (térreo/vitrine), não no
  prédio inteiro acima; porta continua valendo.
- Emblema da torcida flutuando um pouco acima da região do bar
  (20 px acima de onde estava).

## 0.8.11 refeita (21 dez 2026 22:05-22:06, idioma pt-BR/inglês)
- Títulos, textos curtos, objetivos (checklist) e briefings das
  11 fases da História traduzidos para português-BR na interface
  ("OBJETIVOS DA MISSÃO"), a pedido de Diego. A transcrição
  literal do original em inglês continua guardada em
  `STORY_TEXT_EN` (sim.js).
- Seletor de idioma em Opções (setas, como os outros seletores):
  português-BR e inglês original nos menus, briefings e avisos
  (inclusive rótulos do canvas: caixa, em reforma, clique para
  abrir, van, vitória). Estrutura pronta para espanhol/outras
  línguas (`LANGUAGES` + dicionário `I18N` em app.js).
- Primeira abertura segue o idioma do navegador
  (`navigator.language`); a escolha no seletor fica salva
  (`menuOptions.lang`) e vence o navegador nas próximas aberturas.

## 0.8.11 refeita (21 dez 2026 21:58, "Em reforma" nas lojas)
- Mesmo padrão do bar: hover/toque longo em loja/prédio saqueável
  ou loja de armas quebrados/em reparo mostra "Em reforma" junto
  ao cursor/dedo, empilhado acima do caixa. Loja intacta não
  mostra; o bar continua pelo rótulo próprio, sem duplicar.

## 0.8.11 refeita (21 dez 2026 21:47, bar roubado/reformado)
- Depois de roubar e o bar ser reformado, volta neutro e utilizável:
  entrar de novo converte, recrutar e roubar outra vez funcionam
  (ciclo completo testado). Painel do bar neutro/rival ganhou
  "Entrar com a seleção" (antes era beco sem saída sem botão, com
  texto antigo de capturar pela porta); bar em reforma mostra
  "Em reforma" no hover/toque longo e o botão fica desabilitado.
  Reparo não fica mais segurado por quem ficou dentro sem saquear.

## 0.8.11 refeita (21 dez 2026 21:19-21:24, adiantar mecanicas)
- Briefing/checklist originais: nomes oficiais MNSLVLN, curto MNSINF,
  briefing MNSINFBRF (= narracao dos .m13 BRFlvl, transcrita) e
  MISSION OBJECTIVES MNO por vinkje; exibido em pt-BR
  desde 21 dez 2026 22:05 (original EN em STORY_TEXT_EN).
- Caixa inicial variado por setor em TODOS os mapas (regra de Diego:
  valor variado no comeco, separado por setores, areas ricas rendem
  mais, depois soma compras). Nos arquivos e' 1 seco sem valor de
  area — faixas/pesos sao CALIBRACAO rotulada; sector/wealth do
  build (setor real do KnowledgeMap), variacao deterministica por
  hash, reparo a 50% do inicial, inocente espera ~15,5s (timer
  confirmado) e prefere area rica. Entrar/converter bar NAO zera o
  caixa; dono pode quebrar/roubar o proprio bar pelo menu.
- Suit com sprite/retrato originais U004/ifup04 (atlas regenerado);
  skin provado sem sprite proprio (U000/ifup08 default do original).
- Tram fases 6/10 corrigido (frames, nao segundos; composicao exata
  com Leader, rival fase 6 3x, vazio); banco fase 7 maquina de
  estados (portador/ticketman anda, Riot x50, Police x4, rival ataca
  bordel, derrotas); trafego fase 8 (6 pistas, WarpZ, StopTraffic);
  patrulha policial por setores fases 1-3 (MasterMind Patrol).
- Score fase 4 +1M/target (formula confirmada; lista de alvos
  hipotese forte rotulada). Estoque inicial pub segue calibracao
  (inicial nao existe nos arquivos; teto 10 confirmado).
- Ficou: MasterMind completo fases 4-11/Program fino, Avoid/Clear/
  Contain/Backup sem gerador lido, listas Targets/Stadions nao
  serializadas, InterfaceMsg/lmsg sem texto.

## 0.8.11 refeita (21 dez 2026, pedido de Diego 21:17)
- Valor do caixa do prédio (loja/casa/prédio, pub, loja de armas)
  aparece só ao passar o mouse por cima (PC) e no toque longo
  (celular, ~2,5 s acima do dedo; com seleção o radial abre junto).
  Sem hover/toque nada aparece (tela limpa); prédio sem acesso não
  mostra; valor lido do snapshot a cada frame (atualiza ao vivo).
- Mesmo padrão (21:23) para "Clique para abrir" do bar e para o
  aviso "destrua a van / para libertar unidade": só no hover do
  mouse ou no toque longo (~2,5 s); sem hover/toque nada aparece.
  Sprite inteiro da van continua clicável; toque curto ataca.
- "Clique para abrir" do bar junto ao cursor (21:28): aparece no
  lugar do mouse ao passar sobre o bar (empilhado logo acima do
  rótulo do caixa; no celular, junto ao dedo do toque longo).
  Removidos a seta longa até a porta e o texto sobre o prédio.
- Bar só saqueia pela opção "roubar" (21:30): clique/toque
  simples entra e converter o bar NÃO zera nem mexe no caixa
  (bug: caixa ia pra €0 ao entrar). Quebrar/tijolo pelo menu
  quebra sem transferir o caixa — ele fica no bar, inclusive
  depois do reparo; só "roubar" (radial ao segurar, trava
  `rob` na simulação) quebra, entra e transfere o caixa.
  Dono pode quebrar/roubar o próprio bar (21:34), como no original.
- Notificações removidas (21:25): sem caixa do lado direito no
  horizontal, sem caixa no topo no vertical e sem linha de aviso
  no painel lateral (chatLog) — `feed()` virou no-op e as chamadas
  ficam como pontos de aviso. Sistema de notificações fica para
  depois, quando Diego mandar. Chat entre jogadores continua.

## 0.8.11 (21 dez 2026, liberada por Diego)
- Score fiel por parâmetros (começa 0; kill/conversão/beer 0; gastar neutro; renda pub MP neutra).
- Economia: caixa nasce €1, compra inocente integral, TakeMoney no golpe que quebra, reparo máquina de estados ~120s caixa €1, estoque pub com skin, supporter loyalty/deserção/seguir líder/sem controle direto.
- Suit €5000 só hotel, skin €100 no pub (sem sprite original: visual emprestado rotulado; build mapeia U004/U000).
- História: trem jogador/rival por canto, checklist, objetivos score/estádio/banco/taça/ônibus/tram/reforços no que coube (adaptações rotuladas no texto da fase).
- CPU/polícia: Defend/retaliação CPU, patrulha/cordão, memória de crime, CPU por objetivo e cerveja; aggro/protect inventados removidos.
- Dano ao Manta/carsTrashed, thingTrashed, burgle rat, nível arma por fase, van Hp100/capacidade20, flirt 30/45/60 ticks.
- ATENÇÃO Diego: caixa €1 fiel reverte calibração 0.8.6 (caixa cheio) — conferir se saque parece quebrado de novo.
- Ficou: textos checklist/briefing, placeholders ScoreTrigger targets/stadions, banco/ticketman fino, tráfego/tram visual, MasterMind completo por setor, estoque inicial pub, ritmo inocentes.

Rodada 2 (escavação Logix/exe):
- **Desmaio por Cons (CONFIRMADO):** cai com Cons ≤5, acorda com
  Cons ≥50, regen +0,1 ponto/frame de lógica (≈1,2/s), sem atraso
  e **sem cura de Hp ao acordar** — saiu o timer fixo de 8 s e o
  levantar com Cons cheia/stamina 20/emoções metade (isso era o
  restore do bordel, aplicado errado). Desmaiado por dano fica
  ~37–41 s caído. Tropeço de bêbado (PlanOut) é separado e curto:
  Fall por tipo + 4 Out ≈0,75–1,25 s, levanta com o que tinha.
- **Restore do bordel/sexshop (CONFIRMADO):** €25 (era €100
  palpite), caixa +€6, Hp += 60% do faltante (enche se Hp>92),
  Cons cheia, stamina **fixa em 20** (não cobra), Fear/Anger
  metade. Saquear sexshop aplica restore nos hardcore contidos
  antes de transferir o caixa (TakeMoney original).
- **Dano (CONFIRMADO):** ΔHp = arg×0,5×(1−Armor)²×(2−Dope);
  ΔCons = arg×(1−Armor)×(1−Dope), com arg = tabela × fator do
  atacante (0,7×Anger+0,7; líder 1,0; Anger do atacante ×0,8
  depois). Conversão: tabelas já em pontos (fração×100); com
  Armor 0/Dope 0 o ΔHp é igual ao dano antigo sem defesa — armor
  agora reduz saúde duas vezes. Golpe em prédio/van inalterado
  (golpes p/ quebrar conferidos intactos). Dono de loja: Cons sem
  fator de dope. Reação Fear/Anger usa o cons damage×fator
  (saiu a escala inventada dmg/500).
- **Munição (CONFIRMADO):** tetos líder 6/hooligan 3; comprar
  arma garante mínimo 3 balas (líder não enche até 6); recarga
  enche cobrando **por bala faltante** — líder €15, hooligan
  83/250/500 por grade; caixa recebe 1/4 (também na compra de
  arma, recrutamento, pílulas, chick). **AmmoCost 666 saiu** como
  preço de recarga (não apareceu nos caminhos reais). Corrente do
  biker (6 usos, regra de Diego) recarrega a €15/bala — palpite
  rotulado. UI da loja mostra "Munição €X (n×€per)".
- **Gás — CORREÇÃO do achado da 0.8.2:** Diego tinha aprovado
  "gás dispersão sem dano" pela tabela da arma (0/0), mas a
  escavação achou o propagador: raio **5 tiles=100 px**, duração
  **125 frames ≈10,4 s**, dentro da nuvem **Cons −= 0,02×(1−Dope)
  por frame de lógica** (≈24 pontos/s aqui), sem dano de Hp,
  polícia/riot (dono 3) imune (dono de loja/inocente não). A
  dispersão coexiste como reação (sair correndo da nuvem). Um tiro
  por ordem do riot; o bot não empilha nuvem sobre nuvem
  (reemissão do bot original não fechou — adaptação rotulada).
  Cadência do propagador por frame é inferida (hipótese registrada
  no relatório).
- **Poder percebido (CONFIRMADO):** poder = Health+Cons da arma
  atual (hooligan base 0,19; bulch grade 3 1,12; líder armado
  1,0; polícia 0,35; riot 0,38); contribuição poder×Hp/distância
  em tiles. Saíram as escalas inventadas atk/100 e dmg/500;
  fórmulas de motivação (Anger/Fear/Carefulness) mantidas.
- **Dope (CONFIRMADO):** dose **0,33×fator** (saiu o palpite
  0,35; 3 doses = 0,99, a 4ª passa de 1,15 e mata), decaimento
  0,001/tick. Fator por classe (slot +0x178) **não fechou**:
  fator 1 p/ todos é hipótese rotulada.
- **Flirt (CONFIRMADO):** alcance ≤8 tiles = **160 px** (era
  190), limite de alvos por grade da chick **2/4/8** (grade 0
  aqui, chick não faz upgrade). Duração do controle segue
  **palpite rotulado** (10 s).
- **Torre/Brick (CONFIRMADO):** dano **18/40** (era 5 na torre);
  ciclo pegar (timer 0,3+0,5×rand) → esperar → arremessar
  (0,4+rand), timer −0,1/execução convertido p/ segundos
  assumindo execução=frame (hipótese registrada); tijolo na mão
  usa o timer comum 0,2+0,25×rand. **Fogo amigo de área
  confirmado:** explosivo não filtra dono (nem o atirador), com
  queda quadrática 1−min(1,dist/raio)². Raio explosivo corrigido
  p/ SplatRange **3/4/3** tiles = 60/80/60 px (rodada 1 tinha
  3/4/5).
- **Estoque do pub (mecanismo CONFIRMADO):** finito por tipo
  (rat/raver/hool/biker/bulch; tipo 8 do PubInfo não cruzado com
  nome, líder/supporter sem contador lido), reposição com cap
  **10/tipo**, botão de recrutar mostra estoque e desabilita em
  0. Estoque inicial por fase é serializado e **não fechou**:
  inicial 5/tipo e reposição +1/tipo a cada 60 s são **palpite
  rotulado**. Capacidade 12 segue palpite (não usar como original).
- **Dono de loja (CONFIRMADO):** memória de agressores (quem
  bateu nele ou ataca a loja dele; proximidade sozinha não é
  alvo), tiro com **SetAmmo(1) por disparo** (era munição 999),
  cooldown = duração do move (13f). Arma/dano/alcance finos e quem
  decide AttackShoot seguem abertos no relatório.
- **Preso libertado:** saiu o volta-com-30/30 inventado
  (Jailed/BringIn não fixam Hp/Cons) — mantém os atuais; Cons ≤5
  sai ainda inconsciente. Vida/armor da van seguem palpite
  (serializados na fase, não fechou).
- **CPU (adaptação nossa):** dois times só com defensores em
  torre longe um do outro travavam a partida (ordem de ataque em
  torre só foca) — exposto pelo dano fiel mais lento no mp7;
  CPU agora sai da torre e caça. CPU×CPU termina nos 7 mapas.
- **Palpites restantes (não fechou na escavação):** bot do exe
  (crime/alarme: limiares, quantos respondem, atraso, raio,
  memória, Patrol/Cordon/Arrest/Gas), CrimeCount, vida/armor/
  capacidade da van e estado do preso ao libertar, ritmo de
  compras dos inocentes, estoque inicial/capacidade do pub,
  ganho/decaimento/duração do Flirt e fator por grade da chick,
  regra completa de agressores do dono, seleção de alvo e
  conversão do timer da torre, cadência/reemissão do gás,
  suit/banco/cofre, fator de dope por classe, AmmoCost 666.
- Testes: bloco "0.8.10 rodada 2" no test_mp (cada item acima) +
  UI no test_app; testes antigos de número atualizado p/ o dado
  confirmado (desmaio, restore, munição, gás, duelos 0.7.7 com
  fator/armor², fogo amigo). **899/899 test_mp, 326/326 test_app,
  verify ok.**

Rodada 1 (auditoria):
- **Derrota por líderes por fase (História):** fases 3/5/7 perder
  1 de 2 líderes já perde (vivos<2); fase 4 perder 1 de 3 perde
  (vivos<3); fase 1 total==2 e vivos<1 (gatilho 6 original; antes
  do trem, total==1, mantido vivos==0 como derrota — o gatilho 5
  original é inalcançável e perder o único líder não perder nada
  seria adaptação pior; declarado). Líder preso na van conta
  vivo/resgatável. Outras fases sem gatilho decifrado p/ o jogador
  (2/6/8/9/10/11) mantêm a regra atual (zero líderes). MP não usa
  a regra. CONFIRMADO (param 15=total, 16=vivos).
- **Alcance/raio/cooldowns de alcance:** pistola/explosivos/gás
  210→**300 px** (AttackRange 15 células, mesma métrica do tijolo);
  raio explosivo por nível 45/60/75→60/80/100 px (corrigido na
  rodada 2 p/ **60/80/60**, SplatRange 3/4/3); cooldown = duração
  do move: pistola **1,25 s**, explosivo **0,83 s**, gás
  **0,67 s** (era 1,6/2,2/4). CONFIRMADO. Raio/duração/dreno da
  nuvem de gás fecharam na rodada 2 (100 px/10,4 s/Cons).
- **Velocidade andar/correr pela tabela original** (frames/célula;
  px/s = 20×12,05/frames): andar 8f ≈30,1 px/s (polícia/chick 10f
  ≈24,1; suit 9f ≈26,8); correr rat 3f, raver 4f, leader/hool/
  supporter/riot/skin 5f, biker/bulch/police 6f, chick 7f, suit 8f.
  O **0,5× global de Diego é preservado sobre a tabela**, então o
  efetivo em jogo é metade (líder anda 15,1 e corre 24,1 px/s; rat
  corre 40,2). CONFIRMADO nos bytes; diagonal usa a mesma tabela
  (movimento contínuo, sem tabela diagonal — adaptação declarada).
  Efeito visível: tudo anda mais devagar que na 0.8.9, e o rat não
  anda mais 60% mais rápido que os outros — a diferença dele é só
  na corrida, como no original.
- **Stamina original:** custo por move dividido pelo fator da
  classe (Run +0,01/célula, Walk −0,005/célula recupera, soco/arma/
  molotov +0,10, chute +0,07, arremesso +0,02, Rest −0,01);
  passiva 1×/s `Stamina += 0,01×F×(1−Stamina) + 0,2×Dope`;
  **gate do exausto**: sem stamina p/ o custo, corrida vira andar
  e golpe/arremesso vira Rest (não bate, descansa até juntar o
  custo). Fatores corrigidos: police **1,4**, riot **0,8**, chick
  **0,6** (inocente/Def 0,8). CONFIRMADO. Pistola (DrawGun −0,01)
  recupera em vez de cobrar — confirmado o custo, adaptação o uso.
- **Dope real:** nível Dope soma por pílula, decai 0,001/s, na
  passiva soma 0,2×Dope à stamina (fica no teto) e **≥1,15 mata**
  (overdose). Saiu o buff inventado +50% dano/+25% velocidade por
  30 s. CONFIRMADO efeito/decaimento/overdose; dose fechou na
  rodada 2: **0,33×fator** (fator por classe segue hipótese).
- **Renda de pub fora da História:** €300/min por pub é só do
  setup MP; História não tem renda (solo contra CPU no Briga MP é
  setup MP e mantém). CONFIRMADO.
- **Chick:** entra pela velocidade (andar 10f/correr 7f) e stamina
  0,6 acima. CONFIRMADO.
- Testes: bloco novo "0.8.10 rodada 1" no test_mp cobrindo cada
  item; três testes de timing antigos ganharam mais tempo de
  simulação (saque da loja, torre, retorno dos guardas) porque a
  velocidade/stamina fiéis são mais lentas — comportamento, não
  regressão.

**Versão 0.8.9** — guardas do estádio + torre + retorno ao modo
(Diego, 21 dez 2026), local:
- Botão da van maior, sprite inteiro clicável (Diego, 19:41, print
  das duas vans: "o botão da van pode ser maior? faça com que o
  sprite inteiro seja um botão clicavel"): aviso "destrua a van /
  para libertar unidade" maior (fonte 15, caixa 196x50, era
  12/~140x34), centrado no sprite; área clicável = retângulo
  inteiro do sprite (bb/frame 79x70) + o próprio aviso — antes era
  círculo de raio 78 na âncora (y*2) e o topo/cantos ficavam fora.
  Clique esquerdo/toque/direito no sprite ou no aviso com seleção
  manda quebrar a van (attackVan); sem seleção avisa para
  selecionar; toque longo na van não abre radial; cursor de botão
  sobre ela; van quebrada não é mais clicável. Shift+clique
  continua selecionando unidade sobre a van.
- Escudos das torcidas brasileiras (Diego, 19:36-19:37: "eu vou
  querer todos, daí você separa as categorias pelo nome que eu
  coloquei"): os 61 escudos das 5 imagens dele recortados com fundo
  transparente (`build/extract_br_emblems.py` ->
  `data/emblems_br.js`, conferência em
  `collision_audit/emblems_br_check.png`), separados nas categorias
  **União Dedo pro Alto (22), União Punho Cruzado (11), Lado A (7),
  Lado B (13) e União Punho Colado (8)**, nomeados pela torcida
  quando legível. Seletor da Torcida ganhou setas de categoria
  (Originais + as 5 dele) e as setas do escudo trocam dentro da
  categoria; os 22 originais continuam (índices 0-21), brasileiros
  22-82, aleatório depois do último (83; perfil antigo com 22 =
  aleatório é migrado). Vale na sala, placar, pub dominado e vitória.
- Garota de programa só no bordel (Diego, 19:29: "elas são
  selecionaveis numa construção diferente, o bordel, não dá pra
  comprar garotas de programa nos bares"): causa era a grade de
  recrutamento do pub listar todos os tipos menos
  inocente/dono/riot — a chick (€500) entrava junto e a
  simulação aceitava. Grade do bar sem chick e comando recruit
  com kind chick recusado ("garota de programa só no bordel,
  não no bar"); contratar no bordel (hireChick) intacto.
- Polícia também não é comprável (Diego, 19:30: "e os policais
  também não são unidades que dá pra comprar"): polícia/riot fora
  da grade do bar e comando recruit recusado; NPC continua no
  mapa, não selecionável. Substitui a regra anterior dele de
  polícia recrutável a €800 no pub (0.7.4/0.8.5).
- Alarme de loja comercial (Diego aprovou 19:17: "Implementa o
  alarme da loja: polícia investiga o assalto"): CONFIRMADO no
  manual original (loja comercial tem alarme; polícia reage ao
  saqueador) e no Logix.dll (`PsychicPlanInvestigateAlarm`
  exclusivo da polícia/MEUnit). Quebrar a loja ou entrar para
  saquear dispara o chamado; os policiais/riot mais perto vão
  investigar a loja, esperam na porta quem está dentro sair (não
  esquecem mais) e reagem ao saqueador ao sair. Som `alarm`
  original no chamado. PALPITES rotulados (bot do executável
  ainda não lido): raio do chamado 1200 px iso, atraso 2 s,
  2 respondem, memória 25 s, reação a saqueador a 280 px da
  porta. Pub/loja de armas/serviço não disparam (dono próprio).
- Pedra só na torre (Diego, 19:16: "o hooligan passa por cima da
  area e já coleta pedra, o ideal é que ele colete a pedra somente
  quando eu clicar na area de torre, ao sair da torre ele vai
  levar uma pedra"): causa era a coleta automática por proximidade
  a cada passo. Passar por cima/perto da área não coleta mais;
  clicar na área de torre/pilha manda entrar em posição, aí coleta
  e a pilha repõe enquanto estiver na torre; ao sair por qualquer
  ordem leva 1 pedra (mesmo logo após arremessar).
- Alcance dos tijolos comparado ao Logix: confirmado
  `HLWeapon` slot 53 "Brick" com AttackRange **15** (a6 do ctor
  `0x1002bb80`, getter `0x1002bca0`), mesmo campo/valor das armas
  de alcance. Coordenadas originais são células KM e `dist2()` é
  essa distância ×20, logo 15 células = **300 px iso**. Era 190 px
  (palpite) — corrigido na torre, no apedrejar inimigo e no prédio.
  Hipótese/palpite que continua: cooldown 1,1 s, dano 5 da torre
  (o Brick do registro é 18/40, usado no prédio) e voo 0,45 s;
  pistola/explosivos/gás seguem na conversão antiga de 210 px,
  fora deste pedido.
- Recruta vai para o líder selecionado (Diego, 19:07: "Quando o
  lider específico estiver selecionado, a unidade comprada no bar
  vai pra esse líder"): cliente manda o líder selecionado (retrato/
  tecla do grupo) no comando recruit e o host valida (líder vivo
  do próprio jogador) e põe o recruta no grupo dele — líder 2
  selecionado, recruta no grupo 2. Sem líder específico (nenhum ou
  vários grupos selecionados), mantém o comportamento atual
  (grupo 1). Popup do pub avisa para qual líder os recrutas vão.
- Voltar ao lobby volta à última tela/modo (Diego, 19:09: "se eu
  voltar ao lobby no single player, vai voltar pra o modo
  historia, se eu voltar no multiplayer, vai voltar para o briga
  MP"), com confirmação antes: "Voltar ao lobby cancela a partida
  atual, continuar?" Sim/Não — Não continua jogando. Substitui o
  comportamento anterior de cair na tela inicial.
- Logo da torcida sobre o bar dominado (Diego, 19:05: "é possível
  aumentar o desenho da logo do time em cima do bar? Deixar ela
  com efeito flutuando"): emblema de 34 p/ 56 px, flutuando suave
  (sobe/desce, sombra encolhe ao subir). Só apresentação local
  (relógio do desenho), sem tocar simulação/determinismo. Diego
  pediu manter a 0.8.9 até ver as outras alterações — selo/cache
  continuam v0.8.9 (0.8.9 refeita).
- Guardas do estádio, fase 1 História (Diego: "quando as primeiras
  unidades são presas, todas as unidades se movem para proteger...
  quem está dentro do estadio deve continuar lá para proteger a
  area do jogador"): causa era a CPU mandar TODOS resgatarem preso
  na van (e capturar pub/atacar). Os 29 rivais que começam na
  praça do estádio, perto da área de vitória, viram guarda de
  posto fixo: CPU não comanda, medo/raiva não tiram do posto,
  defendem inimigo dentro da coleira (360 px iso, calibração
  nossa) e voltam ao posto quando o jogador recua.
- Torre de tijolos (Diego: "a torre não funciona de fato como uma
  torre, se uma unidade inimiga passar proximo dela não surte
  efeito dos hooligans atirando tijolos"): causa era a linha de
  visão — pilha junto a cerca/muro/prédio e o sight() bloqueava o
  arremesso na maioria dos ângulos. Tijolo voa em arco por cima:
  torre adquire/arremessa no rival mais perto no alcance sem
  exigir sight, sem perseguir. Polícia neutra continua fora do
  alvo automático.
- Voltar para o lobby: ver acima (retorno ao modo de origem com
  confirmação; substituiu cair na tela inicial).
- Tela limpa (Diego: "vamos remover essas informações da tela, o
  jogo está muito poluido, não quero mais notificações do que
  aconteceu"): sem feed de eventos (derrubou/preso/saque...) nem
  marcadores flutuantes, sem notificações de abertura e sem
  rótulo presos/vida nas vans. Retorno das ações do jogador
  (erros/instruções) continua.
- Van com unidade do jogador presa mostra "destrua a van /
  para libertar unidade" (duas linhas sobre a van).
- Área de vitória com seta apontando "vitória", igual à seta dos
  bares (rótulo flutuante + seta laranja até o centro da área).
- Fase 2 (Diego, print 18:52 + colisoes-st2-v0.8.8.json 18:53):
  correções de área dele embutidas (2 free + 1 block) e os 5
  prédios marcados "casa/loja sem acesso" (ids 169, 170, 158,
  161, 6) acessíveis: pegada liberada p/ cruzar e unidade
  transparente ao cruzar a pegada, igual à ponte. Prova visual:
  collision_audit/st2_acessiveis_0.8.9.png.
- Liberdade dele (18:55) p/ aplicar nas outras fases, registrado:
  guardas de área generalizados — fase de área, rival que começa
  perto da área de vitória vira guarda de posto (st2: 6 guardas;
  st3/st7/st11 conferidas, nenhum rival perto da área). Torre,
  tela limpa, rótulo da van, seta de vitória e condições de
  vitória já valem p/ todas as fases/modos. Prédios "sem acesso"
  das outras fases NÃO liberados em massa: são fileiras de
  cenário/borda (palácio, construção, delegacia) — liberar sem
  marca dele mudaria colisão/saque da fase; ele marca e entra.

**Versão 0.8.8** — ponte só no marrom + bar em construção
(Diego, 21 dez 2026), local:
- Ponte da fase 1: a zona de transparência vazava além da ponte
  ("os policiais no asfalto cinza estão transparentes"). Causa: a
  faixa 0.8.7 (y=-0,5x+1510..1700) estava deslocada para noroeste
  e larga demais, cobrindo calçada/canal ao lado. Agora a zona é
  só a área MARROM do deck/trilhos, medida no mapa st1:
  y=-0,5x+1635..1735, polígono [[710,1280],[2560,355],[2560,455],
  [910,1280]]. Asfalto/calçada dos dois lados: unidade sólida.
  Prova visual: collision_audit/ponte_st1_zona_0.8.8.png.
  SP: modificação 17.
- Bar em construção (Diego: "os bares tem Tileset de quebrados
  iguais a todas as lojas, porém quando eu invado e quebro o bar
  ele não entra em construção"): causa dupla — (1) o tileset S
  (A/B/C/D) do pub era exportado mas o cliente só trocava de
  estado para loja, pub desenhava intacto quebrado/saqueado;
  snapshot do pub agora leva hp/broken/state e o bar troca de
  tileset igual à loja (loja de armas idem). (2) Pub só quebrado
  (sem saquear) ficava preso em "opened" para sempre, sem reparo.
  Agora: quebrar volta o pub a neutro na hora (quem estava dentro
  sai), caixa fica para saquear na janela "opened"; sem saque,
  entra em construção (trashed -> repairing, REPAIR_S) igual à
  loja saqueada e volta neutro intacto com caixa €1. Invadir e
  saquear já ia a trashed/repairing — agora com o visual certo.

**Versão 0.8.7 refeita** — ponte, medo e vitória (Diego, 21 dez 2026; "implemente isso na 8.7 e me manda de novo"), local:
- Ponte da fase 1: a zona de transparência agora cobre a faixa
  inteira do deck, da borda sudoeste à nordeste, seguindo a
  inclinação isométrica (-0,5). Causa: o polígono antigo começava
  em x=1080 com inclinação -0,36 — o trecho sudoeste (print do
  zigzag verde) ficava fora e os personagens passavam sólidos
  sobre os trilhos; a faixa ainda invadia canal/calçada. Dentro
  da faixa, sprite transparente (alfa 0,45) ao passar por baixo;
  calçada dos dois lados fora. SP: modificação 16.
- Medo sem recuo automático: unidade sem ordem valia motivação 0
  e qualquer Fear>0 inseria fuga longa renovada a cada tick — o
  inimigo parado se afastava sozinho. No original, idle tem plano
  ambient/idle com motivação 0–0,25 (fear_anger §2) e a fuga só
  entra vencendo a competição. Agora sem ordem = 0,25, recuo
  curto (80 px; pânico corre 140 px) e fuga em curso não renova
  o destino. Sistema mantido: pânico (motivação >0,5) foge
  correndo e >0,75 ainda rouba da ordem. Distância do recuo é
  calibração nossa (movimento do plano Flee não aberto).
- Vitória da CPU na História (Diego): "a equipe CPU só tem a
  condição de vitória se destruir todas as unidades do jogador"
  e "eles não vencem ao pisar na area de vitória". Área-objetivo
  só conta torcida do jogador; derrota por outro gatilho (tempo,
  líderes, todos presos) é fase perdida sem vencedor CPU —
  winner só é a CPU com todas as unidades do jogador destruídas.
- Área de vitória (Diego): exige TODAS as unidades do jogador
  dentro da área; hooligan preso ou inconsciente é ignorado na
  condição (não trava a vitória).

**Versão 0.8.7** — orientação pelo aparelho + créditos + tela limpa
(Diego, 21 dez 2026), local:
- Opção de orientação removida totalmente das Opções. Causa do bug
  ("ao selecionar formato vertical o jogo troca e não dá mais pra
  mudar"): no layout vertical o seletor "Modelo de tela" era
  escondido por CSS (0.8.2) — forçou vertical no PC, o seletor
  sumiu e não havia como voltar. Agora o aparelho decide:
  computador renderiza horizontal (mesmo janela estreita),
  smartphone Android/iPhone/qualquer renderiza vertical (mesmo
  deitado; celular em "modo desktop" cai no vertical pela tela
  física pequena + toque). Preferência antiga de layout forçado
  salva no navegador é apagada ao abrir — ninguém fica preso.
- Créditos do Sobre: "meneslandia" sem acento, como Diego escreveu.
- Tela limpa (Diego): saiu o rótulo "bulch empurra" sobre o
  container e o quadrado/área desenhada da área de vitória.
  Mecânica igual (container empurrável, área valendo). SP:
  modificação 15.

**Versão 0.8.6** — texto da sala criada (Diego, 21 dez 2026), local:
- Caixa "Sala criada — aguardando jogadores" fica só com a linha do
  título: removido o texto repetido embaixo ("Sala aberta (LAN,
  mesmo Wi-Fi): no celular/computador, Entrar numa partida e tocar
  na sua sala em Salas abertas."), que já aparece na faixa acima.
  Avisos de erro/ligação na caixa continuam aparecendo quando há.
- Saque de lojas funcionando (Diego: "o saque das lojas não está
  funcionando"): causa era o caixa nascer em €1 (dado original) e só
  encher com compras de inocentes — o saque rendia €1. Caixa nasce
  cheio por tipo (palpite declarado: loja 300, casa 150, prédio
  200, dope/bordel 600, hotel 400, armas 900; reparo devolve cheio;
  pub continua €1, renda/cerveja enchem) e inocentes somam por
  cima. Aviso de saque concluído mostra o valor (+€). SP:
  modificação 14 (loja €300).
- Pub: clique/toque simples entra, nunca quebra (Diego). Trava na
  simulação: saquear/quebrar/tijolo no pub só com a opção do menu
  radial selecionada (`viaMenu`); sem ela o comando é recusado.

**Versão 0.8.5** — correções dos prints de Diego (21 dez 2026), local:
- Polícia não atira gás na van-prisão: causa era a ordem de ataque
  antiga sobrevivendo à prisão (preso teleporta para dentro da van,
  posição dele = posição da van, e o riot mirava nele). Prender
  cancela ordens contra o preso; alvo preso/dentro não é alvo; gás
  nunca em alvo desmaiado ou colado numa van intacta.
- Seta do bar apontando para a porta: a ponta ia só 46 px do centro
  e 26 px abaixo do rótulo (telhado/fachada); agora vai do rótulo
  "Clique para abrir" até a entrada (p.door), cabeça orientada.
- Ponte da fase 1: zona de transparência = faixa inteira entre as
  duas linhas externas que Diego desenhou (mureta a mureta, ao longo
  dos trilhos); dentro dela o sprite fica transparente (alfa 0,45),
  além do deck redesenhado por cima.
- Chick (garota de programa, €500 no bordel): manual original —
  recrutar escort no bordel e Flirt "get control over them for a
  while" (controle temporário do inimigo, emoticon de apaixonado);
  Logix confirma campo Flirt no UnitInfo e plano de flirt próprio.
  Nossa implementação distraía (parado 10 s); corrigida para
  controle: alvo passa ao jogador da chick e volta ao dono no fim.
  Duração 10 s e alcance seguem palpite rotulado. Bordel também
  restaura saúde (stamina sofre) — já existia.
- Polícia/riot NPC não selecionáveis por nenhum caminho e riot fora
  do recrutamento do pub; polícia recrutada (€800, regra de Diego)
  continua do jogador e selecionável. Interpretação registrada:
  a regra dos €800 vale para a recrutada, não para a NPC do mapa.

**Versão 0.8.4** — valores originais + pub, local.
Pub: converte só quando a torcida **entra dentro** do bar (clicar
no bar entra; ficar na área em volta não converte — saiu a
captura por área); pub quebrado/saqueado volta a ser **neutro**,
caixa creditado ao saqueador. Confirmado nos arquivos: estado
quebrado limpa o dono e perder dono esvazia o caixa
(building_money); conversão por entrada é regra de Diego
(contenção), sem constante de tempo achada.
Auditoria de palpites (antigo → original ou não fechou):
- armor do pub 0,6 (palpite) → **0,8 confirmado** (50 golpes).
- levantar do desmaio Cons 30 (palpite) → **Cons 1,0, stamina
  0,2, Fear/Anger metade** (0x100142b0). Hp +60% do que falta
  existe na mesma função, mas o chamador (slot +0x27c hardcore)
  não fechou: **não aplicado** a todo desmaio.
- tempo desmaiado 8 s → **não fechou** (PlanOut contador nasce
  3, cadência de execução não fechada); segue palpite rotulado.
- reparo de prédio 45 s → **~120 s** (estados 2+3, taxas
  0,0005/0,0007 por tick a ~12 fps).
- trem fase 1 388 s (4.651 frames, hipótese velha) → **239 s**
  (2.881 frames do trem do jogador após o passo de cantar;
  aqui conta do início, adaptação; trem rival 4.321 frames não
  implementado).
- gás duração/raio/reação, taxa de compras, pedras/dano de
  arremesso, vida da van, preso voltando com 30, escala do
  poder percebido/dano da IA, capacidade do pub: **não
  fecharam** nos arquivos lidos — seguem palpite rotulado, sem
  trocar palpite por palpite.
SP: modificação 12 (levantar original; pub do SP sem captura
por área a remover).
Testes: test_mp 775/775, test_app 304/304, verify "Tudo confere"
(261 PASS), smoke SP v3 198/198 (modificação 12).

**Versão 0.8.3** — IA original (Diego aprovou: "Implementa a IA
original: motivações, polícia e rivais"), local, sem upload.
Anger/Fear/Carefulness 0..1 por unidade, tick psíquico 1×/s:
percepção (Carefulness = max(0, E−0,5S), Fear pela média da
ameaça, polícia conta dobrado), contágio de Anger 20%/tick,
ataque espontâneo (Anger > Carefulness, inimigo <10 tiles,
m = (Anger−k·Care)·(10−dist)/10, k=2 contra polícia; faixas
0,2 tijolo / 0,35 andar / 0,6 correr; agressor lembrado corre se
Anger > 0,7) e fuga (motivação (11−dist)·Fear·0,1, corre se
>0,5) competindo com a ordem do jogador, cuja motivação é a
Loyalty (nasce 0,75 — escala 0..100 aqui, início 75). Sem
berserk/pânico inventado (planos stub no original). Polícia/riot
sem fuga/ataque espontâneo; Fear deles pela fórmula MEUnit.
Apanhar sobe Fear/Anger com fatores por classe confirmados;
hooligan descarrega Anger ao bater. Inocente foge pela motivação
(saiu o raio fixo). **Hipótese rotulada:** escala do poder
percebido (atk/100·hp/100) e do dano na reação (dmg/500) — o
slot +0x100 e o argumento de dano não fecharam. Adaptação
declarada: ordem comprometida (saque/compra/torre) e Parar
recente não são sequestrados. Determinismo intacto (sem RNG
novo; snapshot cobre Carefulness). SP: modificação 11, mesma IA
nas unidades do jogador.
Correções do mesmo dia: container empurrável é obstáculo
dinâmico (quem não empurra sai de dentro do sprite; empurrador
único atrás, fora do desenho — bug "bulch bugado no container")
e van da polícia quebrada usa o sprite destruído original
V020T e deixa de receber presos (confirmado nos dados: conjunto
T do Vehicle020 existe como o V022T do Manta).
Testes: test_mp 771/771, test_app 304/304, verify "Tudo confere"
(261 PASS), smoke SP v3 198/198 (modificação 11).

**Versão 0.8.2** — Diego jogando em 21 dez 2026 (16:36–16:43),
tudo local (upload suspenso; ele sobe o zip manualmente e confere
o selo v0.8.2 nos dois aparelhos):
(1) **Colisões da ponte corrigidas com o meio preenchido** —
`colisoes-st1-v0.8.1.json` (v2, st1, 1 free de 28 pontos em
zigzag) substitui a free antiga da ponte do trem nas embutidas da
fase 1 ("você desenhou linhas e esqueceu de preencher o meio");
as outras 7 edições dele ficam. Libera 176 células no MP/História
(contra 63 da linha antiga), conectividade ok. Lição registrada:
área se desenha preenchendo o meio, não só o contorno. SP v3:
modificação 10, mesma troca.
(2) **Automóveis com as direções originais** — o Manta bronze
(único pilotável, regra de Diego) usa V022S0..S7 (8 direções:
0 norte, 2 leste, 4 sul, 6 oeste, mesma convenção das unidades)
conforme a direção do movimento, e V022T0..T7 quando quebrado;
20 pilotáveis (12 MP + 8 História) exportados com D/DT no build.
Veículos-cenário continuam parados. Direção é apresentação
derivada do snapshot (determinismo intacto). SP fase 1 não tem
carro pilotável — registrado na modificação 10.
(3) **Gás lacrimogêneo = dispersão sem dano + som grenade** —
aprovado por Diego ("Corrige o gás: dispersão sem dano + som
grenade"). Confirmado no original: tear gas dano saúde 0 /
consciência 0. Saiu o dreno inventado (burst 20 de consciência,
−10/s consciência, −8/s stamina); a nuvem marca a área pela
duração e quem está dentro reage saindo dela, sem perder vida/
consciência/stamina; polícia/riot imunes. Duração 6 s, raio 55,
alcance 210, cooldown 4 s e a reação de sair andando até logo
fora do raio são **palpite rotulado**, não dado do original.
`grenade.wav` original (2,57 s, Hooligans.x13) entrou no pacote
(139 SFX) e toca a cada disparo, posicionado na câmera.
(4) **Fumaça em partículas** — Diego achou o círculo chapado
feio e sugeriu partículas do emoji 🌫️ a 50% ou fumaça simulada;
entraram partículas desenhadas suaves (branco/cinza claro, ~50%,
nascendo/expandindo/dissipando na área, sem borda dura), visual
local com RNG visual separado da simulação.
(5) **Opção Modelo de tela desativada no smartphone** (Diego
corrigiu: "deixa como tá, só desativa a opção") — rotação fica
como está, sem trava; a opção "Modelo de tela" das Opções some no
layout vertical/smartphone e continua no PC.
Testes: test_mp 760/760, test_app 304/304, verify "Tudo confere"
(261 PASS), smoke SP v3 198/198 (modificação 10).

**Versão 0.8.1** — refinamentos pedidos por Diego jogando em 21 dez
2026 (16:17–16:28), tudo local (upload suspenso; ele sobe o zip
manualmente e confere o selo v0.8.1 nos dois aparelhos):
(1) **Música só no menu inicial** — o `audioloop` do protótipo
single-player toca em loop no menu/lobby (após o primeiro gesto,
respeitando mute/volume) e para ao entrar em missão/partida; missões
sem música de fundo, SFX e canto intactos. No SP v3 a modificação 9
tirou a música de dentro da fase. (2) **Gás lacrimogêneo branco**
opacidade 50%, sem emoji. (3) **Câmera inicial sobre a própria
torcida** para cada jogador (centroide no 1º snapshot, uma vez só).
(4) **Notificações no topo** no smartphone vertical. (5) **Jogo abre
sempre no menu Torcida**. (6) **Fase 1: só duas vans imóveis de
prisão** — os furgões #63/#64 originais (1670,525)/(1570,535), lado a
lado, vida 600, só armazenam presos; quebrar liberta e não é
derrota; a terceira van móvel saiu e o movimento autônomo que
separava o par foi removido. (7) **Área de vitória só na faixa
circulada** junto à entrada da estação (px 480–640 × 320–400),
desenho discreto sobre o asfalto; divergência registrada: gatilho 2
original é `TeamInSector [43,42,15,16]`, palavra de Diego mandou.
(8) **Container só 1 empurrador** ativo. (9) **Ponte do trem**:
embaixo = sprite atrás do trilho com alfa 0,65 (legível), sobre =
na frente. (10) **Colisões editadas por Diego embutidas** na fase 1
(`colisoes-st1-v0.7.12.json`: 8 edições, 6 block + 2 free; 149
células fechadas, 91 liberadas, sem conflito com spawn/portas/
objetivo), sem precisar importar. (11) **Música do Rave**: `u002x`
em loop contínuo enquanto o raver dança (hipótese confirmada por
Diego jogando); canto `u002c` separado. (12) **Todos presos = game
over**, com mensagem do motivo; líder preso com torcida livre segue
resgatável. Testes: test_mp 751/751, test_app 303/303, verify "Tudo
confere" (260 PASS), smoke SP v3 198/198 (modificação 9).

**Versão 0.8.0** — abertura do estágio **0.8 (aprimoramentos de
mecânica)**, aprovado por Diego em 21 dez 2026 depois da primeira
partida multiplayer funcionar na 0.7.12 ("o MP funcionou
perfeitamente"). Primeira entrega do estágio: **canto original
contínuo**. Diego jogando relatou o bug exato: "o canto não fica
contínuo quando eu ativo, ele só canta uma vez e fica em silêncio" —
era o disparo único do evento `chant` com `THROTTLE_MS.chant=4000` por
categoria (o primeiro tipo tocava e bloqueava os outros por 4 s, sem
repetição). Agora é o `HGChantController` do original (análise de
19 dez 2026 em `../../proactivity/chant_audio/ANALISE.md`): **nó
persistente por tipo em loop** (`u001c` rat, `u002c` raver, `u003c`
supporter, `u007c` biker, `u009c` bulch, `u010c` leader, `u012c`
hooligan, ~4,3 s cada, já no pacote), enquanto houver cantor daquele
tipo — **qualquer torcida** (estado `chant` do snapshot, incl. canto
espontâneo de bêbado Beer > 0,3), volume `0,2 + 0,8/(1+e^-n)` pelo nº
de cantores do tipo (fórmula decifrada do exe), posição no **centroide**
com atenuação/pan da câmera (máx ±0,6), para quando o último cantor do
tipo parar/mover/morrer/sair, e silencia ao voltar ao lobby/fim de
partida. Sem throttle matando tipos entre si; evento `chant`/
`drunkChant` não dispara mais som único. Áudio é apresentação local
(fora da simulação/snapshot — determinismo e rede intactos) e respeita
mute/volume SFX das Opções pelo master. **Hipótese rotulada, não
implementada como fato:** `u002x` = som do Rave/boombox do raver (frente
separada); o ponto exato de loop do sample também é hipótese forte
(nó persistente + `Play(1)`), repetimos o arquivo inteiro. **Upload
suspenso por Diego**: 0.8.0 é local (zip pessoal +
alpha_repo/site_staging ressincronizados sem push); ele sobe
manualmente substituindo os arquivos e confere o selo v0.8.0 nos dois
aparelhos. Testes: test_mp 710/710, test_app 283/283, verify "Tudo confere"
(256 PASS), smoke SP v3 148/148 (sem mexer no SP). Prova do bug corrigido no
test_mp: ativar canto misto → 4 nós em loop seguem por 6 ciclos
(~26 s) sem reiniciar/silenciar; mover/parar/morrer para o nó do tipo.

**Versão 0.7.12** — botão "Estou pronto" do convidado (Diego testou a
0.7.11 em 21 dez 2026 15:48 e **conectou**: "funcionou perfeitamente,
porém não existe botão de pronto para o cliente"). Causa: o botão
existia, mas morava na segunda coluna do painel do cliente, abaixo da
lista de salas abertas — no smartphone vertical caía para fora da tela
e o convidado só via a lista. Correção: ao conectar, a sala do
convidado toma a tela (lista de salas sai da frente), jogadores e
configuração visíveis e "Estou pronto" grande, tocável, sem rolagem
escondida nos dois layouts; alterna pronto/aguardando e sincroniza
pelos dois transportes (WebRTC e reserva MQTT), com a lista dos dois
lados refletindo na hora. Anfitrião também alterna o próprio pronto
(botão na sala); Começar libera com 2+ humanos todos prontos e o
motivo continua visível quando falta. **Upload suspenso por Diego**:
0.7.12 é local (zip pessoal + alpha_repo/site_staging ressincronizados
sem push); ele sobe manualmente substituindo os arquivos e confere o
selo v0.7.12 nos dois aparelhos.

**Versão 0.7.11** — reserva pelo servidor de apresentação, LAN enxuto,
versão na lista e sala sem CPU automática (prints/regras de Diego,
21 dez 2026 14:38–14:39). O PC anfitrião continuou gerando **zero
candidatos locais** mesmo na 0.7.10 ("eventos cand 1 · erros ICE 701
staticauth…"), e o celular estava em v0.7.9 contra o PC em v0.7.10.
(1) **LAN de verdade enxuto**: só candidatos host, sem STUN/TURN e sem
espera por relay (Web mantém STUN/TURN). LAN-only não resolve zero
candidatos host — quem resolve é (2) o **canal de reserva MQTT**: tenta
WebRTC primeiro; gathering fechando vazio ou ICE sem abrir em 8 s cai
automaticamente para as mensagens do jogo (as mesmas strings JSON do
DataChannel) pelo broker MQTT público já usado na apresentação, num
tópico por sala + sessão aleatória, **num broker só** combinado entre
os lados (quem recebe assina em todos). Anfitrião continua autoritativo;
snapshot limitado a ~6–7/s com eventos dos quadros pulados mesclados
no próximo; mensagem grande vai em partes de 9 KB (limite de 16 KB);
seq com dedupe/ordem. Status visível "ligação via servidor de
apresentação (reserva)" e diagnóstico com modo + transporte. Segurança:
tópico com código da sala + id aleatório de sessão, sem dados pessoais
além dos que já iam no jogo (nome/time da torcida); no reserva o tráfego
do jogo passa cifrado TLS (wss) pelo broker público — quem souber o
tópico da sessão poderia ler/escrever nele, por isso a sessão é
aleatória e morre com a sala. Convite manual e solo/História intactos.
(3) **Versão na presença**: a lista avisa "sala em vX, tu estás em vY —
atualiza/recarrega" e não entra em silêncio. (4) **Layout**: fora as
linhas duplicadas de rede (uma linha só) e a instrução repetida da sala
criada; erro de entrada inteiro/rolável no vertical. (5) **Sala
multiplayer nasce sem CPU** (regra de Diego): CPU herdada do solo sai
de imediato e em silêncio ao criar a sala; CPU só pelo botão Adicionar
CPU. Solo contra CPU igual. **Prova**: reserva ponta a ponta com broker
mock fiel (join/welcome, start com 2 humanos, snapshot, comando,
mensagem de 25 KB em partes) e por timer de ICE; probe contra broker
real EMQX: 20 mensagens de ~9 KB a cada 150 ms, 20/20 recebidas (o
Eclipse 443 deu timeout daqui). **Sem prova ainda**: a ligação nos
aparelhos de Diego e sessão longa de jogo pelo broker público (limite
de taxa do broker em partida inteira não é garantido pelo provedor).
**Upload suspenso por Diego**: 0.7.11 é local (zip pessoal +
alpha_repo/site_staging ressincronizados sem push); ele sobe o pacote
manualmente, substituindo os arquivos, e confere o selo v0.7.11 nos
dois aparelhos. Testes: test_mp 690/690, test_app 276/276, verify
"Tudo confere", smoke SP v3 130/130.

**Versão 0.7.10** — anfitrião com zero candidatos locais (diagnóstico
real de Diego, 21 dez 2026 13:37, v0.7.9 nos dois aparelhos):
sinalização inteira funcionava (pedido, resposta, ack), o convidado
gerava host/srflx e o anfitrião aplicava 2 remotos, mas o peer do
anfitrião fechou o gathering com **nenhum candidato local**
("candidatos locais nenhum · relay local não · ICE new · gathering
complete") — sem candidato local o ICE nem começa e o convidado fica
com "remotos nenhum". Relay não alocou em nenhum dos dois. O caminho
da sala provado com peers reais (@roamhq/wrtc + broker em memória):
anfitrião gera candidatos, convidado aplica, canal abre — o zero é
do ambiente/configuração do PC, não do fluxo. Correções: (1)
`iceCandidatePoolSize: 0` — com pool o gathering começa na
construção e candidato pré-colhido pode não virar evento
`onicecandidate` em alguns Chrome; (2) se o gathering fechar vazio,
o peer (anfitrião e convidado) é **recriado com configuração mínima
de reserva** (1 STUN + TURN só TCP/TLS 443) antes de a oferta/resposta
sair, com `retry 1` no diagnóstico; (3) username TURN voltou a ser
**só o timestamp** de expiração, formato exato do Nextcloud Talk
para este host/segredo (o `:label` da 0.7.9 nunca foi provado contra
o servidor da Metered); (4) cada URL TURN em entrada própria do
`iceServers`, para um transporte que falha não envenenar o
gathering inteiro; (5) diagnóstico copiável agora leva **erros ICE**
(`icecandidateerror`: código + host + texto, ex. 401/701 do TURN) e
a contagem bruta de eventos de candidato. **Sem prova ainda:**
alocação relay real (UDP/egress bloqueados aqui; no probe wrtc o
erro 701 de DNS/socket do TURN aparece no diagnóstico) e a ligação
no aparelho de Diego — se ainda falhar, o diagnóstico diz o erro
TURN exato dos dois lados. **Upload suspenso por Diego**: 0.7.10 é
local (zip pessoal + alpha_repo/site_staging ressincronizados sem
push); ele sobe o pacote manualmente, substituindo os arquivos.
Testes: test_mp 686/686, test_app 270/270, verify "Tudo confere",
smoke SP v3 130/130; probe com peers reais (@roamhq/wrtc, sala via
broker em memória) abriu o canal com candidatos dos dois lados.

**Versão 0.7.9** — salas duplicadas/fantasma e pacote limpo (prints de
Diego, 21 dez 2026: 3 salas na lista nos dois aparelhos, 2 idênticas
"Minha torcida (Jogador)" Web 2/4, e marcadores de conflito git na
página após o merge manual dele). Causas: presença retained de sessões
antigas/abas ainda abertas anunciando sob códigos diferentes, sem
dedupe por aparelho; expiração lenta (150 s) mantinha sala morta
parecendo viva; contagem de jogadores incluía a CPU (anfitrião + CPU
do solo = "2/4" sem segundo humano); status de sessão anterior
("CPU Bando saiu da sala.") vazava para a tela da lista. Correções:
presença leva `deviceId` persistente do aparelho (não é segredo; abas
do mesmo navegador compartilham) e a lista deduplica por hostId e por
deviceId, valendo o anúncio mais novo; sala sem heartbeat há 20 s — ou
com `ts` parado há 20 s, retained fantasma reentregue a cada
reconexão de broker — sai da lista; fechar/recarregar a aba limpa a
presença na hora (`pagehide`); "sua sala neste aparelho" vale para
qualquer aba do mesmo aparelho; contagem mostra humanos e `(+N CPU)`
separado; status antigo é limpo ao trocar de tela. TURN: username no
formato documentado do coturn static auth (`expiry:label`), host/segredo/
portas 80/443 conferidos na página oficial do Open Relay; watchdog
pós-resposta de 15 s para 30 s (relay aloca devagar); diagnóstico
copiável leva a versão. Pacote conferido sem nenhum marcador de
conflito git (teste varre os arquivos de texto empacotados) — o
conflito estava no merge manual no GitHub, não no pacote. **Sem
prova ainda:** alocação relay real e a ligação PC↔celular no aparelho
de Diego; o diagnóstico copiado dos dois lados (`relay local sim/não`)
é o que decide. **Upload suspenso por Diego**: 0.7.9 é local (zip
pessoal + alpha_repo/site_staging ressincronizados sem push); ele sobe
o pacote manualmente. Botões de iniciar: Começar partida nunca fica
mudo — clique sem condições mostra o motivo; no Briga MP a partida só
começa com **2 jogadores humanos** (regra de Diego, 21 dez 2026; CPU
na sala não conta; Jogar sozinho (CPU) segue separado), validado no
botão e no anfitrião (`canStart/start` com `requireTwoHumans`); guarda
contra mapa de História (st1) vazando para o Começar do MP, que
quebrava o clique. Testes clicando: É CACETE entra na fase 1, solo
começa, MP com 1 humano + CPU recusa com motivo, MP com 2 humanos
começa. Testes: test_mp 680/680, test_app 270/270, verify "Tudo
confere", smoke SP v3 130/130.

**Versão 0.7.8** — efeitos reais do Beer (aprovado por Diego em 21 dez
2026, etapa 3 de 3; análise em `../../proactivity/beer_effects/ANALISE.md`).
**Confirmado nos bytes:** Beer **não é resistência a dano** — o palpite
de −35% saiu (varredura completa: nenhuma leitura de Beer em combate).
Tick psíquico ~1×/s por unidade (escalonado por id, RNG semeado da
simulação — determinístico): Fear/Anger ×0,95; Beer −0,001 (piso 0);
Fear −0,1×Beer (piso 0); Anger +0,08×Beer (teto 1); consciência
×(1−0,001×Beer). No mesmo tick, hardcore+supporter (+chick) com
Beer > 0,3 tem chance 0,01×Beer/s de **canto espontâneo** e, acima de
0,8, chance adicional 0,01×Beer/s de **queda/desmaio**; polícia/
inocente sofrem o tick mas não cantam nem caem de bêbados. Rodada:
**todos** os contidos bebem e entram no divisor (sem filtro de dono);
**parâmetro 7** (`beer drunk`, placar do Drink It!): cada hardcore
contido soma valor/contidos (divisão inteira) ao seu dono, supporter
não pontua. Máximo do slider **€500 confirmado** pela geometria do
widget; fatores corrigidos (chick 2,0; polícia/riot 0,9). Snapshot
traz Fear/Anger. **Hipótese/adaptação rotulada:** Fear/Anger ainda não
alimentam fuga/berserk (limiares de IA abertos — não inventamos);
duração do canto espontâneo (6 s) e da queda (down existente,
levantando com a consciência drenada) são calibração, pois os períodos
dos planos não fecharam em segundos; ritmo/valor da CPU bebendo
continua palpite (o bot original paga €5/unidade até Beer ≈0,5 — não
portado nesta rodada). Mecânica é estágio 0.8 na definição de Diego,
mas a versão fica **0.7.8**: não pular para 0.8 sem multiplayer
confirmado no aparelho. **Upload suspenso por Diego em 21 dez 2026**:
0.7.8 é local (zip pessoal + alpha_repo/site_staging ressincronizados
sem push); ele mesmo sobe o pacote manualmente. Testes: test_mp
662/662, test_app 267/267, verify "Tudo confere", smoke SP v3 130/130
(modificação 7).

**Versão 0.7.7** — soco/chute/arma como no original (aprovado por Diego
em 21 dez 2026, etapa 2 de 3; análise em
`../../proactivity/punch_kick/ANALISE.md`). **Confirmado nos bytes:**
não é aleatório nem alternância — a cada golpe, alvo caindo/desmaiado
leva **chute 10/20** (vence até armado); alvo de pé leva **soco**
desarmado ou **golpe de arma** com grade > 0. Conversões por classe:
líder/hooligan arma→soco no corpo a corpo, suit/chick sempre arma
(mesmo desarmado e com alvo caído), polícia/riot só soco/chute aqui.
Prédio por dentro (SubLoot): hardcore chuta, suit usa arma;
supporter/polícia são stub nesse plano. **Cooldown = duração do move
por tipo** (frames decifrados: soco do hooligan 10, chute 8, faca do
rat 12, arma da chick 8…), sem o cooldown fixo de 0,9 s (palpite
removido) e sem o "desmaiado leva dobro" (palpite removido — o chute
10/20 já é o golpe forte). Animação (P soco/K chute/F arma, via
`atkMove` no snapshot) e som (k/polkick1 no chute, p no soco/arma)
acompanham o gesto; CPU usa a mesma regra pelo mesmo `hit()`.
**Hipótese/adaptação rotulada:** conversão a 12 frames/s; ciclo fino
do desmaio e skin com Attack stub continuam abertos (não inventamos
comportamento para skin); quebrar da porta/van mantém quem já quebrava,
com o gesto confirmado mais próximo (chick arma, resto chute); dano
melee imediato no MP (o delay de 2 frames confirmado só está no SP);
stamina do MP segue escala palpite (chute custa 0,7× do soco, razão
0,07/0,10 original). Mecânica é estágio 0.8 na definição de Diego,
mas a versão fica **0.7.7**: não pular para 0.8 sem multiplayer
confirmado no aparelho. **Upload suspenso por Diego em 21 dez 2026**
("suspenda o upload pra o github, vamos fazendo local"): 0.7.7 é
local (zip pessoal + alpha_repo/site_staging ressincronizados sem
push) até ele mandar retomar; ele mesmo sobe o pacote manualmente.
Testes: test_mp 644/644, test_app 266/266, verify "Tudo confere",
smoke SP v3 118/118 (modificação 6 + arquivo de colisões).
**Editor manual de colisões (pedido de Diego, 21 dez 2026, entra já
nesta 0.7.7):** no depurador F2 (PC/horizontal; no smartphone vertical o
depurador continua desligado), desenhar linhas ⛔ Colisões (bloqueia) /
🟩 Liberar (remove colisão, inclusive da máscara original) e 🧽 Apagar
linhas, nos mapas MP e nas fases da História, com o overlay diagonal
por baixo. **⬇ Exportar colisões** baixa
`colisoes-<mapa>-v0.7.7.json`; **⬆ Importar colisões** lê o arquivo e
aplica na hora. Formato estável v2 (um arquivo por mapa/fase):
`{format:"hooligans-collision-edits", version:2, game:"HooligansRTS",
gameVersion, exportedAt, mapId, mapTitle, map:{id,title,file},
coordinates, counts:{total,block,free}, edits:[{id,
mode:"block"|"free", shape:"line"|"polygon", width:1|2|3,
points:[[x,y],...]}]}` — coordenadas em px do mapa (origem no canto
superior esquerdo, células lógicas 20×10), edições aplicadas na ordem
sobre a máscara (`block` adiciona, `free` remove). Arquivo de outro
mapa ou inválido é recusado inteiro, com o motivo no painel, sem tocar
na partida; o formato antigo `{version:1, maps:{...}}` da caixa de
texto continua aceito se contiver o mapa aberto. As edições **não
persistem sozinhas ao recarregar**: vivem só na sessão (voltar ao
lobby e reentrar mantém) e só voltam importando o arquivo — é esse
arquivo que Diego envia no chat para a edição ser embutida na versão
seguinte. Em partida em rede só o anfitrião edita/importa e transmite
aos convidados (mensagem `debugLines`); cliente só vê/exporta, então
edição local nunca dessincroniza a partida em silêncio. Sem edição
importada, a simulação é exatamente a de antes (determinismo intacto).
Testes do editor: ida-e-volta, outro mapa/inválido recusados e
bloqueio/liberação na simulação em test_mp/test_app (contagens acima);
na árvore 0.7.6, `test_editor_colisoes.mjs` 16/16.

Antes: **0.7.6** — relay de reserva (TURN) de verdade: o host antigo
`openrelay.metered.ca` (usuário/senha fixos `openrelayproject`), usado
desde a 0.7.1, saiu do ar / virou blackhole — a reserva provavelmente
nunca existiu e o ICE ainda gastava tempo tentando o host morto, o que
combina com "answer recebido, ligação direta não abre" nos aparelhos de
Diego. Correção: TURN em `staticauth.openrelay.metered.ca`
(80/443 UDP+TCP e `turns:` 443 TCP), rota documentada hoje pelo Open
Relay, com credencial gerada no navegador a cada peer novo
(username = timestamp de expiração ~1 h, credential =
base64(HMAC-SHA1(segredo público documentado, username)); gerador
síncrono em JS puro, sem depender de `crypto.subtle`, conferido contra
vetor independente Python/openssl). Host morto removido de toda a
lista ICE; STUN Google/Cloudflare mantidos e o ICE continua preferindo
o par direto — relay é reserva nos dois modos LAN/Web. Diagnóstico
copiável agora diz explicitamente `relay local sim/não` além dos tipos
de candidato. Inclui também a 0.7.5 (colisão diagonal), que não tinha
subido ao GitHub. Testes: test_mp 612/612, test_app 261/261, verify
"Tudo confere", smoke SP v3 96/96. **Ressalva honesta:** alocação TURN
real não foi provada daqui (UDP de saída bloqueado na VM de
desenvolvimento); a prova é o diagnóstico com `relay local sim` /
candidato `relay` nos aparelhos de Diego ao entrar na sala.
Antes: **0.7.5** — colisão diagonal isométrica + fim das colisões
fantasma (pedido de Diego, 20 dez 2026: "as colisões devem ser
diagonais, pois o jogo é isométrico. Alguns mapas tem colisões
fantasma"). Causa dos fantasmas: além da máscara KM do original, a
simulação somava retângulos em volta da âncora de cada prédio
(3×4 células) e de cada grade/muro (3 células em linha) — e a
âncora de prédio cai na calçada na maioria dos casos, então o
retângulo bloqueava calçada/rua livre na frente das fachadas, em
escada retangular contra a face diagonal do desenho. Auditoria nos
18 mapas (7 MP + 11 História): células fantasma removidas por mapa
de 81 (st11) a 720 (st7); MP de 120 (mp2) a 455 (mp6) — tabela e
imagens com overlay em `collision_audit/` (`AUDIT.md` +
`<mapa>_colisao.jpg`). Implementação: o build exporta `map.coll`,
polígonos diagonais da pegada de cada edifício/estrutura (inclusive
só-de-tile, como a estação STATION NOORD) e `map.walk` volta a ser
a máscara KM pura; o teste de ponto da simulação bloqueia dentro do
polígono, trata grade/muro/mureta como segmento fino diagonal
(inclinação isométrica ±1/2, 7 px) e interpola a máscara entre
centros de célula (campo bilinear), então a fronteira reta vira
diagonal, o canto livre abre, o canto junto ao prédio fecha sem
atravessar a quina e célula isolada bloqueada (lampião/árvore) vira
losango pequeno. A* continua na grade de centros (determinístico),
com células tocadas por segmento de grade fora da rota; movimento
desliza ao longo da face (inclusive perpendicular na quina) e
unidade presa em canto diagonal sai para o centro andável mais
próximo. Portas/spawns encostados na fachada continuam acessíveis.
Overlay de colisão (tecla C/F2) agora mostra o teste diagonal real
(amostra a cada 5 px) + polígonos em ciano + grades em amarelo.
Testes: test_mp 589/589, test_app 261/261, verify "Tudo confere",
smoke SP 96/96; CPU×CPU termina nos 7 mapas MP (2 e 4 jogadores)
sem unidade dentro de bloqueio. Limite honesto: a prova automática
não substitui a conferência visual de Diego no aparelho — calçadas
em frente a lojas/pubs, quinas, grades/muretas, rio/ponte e estação
da fase 1 são o que ele deve olhar (overlay C/F2 ajuda).
Antes: **0.7.4** — regras de interação de Diego (20 dez 2026):
lojas comuns e residências quebram e invadem com clique direito/
toque simples; clicar e segurar (limiar único de 400 ms, com anel
visual) abre o menu radial (saquear/quebrar/tijolo). Pub, loja de
armas, dope e prostíbulo entram com clique/toque simples; segurar
abre o menu de saque e quebrar — pub ganhou saque/quebra de verdade
(hp/armor como loja comercial, palpite; caixa inteiro, dono
removido, reparo como as lojas). Unidade da polícia custa **€800**
no recrutamento do pub — regra definida por Diego, separada do
dado decifrado do original (preço não estava nos stats). Inocente
não é selecionável (clique/toque, caixa, selecionar todas, grupos)
nem recrutável. Prints do celular: popup do pub sem corte na
direita no vertical, Sobre com O JOGO/CONTROLES visíveis, texto do
solo sem "caixa suspensa" e Dinheiro inicial padrão €1000 forçado
na abertura (navegador restaurava 0).
Antes: **0.7.3** — dois problemas do teste real com dois navegadores
no site publicado 0.7.2 (20 dez 2026). (1) **Convite manual sem
candidato nenhum**: o código saiu como HMP1 com o SDP sem nenhuma
linha `a=candidate` — `compactSdp` devolvia null por falta de
candidatos e o fallback HMP1 empacotava o SDP vazio do mesmo jeito,
com aviso enganoso de "só endereço local". Correções: manual é SDP
fechado — candidatos colhidos por `onicecandidate` são mesclados ao
SDP (`sdpWithLocalCandidates`, o `localDescription` nem sempre já os
traz); gathering que acaba sem candidato nenhum **falha com erro
claro** em vez de gerar código inútil (convite e resposta); código
HMP1 sem candidato é rejeitado ao ler, com o motivo; código velho
some da tela quando a geração falha. (2) **Brokers em portas
não-padrão**: 8081/8884 bloqueadas no ambiente de teste e a lista de
salas nunca carregava, com erro persistente mesmo com a sala aberta.
Correções: **wss na porta 443 primeiro** (Eclipse Projects
`mqtt.eclipseprojects.io:443/mqtt`), EMQX global/CN em seguida
(responderam da VM; Eclipse 443 deu timeout daqui e Mosquitto 443
recusou — a lista é tentada em paralelo e vale o primeiro que
conectar), Mosquitto/HiveMQ de reserva; erro só aparece **se todos
os brokers falharem**, dizendo que tentou todos; um broker caindo
não vira aviso se outro continua conectado; a lista de salas não
morre mais no primeiro erro — avisa e segue retentando em background,
acendendo quando um broker responder. Sinalização real com dois
clientes no EMQX provada daqui; ligação entre os aparelhos de Diego
continua sendo o teste que decide.
Antes: **0.7.2** — a 0.7.1 ainda não conectava PC↔celular de Diego
(os dois em v0.7.1): offer chegava, answer voltava e era aplicado,
mas o ICE/DataChannel nunca abria. Causa estrutural no código: a
sala **não usava trickle ICE** — offer/answer iam como SDP fechado
com saída antecipada do gathering (host+srflx aos 3 s), então se o
TURN respondia depois, o candidato **relay nunca entrava no SDP** e
não havia reserva nenhuma justamente quando o direto falhava. Além
disso o compactador **descartava candidato relay TCP/TLS** (filtro
só-UDP), fechando a reserva das redes que bloqueiam UDP. Correções:
**trickle ICE de verdade via broker** nos dois sentidos (candidatos
conforme surgem, buffer antes da descrição remota, duplicados
ignorados, reenvio periódico contra perda QoS 0, SDP trickle sem
`end-of-candidates`); TURN UDP+TCP+TLS 80/443; relay TCP preservado
também no convite manual, que agora espera até 5 s pelo relay;
**diagnóstico completo e copiável** nos dois aparelhos (etapas,
candidatos locais/remotos, ICE, par selecionado) com botão
"Copiar diagnóstico"; anfitrião avisa com diagnóstico se o jogador
não fechar em 35 s (antes ficava "conectando..." para sempre);
status antigo não vaza entre sessões e diagnóstico não corta mais
no vertical. UDP de saída é bloqueado na VM, então o TURN real não
foi testado daqui; prova aqui é fluxo/trickle com mocks + sinalização
real. A ligação entre os aparelhos de Diego é o teste que decide.
Antes: **0.7.1** — prints de Diego (20 dez 2026, PC + celular): a sala
aparecia, o pedido de entrada chegava ao anfitrião, mas a **ligação
direta WebRTC nunca abria** ("a sala não confirmou a entrada").
Causas no código: (1) modo LAN usava **só candidatos host**, que no
Chrome são nomes mDNS `.local` — muito roteador/Android não resolve,
e sem STUN não havia candidato srflx de reserva; (2) o código de
sinalização levava no máximo **6 candidatos na ordem do SDP**, o que
num PC com várias interfaces/IPv6 cortava o endereço útil; (3) o
**answer era enviado uma única vez** em QoS 0 — perdido, o anfitrião
nunca aplicava a descrição remota. Correções: LAN e **Web** (caixa de
seleção LAN/Web pedida por Diego, no lugar dos botões LAN/Internet)
usam STUN público + **TURN público de reserva (OpenRelay)** — o ICE
prefere o par direto e só cai para o relay (tráfego cifrado DTLS por
servidor de terceiros) se a ligação direta não abrir; até 12
candidatos em rodízio host/srflx/relay com IPv4 primeiro e
`end-of-candidates`; answer **reenviado a cada 2 s até o ack** do
anfitrião; **diagnóstico de entrada numa linha** (etapas + candidatos
+ estado ICE) para o print dizer onde parou; erro de entrada **uma
vez só, inteiro** (antes duplicado topo/rodapé e cortado); Briga MP
horizontal sem status sobre a configuração nem texto cortado no topo.
Sem navegador na VM: prova aqui é código + testes do fluxo (answer
perdido/duplicado, candidatos fora de ordem); a ligação entre os
aparelhos de Diego continua sendo o teste que decide.
Antes: **0.7** — renumeração decidida por Diego (20 dez 2026): o jogo
ainda não tem cara de 1.0, então a antiga 1.0.8 passa a ser a **0.7**.
Rumo: **0.7** estágio de polimento do multiplayer · **0.8**
aprimoramentos de mecânica · **0.9** a definir depois. Conteúdo da
0.7 (antes 1.0.8): prints de Diego no celular (20 dez 2026): "vejo a
sala através de LAN, mas ao clicar em entrar nada acontece" +
sobreposição no Briga MP vertical + botões touch enormes. Causas
provadas no código: (1) a lista **Salas abertas** era recriada a
cada heartbeat de presença (5 s, duplicado por broker) — toque que
começava num cartão removido no meio do gesto não virava clique;
agora `RoomBrowser` só emite quando algo visível muda e o cartão é
reaproveitado entre heartbeats. (2) O status de entrada ficava
dentro do convite manual recolhido, o estado ICE `failed` era
suprimido justamente no join por sala e não havia timeout até o
`welcome`: sinalização respondia, a ligação direta nunca abria e a
tela ficava muda. Agora tocar mostra **Entrando…** no cartão e no
status visível fora do convite manual, sala própria é identificada
("Sua sala neste aparelho"), ICE falho/fechado vira erro legível e
um watchdog (45 s total, 15 s após a resposta da sala) encerra sem
`welcome` com erro e cartão liberado para tocar de novo — nunca
silêncio. (3) Briga MP vertical sem sobreposição: topo/tabs/fluxo
compactos, no modo Criar partida a grade de configuração sai da
frente da sala/jogadores, jogadores em 2 colunas e **Começar
partida** estático no fluxo (não mais sticky por cima). (4) Touch
vertical pequeno e legível: barra de 96 px, botões de 36 px com
fundo escuro e texto branco (Correr, Parar, Cantar, **Selecionar
todas**, Soltar seleção); **depurador desligado no vertical
smartphone** (sem botão touch/HUD, F2/Ctrl+Shift+D e abrir-ao-entrar
não abrem; no horizontal/PC continua igual), com **Selecionar
todas** no lugar do botão Depurador. (5) Print **Fase perdida**:
os botões touch ficavam por cima da tela de fim (z-index 6 contra
overlay sem z-index) cobrindo texto e **Voltar ao lobby**, e o HUD
vertical cortava na direita (**SFX ligado** com `nowrap`
estourando a coluna, segunda fileira fora do painel, infobox/chat
estourando). Agora touch some no overlay de fim e em popup de menu
(pub/loja de armas) e volta ao fechar, overlay de fim fica acima
de tudo no palco, e o HUD vertical usa colunas `minmax(0,...)`,
botões que quebram texto (**Voltar ao lobby** em linha própria) e
infobox/chat rolando por dentro — SFX e demais botões inteiros,
sem corte lateral. Antes: **1.0.7** — versão
visível ao lado de **STORM OVER EUROPE** no título do menu.
Antes: **1.0.6** — multi-broker rápido + enxugamento (Diego, 20 dez
2026, prints PC/celular). Testado de verdade: EMQX responde ponta a
ponta (sala real vista no lobby); Mosquitto/HiveMQ dão timeout desta
rede — e a sinalização esperava TODOS os brokers (timeout de 8 s)
antes de assinar/publicar. Agora `connect()` resolve no **primeiro**
broker que conectar, os demais seguem em background (com nova
tentativa), a presença é **republicada ao conectar cada broker** e o
heartbeat da presença caiu para **5 s**. CSS/JS do `index.html` com
cache-busting `?v=1.0.6` (texto antigo no print era cache). Sala
aguardando compacta no fluxo da coluna, **convite manual recolhido**
como reserva discreta (anfitrião e cliente) e painel cliente
vertical enxuto: lista de salas visível, sem steps/detalhes, botões
menores, nenhum texto de código na tela. **Controles touch novos**
(vertical/smartphone, pedido de Diego): toque seleciona, toque no
chão move a seleção (em inimigo ataca), toque longo abre o radial,
arrastar move a câmera; botões na tela **Correr** (liga/desliga),
**Parar**, **Cantar**, **Depurador** e **Soltar seleção** (como
clique esquerdo no vazio). Mouse segue como no original. Antes:
**1.0.5** — lobby de
salas abertas (Diego, 20 dez 2026, prints do celular: sala não
achada e painel vertical cortado). **Entrar numa
partida** mostra a lista **Salas abertas** ao vivo (time/anfitrião,
modo, mapa, jogadores/slots, LAN/Internet); tocar numa sala entra
direto. **Criar partida** mantém todas as opções anteriores e anuncia
a sala na lista. O código de 4 dígitos saiu temporariamente da
interface (continua interno, como chave da sala). Causa provável da
sala não achada: cada aparelho pegava o primeiro broker MQTT que
respondesse — anfitrião num broker e celular em outro nunca se viam;
agora a sinalização publica/assina em **todos os brokers** ao mesmo
tempo (com dedupe), e presença com relógio do aparelho torto não é
mais descartada. Painel cliente vertical sem corte (linha/lista
dentro da largura do cartão). Antes: **1.0.4** — correção de veículos (Diego, 19 dez 2026): só o
veículo da cor bronze (`Vehicle022-manta`) é pilotável; todos os
outros modelos `HLTCar` (golf, bmwblue, babybenz, jeep, trabant,
2cv, boxer, biker, tram, bus2) são cenário estático com colisão,
sem entrar/dirigir. Restam 20 Mantas pilotáveis nos 18 mapas
(mp1: 8, mp4: 4, st3: 2, st4/st6/st8/st10/st11: 1–2) e 136
veículos-cenário; máscara de colisão inalterada. Van da polícia,
ônibus da fase 1 e container empurrável intactos. Antes:
**1.0.3** — seção Sobre reorganizada para bater com o layout do menu (cabeçalho com selo de versão, grade O jogo | Controles, créditos no rodapé, sem textão nem corte embaixo, nos dois layouts). Antes: **1.0.2** — fechamento: jogo completo conforme os arquivos
originais (4 modos, História 11 fases, sistemas conferidos),
caixa de mensagens/missão menor no lado direito sem atravessar
a tela; **1.0.2**: pegada visual completa da estação de metrô
STATION NOORD da fase 1 (estrutura só-de-tile: via elevada, tubo,
fachada/telhado e trilhos fora da máscara andável, praça livre). Antes: 0.9 polimento/conferência: simulação
**determinística por semente** (`config.seed`, sem `Math.random`
na simulação; IDs de unidade reiniciam por partida), **CPU
estável** (watchdog anti-travamento destrava unidade parada com
ordem de deslocamento, proteção da IA expira em 20 s, CPU×CPU
termina nos 7 mapas em teste com semente fixa), limpeza de
eliminação (serviço/carro) e auditoria do README contra o estado
real. Antes: 0.8 **sala multiplayer por código de 4 dígitos
(0000–9999)**, a parte mais importante para Diego testar celular +
computador: anfitrião clica em Criar partida e aparece o código
gigante; no outro aparelho, Entrar numa partida, digitar os 4
dígitos e Entrar na sala. Sem servidor próprio: broker MQTT
público sobre WebSocket (EMQX, reserva Mosquitto/HiveMQ, anônimo)
só troca a sinalização WebRTC num tópico por código (presença
retained com heartbeat, detecção de código em uso, cliente adota
o modo LAN/Internet do anfitrião); o jogo continua direto P2P.
Quem souber o código pode tentar entrar — senhazinha de sala
entre amigos. **Reconexão básica**: broker reconecta e reassina
sozinho; se a ligação do cliente cair, ele tenta voltar à sala
(5×) e o anfitrião reconhece o aparelho por token guardado,
devolvendo o time (welcome+start+snap) no lobby ou no meio da
partida. Convite manual curto HMP2 continua como reserva.
Ressalva honesta: protocolo testado com broker mock fiel +
codec MQTT + WebSocket mock; broker real ainda não exercitado
neste ambiente — é o teste do Diego no celular+computador.
Antes: 0.7 modos Hold The Cup e Drink It! (manual) selecionáveis
na Briga MP ao lado de Last Man Standing/Strategic Battle. Hold The
Cup: taça no meio do nível (ícone original cup.gif sobre a cabeça de
quem segura), cai ao morrer/desmaiar, roubo no primeiro contato
corporal ao atacar, **1 ponto por segundo** de posse, placar em
segundos. Drink It!: placar é o **dinheiro gasto em cerveja** dos
hardcore dentro do pub (rodada sem hardcore dentro não pontua).
Ambos com limite de score (60/120/300 s de taça; €500/1000/2500 de
cerveja) e de tempo, como no manual. CPU busca/rouba a taça e, no
Drink It!, entra no pub e paga rodadas. Palpites rotulados: raio de
coleta/contato da taça e ritmo da CPU bebendo.
Antes: 0.6 inocentes + caixa dinâmico + estados/reparo.
Decifrado no Logix: caixa do prédio nasce em **€1**, enche com compras
de inocentes de **€10–55**; em prédios especiais (armas/dope/bordel/
pub) só **1/4** da venda vai ao caixa; sem teto achado; saque transfere
o caixa **inteiro** de uma vez. Implementado: inocentes (sprite U000
original) andando pela cidade, comprando nas lojas/pubs acessíveis e
fugindo de briga perto; caixa visível no painel da loja; estados
**intacto → aberto (quebrado) → saqueado → em reparo → intacto**
(caixa volta a €1, dono/upgrade resetam). Palpites rotulados: nº de
inocentes (6–16), ritmo de compra, tempo dentro saqueando proporcional
ao caixa, reparo em 45 s. CPU pobre mira a loja de caixa mais cheio;
no fim da partida (>240 s) CPU para de saquear/recrutar e caça, para
a partida terminar.
Antes: 0.5 prisão/van/riot + código curto HMP2 + auditoria de colisão,
0.4 dope/bordel/break-in, 0.3 consciência+stamina, 0.2 Strategic
Battle, 0.1 História completa (11 fases) + carro-transporte. **1.0 entregue.** Pós-1.0 só se o teste real da sala de 4
dígitos pedir: migração de anfitrião/TURN.
Regra geral de interface (Diego): tudo que era janela flutuante/suspensa vira botão anterior + desenho/item no meio, no centro + botão seguinte — mapa, camisa, emblema, missão da História e qualquer seletor.
Cada rodada sobe a versão no zip, no menu Sobre e aqui.

Projeto **separado** do single-player (`../engine_v3/`, intacto): multiplayer
2–4 jogadores nos 7 mapas multiplayer originais, **Last Man Standing**,
cada jogador com um pequeno grupo de hardcore, a **cor da torcida na camisa**
dos hooligans, **emblema original da torcida** e **SFX originais (pan posicional suave, máx ±0,6) sem música
de fundo**. Rede P2P via WebRTC DataChannel: sala por código de
4 dígitos com sinalização via broker MQTT público (sem servidor
próprio) ou convite manual HMP2 de reserva; LAN (mesmo Wi-Fi, só
candidatos host) ou internet direta com STUN público (sem TURN
por enquanto).
Uso local/pessoal; os dados gerados vêm da cópia original do Diego e não
devem ser publicados.

## Como rodar

- Abrir `index.html` direto do disco (`file://`), ou
- `python3 -m http.server 8000` nesta pasta e abrir `http://localhost:8000/`.

Sem a pasta `data/` gerada (ex.: zip só-código baixado do GitHub), a página
não morre: o menu abre, as 5 funções trocam de painel, Opções/Sobre respondem
e um aviso **“Dados do jogo ainda não gerados”** explica o passo a passo —
colocar a cópia original em `game/`, instalar Python/Pillow/ffmpeg, rodar
`python build/build_mp.py` e recarregar. Começar partida, convidar e entrar
ficam desabilitados com o motivo até os dados existirem.

## Menu principal

Layout do menu original (pedido do Diego em 18 dez 2026): fundo vermelho
com mapa da Europa, título **HOOLIGANS STORM OVER EUROPE**, botões-pílula
verticais à esquerda e painel em forma de escudo à direita, com painéis que encaixam
sem rolagem dentro do escudo. No celular há menu vertical simplificado.
São exatamente 5 funções:

1. **Torcida** (era I.D.): nick do jogador, nome do time/torcida, camisa
   entre as 24 originais e **emblema entre os 22 originais e os 61 escudos brasileiros**
   (`game/Logos/team00..21.bmp`, magenta = transparente), com prévia compacta
   camisa+emblema (emblema/nome menores); camisa e emblema trocam pelas
   setinhas ◀ ▶ com o desenho no centro (opção extra aleatória depois
   da última). **Confirmar** salva o perfil neste aparelho
   (`localStorage`, chave `hooligans_mp_profile_v1`) e sincroniza com a sala;
   o perfil salvo é restaurado ao abrir. Camisa e emblema não repetem: se
   houver conflito, o anfitrião atribui o próximo livre e avisa na tela. A
   CPU recebe camisa e emblema distintos.
2. **História** (era Season): as 11 fases do modo história single-player na
   ordem dos arquivos — Going Dutch, France, Contained in England, Urban
   Violence, High Land, Massive Kill, Italian Blowups, La Rue de Grande
   Vitesse, Costa del Party, City's Blowback e a fase 11 (sem título no
   arquivo, rotulada assim). **As 11 fases são jogáveis aqui** (botão **É CACETE**),
   solo contra a torcida rival da CPU, com mapa, unidades, polícia e
   dinheiro originais de cada arquivo. Objetivo de cada fase vem dos
   gatilhos decifrados, com confirmado separado de adaptado no briefing:
   proteger o ônibus com timer + toda a torcida na área (1), área-objetivo (2, 3, 7, 11), quebrar prédios (4, 5, 6, 10),
   eliminar hardcore rivais (8) e dominar 3 pubs com limite de tempo (9).
   Derrota ao perder os líderes. O trem da fase 1 chega com timer
   (TriggerTrainArrival). O painel
   mostra só a missão escolhida, com setinhas ◀ ▶ e a miniatura da
   fase no centro.
3. **Briga MP** (era Riot): o lobby multiplayer inteiro no escudo — tipo de
   jogo **Last Man Standing**, seletor de rede **LAN / Internet (STUN)**
   (vale para anfitrião e cliente, persistido neste aparelho), modos
   **Jogar sozinho (CPU)**, **Criar partida** (anfitrião/servidor) e
   **Entrar numa partida** (cliente), níveis MP1–MP7 com os nomes
   originais e prévia, líderes (padrão 1 = grupo de 6), dinheiro inicial
   (padrão 1000), slots 2–4, polícia neutra liga/desliga, jogadores na
   sala, convite/resposta por código, pronto e **Começar partida sempre
   visível sem rolagem** (fixo no rodapé da coluna da sala). **Voltar ao
   lobby cai neste painel.**
4. **Opções** (era Options): **som** — SFX ligado/desligado e volume dos SFX
   persistidos (tecla **M** continua, sem música de fundo) — e toggles reais
   de mostrar o overlay de colisão e abrir o depurador F2 ao entrar na
   partida, também persistidos. Não há controles de velocidade de jogo nem
   de rolagem.
5. **Sobre** (no lugar do Exit, sem sair do jogo): o que é o projeto,
   créditos/estado e resumo de controles.

As imagens do menu são geradas no build em `data/menu/` (fundo, título,
escudo, 5 botões em português nos estados normal/ativo, arte de cada painel
e folha de conferência `menu-check.png`) a partir dos assets de menu da
cópia original — `mnback1024.bmp` (mapa; o vermelho é o tint do menu),
formas `mnbtidc/mnbtseasonc/mnbtriotc/mnbtoptionc/mnbtexitc.bmp`, máscaras
`.a13` `MNBTID/MNBTSEASON/MNBTRIOT/MNBTOPTION` (ícones), `mntmp.bmp`
(forma do escudo), `MNSEASON/mnphead/mnpriot.a13` (arte dos painéis) e
`mncredits.bmp` (Sobre). Os prints do Diego não são usados como asset; os
rótulos em português são redesenhados sobre as formas originais.

**Regra de caminho das imagens do menu (empacotamento):** toda imagem do
menu entra por `<img src="data/menu/...">` no `index.html` — fundo, título,
escudo, botões normal/ativo e artes dos painéis — e **nunca só por
`background-image: url("data/menu/...")` no CSS**. Na página empacotada os
arquivos ficam sob `assets/` (dados em `assets/data/`) e o empacotador
reescreve os `src` do HTML, mas o CSS pode ser servido/embutido com outra
base e o `url()` quebra: foi assim que em 18 dez 2026 os 5 botões ficaram
clicáveis mas invisíveis. Cada botão também tem rótulo em texto visível
(`.menuBtnLabel`) sobre uma pílula desenhada em CSS, e imagem que falhar é
escondida (`data-fallback-hide`): mesmo sem nenhuma imagem, o menu continua
legível e clicável.

## Como jogar em LAN ou pela internet (passo a passo)

Não há servidor de sinalização nem conta: a ligação é feita trocando dois
códigos de texto por fora (chat, WhatsApp, pendrive…), uma vez por jogador.
O seletor **LAN / Internet (STUN)** da Briga MP decide o tipo de ligação e
fica salvo neste aparelho; anfitrião e convidado precisam estar no mesmo
modo (o código leva o modo e divergência é avisada, não falha muda).
Código LAN antigo, sem campo de modo, continua aceito em LAN.

- **LAN**: `iceServers` vazio, só candidatos host da rede local. Os dois
  aparelhos precisam estar na mesma rede (Wi-Fi/cabo).
- **Internet**: WebRTC com STUN público bem conhecido
  (`stun:stun.l.google.com:19302`, reserva `stun1` do Google e
  `stun:stun.cloudflare.com:3478`). Ao gerar convite/resposta a tela mostra
  “descobrindo endereço público (STUN)…”, espera a coleta ICE terminar
  (timeout de 8 s) e o código já leva o candidato público **srflx** — por
  isso o código fica maior, mas continua copiar/colar. Privacidade: o STUN
  só ajuda a descobrir o seu endereço público, que vai dentro do código
  que você mesmo envia ao outro jogador; **nenhum dado do jogo passa por
  servidor**. Sem TURN nesta rodada: NAT fechado/CGNAT pode impedir a
  ligação direta — se nenhum srflx aparecer, a tela avisa e gera o código
  mesmo assim para tentar; TURN seria o plano B, ainda não implementado.

1. **Cada jogador abre a sua cópia** desta página no seu aparelho e
   seleciona o mesmo modo de rede. Abra por `file://` ou
   `http://localhost` — **não** por `http://IP-da-LAN`: o navegador só
   libera WebRTC em contexto seguro, e IP de LAN em http não é.
2. Anfitrião: escolha mapa/config e clique **Criar partida** — o convite
   é gerado e **já copiado**; envie ao outro jogador. Botões chamativos
   **📋 Copiar convite** e **📥 Colar resposta**; o código longo fica
   escondido atrás de detalhe opcional. (Para o 3º/4º jogador, **Gerar
   outro convite**.) Erros de WebRTC aparecem como aviso curto na tela.
3. Convidado: **Entrar numa partida** → **📥 Colar convite** → **Gerar
   código de resposta** (a resposta já é copiada) → devolva ao anfitrião.
   Se a área de transferência for bloqueada, o campo manual abre sozinho.
4. Anfitrião: **📥 Colar resposta** → **Conectar**. O jogador aparece na sala;
   ele marca **Estou pronto**. Repita os passos 2–4 para o 3º/4º jogador
   (um convite novo para cada um) e/ou adicione CPU.
5. Anfitrião clica **Começar partida**. Chat no jogo: tecla **T**, Enter envia.

Topologia estrela: clientes ligam só ao anfitrião, que valida comandos por
dono, simula tudo (20 Hz) e transmite snapshots; clientes interpolam —
protocolo e autoridade iguais em LAN e Internet. Se um cliente cair, a CPU
assume o time dele e a partida continua; se o **anfitrião** cair, a partida
acaba para os clientes (sem migração de host nesta versão) e quem caiu não
reconecta. Teste real entre redes diferentes ainda é pendente (a rede foi
verificada com mock fiel do protocolo e mock de `RTCPeerConnection`).

## O jogo

- **HUD dentro do jogo** (layout do manual/prints, desenhado na página do
  jogo, não página nova): molduras metálicas azul-acinzentadas, faixas
  laranja e infobox preta. Canto superior esquerdo: **retratos dos seus
  líderes** (originais `ifup10.bmp` recortados) com grupo e barra de vida —
  esquerdo seleciona líder+grupo, direito centraliza a câmera, alça
  recolhe/expande. Inferior esquerdo: **dinheiro € acima do minimapa**;
  minimapa com prévia do mapa, pubs/lojas de armas, pontos por time e
  **retângulo branco da câmera** — esquerdo centraliza, direito manda a
  seleção mover para lá. Inferior central (**infobox**): retratos das
  unidades selecionadas (`ifup*` por tipo) com barra de vida (só saúde: o
  MP não modela consciência, sem segunda barra falsa), pips de arma;
  clique seleciona só aquela, Ctrl+clique tira da seleção; contexto de
  unidade/pub/loja/loja de armas/torre com os botões funcionais de sempre
  (recrutar, comprar arma/munição, sair da loja, selecionar quem está
  dentro, parar). **Menu do pub próprio em janela popup no centro da
  página** (pedido do Diego): esquerdo num pub da sua torcida abre o
  popup sobre o mapa, no visual do HUD (moldura metálica/faixa laranja),
  com botão **×** e **Fechar** (Esc também fecha e volta ao jogo); o jogo
  continua atrás sem pausar (solo e LAN), o HUD inferior segue visível,
  clique fora é capturado pelo popup e nunca vira ordem de movimento, e
  o conteúdo atualiza ao vivo (caixa, renda, disputa; se o pub mudar de
  dono o popup fecha avisando). Pub neutro/inimigo clicado continua só
  com a informação no infobox, sem popup de recrutamento. **Texto
  flutuante sobre o bar capturado** (pedido do Diego): só no hover do
  mouse sobre o bar — no pub da sua torcida, “Clique para abrir” flutua
  acima do prédio com seta animada apontando para a porta; no pub rival
  flutua o nome da torcida dona; pub neutro sem texto e sem hover nada
  aparece. Só desenho — não bloqueia cliques, some com o popup aberto e
  com o depurador/overlay de colisão ligados. Os botões do popup têm DOM
  estável entre snapshots (só textos atualizam), para o clique completar.
  **Dois modelos de layout, sem rolagem nos painéis**: horizontal
  (desktop/paisagem 16:9, ex. 1920×1080/1366×768: botões-pílula à
  esquerda e escudo à direita como no original, e todas as janelas —
  Torcida, História, Briga MP, Opções e Sobre — encaixam na tela sem
  barra de rolagem, com grades compactas e **setinhas ◀ ▶** para
  mapa/camisa/emblema/missão (desenho no centro, sem janela
  flutuante/lista);
  convite P2P simples com Copiar/Colar e código em detalhe opcional,
  sem cobrir o Começar partida, que fica visível sem rolagem; avisos
  curtos e explicação P2P atrás de detalhe) e vertical
  (smartphone 9:16 em pé, ex. 390×844/412×915: menu inicial simplificado
  próprio — título menor, sem subtítulo, 5 funções compactas em grade —
  painel ocupando o resto, **mapas só pelos nomes** nas setinhas,
  sem miniaturas, para não pesar no Android; todas as opções também
  sem rolagem; mapa com a
  maior área, HUD compacto com alvos de toque ≥40px e depurador cabendo
  na largura; **popups do pub e da loja de armas ocupam a tela inteira**
  nesse modelo, sem margem, com **× grande fixo no canto superior
  direito**, fontes maiores e botões ≥52px para leitura/toque no
  smartphone, sem imagem lateral nem corte — no horizontal os popups
  seguem centrais de 620px, inteiros na tela, recrutamento em grade e
  sem a imagem borrada ocupando metade). Troca automática pela proporção da janela ou
  forçada em Opções → Modelo de tela (Automático/Horizontal/Vertical,
  persistido). Painel do pub: **PUB**, dono/neutro/disputado
  (os dados não trazem nome próprio do pub, então nenhum nome é inventado),
  ícone de cerveja, renda real **€300/min** para o dono, estado
  livre/dominado/sendo dominado/sem acesso, % de captura, unidades suas na
  porta, botão **SELECIONAR TODOS** e recrutamento — sem “GOODS: €500”
  inventado. **Pub por dentro**: direito no seu pub (ou Entrar com a
  seleção no popup) manda as unidades entrarem e desaparecerem dentro,
  com lista de quem está dentro (Beer %), sair/selecionar e capacidade
  **12 (palpite declarado** — número não achado nos registros/manual).
  **Rodada de cerveja** pelos dados decifrados do Logix: slider em euros
  padrão €50, passo €50, máx €500 (confirmado, 0.7.8), debita do
  jogador, 1/4 vai ao caixa do pub, `SupporterBeer` acumula e cada €100
  gera 1 supporter (resto guardado); **todos** os contidos ganham `Beer`
  por fator da classe × (valor/contidos) × 0,02, teto 1,0, sem curar
  vida. Beer **não reduz dano** (confirmado, 0.7.8): mexe em
  Fear/Anger/consciência no tick psíquico e faz bêbado cantar/cair
  sozinho — ver topo deste README.
  Indicador de embriagado é o emoticon **DRUNK original**
  (`drunkicn0002-0010`, fumacinha amarelo/branco do manual EMOTICONS)
  sobre a unidade com Beer ≥0,25 — não há animação corporal de bêbado
  nos conjuntos U0xx (ações S/W/R/F/P/K/D/H/U/C). Inferior direito: janela de mensagens/chat (**T**) e
  contadores **FRAGS** (inimigos mortos pelo seu time, contados no sim e
  levados no snapshot) e **#UNITS** (hardcore seus vivos) em dígitos
  verdes estilo LED, mais Parar/SFX/**🛠 Depurador**/Voltar ao lobby. Placar dos times
  continua no topo com emblema/camisa/€/hardcore/frags. **Espaço**
  recolhe/mostra a barra inferior (como no manual), sem quebrar
  chat/depurador; no celular o HUD empilha compacto sem overflow e os
  botões continuam tocáveis. A página ocupa a **tela inteira**
  (`100dvh`, sem rolagem): o canvas fica com o espaço acima do HUD e
  redimensiona com a janela (sprites 1:1, backing pelo
  `devicePixelRatio`), então em 1920×1080 o HUD aparece inteiro dentro
  da janela e recolher com Espaço devolve a área ao mapa.
- **Menus menores**: radial e popups (pub e loja de armas) a 75% do
  tamanho anterior, e os botões do radial mais 10% menores
  (119px/43px, ícones 38px), com alvos de toque ≥40px no vertical.
  **Menu radial da loja**: **clique com o botão direito** numa loja
  acessível com seleção sua abre na hora os 3 botões circulares laranja
  originais (`brck.bmp`, `loot.bmp`, `att.bmp` e versões claras), sem
  nenhum texto sobre o mapa, igual ao original — **jogar tijolo**,
  **assaltar €** (no meio) e **quebrar sem assaltar** (punho), com o
  significado em `aria-label`/`title`. Clicar num botão executa;
  clique fora ou **Esc** cancela;
  **Ctrl+botão direito assalta € automaticamente**, sem abrir o menu. Na **loja de armas intacta**, direito simples entra para comprar (nunca assalta sozinho) e **segurar o botão direito** abre o radial para assaltar.
  O **menu de contexto do navegador é suprimido em toda a área do
  jogo** (canvas, radial e ícones com `draggable=false`, popups, HUD,
  minimapa e retratos), sem quebrar o clique direito de ordem.
  No toque, segurar o dedo na loja abre o radial e tocar no botão executa.
  **Canto (chant)**: segurar o botão direito no chão (ou numa unidade
  selecionada) abre radial mínimo só com o botão original de canto
  (`ibtchant.gif` do manual); direito simples continua andando e
  Ctrl+direito corre. Quem canta para no lugar fazendo a animação C —
  a primeira do conjunto de cada tipo (C5 líder/hooligan/raver/biker,
  C3 rat/supporter, C4 bulch), conferida contra a tirinha do líder que
  Diego mandou. Manual: cantar sobe a lealdade do grupo/supporters, e
  a dos supporters só sobe com líder cantando perto — implementado
  (inicial 50, +2/s num raio de 260px, teto 100; taxa/raio/inicial são
  palpites declarados, sem deserção ainda). **Som do canto (0.8.0)**:
  um `uNNNc` por tipo em loop contínuo enquanto cantarem (nó por tipo
  do `HGChantController` original, volume pelo nº de cantores,
  centroide/pan) — corrigido o disparo único que cantava uma vez e
  silenciava; `crowd01–10` seguem fora (multidão de luta/ambiente,
  outro controlador). Mover/atacar cancela o canto e o som. Assaltar é o comportamento de
  sempre (quebrar, entrar, desaparecer dentro, saquear, sair ao esgotar).
  Punho ataca/quebra a loja **sem entrar nem pegar o dinheiro**; a loja
  quebrada continua com o saque disponível para assaltar depois. **Pedra
  na mão** (regra de Diego): só apedreja quem clicou na área de
  torre/pilha, entrou em posição e saiu com a pedra — passar por
  cima da área não coleta. **1 pedra por boneco**, jogou acabou e
  volta à torre para pegar outra (na torre recarrega na própria
  pilha, como torre de defesa, com a **área de limite visível** ao
  redor da pilha). Quem
  carrega pedra mostra o **símbolozinho original sobre a cabeça**; sem
  pedra o botão do radial fica desabilitado e esmaecido (motivo só no
  `title`). Com pedra dá para apedrejar prédio (radial) e inimigo (ordem
  de ataque à distância), consumindo a pedra, com projétil e som `brick`
  originais. Comandos validados no
  anfitrião; clientes veem o mesmo estado; a CPU continua assaltando.
- **Mapas** (todos os de `game/MPlevel`): MultiMayhem 3000×1440, Small Brawl
  2320×1080, River Crossings 3200×1960, Violent Forces 2560×1800,
  Island Hopping 3200×1600, Mixing up 3200×1600, OperationMarket 2320×1160.
- **Spawn** nos pontos originais de cada mapa (slots Player1–4 do arquivo
  `Level`); cada líder começa agrupado com um de cada hardcore:
  Leader, Rat, Raver, Hooligan, Biker, Bulch (6 por líder).
- **Colisão do mapa**: prédios, muros, grades, containers, carros, árvores
  e o rio bloqueiam — os bonecos dão a volta pelo A*, e as pontes
  continuam atravessáveis. A máscara vem do `HLKnowledgeMap` original
  completo: terreno andável (byte2 ∈ {0,1,2,64}) **e** dentro de um setor
  de navegação (byte3 ≠ 255) **e** sem ocupante/pegada de objeto na célula
  (byte0|byte1<<8 = 0). Só o terreno deixava 92–99% do mapa andável; com a
  fórmula completa são 57–83% por mapa. Por cima dela, a **pegada/base de
  todo edifício** (paralelogramo atrás da fachada, profundidade 40px —
  ajuste nosso declarado) também bloqueia: nenhum sprite de
  prédio/loja/casa é atravessável, nem pela base cinza. Auditoria de
  terreno nos 7 mapas: o losango **cinza-esverdeado** onde vão os sprites
  é o byte2 com bit 32 e o **rio** é o byte2=3 — zero células andáveis
  dos dois; ponte/passagem é byte2=64 e continua andável. Spawns e portas
  acessíveis ficam fora da pegada, no componente principal das rotas. Clicar dentro de prédio/rio manda
  para a célula andável mais próxima, sem atravessar parede. Tecla **C**
  alterna o overlay de conferência (vermelho translúcido = bloqueado;
  rosa = loja/pub sem acesso), desligado por padrão.
- **Depurador pelo botão 🛠 Depurador no HUD, F2 ou Ctrl+Shift+D**
  (botão visível junto de Parar/SFX/Voltar ao lobby, com estado
  ativo/inativo, para editar o mapa jogando; atalhos com `preventDefault`
  funcionam mesmo se a opção de abrir ao entrar estiver desligada;
  `~` continua selecionando todos). Como o do single-player,
  adaptado: paleta ao lado do
  canvas — ⌂ Início, ⛔ **Colisões (linha)**, 🟩 **Liberar (linha)**,
  🧽 Apagar linhas, camadas 🏪 Lojas / 🍺 Bares / 🧱 Tijolos / 🔫 Armas, largura
  1/2/3 células, Desfazer (Ctrl+Z), Limpar linhas do mapa e
  Exportar/Importar colisões (arquivo JSON). A ferramenta de colisão desenha uma **linha**
  (clique esquerdo marca pontos, Enter/clique duplo termina, Esc cancela,
  direito tira o último ponto): **a linha define onde ficam os quadrados
  vermelhos** — as células 20×10 atravessadas pelos segmentos, com prévia
  ao vivo. Liberar faz o inverso (apaga quadrados vermelhos, inclusive da
  máscara original, para corrigir onde ela errou); Apagar linhas apaga a
  linha inteira clicando nela. Máscara final = original + linhas `block`
  − linhas `free`, aplicadas na ordem. Vale na hora (A*/LOS/snap
  recalculam, quem ficou dentro de quadrado novo é empurrado para a
  célula livre mais próxima, caminhos replanejam). O painel avisa se as
  linhas desconectarem algum spawn ou porta de pub acessível, sem impedir
  a edição. **Só o anfitrião edita**: aplica na simulação autoritativa e
  transmite aos clientes (mensagem `debugLines`; as linhas também vão no
  `start`); cliente abre o depurador só para ver, com as ferramentas
  desabilitadas. Exportar/Importar colisões usa arquivo JSON por mapa
  (formato v2 no topo deste README); as edições vivem só na sessão
  (voltar ao lobby e reentrar no mapa mantém) e NÃO persistem ao
  recarregar — só voltam importando o arquivo exportado. Solo pausa
  com o depurador aberto;
  em partida em rede a simulação continua enquanto o anfitrião edita. Linhas vindas do
  peer/importação são validadas (modo, limites de linhas/pontos/coordenadas)
  antes de aplicar/renderizar.
- **Camisas**: as 24 `mnshirt00..23.bmp` originais (6 cores × 4 layouts)
  recolorem o torso dos sprites em runtime, amostrando o padrão da própria
  imagem da camisa e preservando sombreamento, pele, cabelo e calça
  (máscara por tipo em `recolor.js`; conferência em `data/recolor_check.png`).
  Placar no topo na cor da camisa, com hardcore vivos, como no manual.
  O atlas vai embutido em `data/sprites.js` (data URI): em `file://`,
  ler pixels de imagem local para recolorir lançava SecurityError
  (canvas tainted) e abortava o desenho, deixando prédios como pegada
  preta; a recolorização também é blindada com fallback ao sprite
  original, nunca derrubando o render.
- **Emblemas**: os 22 `team00..21.bmp` originais + 61 escudos de torcidas
  brasileiras nas categorias de Diego (ver topo), escolhidos no perfil e
  sincronizados na sala como a camisa. Aparecem na lista de jogadores, no
  placar (ao lado da camisa), na frente do pub dominado (substituindo a
  antiga marcação elíptica colorida no chão), sobre a loja sendo saqueada
  e na tela de vitória. Durante a captura de um pub neutro, o emblema do
  time que está dominando aparece semitransparente na frente e ganha
  opacidade com o progresso. Conferência em `data/emblems_check.png`.
- **SFX sem música**: efeitos originais (130 sons gerados de
  `Hooligans.x13`/`resource.x13`): vozes `hsNN` de selecionar/mover/lutar/
  entrar/saquear/morrer por tipo de unidade, efeitos `uNNN` de golpe/morte,
  vidro/alarme de loja, sino de pub/recrutamento/compra, tiro
  (`shotgun`), arremesso (`molotov`/`bomb`), explosão (`explode`), clique
  de UI e chat — e o **canto contínuo por tipo** (`uNNNc` em loop
  enquanto a ação estiver ativa, 0.8.0; única exceção ao pontual,
  como no original).
  **Nada** de `audioloop`, `fightloop`, `stadium`, `crowd` contínuo nem
  trilhas de vitória/derrota — nem no lobby, nem no fim da partida.
  O som desbloqueia no primeiro clique/tecla; botão **🔊/🔇 SFX** (em
  Opções e no jogo) e tecla **M** ligam/desligam, e o **volume dos SFX** é
  ajustável em Opções — mudo e volume persistem no navegador. Sons do mundo são
  posicionais (volume/pan pela câmera) com limite para não estourar em
  briga grande; eventos do anfitrião tocam também nos clientes, e a voz de
  selecionar/mover toca só para quem deu a ordem.
- **Velocidade**: movimento de todas as unidades (jogadores, CPU,
  supporters e polícia) a **0,5×** do anterior (`MOVE_SPEED_MULT=0.5` em
  `sim.js`); correr mantém o multiplicador relativo. Câmera, combate e
  captura não mudaram.
- **Pubs**: ficar na porta sem contestação domina o pub; rende **300/min**
  ao dono (manual) e recruta (supporter e hardcore) com dinheiro, clicando
  no pub. Pub com fachada sobreposta/sem piso plano à frente é só cenário
  (**sem acesso**): não domina nem recruta. É 1 dos 38 (Mixing up); os
  outros 37 são acessíveis.
- **Prédios, casas e lojas saqueáveis** (regra de Diego): todo sprite de
  edifício no mapa — loja comercial, casa, prédio genérico, delegacia,
  bordel, loja de dope e hotel — é saqueável com o radial
  pedra/€/punho, respeitando o acesso pela fachada. Armour pelos
  registros/manual (comercial 0,6; residencial 0,5; dope 0,9; demais
  0,5 padrão declarado) e **caixa dinâmico** (0.6: nasce €1, enche
  com inocentes, saque integral; loot fixo aposentado). Acessíveis: MultiMayhem
  26/50, Small Brawl 13/30, River Crossings 30/43, Violent Forces 35/42,
  Island Hopping 6/6, Mixing up 73/74, OperationMarket 31/45
  (**214/290** prédios genéricos, além das lojas comerciais). Pub e loja
  de armas mantêm a função especial. CPU pobre só saqueia loja comercial
  e polícia não quebra prédio genérico.
- **Lojas** (`Shop*`) — só é furtável a loja com a **face para um piso
  plano**: fachada baixa livre de gráfico sobreposto (muro em ruína, outra
  loja/pub/prédio, grade, container) com piso andável logo à frente.
  Loja com gráfico sobreposto é só cenário (**sem acesso**): não é
  clicável/saqueável, sem indicador de saque, a CPU ignora e ordem direta
  é recusada com aviso. Acessíveis por mapa: MultiMayhem 29/39, Small
  Brawl 9/10, River Crossings 59/64, Violent Forces 32/33, Island Hopping
  100/100, Mixing up 48/48, OperationMarket 51/53 (**328/347** no total;
  as 19 sem acesso incluem as atrás do muro do rio no MultiMayhem, atrás
  de outra loja/pub e fachadas fora da borda do mapa). Árvore/lampião/
  poste/banco na frente não tiram o acesso. **Saque dentro da loja**:
  botão direito quebra a
  vitrine do lado de fora; assim que quebra, as unidades com ordem de saque
  **entram pela porta e desaparecem do mapa**, saqueando lá dentro até o
  caixa acabar (saque integral do caixa dinâmico, 0.6). Ao esgotar,
  saem automaticamente pela porta. A loja mostra o emblema/cor do time
  saqueando, quantos estão dentro, quanto resta e uma barra de progresso.
  Quem está dentro não aparece no mapa/minimapa, não pode ser atacado nem
  pela polícia, não captura pub, mas **conta como vivo** para o Last Man
  Standing. O dono clica na loja para ver o estado e usar **Sair da loja**
  ou **Selecionar quem está dentro**; ordem de mover/parar também faz sair
  antes de esgotar (`~`/grupo selecionam incluindo quem está dentro).
  Loja ocupada por outro time não mistura: ordem nova é recusada com aviso,
  e quem já tinha ordem antiga espera fora até liberar. A CPU entra, saqueia,
  sai ao esgotar e não fica presa (inclusive quando assume um time que caiu).
- **Loja de armas** (`HLTWeaponShop`, marcador 🔫 na porta): são as 27 do
  arquivo — MultiMayhem 4, Small Brawl 1, River Crossings 5, Violent
  Forces 5, Island Hopping 4, Mixing up 4, OperationMarket 4. Vale o mesmo
  critério de fachada das lojas/pubs: **26 acessíveis**; 1 carro de armas
  em OperationMarket tem a fachada sobreposta e é só cenário (ordem
  recusada com aviso). Botão direito com unidades selecionadas manda
  entrar: elas vão à porta e **desaparecem dentro do estabelecimento**,
  como no bar/loja saqueada (não renderizam, não são alvo, não capturam
  pub, contam como vivas). É serviço **neutro, sem dono**: vários times
  podem estar dentro ao mesmo tempo, e o painel só mostra as suas.
  Clique esquerdo na loja abre o painel: cada unidade sua lá dentro com
  tipo, arma/nível atual e botão **Comprar** do próximo nível (nome em
  português, dano e preço), **Comprar munição** para líder/hooligan,
  **Sair da loja** e **Selecionar quem está dentro**; mover/`X` também faz
  sair, `~`/grupo incluem quem está dentro. Compra é autoritativa no
  anfitrião (unidade sua, dentro daquela loja, nível < 3, dinheiro
  suficiente; sem dinheiro/nível máximo recusa com aviso). Armas dos
  registros do jogo (manual `unitsHC.html` + `HLWeapon` no Logix.dll),
  3 níveis, dano de **saúde** (o MP não modela consciência) e preço por
  nível: Líder **Pistola** 100/170/400 (€700/1000/1500, à distância, usa
  munição), Rat **Faca** 10/15/20 (€25/50/100), Raver **Cassetete**
  10/15/20 (€25/50/100), Hooligan **Explosivos** 60/100/150
  (€250/750/1500, arremesso em área, usa explosivos), Biker **Corrente**
  15/25/30 (€50/100/150), Bulch **Clava** 20/30/42 (€50/100/150).
  Supporter/polícia não compram (manual sem compra; preço 0 nos registros).
  Corpo a corpo com arma usa o dano da arma no nível (com defesa) em vez
  do ataque base; nível aparece em pips dourados sobre a unidade e na
  info da seleção. Líder com pistola atira à distância (projétil rápido,
  som `shotgun`, consome munição, respeita linha de visão — não atira
  através de prédio); hooligan arremessa explosivo em arco (som
  `molotov`/`bomb`, explosão `explode` em área no raio do nível, consome
  explosivo). Sem munição/explosivo, os dois voltam ao corpo a corpo base.
  Munição custa **€666** (`AmmoCost()` do Logix). A CPU, com pub dominado
  e caixa sobrando, manda até 2 unidades sem arma (as mais baratas)
  comprar o nível 1 e sair — ninguém fica preso dentro.
- **Torre de tijolos (Brickturret)**: os entulhos/pilhas de tijolos do mapa
  (`BrickB701-bricks20..27`) são posição de torre. Botão direito numa pilha
  ou no chão dentro da área mostra **apenas o botão do tijolo** (desenho
  original, sem texto, mesmo tamanho do radial da loja; sem seleção ele
  aparece desabilitado/esmaecido; Esc/clique fora cancela; toque longo no
  mobile faz o mesmo). Clicar no botão manda as unidades selecionadas para
  slots ao redor dela (anel externo se forem muitas); ao chegar, ficam
  **paradas**,
  sem perseguir por aggro nem sair para brigar corpo a corpo, arremessando
  tijolos em arco no rival mais próximo dentro do alcance (projétil visível,
  voz/som de tijolo, dano com defesa). Ordem manual de atacar alvo fora do
  alcance só foca: não sai da torre. Botão direito fora da área (mover,
  dominar pub, saquear loja) sai da torre e executa a ordem; `X` sai da
  postura ficando no lugar. Pilha ocupada por um time **não mistura**:
  ordem de outro time é recusada com aviso (ataque os ocupantes ou escolha
  outra pilha). Polícia neutra nunca é alvo automático da torre — só por
  ordem manual explícita. Em torre não captura pub. A CPU deixa 2 defensores
  numa pilha perto de pub que domina e, se só restarem defensores sem alvo
  ao alcance, sai para lutar (não fica presa). Contagens originais por mapa:
  MultiMayhem 9, **Small Brawl 0 (nenhuma torre lá, como no arquivo)**,
  River Crossings 13, Violent Forces 16 (2 totalmente fora do mapa, não
  jogáveis — restam 14), Island Hopping 12, Mixing up 4, OperationMarket 4
  (58 no total, 56 jogáveis). Área da pilha aparece ao passar o mouse/ocupada
  e unidades em torre têm marcador 🧱.
- **Voltar ao lobby**: botão no overlay de fim de partida **e** na barra
  inferior durante a partida, sem reload, caindo no painel **Briga MP** do
  menu. Solo/anfitrião encerra a partida e
  volta todos à mesma sala preservando perfil/camisa/emblema/mapa/config e
  jogadores/CPU, sem fechar os peers; prontos resetam (anfitrião/CPU prontos,
  clientes marcam pronto de novo) e dá para começar outra partida. Cliente
  que volta sozinho sai da partida, avisa o anfitrião (a CPU assume o time
  se a partida continua), fecha o peer e fica no lobby em modo cliente pronto
  para colar um convite novo; se o anfitrião já tiver voltado todos à sala,
  o cliente só volta localmente, sem sair da sala.
- **Polícia neutra** (opcional, padrão ligada): guarda o spawn original da
  polícia e reage a brigas perto dela; não conta para a vitória.
- **CPU** simples para teste solo/preencher sala: vai ao pub, recruta,
  compra arma nível 1 para até 2 unidades quando sobra caixa, ataca
  inimigo próximo. Não é inteligente, mas não fica parada nem presa
  dentro de loja.
- **Loja de armas com popup e dono armado**: esquerdo abre popup central
  igual ao do pub (unidades suas dentro, arma/nível/munição de cada
  hooligan, Comprar próximo nível, munição €666, Sair, ×/Fechar/Esc,
  botões estáveis entre snapshots; hover mostra “Clique para abrir”).
  Direito na loja intacta manda entrar para comprar; a loja pode ser
  quebrada/saqueada como loja comum (radial tijolo/assaltar/quebrar,
  hooligans desaparecendo dentro, upgrade grátis ao entrar saqueando),
  mas ao primeiro dano o dono de camiseta vermelha aparece defendendo
  com espingarda, o serviço fecha e quem estava comprando é expulso.
  Derrubando o dono, o saque libera.
- **Proteção da IA**: NPC/CPU/polícia/dono atacado revida contra o
  agressor e aliados do mesmo time próximos vão proteger o colega.
- **Vitória**: último time com hardcore vivo (supporters não contam).
- **Controles RTS por mouse**: esquerdo seleciona (clique/arrastar, duplo
  clique = todos, `~` = todos, `1–3` = grupo do líder), direito rápido
  move/ataca/domina/assalta loja/compra arma na loja 🔫/torre no entulho,
  **direito numa loja abre o radial** (tijolo/assaltar €/punho),
  **Ctrl+direito numa loja assalta direto** (fora dela, corre), câmera por bordas/WASD/setas/minimapa,
  `X` parar/sair da loja (saque ou armas)/sair da torre,
  `C` overlay de colisão, botão 🛠 Depurador/`F2`/`Ctrl+Shift+D` depurador (linha de
  colisão), `Espaço` recolhe/mostra o HUD, `T` chat, `M` SFX. Direito
  fora da área sai da torre. Menu de contexto do navegador suprimido
  em toda a área do jogo.
  Sprites 1:1, objetos altos ordenados por Y acima do mapa.

## O que é dado original × palpite/adaptação

**Original** (lido dos arquivos/manual): os 7 mapas (tiles, objetos pela
tabela de recursos do Logix, máscara de colisão do KnowledgeMap completa
— terreno + setor + ocupante/pegada, decifrada em `reverse/LOGIX.md` §2 —
pubs e lojas nas posições do jogo, estados gráficos das lojas), spawns e ordem dos
slots (neutros, Player1, Player2, Police, Player3, Player4, vazios — lidos
por posição, o que corrige os nomes lixo `XIII…` de MP4/6/7 sem tocar no
parser do v3), 2–4 jogadores, camisa/layout escolhível, 6 hardcore por
líder, pub a 300/min, Last Man Standing e placar na cor da camisa, stats
das unidades (vida 100; ataque/defesa/preço de recrutamento decifrados no
Logix.dll em 17 dez 2026: Leader 8/20/€100, Rat 2.5/0/€200, Raver 5/5/€250,
Hooligan 6/10/€300, Biker 7/15/€350, Bulch 10/25/€500, Supporter 3/0/€100,
Polícia 5/30; velocidade dos 6 hardcore do manual: 2.4/4/3/2.4/2/2),
pilhas de tijolos `BrickB701-bricks20..27` nas posições/contagens do arquivo
(manual: “Throw bricks: only available when near a pile of bricks” e
“Brickturret: defend the area… Available when clicking on a pile of bricks”;
binário: `HBTaskTurret`/`HBCommandTurretGroup`), sprites, as 24 camisas,
os 22 emblemas, os assets de menu (`mnback1024.bmp`, formas `mnbt*c.bmp`,
máscaras `.a13` de botão/painel, `mntmp.bmp`, `mncredits.bmp` — com os
rótulos traduzidos para Torcida/História/Briga MP/Opções/Sobre), as lojas
de armas `HLTWeaponShop` nas
posições/contagens do arquivo (27; algumas são carros/containers nos
dados, como no original), a arma de cada tipo com 3 níveis, dano de saúde
e preço por nível (manual `unitsHC.html` + `HLWeapon` no Logix.dll:
pistola do líder e explosivos do hooligan usam munição, alcance 15 e raio
3/4/5 nos registros) e a munição a €666 (`AmmoCost()`), e os SFX pontuais
(vozes/efeitos originais, incl. `shotgun`/`explode`/`bomb`/`molotov`; a
exclusão de música/loops é pedido do Diego), o HUD do manual
(líderes no canto superior esquerdo, dinheiro acima do minimapa com
retângulo branco, infobox inferior central recolhível com Espaço,
mensagens/chat inferior direito, FRAGS = inimigos mortos, #UNITS =
hardcore seus vivos), os retratos `ifup01/02/03/05/07/09/10/12.bmp` e os
ícones circulares de comando `brck/loot/att.bmp` (+ versões claras) do
radial (no original, segurar o direito e soltar sobre o ícone; aqui, a
pedido do Diego, clique direito abre e clicar executa, Ctrl+direito
assalta direto; Throw bricks só perto de pilha) e o dano de saúde do
tijolo na loja (**18**, registro Brick do `HLWeapon`). Loja de armas no
manual (`interfaceBUILDINGS.html`): dono **Gunsalesman**, defesa
**Shotgun**, armour **0.9**; dicas do manual: entrar e quebrar uma
weaponshop dá upgrade de arma grátis e há muito dinheiro nela. Nenhum
tipo U0xx isolado é o dono de camiseta vermelha (conferido nas folhas
U000–U014); o dono usa o corpo original U000 (supporter/innocent) com a
camisa vermelha original `mnshirt00` recolorindo o torso — escolha
declarada, não tipo exato confirmado. Dano do tiro do dono: **100**
(Gun nível 1 dos registros).

**Palpite/adaptação nossa** (não é dado do original): escala de velocidade
em px/s (com o 0,5× pedido) e multiplicador de corrida, intervalo dos
golpes (duração do move por tipo, do Logix.dll — 0.7.7; conversão a
12 frames/s é hipótese), reação
automática a inimigo perto, tempo/raio de captura do pub (5 s), intervalo
de 5 s entre recrutas no mesmo pub, vida/total das lojas e ritmo do saque
dentro (20/s por saqueador; no original o dinheiro do prédio enche com o
tempo) com a regra de ocupação exclusiva, contagem/comportamento e
velocidade da polícia (6 policiais), velocidade do supporter, consciência
não modelada (só saúde, ao contrário do single-player),
inteligência da CPU (incl. deixar 2 defensores em torre), torre de tijolos:
raio da área (56 px iso), cooldown (1,1 s), dano (5, como a
pedra da v3), tempo de voo (0,45 s), slots/anel externo, regra de ocupação
exclusiva com recusa, polícia só por ordem manual, não capturar pub em torre
e segurar posição 2,5 s após `X`; acesso de loja/pub: o critério é do
Diego (face para piso plano; gráfico sobreposto = sem acesso), mas a
medição é nossa — segmento contínuo de fachada baixa com ≤35% de cobertura
por gráfico bloqueador na frente e piso andável a +8/+18 px, limiar de
32 px (distribuição bimodal nos dados: comuns ≥36 px, sem acesso ≤28 px,
auditado com overlay nos 7 mapas); linha de visão de aggro/torre/polícia
tolera obstáculo fino (pilha/lampião/grade, ≤~18 px bloqueados) e é
barrada por prédio/muro/container; depurador F2 e suas linhas de colisão
(ferramenta nossa de correção da máscara — a máscara base continua sendo a
do arquivo original; rasterização por amostragem dos segmentos a cada
2 px, pincel de 1/2/3 células); voltar ao lobby (fluxo nosso, sem reload),
loja de armas: quantidade de munição (arma à distância comprada/upgrade
vem carregada até o teto — líder 12, hooligan 6 — e a compra de €666 repõe
até o teto; quantidade por compra e munição inicial não foram decifradas),
conversão do alcance 15 original para 210 px iso (×14) e do raio 3/4/5
para 45/60/75 px iso (×15), cooldowns de tiro (1,6 s) e arremesso
explosivo (2,2 s), velocidade do projétil, **fogo amigo desligado** (a
explosão atinge rivais e polícia no raio, nunca o próprio time — regra
nossa declarada), ocupação neutra compartilhada da loja, marcador 🔫/pips
de nível e a viagem de compra da CPU (pub dominado, caixa ≥ €500 com
reserva de €300, loja a até 950 px iso do pub, até 2 compradores);
HUD desenhado em CSS inspirado nos prints (molduras/faixas/LED são
desenho nosso; retratos e ícones são os arquivos originais recortados),
nome do pub não inventado (dados só trazem nome técnico), FRAGS contando
também polícia morta pelo jogador, radial: 500 ms no toque, posições
dos botões; loja de armas saqueável com **vida de prédio confirmada**
(Hp original 1.0 = 100, dano 0.1/golpe × (1-armour): weaponshop
armour 0.9 do manual → ~100 golpes; loja comercial armour 0.6 → 25;
barra de vida sobre a loja atacada) e caixa que no original nasce em
€1 e enche com compras de inocentes (€10–55, sem teto achado) — sem
inocentes comprando (0.6), saque integral; cooldown do dono
2,4 s, serviço fecha e compradores são
expulsos ao primeiro dano, upgrade grátis uma vez por unidade/loja ao
entrar saqueando; proteção da IA (NPC/CPU/polícia/dono atacado revida e
aliados do mesmo time num raio de 260 px iso protegem, reação em
0,25 s; jogador humano nunca é controlado, torre só foca, quem está
dentro não reage, ordens de saque/compra/torre não são sequestradas) —
raio/tempo são palpite, sem dado do original; área da pilha (48 px
iso), cooldown/voo do tijolo na loja reusando os palpites da
torre (1,1 s, 0,45 s) e slots de arremesso ao redor do prédio;
o alcance do tijolo é o AttackRange 15 confirmado do Brick
(300 px iso na nossa métrica KM ×20);
rede Internet: servidores STUN escolhidos, timeout de coleta ICE de 8 s
e gerar o código mesmo sem srflx (com aviso) são decisões nossas;
mapeamento/throttle/volume dos SFX por evento,
recolorização por máscara+amostragem (o original trocava a textura; aqui o
padrão é aproximado no torso), água pintada sob tiles transparentes (cor
aproximada, como no v3) e a sinalização manual por código (o original
procurava servidores na LAN automaticamente).

## Limitações conhecidas

- Modos do manual: Last Man Standing, Strategic Battle, Hold The
  Cup e Drink It! (0.2/0.7).
- **História**: as 11 fases jogáveis solo contra CPU; inocentes,
  motoristas, banco, taça e ônibus/trem completos não modelados —
  objetivos adaptados estão declarados no briefing de cada fase.
- Só o veículo bronze (`Vehicle022-manta`) é transporte pilotável
  (Diego, 19 dez 2026): direito coloca a seleção dentro (cabem 5,
  palpite), esquerdo seleciona o carro, direito no chão dirige, E
  desembarca. Os outros modelos `HLTCar` são cenário com colisão. Container verde e ônibus são só da fase 1 (Diego): só o bulch
  empurra o container (direito nele, depois direito no destino) e o
  bulch rival empurra contra você.
- Dope/bordel/break-in (0.4), consciência/stamina (0.3) e
  prisão/van/riot (0.5) implementados. Canto com som original contínuo
  por tipo (0.8.0); lealdade sem deserção (taxa palpite). Som é SFX
  original sem música de fundo (pedido do Diego).
- A colisão é por célula da grade lógica (20×10 px): cantos de sprite
  podem ficar visualmente sobrepostos à unidade por poucos px, e objetos
  pequenos com pegada (lampião, árvore, banco) bloqueiam a célula deles —
  o boneco contorna. Não há colisão entre unidades.
- Em **Violent Forces**, 2 pubs e 5 lojas do arquivo estão com o sprite
  totalmente fora do mapa (a leste); foram excluídos dos jogáveis e estão
  registrados em `data/manifest.json` (`excluded_playable`). Restam 4 pubs
  e 33 lojas nesse mapa (32 acessíveis; 1 com a fachada fora da borda).
  O mesmo vale para 2 das 16 pilhas de
  tijolos de Violent Forces (`playable: false` em `maps.js`/manifest):
  restam 14 torres jogáveis lá.
- Objetos animados do cenário aparecem num quadro fixo (como no v3).
- Sem reconexão nem migração de anfitrião; sem descoberta automática de
  partidas (código manual); internet direta sem TURN (NAT fechado/CGNAT
  pode impedir). Teste em aparelhos reais e entre redes diferentes ainda
  **não** foi feito — a verificação abaixo é headless/mock.

## Build e testes (reprodutível a partir de `../game`)

Requer pillow e numpy. Reaproveita as ferramentas verificadas do v3
(`../engine_v3/tools`) e, se existir, os sprites já extraídos em
`../engine_v3/work/hdata` (senão extrai de `resource.x13`).

```
python3 build/build_mp.py     # gera data/ (7 mapas, atlas, camisas, emblemas, SFX, menu, HUD) ~24 s
python3 build/verify_mp.py    # confere dados gerados × cópia original (colisão, acesso, sem música, assets do menu/HUD) (203)
node test/test_mp.mjs         # simulação + colisão/acesso + saque dentro + radial punho/tijolo/frags + loja de armas + torre + lobby + depurador/linhas + protocolo + LAN/Internet STUN mock + SFX/volume (369)
node test/test_app.mjs        # menu 5 funções + HUD/radial direito/contextmenu suprimido/Espaço/botão Depurador/Ctrl+Shift+D + seletor LAN/Internet + partida solo/loja de armas/voltar ao lobby/torre/overlay C/depurador/prédios em file:// headless (198)
```

Estrutura: `index.html` + `style.css` (lobby/jogo), `app.js` (interface e
render), `sim.js` (simulação autoritativa, sem DOM), `net.js` (protocolo,
sessões host/cliente e WebRTC), `audio.js` (SFX + controlador de canto em loop, sem música),
`recolor.js` (máscara das camisas), `build/` (gerador e verificador),
`test/`, `data/` (gerado: `maps.js`, `maps/mpN.jpg` fundos,
`maps/mpN_prev.jpg` prévias, minimapas originais, `sprites.js/png`,
`shirts.js`, `emblems.js`, `emblems_check.png`, `sounds.js`,
`menu/` com fundo/título/escudo/botões/painéis do menu,
`hud/` com retratos `ifup*`, ícones radiais `brck/loot/att` e
`hud-check.png`, `recolor_check.png`, `manifest.json`).
