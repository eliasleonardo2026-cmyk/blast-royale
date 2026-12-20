/* ========================================================================
   BLAST ROYALE v6.0 - COMPLETE GAME ENGINE
   - Modos de Time (1v1, 2v2, 3v3)
   - Conquistas
   - Multiplayer WebRTC

   ⚠️ ESTE ARQUIVO É A PARTE 1 DE 2 (até a seção 16 do motor).
      A parte 2 (Online + loop + boot) está em script2.js.
      Carregue os dois na ordem: script.js → script2.js.
   ======================================================================== */

/* Anúncios premiados — no navegador/desktop o "TEST_MODE" simula o vídeo.
   No Android (Capacitor) troque pelo ID real do bloco premiado do AdMob. */
const ADMOB_REWARDED_ID = "TEST_MODE";

/* Flag mestre do sistema de anúncios.
   Mude para true para reativar todo o sistema (rewarded ads, limites diários, overlays).
   Quando false: esconde botões, ignora chamadas, não carrega SDKs, fluxo instantâneo. */
window.ADS_ENABLED = false;

/* ========================================================================
   1. LOCALIZATION
   ======================================================================== */
const I18N = {
  pt: {
    subtitle: "Sobreviva à arena, chute bombas com ondas de choque e seja o último de pé!",
    nicknameLabel: "Seu Codinome", loadoutLabel: "Bomba Tática Inicial",
    tactShockName: "Choque", tactShockDesc: "Empurra rivais e bombas",
    tactCryoName: "Criogênica", tactCryoDesc: "Congela o chão e lentidão",
    tactC4Name: "C4 Remoto", tactC4Desc: "Detone quando quiser",
    featBush: "Arbustos Furtivos", featPortal: "Portais Quânticos", featDash: "Esquiva Dash",
    playBtn: "ENTRAR NA ARENA",
    tutorialBtn: "TUTORIAL DE PRIMEIRA PARTIDA",
    tutorialBadge: "TUTORIAL", tutorialSkip: "PULAR TUTORIAL",
    tutorialDoneTitle: "TREINAMENTO CONCLUÍDO!", tutorialDoneSub: "Você aprendeu o básico. Agora é com você na arena!",
    tutorialPlayNow: "JOGAR AGORA",
    stealthActive: "OCULTO NO ARBUSTO", zoneShrinking: "ZONA FECHANDO!",
    airdropIncoming: "AIRDROP A CAMINHO!",
    winTitle: "CAMPEÃO BLAST ROYALE!", winSub: "Você sobreviveu e venceu a partida!",
    loseTitle: "ELIMINADO!", loseSub: "Continue treinando seus combos e esquivas!",
    timeUpTitle: "TEMPO ESGOTADO!", timeUpSub: "A arena chegou ao limite de tempo. Veja sua colocação!",
    deathByBomb: "Eliminado por {name}. Fique de olho nas bombas!",
    deathByStorm: "A zona te pegou! Fique mais perto do centro.",
    deathBySelf: "Você se pegou na própria explosão!",
    deathByLava: "A lava te queimou! Pise nas pedras, não nas poças.",
    lavaEliminated: "foi queimado pela lava",
    statKillsLabel: "Eliminações", statTimeLabel: "Sobrevivência",
    playAgainBtn: "JOGAR NOVAMENTE",
    streakEnd: "🔥 SEQUÊNCIA: {n} VITÓRIAS",
    killDouble: "DOUBLE KILL!",
    killTriple: "TRIPLE KILL!",
    killQuad: "QUAD KILL!",
    killRampage: "RAMPAGE!",
    finalTwo: "FINAL 2!",
    streakBonus: "+15% moedas e XP",
    streakBest: "Melhor sequência: {n}",
    lobbyStreakTitle: "Sequência de vitórias",
    masteryEndLine: "🎖️ {hero} +{xp} XP",
    masteryLabel: "Nível",
    masteryLevelUp: "🎖️ {hero} — NÍVEL {n}! +{coins} 💰",
    trophyRoadTitle: "TRILHA DE TROFÉUS",
    navShortTrophies: "TROFÉUS",
    navShortLeague: "TABELA",
    navShortShop: "LOJA",
    trophyRoadSub: "Recompensas por marcos de troféus",
    trophyRoadNext: "Próximo marco: {n} 🏆",
    trophyRoadMax: "Todos os marcos conquistados!",
    roadClaim: "RESGATAR",
    roadClaimed: "RESGATADO",
    roadRewardCoins: "{n} 💰",
    roadRewardSkin: "Skin: {name}",
    roadToastCoins: "🏆 Recompensa da trilha: +{n} moedas!",
    roadToastSkin: "🏆 Recompensa da trilha: skin {name}!",
    roadBadgeTitle: "Recompensas para resgatar",
    endLeaguePts: "{n} PTS NA LIGA", endTrophyBonus: "Bônus de desempenho",
    eliminatedBy: "eliminou", stormEliminated: "foi esmagado pela Zona",
    selfEliminated: "explodiu a si mesmo",
    modeLabel: "Modo de Jogo", modeSoloDesc: "1 jogador + 15 bots",
    modeDuelDesc: "Duelo 1 contra 1", modeLocalDesc: "2 jogadores no mesmo PC",
    modeLocalDuelDesc: "Duelo 2 jogadores, sem bots, no mesmo PC",
    modeOnlineDesc: "2 jogadores pela internet", mapLabel: "Mapa",
    modeChange: "TROCAR", modePickerTitle: "MODO E MAPA", modePickerSub: "Escolha como e onde jogar",
    modeSheetDone: "PRONTO", mapPickSub: "9 mapas + aleatório", mapRandom: "Aleatório",
    modeTeam1v1Desc: "Duelo puro", modeTeam2v2Desc: "Você + aliado vs 2", modeTeam3v3Desc: "Você + 2 aliados vs 3",
    p2NameLabel: "Codinome do Jogador 2",
    tagSolo: "BATTLE ROYALE • 16 LUTADORES", tagDuel: "DUELO • 1 CONTRA 1",
    tagLocal: "MULTIPLAYER LOCAL • 2 JOGADORES", tagLocalDuel: "DUELO LOCAL • 1 V 1",
    tagOnline: "MULTIPLAYER ONLINE • 1 CONTRA 1",
    tagTeam1v1: "🥊 DUELO 1 v 1", tagTeam2v2: "⚔️ EQUIPE 2 v 2", tagTeam3v3: "🛡️ GUERRA 3 v 3", tagTeam4v4: "🛡️ GUERRA 4 v 4",
    modeTimeSolo: "≈ 4–6 min", modeTimeDuel: "≈ 1–2 min", modeTimeLocal: "≈ 3–5 min", modeTimeOnline: "≈ 3–5 min",
    modeTimeTeam2v2: "≈ 4–6 min", modeTimeTeam3v3: "≈ 5–7 min", modeTimeTeam4v4: "≈ 6–8 min",
    hintSolo: "WASD • ESPAÇO • E • Q • SHIFT",
    hintSoloTouch: "ARRASTE P/ ANDAR • 💣 BOMBA • ⚡ DASH • 🌀 TÁTICA",
    hintLocal: "P1: WASD / ESPAÇO / E / Q / SHIFT ESQ.  ·  P2: SETAS / ENTER / . / , / SHIFT DIR.",
    padOne: "1 controle conectado", padTwo: "2 controles conectados",
    p2Wins: "O Jogador 2 venceu a partida!", p2WinTitle: "JOGADOR 2 VENCEU!",
    p1Wins: "O Jogador 1 venceu a partida!", p1WinTitle: "JOGADOR 1 VENCEU!",
    drawTitle: "EMPATE!", drawSub: "Os dois caíram ao mesmo tempo!",
    careerWins: "vitórias", careerKills: "eliminações",
    careerWin: "vitória", careerKill: "eliminação",
    duelWinSub: "Você venceu o duelo!", onlineWinSub: "Você venceu online. GG!",
    onlineWinTitle: "VITÓRIA ONLINE!", onlineLoseTitle: "DERROTA ONLINE",
    onlineLoseSub: "Seu rival levou a melhor. Tente de novo!",
    netLostTitle: "CONEXÃO PERDIDA!", netLostSub: "O outro jogador saiu ou a rede caiu.",
    shareBtn: "Enviar", pasteBtn: "Colar",
    netAutoCopied: "Código copiado! Envie para o amigo.",
    oppAway: "{name} saiu do foco",
    teamWinSub: "Seu time dominou a arena!", teamLoseSub: "Seu time foi eliminado!",
    teamWinTitle: "VITÓRIA DO TIME!", teamLoseTitle: "DERROTA DO TIME",
    teamWinBadge: "TIME 1 VENCEU!", teamLoseBadge: "TIME 2 VENCEU!",
    exitBtn: "SAIR DA SALA", backToMenu: "Voltar ao lobby",
    onlineLabel: "Multiplayer a Distância",
    onlineHint: "Sem servidor: troque os códigos abaixo com seu amigo.",
    onlineHintServer: "Servidor conectado: crie uma sala ou entre com um código.",
    serverTitle: "🌐 Servidor online", serverChecking: "verificando…", serverOnline: "conectado", serverOffline: "indisponível",
    serverCreate: "➕ Criar sala", serverJoin: "Entrar", serverRoomCode: "Código da sala",
    serverCopyLink: "Copiar link", serverLeave: "Sair", serverManual: "Usar códigos manuais", serverManualHide: "Ocultar códigos manuais",
    serverWaitGuest: "Sala criada. Envie o código ou o link para o amigo.",
    serverWaitOffer: "Conectando ao anfitrião…", serverNoRoom: "Sala não encontrada.",
    serverFull: "Sala cheia.", serverErrorMsg: "Falha no servidor. Tente novamente.",
    serverRoomClosed: "A sala foi encerrada.", serverCopied: "Link copiado!",
    serverGuestReady: "Conectado ao anfitrião. Aguardando o início da partida.",
    serverHostReady: "O amigo entrou. Preparando a partida…",
    serverBadCode: "Digite o código de 4 letras da sala.",
    serverConnecting: "Conectando…", serverWaiting: "Aguardando…",
    serverNoIce: "Sua rede bloqueou o WebRTC. Configure TURN_URL no servidor.",
    serverRelay: "Rede restrita: a partida está passando pelo servidor (latência um pouco maior).",
    serverRelayWait: "Rede bloqueou o P2P. A partida usa o servidor quando o amigo entrar.",
    quickMatchBtn: "🔎 BUSCAR PARTIDA 1v1", quickMatchCancel: "✖ CANCELAR BUSCA",
    quickMatchSearching: "Procurando jogador… {t}s", quickMatchFound: "Partida encontrada! Conectando…",
    quickMatchBotsSoon: "sem fila? contra bots em {r}s",
    quickMatchBotFill: "🤖 Ninguém na fila — partida contra bots! Iniciando…",
    quickMatchCancelled: "Busca cancelada.", quickMatchExpired: "A busca expirou. Tente de novo.",
    quickMatchUnavailable: "Busca rápida indisponível neste servidor.",
    quickMatchLeaveRoom: "Saia da sala atual antes de buscar partida.",
    bracketInQuick: "Cancele a busca rápida antes de jogar a chave.",
    quickMatchInBracket: "Você está na busca da chave. Cancele antes de buscar partida.",
    bracketWaitRival: "⏳ {rival} também precisa tocar em Jogar a Chave.",
    bracketSearching: "🔎 Procurando {rival}… {t}s",
    bracketCancelSearch: "✖ CANCELAR BUSCA",
    bracketFound: "⚔️ Adversário da chave encontrado! Conectando…",
    bracketCancelled: "Busca da chave cancelada.",
    bracketExpired: "A busca da chave expirou. Tente de novo.",
    bracketLeaveRoom: "Saia da sala atual antes de jogar a chave.",
    bracketUnavailable: "A chave online precisa do servidor de salas (indisponível aqui).",
    bracketWaitConfirm: "⏳ Registrando o resultado no servidor…",
    bracketConfirmedWin: "✅ Resultado oficial: você avançou na chave!",
    bracketConfirmedLoss: "❌ Resultado oficial: você foi eliminado.",
    bracketVoid: "⚠️ Resultado inconclusivo. O confronto não avançou.",
    bracketNoConfirm: "⚠️ Resultado não registrado pelo servidor. A chave não avançou.",
    netRelay: "Conectado pelo servidor (relay)",
    hostRole: "Criar sala", guestRole: "Entrar na sala",
    createInvite: "1. Gerar convite", connectAnswer: "2. Conectar",
    genAnswer: "Gerar resposta", copyCode: "Copiar", copied: "Copiado!",
    inviteLabel: "Envie este convite para o outro jogador",
    answerLabel: "Cole aqui a resposta que ele enviou",
    offerInLabel: "Cole aqui o convite recebido",
    responseLabel: "Envie esta resposta de volta para o host",
    netIdle: "Escolha criar ou entrar em uma sala.",
    netCreating: "Gerando código...",
    netInviteReady: "Convite pronto!",
    netAnswerReady: "Resposta pronta!",
    netConnecting: "Conectando...", netConnected: "Conectado!",
    netWaitingHost: "Aguardando o host iniciar...",
    netLost: "Conexão perdida.", netError: "Código inválido.",
    netNoIce: "Sua rede bloqueou WebRTC.", netReconnecting: "Reconectando...",
    netReconnectSub: "Aguardando a rede voltar. A partida está pausada.",
    netReconnectCount: "Reconectando... {s}s",
    netReconnectSubCount: "A partida está pausada. Se a rede não voltar em {s}s, a sala será encerrada.",
    netRematchTimeout: "O host não respondeu. Tente novamente.",
    netRematchSent: "Pedido de revanche enviado. Aguardando o host...",
    chatBoa: "Boa jogada!", chatCuidado: "Cuidado!", chatVamos: "Vamos!",
    chatGG: "GG", chatOps: "Ops!", chatEspera: "Espera!",
    tabPlay: "JOGAR", tabOnline: "ONLINE",
    tabPlaySub: "Modos, mapa e loadout", tabOnlineSub: "Jogar pela internet",
    onlineModeHint: "🌐 Modo online selecionado — conecte-se na seção ONLINE.",
    onlineModeLabel: "Modo da sala online",
    pauseSettings: "⚙️ AJUSTES",
    settingsTitle: "AJUSTES", settingsAudio: "ÁUDIO", settingsControls: "CONTROLES", settingsScreen: "TELA",
    settingsAccessibility: "ACESSIBILIDADE",
    setVolume: "Volume geral", setVolumeDesc: "Efeitos sonoros do jogo",
    setMusic: "Volume da música", setMusicDesc: "Trilha sonora do menu e das partidas",
    rematchBtn: "🔁 REVANCHE", rematchWaiting: "AGUARDANDO O HOST...",
    setVibration: "Vibração", setVibrationDesc: "Vibrar ao levar dano (celular/controle)",
    setJoySize: "Tamanho do joystick", setJoyOpacity: "Opacidade do joystick",
    setAppTitle: "APP", setInstallApp: "📲 INSTALAR APP (TELA CHEIA)", setInstallHint: "Jogue sem a barra do navegador, direto da tela inicial.",
    setDeadzone: "Zona morta do analógico", setDeadzoneDesc: "Aumente se o personagem se mover sozinho",
    setShake: "Tremor de tela", setShakeDesc: "Sacudir a câmera nas explosões",
    setReduceMotion: "Reduzir movimento", setReduceMotionDesc: "Desliga tremor, flashes e animações extras",
    setHighContrast: "Alto contraste", setHighContrastDesc: "Cores sólidas e bordas definidas",
    setDaltonism: "Modo de daltonismo", setDaltonismDesc: "Filtros de cor para daltonismo",
    daltonismNone: "Nenhum", daltonismProtanopia: "Protanopia", daltonismDeuteranopia: "Deuteranopia", daltonismTritanopia: "Tritanopia",
    progMissions: "🎯 Missões", progSeason: "🎫 Passe", progRanking: "🏆 Ranking",
    heroTitle: "PERSONAGEM", heroSub: "Visual, skins e estilo",
    heroChangeBtn: "TROCAR HERÓI",
    heroHint: "Toque no herói para equipar. As skins dele ficam na aba SKINS da Loja.",
    achieveUnlocked: "Conquista Desbloqueada!",
    progTitle: "PROGRESSO", progSub: "Nível, missões, passe e ranking", progLevelLabel: "NÍVEL",
    pwaUpdated: "Nova versão instalada. Recarregue para atualizar.",
    setFps: "Mostrar FPS", setFpsDesc: "Exibe a taxa de quadros durante o jogo",
    setGraphics: "Gráficos", setGraphicsDesc: "Qualidade visual — baixe em celulares mais fracos",
    gfxLow: "Baixo", gfxMedium: "Médio", gfxHigh: "Alto", gfxUltra: "Ultra",
    setReset: "RESTAURAR PADRÕES", joySmall: "P", joyMedium: "M", joyLarge: "G",
    duelModeDesc: "Série MD3 • Arena 15×15 simétrica",
    duelFormatLabel: "Formato da Série", duelFormatHint: "MD5 é usada nas finais do mata-mata.",
    duelRound: "ROUND", duelRoundWon: "{name} venceu o round!", duelRoundDraw: "Round empatado — ninguém pontua",
    duelNextRound: "PRÓXIMO ROUND EM INSTANTES", duelSeriesWon: "SÉRIE VENCIDA!", duelSeriesLost: "SÉRIE PERDIDA",
    duelSeriesSub: "Placar final {a} × {b} — {bo}",
    duelBadgeMd: "MD{bo}",
    tabProfile: "PERFIL", tabProfileSub: "Nick, avatar e resumo",
    tabAccount: "CONTA", tabAccountSub: "Entrar com Google e salvar progresso",
    accountGuest: "👤 Jogando como visitante — seu progresso fica só neste aparelho.",
    accountGoogleOn: "✅ Conectado com Google — seu progresso está salvo na nuvem.",
    accountGoogleBtn: "G Entrar com Google",
    accountSignOut: "Sair da conta Google",
    accountNote: "Entrar com Google não é obrigatório: dá para jogar como visitante. Com a conta, o progresso e os amigos ficam salvos.",
    retutorialBtn: "🔁 REVER TUTORIAL",
    profileNick: "Nick do Jogador", profileSave: "SALVAR", profileSaved: "Perfil salvo!",
    profileAvatar: "Avatar", profileWins: "Vitórias", profileLosses: "Derrotas", profilePoints: "Pontos", profileCoins: "Moedas",
    profileGeneral: "PROGRESSO GERAL", profileCompetitive: "ESTATÍSTICAS COMPETITIVAS",
    profileLevel: "NÍVEL", profileLeaguePts: "PTS LIGA", profileRankedWins: "V RANQ.",
    profileRankedLosses: "D RANQ.", profileTrophies: "TROFÉUS",
    endTraining: "💰 +{c} MOEDAS",
    tabLeague: "TABELA DA LIGA", tabLeagueSub: "Liga ONLINE • prêmio mensal pro 1º",
    leagueG8: "🥇 1º do mês leva o prêmio via Pix", leaguePos: "Pos", leaguePlayer: "Jogador",
    leaguePts: "Pts", leagueW: "V", leagueL: "D", leagueYou: "VOCÊ",
    leagueNote: "Tabela = pontos do MÊS (zera dia 1º) • até 15 partidas vs bots pontuam por dia, depois só ONLINE • 1º: +3 | 2º–3º: 0 | 4º–8º: -1 | 9º+: -2 • pode ficar negativo (piso -30) • apenas jogadores reais",
    leagueOnlineHint: "🌐 Contas Google pontuam na Liga (online e contra bots).",
    tabBracket: "TORNEIOS", tabBracketSub: "Mensal + Copa de domingo",
    bracketHint: "Fase 1 (dia 1–24): Liga ONLINE vale o G8 do mês. Fase 2 (dia 25–27): mata-mata PvP ONLINE só para o Top 8.",
    champWeekly: "CAMPEONATO DO MÊS", champCopa: "COPA RELÂMPAGO",
    champPhase1: "FASE 1 • LIGA (DIA 1–24)", champPhase2: "FASE 2 • MATA-MATA ONLINE (DIA 25–27)",
    champPhaseClosed: "FASE ENCERRADA",
    champPhase1Hint: "Liga ONLINE de pontos corridos: +3 PTS por vitória. O Top 8 do dia 24 avança.",
    bracketTieRule: "Desempate do G8: pontos → vitórias → menos derrotas → troféus → nick.",
    bracketSeedsPending: "⏳ A chave está fechando o Top 8. Tente de novo em instantes.",
    bracketNotQualified: "🔒 Só o Top 8 congelado do mês pode jogar o mata-mata.",
    bracketNeedEight: "🔒 O mata-mata fecha quando a Liga tiver 8 jogadores ranqueados no mês.",
    champPhase2Qualified: "Você está no G8 do mês. Chave eliminatória PvP contra os 7 melhores.",
    champPhase2NoQual: "Somente o Top 8 da Liga joga o mata-mata do mês.",
    champClosedHint: "O Campeonato do Mês reabre no dia 1. A Copa Relâmpago acontece aos domingos.",
    champPhase1Lock: "🔒 FASE 1 • LIGA", champClosedLock: "🔒 FASE ENCERRADA",
    champPhase2Lock: "🔒 AGUARDE A FASE 2",
    champLocked: "🔒 O mata-mata abre no dia 25.",
    champNotQualified: "Você ainda não está no G8 da Liga.",
    copaPlay: "⚡ JOGAR COPA", copaWon: "CLASSIFICADO", copaLost: "ELIMINADO", copaChampion: "CAMPEÃO",
    copaProjected: "PROJETADO", copaAdvanced: "⚡ Classificado na Copa Relâmpago!",
    copaClosed: "⚡ A Copa Relâmpago acontece no domingo.", copaFinished: "Sua campanha na Copa já terminou.",
    copaChampionToast: "🏆 CAMPEÃO DA COPA! +{c} 💰 +{t} 🏆",
    copaOpenTitle: "⚡ COPA RELÂMPAGO • ABERTA", copaClosedTitle: "⚡ COPA RELÂMPAGO • DOMINGO",
    copaChampionTitle: "🏆 CAMPEÃO DA COPA", copaEliminatedTitle: "COPA ENCERRADA PARA VOCÊ",
    copaOpenHint: "Torneio aberto de 8 jogadores • 3 rodadas MD3 • sem exigir G8.",
    copaClosedHint: "Chave rápida de 8 jogadores, aberta a qualquer patente. Volta domingo.",
    copaChampionHint: "Você venceu as três partidas e levou o prêmio da semana.",
    copaEliminatedHint: "A Copa volta no próximo domingo. Sua campanha desta semana terminou.",
    copaReward: "🏆 Campeão: +300 💰 e +40 🏆 • vice e semifinalistas levam troféus de partida",
    copaWinTitle: "CAMPEÃO DA COPA!", copaWinSub: "Você venceu as três partidas da Copa Relâmpago!",
    bracketQuarters: "QUARTOS DE FINAL", bracketSemis: "MEIAS-FINAIS", bracketFinal: "GRANDE FINAL",
    bracketFinalTime: "Dia 27 • 19h30", bracketSchedule: "📅 AGENDAR", bracketWatch: "🔴 ASSISTIR AO VIVO",
    bracketScheduleTitle: "AGENDAR PARTIDA", bracketDay: "Dia", bracketTime: "Horário",
    bracketPropose: "PROPOR HORÁRIO", bracketAccept: "ACEITAR PROPOSTA", bracketClear: "APAGAR HORÁRIO",
    bracketScheduleCleared: "Horário agendado apagado com sucesso!",
    bracketResetBtn: "🔄 REDEFINIR TORNEIO", bracketResetConfirm: "Deseja realmente redefinir o torneio? Todos os resultados e agendamentos serão zerados.",
    bracketResetDone: "Torneio redefinido com sucesso!",
    bracketResetLocal: "Visão local redefinida. Digite a chave de organizador para zerar no servidor.",
    bracketResetKeyAsk: "Chave do organizador (para zerar o torneio no servidor — deixe vazio para limpar só este aparelho):",
    bracketResetBadKey: "Chave incorreta: só este aparelho foi limpo.",
    pixModalTitle: "CADASTRAR CHAVE PIX", pixModalBtn: "🔑 CADASTRAR CHAVE PIX", pixSaved: "Chave Pix salva com sucesso!", pixRemoved: "Chave Pix removida.",
    // 💰 Carteira Pix (v186): saldo, prêmio e convites.
    walletTitle: "CARTEIRA PIX",
    walletNeedLogin: "Entre com sua conta Google para receber por Pix e ganhar bônus de convites.",
    walletLoginBtn: "ENTRAR COM GOOGLE",
    walletLoginFail: "Não deu para entrar com Google. Tente de novo.",
    walletLoginUnavailable: "Login indisponível neste dispositivo.",
    walletTotal: "A RECEBER",
    walletInvitesLine: "Convites",
    walletLeagueLine: "Liga do mês",
    walletClaimBtn: "💸 SOLICITAR PIX",
    walletClaimNothing: "Nada a solicitar por enquanto.",
    walletMinToWithdraw: "🎯 Faltam {x} pra poder sacar (mín. {y})",
    walletPendingPix: "📨 {n} aguardando pagamento",
    walletPaidPix: "✅ {n} já pagos",
    walletPrizeDispute: "em disputa — o 1º do mês leva o prêmio",
    walletPrizeWon: "GANHO! Toque para resgatar",
    walletPrizeSent: "📨 resgate enviado — aguardando pagamento",
    walletPrizePaid: "✅ pago em {d}",
    inviteTitle: "CONVIDE AMIGOS • R$ 1,50 P/ AMIGO",
    inviteYourCode: "Seu código de convite",
    inviteCopy: "📋 COPIAR",
    inviteCopied: "Código copiado!",
    inviteShare: "📤 COMPARTILHAR",
    inviteShareText: "🎮 Joga Blast Royale comigo! Usa meu código {c} e a gente joga junto:",
    inviteLinkCopied: "Link copiado!",
    inviteByLabel: "Convidado por",
    inviteEnterLabel: "Tem um código de convite?",
    inviteApply: "USAR",
    inviteApplied: "🎟️ Código aplicado com sucesso! {name} ganha R$ 1,50 quando você jogar {n} partidas.",
    inviteAlready: "Você já usou um código de convite.",
    inviteSelf: "Você não pode usar seu próprio código.",
    inviteInvalid: "Código não encontrado. Confira com quem te convidou.",
    inviteNotNew: "🔒 Esse código é só para jogador novo — sua conta já jogou 3+ partidas.",
    inviteNewOnly: "🔒 Códigos de convite são só para jogador novo (sua conta já tem partidas).",
    inviteNeedLogin: "Entre com Google para usar códigos de convite.",
    inviteBonusNote: "R$ 1,50 pra você e R$ 1,50 pro seu amigo • ele precisa jogar 3 partidas • máx. R$ 15/mês • saque mín. R$ 5",
    inviteOwnProgress: "🎁 Cumpra {n} partidas e ganhe R$ 1,50! Progresso: {m}/{n}",
    inviteRefToast: "🎟️ Você foi convidado! Abra a Carteira 💰 e confirme o código.",
    inviteRefNeedLogin: "🎟️ Você foi convidado! Entre com Google (Ajustes → Conta) pra ativar o código.",
    inviteFriendsOn: "amigos",
    inviteMatches: "partidas",
    inviteCappedNote: "limite do mês atingido",
    inviteClaimSent: "✅ Pix solicitado! O organizador fará o pagamento.",
    bracketSet: "📅 {d} • {t}", bracketTbd: "A definir", bracketProposed: "Proposta enviada: {d} às {t}",
    bracketAccepted: "Horário aceito! Confronto marcado.", bracketWaitingAccept: "Aguardando o adversário aceitar...",
    bracketCountdown: "⏳ {t}",
    bracketPlayCta: "⚔️ JOGAR A CHAVE (ONLINE)",
    bracketWonLock: "✅ VITÓRIA • AGUARDE A PRÓXIMA FASE",
    bracketLostLock: "❌ ELIMINADO NESTA FASE",
    bracketAwaitRival: "⏳ AGUARDANDO ADVERSÁRIO",
    // 💰 Campeonato com prêmio real (dinheiro) — tabela deitada + chave.
    champPrizeTitle: "LIGA DO MÊS • PRÊMIO REAL",
    champPrizeTable: "{n} pro 1º da TABELA",
    champPrizeBracket: "{n} pro CAMPEÃO DA CHAVE (só gente real)",
    champPrizeNote: "Prêmio via Pix • combinação de resultado = desclassificação",
    champCountdownQual: "A tabela fecha em {t}",
    champCountdownKo: "Mata-mata fecha em {t}",
    champCountdownClosed: "Próxima liga abre em {t}",
    champReminderTitle: "⚔️ Seu confronto com {rival} começou!",
    champReminderCta: "JOGAR AGORA",
    champClaimOpen: "💰 RESGATAR PRÊMIO",
    champClaimTitle: "🏆 PRÊMIO GARANTIDO!",
    champClaimBody: "Você venceu {p}. Informe sua chave Pix para receber.",
    champClaimTablePrize: "o prêmio de {n} (1º da tabela)",
    champClaimBracketPrize: "o prêmio de {n} (campeão da chave)",
    champClaimPix: "Chave Pix",
    champClaimSend: "ENVIAR CHAVE PIX",
    champClaimLater: "DEPOIS",
    champClaimSent: "✅ Resgate registrado! O organizador fará o Pix.",
    champClaimDuplicate: "✅ Este prêmio já foi registrado.",
    champClaimMissing: "Informe sua chave Pix.",
    champClaimErr: "Não foi possível registrar. Tente novamente.",
    champNoPix: "📩 Resgate pendente — toque em RESGATAR PRÊMIO",
    champChampionToast: "🏆 CAMPEÃO DA CHAVE! +{c} 💰 +{t} 🏆",
    botCapReached: "0 PTS • limite diário de bots ({n}) — jogue ONLINE para pontuar",
    weeklyToast: "🎲 Regra da Semana: {name} — só nas partidas vs bots!",
    serverShare: "📤 Convidar amigo",
    serverShareText: "Bora jogar Blast Royale? Entra na minha sala {code}!",
    shareResultBtn: "📤 COMPARTILHAR RESULTADO",
    shareSaved: "📥 Imagem baixada! Poste onde quiser.",
    shareError: "Não foi possível gerar a imagem.",
    shareCardTagline: "Jogue de graça no navegador",
    shareCardWin: "VITÓRIA ROYALE!",
    shareCardRank: "#{n} de {t}",
    shareCardKills: "💥 {n} eliminações",
    shareCardTime: "⏱ sobreviveu {t}",
    leaguePlayBtn: "🏅 JOGAR LIGA ONLINE (+3 PTS)",
    lobbyLiveTitle: "PARTIDA AO VIVO", lobbyLiveCta: "ASSISTIR",
    lobbyProfileHint: "Abrir perfil",
    tabShop: "LOJA VISUAL", tabShopSub: "Skins de personagens, bombas e efeitos",
    shopCoins: "moedas", shopDaily: "🎁 DIÁRIA", shopTest: "+200 MOEDAS", shopZeroP2W: "Cosméticos não alteram dano, vida ou alcance.",
    shopChars: "PERSONAGENS", shopBombs: "BOMBAS", shopBuy: "COMPRAR {n} 💰", shopEquip: "EQUIPAR",
    shopEquipped: "✓ EM USO", shopOwned: "COMPRADA", shopInUse: "EM USO", shopNotEnough: "Moedas insuficientes. Jogue partidas para ganhar mais!",
    shopBought: "{name} desbloqueado!", shopEquippedMsg: "{name} equipado!", shopDailyDone: "Diária já resgatada hoje.",
    shopDailyGain: "🎁 +100 moedas da diária!", shopTestGain: "🧪 +200 moedas de teste!",
    shopTabSkins: "SKINS", shopTabBombs: "BOMBAS", shopTabExplosions: "EXPLOSÕES", shopTabTrails: "RASTROS", shopTabAvatars: "AVATARES",
    shopAdChest: "📺 BAÚ +40 💰", shopChestGain: "📺 +40 moedas do baú patrocinado!", shopDefault: "↩ USAR PADRÃO",
    previewBuy: "COMPRAR {n} 💰", previewEquip: "EQUIPAR", previewInUse: "✓ EM USO",
    previewConfirmTitle: "Confirmar compra de {name} por {n} 💰?",
    previewConfirmBody: "Saldo agora: {a} 💰 • depois da compra: {b} 💰",
    previewConfirmYes: "CONFIRMAR", previewConfirmNo: "CANCELAR", previewOwned: "Item desbloqueado — é só equipar.",
    endTrainingCap: "🚫 Limite de 5 vitórias contra bots por dia — jogue ONLINE para mais recompensas.",
    endMatchCoins: "💰 +{c}",
    doubleRewardBtn: "DOBRAR +40 MOEDAS", doubleGain: "📺 +40 moedas extras!",
    adBadge: "ANÚNCIO PREMIADO", adNote: "Teste local: o vídeo real só aparece no app Android com AdMob configurado.",
    adSimulating: "Simulando Anúncio Premiado...", adDailyCap: "Limite diário de anúncios atingido (5/dia).",
    adTypeCap: "Você já usou este anúncio hoje.", adUnavailable: "Anúncio indisponível agora. Tente de novo mais tarde.",
    tabEvent: "EVENTO", tabEventSub: "Rotativo a cada 3 horas • fora da Liga",
    eventNextLabel: "Próximo evento em", eventGoal: "Vença 2 partidas neste evento",
    eventNextUp: "A seguir", eventStartsIn: "em", eventRotated: "🎪 Novo evento: {name}!",
    eventFirstReward: "🎪 Evento: 1ª vitória! +10 moedas. Mais 1 para +35 moedas e +25 XP.",
    eventSplashBadge: "EVENTO ATIVO", eventSplashTag: "3H • Fora da Liga • Recompensa a cada 2 vitórias",
    eventHudChip: "EVENTO",
    eventRewardReady: "Recompensa de +35 moedas e +25 XP resgatada!",
    eventPlayBtn: "JOGAR EVENTO", eventNoLeague: "O evento não vale pontos na Liga nem troféus.",
    eventRewardGranted: "🎪 Evento: +35 moedas e +{x} XP pela 2ª vitória!",
    eventProgressLine: "🎪 Evento: vitória {n}/2 — mais {m} para a recompensa.",
    eventLossLine: "🎪 Evento: {n}/2 vitórias neste ciclo.",
    spinTitle: "ROLETA DA SORTE", spinSub: "Gire 1x por dia: +50, +100 ou +200 moedas", spinBtn: "GIRAR", spinUsed: "USADO HOJE", spinGain: "🎰 +{n} moedas!",
    spectateTitle: "ARQUIBANCADA AO VIVO", camTotal: "VISÃO TOTAL", camP1: "SEGUIR P1", camP2: "SEGUIR P2",
    spectateExit: "SAIR", cheerHint: "TORCIDA", spectateVs: "{a} × {b}",
    voicePanel: "Chat de voz", voiceMicOn: "Ativar microfone", voiceMicOff: "Desligar microfone",
    voiceMuteOpp: "Mutar adversário", voiceUnmuteOpp: "Ouvir adversário", voiceReport: "Denunciar adversário",
    voiceMicUnavailable: "Microfone indisponível neste dispositivo.",
    voiceMicDenied: "Permissão de microfone negada. Voz desligada.",
    voiceReportTitle: "DENUNCIAR JOGADOR",
    voiceReportSub: "Denunciar {name} por voz imprópria ou comportamento abusivo?",
    voiceReportSend: "ENVIAR DENÚNCIA", voiceReportCancel: "CANCELAR",
    voiceReportSent: "Denúncia enviada para análise.",
    statsYou: "VOCÊ", statsPlayed: "PARTIDAS", statsWins: "VITÓRIAS", statsLosses: "DERROTAS",
    statsWinRate: "APROVEITAMENTO", statsLeaguePts: "PTS LIGA",
    statsFoot: "Estatísticas ranqueadas • Atualizadas a cada partida",
    statsNoData: "Estatísticas indisponíveis para este jogador.",
    nickPlaceholder: "Digite seu nick...",
    lobbyNoNick: "Jogador (Sem Nick)", nickFallback: "JOGADOR",
    nickModalTitle: "Escolha seu Nick para competir",
    nickModalSub: "Seu nick aparece na Liga e no Mata-Mata. Entre 3 e 15 caracteres.",
    nickModalSave: "SALVAR E CONTINUAR",
    nickErrShort: "O nick precisa ter pelo menos 3 caracteres.",
    nickErrLong: "O nick pode ter no máximo 15 caracteres.",
    nickErrSpaces: "O nick não pode ter espaços duplos.",
    nickSaved: "Nick salvo!",
    rotateTitle: "Gire o celular para jogar",
    rotateSub: "A arena é jogada na horizontal, em tela cheia.",
    rotateBtn: "ENTRAR EM TELA CHEIA",
    leagueEmpty: "Nenhum jogador na tabela ainda. Jogue no modo ONLINE para estrear!",
    bracketEmpty: "Nenhum jogador ranqueado ainda. A Liga ONLINE alimenta o mata-mata.",
    copaNeedPlayers: "A Copa Relâmpago precisa de 8 jogadores reais na Liga para abrir.",
    trainingBot: "BOT TREINO",
    profileSyncLocal: "📴 Modo local — entre na internet para sincronizar",
    profileSyncOnline: "☁️ Sincronizado com a nuvem",
    profileSyncAuth: "☁️ Conectando ao Firebase..."
  },
  en: {
    subtitle: "Survive the shrinking arena, kick bombs and be the last standing!",
    nicknameLabel: "Your Callsign", loadoutLabel: "Starter Tactical Bomb",
    tactShockName: "Shockwave", tactShockDesc: "Pushes rivals & bombs",
    tactCryoName: "Cryo Blast", tactCryoDesc: "Freezes ground & slows",
    tactC4Name: "Remote C4", tactC4Desc: "Detonate on command",
    featBush: "Stealth Bushes", featPortal: "Quantum Portals", featDash: "Kinetic Dash",
    playBtn: "ENTER ARENA",
    tutorialBtn: "FIRST-MATCH TUTORIAL",
    tutorialBadge: "TUTORIAL", tutorialSkip: "SKIP TUTORIAL",
    tutorialDoneTitle: "TRAINING COMPLETE!", tutorialDoneSub: "You learned the basics. Now it's all you in the arena!",
    tutorialPlayNow: "PLAY NOW",
    stealthActive: "HIDDEN IN BUSH", zoneShrinking: "ZONE SHRINKING!",
    airdropIncoming: "AIRDROP INCOMING!",
    winTitle: "BLAST ROYALE CHAMPION!", winSub: "You survived and claimed #1!",
    loseTitle: "ELIMINATED!", loseSub: "Master combos and dashes to win!",
    timeUpTitle: "TIME UP!", timeUpSub: "The arena hit the time limit. Check your placement!",
    deathByBomb: "Eliminated by {name}. Watch those bombs!",
    deathByStorm: "The zone got you! Stay closer to the center.",
    deathBySelf: "You got caught in your own explosion!",
    deathByLava: "The lava burned you! Step on rock, not the pools.",
    lavaEliminated: "was burned by the lava",
    statKillsLabel: "Eliminations", statTimeLabel: "Survival Time",
    playAgainBtn: "PLAY AGAIN",
    streakEnd: "🔥 STREAK: {n} WINS",
    killDouble: "DOUBLE KILL!",
    killTriple: "TRIPLE KILL!",
    killQuad: "QUAD KILL!",
    killRampage: "RAMPAGE!",
    finalTwo: "FINAL 2!",
    streakBonus: "+15% coins and XP",
    streakBest: "Best streak: {n}",
    lobbyStreakTitle: "Win streak",
    masteryEndLine: "🎖️ {hero} +{xp} XP",
    masteryLabel: "Level",
    masteryLevelUp: "🎖️ {hero} — LEVEL {n}! +{coins} 💰",
    trophyRoadTitle: "TROPHY ROAD",
    navShortTrophies: "TROPHIES",
    navShortLeague: "LEAGUE",
    navShortShop: "SHOP",
    trophyRoadSub: "Rewards for trophy milestones",
    trophyRoadNext: "Next milestone: {n} 🏆",
    trophyRoadMax: "All milestones conquered!",
    roadClaim: "CLAIM",
    roadClaimed: "CLAIMED",
    roadRewardCoins: "{n} 💰",
    roadRewardSkin: "Skin: {name}",
    roadToastCoins: "🏆 Trophy road reward: +{n} coins!",
    roadToastSkin: "🏆 Trophy road reward: {name} skin!",
    roadBadgeTitle: "Rewards to claim",
    endLeaguePts: "{n} LEAGUE PTS", endTrophyBonus: "Performance bonus",
    eliminatedBy: "eliminated", stormEliminated: "was crushed by the Zone",
    selfEliminated: "blew themselves up",
    modeLabel: "Game Mode", modeSoloDesc: "1 player + 15 bots",
    modeDuelDesc: "1 versus 1 duel", modeLocalDesc: "2 players on one PC",
    modeLocalDuelDesc: "2-player duel, no bots, same PC",
    modeOnlineDesc: "2 players over the internet", mapLabel: "Map",
    modeChange: "CHANGE", modePickerTitle: "MODE & MAP", modePickerSub: "Pick how and where to play",
    modeSheetDone: "READY", mapPickSub: "9 maps + random", mapRandom: "Random",
    modeTeam1v1Desc: "Pure duel", modeTeam2v2Desc: "You + ally vs 2", modeTeam3v3Desc: "You + 2 allies vs 3",
    p2NameLabel: "Player 2 Callsign",
    tagSolo: "BATTLE ROYALE • 16 FIGHTERS", tagDuel: "DUEL • 1 VERSUS 1",
    tagLocal: "LOCAL MULTIPLAYER • 2 PLAYERS", tagLocalDuel: "LOCAL DUEL • 1 V 1",
    tagOnline: "ONLINE MULTIPLAYER • 1 VERSUS 1",
    tagTeam1v1: "🥊 DUEL 1 v 1", tagTeam2v2: "⚔️ TEAM 2 v 2", tagTeam3v3: "🛡️ WAR 3 v 3", tagTeam4v4: "🛡️ WAR 4 v 4",
    modeTimeSolo: "≈ 4–6 min", modeTimeDuel: "≈ 1–2 min", modeTimeLocal: "≈ 3–5 min", modeTimeOnline: "≈ 3–5 min",
    modeTimeTeam2v2: "≈ 4–6 min", modeTimeTeam3v3: "≈ 5–7 min", modeTimeTeam4v4: "≈ 6–8 min",
    hintSolo: "WASD • SPACE • E • Q • SHIFT",
    hintSoloTouch: "DRAG TO MOVE • 💣 BOMB • ⚡ DASH • 🌀 TACTICAL",
    hintLocal: "P1: WASD / SPACE / E / Q / L-SHIFT  ·  P2: ARROWS / ENTER / . / , / R-SHIFT",
    padOne: "1 gamepad connected", padTwo: "2 gamepads connected",
    p2Wins: "Player 2 won the match!", p2WinTitle: "PLAYER 2 WINS!",
    p1Wins: "Player 1 won the match!", p1WinTitle: "PLAYER 1 WINS!",
    drawTitle: "DRAW!", drawSub: "Both fighters went down at once!",
    careerWins: "wins", careerKills: "kills",
    careerWin: "win", careerKill: "kill",
    duelWinSub: "You won the duel!", onlineWinSub: "You won online. GG!",
    onlineWinTitle: "ONLINE VICTORY!", onlineLoseTitle: "ONLINE DEFEAT",
    onlineLoseSub: "Your rival got the upper hand. Try again!",
    netLostTitle: "CONNECTION LOST!", netLostSub: "The other player left or the network dropped.",
    shareBtn: "Share", pasteBtn: "Paste",
    netAutoCopied: "Code copied! Send it to your friend.",
    oppAway: "{name} is away from the screen",
    teamWinSub: "Your team dominated the arena!", teamLoseSub: "Your team was eliminated!",
    teamWinTitle: "TEAM VICTORY!", teamLoseTitle: "TEAM DEFEAT",
    teamWinBadge: "TEAM 1 WINS!", teamLoseBadge: "TEAM 2 WINS!",
    exitBtn: "LEAVE ROOM", backToMenu: "Back to lobby",
    onlineLabel: "Online Multiplayer",
    onlineHint: "Serverless: swap codes with your friend.",
    onlineHintServer: "Server connected: create a room or join with a code.",
    serverTitle: "🌐 Online server", serverChecking: "checking…", serverOnline: "connected", serverOffline: "unavailable",
    serverCreate: "➕ Create room", serverJoin: "Join", serverRoomCode: "Room code",
    serverCopyLink: "Copy link", serverLeave: "Leave", serverManual: "Use manual codes", serverManualHide: "Hide manual codes",
    serverWaitGuest: "Room created. Send the code or link to your friend.",
    serverWaitOffer: "Connecting to the host…", serverNoRoom: "Room not found.",
    serverFull: "Room is full.", serverErrorMsg: "Server error. Try again.",
    serverRoomClosed: "The room was closed.", serverCopied: "Link copied!",
    serverGuestReady: "Connected to the host. Waiting for the match to start.",
    serverHostReady: "Your friend joined. Preparing the match…",
    serverBadCode: "Type the 4-letter room code.",
    serverConnecting: "Connecting…", serverWaiting: "Waiting…",
    serverNoIce: "Your network blocked WebRTC. Configure TURN_URL on the server.",
    serverRelay: "Restricted network: the match is relayed through the server (slightly higher latency).",
    serverRelayWait: "Network blocked P2P. The match uses the server when your friend joins.",
    quickMatchBtn: "🔎 QUICK MATCH 1v1", quickMatchCancel: "✖ CANCEL SEARCH",
    quickMatchSearching: "Looking for a player… {t}s", quickMatchFound: "Match found! Connecting…",
    quickMatchBotsSoon: "no queue? bots in {r}s",
    quickMatchBotFill: "🤖 Nobody in queue — bot match! Starting…",
    quickMatchCancelled: "Search cancelled.", quickMatchExpired: "Search expired. Try again.",
    quickMatchUnavailable: "Quick match is unavailable on this server.",
    quickMatchLeaveRoom: "Leave the current room before searching for a match.",
    bracketInQuick: "Cancel the quick match search before playing the bracket.",
    quickMatchInBracket: "You are searching the bracket. Cancel it before searching a match.",
    bracketWaitRival: "⏳ {rival} must also tap Play Bracket.",
    bracketSearching: "🔎 Looking for {rival}… {t}s",
    bracketCancelSearch: "✖ CANCEL SEARCH",
    bracketFound: "⚔️ Bracket opponent found! Connecting…",
    bracketCancelled: "Bracket search cancelled.",
    bracketExpired: "Bracket search expired. Try again.",
    bracketLeaveRoom: "Leave the current room before playing the bracket.",
    bracketUnavailable: "The online bracket needs the room server (unavailable here).",
    bracketWaitConfirm: "⏳ Registering the result on the server…",
    bracketConfirmedWin: "✅ Official result: you advanced in the bracket!",
    bracketConfirmedLoss: "❌ Official result: you were eliminated.",
    bracketVoid: "⚠️ Inconclusive result. The match did not advance.",
    bracketNoConfirm: "⚠️ The server did not register the result. The bracket did not advance.",
    netRelay: "Connected through the server (relay)",
    hostRole: "Create room", guestRole: "Join room",
    createInvite: "1. Create invite", connectAnswer: "2. Connect",
    genAnswer: "Create answer", copyCode: "Copy", copied: "Copied!",
    inviteLabel: "Send this invite to the other player",
    answerLabel: "Paste the answer they sent back",
    offerInLabel: "Paste the invite you received",
    responseLabel: "Send this answer back to the host",
    netIdle: "Choose create or join a room.",
    netCreating: "Generating code...",
    netInviteReady: "Invite ready!",
    netAnswerReady: "Answer ready!",
    netConnecting: "Connecting...", netConnected: "Connected!",
    netWaitingHost: "Waiting for host...",
    netLost: "Connection lost.", netError: "Invalid code.",
    netNoIce: "WebRTC blocked by your network.", netReconnecting: "Reconnecting...",
    netReconnectSub: "Waiting for the network. The match is paused.",
    netReconnectCount: "Reconnecting... {s}s",
    netReconnectSubCount: "The match is paused. If the network does not return in {s}s, the room will close.",
    netRematchTimeout: "The host did not respond. Try again.",
    netRematchSent: "Rematch request sent. Waiting for the host...",
    chatBoa: "Nice play!", chatCuidado: "Careful!", chatVamos: "Let's go!",
    chatGG: "GG", chatOps: "Oops!", chatEspera: "Wait!",
    tabPlay: "PLAY", tabOnline: "ONLINE",
    tabPlaySub: "Modes, map and loadout", tabOnlineSub: "Play over the internet",
    onlineModeHint: "🌐 Online mode selected — connect in the ONLINE section.",
    onlineModeLabel: "Online room mode",
    pauseSettings: "⚙️ SETTINGS",
    settingsTitle: "SETTINGS", settingsAudio: "AUDIO", settingsControls: "CONTROLS", settingsScreen: "DISPLAY",
    settingsAccessibility: "ACCESSIBILITY",
    setVolume: "Master volume", setVolumeDesc: "Game sound effects",
    setMusic: "Music volume", setMusicDesc: "Menu and match soundtrack",
    rematchBtn: "🔁 REMATCH", rematchWaiting: "WAITING FOR HOST...",
    setVibration: "Vibration", setVibrationDesc: "Vibrate when taking damage (phone/gamepad)",
    setJoySize: "Joystick size", setJoyOpacity: "Joystick opacity",
    setAppTitle: "APP", setInstallApp: "📲 INSTALL APP (FULLSCREEN)", setInstallHint: "Play without the browser bar, straight from your home screen.",
    setDeadzone: "Stick deadzone", setDeadzoneDesc: "Raise it if your fighter drifts on its own",
    setShake: "Screen shake", setShakeDesc: "Camera shake on explosions",
    setReduceMotion: "Reduce motion", setReduceMotionDesc: "Turns off shake, flashes and extra animations",
    setHighContrast: "High contrast", setHighContrastDesc: "Solid colors and defined borders",
    setDaltonism: "Color blindness mode", setDaltonismDesc: "Color filters for color blindness",
    daltonismNone: "None", daltonismProtanopia: "Protanopia", daltonismDeuteranopia: "Deuteranopia", daltonismTritanopia: "Tritanopia",
    progMissions: "🎯 Missions", progSeason: "🎫 Pass", progRanking: "🏆 Ranking",
    heroTitle: "CHARACTER", heroSub: "Looks, skins and style",
    heroChangeBtn: "CHANGE HERO",
    heroHint: "Tap a hero to equip. Their skins live in the shop's SKINS tab.",
    achieveUnlocked: "Achievement Unlocked!",
    progTitle: "PROGRESS", progSub: "Level, missions, pass and ranking", progLevelLabel: "LEVEL",
    pwaUpdated: "New version installed. Reload to update.",
    setFps: "Show FPS", setFpsDesc: "Display frame rate while playing",
    setGraphics: "Graphics", setGraphicsDesc: "Visual quality — lower it on weaker phones",
    gfxLow: "Low", gfxMedium: "Medium", gfxHigh: "High", gfxUltra: "Ultra",
    setReset: "RESTORE DEFAULTS", joySmall: "S", joyMedium: "M", joyLarge: "L",
    duelModeDesc: "Best-of-3 series • 15×15 symmetric arena",
    duelFormatLabel: "Series Format", duelFormatHint: "MD5 is used in knockout finals.",
    duelRound: "ROUND", duelRoundWon: "{name} won the round!", duelRoundDraw: "Round drawn — no points",
    duelNextRound: "NEXT ROUND IN A MOMENT", duelSeriesWon: "SERIES WON!", duelSeriesLost: "SERIES LOST",
    duelSeriesSub: "Final score {a} × {b} — {bo}",
    duelBadgeMd: "MD{bo}",
    tabProfile: "PROFILE", tabProfileSub: "Nick, avatar and summary",
    tabAccount: "ACCOUNT", tabAccountSub: "Sign in with Google and save progress",
    accountGuest: "👤 Playing as guest — your progress stays on this device.",
    accountGoogleOn: "✅ Signed in with Google — your progress is saved in the cloud.",
    accountGoogleBtn: "G Sign in with Google",
    accountSignOut: "Sign out of Google",
    accountNote: "Google sign-in is optional: you can play as a guest. With an account, progress and friends are saved.",
    retutorialBtn: "🔁 REPLAY TUTORIAL",
    profileNick: "Player Nick", profileSave: "SAVE", profileSaved: "Profile saved!",
    profileAvatar: "Avatar", profileWins: "Wins", profileLosses: "Losses", profilePoints: "Points", profileCoins: "Coins",
    profileGeneral: "OVERALL PROGRESS", profileCompetitive: "COMPETITIVE STATS",
    profileLevel: "LEVEL", profileLeaguePts: "LEAGUE PTS", profileRankedWins: "RANKED W",
    profileRankedLosses: "RANKED L", profileTrophies: "TROPHIES",
    endTraining: "💰 +{c} COINS",
    tabLeague: "LEAGUE TABLE", tabLeagueSub: "ONLINE league • monthly prize for #1",
    leagueG8: "🥇 #1 of the month wins the Pix prize", leaguePos: "Pos", leaguePlayer: "Player",
    leaguePts: "Pts", leagueW: "W", leagueL: "L", leagueYou: "YOU",
    leagueNote: "Table = MONTHLY points (resets on the 1st) • up to 15 bot matches per day score, then ONLINE only • 1st: +3 | 2nd-3rd: 0 | 4th-8th: -1 | 9th+: -2 • negative allowed (floor -30) • real players only",
    leagueOnlineHint: "🌐 Google accounts score in the League (online and vs bots).",
    tabBracket: "TOURNAMENTS", tabBracketSub: "Monthly + Sunday Cup",
    bracketHint: "Phase 1 (day 1–24): ONLINE league ranks the month's G8. Phase 2 (day 25–27): ONLINE PvP knockout for the Top 8 only.",
    champWeekly: "MONTHLY CHAMPIONSHIP", champCopa: "FLASH CUP",
    champPhase1: "PHASE 1 • LEAGUE (DAY 1–24)", champPhase2: "PHASE 2 • ONLINE KNOCKOUT (DAY 25–27)",
    champPhaseClosed: "PHASE CLOSED",
    champPhase1Hint: "ONLINE points league: +3 PTS per win. The day-24 top 8 advance.",
    bracketTieRule: "G8 tie-break: points → wins → fewer losses → trophies → nick.",
    bracketSeedsPending: "⏳ The bracket is still locking the Top 8. Try again in a moment.",
    bracketNotQualified: "🔒 Only the month's locked Top 8 can play the knockout.",
    bracketNeedEight: "🔒 The knockout locks once the League has 8 ranked players this month.",
    champPhase2Qualified: "You are in the month's G8. PvP knockout against the top 7.",
    champPhase2NoQual: "Only the League Top 8 play the month's knockout.",
    champClosedHint: "The Monthly Championship reopens on day 1. The Flash Cup runs on Sundays.",
    champPhase1Lock: "🔒 PHASE 1 • LEAGUE", champClosedLock: "🔒 PHASE CLOSED",
    champPhase2Lock: "🔒 WAIT FOR PHASE 2",
    champLocked: "🔒 The knockout opens on day 25.",
    champNotQualified: "You are not in the League G8 yet.",
    copaPlay: "⚡ PLAY CUP", copaWon: "ADVANCED", copaLost: "ELIMINATED", copaChampion: "CHAMPION",
    copaProjected: "PROJECTED", copaAdvanced: "⚡ Advanced in the Flash Cup!",
    copaClosed: "⚡ The Flash Cup runs on Sunday.", copaFinished: "Your Cup run is already over.",
    copaChampionToast: "🏆 FLASH CUP CHAMPION! +{c} 💰 +{t} 🏆",
    copaOpenTitle: "⚡ FLASH CUP • OPEN", copaClosedTitle: "⚡ FLASH CUP • SUNDAY",
    copaChampionTitle: "🏆 FLASH CUP CHAMPION", copaEliminatedTitle: "CUP OVER FOR YOU",
    copaOpenHint: "Open 8-player bracket • 3 MD3 rounds • no G8 required.",
    copaClosedHint: "Fast 8-player bracket, open to every rank. Back on Sunday.",
    copaChampionHint: "You won all three matches and took the weekly prize.",
    copaEliminatedHint: "The Cup returns next Sunday. Your run this week is over.",
    copaReward: "🏆 Champion: +300 💰 and +40 🏆 • runner-up and semifinalists earn match trophies",
    copaWinTitle: "FLASH CUP CHAMPION!", copaWinSub: "You won all three Flash Cup matches!",
    bracketQuarters: "QUARTER-FINALS", bracketSemis: "SEMI-FINALS", bracketFinal: "GRAND FINAL",
    bracketFinalTime: "Day 27 • 7:30 PM", bracketSchedule: "📅 SCHEDULE", bracketWatch: "🔴 WATCH LIVE",
    bracketScheduleTitle: "SCHEDULE MATCH", bracketDay: "Day", bracketTime: "Time",
    bracketPropose: "PROPOSE TIME", bracketAccept: "ACCEPT PROPOSAL", bracketClear: "CLEAR SCHEDULE",
    bracketScheduleCleared: "Scheduled match time cleared!",
    bracketResetBtn: "🔄 RESET TOURNAMENT", bracketResetConfirm: "Are you sure you want to reset the tournament? All match results and schedules will be cleared.",
    bracketResetDone: "Tournament reset successfully!",
    bracketResetLocal: "Local view reset. Enter the organizer key to reset the server.",
    bracketResetKeyAsk: "Organizer key (to reset the tournament on the server — leave empty to clear only this device):",
    bracketResetBadKey: "Wrong key: only this device was cleared.",
    pixModalTitle: "REGISTER PIX KEY", pixModalBtn: "🔑 REGISTER PIX KEY", pixSaved: "Pix key saved successfully!", pixRemoved: "Pix key removed.",
    // 💰 Pix wallet (v186): balance, prize and invites.
    walletTitle: "PIX WALLET",
    walletNeedLogin: "Sign in with Google to receive via Pix and earn invite bonuses.",
    walletLoginBtn: "SIGN IN WITH GOOGLE",
    walletLoginFail: "Could not sign in with Google. Try again.",
    walletLoginUnavailable: "Login unavailable on this device.",
    walletTotal: "TO RECEIVE",
    walletInvitesLine: "Invites",
    walletLeagueLine: "Month league",
    walletClaimBtn: "💸 REQUEST PIX",
    walletClaimNothing: "Nothing to request right now.",
    walletMinToWithdraw: "🎯 {x} to go before you can withdraw (min {y})",
    walletPendingPix: "📨 {n} awaiting payment",
    walletPaidPix: "✅ {n} already paid",
    walletPrizeDispute: "in dispute — the month's #1 takes the prize",
    walletPrizeWon: "WON! Tap to claim",
    walletPrizeSent: "📨 claim sent — awaiting payment",
    walletPrizePaid: "✅ paid on {d}",
    inviteTitle: "INVITE FRIENDS • R$ 1.50 PER FRIEND",
    inviteYourCode: "Your invite code",
    inviteCopy: "📋 COPY",
    inviteCopied: "Code copied!",
    inviteShare: "📤 SHARE",
    inviteShareText: "🎮 Play Blast Royale with me! Use my code {c} so we can play together:",
    inviteLinkCopied: "Link copied!",
    inviteByLabel: "Invited by",
    inviteEnterLabel: "Got an invite code?",
    inviteApply: "USE",
    inviteApplied: "🎟️ Code applied successfully! {name} earns R$ 1.50 once you play {n} matches.",
    inviteAlready: "You already used an invite code.",
    inviteSelf: "You can't use your own code.",
    inviteInvalid: "Code not found. Check with whoever invited you.",
    inviteNotNew: "🔒 This code is for new players only — your account already played 3+ matches.",
    inviteNewOnly: "🔒 Invite codes are for new players only (your account already has matches).",
    inviteNeedLogin: "Sign in with Google to use invite codes.",
    inviteBonusNote: "R$ 1.50 for you and R$ 1.50 for your friend • friend must play 3 matches • max R$ 15/month • min payout R$ 5",
    inviteOwnProgress: "🎁 Play {n} matches and earn R$ 1.50! Progress: {m}/{n}",
    inviteRefToast: "🎟️ You were invited! Open the Wallet 💰 and confirm the code.",
    inviteRefNeedLogin: "🎟️ You were invited! Sign in with Google (Settings → Account) to activate the code.",
    inviteFriendsOn: "friends",
    inviteMatches: "matches",
    inviteCappedNote: "monthly limit reached",
    inviteClaimSent: "✅ Pix requested! The organizer will send the payment.",
    bracketSet: "📅 {d} • {t}", bracketTbd: "TBD", bracketProposed: "Proposal sent: {d} at {t}",
    bracketAccepted: "Time accepted! Match scheduled.", bracketWaitingAccept: "Waiting for the opponent to accept...",
    bracketCountdown: "⏳ {t}",
    bracketPlayCta: "⚔️ PLAY BRACKET (ONLINE)",
    bracketWonLock: "✅ WIN • WAITING FOR NEXT ROUND",
    bracketLostLock: "❌ ELIMINATED THIS ROUND",
    bracketAwaitRival: "⏳ WAITING FOR OPPONENT",
    // 💰 Monthly championship with a real prize (money) — table + bracket.
    champPrizeTitle: "MONTH LEAGUE • REAL PRIZE",
    champPrizeTable: "{n} for the #1 on the TABLE",
    champPrizeBracket: "{n} for the BRACKET CHAMPION (real players only)",
    champPrizeNote: "Payout via Pix • match-fixing = disqualification",
    champCountdownQual: "The table closes in {t}",
    champCountdownKo: "Knockout closes in {t}",
    champCountdownClosed: "Next league starts in {t}",
    champReminderTitle: "⚔️ Your match vs {rival} has started!",
    champReminderCta: "PLAY NOW",
    champClaimOpen: "💰 CLAIM PRIZE",
    champClaimTitle: "🏆 PRIZE SECURED!",
    champClaimBody: "You won {p}. Enter your Pix key to receive it.",
    champClaimTablePrize: "the {n} table prize (#1 on the table)",
    champClaimBracketPrize: "the {n} bracket prize (champion of the bracket)",
    champClaimPix: "Pix key",
    champClaimSend: "SEND PIX KEY",
    champClaimLater: "LATER",
    champClaimSent: "✅ Claim registered! The organizer will send the Pix.",
    champClaimDuplicate: "✅ This prize was already registered.",
    champClaimMissing: "Enter your Pix key.",
    champClaimErr: "Could not register. Try again.",
    champNoPix: "📩 Claim pending — tap CLAIM PRIZE",
    champChampionToast: "🏆 BRACKET CHAMPION! +{c} 💰 +{t} 🏆",
    botCapReached: "0 PTS • daily bot limit ({n}) — play ONLINE to score",
    weeklyToast: "🎲 Weekly Rule: {name} — bot matches only!",
    serverShare: "📤 Invite a friend",
    serverShareText: "Come play Blast Royale! Join my room {code}!",
    shareResultBtn: "📤 SHARE RESULT",
    shareSaved: "📥 Image downloaded! Post it anywhere.",
    shareError: "Couldn't generate the image.",
    shareCardTagline: "Play free in your browser",
    shareCardWin: "ROYALE VICTORY!",
    shareCardRank: "#{n} of {t}",
    shareCardKills: "💥 {n} eliminations",
    shareCardTime: "⏱ survived {t}",
    leaguePlayBtn: "🏅 PLAY ONLINE LEAGUE (+3 PTS)",
    lobbyLiveTitle: "MATCH LIVE", lobbyLiveCta: "WATCH",
    lobbyProfileHint: "Open profile",
    tabShop: "VISUAL SHOP", tabShopSub: "Character, bomb and effect skins",
    shopCoins: "coins", shopDaily: "🎁 DAILY", shopTest: "+200 COINS", shopZeroP2W: "Cosmetics never change damage, health or range.",
    shopChars: "CHARACTERS", shopBombs: "BOMBS", shopBuy: "BUY {n} 💰", shopEquip: "EQUIP",
    shopEquipped: "✓ IN USE", shopOwned: "OWNED", shopInUse: "IN USE", shopNotEnough: "Not enough coins. Play matches to earn more!",
    shopBought: "{name} unlocked!", shopEquippedMsg: "{name} equipped!", shopDailyDone: "Daily reward already claimed today.",
    shopDailyGain: "🎁 +100 daily coins!", shopTestGain: "🧪 +200 test coins!",
    shopTabSkins: "SKINS", shopTabBombs: "BOMBS", shopTabExplosions: "BLASTS", shopTabTrails: "TRAILS", shopTabAvatars: "AVATARS",
    shopAdChest: "📺 CHEST +40 💰", shopChestGain: "📺 +40 coins from the sponsored chest!", shopDefault: "↩ USE DEFAULT",
    previewBuy: "BUY {n} 💰", previewEquip: "EQUIP", previewInUse: "✓ IN USE",
    previewConfirmTitle: "Confirm buying {name} for {n} 💰?",
    previewConfirmBody: "Balance now: {a} 💰 • after purchase: {b} 💰",
    previewConfirmYes: "CONFIRM", previewConfirmNo: "CANCEL", previewOwned: "Already yours — just equip it.",
    endTrainingCap: "🚫 Limit of 5 bot wins per day — play ONLINE for more rewards.",
    endMatchCoins: "💰 +{c}",
    doubleRewardBtn: "DOUBLE +40 COINS", doubleGain: "📺 +40 extra coins!",
    adBadge: "REWARDED AD", adNote: "Local test: the real video only appears in the Android app with AdMob configured.",
    adSimulating: "Simulating Rewarded Ad...", adDailyCap: "Daily ad limit reached (5/day).",
    adTypeCap: "You already used this ad today.", adUnavailable: "Ad unavailable right now. Try again later.",
    tabEvent: "EVENT", tabEventSub: "Rotates every 3 hours • outside the League",
    eventNextLabel: "Next event in", eventGoal: "Win 2 matches in this event",
    eventNextUp: "Up next", eventStartsIn: "in", eventRotated: "🎪 New event: {name}!",
    eventFirstReward: "🎪 Event: 1st win! +10 coins. One more for +35 coins and +25 XP.",
    eventSplashBadge: "EVENT ACTIVE", eventSplashTag: "3H • Outside the League • Reward every 2 wins",
    eventHudChip: "EVENT",
    eventRewardReady: "Reward of +35 coins and +25 XP claimed!",
    eventPlayBtn: "PLAY EVENT", eventNoLeague: "The event grants no League points or trophies.",
    eventRewardGranted: "🎪 Event: +35 coins and +{x} XP for the 2nd win!",
    eventProgressLine: "🎪 Event: win {n}/2 — {m} more for the reward.",
    eventLossLine: "🎪 Event: {n}/2 wins this cycle.",
    spinTitle: "LUCKY SPIN", spinSub: "Spin once a day: +50, +100 or +200 coins", spinBtn: "SPIN", spinUsed: "USED TODAY", spinGain: "🎰 +{n} coins!",
    spectateTitle: "LIVE GRANDSTAND", camTotal: "FULL VIEW", camP1: "FOLLOW P1", camP2: "FOLLOW P2",
    spectateExit: "EXIT", cheerHint: "CHEER", spectateVs: "{a} × {b}",
    voicePanel: "Voice chat", voiceMicOn: "Turn mic on", voiceMicOff: "Turn mic off",
    voiceMuteOpp: "Mute opponent", voiceUnmuteOpp: "Hear opponent", voiceReport: "Report opponent",
    voiceMicUnavailable: "Microphone unavailable on this device.",
    voiceMicDenied: "Microphone permission denied. Voice is off.",
    voiceReportTitle: "REPORT PLAYER",
    voiceReportSub: "Report {name} for inappropriate voice or abusive behavior?",
    voiceReportSend: "SEND REPORT", voiceReportCancel: "CANCEL",
    voiceReportSent: "Report sent for review.",
    statsYou: "YOU", statsPlayed: "MATCHES", statsWins: "WINS", statsLosses: "LOSSES",
    statsWinRate: "WIN RATE", statsLeaguePts: "LEAGUE PTS",
    statsFoot: "Ranked stats • Updated after every match",
    statsNoData: "Stats unavailable for this player.",
    nickPlaceholder: "Type your nick...",
    lobbyNoNick: "Player (No Nick)", nickFallback: "PLAYER",
    nickModalTitle: "Choose your Nick to compete",
    nickModalSub: "Your nick appears in the League and the Knockout. 3 to 15 characters.",
    nickModalSave: "SAVE AND CONTINUE",
    nickErrShort: "The nick needs at least 3 characters.",
    nickErrLong: "The nick can have at most 15 characters.",
    nickErrSpaces: "The nick cannot contain double spaces.",
    nickSaved: "Nick saved!",
    rotateTitle: "Rotate your phone to play",
    rotateSub: "The arena is played in landscape, fullscreen.",
    rotateBtn: "GO FULLSCREEN",
    leagueEmpty: "No players on the table yet. Play ONLINE to make your debut!",
    bracketEmpty: "No ranked players yet. The ONLINE League feeds the knockout.",
    copaNeedPlayers: "The Flash Cup needs 8 real players in the League to open.",
    trainingBot: "TRAINING BOT",
    profileSyncLocal: "📴 Local mode — go online to sync",
    profileSyncOnline: "☁️ Synced with the cloud",
    profileSyncAuth: "☁️ Connecting to Firebase..."
  }
};

