/* =========================================================================
   BLAST ROYALE — Ponte Firebase (Auth anônimo + Firestore + Realtime DB)
   - Perfil em Firestore: users/{uid}
   - Liga em Firestore: coleção users lida em tempo real (somente leitura)
   - Presença e denúncias no Realtime Database
   Sem internet (ou SDK indisponível) o jogo segue 100% local.
   ========================================================================= */
(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyCH9HIOfvcsL5eoCBt0BmscW-cBQwF_Q9Q",
    authDomain: "p-key-78esg6nhyfih.firebaseapp.com",
    databaseURL: "https://p-key-78esg6nhyfih-default-rtdb.firebaseio.com",
    projectId: "p-key-78esg6nhyfih",
    storageBucket: "p-key-78esg6nhyfih.firebasestorage.app",
    messagingSenderId: "790805495360",
    appId: "1:790805495360:web:b0975a4ad5860e7c1fa9a5",
    measurementId: "G-R0JTDHPEJH"
  };
  const SDK_BASE = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const SDK_FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js', 'firebase-database-compat.js'];
  const LOCAL_ID_KEY = 'blast-fb-uid';
  // Nuvem sempre ligada quando há internet: perfil, liga, economia e
  // presença sincronizam sozinhos. Sem rede o jogo segue 100% local.
  const CLOUD_ENABLED = true;

  const state = {
    status: 'idle',       // idle | auth | online | local
    ready: false,
    uid: null,
    authError: null,
    listeners: [],
    saveTimer: null,
    lastComp: null,       // último progresso competitivo confirmado na nuvem
    compLocked: false,    // regra rejeitou: sincroniza o resto e tenta depois
    hasCloudDoc: false,   // documento já existe no Firestore (create vs update)
    catchUpTimer: null,   // agenda o envio do excedente competitivo
    lastSavedSig: null,   // assinatura do último perfil gravado (evita gravações repetidas)
    saveBackoffUntil: 0,  // cota do Firestore esgotada: espera antes de tentar de novo
    rankingRuleWarned: false, // regra da coleção ranking negou a escrita (avisa 1x)
    rankingDisabledUntil: 0 // regra negou: não martela a coleção ranking por 10 min
  };
  let app = null, auth = null, db = null, rtdb = null;

  function dict() {
    try {
      const lang = (typeof currentLang !== 'undefined' && currentLang) || 'pt';
      return (typeof I18N !== 'undefined' && I18N[lang]) || {};
    } catch (e) { return {}; }
  }
  function profile() { return (window.GameState && GameState.state.profile) || { nick: '', avatar: '🐍' }; }

  function localId() {
    try {
      let id = localStorage.getItem(LOCAL_ID_KEY);
      if (!id) {
        const rnd = (window.crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()) + Math.random().toString(36).slice(2);
        id = 'local_' + rnd.slice(0, 20);
        localStorage.setItem(LOCAL_ID_KEY, id);
      }
      return id;
    } catch (e) {
      return 'local_' + String(Date.now());
    }
  }

  function refreshText() {
    const el = document.getElementById('profileSync');
    if (!el) return;
    const d = dict();
    el.classList.toggle('online', state.status === 'online');
    el.textContent = state.status === 'online'
      ? (d.profileSyncOnline || '☁️ Sincronizado com a nuvem')
      : state.status === 'auth'
        ? (d.profileSyncAuth || '☁️ Conectando ao Firebase...')
        : (d.profileSyncLocal || '📴 Modo local — entre na internet para sincronizar');
    // Mantém a aba CONTA em sincronia quando o Firebase termina de conectar.
    try { if (window.SocialUI && window.SocialUI.syncAccount) window.SocialUI.syncAccount(); } catch (e) {}
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('sdk'));
      document.head.appendChild(s);
    });
  }

  async function loadSdk() {
    if (window.firebase && firebase.initializeApp) return;
    for (const f of SDK_FILES) await loadScript(SDK_BASE + f);
    if (!(window.firebase && firebase.initializeApp)) throw new Error('sdk');
  }

  // Temporada da Tabela (campeonato mensal com prêmio real): a Tabela exibe
  // os pontos DO MÊS em UTC-3; a virada é no dia 1º e a temporada aceita
  // pontos negativos (piso -30 aplicado no servidor). A 1ª temporada (dez/26)
  // usa o total como placar para docs ainda sem carimbo de mês.
  const SEASON_EPOCH = '2026-12';
  function seasonKeyNow() {
    const brt = new Date(Date.now() - 3 * 60 * 60 * 1000);
    return brt.getUTCFullYear() + '-' + String(brt.getUTCMonth() + 1).padStart(2, '0');
  }
  const seasonInt = v => Math.floor(Number(v) || 0);
  const seasonNonNeg = v => Math.max(0, Math.floor(Number(v) || 0));

  function compOfRaw(c) {
    const x = c || {};
    return {
      leaguePoints: Math.max(0, Math.floor(Number(x.leaguePoints) || 0)),
      rankedWins: Math.max(0, Math.floor(Number(x.rankedWins) || 0)),
      rankedLosses: Math.max(0, Math.floor(Number(x.rankedLosses) || 0)),
      rankedMatches: Math.max(0, Math.floor(Number(x.rankedMatches) || 0)),
      trophies: Math.max(0, Math.floor(Number(x.trophies) || 0)),
      seasonMonth: String(x.seasonMonth || '').slice(0, 7),
      seasonPoints: seasonInt(x.seasonPoints),   // temporada: negativa permitida
      seasonWins: seasonNonNeg(x.seasonWins),
      seasonMatches: seasonNonNeg(x.seasonMatches)
    };
  }

  function competitiveOf(p) {
    return compOfRaw(p && p.competitive);
  }

  // A regra do Firestore aceita um passo por gravação. O ranking oficial agora
  // permite +4 (vitória com outro humano), 0 e quedas de -1/-2. O excedente
  // fica para as próximas janelas de 60 s.
  function clampToStep(target, base) {
    if (!base) return target;
    let wins = target.rankedWins, losses = target.rankedLosses;
    // A regra não aceita vitória e derrota no mesmo avanço.
    if (wins > base.rankedWins && losses > base.rankedLosses) losses = base.rankedLosses;
    const targetMatches = Math.max(target.rankedMatches || 0, target.rankedWins + target.rankedLosses);
    const baseMatches = Math.max(base.rankedMatches || 0, base.rankedWins + base.rankedLosses);
    return {
      // A queda NUNCA é limitada aqui para cima: o valor autoritativo do
      // servidor (ex.: 4 -> 2) precisa ser gravado exatamente. Só o ganho é
      // limitado por gravação (anti-cheat); a regra do Firestore valida quedas.
      leaguePoints: Math.max(0, Math.min(target.leaguePoints, base.leaguePoints + 4)),
      rankedWins: Math.min(wins, base.rankedWins + 1),
      rankedLosses: Math.min(losses, base.rankedLosses + 1),
      rankedMatches: Math.min(targetMatches, baseMatches + 1),
      trophies: Math.max(base.trophies - 22, Math.min(target.trophies, base.trophies + 30)),
      // Temporada: mesmo princípio — ganho limitado (+4 por gravação), queda
      // e virada de mês (zerou/trocou o carimbo) passam exatas.
      seasonMonth: target.seasonMonth || base.seasonMonth || '',
      seasonPoints: target.seasonMonth === base.seasonMonth
        ? Math.min(target.seasonPoints, base.seasonPoints + 4)
        : target.seasonPoints,
      seasonWins: Math.min(target.seasonWins, base.seasonWins + 1),
      seasonMatches: Math.min(target.seasonMatches, base.seasonMatches + 1)
    };
  }

  function scheduleCompCatchUp() {
    if (state.catchUpTimer) return;
    state.catchUpTimer = setTimeout(() => {
      state.catchUpTimer = null;
      if (!state.ready || state.compLocked) return;
      if (JSON.stringify(competitiveOf(profile())) === JSON.stringify(state.lastComp)) return;
      saveProfileNow();
    }, 62000);
  }

  // Cota diária do Firestore no plano grátis (Spark): estourou a conta inteira
  // e agora TODAS as operações respondem 429 até a meia-noite do Pacífico.
  function isQuotaErr(code) {
    return code === 'resource-exhausted' || code === 'unavailable' || code === 'deadline-exceeded';
  }

  // Com a cota estourada o SDK do Firestore fica em retry por muito tempo e a
  // promessa nunca resolve (o clique parecia "não fazer nada"). Um timeout
  // garante erro rápido e legível em vez de travar a interface.
  function withTimeout(promise, ms, code) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const err = new Error('timeout');
        err.code = code || 'timeout';
        reject(err);
      }, ms || 10000);
      Promise.resolve(promise).then(
        v => { if (settled) return; settled = true; clearTimeout(timer); resolve(v); },
        e => { if (settled) return; settled = true; clearTimeout(timer); reject(e); }
      );
    });
  }

  /* Conta Google de verdade: nunca anônima e, quando o SDK informa os
     provedores, exige google.com. Bots não têm sessão Firebase, então ficam
     fora de qualquer gravação de ranking por construção. */
  function googleUser() {
    const u = auth && auth.currentUser;
    if (!u || u.isAnonymous) return null;
    const providers = Array.isArray(u.providerData) ? u.providerData : [];
    if (providers.length && !providers.some(p => p && p.providerId === 'google.com')) return null;
    return u;
  }

  /* O Firestore é gravado pelo cliente autenticado (não há Admin SDK no
     servidor). O alvo é sempre auth.currentUser.uid, nunca um uid guardado
     de outra sessão: as regras também conferem request.auth.uid. */
  function writeUid() {
    const u = auth && auth.currentUser;
    if (u && u.uid) state.uid = u.uid;
    return state.uid || '';
  }

  function profileEmail() {
    const u = googleUser();
    return u ? String(u.email || '').trim().slice(0, 160) : '';
  }

  /* ID legível para o painel: "Silva_3Ztrvb". Remove acentos, barras e
     caracteres que o Firestore não aceita em ID de documento. */
  function cleanNameForId(nome) {
    let s = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/[\\/]/g, ' ').replace(/[^\p{L}\p{N} _-]/gu, '');
    s = s.replace(/\s+/g, ' ').trim().replace(/ /g, '_');
    s = s.replace(/_+/g, '_').replace(/^[_.]+|[_.]+$/g, '');
    return s.slice(0, 40);
  }
  function rankingDocId(nome, uid) {
    const base = cleanNameForId(nome) || 'jogador';
    const suffix = String(uid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
    return suffix ? `${base}_${suffix}` : base;
  }

  function saveProfileNow(force = false) {
    if (!state.ready) return;
    const p = profile();
    const nome = String(p.nick || '').trim();
    const uid = writeUid();
    // Presença no Realtime DB não depende da cota do Firestore: mantém o
    // "online" dos amigos funcionando mesmo com a cota grátis estourada.
    touchPresence(nome, p.avatar || '🐍');
    if (Date.now() < state.saveBackoffUntil) return; // cota esgotada: aguarda
    if (!nome || !uid) return; // sem nick/uid não há documento público
    // Fonte única de pontos é o servidor: o perfil NÃO grava `competitive`.
    // Só o saveRankedNow (payload `ranked` vindo do servidor) escreve pontos.
    const email = profileEmail();
    // Campos de identificação na RAIZ do documento: com eles o painel do
    // Firebase mostra nome/e-mail/uid logo no topo, sem abrir subcampos.
    const payload = {
      nick: nome,
      nome,
      uid,
      avatar: p.avatar || '🐍',
      updatedAt: Date.now()
    };
    if (email) payload.email = email;
    // Economia e cosméticos viajam junto: moedas, XP, skins, efeitos,
    // contadores diários e progresso do evento do ciclo atual.
    try {
      if (window.GameState && typeof window.GameState.cloudPayload === 'function') {
        Object.assign(payload, window.GameState.cloudPayload());
      }
    } catch (e) {}
    // Não regrava o mesmo estado. Cada gravação ainda vira uma leitura da Liga
    // em todos os clientes, então repetir o mesmo perfil esgota a cota grátis.
    const sigParts = Object.assign({}, payload);
    delete sigParts.updatedAt; // muda a cada chamada, não representa mudança real
    const sig = JSON.stringify(sigParts);
    if (!force && sig === state.lastSavedSig) return;
    const prevSig = state.lastSavedSig;
    state.lastSavedSig = sig; // otimista: evita gravações duplicadas em voo
    try {
      const ref = db.collection('users').doc(uid);
      const write = (data) => Promise.resolve(ref.set(data, { merge: true }));
      // Regras antigas com hasOnly() podem não conhecer nome/email/uid: se a
      // gravação for negada, repete sem os campos novos para não perder o
      // perfil/economia (o nick continua sendo a identificação pública).
      write(payload).catch(err => {
        if ((err && err.code) === 'permission-denied') {
          const legacy = Object.assign({}, payload);
          delete legacy.nome; delete legacy.email; delete legacy.uid;
          return write(legacy);
        }
        throw err;
      }).then(() => {
        state.hasCloudDoc = true;
      }).catch(err => {
        const code = (err && err.code) || '';
        state.lastError = 'firestore:' + code;
        console.error('[Firestore] Falha ao salvar perfil users/' + uid, { uid, code, message: err && err.message });
        if (isQuotaErr(code)) {
          // Sem cota: recua 60 s para não martelar o servidor com retries.
          state.lastSavedSig = prevSig;
          state.saveBackoffUntil = Date.now() + 60000;
          return;
        }
      });
    } catch (e) { state.lastError = 'firestore'; }
  }

  function queueSave() {
    if (!state.ready) return;
    clearTimeout(state.saveTimer);
    // Agrupa mudanças rápidas (moedas/XP) em uma única gravação para poupar cota.
    state.saveTimer = setTimeout(saveProfileNow, 3000);
  }

  function leagueRowsFromSnapshot(snap) {
    const mk = seasonKeyNow();
    const rows = [];
    snap.forEach(doc => {
      const d = doc.data() || {};
      const c = d.competitive || {};
      const nome = String(d.nome || d.nick || '').trim();
      if (!nome) return;
      if (d.isBot) return;
      // Pontos exibidos na Tabela = TEMPORADA (pontos do mês). Doc de mês
      // anterior (ou de quem ainda não jogou no mês) aparece zerado; a 1ª
      // temporada (dez/26) usa o total como fallback para docs sem carimbo.
      const sm = String(c.seasonMonth || '');
      let points, wins, losses, matches;
      if (sm === mk) {
        points = seasonInt(c.seasonPoints);
        wins = seasonNonNeg(c.seasonWins);
        losses = seasonNonNeg(c.seasonLosses);
        matches = Math.max(wins + losses, seasonNonNeg(c.seasonMatches));
      } else if (!sm && mk === SEASON_EPOCH) {
        points = seasonNonNeg(c.leaguePoints);
        wins = seasonNonNeg(c.rankedWins);
        losses = seasonNonNeg(c.rankedLosses);
        matches = Math.max(wins + losses, seasonNonNeg(c.rankedMatches));
      } else {
        points = 0; wins = 0; losses = 0; matches = 0;
      }
      rows.push({
        id: doc.id, name: nome, avatar: d.avatar || '🐍',
        // A própria linha também vem do Firestore (fonte única); assim o
        // jogador nunca "some" da Tabela por causa de localStorage defasado.
        isMe: doc.id === state.uid,
        points,
        wins,
        losses,
        matches,
        winRate: matches > 0 ? Math.round((wins / matches) * 100) : 0,
        isBot: false,
        trophies: Math.max(0, Math.floor(Number(c.trophies) || 0)),
        cosmeticRank: typeof d.cosmeticRank === 'string' ? d.cosmeticRank : ''
      });
    });
    rows.sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses);
    return rows;
  }

  function watchLeague() {
    try {
      // Limite direto em users (sem orderBy('email'), que descartava documentos sem o campo
      // e causava dependência de índice composto no Firestore).
      db.collection('users').limit(50).onSnapshot(
        snap => {
          try { window.GameState.setLeague(leagueRowsFromSnapshot(snap)); } catch (e) {}
        },
        err => {
          state.lastError = 'firestore-league:' + (err && err.code || '');
          console.error('[League] Erro no listener da Tabela', { code: err && err.code, message: err && err.message });
        }
      );
    } catch (e) { state.lastError = 'firestore-league'; }
  }

  function touchPresence(nome, avatar) {
    if (!rtdb || !state.uid || !nome) return;
    try {
      rtdb.ref('presence/' + state.uid).update({ nick: nome, avatar: avatar || '🐍', at: Date.now() })
        .catch(err => { state.lastError = 'rtdb:' + (err && err.code || ''); });
    } catch (e) {}
  }

  function publishPresence() {
    try {
      const ref = rtdb.ref('presence/' + state.uid);
      ref.onDisconnect().remove();
      const p = profile();
      ref.set({ nick: p.nick || '', avatar: p.avatar || '🐍', online: true, at: Date.now() })
        .catch(err => { state.lastError = 'rtdb-presence:' + (err && err.code || ''); });
    } catch (e) {}
  }

  async function init() {
    if (state.status !== 'idle') return;
    if (!navigator.onLine) { state.status = 'local'; refreshText(); return; }
    state.status = 'auth';
    refreshText();
    try {
      await loadSdk();
      app = firebase.initializeApp(firebaseConfig);
      auth = firebase.auth();
      db = firebase.firestore();
      rtdb = firebase.database();
      // Login/logout em outra aba (ou redirect) precisa refletir no painel
      // imediatamente, sem depender de recarregar a página.
      auth.onAuthStateChanged(u => {
        if (!state.ready) return;
        state.uid = u && u.uid ? u.uid : null;
        state.status = u ? 'online' : 'local';
        refreshText();
      });
      let user = null;
      try {
        // Conclui um login por redirecionamento (fallback do popup em celular)
        // e respeita uma sessão Google já persistida antes de criar anônimo.
        const redirect = await auth.getRedirectResult().catch(() => null);
        user = (redirect && redirect.user) || auth.currentUser || null;
        if (!user) {
          const cred = await auth.signInAnonymously();
          user = cred && cred.user;
        }
      } catch (err) {
        // Auth anônimo desabilitado ou domínio não autorizado: encerra em modo
        // local sem tentar Firestore/RTDB (evita erros de permissão em cascata).
        state.authError = (err && (err.code || err.message)) || 'auth';
        state.status = 'local';
        refreshText();
        return;
      }
      state.uid = user.uid;
      state.ready = true;
      state.status = 'online';
      // Perfil remoto (se existir) antes de gravar o local por cima.
      try {
        const doc = await db.collection('users').doc(state.uid).get();
        if (doc && doc.exists) {
          state.hasCloudDoc = true;
          state.lastComp = compOfRaw((doc.data() || {}).competitive);
          window.GameState.mergeRemoteProfile(doc.data());
        }
      } catch (err) {
        state.lastError = 'firestore-profile:' + (err && err.code || '');
        console.error('[Firestore] Falha ao ler perfil users/' + state.uid, { code: err && err.code, message: err && err.message });
      }
      saveProfileNow();
      watchLeague();
      publishPresence();
      // Reconcilia a pontuação autoritativa do servidor com o Firestore.
      syncRankedFromServer();
      // Batida de presença independente do Firestore (RTDB não tem essa cota).
      setInterval(() => { if (state.ready) publishPresence(); }, 90000);
      state.unsubscribe = window.GameState.subscribe(queueSave);
      refreshText();
    } catch (err) {
      state.status = 'local';
      state.lastError = (err && err.message) || 'sdk';
      refreshText();
    }
  }

  function reportPlayer(entry) {
    if (!state.ready || !rtdb) return false;
    try {
      const p = profile();
      rtdb.ref('reports').push({
        ts: Date.now(),
        opponent: String((entry && entry.opponent) || '').slice(0, 40),
        mode: String((entry && entry.mode) || '').slice(0, 16),
        role: String((entry && entry.role) || '').slice(0, 16),
        reporterUid: state.uid,
        reporterNick: String(p.nick || '').slice(0, 15)
      }).catch(err => { state.lastError = 'rtdb-report:' + (err && err.code || ''); });
      return true;
    } catch (e) { return false; }
  }

  /* ------------ LOGIN GOOGLE (vincula a conta anônima, mantém o uid) ------------ */
  async function loginWithGoogle() {
    if (!auth) return { ok: false, error: 'no-auth' };
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const linkedWith = (code) => (
      code === 'auth/credential-already-in-use' ||
      code === 'auth/email-already-in-use' ||
      code === 'auth/account-exists-with-different-credential'
    );
    let switched = false;
    try {
      const cur = auth.currentUser;
      if (!cur) {
        await auth.signInWithPopup(provider);
      } else if (cur.isAnonymous && typeof cur.linkWithPopup === 'function') {
        try {
          await cur.linkWithPopup(provider);
        } catch (e) {
          const code = (e && e.code) || '';
          // A conta Google já existe (com outro uid): entra nela.
          if (!linkedWith(code)) throw e;
          await auth.signInWithPopup(provider);
          switched = true;
        }
      } else {
        await cur.reload().catch(() => {});
      }
      state.uid = auth.currentUser.uid;
      state.status = 'online';
      state.ready = true;
      state.lastSavedSig = null;
      // Troca de conta: relê o documento da conta Google antes de gravar por
      // cima, para não misturar o progresso do convidado anterior.
      try {
        const doc = await db.collection('users').doc(state.uid).get();
        if (doc && doc.exists) {
          state.hasCloudDoc = true;
          state.lastComp = compOfRaw((doc.data() || {}).competitive);
          window.GameState.mergeRemoteProfile(doc.data());
        } else {
          state.hasCloudDoc = false;
          state.lastComp = null;
        }
      } catch (e) {}
      // Grava nome/email/uid na raiz de users/{uid} já no login.
      saveProfileNow(true);
      refreshText();
      syncRankedFromServer();
      return { ok: true, isGoogle: !auth.currentUser.isAnonymous, switched };
    } catch (e) {
      const code = (e && e.code) || 'auth';
      // Popup bloqueado (celular/navegador in-app): tenta por redirecionamento.
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await auth.signInWithRedirect(provider);
          return { ok: false, error: 'redirect', redirect: true };
        } catch (e2) {
          return { ok: false, error: (e2 && e2.code) || code };
        }
      }
      return { ok: false, error: code };
    }
  }

  async function signOutAccount() {
    if (!auth) return;
    try { await auth.signOut(); } catch (e) {}
    // Após signOut não há usuário anônimo: entra como anônimo de novo.
    try { await auth.signInAnonymously(); } catch (e) {}
    state.uid = auth.currentUser ? auth.currentUser.uid : null;
    // Conta mudou: não reaproveita assinatura/competitivo da conta anterior.
    state.lastSavedSig = null;
    state.lastComp = null;
    state.hasCloudDoc = false;
    state.compLocked = false;
    socialRef = 0;
    // Mantém o documento do modo convidado com nome/uid atualizados.
    saveProfileNow(true);
  }

  /* ------------ AMIGOS & CHAT DE TEXTO (Firestore) ------------ */
  let socialRef = 0;
  const socialSubs = [];
  function dmIdOf(a, b) { const s = [a, b].sort(); return s[0] + '__' + s[1]; }
  function myProfile() { return profile(); }

  async function findUserByNick(nick) {
    if (!db) return null;
    const n = String(nick || '').trim().slice(0, 24);
    if (!n) return null;
    const snap = await withTimeout(db.collection('users').where('nick', '==', n).limit(1).get(), 10000);
    if (snap.empty) return null;
    return { uid: snap.docs[0].id, name: String((snap.docs[0].data() || {}).nick || n), avatar: (snap.docs[0].data() || {}).avatar || '🐍' };
  }

  async function sendFriendRequest(nick) {
    if (!state.ready || !db) return { ok: false, error: 'offline' };
    let target;
    try {
      target = await findUserByNick(nick);
    } catch (e) {
      // Sem cota / sem rede: sem isto o erro subia e o clique falhava calado.
      return { ok: false, error: (e && e.code) || 'db' };
    }
    if (!target) return { ok: false, error: 'not-found' };
    if (target.uid === state.uid) return { ok: false, error: 'self' };
    const me = myProfile();
    const id = 'F_' + dmIdOf(state.uid, target.uid);
    try {
      await withTimeout(db.collection('friendRequests').doc(id).set({
        from: state.uid, to: target.uid,
        fromName: String(me.nick || '').slice(0, 24), fromAvatar: me.avatar || '🐍',
        status: 'pending', toName: target.name, at: Date.now()
      }, { merge: true }), 10000);
      return { ok: true, toName: target.name };
    } catch (e) { return { ok: false, error: (e && e.code) || 'db' }; }
  }

  function listenFriends(cb) {
    if (!db || !state.uid) return function () {};
    const col = db.collection('users').doc(state.uid).collection('friends');
    const un = col.orderBy('since', 'desc').onSnapshot(sn => {
      cb && cb(sn.docs.map(d => ({ uid: d.id, name: d.data().name || '', avatar: d.data().avatar || '🐍', since: d.data().since || 0 })));
    }, () => {});
    socialSubs.push(un); return un;
  }

  function listenFriendRequests(cb) {
    if (!db || !state.uid) return function () {};
    const res = { in: [], out: [] };
    const emit = () => cb && cb(res);
    const u1 = db.collection('friendRequests').where('to', '==', state.uid).onSnapshot(sn => {
      res.in = sn.docs
        .filter(d => d.data().status === 'pending')
        .map(d => { const x = d.data(); return { id: d.id, from: x.from, fromName: x.fromName || '', fromAvatar: x.fromAvatar || '🐍', status: x.status }; });
      emit();
    }, () => {});
    const u2 = db.collection('friendRequests').where('from', '==', state.uid).onSnapshot(sn => {
      res.out = sn.docs
        .filter(d => d.data().status === 'pending')
        .map(d => { const x = d.data(); return { id: d.id, to: x.to, toName: x.toName || '', status: x.status }; });
      emit();
    }, () => {});
    socialSubs.push(u1, u2); return () => { u1(); u2(); };
  }

  async function acceptRequest(reqId, fromUid, fromName, fromAvatar) {
    if (!db) return;
    const me = myProfile();
    try { await db.collection('friendRequests').doc(reqId).update({ status: 'accepted', at: Date.now() }); } catch (e) {}
    const batch = db.batch();
    batch.set(db.collection('users').doc(state.uid).collection('friends').doc(fromUid), { name: fromName, avatar: fromAvatar || '🐍', since: Date.now() });
    batch.set(db.collection('users').doc(fromUid).collection('friends').doc(state.uid), { name: String(me.nick || '').slice(0, 24), avatar: me.avatar || '🐍', since: Date.now() });
    try { await batch.commit(); } catch (e) {}
  }

  async function declineRequest(reqId) {
    if (!db || !reqId) return;
    try { await db.collection('friendRequests').doc(reqId).delete(); } catch (e) {}
  }

  async function removeFriend(friendUid) {
    if (!db || !friendUid) return;
    const batch = db.batch();
    try {
      batch.delete(db.collection('users').doc(state.uid).collection('friends').doc(friendUid));
      batch.delete(db.collection('users').doc(friendUid).collection('friends').doc(state.uid));
      await batch.commit();
    } catch (e) {}
  }

  function listenMessages(friendUid, cb) {
    if (!db || !state.uid) return function () {};
    const col = db.collection('dms').doc(dmIdOf(state.uid, friendUid)).collection('messages');
    // As regras só liberam ler onde o usuário é remetente OU destinatário.
    // O Firestore não filtra por regra: uma consulta sem filtro é negada
    // ("rules are not filters"). Então fazemos duas consultas — cada uma
    // satisfaz um lado da regra — e juntamos no cliente (sem índice composto).
    let inTo = [], inFrom = [];
    const mapDoc = d => {
      const x = d.data() || {};
      return { id: d.id, from: x.from, to: x.to, text: x.text || '', kind: x.kind || 'text', audio: x.audio || '', audioUrl: x.audioUrl || '', dur: x.dur || 0, at: x.at || 0 };
    };
    const emit = () => {
      const all = inTo.concat(inFrom).sort((a, b) => (a.at || 0) - (b.at || 0));
      cb && cb(all.slice(-200));
    };
    const un1 = col.where('to', '==', state.uid).limit(200).onSnapshot(sn => { inTo = sn.docs.map(mapDoc); emit(); }, () => {});
    const un2 = col.where('from', '==', state.uid).limit(200).onSnapshot(sn => { inFrom = sn.docs.map(mapDoc); emit(); }, () => {});
    socialSubs.push(un1, un2);
    return () => { try { un1(); } catch (e) {} try { un2(); } catch (e) {} };
  }

  async function sendMessage(friendUid, text) {
    if (!db || !state.uid) return { ok: false, error: 'offline' };
    const t = String(text || '').trim().slice(0, 500);
    if (!t) return { ok: false, error: 'empty' };
    try {
      await withTimeout(db.collection('dms').doc(dmIdOf(state.uid, friendUid)).collection('messages').add({ from: state.uid, to: friendUid, text: t, kind: 'text', at: Date.now() }), 10000);
      return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.code) || 'db' }; }
  }

  /* ------------ Voz nas mensagens: sinalização via Realtime DB ------------ */
  function callIdOf(a, b) { const s = [a, b].sort(); return s[0] + '_' + s[1]; }
  function sendCallSignal(pairId, fromUid, obj) {
    if (!rtdb || !pairId || !fromUid) return;
    try { rtdb.ref('callSignals/' + pairId + '/' + fromUid).set(Object.assign({ at: Date.now() }, obj)); } catch (e) {}
  }
  function listenCallSignals(pairId, theirUid, cb) {
    if (!rtdb || !pairId || !theirUid || typeof cb !== 'function') return function () {};
    const ref = rtdb.ref('callSignals/' + pairId + '/' + theirUid);
    const on = ref.on('value', snap => { const v = snap.val(); if (v) cb(v); });
    return () => ref.off('value', on);
  }
  function setCallMeta(pairId, obj) {
    if (!rtdb || !pairId) return;
    try { rtdb.ref('calls/' + pairId).set(obj); } catch (e) {}
  }
  function listenCallMeta(pairId, cb) {
    if (!rtdb || !pairId || typeof cb !== 'function') return function () {};
    const ref = rtdb.ref('calls/' + pairId);
    const on = ref.on('value', snap => cb(snap.val()));
    return () => ref.off('value', on);
  }

  function listenPresence(friendUid, cb) {
    if (!rtdb || !friendUid || typeof cb !== 'function') return function () {};
    const ref = rtdb.ref('presence/' + friendUid);
    const on = ref.on('value', snap => cb(snap.val()));
    return () => ref.off('value', on);
  }

  /* ------------ Mensagem de voz (gravação → base64 no Firestore, sem Storage)
     No plano grátis o Firebase Storage exige Blaze; para não depender disso,
     o áudio (curto) vai como data URL dentro da própria mensagem no Firestore. */
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result || '');
      r.onerror = () => reject(new Error('read'));
      r.readAsDataURL(blob);
    });
  }
  async function uploadAudioMessage(friendUid, blob, durMs) {
    if (!state.ready || !db) return { ok: false, error: 'offline' };
    try {
      const dm = dmIdOf(state.uid, friendUid);
      const audio = await blobToDataUrl(blob);
      await withTimeout(db.collection('dms').doc(dm).collection('messages').add({
        from: state.uid, to: friendUid, kind: 'audio', audio, dur: Math.round(durMs || 0), at: Date.now()
      }), 15000);
      return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.code) || 'db' }; }
  }

  async function getIdToken(force = false) {
    try {
      if (auth && auth.currentUser) return await auth.currentUser.getIdToken(force);
    } catch (e) {}
    return null;
  }

  // Aplica o resultado do ranking calculado NO SERVIDOR. O cliente só espelha
  // no Firestore; nunca inventa delta. Além de users/{uid}, mantém a coleção
  // legível `ranking` para o painel do Firebase (nunca para bots).
  async function saveRankedNow(payload) {
    if (!state.ready || !db || !payload || payload.eligible === false) return false;
    // Só conta Google de verdade entra na Tabela Oficial.
    const user = googleUser();
    if (!user) return false;
    const uid = String(user.uid || '');
    if (!uid) return false;
    // Defesa extra: o resultado do servidor não pode ser espelhado na conta
    // de outro uid (troca de conta no meio da partida).
    if (payload.uid && String(payload.uid) !== uid) return false;
    state.uid = uid;
    const nome = String(payload.nome || payload.name || profile().nick || '').trim().slice(0, 24);
    // E-mail do token Google (fonte principal) ou o verificado pelo servidor.
    const email = String(user.email || payload.email || '').trim().slice(0, 160);
    const comp = compOfRaw({
      leaguePoints: payload.points,
      rankedWins: payload.wins,
      rankedLosses: Math.max(0, (Number(payload.matches) || 0) - (Number(payload.wins) || 0)),
      rankedMatches: payload.matches,
      trophies: (window.GameState && GameState.state.profile.competitive.trophies) || 0,
      seasonMonth: payload.seasonMonth,
      seasonPoints: payload.seasonPoints,
      seasonWins: payload.seasonWins,
      seasonMatches: payload.seasonMatches
    });
    // Sync de entrada (login/fila): só regrava se o estado mudou ou se o
    // documento do painel ainda não existe. Evita uma escrita por conexão.
    const rankSig = `${comp.leaguePoints}|${comp.rankedWins}|${comp.rankedMatches}|${comp.seasonMonth}|${comp.seasonPoints}|${email}`;
    const sigKey = 'blast-ranking-sig-' + uid;
    let prevRankSig = null, prevRankDoc = null;
    try {
      prevRankSig = localStorage.getItem(sigKey);
      prevRankDoc = localStorage.getItem('blast-ranking-doc-' + uid);
    } catch (e) {}
    const sameCloudComp = !!(state.hasCloudDoc && state.lastComp
      && JSON.stringify(state.lastComp) === JSON.stringify(comp));
    // Sync repetido só é ignorado quando a nuvem REALMENTE já tem este
    // estado (state.lastComp veio do documento lido no init). Antes bastava
    // a assinatura local, que podia ficar "envenenada" após um write falho de
    // users (mas com ranking gravado) e travava o valor antigo no Firestore.
    if (payload.sync && sameCloudComp
      && prevRankDoc === rankingDocId(nome, uid) && prevRankSig === rankSig) return true;
    // Identificação na raiz do users/{uid} também nas atualizações de pontos.
    const identity = { nome, uid };
    if (email) identity.email = email;
    const write = (c, withIdentity) => {
      const data = {
        competitive: c,
        rankedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (withIdentity) Object.assign(data, identity);
      return withTimeout(db.collection('users').doc(uid).set(data, { merge: true }), 10000);
    };
    let writtenComp = comp;
    let usersOk = false;
    // Sync repetido (entrar/sair de sala com os mesmos pontos): a nuvem já
    // está igual, então não gasta outra escrita em users/{uid}.
    const cloudAlreadyCurrent = !!(payload.sync && state.hasCloudDoc && state.lastComp
      && JSON.stringify(state.lastComp) === JSON.stringify(comp));
    if (cloudAlreadyCurrent) {
      usersOk = true;
    } else {
      try {
        try {
          await write(comp, true);
        } catch (e) {
          // Regra antiga com hasOnly(): repete sem nome/email/uid.
          if ((e && e.code) !== 'permission-denied') throw e;
          await write(comp, false);
        }
        usersOk = true;
      } catch (e) {
        const eCode = (e && e.code) || 'error';
        console.warn('[RANKING_FIRESTORE] gravação direta de users falhou; tentando passo seguro', {
          uid, pontos: comp.leaguePoints, code: eCode, message: e && e.message
        });
        // Regra antiga (+3/gravação) pode rejeitar +4/-2 ou o cooldown de 60s
        // pode bloquear: grava o passo aceito e o restante segue no próximo
        // save. O servidor continua sendo a verdade.
        try {
          const base = compOfRaw(state.lastComp || {});
          const stepped = clampToStep(comp, base);
          try {
            await write(stepped, true);
          } catch (e2) {
            if ((e2 && e2.code) !== 'permission-denied') throw e2;
            await write(stepped, false);
          }
          state.lastComp = stepped;
          state.hasCloudDoc = true;
          state.compLocked = false;
          writtenComp = stepped;
          usersOk = true;
        } catch (e2) {
          // Não retorna: o documento do painel ranking é independente e ainda
          // pode ser gravado com o estado autoritativo do servidor.
          state.lastError = 'users-rank:' + (e2 && e2.code || 'error');
          console.error('[RANKING_FIRESTORE] falha definitiva ao gravar pontos em users/' + uid, {
            uid, pontos: comp.leaguePoints, code: (e2 && e2.code) || 'error', message: e2 && e2.message
          });
        }
      }
      if (usersOk) {
        state.lastComp = writtenComp;
        state.hasCloudDoc = true;
        state.compLocked = false;
      }
    }
    // Espelho para o painel: melhor esforço. Se a regra da coleção ranking
    // ainda não existir, o ranking oficial em users/{uid} já está salvo.
    let rankingOk = false;
    if (nome && Date.now() >= state.rankingDisabledUntil) {
      try {
        await writeRankingDoc(nome, email, comp);
        rankingOk = true;
        try { localStorage.setItem(sigKey, rankSig); } catch (e) {}
      } catch (e) {
        const code = (e && e.code) || 'error';
        state.lastError = 'ranking:' + code;
        console.error('[RANKING_FIRESTORE] falha ao gravar ranking/' + rankingDocId(nome, uid), {
          uid, pontos: comp.leaguePoints, code, message: e && e.message
        });
        if (code === 'permission-denied') state.rankingDisabledUntil = Date.now() + 600000;
        if (!state.rankingRuleWarned) {
          state.rankingRuleWarned = true;
          try {
            console.warn('[ranking] Firestore recusou a coleção ranking. Libere a escrita para o dono do uid (ver regra de ranking).');
          } catch (e2) {}
        }
      }
    }
    if (usersOk || rankingOk) {
      // Força releitura do Firestore (sem cache) para a Tabela refletir o
      // valor recém-gravado imediatamente em qualquer aparelho.
      refreshLeagueFromServer();
    }
    return usersOk || rankingOk;
  }

  // Releitura real da coleção que monta a Tabela (users), direto do servidor.
  async function refreshLeagueFromServer() {
    if (!db) return;
    try {
      const snap = await withTimeout(
        db.collection('users').limit(50).get({ source: 'server' }), 10000
      );
      if (window.GameState && GameState.setLeague) GameState.setLeague(leagueRowsFromSnapshot(snap));
    } catch (e) {
      state.lastError = 'firestore-league-reload:' + ((e && e.code) || 'error');
      console.error('[League] Falha ao reler a Tabela do Firestore', { code: e && e.code, message: e && e.message });
    }
  }

  // Reconcilia o placar autoritativo do servidor com o Firestore ao logar:
  // cobre anti-quit por disconnect/beacon e qualquer write que tenha falhado.
  async function syncRankedFromServer() {
    if (!state.ready || !state.uid || !db || !auth || !auth.currentUser) return;
    const user = googleUser();
    if (!user) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const base = String(window.BLAST_SERVER || location.origin || '').replace(/\/+$/, '');
      const res = await withTimeout(fetch(base + '/api/ranked/sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: user.uid, idToken: token, name: profile().nick || '' })
      }), 10000);
      const data = await res.json().catch(() => null);
      const payload = data && data.ranked;
      if (!payload || payload.eligible === false) return;
      if (window.GameState && GameState.applyRanked) GameState.applyRanked(payload);
      const ok = await saveRankedNow(payload);
      if (ok) await refreshLeagueFromServer();
    } catch (e) {
      state.lastError = 'ranked-sync:' + ((e && e.code) || 'error');
      console.error('[Ranking] Falha ao sincronizar pontuação com o servidor', { code: e && e.code, message: e && e.message });
    }
  }

  // Documento legível no painel: ranking/Silva_3Ztrvb.
  async function writeRankingDoc(nome, email, comp) {
    const uid = state.uid;
    const docId = rankingDocId(nome, uid);
    const data = {
      nome,
      email: email || '',
      uid,
      pontos: comp.leaguePoints,
      vitorias: comp.rankedWins,
      derrotas: comp.rankedLosses,
      mes: String(comp.seasonMonth || ''),
      pontosMes: seasonInt(comp.seasonPoints),
      vitoriasMes: seasonNonNeg(comp.seasonWins),
      derrotasMes: Math.max(0, seasonNonNeg(comp.seasonMatches) - seasonNonNeg(comp.seasonWins)),
      atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
    };
    await withTimeout(db.collection('ranking').doc(docId).set(data, { merge: true }), 10000);
    // Nick mudou: remove o documento antigo do MESMO uid para não deixar
    // jogador duplicado no painel.
    const key = 'blast-ranking-doc-' + uid;
    let prev = null;
    try { prev = localStorage.getItem(key); } catch (e) {}
    try { localStorage.setItem(key, docId); } catch (e) {}
    if (prev && prev !== docId) {
      const suffix = '_' + String(uid).replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
      if (prev.endsWith(suffix)) {
        withTimeout(db.collection('ranking').doc(prev).delete(), 10000).catch(() => {});
      }
    }
  }

  window.FirebaseSync = {
    get ready() { return state.ready; },
    get uid() { return state.uid; },
    get status() { return state.status; },
    get authError() { return state.authError; },
    get lastError() { return state.lastError || null; },
    get compLocked() { return !!state.compLocked; },
    get lastComp() { return state.lastComp; },
    get leagueRows() { return window.GameState ? GameState.state.league.length : 0; },
    get isGoogle() { return !!(auth && auth.currentUser && !auth.currentUser.isAnonymous); },
    get linked() { return !!(auth && auth.currentUser); },
    saveProfileNow, reportPlayer, refreshText, init,
    loginWithGoogle, signOutAccount,
    getIdToken, saveRankedNow,
    findUserByNick, sendFriendRequest, acceptRequest, declineRequest, removeFriend,
    listenFriends, listenFriendRequests, listenMessages, sendMessage, dmIdOf,
    callIdOf, sendCallSignal, listenCallSignals, setCallMeta, listenCallMeta,
    listenPresence,
    uploadAudioMessage,
    get canAudio() { return !!(state.ready && db); },
    get socialVersion() { return socialRef; }
  };

  const start = () => {
    if (!CLOUD_ENABLED) { state.status = 'local'; refreshText(); return; }
    setTimeout(init, 60);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
})();
