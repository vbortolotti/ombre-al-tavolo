import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export var ACCESS_KEY = 'ombre_accesso_tavolo_v1';
export var ROOM_PREFIX = 'ombre_stanza_sync_';

export var OMBRE_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDTTdNc3bTlrCWeYHWH_vYG7u9CpPPQ2Xk",
  authDomain: "ombre-al-tavolo.firebaseapp.com",
  projectId: "ombre-al-tavolo",
  storageBucket: "ombre-al-tavolo.firebasestorage.app",
  messagingSenderId: "97309042699",
  appId: "1:97309042699:web:a457efd353f770f2a0bf0e",
  measurementId: "G-BZ4K22W409"
};

export function initFirestore() {
  try {
    if (!OMBRE_FIREBASE_CONFIG || !OMBRE_FIREBASE_CONFIG.projectId) return null;
    var app = getApps().length ? getApps()[0] : initializeApp(OMBRE_FIREBASE_CONFIG);
    return getFirestore(app);
  } catch (_e) {
    return null;
  }
}

export function getRoomDocRef(db, roomCode) {
  if (!db) return null;
  var clean = String(roomCode || 'TAVOLO1').trim().toUpperCase() || 'TAVOLO1';
  return doc(db, 'stanze', clean);
}

export function nameKeyOf(name) {
  return String(name || '').trim().toLowerCase();
}

export function isPlayerEliminatedInState(state, name) {
  var k = nameKeyOf(name);
  if (!k || !state) return false;
  if ((state.eliminatedPlayers || []).some(function (x) { return nameKeyOf(x) === k; })) return true;
  var p = (state.players || []).find(function (pl) { return nameKeyOf(pl && pl.name) === k; });
  return Boolean(p && (p.eliminated === true || p.alive === false || p.status === 'eliminated'));
}

export function hasTemporaryShield(state, name) {
  var k = nameKeyOf(name);
  if (!k || !state) return false;
  return (state.shieldedPlayers || []).some(function (n) { return nameKeyOf(n) === k; });
}

export function hasMartyrShield(state, name) {
  var k = nameKeyOf(name);
  if (!k || !state) return false;
  return (state.martyrShieldedPlayers || []).some(function (n) { return nameKeyOf(n) === k; });
}

export function clearTemporaryShieldsOnNightEnd(state) {
  if (!state) return;
  state.shieldedPlayers = [];
  state.nightKillTarget = '';
  state.nightKillCandidates = [];
  state.tvKillTarget = '';
}

export function resolveNightOutcomeAndCleanup(state) {
  if (!state) {
    return { victim: '', savedByShield: false, shieldType: '' };
  }

  var candidates = Array.isArray(state.nightKillCandidates) ? state.nightKillCandidates : [];
  var fallbackCandidate = candidates.map(function (c) {
    return String(c || '').trim();
  }).find(function (c) {
    return Boolean(c);
  }) || '';

  var rawVictim = String(state.nightKillTarget || fallbackCandidate || '').trim();
  var matchedPlayer = (state.players || []).find(function (p) {
    return p && nameKeyOf(p.name) === nameKeyOf(rawVictim);
  });
  var victim = matchedPlayer ? String(matchedPlayer.name).trim() : rawVictim;
  var victimKey = nameKeyOf(victim);

  var savedByShield = false;
  var shieldType = '';

  if (victimKey) {
    if (hasTemporaryShield(state, victim)) {
      savedByShield = true;
      shieldType = 'temporaneo';
    } else if (hasMartyrShield(state, victim)) {
      savedByShield = true;
      shieldType = 'persistente';
      state.martyrShieldedPlayers = (state.martyrShieldedPlayers || []).filter(function (n) {
        return nameKeyOf(n) !== victimKey;
      });
    }
  }

  clearTemporaryShieldsOnNightEnd(state);

  return {
    victim: victim,
    savedByShield: savedByShield,
    shieldType: shieldType
  };
}