/* ========================================================================
   2. ACHIEVEMENTS
   ======================================================================== */
const ACHIEVEMENTS = {
  first_blood: { icon: '🩸', title: 'Primeiro Sangue', desc: 'Elimine seu primeiro oponente', titleEn: 'First Blood', descEn: 'Take down your first opponent', check: s => s.kills >= 1 },
  killer: { icon: '💀', title: 'Assassino', desc: 'Elimine 5 em uma partida', titleEn: 'Assassin', descEn: 'Take down 5 in one match', check: s => s.maxKillsInMatch >= 5 },
  survivor: { icon: '🛡️', title: 'Sobrevivente', desc: 'Sobreviva por 3 minutos', titleEn: 'Survivor', descEn: 'Survive for 3 minutes', check: s => s.maxSurvivalTime >= 180 },
  champion: { icon: '🏆', title: 'Campeão', desc: 'Vença sua primeira partida', titleEn: 'Champion', descEn: 'Win your first match', check: s => s.wins >= 1 },
  collector: { icon: '📦', title: 'Colecionador', desc: 'Vença 5 partidas', titleEn: 'Collector', descEn: 'Win 5 matches', check: s => s.wins >= 5 },
  master: { icon: '👑', title: 'Mestre da Arena', desc: 'Vença 10 partidas', titleEn: 'Arena Master', descEn: 'Win 10 matches', check: s => s.wins >= 10 },
  veteran: { icon: '🎖️', title: 'Veterano', desc: 'Jogue 20 partidas', titleEn: 'Veteran', descEn: 'Play 20 matches', check: s => s.matches >= 20 },
  godlike: { icon: '🌟', title: 'Divino', desc: '10 kills em uma partida', titleEn: 'Godlike', descEn: '10 kills in one match', check: s => s.maxKillsInMatch >= 10 },
  marathon: { icon: '⏱️', title: 'Maratonista', desc: 'Sobreviva 5 minutos', titleEn: 'Marathoner', descEn: 'Survive for 5 minutes', check: s => s.maxSurvivalTime >= 300 },
  warrior: { icon: '⚔️', title: 'Guerreiro', desc: '50 eliminações no total', titleEn: 'Warrior', descEn: '50 eliminations in total', check: s => s.kills >= 50 }
};
// Textos de conquistas disponíveis em PT e EN sem duplicar a lógica.
function achievementText(ach) {
  const en = currentLang === 'en';
  return { title: (en && ach.titleEn) || ach.title, desc: (en && ach.descEn) || ach.desc };
}

