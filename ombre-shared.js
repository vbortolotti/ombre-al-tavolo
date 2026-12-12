import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const ACCESS_KEY = 'ombre_accesso_tavolo_v1';
export const ROOM_PREFIX = 'ombre_stanza_sync_';
export const CATALOG_CANDIDATES = [
  'catalogo_missioni_ombre_al_tavolo_2.json',
  'catalogo_missioni_ombre_al_tavolo.json'
];

export const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDTTdNc3bTlrCWeYHWH_vYG7u9CpPPQ2Xk",
  authDomain: "ombre-al-tavolo.firebaseapp.com",
  projectId: "ombre-al-tavolo",
  storageBucket: "ombre-al-tavolo.firebasestorage.app",
  messagingSenderId: "97309042699",
  appId: "1:97309042699:web:a457efd353f770f2a0bf0e",
  measurementId: "G-BZ4K22W409"
};

const MISSION_TEMPLATES_BY_FACTION = {
  Fedeli: [
    ['Chiedi un chiarimento', 'Verbale', 'Fai una domanda diretta su un voto o un sospetto del turno.'],
    ['Difendi una tesi', 'Verbale', 'Argomenta perché un giocatore ti sembra affidabile al tavolo.'],
    ['Osserva le reazioni', 'Contatto', 'Nota chi cambia postura o tono durante una discussione accesa.'],
    ['Richiama ai fatti', 'Verbale', 'Riporta il discorso su un evento accaduto nel turno precedente.'],
    ['Proponi un confronto', 'Verbale', 'Invita due giocatori a chiarire una divergenza davanti a tutti.']
  ],
  Traditori: [
    ['Semina un dubbio', 'Verbale', 'Lancia un sospetto leggero senza accusare apertamente nessuno.'],
    ['Sposta il focus', 'Verbale', 'Reindirizza la discussione lontano da un compagno di fazione.'],
    ['Intesa discreta', 'Contatto', 'Scambia un cenno o uno sguardo concordato senza destare sospetti.'],
    ['Finta apertura', 'Verbale', 'Mostrati d’accordo con un Fedele per guadagnarne la fiducia.'],
    ['Domanda deviante', 'Verbale', 'Poni una domanda che sembra innocua ma sposta l’attenzione.']
  ],
  Neutro: [
    ['Mantieni il centro', 'Risposta', 'Resta equilibrato quando il tavolo si divide in due fazioni.'],
    ['Testa le alleanze', 'Verbale', 'Chiedi a qualcuno di esporsi su chi ritiene più pericoloso.'],
    ['Cambia ritmo', 'Risposta', 'Intervieni con una frase breve quando la discussione si arena.'],
    ['Lettura del tavolo', 'Contatto', 'Osserva chi parla di più e chi resta in silenzio nei momenti chiave.'],
    ['Mossa imprevedibile', 'Risposta', 'Rispondi in modo inaspettato a una battuta rivolta al gruppo.']
  ]
};

export function getFirebaseConfig() {
  if (typeof window !== 'undefined' && window.OMBRE_FIREBASE_CONFIG && window.OMBRE_FIREBASE_CONFIG.projectId) {
    return window.OMBRE_FIREBASE_CONFIG;
  }
  return DEFAULT_FIREBASE_CONFIG;
}

export function initFirestore() {
  try {
    const cfg = getFirebaseConfig();
    if (!cfg || !cfg.projectId) return null;
    const app = getApps().length ? getApps()[0] : initializeApp(cfg);
    return getFirestore(app);
  } catch (_e) {
    return null;
  }
}

export function nameKey(val) {
  return String(val == null ? '' : val).trim().toLowerCase();
}

export function escHtml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidPhotoSrc(val) {
  const s = String(val || '').trim();
  return (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s) ||
    /^https?:\/\//i.test(s) ||
    /^\.?\//.test(s)
  );
}

export function readSessionContext(fallbackPlayer = 'Giocatore') {
  const params = new URLSearchParams(typeof window !== 'undefined' ? (window.location.search || '') : '');
  let stored = {};
  try {
    const raw = localStorage.getItem(ACCESS_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch (_e) {}

  const roomCode = String(
    params.get('room') || params.get('stanza') || stored.roomCode || 'TAVOLO1'
  ).trim().toUpperCase() || 'TAVOLO1';

  const playerName = String(
    params.get('player') || stored.playerName || fallbackPlayer
  ).trim() || fallbackPlayer;

  const isMaster =
    params.get('master') === '1' ||
    String(params.get('role') || '').toLowerCase() === 'master' ||
    String(stored.role || stored.accountType || '').toLowerCase() === 'master' ||
    nameKey(playerName) === 'master';

  return { roomCode, playerName, isMaster, stored };
}

export function readLocalRoom(roomCode) {
  try {
    const raw = localStorage.getItem(ROOM_PREFIX + roomCode);
    return raw ? JSON.parse(raw) : null;
  } catch (_e) {
    return null;
  }
}

export function writeLocalRoom(roomCode, patch) {
  try {
    const cur = readLocalRoom(roomCode) || { roomCode };
    const next = Object.assign({}, cur, patch || {}, {
      roomCode,
      updatedAt: Date.now()
    });
    localStorage.setItem(ROOM_PREFIX + roomCode, JSON.stringify(next));
    return next;
  } catch (_e) {
    return patch || {};
  }
}

export function getRoomDocRef(db, roomCode) {
  if (!db || !roomCode) return null;
  return doc(db, 'stanze', roomCode);
}

export async function saveRoomPatch(db, roomCode, patch) {
  const payload = Object.assign({}, patch || {}, {
    roomCode,
    updatedAt: Date.now()
  });
  writeLocalRoom(roomCode, payload);

  const ref = getRoomDocRef(db, roomCode);
  if (!ref) {
    return { synced: false, status: 'Locale' };
  }
  try {
    await setDoc(ref, payload, { merge: true });
    return { synced: true, status: 'Cloud Firestore attivo' };
  } catch (_e) {
    return { synced: false, status: 'Locale (controlla regole Firestore)' };
  }
}

export function subscribeRoom(db, roomCode, onData) {
  const ref = getRoomDocRef(db, roomCode);
  if (!ref) return () => {};

  getDoc(ref)
    .then((snap) => {
      if (snap.exists() && typeof onData === 'function') {
        onData(snap.data() || {}, 'initial');
      }
    })
    .catch(() => {});

  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists() && typeof onData === 'function') {
        onData(snap.data() || {}, 'snapshot');
      }
    },
    () => {}
  );
}

