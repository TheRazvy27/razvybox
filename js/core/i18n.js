/**
 * RazvyBox Localization Engine (EN | RO)
 * SDD-16 §2.1 (REQ-I18N-001..002)
 */

export const LANG_STORAGE_KEY = 'razvybox_lang';

const listeners = new Set();

export function getLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ro' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'en';
}

export function setLang(lang) {
  const next = lang === 'ro' ? 'ro' : 'en';
  try {
    localStorage.setItem(LANG_STORAGE_KEY, next);
  } catch {
    // ignore
  }
  for (const fn of listeners) {
    try { fn(next); } catch { /* ignore */ }
  }
  return next;
}

export function toggleLang() {
  return setLang(getLang() === 'ro' ? 'en' : 'ro');
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const DICT = {
  en: {
    hub_subtitle: 'MULTI-GAME COLORED ASCII PLATFORM · LOCAL, LAN & REMOTE · DESKTOP & MOBILE',
    join_bar_title: 'JOIN ANY ROOM BY CODE',
    room_code_ph: 'Room Code (e.g. K7M4P)',
    your_name_ph: 'Your Name',
    btn_join_room: '▶ JOIN ROOM',
    err_enter_code: 'Please enter a 5-character room code.',
    playable_now: 'PLAYABLE NOW ({n} GAMES)',
    coming_soon_hdr: 'COMING SOON TO RAZVYBOX',
    status_playable: 'PLAYABLE',
    status_soon: 'COMING SOON',
    btn_play: '▶ PLAY',
    btn_launch: '▶ LAUNCH {title}',
    btn_close: 'Close',
    modal_overview: 'OVERVIEW',
    modal_how_to_play: 'HOW A TURN WORKS',
    modal_tips: 'QUICK TIPS',
    modal_modes: 'MODES & EXPANSIONS',
    lbl_players: 'Players',
    lbl_duration: 'Duration',
    lbl_complexity: 'Complexity',
    comp_Light: 'Light',
    'comp_Light-Med': 'Light-Med',
    comp_Medium: 'Medium',
    // Common Game / Lobby / Setup labels
    back_hub: '← Back to Gamebox Hub',
    local_game: 'Local Game',
    host_room: 'Host Multiplayer Room',
    leave_room: '← Leave Room',
    copy_invite: 'Copy Invite Link',
    start_match: '▶ START MATCH',
    your_turn: 'YOUR TURN',
    waiting_for: 'Waiting for {name}...',
    skip: 'Skip',
    confirm: 'Confirm',
    connected: 'Connected',
    reconnecting: 'Reconnecting...',
    word_lang_label: 'Word Deck Language / Limba Cuvintelor:',
    word_lang_en: 'English (EN)',
    word_lang_ro: 'Română (RO)',
  },
  ro: {
    hub_subtitle: 'PLATFORMĂ MULTI-JOC ASCII COLOR · LOCAL, LAN & ONLINE · DESKTOP & MOBIL',
    join_bar_title: 'INTRĂ ÎN ORICE CAMERĂ CU COD',
    room_code_ph: 'Cod Cameră (ex. K7M4P)',
    your_name_ph: 'Numele Tău',
    btn_join_room: '▶ INTRĂ ÎN CAMERĂ',
    err_enter_code: 'Te rugăm introdu un cod de cameră de 5 caractere.',
    playable_now: 'JUCABILE ACUM ({n} JOCURI)',
    coming_soon_hdr: 'ÎN CURÂND ÎN RAZVYBOX',
    status_playable: 'JUCABIL',
    status_soon: 'ÎN CURÂND',
    btn_play: '▶ JOACĂ',
    btn_launch: '▶ PORNEȘTE {title}',
    btn_close: 'Închide',
    modal_overview: 'PREZENTARE GENERALĂ',
    modal_how_to_play: 'CUM DECURGE O TURĂ',
    modal_tips: 'SFATURI RAPIDE',
    modal_modes: 'MODURI ȘI EXTENSII',
    lbl_players: 'Jucători',
    lbl_duration: 'Durată',
    lbl_complexity: 'Complexitate',
    comp_Light: 'Ușor',
    'comp_Light-Med': 'Ușor-Mediu',
    comp_Medium: 'Mediu',
    // Common Game / Lobby / Setup labels
    back_hub: '← Înapoi la Hub',
    local_game: 'Joc Local',
    host_room: 'Găzduiește Cameră Multiplayer',
    leave_room: '← Părăsește Camera',
    copy_invite: 'Copiază Link-ul',
    start_match: '▶ ÎNCEPE MECIUL',
    your_turn: 'RÂNDUL TĂU',
    waiting_for: 'Se așteaptă {name}...',
    skip: 'Treci',
    confirm: 'Confirmă',
    connected: 'Conectat',
    reconnecting: 'Reconectare...',
    word_lang_label: 'Limba Cuvintelor / Word Deck Language:',
    word_lang_en: 'English (EN)',
    word_lang_ro: 'Română (RO)',
  },
};

export function t(key, vars = {}, lang = getLang()) {
  const table = DICT[lang] || DICT.en;
  let str = table[key] ?? DICT.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replaceAll(`{${k}}`, String(v));
  }
  return str;
}