/* ========================================================================
   3. SOUND EFFECTS
   ======================================================================== */
/* Pool de áudio .mp3: buffers decodificados e reutilizáveis, nunca corta
   sons simultâneos e falha em silêncio quando o arquivo não existe ainda. */
class AudioPool {
  constructor() { this.ctx = null; this.buffers = {}; this.loading = {}; this.urls = {}; }
  register(name, urls) { this.urls[name] = Array.isArray(urls) ? urls.filter(Boolean) : [urls]; if (this.ctx) this._load(name); }
  init(ctx) {
    if (ctx) this.ctx = ctx;
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    Object.keys(this.urls).forEach(name => this._load(name));
  }
  _load(name) {
    if (!this.ctx || this.buffers[name] || this.loading[name]) return;
    this.loading[name] = true;
    const list = this.urls[name] || [];
    const tryAt = (i) => {
      if (i >= list.length) { this.loading[name] = false; return; }
      fetch(list[i])
        .then(res => (res && res.ok ? res.arrayBuffer() : Promise.reject(new Error('miss'))))
        .then(data => {
          this.loading[name] = false;
          const done = buf => { if (buf) this.buffers[name] = buf; };
          try {
            const p = this.ctx.decodeAudioData(data, done, () => {});
            if (p && typeof p.then === 'function') p.then(done, () => {});
          } catch (e) {}
        })
        .catch(() => tryAt(i + 1));
    };
    tryAt(0);
  }
  has(name) { return !!this.buffers[name]; }
  play(name, vol = 0.8, rate = 1) {
    if (typeof SFX !== 'undefined' && SFX.muted) return false;
    const ctx = this.ctx;
    const buf = this.buffers[name];
    if (!ctx || !buf) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.max(0.5, Math.min(2, rate * (0.97 + Math.random() * 0.06)));
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, vol));
      src.connect(gain);
      gain.connect((typeof SFX !== 'undefined' && SFX.master) || ctx.destination);
      src.start(ctx.currentTime);
      src.onended = () => { try { src.disconnect(); gain.disconnect(); } catch (e) {} };
      return true;
    } catch (e) { return false; }
  }
}
const AUDIO_POOL = new AudioPool();
/* SFX gravados em audio/. Os arquivos existem na pasta audio/; o pool tenta
   carregá-los e cai para tons sintéticos se faltar algum. */