export function isRepeatableMission(mission) {
  if (!mission || typeof mission !== 'object') return false;
  if (mission.repeatable === true) return true;
  const typeStr = String(mission.type || '').toLowerCase();
  const idStr = String(mission.id || '').toUpperCase();
  return typeStr.includes('ripet') || /^M?R\d+/i.test(idStr);
}

export function normalizeCatalogMission(item, idx = 0) {
  return {
    id: item.id || ('CAT-' + (idx + 1)),
    number: item.number || (idx + 1),
    faction: item.faction || 'Fedeli',
    type: item.type || 'Verbale',
    difficulty: item.difficulty || 'normal',
    repeatable: Boolean(item.repeatable),
    points: Number(item.points || 1),
    title: item.title || item.name || ('Missione ' + (idx + 1)),
    desc: item.desc || item.description || ''
  };
}

export function expandCatalogToFiveHundred(baseList = []) {
  const cleanBase = (Array.isArray(baseList) ? baseList : []).map((item, idx) =>
    normalizeCatalogMission(item, idx)
  );
  const result = cleanBase.slice(0, 500);
  const factions = ['Fedeli', 'Traditori', 'Neutro'];
  const variants = [
    'in apertura di turno',
    'durante il confronto',
    'prima del voto',
    'dopo una replica',
    'con tono calmo',
    'senza alzare la voce',
    'con un esempio concreto',
    'in modo sintetico'
  ];

  let counter = result.length + 1;
  while (result.length < 500) {
    const faction = factions[(counter - 1) % factions.length];
    const tplGroup = MISSION_TEMPLATES_BY_FACTION[faction];
    const tpl = tplGroup[(counter - 1) % tplGroup.length];
    const variant = variants[Math.floor((counter - 1) / tplGroup.length) % variants.length];
    const repeatable = counter % 3 === 0;
    const prefix = faction === 'Fedeli' ? 'FED' : (faction === 'Traditori' ? 'TRD' : 'NEU');

    result.push({
      id: `${prefix}-${String(counter).padStart(3, '0')}`,
      number: counter,
      faction,
      type: tpl[1],
      difficulty: counter % 5 === 0 ? 'hard' : 'normal',
      repeatable,
      points: 1,
      title: `${tpl[0]} (${variant})`,
      desc: `${tpl[2]} Variante #${counter}.`
    });
    counter += 1;
  }

  return result;
}

export async function loadMissionCatalog(fallbackList = []) {
  for (const url of CATALOG_CANDIDATES) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = await res.json();
      const rawList = Array.isArray(json) ? json : (Array.isArray(json?.missions) ? json.missions : []);
      if (rawList.length > 0) {
        return expandCatalogToFiveHundred(rawList);
      }
    } catch (_e) {}
  }
  return expandCatalogToFiveHundred(fallbackList);
}

export function buildCleanRoomState(roomCode, existingPlayers = [], existingSelfies = {}) {
  const cleanPlayers = (Array.isArray(existingPlayers) ? existingPlayers : []).map((p) =>
    Object.assign({}, p, {
      assignedRoleKey: null,
      eliminated: false,
      alive: true,
      status: 'alive'
    })
  );

  return {
    roomCode,
    players: cleanPlayers,
    playerSelfies: existingSelfies && typeof existingSelfies === 'object' ? Object.assign({}, existingSelfies) : {},
    missionAssignments: {},
    playerPoints: {},
    shieldedPlayers: [],
    martyrShieldedPlayers: [],
    sabotagedPlayers: [],
    eliminatedPlayers: [],
    mediatorBoosted: false,
    rolesConfirmed: false,
    nightOpen: false,
    firstNightDone: false,
    nightCount: 0,
    nightKillTarget: '',
    nightKillCandidates: [],
    ovalActive: false,
    ovalRoundCount: 0,
    ovalVotes: {},
    ovalClosing: null,
    tvMode: 'idle',
    tvVideo: '',
    tvKillTarget: '',
    tvExileTarget: '',
    tvVideoPaused: false,
    tvRevealTick: 0,
    revealedVoteIndex: 0,
    nightAlertBanner: '',
    masterChat: [],
    investigatorNotebooks: {},
    hunterNotebooks: {},
    hunterWinner: ''
  };
}
