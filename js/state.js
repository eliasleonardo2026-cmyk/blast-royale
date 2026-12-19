/* ========================================================================
   5.0 GAME STATE — fonte única para perfil, moedas, skins, liga e chaveamento
   Persistência temporária em localStorage. Toda a UI fala apenas com estes
   métodos, para que Firestore/Realtime Database possam ser plugados depois
   sem refatorar as telas.
   ======================================================================== */
/* Raridades da loja expandida. Preço define a faixa; o tier alimenta os
   efeitos de canvas (aura, anéis, ondas) e o brilho da Liga. */
const RARITY_META = {
  starter: { label: 'Inicial', labelEn: 'Starter', color: '#94a3b8', tier: 0 },
  common: { label: 'Comum', labelEn: 'Common', color: '#94a3b8', tier: 1 },
  rare: { label: 'Raro', labelEn: 'Rare', color: '#38bdf8', tier: 2 },
  epic: { label: 'Épico', labelEn: 'Epic', color: '#c084fc', tier: 3 },
  legendary: { label: 'Lendário', labelEn: 'Legendary', color: '#fbbf24', tier: 4 },
  mythic: { label: 'Mítico', labelEn: 'Mythic', color: '#f43f5e', tier: 5 }
};
const RARITY_PRICE = { common: 500, rare: 1500, epic: 3500, legendary: 8000, mythic: 15000 };
function rarityMeta(rarity) { return RARITY_META[rarity] || RARITY_META.common; }
function rarityTier(rarity) { return rarityMeta(rarity).tier; }

const CHARACTER_SKINS = (typeof CHARACTER_SKIN_CATALOG !== 'undefined') ? CHARACTER_SKIN_CATALOG : [
  { id: 'viper', name: 'Viper', body: '#34d399', visor: '#ecfdf5', accent: '#10b981', style: 'viper', rarity: 'starter', price: 0, emoji: '🐍', desc: { pt: 'Verde tático. O clássico da arena.', en: 'Tactical green. The arena classic.' } }
];
const BOMB_SKINS = [
  { id: 'classic', name: 'Clássica', color: '#f97316', flame: '#fb923c', core: '#fef3c7', rarity: 'starter', price: 0, emoji: '💣', desc: { pt: 'Esfera metálica com pavio.', en: 'Metallic sphere with a fuse.' } },
  { id: 'dynamite', name: 'Dinamite', color: '#ef4444', flame: '#f87171', core: '#fde68a', rarity: 'common', price: 500, emoji: '🧨', desc: { pt: 'Bastões vermelhos amarrados.', en: 'Bundled red sticks.' } },
  { id: 'plasma', name: 'Plasma', color: '#22d3ee', flame: '#22d3ee', core: '#e0f2fe', rarity: 'common', price: 500, emoji: '🌀', desc: { pt: 'Núcleo ciano brilhante.', en: 'Glowing cyan core.' } },
  { id: 'crystal', name: 'Cristal', color: '#38bdf8', flame: '#7dd3fc', core: '#e0f2fe', rarity: 'rare', price: 1500, emoji: '💎', desc: { pt: 'Aglomerado de cristais azuis facetados.', en: 'Faceted blue crystal cluster.' } },
  { id: 'nuclear', name: 'Nuclear', color: '#eab308', flame: '#84cc16', core: '#fef9c3', rarity: 'rare', price: 1500, emoji: '☢️', desc: { pt: 'Barril radioativo com vapor verde.', en: 'Radioactive barrel with green vapor.' } },
  { id: 'blackhole', name: 'Buraco Negro', color: '#7c3aed', flame: '#a78bfa', core: '#ede9fe', rarity: 'rare', price: 1500, emoji: '🕳️', desc: { pt: 'Distorce a luz ao redor da explosão.', en: 'Bends light around the blast.' } },
  { id: 'supernova', name: 'Supernova Cósmica', color: '#f472b6', flame: '#fb7185', core: '#fdf2f8', rarity: 'epic', price: 3500, emoji: '💥', desc: { pt: 'Colapso estelar em rosa e violeta.', en: 'Stellar collapse in pink and violet.' } },
  { id: 'golddragon', name: 'Dragão de Ouro', color: '#fbbf24', flame: '#f59e0b', core: '#fffbeb', rarity: 'legendary', price: 8000, emoji: '🐲', desc: { pt: 'Fogo dourado com anéis girando.', en: 'Golden fire with spinning rings.' } },
  { id: 'trophy', name: 'Troféu Campeão', color: '#facc15', flame: '#eab308', core: '#fefce8', rarity: 'legendary', price: 8000, emoji: '🏆', desc: { pt: 'Explode em confete de campeão.', en: 'Explodes in champion confetti.' } },
  { id: 'deathstar', name: 'Estrela da Morte', color: '#94a3b8', flame: '#a3e635', core: '#ecfccb', rarity: 'mythic', price: 15000, emoji: '🌑', desc: { pt: 'Estação de batalha com laser verde.', en: 'Battle station with a green laser.' } }
];
const EXPLOSION_SKINS = [
  { id: 'classic', name: 'Padrão', color: '#f97316', flame: '#fdba74', core: '#fef3c7', rarity: 'starter', price: 0, emoji: '💥', desc: { pt: 'Explosão laranja da arena.', en: 'Orange arena blast.' } },
  { id: 'spark', name: 'Faísca', color: '#fbbf24', flame: '#fde68a', core: '#fffbeb', rarity: 'common', price: 500, emoji: '✨', desc: { pt: 'Faíscas douradas rápidas.', en: 'Fast golden sparks.' } },
  { id: 'boom', name: 'Onda de Choque', color: '#38bdf8', flame: '#bae6fd', core: '#e0f2fe', rarity: 'common', price: 500, emoji: '🌊', desc: { pt: 'Anel azul de pressão.', en: 'Blue pressure ring.' } },
  { id: 'bluefire', name: 'Fogo Azul', color: '#3b82f6', flame: '#60a5fa', core: '#dbeafe', rarity: 'rare', price: 1500, emoji: '🔵', desc: { pt: 'Chamas azuis congelantes.', en: 'Freezing blue flames.' } },
  { id: 'toxic', name: 'Explosão Tóxica', color: '#84cc16', flame: '#bef264', core: '#ecfccb', rarity: 'rare', price: 1500, emoji: '☣️', desc: { pt: 'Ácido verde corrosivo.', en: 'Corrosive green acid.' } },
  { id: 'solar', name: 'Inferno Solar', color: '#f97316', flame: '#fb923c', core: '#fff7ed', rarity: 'epic', price: 3500, emoji: '☀️', desc: { pt: 'Explosão de plasma solar.', en: 'Solar plasma blast.' } },
  { id: 'pulse', name: 'Pulso Elétrico', color: '#22d3ee', flame: '#a5f3fc', core: '#ecfeff', rarity: 'legendary', price: 8000, emoji: '⚡', desc: { pt: 'Arcos elétricos girando.', en: 'Spinning electric arcs.' } },
  { id: 'supernova', name: 'Supernova', color: '#e879f9', flame: '#f0abfc', core: '#fdf4ff', rarity: 'legendary', price: 8000, emoji: '🌟', desc: { pt: 'Estrela em colapso violeta.', en: 'Violet collapsing star.' } },
  { id: 'apocalypse', name: 'Apocalipse Dourado', color: '#facc15', flame: '#fde047', core: '#fffbeb', rarity: 'mythic', price: 15000, emoji: '🌋', desc: { pt: 'Juízo final em ouro e fogo.', en: 'Golden fire doomsday.' } }
];
const TRAIL_SKINS = [
  { id: 'none', name: 'Nenhum', color: '#94a3b8', glow: '#cbd5e1', rarity: 'starter', price: 0, emoji: '🚫', desc: { pt: 'Sem rastro no chão.', en: 'No ground trail.' } },
  { id: 'fire', name: 'Pegadas de Fogo', color: '#fb923c', glow: '#fdba74', rarity: 'common', price: 500, emoji: '👣', desc: { pt: 'Deixa brasas por onde passa.', en: 'Leaves embers behind.' } },
  { id: 'electric', name: 'Rastro Elétrico', color: '#22d3ee', glow: '#a5f3fc', rarity: 'common', price: 500, emoji: '⚡', desc: { pt: 'Faíscas ciano no chão.', en: 'Cyan sparks on the ground.' } },
  { id: 'ice', name: 'Rastro de Gelo', color: '#7dd3fc', glow: '#e0f2fe', rarity: 'rare', price: 1500, emoji: '❄️', desc: { pt: 'Cristais de gelo derretendo.', en: 'Melting ice crystals.' } },
  { id: 'leaf', name: 'Folhas de Primavera', color: '#4ade80', glow: '#bbf7d0', rarity: 'rare', price: 1500, emoji: '🍃', desc: { pt: 'Pétalas e folhas ao vento.', en: 'Petals and leaves in the wind.' } },
  { id: 'comet', name: 'Cometa', color: '#fbbf24', glow: '#fef3c7', rarity: 'epic', price: 3500, emoji: '☄️', desc: { pt: 'Cauda de cometa dourada.', en: 'Golden comet tail.' } },
  { id: 'sonic', name: 'Rastro Sônico', color: '#38bdf8', glow: '#bae6fd', rarity: 'legendary', price: 8000, emoji: '💨', desc: { pt: 'Ondas de velocidade azuis.', en: 'Blue speed waves.' } },
  { id: 'phoenix', name: 'Asas de Fênix', color: '#fb7185', glow: '#fecdd3', rarity: 'legendary', price: 8000, emoji: '🪶', desc: { pt: 'Penas de fogo sagrado.', en: 'Sacred fire feathers.' } },
  { id: 'galaxy', name: 'Rastro Galáctico', color: '#a78bfa', glow: '#ddd6fe', rarity: 'mythic', price: 15000, emoji: '🌌', desc: { pt: 'Poeira estelar girando em órbita.', en: 'Orbiting stardust.' } }
];
const AVATAR_SKINS = [
  { id: 'default', name: 'Viper', emoji: '🐍', rarity: 'starter', price: 0, desc: { pt: 'Avatar padrão da arena.', en: 'Default arena avatar.' } },
  { id: 'frog', name: 'Sapo', emoji: '🐸', rarity: 'common', price: 500, desc: { pt: 'Salta longe e ri mais alto.', en: 'Jumps far and laughs louder.' } },
  { id: 'robot', name: 'Robô', emoji: '🤖', rarity: 'common', price: 500, desc: { pt: 'Calcula cada explosão.', en: 'Calculates every blast.' } },
  { id: 'wolf', name: 'Lobo', emoji: '🐺', rarity: 'rare', price: 1500, desc: { pt: 'Caça em matilha.', en: 'Hunts with the pack.' } },
  { id: 'fox', name: 'Raposa', emoji: '🦊', rarity: 'rare', price: 1500, desc: { pt: 'Esperta e impossível de pegar.', en: 'Sly and impossible to catch.' } },
  { id: 'unicorn', name: 'Unicórnio', emoji: '🦄', rarity: 'epic', price: 3500, desc: { pt: 'Magia pura na arena.', en: 'Pure magic in the arena.' } },
  { id: 'dragon', name: 'Dragão Ancestral', emoji: '🐉', rarity: 'legendary', price: 8000, desc: { pt: 'Sábio e devastador.', en: 'Wise and devastating.' } },
  { id: 'radiant', name: 'Fênix Radiante', emoji: '🦅', rarity: 'legendary', price: 8000, desc: { pt: 'Voa acima de todas as bombas.', en: 'Soars above every bomb.' } },
  { id: 'crown', name: 'Coroa Mítica Animada', emoji: '👑', rarity: 'mythic', price: 15000, desc: { pt: 'Brilho real animado na Liga.', en: 'Animated royal glow in the League.' } }
];
const COSMETIC_CATALOGS = { skins: CHARACTER_SKINS, bombs: BOMB_SKINS, explosions: EXPLOSION_SKINS, trails: TRAIL_SKINS, avatars: AVATAR_SKINS };
const COSMETIC_KINDS = ['skins', 'bombs', 'explosions', 'trails', 'avatars'];
function cosmeticCatalog(kind) { return COSMETIC_CATALOGS[kind] || CHARACTER_SKINS; }
function getCosmetic(kind, id) {
  const list = cosmeticCatalog(kind);
  return list.find(item => item.id === id) || list[0];
}
function cosmeticRarity(kind, id) { return getCosmetic(kind, id).rarity; }
function getCharacterSkin(id) { return CHARACTER_SKINS.find(s => s.id === id) || CHARACTER_SKINS[0]; }
function getBombSkin(id) { return BOMB_SKINS.find(s => s.id === id) || BOMB_SKINS[0]; }
function resolvePlayerLook() {
  const equipped = (typeof GameState.skinForCharacter === 'function')
    ? GameState.skinForCharacter((typeof getMyCharacterId === 'function' ? getMyCharacterId() : 'kuro'))
    : GameState.state.skins.equipped;
  if (equipped) {
    const s = getCharacterSkin(equipped);
    return { body: s.body, visor: s.visor, accent: s.accent, skinId: s.id };
  }
  if (prefs.skin && prefs.skin !== 'VIPER') {
    const s = getSkin(prefs.skin);
    return { body: s.body, visor: s.visor, accent: s.accent, skinId: equipped || 'viper' };
  }
  const s = getCharacterSkin('viper');
  return { body: s.body, visor: s.visor, accent: s.accent, skinId: s.id };
}