const AUDIO_POOL_FALLBACK = {
  bomb_place: 'audio/slam_06.mp3',
  explosion: 'audio/explosion.mp3',
  dash: 'audio/spring_03.mp3',
  powerup: 'audio/bell_01.mp3',
  win: 'audio/bell_02.mp3',
  // 🎵 Stingers da trilha (gerados por tools/audio/gen-music.js).
  victory: 'audio/stinger_victory.mp3',
  defeat: 'audio/stinger_defeat.mp3',
  final2: 'audio/stinger_final2.mp3'
};
['bomb_place', 'explosion', 'dash', 'powerup', 'win', 'victory', 'defeat', 'final2'].forEach(name => {
  AUDIO_POOL.register(name, [AUDIO_POOL_FALLBACK[name]]);
});

class SoundFX {
  // Recorded SFX from "100 CC0 SFX" (OpenGameArt, CC0); synth tones are fallback only
  constructor() { this.ctx = null; this.muted = false; this.volume = 0.8; this.master = null; this.samples = {}; this.samplesLoading = false; this.lastExpl = 0; }
  init() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.volume;
          this.master.connect(this.ctx.destination);
        }
      } catch (e) {}
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.loadSamples();
    AUDIO_POOL.init(this.ctx);
  }
  loadSamples() {
    if (!this.ctx || this.samplesLoading) return;
    this.samplesLoading = true;
    const names = ['explosion', 'hit_01', 'hit_02', 'hit_03', 'glass_02', 'glass_03', 'wooden_01', 'slam_05', 'slam_06', 'spring_03', 'bell_01', 'bell_02', 'noise_02'];
    names.forEach(name => {
      fetch(`./audio/${name}.mp3`)
        .then(res => (res && res.ok ? res.arrayBuffer() : null))
        .then(data => {
          if (!data) return;
          const done = buf => { if (buf) this.samples[name] = buf; };
          try {
            const p = this.ctx.decodeAudioData(data, done, () => {});
            if (p && typeof p.then === 'function') p.then(done, () => {});
          } catch (e) {}
        })
        .catch(() => {});
    });
  }
  toggleMute() { this.muted = !this.muted; return this.muted; }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }
  _out() { return this.master || this.ctx.destination; }
  // Durante o lobby/menu o jogo roda uma partida-demo escondida de fundo.
  // Ela não pode disparar sons de bombas/explosões/pickups na tela inicial.
  _menuDemo() {
    try {
      if (typeof match !== 'undefined' && match && match.demoMode) return true;
      if (typeof UI !== 'undefined' && UI.startScreen && !UI.startScreen.classList.contains('hidden')) return true;
    } catch (e) {}
    return false;
  }
  _sample(name, vol, rate = 1) {
    if (this.muted || !this.ctx) return false;
    const buf = this.samples[name];
    if (!buf) return false;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g); g.connect(this._out());
    src.start(t);
    return true;
  }
  _pick(list) { return list[(Math.random() * list.length) | 0]; }
  _tone(type, freq, dur, vol, ramp) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (ramp) o.frequency.exponentialRampToValueAtTime(ramp, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this._out());
    o.start(t); o.stop(t + dur + 0.02);
  }
  playPlaceBomb() {
    if (this._menuDemo()) return;
    if (AUDIO_POOL.play('bomb_place', 0.55)) return;
    if (this._sample('wooden_01', 0.6, 0.95 + Math.random() * 0.12)) return;
    this._tone('sine', 220, 0.1, 0.16, 90);
  }
  playExplosion(df = 1.0) {
    if (this._menuDemo()) return;
    if (this.muted || !this.ctx || df <= 0.05) return;
    if (df > 0.35) MUSIC.duck();
    const vol = Math.min(0.95, 0.9 * df);
    const nowMs = performance.now();
    if (AUDIO_POOL.play('explosion', vol, 1)) { this.lastExpl = nowMs; return; }
    if (nowMs - this.lastExpl > 45 && this._sample('explosion', vol, 0.88 + Math.random() * 0.14)) {
      this.lastExpl = nowMs;
      this._sample('slam_06', vol * 0.6, 0.7 + Math.random() * 0.1);
      return;
    }
    if (this.samples.explosion) return;
    const t = this.ctx.currentTime;
    const dur = 0.42;
    const sz = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, sz, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < sz; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sz * 0.35));
    const n = this.ctx.createBufferSource(); n.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(520, t); f.frequency.exponentialRampToValueAtTime(95, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol * 0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(this._out()); n.start(t);
    this._tone('triangle', 110, 0.35, vol * 0.4, 32);
  }
  playShockwave() {
    if (this._menuDemo()) return;
    MUSIC.duck(420, 0.45);
    if (this._sample('slam_05', 0.78, 0.85 + Math.random() * 0.12)) return;
    this._tone('sawtooth', 320, 0.34, 0.18, 55);
  }
  playCryo() {
    if (this._menuDemo()) return;
    if (this._sample(this._pick(['glass_02', 'glass_03']), 0.55, 0.95 + Math.random() * 0.12)) return;
    [1200, 1650, 2100].forEach((fr) => this._tone('sine', fr, 0.26, 0.07, fr * 0.65));
  }
  playDash() {
    if (this._menuDemo()) return;
    if (AUDIO_POOL.play('dash', 0.3)) return;
    if (this._sample('spring_03', 0.3, 1.3 + Math.random() * 0.15)) return;
    this._tone('sine', 280, 0.16, 0.1, 640);
  }
  playPortal() {
    if (this._menuDemo()) return;
    if (this._sample('noise_02', 0.45, 1.15 + Math.random() * 0.1)) return;
    this._tone('triangle', 380, 0.24, 0.12, 920);
  }
  playPickup() {
    if (this._menuDemo()) return;
    if (AUDIO_POOL.play('powerup', 0.5)) return;
    if (this._sample('bell_02', 0.5, 0.98 + Math.random() * 0.06)) return;
    [587.33, 880].forEach((f) => this._tone('sine', f, 0.17, 0.1));
  }
  playHit() {
    if (this._menuDemo()) return;
    if (this._sample(this._pick(['hit_01', 'hit_02', 'hit_03']), 0.65, 0.92 + Math.random() * 0.18)) return;
    this._tone('sawtooth', 160, 0.24, 0.18, 55);
  }
  playWarning() {
    if (this._menuDemo()) return;
    if (this._sample('bell_01', 0.5, 0.92)) return;
    this.playBeep();
  }
  playBeep() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(440, t);
    o.frequency.setValueAtTime(554.37, t + 0.12);
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(g); g.connect(this._out());
    o.start(t); o.stop(t + 0.28);
  }
  playVictory() {
    if (this.muted || !this.ctx) return;
    if (AUDIO_POOL.play('victory', 0.85)) return;
    if (AUDIO_POOL.play('win', 0.7)) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => this._tone('triangle', f, 0.47, 0.14));
  }
  /* Fase 2 — anúncios de combate: multi-kill e FINAL 2. */
  playKillAnnounce(chain) {
    if (this.muted || !this.ctx || this._menuDemo()) return;
    const base = chain >= 5 ? 392 : chain === 4 ? 440 : chain === 3 ? 493.88 : 523.25;
    const steps = chain >= 5 ? [0, 3, 5, 7, 12] : chain === 4 ? [0, 4, 7, 12] : chain === 3 ? [0, 4, 7] : [0, 7];
    steps.forEach((semi, i) => {
      const f = base * Math.pow(2, semi / 12);
      setTimeout(() => this._tone('square', f, 0.16, 0.12), i * 70);
    });
  }
  playFinalTwo() {
    if (this.muted || !this.ctx || this._menuDemo()) return;
    if (AUDIO_POOL.play('final2', 0.9)) return;
    this._tone('sawtooth', 220, 0.5, 0.13, 110);
    setTimeout(() => this._tone('sawtooth', 246.94, 0.62, 0.13, 123.47), 170);
  }
  /* 🎵 Derrota: sting real (gerado) com fallback em tons descendentes. */
  playDefeat() {
    if (this.muted || !this.ctx) return;
    if (AUDIO_POOL.play('defeat', 0.85)) return;
    [392, 329.63, 261.63, 196].forEach((f, i) => setTimeout(() => this._tone('triangle', f, 0.4, 0.13), i * 150));
  }
  playUnlock() {
    if (this.muted || !this.ctx) return;
    [659.25, 880, 1174.66].forEach((f, i) => setTimeout(() => this._tone('triangle', f, 0.26, 0.12), i * 70));
  }
  playEventStart() {
    if (this.muted || !this.ctx) return;
    [392, 523.25, 659.25].forEach((f, i) => setTimeout(() => this._tone('sawtooth', f, 0.22, 0.07), i * 90));
  }
}

