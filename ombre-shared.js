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

export async function loadMissionCatalog(fallbackList = []) {
  for (const url of CATALOG_CANDIDATES) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = await res.json();
      const rawList = Array.isArray(json) ? json : (Array.isArray(json?.missions) ? json.missions : []);
      if (rawList.length > 0) {
        return rawList.map((item, idx) => normalizeCatalogMission(item, idx));
      }
    } catch (_e) {}
  }
  return (Array.isArray(fallbackList) ? fallbackList : []).map((item, idx) => normalizeCatalogMission(item, idx));
}