const GAMESTATE_KEY = 'blast-royale-gamestate-v1';
const GameState = (() => {
  const TROPHY_TIERS = [
    { id: 'bronze', min: 0, max: 199, win: 30, loss: 10, color: '#cd7f32', label: { pt: 'Bronze', en: 'Bronze' } },
    { id: 'silver', min: 200, max: 499, win: 25, loss: 15, color: '#cbd5e1', label: { pt: 'Prata', en: 'Silver' } },
    { id: 'gold', min: 500, max: 899, win: 22, loss: 18, color: '#fbbf24', label: { pt: 'Ouro', en: 'Gold' } },
    { id: 'diamond', min: 900, max: 1399, win: 20, loss: 20, color: '#67e8f9', label: { pt: 'Diamante', en: 'Diamond' } },
    { id: 'master', min: 1400, max: Infinity, win: 18, loss: 22, color: '#c084fc', label: { pt: 'Mestre', en: 'Master' } }
  ];
  // FASE 3 — TRILHA DE TROFÉUS: marcos de recompensa (moedas + skins bônus).
  // O jogador resgata manualmente quando alcança o marco (dopamina do clique).
  const TROPHY_ROAD = [
    { at: 10, coins: 50 }, { at: 25, coins: 75 }, { at: 50, coins: 100 },
    { at: 100, coins: 150 }, { at: 150, coins: 200, skin: 'volt_nuclear' },
    { at: 250, coins: 300 }, { at: 350, coins: 400 },
    { at: 500, coins: 500, skin: 'rex_corsair' },
    { at: 700, coins: 600 }, { at: 1000, coins: 1000, skin: 'kuro_spectral' },
    { at: 1500, coins: 1500 }, { at: 2000, coins: 2000 }, { at: 3000, coins: 3000 }
  ];
  // FASE 3 — MAESTRIA POR HERÓI: XP acumulado por personagem para cada nível
  // (índice 0 = nível 1, ou seja, todo herói começa no nível 1) e a recompensa
  // em moedas concedida automaticamente ao alcançar cada nível.
  const MASTERY_THRESHOLDS = [0, 50, 150, 300, 500, 800, 1200, 1700, 2400, 3300];
  const MASTERY_COINS = [0, 50, 75, 100, 125, 150, 200, 250, 350, 500];
  // A tabela oficial começa vazia: só jogadores reais gravados no
  // Firestore (coleção users) ou resultados ONLINE entram nela.
  // Contas antigas carregavam uma liga fictícia salva no localStorage;
  // sanitize() remove esses registros legados (ids n1..n10).
  const state = {
    version: 1,
    profile: {
      nick: '', avatar: '🐍',
      competitive: { leaguePoints: 0, rankedWins: 0, rankedLosses: 0, rankedMatches: 0, trophies: 0 }
    },
    coins: 300,
    skins: { owned: [], equipped: 'kuro_default', byChar: {} },
    bombs: { owned: ['classic'], equipped: 'classic' },
    cosmetics: {
      explosions: { owned: ['classic'], equipped: 'classic' },
      trails: { owned: ['none'], equipped: 'none' },
      avatars: { owned: ['default'], equipped: 'default' }
    },
    economy: {
      botDay: '', botWins: 0,
      adDay: '', ads: 0,
      chestDay: '', chest: 0, doubleDay: '', double: 0, spinDay: '', spin: 0,
      eventSlot: null, eventWins: 0, eventRewarded: false, eventFirst: false,
      goldSlot: null, goldCoins: 0
    },
    league: [],
    bracket: { schedules: {}, live: {}, results: {}, month: '' },
    champSeeds: { month: '', seeds: [] },
    copa: { week: '', field: [], round: 0, status: 'active', rewardClaimed: false },
    meta: { lastDaily: '' },
    // FASE 3: maestria por herói ({ kuro: { xp, wins, matches, kills } }) e
    // marcos resgatados da trilha de troféus ({ claimed: { índice: true } }).
    mastery: {},
    trophyRoad: { claimed: {} }
  };
  const listeners = new Set();
  let ready = false;

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function emit() {
    listeners.forEach(fn => { try { fn(state); } catch (e) {} });
  }
  function save(withEmit = true) {
    storageSave(GAMESTATE_KEY, state);
    if (withEmit) emit();
  }
  function normalizeLeagueRow(b) {
    const name = String((b && (b.name || b.nick)) || '').trim().slice(0, 15);
    if (!name) return null;
    const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
    const wins = n(b && b.wins);
    const losses = n(b && b.losses);
    const matches = Math.max(wins + losses, n(b && (b.rankedMatches != null ? b.rankedMatches : b.matches)));
    return {
      id: String((b && b.id) || name),
      name,
      avatar: (b && b.avatar) || '🐍',
      // Tabela = temporada: pontos podem ser negativos (piso -30 no servidor).
      points: Number.isFinite(Number(b && b.points)) ? Math.floor(Number(b.points)) : 0,
      wins,
      losses,
      matches,
      winRate: matches > 0 ? Math.round((wins / matches) * 100) : 0,
      isBot: !!(b && b.isBot),
      isMe: !!(b && (b.isMe || b.me)),
      trophies: Number.isFinite(Number(b && b.trophies))
        ? n(b.trophies)
        : Math.max(0, n(b && b.wins) * 30 - n(b && b.losses) * 10),
      cosmeticRank: typeof (b && b.cosmeticRank) === 'string' ? b.cosmeticRank : ''
    };
  }
  function sanitize() {
    if (!state.profile || typeof state.profile !== 'object') {
      state.profile = { nick: '', avatar: '🐍', competitive: { leaguePoints: 0, rankedWins: 0, rankedLosses: 0, rankedMatches: 0, trophies: 0 } };
    }
    // Nome padrão antigo ("Viper-01") e espaços sobrando não sobrevivem:
    // o jogador precisa escolher o próprio nick.
    state.profile.nick = String(state.profile.nick == null ? '' : state.profile.nick).trim().slice(0, 15);
    if (state.profile.nick.toLowerCase() === 'viper-01') state.profile.nick = '';
    if (!state.profile.avatar) state.profile.avatar = '🐍';
    if (typeof CHARACTER_MAP !== 'undefined' && !CHARACTER_MAP[state.profile.character]) state.profile.character = 'kuro';
    if (!state.profile.competitive || typeof state.profile.competitive !== 'object') {
      // V/D e pontos antigos misturavam treinos contra bots: só os troféus
      // (que já eram competitivos) sobrevivem à migração.
      state.profile.competitive = {
        leaguePoints: 0,
        rankedWins: 0,
        rankedLosses: 0,
        trophies: Math.max(0, Number(state.profile.trophies) || 0),
        seasonMonth: '',
        seasonPoints: 0,
        seasonWins: 0,
        seasonMatches: 0
      };
    }
    const comp = state.profile.competitive;
    ['leaguePoints', 'rankedWins', 'rankedLosses', 'trophies', 'rankedMatches'].forEach(k => {
      const n = Number(comp[k]);
      comp[k] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    });
    if (comp.rankedMatches < comp.rankedWins + comp.rankedLosses) comp.rankedMatches = comp.rankedWins + comp.rankedLosses;
    // Temporada (Tabela do mês): aceita negativo (piso -30 no servidor).
    comp.seasonMonth = String(comp.seasonMonth || '').slice(0, 7);
    comp.seasonPoints = Math.max(-30, Math.floor(Number(comp.seasonPoints) || 0));
    comp.seasonWins = Math.max(0, Math.floor(Number(comp.seasonWins) || 0));
    comp.seasonMatches = Math.max(comp.seasonWins, Math.floor(Number(comp.seasonMatches) || 0));
    // Estatísticas antigas do perfil eram misturadas com partidas contra bots.
    delete state.profile.points;
    delete state.profile.wins;
    delete state.profile.losses;
    delete state.profile.trophies;
    // Liga oficial: só jogadores reais. A lista fictícia antiga usava ids
    // n1..n10 e é descartada, nunca recriada.
    if (!Array.isArray(state.league)) state.league = [];
    state.league = state.league
      .filter(b => b && typeof b === 'object' && !/^n\d+$/.test(String(b.id || '')))
      .filter(b => String(b.name || b.nick || '').trim())
      .map(b => normalizeLeagueRow(b))
      .filter(Boolean)
      .slice(0, 50);
    if (!state.skins || !Array.isArray(state.skins.owned)) state.skins = { owned: [], equipped: '' };
    if (!state.bombs || !Array.isArray(state.bombs.owned)) state.bombs = { owned: ['classic'], equipped: 'classic' };
    // Migração v2: skins antigas (globais) viram reembolso e o inventário passa
    // a ser por personagem (3 visuais: padrão + 2 especiais).
    if (!state.meta) state.meta = { lastDaily: '' };
    if (!state.meta.skinsV2) {
      let refund = 0;
      state.skins.owned.forEach(id => {
        if (!CHARACTER_SKINS.some(s => s.id === id)) refund += 250;
      });
      state.skins.owned = state.skins.owned.filter(id => CHARACTER_SKINS.some(s => s.id === id));
      state.coins = Math.max(0, (Number(state.coins) || 0) + refund);
      state.skins.byChar = {};
      state.meta.skinsV2 = 1;
    }
    // Migração v3: skins que viraram clones de cor foram removidas; devolve
    // moedas e mantém apenas as skins com adereços estruturais.
    if (!state.meta.skinsV3) {
      let refundV3 = 0;
      state.skins.owned = state.skins.owned.filter(id => {
        if (CHARACTER_SKINS.some(s => s.id === id)) return true;
        refundV3 += 500;
        return false;
      });
      state.coins = Math.max(0, (Number(state.coins) || 0) + refundV3);
      state.meta.skinsV3 = 1;
    }
    if (!state.skins.byChar || typeof state.skins.byChar !== 'object') state.skins.byChar = {};
    const charDefaults = CHARACTERS.map(c => c.id + '_default');
    charDefaults.forEach(id => { if (!state.skins.owned.includes(id)) state.skins.owned.push(id); });
    CHARACTERS.forEach(c => {
      const id = state.skins.byChar[c.id];
      const valid = id && CHARACTER_SKINS.some(s => s.id === id && s.characterId === c.id);
      if (!valid) state.skins.byChar[c.id] = c.id + '_default';
    });
    // Compatibilidade: "equipped" é a ÚNICA skin ativa do jogador. O
    // personagem selecionado é sempre o dono dessa skin. Preferimos a skin
    // equipada do personagem atual (byChar) para não trocar o herói do save.
    const currentCid = (typeof CHARACTER_MAP !== 'undefined' && CHARACTER_MAP[state.profile.character]) ? state.profile.character : 'kuro';
    const charSkinId = state.skins.byChar && state.skins.byChar[currentCid];
    let activeItem = CHARACTER_SKINS.find(s => s.id === charSkinId && s.characterId === currentCid)
      || CHARACTER_SKINS.find(s => s.id === state.skins.equipped)
      || null;
    if (!activeItem) {
      state.skins.equipped = currentCid + '_default';
      activeItem = CHARACTER_SKINS.find(s => s.id === state.skins.equipped);
    }
    if (activeItem) {
      state.skins.equipped = activeItem.id;
      state.profile.character = activeItem.characterId;
      if (!state.skins.byChar) state.skins.byChar = {};
      state.skins.byChar[activeItem.characterId] = activeItem.id;
    }
    if (!state.bombs.owned.includes('classic')) state.bombs.owned.unshift('classic');
    if (!BOMB_SKINS.some(s => s.id === state.bombs.equipped)) state.bombs.equipped = 'classic';
    if (!state.cosmetics || typeof state.cosmetics !== 'object') state.cosmetics = {};
    ['explosions', 'trails', 'avatars'].forEach(kind => {
      const defaults = { explosions: 'classic', trails: 'none', avatars: 'default' }[kind];
      const bucket = state.cosmetics[kind];
      if (!bucket || !Array.isArray(bucket.owned)) {
        state.cosmetics[kind] = { owned: [defaults], equipped: defaults };
      } else {
        if (!bucket.owned.includes(defaults)) bucket.owned.unshift(defaults);
        if (!cosmeticCatalog(kind).some(item => item.id === bucket.equipped)) bucket.equipped = defaults;
      }
    });
    if (!state.economy || typeof state.economy !== 'object') state.economy = {};
    const econ = state.economy;
    ['botWins', 'ads', 'chest', 'double', 'spin', 'eventWins', 'goldCoins'].forEach(k => {
      const n = Number(econ[k]);
      econ[k] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    });
    econ.eventRewarded = !!econ.eventRewarded;
    econ.eventFirst = !!econ.eventFirst;
    ['botDay', 'adDay', 'chestDay', 'doubleDay', 'spinDay'].forEach(k => { if (typeof econ[k] !== 'string') econ[k] = ''; });
    if (!Number.isFinite(Number(econ.eventSlot))) econ.eventSlot = null;
    if (!Number.isFinite(Number(econ.goldSlot))) econ.goldSlot = null;
    if (!state.bracket || typeof state.bracket !== 'object') state.bracket = { schedules: {}, live: {} };
    if (!state.bracket.schedules) state.bracket.schedules = {};
    if (!state.bracket.live) state.bracket.live = {};
    if (!state.bracket.results || typeof state.bracket.results !== 'object') state.bracket.results = {};
    // O mata-mata é mensal: resultados e horários do mês anterior
    // não podem travar (nem liberar) os confrontos do mês atual.
    const mk = monthKey();
    if (state.bracket.month !== mk) {
      state.bracket.results = {};
      state.bracket.schedules = {};
    }
    state.bracket.month = mk;
    if (!state.bracket.champReward || typeof state.bracket.champReward !== 'object') {
      state.bracket.champReward = { month: '', claimed: false };
    }
    if (!state.champSeeds || typeof state.champSeeds !== 'object') state.champSeeds = { month: '', seeds: [] };
    if (state.champSeeds.month !== mk) state.champSeeds = { month: mk, seeds: [] };
    if (!Array.isArray(state.champSeeds.seeds)) state.champSeeds.seeds = [];
    if (!state.copa || typeof state.copa !== 'object') state.copa = { week: '', field: [], round: 0, status: 'active', rewardClaimed: false };
    if (!Array.isArray(state.copa.field)) state.copa.field = [];
    if (!Number.isFinite(Number(state.copa.round))) state.copa.round = 0;
    if (state.copa.status !== 'champion' && state.copa.status !== 'eliminated') state.copa.status = 'active';
    if (!state.meta || typeof state.meta !== 'object') state.meta = { lastDaily: '' };
    // FASE 3: maestria por herói — só heróis existentes, números válidos.
    if (!state.mastery || typeof state.mastery !== 'object') state.mastery = {};
    Object.keys(state.mastery).forEach(k => {
      const m = state.mastery[k];
      if (!m || typeof m !== 'object' || (typeof CHARACTER_MAP !== 'undefined' && !CHARACTER_MAP[k])) {
        delete state.mastery[k];
        return;
      }
      ['xp', 'wins', 'matches', 'kills'].forEach(f => {
        const n = Math.floor(Number(m[f]) || 0);
        m[f] = n > 0 ? n : 0;
      });
    });
    // FASE 3: trilha de troféus — só índices existentes e valores true.
    if (!state.trophyRoad || typeof state.trophyRoad !== 'object' || Array.isArray(state.trophyRoad)) {
      state.trophyRoad = { claimed: {} };
    }
    if (!state.trophyRoad.claimed || typeof state.trophyRoad.claimed !== 'object') state.trophyRoad.claimed = {};
    Object.keys(state.trophyRoad.claimed).forEach(k => {
      const i = parseInt(k, 10);
      if (!Number.isInteger(i) || i < 0 || i >= TROPHY_ROAD.length) delete state.trophyRoad.claimed[k];
    });
    if (typeof state.coins !== 'number' || !isFinite(state.coins)) state.coins = 300;
  }
  function load() {
    let data = storageLoad(GAMESTATE_KEY);
    if (data) {
      Object.assign(state, data);
    } else {
      // Contas antigas vinham com "Viper-01" pré-preenchido. Isso não é
      // mais um nick: o campo fica vazio até o jogador escolher o seu.
      const legacy = String(prefs.name || '').trim();
      state.profile.nick = legacy.toLowerCase() === 'viper-01' ? '' : legacy.slice(0, 15);
    }
    sanitize();
    ready = true;
    save(false);
    return state;
  }
  function addCoins(n) { state.coins = Math.max(0, state.coins + Math.round(n)); save(); return state.coins; }
  function setProfile(patch) {
    Object.assign(state.profile, patch || {});
    if (typeof CHARACTER_MAP !== 'undefined' && state.profile.character && !CHARACTER_MAP[state.profile.character]) state.profile.character = 'kuro';
    state.profile.nick = String(state.profile.nick == null ? '' : state.profile.nick).trim().slice(0, 15);
    if (state.profile.nick.toLowerCase() === 'viper-01') state.profile.nick = '';
    save();
    prefs.name = state.profile.nick;
    savePrefs({ name: state.profile.nick });
    return state.profile;
  }
  // Regras do nick competitivo: 3–15 caracteres, sem espaços duplos.
  function validateNick(value) {
    const nick = String(value == null ? '' : value).trim();
    if (!nick) return { ok: false, reason: 'empty', nick };
    if (nick.length < 3) return { ok: false, reason: 'short', nick };
    if (nick.length > 15) return { ok: false, reason: 'long', nick };
    if (/\s{2,}/.test(nick)) return { ok: false, reason: 'spaces', nick };
    return { ok: true, reason: '', nick };
  }
  function setLeague(rows) {
    if (!Array.isArray(rows)) return state.league;
    state.league = rows
      .filter(b => b && typeof b === 'object')
      .filter(b => String(b.name || b.nick || '').trim())
      .map(b => normalizeLeagueRow(b))
      .filter(Boolean)
      .slice(0, 50);
    save();
    return state.league;
  }
  // Sincronização Firestore: adota dados remotos sem perder progresso local
  // (cada estatística fica no maior valor entre nuvem e dispositivo).
  function mergeRemoteProfile(remote) {
    if (!remote || typeof remote !== 'object') return state.profile;
    const p = state.profile;
    if (!p.nick && remote.nick) p.nick = String(remote.nick).trim().slice(0, 15);
    if (remote.avatar) p.avatar = remote.avatar;
    // Chave Pix: adota a nuvem sempre que houver valor válido (sobrevive à
    // troca de aparelho) e espelha no localStorage para o auto-preenchimento.
    if (remote.pix && typeof remote.pix === 'string') {
      const pixVal = remote.pix.trim().slice(0, 140);
      if (pixVal) {
        p.pix = pixVal;
        try { localStorage.setItem('blast-pix-key', pixVal); } catch (e) {}
      }
    }
    // Tutorial: se a nuvem diz que já fez, marca localmente
    if (remote.tutorialDone) prefs.tutorialDone = true;
    if (remote.competitive && typeof remote.competitive === 'object') {
      const num = v => Math.max(0, Math.floor(Number(v) || 0));
      const rc = remote.competitive;
      const rcVals = {
        leaguePoints: num(rc.leaguePoints),
        rankedWins: num(rc.rankedWins),
        rankedLosses: num(rc.rankedLosses),
        rankedMatches: num(rc.rankedMatches),
        trophies: num(rc.trophies)
      };
      // Temporada: só adota se o doc carrega o carimbo (doc antigo não pode
      // apagar a temporada local antes do próximo sync do servidor).
      if (rc.seasonMonth != null || rc.seasonPoints != null) {
        rcVals.seasonMonth = String(rc.seasonMonth || '').slice(0, 7);
        rcVals.seasonPoints = Math.max(-30, Math.floor(Number(rc.seasonPoints) || 0));
        rcVals.seasonWins = num(rc.seasonWins);
        rcVals.seasonMatches = num(rc.seasonMatches);
      }
      // Fonte única é o servidor/Firestore: ao carregar, adota SEMPRE o valor
      // competitivo da nuvem. O localStorage nunca pode sobrescrever o
      // Firestore com pontos antigos (ex.: 4 preso sobre o 2 do servidor).
      Object.assign(p.competitive, rcVals);
    }
    // Economia: moedas/XP nunca diminuem ao adotar a nuvem, e cosméticos
    // comprados em outro aparelho são incorporados sem perder os locais.
    if (Number.isFinite(Number(remote.coins))) state.coins = Math.max(state.coins, Math.floor(Number(remote.coins)));
    if (Number.isFinite(Number(remote.xp))) prefs.xp = Math.max(prefs.xp || 0, Math.floor(Number(remote.xp)));
    const mergeBucket = (kind, remoteBucket) => {
      if (!remoteBucket || !Array.isArray(remoteBucket.owned)) return;
      const bucket = bucketFor(kind);
      if (!bucket) return;
      remoteBucket.owned.forEach(id => {
        if (cosmeticCatalog(kind).some(item => item.id === id) && !bucket.owned.includes(id)) bucket.owned.push(id);
      });
      const currentDefault = defaultIdFor(kind);
      if (bucket.equipped === currentDefault && remoteBucket.equipped && isOwned(kind, remoteBucket.equipped)) {
        bucket.equipped = remoteBucket.equipped;
        if (kind === 'avatars') p.avatar = getCosmetic('avatars', bucket.equipped).emoji || p.avatar;
      }
    };
    mergeBucket('skins', remote.skins);
    if (remote.skins && remote.skins.byChar && typeof remote.skins.byChar === 'object') {
      if (!state.skins.byChar) state.skins.byChar = {};
      Object.keys(remote.skins.byChar).forEach(cid => {
        const id = remote.skins.byChar[cid];
        if (!CHARACTER_SKINS.some(s => s.id === id && s.characterId === cid)) return;
        if (!isOwned('skins', id)) return;
        const local = state.skins.byChar[cid];
        if (!local || local === cid + '_default') state.skins.byChar[cid] = id;
      });
    }
    mergeBucket('bombs', remote.bombs);
    if (remote.cosmetics && typeof remote.cosmetics === 'object') {
      ['explosions', 'trails', 'avatars'].forEach(kind => mergeBucket(kind, remote.cosmetics[kind]));
    }
    // FASE 3: maestria por herói — cada campo fica no maior valor entre a
    // nuvem e o aparelho (jogar em outro lugar nunca regride a maestria).
    if (remote.mastery && typeof remote.mastery === 'object') {
      if (!state.mastery) state.mastery = {};
      Object.keys(remote.mastery).forEach(k => {
        if (typeof CHARACTER_MAP !== 'undefined' && !CHARACTER_MAP[k]) return;
        const rm = remote.mastery[k] || {};
        const lm = state.mastery[k] || (state.mastery[k] = { xp: 0, wins: 0, matches: 0, kills: 0 });
        ['xp', 'wins', 'matches', 'kills'].forEach(f => {
          const v = Math.max(0, Math.floor(Number(rm[f]) || 0));
          lm[f] = Math.max(Math.floor(Number(lm[f]) || 0), v);
        });
      });
    }
    // FASE 3: trilha de troféus — marcos resgatados são união dos aparelhos
    // (resgatar no celular nunca reabre a recompensa no PC e vice-versa).
    if (remote.trophyRoad && typeof remote.trophyRoad === 'object' && remote.trophyRoad.claimed) {
      if (!state.trophyRoad) state.trophyRoad = { claimed: {} };
      if (!state.trophyRoad.claimed) state.trophyRoad.claimed = {};
      Object.keys(remote.trophyRoad.claimed).forEach(k => {
        const i = parseInt(k, 10);
        if (Number.isInteger(i) && i >= 0 && i < TROPHY_ROAD.length && remote.trophyRoad.claimed[k]) {
          state.trophyRoad.claimed[i] = true;
        }
      });
    }
    // Contadores diários do evento/anúncios: mescla só quando o ciclo é o
    // mesmo, sempre pelo maior valor (outro aparelho não "reseta" limites).
    const re = remote.economy;
    if (re && typeof re === 'object') {
      const e = state.economy;
      rollEconomyDay();
      const maxSame = (dayKey, valueKey) => {
        if (re[dayKey] && re[dayKey] === e[dayKey]) e[valueKey] = Math.max(Number(e[valueKey]) || 0, Number(re[valueKey]) || 0);
      };
      maxSame('botDay', 'botWins');
      maxSame('adDay', 'ads');
      maxSame('chestDay', 'chest');
      maxSame('doubleDay', 'double');
      maxSame('spinDay', 'spin');
      const slot = currentSlotId();
      if (Number(re.eventSlot) === slot) {
        if (e.eventSlot !== slot) { e.eventSlot = slot; e.eventWins = 0; e.eventRewarded = false; e.eventFirst = false; }
        e.eventWins = Math.max(e.eventWins, Math.min(2, Number(re.eventWins) || 0));
        e.eventRewarded = e.eventRewarded || !!re.eventRewarded;
        e.eventFirst = e.eventFirst || !!re.eventFirst;
      }
      if (Number(re.goldSlot) === slot) {
        if (e.goldSlot !== slot) { e.goldSlot = slot; e.goldCoins = 0; }
        e.goldCoins = Math.max(e.goldCoins, Math.min(15, Number(re.goldCoins) || 0));
      }
    }
    save();
    return p;
  }
  function trophyRank(value) {
    const v = Math.max(0, Number(value == null ? state.profile.competitive.trophies : value) || 0);
    return TROPHY_TIERS.find(t => v >= t.min && v <= t.max) || TROPHY_TIERS[TROPHY_TIERS.length - 1];
  }

  /* ===================== FASE 3 — MAESTRIA POR HERÓI ===================== */
  function masteryInfo(charId) {
    const id = (charId && (typeof CHARACTER_MAP === 'undefined' || CHARACTER_MAP[charId]))
      ? charId : (state.profile.character || 'kuro');
    const m = (state.mastery && state.mastery[id]) || { xp: 0, wins: 0, matches: 0, kills: 0 };
    const xp = Math.max(0, Math.floor(Number(m.xp) || 0));
    let level = 1;
    for (let i = MASTERY_THRESHOLDS.length - 1; i >= 0; i--) {
      if (xp >= MASTERY_THRESHOLDS[i]) { level = i + 1; break; }
    }
    const maxed = level >= MASTERY_THRESHOLDS.length;
    const into = xp - MASTERY_THRESHOLDS[level - 1];
    const need = maxed ? 0 : MASTERY_THRESHOLDS[level] - MASTERY_THRESHOLDS[level - 1];
    return {
      id, xp, level, into, need, maxed,
      wins: Math.max(0, Math.floor(Number(m.wins) || 0)),
      matches: Math.max(0, Math.floor(Number(m.matches) || 0)),
      kills: Math.max(0, Math.floor(Number(m.kills) || 0))
    };
  }
  // Soma XP de maestria e concede automaticamente as moedas dos níveis
  // alcançados. Retorna o antes/depois para o fim de partida mostrar o ganho.
  function addMastery(charId, gain, stats = {}) {
    const id = (charId && (typeof CHARACTER_MAP === 'undefined' || CHARACTER_MAP[charId]))
      ? charId : (state.profile.character || 'kuro');
    const before = masteryInfo(id);
    if (!state.mastery) state.mastery = {};
    const m = state.mastery[id] || (state.mastery[id] = { xp: 0, wins: 0, matches: 0, kills: 0 });
    m.xp = Math.max(0, Math.floor(Number(m.xp) || 0) + Math.max(0, Math.floor(Number(gain) || 0)));
    m.matches = Math.max(0, Math.floor(Number(m.matches) || 0) + 1);
    if (stats.win) m.wins = Math.max(0, Math.floor(Number(m.wins) || 0) + 1);
    m.kills = Math.max(0, Math.floor(Number(m.kills) || 0) + Math.max(0, Math.floor(Number(stats.kills) || 0)));
    const after = masteryInfo(id);
    let coins = 0;
    for (let lv = before.level + 1; lv <= after.level; lv++) coins += MASTERY_COINS[lv - 1] || 0;
    if (coins > 0) state.coins += coins;
    save();
    return {
      charId: id, gain: after.xp - before.xp, coins,
      leveledUp: after.level > before.level,
      before: { level: before.level, xp: before.xp },
      after: { level: after.level, xp: after.xp, into: after.into, need: after.need, maxed: after.maxed }
    };
  }

  /* ===================== FASE 3 — TRILHA DE TROFÉUS ===================== */
  function trophyRoadList() {
    const tr = Math.max(0, Math.floor(Number(state.profile.competitive.trophies) || 0));
    return TROPHY_ROAD.map((milestone, index) => ({
      index,
      at: milestone.at,
      coins: Math.max(0, Number(milestone.coins) || 0),
      skin: milestone.skin || '',
      claimed: !!(state.trophyRoad && state.trophyRoad.claimed && state.trophyRoad.claimed[index]),
      reached: tr >= milestone.at,
      claimable: !(state.trophyRoad && state.trophyRoad.claimed && state.trophyRoad.claimed[index]) && tr >= milestone.at
    }));
  }
  function trophyRoadClaimable() {
    return trophyRoadList().filter(item => item.claimable).length;
  }
  // Resgata um marco alcançado. Skin de marco já possuída vira bônus em
  // moedas — nunca frustra o jogador que comprou antes.
  function claimTrophyRoad(index) {
    const item = trophyRoadList()[index];
    if (!item || !item.claimable) return null;
    state.trophyRoad.claimed[index] = true;
    let coins = item.coins;
    let skin = '';
    if (item.skin) {
      if (grant('skins', item.skin)) skin = item.skin;
      else coins += 300;
    }
    state.coins += coins;
    save();
    return { index, coins, skin, at: item.at };
  }

  // Contadores diários (vitórias contra bots, anúncios) zera na virada do dia.
  function rollEconomyDay() {
    const day = today();
    const e = state.economy;
    if (e.botDay !== day) { e.botDay = day; e.botWins = 0; }
    if (e.adDay !== day) { e.adDay = day; e.ads = 0; }
    if (e.chestDay !== day) { e.chestDay = day; e.chest = 0; }
    if (e.doubleDay !== day) { e.doubleDay = day; e.double = 0; }
    if (e.spinDay !== day) { e.spinDay = day; e.spin = 0; }
  }
  const BOT_DAILY_WIN_CAP = 5;
  const AD_DAILY_CAP = 5;
  const AD_TYPE_LIMITS = { chest: 2, double: 2, spin: 1 };

  function bucketFor(kind) {
    if (kind === 'bombs') return state.bombs;
    if (kind === 'skins') return state.skins;
    return (state.cosmetics && state.cosmetics[kind]) || null;
  }
  function defaultIdFor(kind) {
    if (kind === 'skins') return (getMyCharacterId() || 'kuro') + '_default';
    return { bombs: 'classic', explosions: 'classic', trails: 'none', avatars: 'default' }[kind] || '';
  }
  function activeSkinId() {
    const id = state.skins.equipped;
    if (CHARACTER_SKINS.some(s => s.id === id)) return id;
    const cid = state.profile.character || 'kuro';
    return cid + '_default';
  }
  function skinForCharacter(charId) {
    // Só existe UMA skin ativa. Personagens que não são o ativo usam o padrão
    // deles (nunca outra skin marcada como "em uso").
    const active = activeSkinId();
    const item = CHARACTER_SKINS.find(s => s.id === active);
    if (item && item.characterId === charId) return active;
    return charId + '_default';
  }
  function setActiveCharacter(charId) {
    if (typeof CHARACTER_MAP === 'undefined' || !CHARACTER_MAP[charId]) return activeSkinId();
    let id = state.skins.byChar && state.skins.byChar[charId];
    if (!id || !CHARACTER_SKINS.some(s => s.id === id && s.characterId === charId)) id = charId + '_default';
    state.profile.character = charId;
    state.skins.equipped = id;
    if (!state.skins.byChar) state.skins.byChar = {};
    state.skins.byChar[charId] = id;
    save();
    return id;
  }

  function addResult(result) {
    if (!result) return null;
    rollEconomyDay();
    const comp = state.profile.competitive;
    const econ = state.economy;
    const summary = {
      competitive: !!result.competitive, win: !!result.win, league: !!result.league,
      points: 0, coins: 0, xp: 0, delta: 0, bonus: 0, base: 0, botCapped: false,
      trophies: comp.trophies, rank: trophyRank()
    };
    // Economia rebalanceada: ONLINE 1v1 vale mais que treino contra bots.
    // Bots pagam +3 moedas/+2 XP por vitória, no máximo 5 vezes ao dia;
    // derrota contra bots não rende nada.
    if (isOnlineMode(result.mode)) {
      summary.coins = result.win ? 25 : 8;
      summary.xp = result.win ? 15 : 5;
    } else if (result.win) {
      if (econ.botWins < BOT_DAILY_WIN_CAP) {
        econ.botWins++;
        summary.coins = 3;
        summary.xp = 2;
      } else {
        summary.botCapped = true;
      }
    }
    // 🔥 SEQUÊNCIA DE VITÓRIAS: vitória soma, derrota/empate zera. A partir da
    // 2ª vitória seguida, moedas e XP ganham +15% — o "só mais uma partida".
    const prevStreak = Number(prefs.winStreak) || 0;
    const streak = result.win ? prevStreak + 1 : 0;
    const bestStreak = Math.max(Number(prefs.bestStreak) || 0, streak);
    savePrefs({ winStreak: streak, bestStreak });
    summary.streak = streak;
    summary.bestStreak = bestStreak;
    if (result.win && streak >= 2 && (summary.coins > 0 || summary.xp > 0)) {
      summary.streakBonus = true;
      summary.coins = Math.round(summary.coins * 1.15);
      summary.xp = Math.round(summary.xp * 1.15);
    }
    state.coins += summary.coins;
    // Estatísticas competitivas contam apenas ONLINE (PvP real) ou MATA-MATA/COPA.
    if (result.competitive) {
      if (result.win) {
        comp.rankedWins++;
        const rank = trophyRank();
        comp.trophies += rank.win;
        summary.base = rank.win;
        summary.delta = rank.win;
        summary.rank = rank;
      } else {
        comp.rankedLosses++;
        const rank = trophyRank();
        const eff = result.effort || {};
        const roundsWon = Math.max(0, Number(eff.roundsWon) || 0);
        const hearts = Math.max(0, Number(eff.heartsTaken) || 0);
        const survived = Math.max(0, Number(eff.survived) || 0);
        let bonus = roundsWon >= 1 ? 6 : 0;
        bonus += Math.min(6, hearts * 2);
        if (survived >= 45 && !eff.earlySelfKill) bonus += 2;
        const delta = Math.min(-2, -rank.loss + bonus);
        comp.trophies = Math.max(0, comp.trophies + delta);
        summary.base = -rank.loss;
        summary.bonus = bonus;
        summary.delta = delta;
        summary.rank = rank;
      }
      // Pontos da Liga são calculados e gravados SOMENTE pelo servidor
      // (o cliente nunca soma/subtrai pontos da tabela).
    } else if (result.win && !isOnlineMode(result.mode) && result.mode !== 'LOCAL') {
      // 🏆 Vitória contra bots também movimenta a Trilha de Troféus (+5),
      // para o jogador solo evoluir sem depender de partida competitiva.
      // (Derrota contra bots não tira troféus; LOCAL 2P não conta.)
      comp.trophies += 5;
      summary.botTrophies = 5;
    }
    summary.trophies = comp.trophies;
    save();
    return summary;
  }
  // Temporada da Liga (Tabela do mês): pontos em UTC-3 com virada no dia 1º.
  // A temporada aceita negativos (piso -30 no servidor); a carreira mantém 0.
  const SEASON_EPOCH = '2026-12';
  function seasonKeyNow() {
    const brt = new Date(Date.now() - 3 * 60 * 60 * 1000);
    return `${brt.getUTCFullYear()}-${String(brt.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  function seasonViewOf(comp) {
    const mk = seasonKeyNow();
    const sm = String((comp && comp.seasonMonth) || '');
    const nn = v => Math.max(0, Math.floor(Number(v) || 0));
    const signed = v => Math.floor(Number(v) || 0);
    if (sm === mk) {
      const wins = nn(comp.seasonWins);
      const matches = Math.max(nn(comp.seasonMatches), wins);
      return { points: signed(comp.seasonPoints), wins, losses: Math.max(0, matches - wins), matches };
    }
    if (!sm && mk === SEASON_EPOCH) {
      const wins = nn(comp.rankedWins);
      const losses = nn(comp.rankedLosses);
      const matches = Math.max(nn(comp.rankedMatches), wins + losses);
      return { points: nn(comp.leaguePoints), wins, losses, matches };
    }
    return { points: 0, wins: 0, losses: 0, matches: 0 };
  }
  function applyRanked(payload) {
    if (!payload || payload.eligible === false) return state.profile.competitive;
    const comp = state.profile.competitive;
    // O cliente só lê o valor autoritativo do servidor; piso sempre em 0.
    const num = (v, fallback) => Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : fallback;
    if (payload.points != null) comp.leaguePoints = num(payload.points, comp.leaguePoints);
    if (payload.wins != null) comp.rankedWins = num(payload.wins, comp.rankedWins);
    if (payload.matches != null) comp.rankedMatches = num(payload.matches, comp.rankedMatches || 0);
    comp.rankedLosses = Math.max(0, (comp.rankedMatches || 0) - (comp.rankedWins || 0));
    // Temporada: também autoritativa do servidor — aqui PODE ser negativa.
    const signed = (v, fallback) => Number.isFinite(Number(v)) ? Math.floor(Number(v)) : fallback;
    if (payload.seasonMonth != null) comp.seasonMonth = String(payload.seasonMonth).slice(0, 7);
    if (payload.seasonPoints != null) comp.seasonPoints = signed(payload.seasonPoints, comp.seasonPoints || 0);
    if (payload.seasonWins != null) comp.seasonWins = num(payload.seasonWins, comp.seasonWins || 0);
    if (payload.seasonMatches != null) comp.seasonMatches = num(payload.seasonMatches, comp.seasonMatches || 0);
    save();
    return comp;
  }
  function leagueTable() {
    const comp = state.profile.competitive;
    const rows = state.league.map(b => ({ ...b, me: !!b.isMe })).filter(b => !b.isBot);
    const hasMe = rows.some(r => r.me);
    // A linha local só entra se a linha da própria conta ainda não veio do
    // Firestore (ex.: offline/local ou doc sem e-mail). Para visitante logado
    // a Tabela oficial é só Google, então não inventa linha local.
    const active = comp.leaguePoints !== 0 || comp.rankedWins > 0 || comp.rankedLosses > 0 || (comp.rankedMatches || 0) > 0;
    const fsReady = !!(window.FirebaseSync && window.FirebaseSync.ready);
    const allowLocalRow = !fsReady || !!(window.FirebaseSync && window.FirebaseSync.isGoogle);
    if (!hasMe && active && allowLocalRow) {
      // Linha local usa a TEMPORADA (é o que a Tabela exibe em 2026+).
      const sv = seasonViewOf(comp);
      const myMatches = Math.max(sv.matches, sv.wins + sv.losses);
      rows.push({
        id: 'me', me: true, name: state.profile.nick || (I18N[currentLang] || {}).nickFallback || 'JOGADOR', avatar: state.profile.avatar,
        points: sv.points, wins: sv.wins, losses: sv.losses,
        matches: myMatches, winRate: myMatches > 0 ? Math.round((sv.wins / myMatches) * 100) : 0,
        trophies: comp.trophies, cosmeticRank: cosmeticRarity('skins', state.skins.equipped)
      });
    }
    return rows
      // Ordem neutra e determinística (mesma para todos os jogadores):
      // pontos → vitórias → menos derrotas → troféus → nick.
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses
        || b.trophies - a.trophies || String(a.name).localeCompare(String(b.name)))
      .map((row, i) => ({ ...row, pos: i + 1 }));
  }
  function isOwned(kind, id) {
    const bucket = bucketFor(kind);
    if (!bucket) return false;
    return bucket.owned.includes(id) || id === defaultIdFor(kind);
  }
  function buy(kind, id) {
    const item = cosmeticCatalog(kind).find(x => x.id === id);
    const bucket = bucketFor(kind);
    if (!item || !bucket) return { ok: false, reason: 'notfound' };
    if (item.rarity === 'starter' || isOwned(kind, id)) return { ok: true, already: true };
    if (state.coins < item.price) return { ok: false, reason: 'coins' };
    state.coins -= item.price;
    bucket.owned.push(id);
    save();
    return { ok: true, item, coins: state.coins };
  }
  function equip(kind, id) {
    const bucket = bucketFor(kind);
    if (!bucket || !isOwned(kind, id)) return false;
    bucket.equipped = id;
    if (kind === 'skins') {
      const item = CHARACTER_SKINS.find(s => s.id === id);
      if (!item) return false;
      if (!state.skins.byChar) state.skins.byChar = {};
      state.skins.byChar[item.characterId] = id;
      state.profile.character = item.characterId;
    }
    if (kind === 'avatars') state.profile.avatar = getCosmetic('avatars', id).emoji || '🐍';
    save();
    return true;
  }
  // Entrega cosméticos sem cobrar (passe, eventos, presentes). Retorna true
  // apenas quando o item é realmente novo no inventário.
  function grant(kind, id) {
    const bucket = bucketFor(kind);
    const item = cosmeticCatalog(kind).find(x => x.id === id);
    if (!bucket || !item) return false;
    if (bucket.owned.includes(id) || id === defaultIdFor(kind)) return false;
    bucket.owned.push(id);
    save();
    return true;
  }
  function equipped(kind) { return getCosmetic(kind, bucketFor(kind).equipped); }
  // Payload para a nuvem: o que não é competitivo também precisa sobreviver
  // à troca de aparelho (moedas, cosméticos e contadores diários).
  function cloudPayload() {
    rollEconomyDay();
    return {
      coins: state.coins,
      xp: prefs.xp || 0,
      level: levelInfo().level,
      tutorialDone: !!prefs.tutorialDone,
      skins: { owned: state.skins.owned.slice(), equipped: state.skins.equipped, byChar: { ...(state.skins.byChar || {}) } },
      bombs: { owned: state.bombs.owned.slice(), equipped: state.bombs.equipped },
      cosmetics: {
        explosions: { owned: state.cosmetics.explosions.owned.slice(), equipped: state.cosmetics.explosions.equipped },
        trails: { owned: state.cosmetics.trails.owned.slice(), equipped: state.cosmetics.trails.equipped },
        avatars: { owned: state.cosmetics.avatars.owned.slice(), equipped: state.cosmetics.avatars.equipped }
      },
      cosmeticRank: cosmeticRarity('skins', state.skins.equipped),
      // FASE 3: maestria por herói e marcos resgatados da trilha de troféus
      // também sobrevivem à troca de aparelho.
      mastery: Object.keys(state.mastery || {}).reduce((acc, k) => {
        const m = state.mastery[k] || {};
        acc[k] = { xp: m.xp || 0, wins: m.wins || 0, matches: m.matches || 0, kills: m.kills || 0 };
        return acc;
      }, {}),
      trophyRoad: { claimed: { ...((state.trophyRoad && state.trophyRoad.claimed) || {}) } },
      economy: {
        botDay: state.economy.botDay, botWins: state.economy.botWins,
        adDay: state.economy.adDay, ads: state.economy.ads,
        chestDay: state.economy.chestDay, chest: state.economy.chest,
        doubleDay: state.economy.doubleDay, double: state.economy.double,
        spinDay: state.economy.spinDay, spin: state.economy.spin,
        eventSlot: state.economy.eventSlot, eventWins: state.economy.eventWins, eventRewarded: state.economy.eventRewarded,
        eventFirst: !!state.economy.eventFirst,
        goldSlot: state.economy.goldSlot, goldCoins: state.economy.goldCoins
      }
    };
  }
  function canWatchAd(type) {
    if (!ADS_ENABLED) return { ok: false, reason: 'disabled', left: 0 };
    rollEconomyDay();
    const e = state.economy;
    if (e.ads >= AD_DAILY_CAP) return { ok: false, reason: 'daily', left: 0 };
    const cap = AD_TYPE_LIMITS[type] || 0;
    if (!cap) return { ok: false, reason: 'type', left: 0 };
    const used = Number(e[type]) || 0;
    return { ok: used < cap, reason: used < cap ? '' : 'limit', left: Math.max(0, cap - used) };
  }
  function registerAd(type) {
    if (!ADS_ENABLED) return { ads: 0, used: 0, left: 0 };
    rollEconomyDay();
    const e = state.economy;
    e.ads++;
    e[type] = (Number(e[type]) || 0) + 1;
    save();
    return { ads: e.ads, used: e[type], left: Math.max(0, (AD_TYPE_LIMITS[type] || 0) - e[type]) };
  }
  function adStatus(type) {
    if (!ADS_ENABLED) return { ok: false, reason: 'disabled', left: 0, dailyLeft: 0 };
    const check = canWatchAd(type);
    return { ...check, dailyLeft: Math.max(0, AD_DAILY_CAP - state.economy.ads) };
  }
  function registerEventWin() {
    const slot = currentSlotId();
    const e = state.economy;
    if (e.eventSlot !== slot) { e.eventSlot = slot; e.eventWins = 0; e.eventRewarded = false; e.eventFirst = false; }
    e.eventWins = Math.min(2, e.eventWins + 1);
    let reward = null;
    if (e.eventWins >= 2 && !e.eventRewarded) {
      e.eventRewarded = true;
      state.coins += 35;
      reward = { coins: 35, xp: rotatingEventIndexFor(slot) === 7 ? 50 : 25 };
    } else if (e.eventWins === 1 && !e.eventFirst) {
      // Escalonado: a 1ª vitória do ciclo já rende +10 moedas.
      e.eventFirst = true;
      state.coins += 10;
      reward = { coins: 10, xp: 0, first: true };
    }
    save();
    return reward;
  }
  function eventProgress() {
    const slot = currentSlotId();
    if (state.economy.eventSlot !== slot) return { wins: 0, rewarded: false };
    return { wins: state.economy.eventWins, rewarded: state.economy.eventRewarded };
  }
  function goldCrateReward() {
    const slot = currentSlotId();
    const e = state.economy;
    if (e.goldSlot !== slot) { e.goldSlot = slot; e.goldCoins = 0; }
    if (e.goldCoins >= 15) return 0;
    e.goldCoins += 2;
    state.coins += 2;
    save();
    return 2;
  }
  function goldLeft() {
    if (state.economy.goldSlot !== currentSlotId()) return 15;
    return Math.max(0, 15 - state.economy.goldCoins);
  }
  function claimDaily() {
    const day = today();
    if (state.meta.lastDaily === day) return 0;
    state.meta.lastDaily = day;
    state.coins += 100;
    save();
    return 100;
  }
  function getSchedule(id) { return state.bracket.schedules[id] || null; }
  function nextOccurrence(day, time) {
    const [hh, mm] = String(time || '19:30').split(':').map(Number);
    const nowDate = new Date();
    const target = new Date(nowDate);
    target.setHours(hh || 19, mm || 30, 0, 0);
    let diff = ((Number(day) - nowDate.getDay()) + 7) % 7;
    if (diff === 0 && target.getTime() <= nowDate.getTime()) diff = 7;
    target.setDate(nowDate.getDate() + diff);
    return target.getTime();
  }
  function proposeSchedule(id, day, time) {
    state.bracket.schedules[id] = { day: Number(day), time, ts: nextOccurrence(day, time), accepted: false, proposedAt: Date.now() };
    save();
    return state.bracket.schedules[id];
  }
  function acceptSchedule(id) {
    const sched = state.bracket.schedules[id];
    if (!sched) return null;
    if (!sched.ts || sched.ts <= Date.now()) sched.ts = nextOccurrence(sched.day, sched.time);
    sched.accepted = true;
    save();
    return sched;
  }
  function clearSchedule(id) {
    if (state.bracket && state.bracket.schedules && state.bracket.schedules[id]) {
      delete state.bracket.schedules[id];
      save();
      return true;
    }
    return false;
  }
  function resetBracket() {
    if (!state.bracket) state.bracket = {};
    state.bracket.schedules = {};
    state.bracket.results = {};
    state.bracket.live = {};
    state.champSeeds = null;
    save();
    return true;
  }
  function getPixKey() {
    if (state.profile && state.profile.pix) return state.profile.pix;
    try { return localStorage.getItem('blast-pix-key') || ''; } catch (e) { return ''; }
  }
  function setPixKey(pix) {
    const clean = String(pix || '').trim().slice(0, 140);
    if (!state.profile) state.profile = {};
    state.profile.pix = clean;
    try {
      if (clean) localStorage.setItem('blast-pix-key', clean);
      else localStorage.removeItem('blast-pix-key');
    } catch (e) {}
    save();
    return clean;
  }
  function isLive(id) { return !!state.bracket.live[id]; }
  function setLive(id, on) { if (on) state.bracket.live[id] = true; else delete state.bracket.live[id]; save(); }
  function getBracketResult(id) { return (state.bracket.results && state.bracket.results[id]) || null; }
  // Top 8 congelado do mês: vale a lista do servidor ou, sem servidor, a
  // primeira lista gravada localmente ao abrir a fase de mata-mata.
  function getChampSeeds() {
    if (!state.champSeeds || state.champSeeds.month !== monthKey()) return [];
    return Array.isArray(state.champSeeds.seeds) ? state.champSeeds.seeds.slice() : [];
  }
  function setChampSeeds(names) {
    const list = (Array.isArray(names) ? names : [])
      .map(n => String(n || '').trim().slice(0, 24))
      .filter(Boolean)
      .slice(0, 8);
    state.champSeeds = { month: monthKey(), seeds: list };
    save();
    return list;
  }
  function setBracketResult(id, res) {
    if (!id) return null;
    if (res === 'won' || res === 'lost') state.bracket.results[id] = res;
    else delete state.bracket.results[id];
    save();
    return state.bracket.results[id] || null;
  }
  function countdownText(ts) {
    if (!ts) return '';
    const ms = ts - Date.now();
    if (ms <= 0) return 'AGORA';
    const totalMin = Math.ceil(ms / 60000);
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    return `${m}m`;
  }
  function weekKey(d = new Date()) {
    const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }
  // Chave do campeonato mensal. A Copa continua semanal e usa weekKey.
  function monthKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  const COPA_SIZE = 8;
  function ensureCopa() {
    const wk = weekKey();
    if (!state.copa || state.copa.week !== wk || !Array.isArray(state.copa.field) || state.copa.field.length < COPA_SIZE - 1) {
      // Sem jogadores fictícios: a Copa é formada por jogadores reais da Liga.
      const others = leagueTable().filter(r => !r.me).map(r => r.name).slice(0, COPA_SIZE - 1);
      state.copa = { week: wk, field: others, round: 0, status: 'active', rewardClaimed: false };
      save(false);
    }
    return state.copa;
  }
  function claimCopaReward() {
    const c = ensureCopa();
    if (c.rewardClaimed) return null;
    c.rewardClaimed = true;
    state.coins += 300;
    state.profile.competitive.trophies += 40;
    save();
    return { coins: 300, trophies: 40 };
  }
  // 🏆 Campeão da chave do mês: recompensa in-game única (+1000 💰 +80 🏆),
  // uma vez por mês disputado. O prêmio EM DINHEIRO vive no servidor
  // (Firestore `payouts`, resgatado com a chave Pix); aqui é só o prêmio do
  // jogo — concedido quando o vencedor oficial da final (UID) abre o lobby.
  function claimChampReward(month) {
    const mk = String(month || monthKey());
    if (!state.bracket.champReward || typeof state.bracket.champReward !== 'object') {
      state.bracket.champReward = { month: '', claimed: false };
    }
    const cr = state.bracket.champReward;
    if (cr.month !== mk) { cr.month = mk; cr.claimed = false; }
    if (cr.claimed) return null;
    cr.claimed = true;
    state.coins += 1000;
    state.profile.competitive.trophies += 80;
    save();
    return { coins: 1000, trophies: 80 };
  }

  return {
    get state() { return state; },
    get ready() { return ready; },
    load, save, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // Gancho para Firestore/Realtime DB: substitui o snapshot inteiro.
    hydrate(data) { if (!data || typeof data !== 'object') return state; Object.assign(state, data); sanitize(); save(); return state; },
    addCoins, setProfile, addResult, leagueTable, isOwned, buy, equip, grant, equipped, defaultIdFor, skinForCharacter, activeSkinId, setActiveCharacter, applyRanked,
    validateNick, setLeague, mergeRemoteProfile, cloudPayload,
    trophyRank, ensureCopa, claimCopaReward, claimChampReward, weekKey, monthKey,
    masteryInfo, addMastery, trophyRoadList, trophyRoadClaimable, claimTrophyRoad,
    claimDaily, getSchedule, proposeSchedule, acceptSchedule, clearSchedule, resetBracket, nextOccurrence,
    getPixKey, setPixKey,
    isLive, setLive, countdownText,
    getBracketResult, setBracketResult,
    getChampSeeds, setChampSeeds,
    canWatchAd, registerAd, adStatus, registerEventWin, eventProgress, goldCrateReward, goldLeft,
    rollEconomyDay
  };
})();
window.GameState = GameState;

/* ========================================================================
   5.05 EVENTOS ROTATIVOS DE 3 HORAS
   Relógio compartilhado: todos os jogadores calculam o mesmo slot a partir
   do horário do sistema (Date.now), sem depender de servidor.
   ======================================================================== */
const EVENT_SLOT_MS = 3 * 60 * 60 * 1000;
/* Cor da identidade de cada evento (mesma ordem de ROTATING_EVENTS). */
const EVENT_THEMES = [
  '#f472b6', '#a78bfa', '#fbbf24', '#fb7185', '#f97316', '#38bdf8', '#f43f5e', '#34d399'
];
function eventThemeColor(index) { return EVENT_THEMES[index] || EVENT_THEMES[0]; }
const ROTATING_EVENTS = [
  { id: 'powerups', icon: '🎁', name: 'Chuva de Power-Ups', desc: 'Caixas soltam itens com o dobro de frequência.', nameEn: 'Power-Up Rain', descEn: 'Crates drop items twice as often.' },
  { id: 'turbo', icon: '🚀', name: 'Velocidade Turbo', desc: 'Todo mundo começa na velocidade máxima.', nameEn: 'Turbo Speed', descEn: 'Everyone starts at max speed.' },
  { id: 'gold', icon: '🪙', name: 'Caça ao Ouro', desc: '5 moedas douradas na arena: +2 moedas cada (até 15 por ciclo).', nameEn: 'Gold Hunt', descEn: '5 golden coins in the arena: +2 coins each (max 15 per cycle).' },
  { id: 'shortfuse', icon: '💣', name: 'Pavio Curto', desc: 'As bombas explodem em 1,5s.', nameEn: 'Short Fuse', descEn: 'Bombs explode in 1.5s.' },
  { id: 'maxfire', icon: '🔥', name: 'Fogo Máximo', desc: 'Começa com alcance máximo e 3 bombas.', nameEn: 'Max Firepower', descEn: 'Start with max range and 3 bombs.' },
  { id: 'lightning', icon: '⚡', name: 'Arena Relâmpago', desc: 'A zona começa a fechar aos 30 segundos.', nameEn: 'Lightning Arena', descEn: 'The zone starts closing at 30 seconds.' },
  { id: 'sudden', icon: '❤️', name: 'Morte Súbita 1 HP', desc: 'Apenas 1 coração por partida.', nameEn: 'Sudden Death 1 HP', descEn: 'Only 1 heart per match.' },
  { id: 'pass', icon: '✨', name: 'Hora do Passe', desc: 'Todo XP ganho agora vale 2x.', nameEn: 'Pass Hour', descEn: 'All XP earned now counts 2x.' }
];
/* Relógio do servidor: o cabeçalho Date do /api/health corrige o relógio
   local. A rotação fica igual para todos e imune a mudança de hora do
   aparelho. Sem rede, vale o relógio local (offset 0). */
let serverClockOffset = 0;
function serverNow() { return Date.now() + serverClockOffset; }
function syncServerClock() {
  if (!/^https?:$/.test(location.protocol)) return;
  const t0 = Date.now();
  const clockHost = (window.__BLAST_SERVER__ && typeof window.BLAST_SERVER !== 'undefined' && window.BLAST_SERVER)
    ? window.BLAST_SERVER
    : location.origin;
  fetch(clockHost + '/api/health', { cache: 'no-store' })
    .then(res => {
      const dateHeader = res.headers.get('date');
      if (!dateHeader) return;
      const serverMs = Date.parse(dateHeader);
      if (!serverMs) return;
      const t1 = Date.now();
      const offset = Math.round(serverMs + (t1 - t0) / 2 - t1);
      if (Math.abs(offset) < 12 * 60 * 60 * 1000) serverClockOffset = offset;
    })
    .catch(() => {});
}
syncServerClock();
setInterval(syncServerClock, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncServerClock(); });

function currentSlotId() { return Math.floor(serverNow() / EVENT_SLOT_MS); }
function rotatingEventIndexFor(slot) { return ((slot % ROTATING_EVENTS.length) + ROTATING_EVENTS.length) % ROTATING_EVENTS.length; }
function currentRotatingEvent() {
  const slot = currentSlotId();
  const index = rotatingEventIndexFor(slot);
  return {
    slot, index,
    event: ROTATING_EVENTS[index],
    startAt: slot * EVENT_SLOT_MS,
    endsAt: (slot + 1) * EVENT_SLOT_MS
  };
}
function rotatingEvent() { return currentRotatingEvent().event; }
function eventIs(index) { return currentRotatingEvent().index === index; }
function eventCountdownText(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* Identidade visual do evento dentro da partida: chip no HUD, splash de
   abertura e uma vinheta discreta na cor do evento. */
let eventSplashTimer = 0;
function applyEventHud(index) {
  const chip = document.getElementById('eventHudChip');
  if (!chip) return;
  if (index < 0) { chip.classList.add('hidden'); return; }
  const ev = ROTATING_EVENTS[index];
  const dict = I18N[currentLang] || {};
  const color = eventThemeColor(index);
  const nameEl = document.getElementById('eventHudName');
  if (nameEl) nameEl.textContent = `${(dict.eventHudChip || 'EVENTO')} · ${currentLang === 'en' ? ev.nameEn : ev.name}`;
  chip.style.setProperty('--event-accent', color);
  chip.classList.remove('hidden');
}
function showEventSplash(rot) {
  const el = document.getElementById('eventSplash');
  if (!el || !rot) return;
  const dict = I18N[currentLang] || {};
  const en = currentLang === 'en';
  const setText = (id, text) => { const node = document.getElementById(id); if (node) node.textContent = text; };
  const color = eventThemeColor(rot.index);
  el.style.setProperty('--event-accent', color);
  setText('eventSplashIcon', rot.event.icon);
  setText('eventSplashName', en ? rot.event.nameEn : rot.event.name);
  setText('eventSplashDesc', en ? rot.event.descEn : rot.event.desc);
  setText('eventSplashBadge', dict.eventSplashBadge || 'EVENTO ATIVO');
  setText('eventSplashTag', dict.eventSplashTag || '3H • Fora da Liga');
  el.classList.remove('hidden');
  const card = document.getElementById('eventSplashCard');
  if (card && card.animate) {
    card.animate([
      { transform: 'scale(.82) translateY(14px)', opacity: 0 },
      { transform: 'scale(1.04) translateY(0)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1)', opacity: 1 }
    ], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1.2)' });
  }
  clearTimeout(eventSplashTimer);
  eventSplashTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}
function drawEventTint() {
  if (!match.eventMode || !match.running || match.ended || match.demoMode) return;
  const color = eventThemeColor(match.eventIndex);
  const grad = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.34, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.78);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, hexToRgba(color, 0.11));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewW, viewH);
}
function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return `rgba(148,163,184,${alpha})`;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* ========================================================================
   5.06 ANÚNCIOS PREMIADOS (AdManager)
   No navegador o vídeo é simulado por 3s (TEST_MODE). No Android o mesmo
   fluxo usa o plugin @capacitor-community/admob quando instalado.
   ======================================================================== */
window.AdManager = (() => {
  let busy = false;
  const TYPE_LABEL = {
    chest: { pt: 'Baú patrocinado', en: 'Sponsored chest' },
    double: { pt: 'Dobrar recompensa', en: 'Double reward' },
    spin: { pt: 'Giro da sorte', en: 'Lucky spin' }
  };
  function textOf(key) {
    const dict = I18N[currentLang] || {};
    return dict[key] || '';
  }
  function showOverlay(type, seconds, done) {
    const overlay = document.getElementById('adOverlay');
    const label = document.getElementById('adOverlayLabel');
    const timer = document.getElementById('adOverlayTimer');
    const progress = document.getElementById('adOverlayBar');
    if (label) label.textContent = `${(TYPE_LABEL[type] || TYPE_LABEL.chest)[currentLang] || TYPE_LABEL[type].pt} — ${textOf('adSimulating') || 'Simulando Anúncio Premiado...'}`;
    if (overlay) overlay.classList.remove('hidden');
    let left = seconds;
    const paint = () => {
      if (timer) timer.textContent = `${left}s`;
      if (progress) progress.style.width = `${((seconds - left) / seconds) * 100}%`;
    };
    paint();
    const iv = setInterval(() => {
      left--;
      paint();
      if (left <= 0) {
        clearInterval(iv);
        if (overlay) overlay.classList.add('hidden');
        done();
      }
    }, 1000);
  }
  async function showRewardedAd(type, onRewardSuccess) {
    // 🔇 ADS_DISABLED: responde sucesso imediato sem mostrar nada, para não quebrar fluxos que dependem do callback.
    if (!ADS_ENABLED) {
      try { if (typeof onRewardSuccess === 'function') onRewardSuccess(); } catch (e) {}
      return true;
    }
    if (busy) return false;
    const check = GameState.canWatchAd(type);
    if (!check.ok) {
      showToast(check.reason === 'daily'
        ? (textOf('adDailyCap') || 'Limite diário de anúncios atingido (5/dia).')
        : (textOf('adTypeCap') || 'Você já usou este anúncio hoje.'));
      return false;
    }
    busy = true;
    const finish = () => {
      busy = false;
      GameState.registerAd(type);
      try { if (typeof onRewardSuccess === 'function') onRewardSuccess(); } catch (e) {}
    };
    // Android nativo: o plugin só é usado quando o ID real está configurado.
    const admob = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AdMob;
    if (ADMOB_REWARDED_ID !== 'TEST_MODE' && admob && typeof admob.showRewardVideoAd === 'function') {
      try {
        await admob.showRewardVideoAd({ adId: ADMOB_REWARDED_ID });
        finish();
        return true;
      } catch (err) {
        busy = false;
        showToast(textOf('adUnavailable') || 'Anúncio indisponível agora. Tente de novo mais tarde.');
        return false;
      }
    }
    showOverlay(type, 3, finish);
    return true;
  }
  return {
    showRewardedAd,
    get busy() { return busy; },
    status: (type) => GameState.adStatus(type)
  };
})();

/* Aparência dos duelistas fictícios da liga (também usada nos bots do duelo). */
const PROFILE_DEFS = {
  'Nova': { avatar: '🦊', body: '#f472b6', visor: '#fdf2f8', accent: '#db2777' },
  'Rook': { avatar: '🐼', body: '#60a5fa', visor: '#e0f2fe', accent: '#2563eb' },
  'Vex': { avatar: '🦂', body: '#a78bfa', visor: '#ede9fe', accent: '#7c3aed' },
  'Kilo': { avatar: '🐻', body: '#fb923c', visor: '#ffedd5', accent: '#ea580c' },
  'Juno': { avatar: '🦉', body: '#34d399', visor: '#d1fae5', accent: '#059669' },
  'Axel': { avatar: '🐺', body: '#94a3b8', visor: '#f1f5f9', accent: '#475569' },
  'Mira': { avatar: '🐯', body: '#f87171', visor: '#fee2e2', accent: '#dc2626' },
  'Zed': { avatar: '🦎', body: '#22d3ee', visor: '#cffafe', accent: '#0891b2' },
  'Iris': { avatar: '🦅', body: '#c084fc', visor: '#f3e8ff', accent: '#9333ea' },
  'Onyx': { avatar: '🐍', body: '#4ade80', visor: '#f0fdf4', accent: '#16a34a' }
};
function getProfileDef(name) {
  return PROFILE_DEFS[name] || { avatar: '🐍', body: '#34d399', visor: '#ecfdf5', accent: '#10b981' };
}
function botProfileFor(name) {
  return BOT_PROFILES.find(p => p.name === name) || BOT_PROFILES[(name || 'x').length % BOT_PROFILES.length];
}

/* ---------- Ajustes do jogador ---------- */
// Presets de gráficos: controlam resolução (DPR/escala), partículas, rastros
// e efeitos de brilho. "Baixo" e "Médio" priorizam celulares mais fracos.
const GRAPHICS_PRESETS = {
  low:    { label: 'Baixo', labelEn: 'Low',    dprCap: 1,   scaleCap: 0.75, scaleMin: 0.5,  particles: 0.35, trailCap: 60,  glow: false, ambience: false },
  medium: { label: 'Médio', labelEn: 'Medium', dprCap: 1.3, scaleCap: 0.9,  scaleMin: 0.55, particles: 0.65, trailCap: 120, glow: false, ambience: true },
  high:   { label: 'Alto',  labelEn: 'High',   dprCap: 2,   scaleCap: 1,    scaleMin: 0.6,  particles: 1,    trailCap: 220, glow: true,  ambience: true },
  ultra:  { label: 'Ultra', labelEn: 'Ultra',  dprCap: 2.5, scaleCap: 1,    scaleMin: 0.7,  particles: 1.4,  trailCap: 300, glow: true,  ambience: true }
};
// 📱 Celulares fracos (pouca RAM ou poucos núcleos) já nascem no preset
// "Baixo"; o resto do celular fica no "Médio". Dá pra subir em Ajustes > Tela.
const IS_LOW_END_TOUCH = IS_TOUCH && (
  (Number(navigator.deviceMemory) && Number(navigator.deviceMemory) <= 2) ||
  (Number(navigator.hardwareConcurrency) && Number(navigator.hardwareConcurrency) <= 3)
);
const DEFAULT_SETTINGS = {
  volume: 80, music: 35, vibration: true, shake: true, reduceMotion: false,
  joySize: 112, joyOpacity: 80, deadzone: 22, showFps: false,
  graphics: IS_TOUCH ? (IS_LOW_END_TOUCH ? 'low' : 'medium') : 'high',
  highContrast: false, daltonism: 'none' // none | protanopia | deuteranopia | tritanopia
};
const settings = { ...DEFAULT_SETTINGS };
let QUALITY = GRAPHICS_PRESETS[settings.graphics];

function loadSettings() {
  const stored = prefs.settings && typeof prefs.settings === 'object' ? prefs.settings : null;
  if (stored) {
    Object.keys(DEFAULT_SETTINGS).forEach(k => {
      const v = stored[k];
      if (v !== undefined && v !== null) settings[k] = v;
    });
  }
  // Sem preferência salva, respeita a opção do sistema operacional.
  if (!stored || stored.reduceMotion === undefined) {
    const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    settings.reduceMotion = !!(mq && mq.matches);
  }
  if (!GRAPHICS_PRESETS[settings.graphics]) settings.graphics = IS_TOUCH ? (IS_LOW_END_TOUCH ? 'low' : 'medium') : 'high';
}

function saveSettings() { savePrefs({ settings: { ...settings } }); }

function applySettings() {
  SFX.setVolume(settings.volume / 100);
  MUSIC.setVolume(settings.music / 100);
  const reduce = !!settings.reduceMotion;
  document.documentElement.dataset.reduceMotion = reduce ? '1' : '0';
  // Movimento reduzido também desliga o tremor de câmera (acessibilidade).
  match.shakeEnabled = !!settings.shake && !reduce;
  if (reduce) match.shake = 0;
  const fps = document.getElementById('fpsCounter');
  if (fps) fps.classList.toggle('hidden', !settings.showFps);
  const shakeBtn = document.getElementById('btnShakeHud');
  if (shakeBtn) {
    shakeBtn.style.opacity = match.shakeEnabled ? '1' : '0.45';
    shakeBtn.classList.toggle('border-cyan-500/60', match.shakeEnabled);
    shakeBtn.classList.toggle('border-slate-700/80', !match.shakeEnabled);
  }
  QUALITY = GRAPHICS_PRESETS[settings.graphics] || GRAPHICS_PRESETS.high;
  // 🌈 Acessibilidade: alto contraste e filtros de daltonismo
  const hc = !!settings.highContrast;
  document.documentElement.dataset.accessibility = hc ? 'high-contrast' : '';
  if (settings.daltonism && settings.daltonism !== 'none') {
    document.documentElement.dataset.accessibility = 'daltonism-' + settings.daltonism;
  }
  document.documentElement.dataset.reduceGlow = (reduce || hc) ? '1' : '0';
  if (typeof resize === 'function' && canvas && canvas.width) resize();
}

function syncSettingsUI() {
  const q = id => document.getElementById(id);
  const setVal = (id, text) => { const el = q(id); if (el) el.textContent = text; };
  if (q('setVolume')) { q('setVolume').value = settings.volume; setVal('setVolumeVal', settings.volume + '%'); }
  if (q('setMusic')) { q('setMusic').value = settings.music; setVal('setMusicVal', settings.music + '%'); }
  if (q('setJoyOpacity')) { q('setJoyOpacity').value = settings.joyOpacity; setVal('setJoyOpacityVal', settings.joyOpacity + '%'); }
  if (q('setDeadzone')) { q('setDeadzone').value = settings.deadzone; setVal('setDeadzoneVal', settings.deadzone + '%'); }
  [['setVibration', settings.vibration], ['setShake', settings.shake], ['setFps', settings.showFps], ['setReduceMotion', settings.reduceMotion], ['setHighContrast', settings.highContrast]].forEach(([id, on]) => {
    const el = q(id);
    if (!el) return;
    el.dataset.on = on ? '1' : '0';
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  document.querySelectorAll('#setJoySize button').forEach(b => {
    b.classList.toggle('active', parseInt(b.dataset.size, 10) === settings.joySize);
  });
  const segGfx = q('setGraphics');
  if (segGfx) segGfx.querySelectorAll('button[data-graphics]').forEach(b => {
    b.classList.toggle('active', b.dataset.graphics === settings.graphics);
  });
  const segDalt = q('setDaltonismSeg');
  if (segDalt) segDalt.querySelectorAll('button[data-daltonism]').forEach(b => {
    b.classList.toggle('active', b.dataset.daltonism === settings.daltonism);
  });
}

function openSettings() {
  syncSettingsUI();
  const el = document.getElementById('settingsModal');
  if (el) el.classList.remove('hidden');
}

function closeSettings() {
  const el = document.getElementById('settingsModal');
  if (el) el.classList.add('hidden');
}

function haptic(ms = 30) {
  if (!settings.vibration || !navigator.vibrate) return;
  try { navigator.vibrate(ms); } catch (e) {}
}

function padRumble(duration = 140, strong = 0.5, weak = 0.7, slot = 'p1') {
  if (!settings.vibration || !navigator.getGamepads) return;
  // Vibra no controle que realmente pertence ao jogador (slot p1/p2),
  // em vez de sempre usar o primeiro gamepad conectado.
  const gp = padBySlot(slot);
  if (!gp) return;
  const act = gp.vibrationActuator;
  if (!act) return;
  try {
    if (typeof act.playEffect === 'function') {
      act.playEffect('dual-rumble', { duration, strongMagnitude: strong, weakMagnitude: weak });
    } else if (typeof act.pulse === 'function') {
      act.pulse(Math.max(0.05, Math.min(1, strong)), duration);
    }
  } catch (e) {}
}

function checkAchievements() {
  const newlyUnlocked = [];
  for (const [id, ach] of Object.entries(ACHIEVEMENTS)) {
    if (!prefs.achievements[id] && ach.check(prefs)) {
      prefs.achievements[id] = true;
      newlyUnlocked.push(ach);
    }
  }
  if (newlyUnlocked.length > 0) {
    savePrefs({ achievements: prefs.achievements });
    newlyUnlocked.forEach(ach => showAchievementPopup(ach));
  }
}

function showAchievementPopup(ach) {
  const popup = document.getElementById('achievementPopup');
  if (!popup) return;
  const txt = achievementText(ach);
  document.getElementById('achieveIcon').textContent = ach.icon;
  document.getElementById('achieveTitle').textContent = txt.title;
  document.getElementById('achieveDesc').textContent = txt.desc;
  popup.classList.remove('hidden');
  SFX.playVictory();
  setTimeout(() => popup.classList.add('hidden'), 4000);
}

function renderAchievementsModal() {
  const list = document.getElementById('achievementsList');
  if (!list) return;
  list.innerHTML = '';
  for (const [id, ach] of Object.entries(ACHIEVEMENTS)) {
    const unlocked = !!(prefs.achievements && prefs.achievements[id]);
    const txt = achievementText(ach);
    const item = document.createElement('div');
    item.className = `flex items-center gap-3 p-3 rounded-xl border-2 ${
      unlocked ? 'bg-amber-500/10 border-amber-400/50' : 'bg-slate-800/50 border-slate-700 opacity-60'
    }`;
    item.innerHTML = `
      <div class="text-3xl">${ach.icon}</div>
      <div class="flex-1">
        <div class="font-display font-extrabold text-white text-sm">${txt.title}</div>
        <div class="text-[11px] text-slate-300 mt-0.5">${txt.desc}</div>
      </div>
      ${unlocked ? '<div class="text-emerald-400 text-xl">✓</div>' : '<div class="text-slate-500 text-xl">🔒</div>'}
    `;
    list.appendChild(item);
  }
}

function recordCareer(result) {
  if (!result) return null;
  // Validação de integridade: evita valores impossíveis salvos em localStorage.
  const kills = Math.max(0, Math.min(Number(result.kills || 0) || 0, 999));
  const time = Math.max(0, Math.min(Number(result.time || 0) || 0, 3600));
  const win = !!result.win;
  const draw = !!result.draw;
  savePrefs({
    wins: (prefs.wins || 0) + (win ? 1 : 0),
    kills: (prefs.kills || 0) + kills,
    matches: (prefs.matches || 0) + 1,
    maxKillsInMatch: Math.max(prefs.maxKillsInMatch || 0, kills),
    maxSurvivalTime: Math.max(prefs.maxSurvivalTime || 0, time)
  });
  // A moeda/XP da partida agora vêm da economia rebalanceada, então o
  // resumo é calculado antes para o XP respeitar o limite diário de bots.
  const normalized = { ...result, kills, time, win, draw };
  const summary = GameState.addResult(normalized);
  // FASE 3: maestria do herói usado na partida (XP, nível e moedas de nível).
  if (summary && typeof awardMastery === 'function') summary.mastery = awardMastery(normalized);
  awardMatchProgress(result, summary);
  checkAchievements();
  updateCareerUI();
  return summary;
}

/* =========================================================================
   FASE 3 — MAESTRIA: XP do herói usado na partida.
   Fórmula: +10 por partida, +15 pela vitória (+30 ONLINE), +3 por abate
   (até 15 abates). O tutorial não conta.
   ========================================================================= */
function awardMastery(result) {
  if (!result || result.mode === 'TUTORIAL') return null;
  const charId = (GameState.state.profile && GameState.state.profile.character) || 'kuro';
  const kills = Math.max(0, Math.min(15, Math.floor(Number(result.kills) || 0)));
  const online = isOnlineMode(result.mode);
  const gain = 10 + (result.win ? (online ? 30 : 15) : 0) + kills * 3;
  return GameState.addMastery(charId, gain, { win: !!result.win, kills });
}

function updateCareerUI() {
  renderProfileRank();
  const el = document.getElementById('careerStats');
  if (!el) return;
  const lv = levelInfo();
  el.style.display = 'block';
  const en = currentLang === 'en';
  const xpText = lv.maxed ? (en ? 'MAX LEVEL' : 'NÍVEL MÁXIMO') : `${lv.into}/${lv.need} XP`;
  el.textContent = en
    ? `⭐ Level ${lv.level} · ${xpText}  ·  💰 ${GameState.state.coins}`
    : `⭐ Nível ${lv.level} · ${xpText}  ·  💰 ${GameState.state.coins}`;
  const hudLevel = document.getElementById('hudLevel');
  if (hudLevel) hudLevel.textContent = lv.level;
}

/* ========================================================================
   5.1 PROGRESSÃO — XP, NÍVEL, SKINS, MISSÕES, EVENTOS, TEMPORADA, RANKING
   ======================================================================== */
const MAX_LEVEL = 40;
function xpToNext(level) { return 90 + (level - 1) * 55; }

function levelInfo(totalXp = prefs.xp || 0) {
  let level = 1;
  let rem = Math.max(0, totalXp);
  while (level < MAX_LEVEL && rem >= xpToNext(level)) { rem -= xpToNext(level); level++; }
  const maxed = level >= MAX_LEVEL;
  return { level, into: maxed ? 0 : rem, need: maxed ? 0 : xpToNext(level), total: totalXp, maxed };
}

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daySeed() {
  return dayKey().split('-').reduce((n, part) => (n * 131 + parseInt(part, 10)) % 1000003, 7);
}

/* ---------- Skins ---------- */
const SKINS = [
  { id: 'VIPER', name: 'Viper', body: '#34d399', visor: '#ecfdf5', accent: '#10b981', level: 1, desc: 'O clássico da arena' },
  { id: 'SHADOW', name: 'Sombra', body: '#334155', visor: '#a78bfa', accent: '#6366f1', level: 3, desc: 'Silencioso e letal' },
  { id: 'CRIMSON', name: 'Carmesim', body: '#ef4444', visor: '#fde68a', accent: '#b91c1c', level: 6, desc: 'Puro instinto' },
  { id: 'GLACIER', name: 'Glaciar', body: '#67e8f9', visor: '#f0f9ff', accent: '#0891b2', level: 10, desc: 'Sangue frio' },
  { id: 'GOLD', name: 'Ouro', body: '#fbbf24', visor: '#fff7ed', accent: '#b45309', level: 14, desc: 'Lenda da temporada' },
  { id: 'NEON', name: 'Neon', body: '#e879f9', visor: '#22d3ee', accent: '#a21caf', seasonTier: 4, plus: true, desc: 'Exclusivo do Passe Plus' },
  { id: 'SAKURA', name: 'Sakura', body: '#f9a8d4', visor: '#fff1f2', accent: '#db2777', seasonTier: 8, plus: true, desc: 'Exclusivo do Passe Plus' },
  { id: 'OBSIDIAN', name: 'Obsidiana', body: '#0f172a', visor: '#f43f5e', accent: '#7f1d1d', seasonTier: 12, plus: true, desc: 'Exclusivo do Passe Plus' }
];
function getSkin(id) { return SKINS.find(sk => sk.id === id) || getCharacterSkin(id) || SKINS[0]; }
function skinUnlocked(skin) {
  if (prefs.ownedSkins && prefs.ownedSkins[skin.id]) return true;
  if (skin.level && levelInfo().level >= skin.level) return true;
  return false;
}
function equipSkin(id) {
  const skin = getSkin(id);
  if (!skinUnlocked(skin)) return;
  savePrefs({ skin: skin.id });
  renderSkins();
  refreshDemo();
  showToast(`🎨 Skin ${skin.name} equipada`);
}

/* ---------- Temporada / Passe ---------- */
const SEASON_NAME = 'Temporada 1 · Neon Rift';
const SEASON_PLUS_LEVEL = 8;
// O passe tem progressão própria (XP do passe), separada do nível da conta.
// A XP do passe tem teto diário: a temporada dura semanas, não um dia.
const SEASON_PASS_TIERS_COUNT = 30;
const SEASON_PASS_TIER_COST = 500;
const SEASON_PASS_DAILY_CAP = 800;
const SEASON_PASS_XP_FACTOR = 4;
const PASS_COINS = amount => ({ type: 'coins', amount });
const PASS_ITEM = (kind, id) => ({ type: 'cosmetic', kind, id });
const PASS_LEGACY = id => ({ type: 'legacySkin', id });
const SEASON_PASS_REWARDS = [
  { tier: 1, free: PASS_COINS(60), plus: PASS_COINS(120) },
  { tier: 2, free: PASS_COINS(60), plus: PASS_ITEM('bombs', 'dynamite') },
  { tier: 3, free: PASS_COINS(70), plus: PASS_COINS(140) },
  { tier: 4, free: PASS_ITEM('trails', 'fire'), plus: PASS_LEGACY('NEON') },
  { tier: 5, free: PASS_COINS(80), plus: PASS_COINS(160) },
  { tier: 6, free: PASS_COINS(80), plus: PASS_ITEM('explosions', 'spark') },
  { tier: 7, free: PASS_COINS(90), plus: PASS_COINS(180) },
  { tier: 8, free: PASS_COINS(100), plus: PASS_LEGACY('SAKURA') },
  { tier: 9, free: PASS_ITEM('bombs', 'crystal'), plus: PASS_COINS(220) },
  { tier: 10, free: PASS_COINS(100), plus: PASS_ITEM('explosions', 'boom') },
  { tier: 11, free: PASS_COINS(110), plus: PASS_COINS(240) },
  { tier: 12, free: PASS_COINS(110), plus: PASS_LEGACY('OBSIDIAN') },
  { tier: 13, free: PASS_COINS(120), plus: PASS_ITEM('skins', 'guardian') },
  { tier: 14, free: PASS_ITEM('explosions', 'toxic'), plus: PASS_COINS(300) },
  { tier: 15, free: PASS_COINS(130), plus: PASS_ITEM('trails', 'ice') },
  { tier: 16, free: PASS_COINS(140), plus: PASS_COINS(320) },
  { tier: 17, free: PASS_ITEM('trails', 'leaf'), plus: PASS_ITEM('skins', 'arctic') },
  { tier: 18, free: PASS_COINS(150), plus: PASS_ITEM('skins', 'fusion') },
  { tier: 19, free: PASS_COINS(160), plus: PASS_COINS(380) },
  { tier: 20, free: PASS_ITEM('bombs', 'supernova'), plus: PASS_ITEM('explosions', 'bluefire') },
  { tier: 21, free: PASS_COINS(170), plus: PASS_ITEM('trails', 'comet') },
  { tier: 22, free: PASS_COINS(180), plus: PASS_COINS(420) },
  { tier: 23, free: PASS_ITEM('explosions', 'solar'), plus: PASS_ITEM('avatars', 'wolf') },
  { tier: 24, free: PASS_COINS(200), plus: PASS_ITEM('explosions', 'pulse') },
  { tier: 25, free: PASS_ITEM('trails', 'sonic'), plus: PASS_COINS(500) },
  { tier: 26, free: PASS_COINS(220), plus: PASS_ITEM('skins', 'dragonlord') },
  { tier: 27, free: PASS_COINS(240), plus: PASS_ITEM('avatars', 'dragon') },
  { tier: 28, free: PASS_ITEM('bombs', 'golddragon'), plus: PASS_ITEM('trails', 'phoenix') },
  { tier: 29, free: PASS_COINS(300), plus: PASS_COINS(700) },
  { tier: 30, free: PASS_ITEM('explosions', 'supernova'), plus: PASS_ITEM('skins', 'cosmic') }
];
function seasonState() {
  if (!prefs.season || typeof prefs.season !== 'object') prefs.season = {};
  const s = prefs.season;
  if (!s.claimed || typeof s.claimed !== 'object') s.claimed = {};
  if (!Number.isFinite(s.xp)) s.xp = 0;
  if (!Number.isFinite(s.dayXp)) s.dayXp = 0;
  const day = dayKey();
  if (s.day !== day) { s.day = day; s.dayXp = 0; }
  return s;
}
function seasonLevel() {
  return Math.min(SEASON_PASS_TIERS_COUNT, Math.floor(seasonState().xp / SEASON_PASS_TIER_COST));
}
function seasonInto() { return seasonState().xp % SEASON_PASS_TIER_COST; }
function addSeasonXp(amount) {
  const s = seasonState();
  const left = Math.max(0, SEASON_PASS_DAILY_CAP - s.dayXp);
  const gain = Math.max(0, Math.min(Math.round(amount), left));
  if (!gain) return 0;
  const before = seasonLevel();
  s.dayXp += gain;
  s.xp += gain;
  savePrefs({ season: s });
  if (seasonLevel() > before) {
    showToast(currentLang === 'en'
      ? `🎫 Pass tier ${seasonLevel()} unlocked!`
      : `🎫 Passe: nível ${seasonLevel()} liberado!`);
  }
  return gain;
}
function plusPassUnlocked() { return levelInfo().level >= SEASON_PLUS_LEVEL; }
function seasonClaimed(tier, track) {
  return !!seasonState().claimed[`${tier}-${track}`];
}
function seasonRewardRarity(reward) {
  if (!reward) return '';
  if (reward.type === 'cosmetic') return getCosmetic(reward.kind, reward.id).rarity || '';
  if (reward.type === 'legacySkin') return 'epic';
  return '';
}
function seasonRewardLabel(reward, en) {
  if (reward.type === 'coins') return `💰 ${reward.amount}`;
  if (reward.type === 'legacySkin') return `🎁 ${getSkin(reward.id).name}`;
  return `🎁 ${getCosmetic(reward.kind, reward.id).name}`;
}
function claimSeasonReward(tier, track) {
  const row = SEASON_PASS_REWARDS.find(t => t.tier === tier);
  if (!row) return;
  const en = currentLang === 'en';
  if (seasonLevel() < tier) { showToast(en ? `🔒 Reach pass tier ${tier}` : `🔒 Alcança o nível ${tier} do passe`); return; }
  if (track === 'plus' && !plusPassUnlocked()) { showToast(en ? `🔒 Plus Pass unlocks at account level ${SEASON_PLUS_LEVEL}` : `🔒 Passe Plus libera no nível ${SEASON_PLUS_LEVEL}`); return; }
  const s = seasonState();
  if (s.claimed[`${tier}-${track}`]) return;
  const reward = row[track];
  s.claimed[`${tier}-${track}`] = true;
  if (reward.type === 'coins') {
    GameState.addCoins(reward.amount);
    showToast(`💰 +${reward.amount} ${en ? 'coins' : 'moedas'}`);
  } else if (reward.type === 'cosmetic') {
    const item = getCosmetic(reward.kind, reward.id);
    const isNew = GameState.grant(reward.kind, reward.id);
    const rarity = item.rarity ? ` (${en ? rarityMeta(item.rarity).labelEn : rarityMeta(item.rarity).label})` : '';
    showToast(`🎁 ${item.name}${rarity}${isNew ? '' : (en ? ' — already owned' : ' — já possuída')}`);
  } else if (reward.type === 'legacySkin') {
    prefs.ownedSkins[reward.id] = true;
    showToast(`🎁 Skin ${getSkin(reward.id).name}`);
  }
  savePrefs({ season: s, ownedSkins: prefs.ownedSkins });
  updateCareerUI();
  renderProgress();
  renderSkins();
  if (typeof renderShop === 'function') renderShop();
}

/* ---------- Evento do dia ---------- */
const DAILY_EVENTS = [
  { id: 'xp2', icon: '✨', name: 'Dobro de XP', desc: 'Todo XP ganho hoje vale 2x.', nameEn: 'Double XP', descEn: 'All XP earned today counts 2x.', mods: { xp: 2 } },
  { id: 'stormslow', icon: '🐢', name: 'Zona Calma', desc: 'A zona fecha 25% mais devagar.', nameEn: 'Calm Zone', descEn: 'The zone closes 25% slower.', mods: { storm: 1.25 } },
  { id: 'bombs', icon: '💣', name: 'Festa de Bombas', desc: 'Comece cada partida com 2 bombas.', nameEn: 'Bomb Party', descEn: 'Start every match with 2 bombs.', mods: { bombs: 2 } },
  { id: 'loot', icon: '🎁', name: 'Caixa Premiada', desc: 'Caixas soltam itens com o dobro de frequência.', nameEn: 'Prize Crate', descEn: 'Crates drop items twice as often.', mods: { loot: 2 } }
];
function eventText(ev) {
  const en = currentLang === 'en';
  return { name: (en && ev.nameEn) || ev.name, desc: (en && ev.descEn) || ev.desc };
}
function dailyEvent() {
  const day = dayKey();
  if (prefs.eventDay !== day || !DAILY_EVENTS.some(e => e.id === prefs.eventId)) {
    prefs.eventDay = day;
    prefs.eventId = DAILY_EVENTS[daySeed() % DAILY_EVENTS.length].id;
    savePrefs({});
  }
  return DAILY_EVENTS.find(e => e.id === prefs.eventId) || DAILY_EVENTS[0];
}

/* ---------- XP ---------- */
function addXp(raw, source = 'Partida', opts = {}) {
  const ev = dailyEvent();
  const rot = rotatingEvent();
  const mult = ev && ev.mods.xp ? ev.mods.xp : 1;
  // Hora do Passe dobra o XP; recompensas fixas do evento usam opts.raw
  // para entregar exatamente o valor prometido.
  const eventMult = rot && rot.id === 'pass' ? 2 : 1;
  const amount = Math.max(1, Math.round(raw * (opts.raw ? 1 : mult * eventMult)));
  const before = levelInfo();
  prefs.xp = (prefs.xp || 0) + amount;
  savePrefs({});
  const after = levelInfo();
  // Recompensas do próprio passe não alimentam a XP do passe (sem bola de neve).
  if (source !== 'Passe') addSeasonXp(amount * SEASON_PASS_XP_FACTOR);
  if (after.level > before.level) {
    showToast(`🎉 Nível ${after.level}! Novas recompensas liberadas`);
    if (after.level >= SEASON_PLUS_LEVEL && before.level < SEASON_PLUS_LEVEL) {
      setTimeout(() => showToast('🎫 Passe Plus liberado! Resgate no Passe de Temporada'), 1800);
    }
  }
  updateCareerUI();
  if (lobbyTab === 'progress' || lobbyTab === 'hero') renderProgress();
  renderSkins();
  return amount;
}

/* ---------- Missões diárias ---------- */
const MISSION_POOL = [
  { id: 'win1', icon: '🏆', desc: 'Vença 1 partida', descEn: 'Win 1 match', target: 1, metric: 'wins', xp: 140 },
  { id: 'kills5', icon: '💀', desc: 'Elimine 5 rivais', descEn: 'Take down 5 rivals', target: 5, metric: 'kills', xp: 120 },
  { id: 'matches3', icon: '🎮', desc: 'Jogue 3 partidas', descEn: 'Play 3 matches', target: 3, metric: 'matches', xp: 90 },
  { id: 'top3', icon: '🥉', desc: 'Termine no Top 3 em 2 partidas', descEn: 'Finish Top 3 in 2 matches', target: 2, metric: 'top3', xp: 120 },
  { id: 'crates15', icon: '📦', desc: 'Quebre 15 caixas', descEn: 'Break 15 crates', target: 15, metric: 'crates', xp: 100 },
  { id: 'survive90', icon: '⏱️', desc: 'Sobreviva 90s em uma partida', descEn: 'Survive 90s in one match', target: 1, metric: 'survive90', xp: 100 },
  { id: 'tactical5', icon: '🌀', desc: 'Use 5 bombas táticas', descEn: 'Use 5 tactical bombs', target: 5, metric: 'tactical', xp: 90 }
];
function missionText(def) {
  return (currentLang === 'en' && def.descEn) || def.desc;
}
function rollMissions() {
  const day = dayKey();
  if (prefs.missions.day === day && prefs.missions.list.length === 3) return;
  const pool = MISSION_POOL.slice();
  const seed = daySeed();
  const picked = [];
  for (let i = 0; i < 3; i++) {
    const idx = (seed + i * 37 + i * i * 11) % pool.length;
    picked.push({ id: pool[idx].id, progress: 0, done: false });
    pool.splice(idx, 1);
  }
  prefs.missions = { day, list: picked };
  savePrefs({});
}
function missionDef(id) { return MISSION_POOL.find(m => m.id === id); }
function missionProgress(metric, amount = 1) {
  if (!amount) return;
  rollMissions();
  let changed = false;
  prefs.missions.list.forEach(m => {
    const def = missionDef(m.id);
    if (!def || def.metric !== metric || m.done) return;
    m.progress = Math.min(def.target, (m.progress || 0) + amount);
    if (m.progress >= def.target) {
      m.done = true;
      changed = true;
      showToast(currentLang === 'en'
        ? `${def.icon} Mission complete: +${def.xp} XP`
        : `${def.icon} Missão concluída: +${def.xp} XP`);
      addXp(def.xp, 'Missão');
    }
  });
  if (changed) savePrefs({ missions: prefs.missions });
  if (lobbyTab === 'progress') renderProgress();
}

/* ---------- Ranking local ---------- */
function matchScore(result) {
  const rank = result.win ? 1 : (result.rank || match.humanRank || fighters.length || 12);
  const time = result.time || 0;
  return Math.round((result.win ? 900 : Math.max(0, 320 - rank * 22)) + (result.kills || 0) * 110 + Math.min(120, time * 2));
}
function addRankingEntry(result) {
  if (match.demoMode) return;
  const entry = {
    name: (prefs.name || (I18N[currentLang] || {}).nickFallback || 'JOGADOR'),
    score: matchScore(result),
    kills: result.kills || 0,
    win: !!result.win,
    rank: result.win ? 1 : (match.humanRank || fighters.length),
    total: fighters.length || 12,
    mode: match.mode,
    map: match.mapId,
    time: Math.round(match.elapsedTime || 0),
    ts: Date.now(),
    level: levelInfo().level
  };
  prefs.ranking = [entry, ...(prefs.ranking || [])]
    .sort((a, b) => b.score - a.score || b.ts - a.ts)
    .slice(0, 20);
  savePrefs({ ranking: prefs.ranking });
}

function awardMatchProgress(result, summary) {
  const rank = result.win ? 1 : (match.humanRank || fighters.length);
  const time = result.time || 0;
  // Base do XP segue a economia nova: +2 (vitória contra bots, até 5/dia),
  // +15/+5 (ONLINE) ou o que o resumo da partida calcular. Missões e Passe
  // continuam sendo as grandes fontes de XP.
  const base = summary && Number.isFinite(summary.xp) ? summary.xp : 0;
  const gained = base > 0 ? addXp(base, 'Partida') : 0;
  missionProgress('matches', 1);
  if (result.win) missionProgress('wins', 1);
  if ((result.kills || 0) > 0) missionProgress('kills', result.kills);
  if (rank <= 3) missionProgress('top3', 1);
  if (time >= 90) missionProgress('survive90', 1);
  addRankingEntry(result);
  match.lastXp = gained;
  return gained;
}

function updateEndXpLine() {
  const el = document.getElementById('endXpLine');
  if (!el) return;
  const lv = levelInfo();
  const gained = match.lastXp || 0;
  const en = currentLang === 'en';
  el.textContent = en
    ? (lv.maxed
      ? `⭐ +${gained} XP  ·  Level ${lv.level} (MAX)`
      : `⭐ +${gained} XP  ·  Level ${lv.level} (${lv.into}/${lv.need})`)
    : (lv.maxed
      ? `⭐ +${gained} XP  ·  Nível ${lv.level} (MÁXIMO)`
      : `⭐ +${gained} XP  ·  Nível ${lv.level} (${lv.into}/${lv.need})`);
}

function isCompetitiveEnd() {
  if (spectate.active) return true;
  if (isOnlineMode(match.mode) || match.netRole) return true;
  return match.mode === 'DUEL' && (duel.kind === 'bracket' || duel.kind === 'copa' || duel.kind === 'league');
}

function applyEndButtons(competitive, keepRematch = false) {
  if (UI.btnPlayAgain) {
    UI.btnPlayAgain.style.display = competitive && !keepRematch ? 'none' : '';
    UI.btnPlayAgain.classList.toggle('btn-lobby-secondary', !!competitive && keepRematch);
  }
  const lobbyBtn = document.getElementById('btnBackToMenu');
  if (lobbyBtn) lobbyBtn.classList.toggle('btn-lobby-primary', !!competitive);
}

function updateEndLeagueLine(summary) {
  const el = document.getElementById('endLeagueLine');
  const train = document.getElementById('endTrainingLine');
  if (!summary) {
    if (el) { el.textContent = ''; el.classList.add('hidden'); }
    if (train) { train.textContent = ''; train.classList.add('hidden'); }
    return;
  }
  const dict = I18N[currentLang] || I18N.pt;
  if (!summary.competitive) {
    if (el) { el.textContent = ''; el.classList.add('hidden'); }
    if (train) {
      const coins = summary.coins || 0;
      const xp = summary.xp || 0;
      train.textContent = summary.botCapped
        ? (dict.endTrainingCap || '🚫 Limite de 5 vitórias contra bots por dia — jogue ONLINE para mais recompensas.')
        : (dict.endTraining || '💰 +{c} MOEDAS')
          .replace('{c}', coins);
      train.classList.remove('hidden');
    }
    return;
  }
  if (train) { train.textContent = ''; train.classList.add('hidden'); }
  if (!el) return;
  const rankDelta = (typeof match !== 'undefined' && match && match.rankedResult && match.rankedResult.eligible !== false)
    ? (Number(match.rankedResult.delta) || 0) : 0;
  const pts = (dict.endLeaguePts || '{n} PTS NA LIGA').replace('{n}', (rankDelta > 0 ? '+' : '') + rankDelta);
  const delta = `${summary.delta > 0 ? '+' : ''}${summary.delta} 🏆`;
  const coins = (dict.endMatchCoins || '💰 +{c}').replace('{c}', summary.coins || 0);
  // Só partidas ONLINE mostram pontos da Liga; mata-mata/Copa mostram troféus.
  let text = summary.league ? `${pts} • ${delta} • ${coins}` : `${delta} • ${coins}`;
  if (summary.bonus > 0) text += ` (${dict.endTrophyBonus || 'Bônus de desempenho'}: +${summary.bonus} 🏆)`;
  el.textContent = text;
  el.classList.remove('hidden');
}

/* ---------- UI de progresso ---------- */
let progressTab = 'missions';

function progressTabButtons() {
  document.querySelectorAll('[data-progress-tab]').forEach(btn => {
    const on = btn.dataset.progressTab === progressTab;
    btn.classList.toggle('active', on);
  });
  document.querySelectorAll('[data-progress-body]').forEach(el => {
    const on = el.dataset.progressBody === progressTab;
    el.classList.toggle('hidden', !on);
  });
}

function renderProgress() {
  rollMissions();
  const lv = levelInfo();
  const ev = dailyEvent();
  const en = currentLang === 'en';
  const lvlNum = document.getElementById('levelNum');
  const lvlBadge = document.getElementById('levelBadge');
  const lvlText = document.getElementById('levelXpText');
  const lvlBar = document.getElementById('levelXpBar');
  const seasonName = document.getElementById('seasonName');
  const eventLine = document.getElementById('eventLine');
  const evIcon = document.getElementById('progEventIcon');
  const evName = document.getElementById('progEventName');
  const evDesc = document.getElementById('progEventDesc');
  if (lvlNum) lvlNum.textContent = lv.level;
  if (lvlBadge) lvlBadge.textContent = lv.level;
  if (lvlText) lvlText.textContent = lv.maxed
    ? (en ? `Max level reached · ${lv.total} total XP` : `Nível máximo alcançado · ${lv.total} XP total`)
    : (en
      ? `${lv.into} / ${lv.need} XP to level ${Math.min(MAX_LEVEL, lv.level + 1)}`
      : `${lv.into} / ${lv.need} XP para o nível ${Math.min(MAX_LEVEL, lv.level + 1)}`);
  if (lvlBar) lvlBar.style.width = lv.maxed ? '100%' : `${Math.min(100, Math.round((lv.into / lv.need) * 100))}%`;
  if (seasonName) seasonName.textContent = en ? 'Season 1 · Neon Rift' : SEASON_NAME;
  if (eventLine) eventLine.textContent = plusPassUnlocked()
    ? (en ? '🎫 Plus Pass active' : '🎫 Passe Plus ativo')
    : (en ? `🎫 Plus at level ${SEASON_PLUS_LEVEL}` : `🎫 Plus no nível ${SEASON_PLUS_LEVEL}`);
  const evt = eventText(ev);
  if (evIcon) evIcon.textContent = ev.icon;
  if (evName) evName.textContent = evt.name;
  if (evDesc) evDesc.textContent = evt.desc;

  const missionsEl = document.querySelector('[data-progress-body="missions"]');
  if (missionsEl) {
    missionsEl.innerHTML = prefs.missions.list.map(m => {
      const def = missionDef(m.id);
      if (!def) return '';
      const pct = Math.min(100, Math.round((m.progress / def.target) * 100));
      return `<div class="prog-row${m.done ? ' done' : ''}">
        <span class="prog-row-icon">${def.icon}</span>
        <div class="prog-row-main">
          <div class="prog-row-top"><span>${missionText(def)}</span><span class="prog-row-xp">+${def.xp} XP</span></div>
          <div class="prog-bar"><div class="prog-bar-fill" style="width:${pct}%"></div></div>
          <div class="prog-row-sub">${m.done ? (en ? '✓ Completed' : '✓ Concluída') : `${m.progress} / ${def.target}`}</div>
        </div>
      </div>`;
    }).join('');
  }

  const seasonEl = document.querySelector('[data-progress-body="season"]');
  if (seasonEl) {
    const plusOn = plusPassUnlocked();
    const s = seasonState();
    const passLvl = seasonLevel();
    const into = seasonInto();
    const pct = Math.min(100, Math.round((into / SEASON_PASS_TIER_COST) * 100));
    const head = `<div class="season-head"><div>
      <b>${en ? 'Season 1 · Neon Rift' : SEASON_NAME}</b>
      <span>${en
        ? `Pass tier ${passLvl}/${SEASON_PASS_TIERS_COUNT} · ${into}/${SEASON_PASS_TIER_COST} XP to the next`
        : `Nível ${passLvl}/${SEASON_PASS_TIERS_COUNT} · ${into}/${SEASON_PASS_TIER_COST} XP para o próximo`}</span>
      <span>${en
        ? `Pass XP today: ${s.dayXp}/${SEASON_PASS_DAILY_CAP} (daily cap)`
        : `XP do passe hoje: ${s.dayXp}/${SEASON_PASS_DAILY_CAP} (teto diário)`}</span>
      </div><span class="season-badge${plusOn ? ' on' : ''}">PLUS ${plusOn ? 'ON' : 'OFF'}</span></div>
      <div class="prog-bar season-pass-bar"><div class="prog-bar-fill" style="width:${pct}%"></div></div>`;
    const rows = SEASON_PASS_REWARDS.map(row => {
      const unlocked = passLvl >= row.tier;
      const freeClaimed = seasonClaimed(row.tier, 'free');
      const plusClaimed = seasonClaimed(row.tier, 'plus');
      const rewardChip = (track, reward) => {
        const claimed = track === 'free' ? freeClaimed : plusClaimed;
        const locked = !unlocked || (track === 'plus' && !plusOn);
        const rarity = seasonRewardRarity(reward);
        const legend = rarity === 'mythic' ? ' mythic' : (rarity === 'legendary' ? ' legend' : '');
        const label = seasonRewardLabel(reward, en);
        return `<button type="button" class="season-reward${claimed ? ' claimed' : ''}${locked ? ' locked' : ''}${legend}" data-claim="${row.tier}-${track}" ${claimed ? 'disabled' : ''}>
          <span class="season-track">${track === 'free' ? (en ? 'FREE' : 'GRÁTIS') : 'PLUS'}</span>
          <span class="season-label">${claimed ? (en ? '✓ Claimed' : '✓ Resgatado') : (locked ? '🔒 ' : '') + label}</span>
        </button>`;
      };
      return `<div class="season-tier${unlocked ? ' unlocked' : ''}">
        <div class="season-tier-num">${unlocked ? row.tier : '🔒'}<span>${en ? 'T' : 'N'} ${row.tier}</span></div>
        <div class="season-tier-rewards">${rewardChip('free', row.free)}${rewardChip('plus', row.plus)}</div>
      </div>`;
    }).join('');
    seasonEl.innerHTML = head + rows;
  }

  const rankEl = document.querySelector('[data-progress-body="ranking"]');
  if (rankEl) {
    const list = prefs.ranking || [];
    const summary = `<div class="rank-summary">
      <div><b>${prefs.wins || 0}</b><span>${en ? 'wins' : 'vitórias'}</span></div>
      <div><b>${prefs.kills || 0}</b><span>${en ? 'eliminations' : 'eliminações'}</span></div>
      <div><b>${prefs.matches || 0}</b><span>${en ? 'matches' : 'partidas'}</span></div>
      <div><b>${lv.level}</b><span>${en ? 'level' : 'nível'}</span></div>
    </div>`;
    const rows = list.length
      ? list.map((e, i) => {
          const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
          const mapName = getMap(e.map).name;
          const date = new Date(e.ts).toLocaleDateString(en ? 'en-US' : 'pt-BR', { day: '2-digit', month: '2-digit' });
          return `<div class="rank-row${i < 3 ? ' top' : ''}">
            <span class="rank-pos">${medal}</span>
            <div class="rank-main">
              <div class="rank-name">${escapeHtml(e.name)} <span class="rank-tag">${e.win ? (en ? '👑 WIN' : '👑 VITÓRIA') : `#${e.rank}/${e.total}`}</span></div>
              <div class="rank-sub">${e.mode} · ${mapName} · ${e.kills} ${en ? 'kills' : 'kills'} · ${formatTime(e.time)} · ${date}</div>
            </div>
            <span class="rank-score">${e.score}</span>
          </div>`;
        }).join('')
      : `<p class="rank-empty">${en ? 'Play a match to enter the local ranking.' : 'Jogue uma partida para entrar no ranking local.'}</p>`;
    rankEl.innerHTML = summary + `<div class="rank-list">${rows}</div>`;
  }
  progressTabButtons();
}

function renderSkins() {
  const el = document.getElementById('skinsGrid');
  if (!el) return;
  const en = currentLang === 'en';
  const mine = (typeof getMyCharacterId === 'function') ? getMyCharacterId() : 'kuro';
  // TROCAR HERÓI virou o seletor oficial de personagem (a antiga barra do topo
  // da Loja saiu): cartões com o sprite equipado de cada herói.
  el.innerHTML = CHARACTERS.map(c => {
    const mi = (typeof GameState.masteryInfo === 'function') ? GameState.masteryInfo(c.id) : null;
    const mastery = mi ? `🎖️${mi.level}` : '';
    return `<button type="button" class="hero-pick${c.id === mine ? ' active' : ''}" data-char-pick="${c.id}">
      <span class="hero-pick-preview"><canvas width="72" height="72" data-card-kind="hero" data-card-id="${c.id}"></canvas></span>
      <span class="hero-pick-name">${c.emoji} ${c.name}${mastery ? ` <i class="hero-pick-mastery">${mastery}</i>` : ''}</span>
      <span class="hero-pick-tag">${c.id === mine ? (en ? '✓ Equipped' : '✓ Em uso') : (en ? 'Tap to equip' : 'Toque para equipar')}</span>
    </button>`;
  }).join('');
  if (typeof paintShopCardCanvases === 'function') {
    paintShopCardCanvases();
    setTimeout(paintShopCardCanvases, 200);
  }
}

/* ---------- Toast ---------- */
function showToast(text) {
  const el = document.getElementById('gameToast');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('hidden');
  el.classList.add('toast-in');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.classList.add('hidden');
    el.classList.remove('toast-in');
  }, 2800);
}

function showChatMsg(text, sender) {
  const container = document.getElementById('hudChatMsgs');
  if (!container) return;
  container.classList.remove('hidden');
  const el = document.createElement('div');
  el.className = `px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap animate-pulse ${
    sender === 'me' ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 ml-auto' : 'bg-rose-500/20 border border-rose-500/40 text-rose-300 mr-auto'
  }`;
  el.textContent = text;
  container.appendChild(el);
  clearTimeout(showChatMsg._t);
  showChatMsg._t = setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => { el.remove(); if (container.children.length === 0) container.classList.add('hidden'); }, 300);
  }, 2200);
}

function applyLanguage(lang) {
  currentLang = lang;
  document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
  const dict = I18N[lang];
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.getAttribute('data-i18n');
    if (dict[k]) el.textContent = dict[k];
  });
  const btnPT = document.getElementById('langPT');
  const btnEN = document.getElementById('langEN');
  if (lang === 'pt') {
    btnPT.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950 transition';
    btnEN.className = 'px-2.5 py-1 rounded-lg text-xs font-bold text-slate-300 hover:text-white transition';
  } else {
    btnEN.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950 transition';
    btnPT.className = 'px-2.5 py-1 rounded-lg text-xs font-bold text-slate-300 hover:text-white transition';
  }
  if (tutorial.active) renderTutorialCard();
  const nickPh = dict.nickPlaceholder || (lang === 'en' ? 'Type your nick...' : 'Digite seu nick...');
  ['profileNickInput', 'nickModalInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.placeholder = nickPh;
  });
  if (document.getElementById('leagueTable')) {
    renderLeague(); renderBracket(); renderCopa(); renderProfile();
  }
  if (document.getElementById('levelNum')) renderProgress();
  if (document.getElementById('achievementsList')) renderAchievementsModal();
  if (document.getElementById('skinsGrid')) renderSkins();
  if (typeof refreshLobbyHeader === 'function' && document.getElementById('lobbyTopNick')) refreshLobbyHeader();
  // Botão único de idioma da barra mobile acompanha a troca.
  const lobbyLang = document.getElementById('lobbyLangLabel');
  if (lobbyLang) lobbyLang.textContent = lang === 'en' ? 'EN' : 'PT';
  if (netServer.checked) netServerUI();
  if (window.FirebaseSync && window.FirebaseSync.refreshText) window.FirebaseSync.refreshText();
}