const SFX = new SoundFX();

class MusicPlayer {
  // Tracks: "Space City" (menu) and "Virtual Rush" (battle), both CC0 from OpenGameArt
  constructor() {
    this.src = { menu: './audio/music_menu.mp3', battle: './audio/music_battle.mp3', final: './audio/music_final.mp3' };
    this.els = {};
    this.current = null;
    this.volume = 0.45;
    this.muted = false;
    this.unlocked = false;
    this.bus = 0.55;
    this.sceneGain = { menu: 1, battle: 0.8, final: 0.75 };
    this.duckUntil = 0;
    this._duckTimer = null;
  }
  _el(name) {
    if (!this.els[name]) {
      const a = new Audio(this.src[name]);
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      this.els[name] = a;
    }
    return this.els[name];
  }
  _level() {
    if (this.muted) return 0;
    return this.volume * this.bus * (this.sceneGain[this.current] || 1);
  }
  _ducked() { return performance.now() < this.duckUntil; }
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.play(this.current || 'menu', true);
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    const el = this.current ? this.els[this.current] : null;
    if (el && !el._fadeTimer) el.volume = this._ducked() ? this._level() * 0.35 : this._level();
  }
  setMuted(m) {
    this.muted = !!m;
    clearTimeout(this._duckTimer); this._duckTimer = null; this.duckUntil = 0;
    const el = this.current ? this.els[this.current] : null;
    if (el) { clearInterval(el._fadeTimer); el._fadeTimer = null; el.volume = this._level(); }
  }
  duck(ms = 520, factor = 0.35) {
    if (!this.unlocked || this.muted || this.current !== 'battle') return;
    const el = this.els[this.current];
    if (!el || el.paused) return;
    clearInterval(el._fadeTimer); el._fadeTimer = null;
    this.duckUntil = Math.max(this.duckUntil, performance.now() + ms);
    el.volume = this._level() * factor;
    clearTimeout(this._duckTimer);
    this._duckTimer = setTimeout(() => {
      this.duckUntil = 0; this._duckTimer = null;
      if (!this.muted) this._fade(el, this._level(), 320);
    }, ms);
  }
  play(name, force = false) {
    if (!this.src[name] || (!force && this.current === name)) return;
    const prev = this.current ? this.els[this.current] : null;
    if (prev && prev !== this.els[name]) this._fade(prev, 0, 420, () => { try { prev.pause(); } catch (e) {} });
    this.current = name;
    if (!this.unlocked) return;
    const el = this._el(name);
    if (!el.paused && !force) return;
    el.volume = 0;
    const started = el.play();
    if (started && started.catch) started.catch(() => {});
    this._fade(el, this._level(), 900);
  }
  // 🎵 v196: música só no lobby — desvanece e para a trilha atual.
  stop(ms = 420) {
    const el = this.current ? this.els[this.current] : null;
    this.current = null;
    if (!el) return;
    this._fade(el, 0, ms, () => { try { el.pause(); } catch (e) {} });
  }
  _fade(el, target, ms, done) {
    clearInterval(el._fadeTimer);
    const from = el.volume;
    const t0 = performance.now();
    el._fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = from + (target - from) * k;
      if (k >= 1) { clearInterval(el._fadeTimer); el._fadeTimer = null; if (done) done(); }
    }, 40);
  }
}
const MUSIC = new MusicPlayer();

/* ========================================================================
   4. GAME CONSTANTS
   ======================================================================== */
// A arena padrão é 35×35; o Duelo 1v1 usa uma arena compacta 15×15.
// Essas dimensões viram variáveis para o mesmo motor atender os dois formatos.
let GRID_SIZE = 35;
let GRID_MID = (GRID_SIZE - 1) / 2;
let MAX_RING = Math.ceil(GRID_SIZE / 2);
const TILE_SIZE = 48;
const PLAYER_RADIUS = 14.5;
let WORLD_PX = GRID_SIZE * TILE_SIZE;
const MAX_SHAKE = 6;
const IS_TOUCH = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
// Tela cheia só entra quando há um gesto do jogador (exigência dos navegadores).
function requestGameFullscreen() {
  if (!IS_TOUCH) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && typeof p.catch === 'function') p.then(lockLandscape).catch(() => {});
  } catch (err) { /* iOS Safari não permite tela cheia fora de vídeo */ }
}
// Só faz sentido em celular/tablet de toque e exige tela cheia.
const IS_PHONE = IS_TOUCH;
function lockLandscape() {
  if (!IS_PHONE) return;
  try {
    const so = screen.orientation;
    if (so && typeof so.lock === 'function' && (document.fullscreenElement || document.webkitFullscreenElement)) {
      Promise.resolve(so.lock('landscape')).catch(() => {});
    }
  } catch (err) { /* iOS não permite travar orientação */ }
}
function isPortraitScreen() {
  return !!(window.matchMedia && matchMedia('(orientation: portrait)').matches);
}
// Em retrato no celular a arena não cabe: bloqueia com aviso e pausa o jogo local.
// No LOBBY de celular pequeno o mesmo aviso pede a rotação (sem pausar nada).
function updateRotateGate() {
  const gate = document.getElementById('rotateGate');
  const inGame = !!(match.running && !match.ended && !match.demoMode);
  const inLobby = !!(UI.startScreen && !UI.startScreen.classList.contains('hidden'));
  const smallScreen = Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 520;
  const blocked = IS_PHONE && isPortraitScreen() && (inGame || (inLobby && smallScreen));
  if (gate) gate.classList.toggle('hidden', !blocked);
  document.body.classList.toggle('rotate-locked', blocked);
  if (blocked) {
    if (match.running && !match.demoMode && !match.ended && !match.netRole && !match.paused) {
      match.paused = true;
      match.pausedByRotate = true;
    }
    resetJoystick();
  } else {
    if (match.pausedByRotate) { match.paused = false; match.pausedByRotate = false; }
    lockLandscape();
  }
}
const DASH_CHAIN_DELAY = 1;
const DASH_RECHARGE_STEP = 5;
const DASH_DURATION = 0.16;

const CELL = { FLOOR: 0, CRUSHED: 1, PILLAR: 2, CRATE: 3, BUSH: 4, AIRDROP_CRATE: 5 };

const POWERUP_TYPES = {
  BOMB: { icon: '💣', color: '#38bdf8', label: '+1 BOMB' },
  RANGE: { icon: '🔥', color: '#fb923c', label: '+1 RANGE' },
  SPEED: { icon: '👟', color: '#a3e635', label: '+SPEED' },
  KICK: { icon: '🥾', color: '#34d399', label: '+KICK' },
  SHIELD: { icon: '🛡️', color: '#22d3ee', label: 'SHIELD' },
  SHOCK: { icon: '🌀', color: '#fbbf24', label: '+2 SHOCK' },
  CRYO: { icon: '❄️', color: '#67e8f9', label: '+2 CRYO' },
  C4: { icon: '📡', color: '#f43f5e', label: '+2 C4' },
  SMOKE: { icon: '💨', color: '#cbd5e1', label: '+1 FUMAÇA' },
  DOUBLE: { icon: '💣', color: '#f472b6', label: 'BOMBA DUPLA' },
  GOLD: { icon: '🪙', color: '#facc15', label: '+2 MOEDAS' }
};

/* Desenho único das bombas — usado na Loja (cards + preview) e na arena.
   `size` é o diâmetro base; `time` (segundos) anima pavio, anéis e partículas. */
function drawBombVisual(g, bombType, x, y, size, time) {
  if (!g) return;
  const t = Number(time) || 0;
  const s = Math.max(12, Number(size) || 32);
  const r = s * 0.5;
  const rrPath = (px, py, w, h, rad) => {
    const q = Math.min(rad, w * 0.5, h * 0.5);
    g.beginPath();
    g.moveTo(px + q, py);
    g.lineTo(px + w - q, py);
    g.quadraticCurveTo(px + w, py, px + w, py + q);
    g.lineTo(px + w, py + h - q);
    g.quadraticCurveTo(px + w, py + h, px + w - q, py + h);
    g.lineTo(px + q, py + h);
    g.quadraticCurveTo(px, py + h, px, py + h - q);
    g.lineTo(px, py + q);
    g.quadraticCurveTo(px, py, px + q, py);
    g.closePath();
  };
  const spark = (sx, sy, scale) => {
    const k = 0.75 + Math.abs(Math.sin(t * 17)) * 0.55;
    g.fillStyle = `rgba(254,240,138,${0.85 * scale})`;
    g.beginPath(); g.arc(sx, sy, Math.max(1.2, s * 0.055 * k), 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(251,146,60,${0.8 * scale})`;
    g.lineWidth = Math.max(1, s * 0.028);
    for (let i = 0; i < 3; i++) {
      const a = t * 7 + i * 2.1;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + Math.cos(a) * s * 0.11 * k, sy + Math.sin(a) * s * 0.11 * k);
      g.stroke();
    }
  };

  g.save();
  g.translate(x, y);

  const drawClassic = () => {
    const br = r * 0.88;
    const grad = g.createRadialGradient(-br * 0.35, -br * 0.4, br * 0.05, 0, 0, br);
    grad.addColorStop(0, '#8b98a9');
    grad.addColorStop(0.4, '#334155');
    grad.addColorStop(1, '#070d17');
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, 0, br, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(148,163,184,0.55)'; g.lineWidth = Math.max(1, s * 0.04);
    g.beginPath(); g.arc(0, 0, br, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.arc(-br * 0.18, -br * 0.2, br * 0.62, -2.5, -0.9); g.stroke();
    g.fillStyle = '#0f172a';
    g.beginPath(); g.arc(br * 0.24, -br * 0.82, s * 0.07, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#d97706'; g.lineWidth = Math.max(1.2, s * 0.05);
    g.beginPath();
    g.moveTo(br * 0.24, -br * 0.82);
    g.quadraticCurveTo(br * 0.55, -br * 1.25, br * 0.82, -br * 1.12);
    g.stroke();
    spark(br * 0.82, -br * 1.12, 1);
  };

  if (bombType === 'dynamite') {
    const stickW = s * 0.23, stickH = s * 0.72;
    for (let i = -1; i <= 1; i++) {
      g.save();
      g.rotate(i * 0.1);
      const bx = i * s * 0.25 - stickW / 2;
      const by = -stickH / 2 + s * 0.04;
      const grd = g.createLinearGradient(bx, 0, bx + stickW, 0);
      grd.addColorStop(0, '#7f1d1d');
      grd.addColorStop(0.35, '#ef4444');
      grd.addColorStop(0.6, '#dc2626');
      grd.addColorStop(1, '#7f1d1d');
      g.fillStyle = grd;
      rrPath(bx, by, stickW, stickH, stickW * 0.28); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1;
      rrPath(bx, by, stickW, stickH, stickW * 0.28); g.stroke();
      g.fillStyle = '#450a0a';
      g.beginPath(); g.ellipse(0, by + stickH * 0.94, stickW * 0.46, s * 0.035, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // cinta preta central
    g.save();
    g.fillStyle = '#0f172a';
    rrPath(-s * 0.4, -s * 0.06, s * 0.8, s * 0.15, s * 0.04); g.fill();
    g.strokeStyle = 'rgba(148,163,184,0.45)'; g.lineWidth = 1;
    rrPath(-s * 0.4, -s * 0.06, s * 0.8, s * 0.15, s * 0.04); g.stroke();
    g.restore();
    g.fillStyle = '#facc15';
    g.beginPath(); g.arc(-s * 0.13, -s * 0.03, s * 0.02, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(s * 0.13, s * 0.02, s * 0.02, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#b45309'; g.lineWidth = Math.max(1.3, s * 0.05);
    g.beginPath();
    g.moveTo(0, -s * 0.36);
    g.bezierCurveTo(s * 0.15, -s * 0.56, -s * 0.1, -s * 0.68, s * 0.06, -s * 0.82);
    g.stroke();
    spark(s * 0.06, -s * 0.82, 1.05);
  } else if (bombType === 'blackhole') {
    const glow = g.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.25);
    glow.addColorStop(0, 'rgba(124,58,237,0.55)');
    glow.addColorStop(0.5, 'rgba(76,29,149,0.24)');
    glow.addColorStop(1, 'rgba(15,23,42,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(0, 0, r * 1.25, 0, Math.PI * 2); g.fill();
    for (let ring = 0; ring < 2; ring++) {
      g.save();
      g.rotate(t * (ring ? -0.55 : 0.8) + ring * 0.7);
      g.scale(1, 0.34 + ring * 0.08);
      g.strokeStyle = ring ? 'rgba(216,180,254,0.8)' : 'rgba(167,139,250,0.95)';
      g.lineWidth = Math.max(1.3, s * (ring ? 0.035 : 0.055));
      g.beginPath(); g.arc(0, 0, r * (0.92 + ring * 0.06), 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    const core = g.createRadialGradient(-r * 0.12, -r * 0.14, r * 0.04, 0, 0, r * 0.58);
    core.addColorStop(0, '#312e81');
    core.addColorStop(0.45, '#0f0a1e');
    core.addColorStop(1, '#000000');
    g.fillStyle = core;
    g.beginPath(); g.arc(0, 0, r * 0.58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(233,213,255,0.85)'; g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath(); g.arc(0, 0, r * 0.6, -0.8, 1.1); g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = t * 0.9 + i * 0.785;
      const k = ((t * 0.45 + i * 0.13) % 1);
      const pr = r * (1.0 - k * 0.72);
      g.globalAlpha = 0.25 + k * 0.7;
      g.fillStyle = i % 2 ? '#c084fc' : '#a78bfa';
      g.beginPath(); g.arc(Math.cos(a) * pr, Math.sin(a) * pr * 0.7, Math.max(0.8, s * 0.028), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  } else if (bombType === 'plasma') {
    const cw = s * 0.48, ch = s * 0.8;
    g.save();
    g.strokeStyle = 'rgba(34,211,238,0.35)';
    g.lineWidth = Math.max(1.5, s * 0.05);
    g.beginPath(); g.ellipse(0, 0, r * 1.05, r * 0.42, t * 1.2, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(165,243,252,0.5)';
    g.beginPath(); g.ellipse(0, 0, r * 0.86, r * 0.34, -t * 1.7, 0, Math.PI * 2); g.stroke();
    g.restore();
    const grad = g.createLinearGradient(-cw / 2, 0, cw / 2, 0);
    grad.addColorStop(0, '#0e7490');
    grad.addColorStop(0.45, '#22d3ee');
    grad.addColorStop(0.65, '#ecfeff');
    grad.addColorStop(1, '#0891b2');
    g.fillStyle = grad;
    rrPath(-cw / 2, -ch / 2, cw, ch, cw * 0.45); g.fill();
    g.fillStyle = '#0f172a';
    rrPath(-cw * 0.58, -ch * 0.54, cw * 1.16, s * 0.1, s * 0.04); g.fill();
    rrPath(-cw * 0.58, ch * 0.44, cw * 1.16, s * 0.1, s * 0.04); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    rrPath(-cw * 0.16, -ch * 0.34, cw * 0.16, ch * 0.55, cw * 0.08); g.fill();
    g.strokeStyle = 'rgba(224,242,254,0.8)'; g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath(); g.arc(0, 0, r * 0.2, 0, Math.PI * 2); g.stroke();
    spark(0, -ch * 0.62, 0.7);
  } else if (bombType === 'crystal') {
    const shard = (cx, cy, sw, sh, rot, tone) => {
      g.save(); g.translate(cx, cy); g.rotate(rot);
      const grd = g.createLinearGradient(0, -sh / 2, 0, sh / 2);
      grd.addColorStop(0, 'rgba(224,242,254,0.96)');
      grd.addColorStop(0.45, tone);
      grd.addColorStop(1, 'rgba(14,116,144,0.9)');
      g.fillStyle = grd;
      g.beginPath(); g.moveTo(0, -sh / 2); g.lineTo(sw / 2, -sh * 0.08); g.lineTo(sw * 0.28, sh / 2); g.lineTo(-sw * 0.28, sh / 2); g.lineTo(-sw / 2, -sh * 0.08); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(240,249,255,0.8)'; g.lineWidth = Math.max(1, s * 0.02); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.moveTo(0, -sh * 0.42); g.lineTo(0, sh * 0.38); g.stroke();
      g.restore();
    };
    g.save();
    g.fillStyle = '#082f49';
    g.beginPath(); g.ellipse(0, r * 0.55, r * 0.72, r * 0.22, 0, 0, Math.PI * 2); g.fill();
    g.restore();
    shard(-s * 0.18, s * 0.02, s * 0.26, s * 0.82, -0.14, '#38bdf8');
    shard(s * 0.18, s * 0.05, s * 0.24, s * 0.72, 0.18, '#22d3ee');
    shard(0, -s * 0.02, s * 0.34, s * 1.0, 0.02, '#7dd3fc');
    shard(-s * 0.3, s * 0.2, s * 0.18, s * 0.52, -0.4, '#0ea5e9');
    shard(s * 0.3, s * 0.2, s * 0.18, s * 0.52, 0.4, '#67e8f9');
    g.fillStyle = 'rgba(224,242,254,0.9)';
    g.beginPath(); g.arc(-s * 0.08, -s * 0.2, s * 0.035, 0, Math.PI * 2); g.fill();
  } else if (bombType === 'nuclear') {
    const bw = s * 0.62, bh = s * 0.78;
    const grd = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    grd.addColorStop(0, '#78350f');
    grd.addColorStop(0.3, '#facc15');
    grd.addColorStop(0.55, '#fde047');
    grd.addColorStop(1, '#a16207');
    g.fillStyle = grd;
    rrPath(-bw / 2, -bh / 2, bw, bh, s * 0.08); g.fill();
    g.fillStyle = '#111827';
    rrPath(-bw * 0.54, -bh * 0.38, bw * 1.08, s * 0.07, 2); g.fill();
    rrPath(-bw * 0.54, bh * 0.22, bw * 1.08, s * 0.07, 2); g.fill();
    g.fillStyle = '#e2e8f0';
    rrPath(-bw * 0.16, -bh * 0.48, bw * 0.32, s * 0.06, 2); g.fill();
    // símbolo radioativo
    g.save();
    g.translate(0, -s * 0.02);
    g.fillStyle = '#111827';
    g.beginPath(); g.arc(0, 0, s * 0.045, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 3; i++) {
      g.save(); g.rotate(i * (Math.PI * 2 / 3) - Math.PI / 2);
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s * 0.19, -0.55, 0.55); g.closePath(); g.fill();
      g.fillStyle = '#fde047';
      g.beginPath(); g.arc(0, 0, s * 0.135, -0.44, 0.44); g.closePath(); g.fill();
      g.fillStyle = '#111827';
      g.restore();
    }
    g.restore();
    for (let i = 0; i < 4; i++) {
      const k = ((t * 0.5 + i * 0.25) % 1);
      g.globalAlpha = (1 - k) * 0.55;
      g.fillStyle = '#84cc16';
      g.beginPath();
      g.arc(Math.sin(i * 2.4 + t) * s * 0.16, -bh * 0.55 - k * s * 0.35, s * (0.03 + (i % 2) * 0.018), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    spark(0, -bh * 0.84, 0.8);
  } else if (bombType === 'supernova') {
    g.save();
    for (let i = 0; i < 10; i++) {
      const a = i * (Math.PI * 2 / 10) + t * 0.4;
      g.strokeStyle = i % 2 ? 'rgba(244,114,182,0.7)' : 'rgba(253,242,248,0.8)';
      g.lineWidth = Math.max(1, s * (i % 2 ? 0.03 : 0.045));
      g.beginPath();
      g.moveTo(Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35);
      g.lineTo(Math.cos(a) * r * (1.05 + Math.sin(t * 3 + i) * 0.08), Math.sin(a) * r * (1.05 + Math.sin(t * 3 + i) * 0.08));
      g.stroke();
    }
    const core = g.createRadialGradient(0, 0, 1, 0, 0, r * 0.55);
    core.addColorStop(0, '#fff1f2'); core.addColorStop(0.5, '#f472b6'); core.addColorStop(1, 'rgba(190,24,93,0.15)');
    g.fillStyle = core; g.beginPath(); g.arc(0, 0, r * 0.55, 0, Math.PI * 2); g.fill();
    g.restore();
  } else if (bombType === 'golddragon') {
    const grd = g.createRadialGradient(-r * 0.25, -r * 0.3, 2, 0, 0, r);
    grd.addColorStop(0, '#fffbeb'); grd.addColorStop(0.4, '#fbbf24'); grd.addColorStop(1, '#78350f');
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r * 0.82, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fde68a'; g.lineWidth = Math.max(1, s * 0.03);
    g.save(); g.rotate(t * 0.5); g.scale(1, 0.32);
    g.beginPath(); g.arc(0, 0, r * 1.02, 0, Math.PI * 2); g.stroke(); g.restore();
    g.fillStyle = '#f59e0b';
    g.beginPath(); g.moveTo(-r * 0.55, -r * 0.45); g.quadraticCurveTo(-r * 0.9, -r * 0.95, -r * 0.28, -r * 0.7); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(r * 0.55, -r * 0.45); g.quadraticCurveTo(r * 0.9, -r * 0.95, r * 0.28, -r * 0.7); g.closePath(); g.fill();
  } else if (bombType === 'trophy') {
    g.fillStyle = '#facc15';
    g.beginPath();
    g.moveTo(-r * 0.5, -r * 0.6); g.lineTo(r * 0.5, -r * 0.6); g.lineTo(r * 0.36, r * 0.05);
    g.quadraticCurveTo(0, r * 0.42, -r * 0.36, r * 0.05); g.closePath(); g.fill();
    g.strokeStyle = '#fde68a'; g.lineWidth = Math.max(1, s * 0.035);
    g.beginPath(); g.arc(-r * 0.62, -r * 0.3, r * 0.26, -1.2, 1.2); g.stroke();
    g.beginPath(); g.arc(r * 0.62, -r * 0.3, r * 0.26, 1.9, 4.3); g.stroke();
    g.fillStyle = '#b45309';
    rrPath(-r * 0.16, r * 0.36, r * 0.32, r * 0.28, r * 0.05); g.fill();
    g.fillStyle = '#fde68a';
    g.beginPath(); g.arc(0, -r * 0.18, r * 0.1, 0, Math.PI * 2); g.fill();
  } else if (bombType === 'deathstar') {
    const grd = g.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r);
    grd.addColorStop(0, '#cbd5e1'); grd.addColorStop(0.55, '#64748b'); grd.addColorStop(1, '#1e293b');
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r * 0.9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(15,23,42,0.8)'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.ellipse(0, 0, r * 0.9, r * 0.22, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#22c55e';
    g.beginPath(); g.arc(r * 0.28, -r * 0.05, s * 0.05, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(34,197,94,0.6)'; g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath(); g.moveTo(r * 0.28, -r * 0.05); g.lineTo(r * 0.75, -r * 0.5); g.stroke();
  } else {
    drawClassic();
  }
  g.restore();
}

const TACTICAL_META = {
  SHOCK: { icon: '🌀', label: 'SHOCK', color: '#fbbf24' },
  CRYO: { icon: '❄️', label: 'CRYO', color: '#67e8f9' },
  C4: { icon: '📡', label: 'C4', color: '#f43f5e' },
  SMOKE: { icon: '💨', label: 'FUMAÇA', color: '#cbd5e1' }
};

const TACTICAL_ORDER = ['SHOCK', 'CRYO', 'C4', 'SMOKE'];
const SMOKE_RADIUS = 1.85 * TILE_SIZE;
const SMOKE_DURATION = 5;

/* 🆕 MODOS DE TIME */
const MODE_CONFIG = {
  SOLO:      { id: 'SOLO',      humans: 1, bots: 15, stormInterval: 24, stormDelay: 35, startRing: 0, airdropTimer: 18, teamMode: false },
  DUEL:      { id: 'DUEL',      humans: 1, bots: 1,  stormInterval: 999, stormDelay: 999, startRing: 0, airdropTimer: 999, teamMode: false, duel: true, grid: 15 },
  TEAM1v1:   { id: 'TEAM1v1',   humans: 1, bots: 1,  stormInterval: 17, stormDelay: 25, startRing: 3, airdropTimer: 9,  teamMode: true, teamSize: 1 },
  TEAM2v2:   { id: 'TEAM2v2',   humans: 1, bots: 3,  stormInterval: 21, stormDelay: 33, startRing: 2, airdropTimer: 12, teamMode: true, teamSize: 2 },
  TEAM3v3:   { id: 'TEAM3v3',   humans: 1, bots: 5,  stormInterval: 25, stormDelay: 38, startRing: 1, airdropTimer: 15, teamMode: true, teamSize: 3 },
  TEAM4v4:   { id: 'TEAM4v4',   humans: 1, bots: 7,  stormInterval: 22, stormDelay: 32, startRing: 0, airdropTimer: 18, teamMode: true, teamSize: 4 },
  LOCAL:     { id: 'LOCAL',     humans: 2, bots: 0,  stormInterval: 21, stormDelay: 35, startRing: 3, airdropTimer: 9,  teamMode: false },
  ONLINE:    { id: 'ONLINE',    humans: 2, bots: 0,  stormInterval: 21, stormDelay: 35, startRing: 3, airdropTimer: 9,  teamMode: false, online: true },
  ONLINE2v2: { id: 'ONLINE2v2', humans: 4, bots: 0,  stormInterval: 21, stormDelay: 35, startRing: 2, airdropTimer: 12, teamMode: true, teamSize: 2, online: true },
  ONLINE3v3: { id: 'ONLINE3v3', humans: 6, bots: 0,  stormInterval: 25, stormDelay: 38, startRing: 1, airdropTimer: 15, teamMode: true, teamSize: 3, online: true },
  TUTORIAL:  { id: 'TUTORIAL',  humans: 1, bots: 1,  stormInterval: 999, stormDelay: 999, startRing: 0, airdropTimer: 999, teamMode: false }
};

/* 🎲 REGRA DA SEMANA — vale só nas partidas CONTRA BOTS (solo, duelo e
   equipes). Roda sozinha: troca a cada 7 dias. Online/local/tutorial nunca
   são afetados (competitivo fica puro). */
const WEEKLY_RULES = [
  { id: 'relampago', icon: '⚡', name: 'Bombas Relâmpago', nameEn: 'Lightning Bombs',
    desc: 'O pavio das bombas fica bem mais curto — cuidado ao plantar!', descEn: 'Much shorter bomb fuses — watch out!' },
  { id: 'chuva', icon: '🌧️', name: 'Chuva de Itens', nameEn: 'Item Rain',
    desc: 'Muito mais power-ups caem na arena.', descEn: 'Way more power-ups drop in the arena.' },
  { id: 'coracao', icon: '❤️', name: 'Coração Extra', nameEn: 'Extra Heart',
    desc: 'Todos começam com +1 de vida.', descEn: 'Everyone starts with +1 heart.' },
  { id: 'arsenal', icon: '💣', name: 'Arsenal Total', nameEn: 'Full Arsenal',
    desc: 'Comece com +1 bomba e +1 de alcance.', descEn: 'Start with +1 bomb and +1 blast range.' },
  { id: 'turbo', icon: '🏃', name: 'Turbo', nameEn: 'Turbo',
    desc: 'Todo mundo corre mais rápido — esquiva turbinada.', descEn: 'Everyone moves faster — turbo dodging.' }
];
function weeklyRuleNow(d = new Date()) {
  const weeks = Math.floor(d.getTime() / 604800000);
  return WEEKLY_RULES[((weeks % WEEKLY_RULES.length) + WEEKLY_RULES.length) % WEEKLY_RULES.length];
}
function isWeeklyRuleMode(modeId) {
  return !!modeId && /^(SOLO|DUEL|TEAM)/.test(String(modeId));
}

const BOT_PROFILES = [
  { name: 'Nova', color: '#f472b6', visor: '#fdf2f8', style: 'hunter', vision: 900, aggression: 0.95, reaction: [0.18, 0.38], farm: 0.15 },
  { name: 'Rook', color: '#60a5fa', visor: '#e0f2fe', style: 'guard', vision: 660, aggression: 0.8, reaction: [0.3, 0.55], farm: 0.3 },
  { name: 'Vex', color: '#a78bfa', visor: '#ede9fe', style: 'trapper', vision: 760, aggression: 0.97, reaction: [0.34, 0.62], farm: 0.2 },
  { name: 'Kilo', color: '#fb923c', visor: '#ffedd5', style: 'farmer', vision: 560, aggression: 0.85, reaction: [0.36, 0.62], farm: 0.5 },
  { name: 'Zane', color: '#22d3ee', visor: '#cffafe', style: 'hunter', vision: 860, aggression: 0.9, reaction: [0.22, 0.44], farm: 0.25 },
  { name: 'Mira', color: '#f87171', visor: '#fee2e2', style: 'trapper', vision: 720, aggression: 0.93, reaction: [0.36, 0.66], farm: 0.25 },
  { name: 'Ash', color: '#94a3b8', visor: '#f1f5f9', style: 'guard', vision: 620, aggression: 0.78, reaction: [0.34, 0.6], farm: 0.4 },
  { name: 'Juno', color: '#34d399', visor: '#d1fae5', style: 'farmer', vision: 600, aggression: 0.85, reaction: [0.32, 0.58], farm: 0.45 },
  { name: 'Pyro', color: '#fbbf24', visor: '#fef3c7', style: 'hunter', vision: 880, aggression: 0.97, reaction: [0.2, 0.42], farm: 0.15 },
  { name: 'Echo', color: '#c084fc', visor: '#f3e8ff', style: 'trapper', vision: 700, aggression: 0.88, reaction: [0.38, 0.68], farm: 0.3 },
  { name: 'Bolt', color: '#38bdf8', visor: '#e0f2fe', style: 'guard', vision: 640, aggression: 0.82, reaction: [0.3, 0.54], farm: 0.35 },
  { name: 'Sly', color: '#fda4af', visor: '#fff1f2', style: 'farmer', vision: 580, aggression: 0.85, reaction: [0.34, 0.6], farm: 0.45 }
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => performance.now() / 1000;
function worldToGrid(x, y) { return { c: Math.floor(x / TILE_SIZE), r: Math.floor(y / TILE_SIZE) }; }
function tileCenter(c, r) { return { x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE }; }
function inBounds(c, r) { return c >= 0 && r >= 0 && c < GRID_SIZE && r < GRID_SIZE; }
function formatTime(s) {
  const m = Math.floor(s / 60); const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ========================================================================
   5. PREFERENCES & CAREER
   ======================================================================== */
let currentLang = 'pt';
let selectedStarterTactical = 'SHOCK';

const PREFS_KEY = 'blast-royale-prefs-v7';
const LEGACY_PREFS_KEY = 'blast-royale-prefs-v6';
const STORAGE_SECRET = 'blast-royale-v7-secret-salt';
function storageSign(data) {
  let h = 0;
  const s = String(data) + STORAGE_SECRET;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}
function storageLoad(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    const sig = obj.__sig;
    delete obj.__sig;
    if (sig && sig === storageSign(JSON.stringify(obj))) return obj;
    return null; // assinatura não confere: dados adulterados
  } catch (e) { return null; }
}
function storageSave(key, obj) {
  try {
    const copy = { ...obj };
    copy.__sig = storageSign(JSON.stringify(copy));
    localStorage.setItem(key, JSON.stringify(copy));
  } catch (e) {}
}
const prefs = {
  name: '', name2: 'Viper-02', lang: 'pt', tactical: 'SHOCK', mode: 'SOLO', map: 'NEON', duelBest: 3,
  wins: 0, kills: 0, matches: 0, maxKillsInMatch: 0, maxSurvivalTime: 0,
  // 🔥 Sequência de vitórias: alimenta o "só mais uma partida" (bônus a partir
  // da 2ª vitória seguida) e dá o número para exibir no fim de partida/lobby.
  winStreak: 0, bestStreak: 0,
  achievements: {},
  xp: 0, skin: 'VIPER', ownedSkins: { VIPER: true },
  season: { claimed: {} },
  missions: { day: '', list: [] },
  eventDay: '', eventId: '',
  ranking: []
};

function loadPrefs() {
  try {
    let data = storageLoad(PREFS_KEY);
    if (!data) data = storageLoad(LEGACY_PREFS_KEY);
    if (data) Object.assign(prefs, data);
    if (!prefs.achievements) prefs.achievements = {};
    if (!prefs.ownedSkins) prefs.ownedSkins = { VIPER: true };
    if (!prefs.season || typeof prefs.season !== 'object') prefs.season = {};
    if (!prefs.season.claimed || typeof prefs.season.claimed !== 'object') prefs.season.claimed = {};
    if (!Array.isArray(prefs.ranking)) prefs.ranking = [];
    if (!prefs.missions || !Array.isArray(prefs.missions.list)) prefs.missions = { day: '', list: [] };
  } catch (e) {}
  return prefs;
}

function savePrefs(patch) {
  Object.assign(prefs, patch || {});
  storageSave(PREFS_KEY, prefs);
}

