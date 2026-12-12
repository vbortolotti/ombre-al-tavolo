import {
  initFirestore,
  readSessionContext,
  readLocalRoom,
  saveRoomPatch,
  subscribeRoom,
  nameKey,
  escHtml,
  isRepeatableMission
} from "./ombre-shared.js";

const ROLE_LABELS = {
  assassino: { name: 'Assassino', faction: 'Traditori' },
  sabotatore: { name: 'Sabotatore', faction: 'Traditori' },
  traditore_segreto: { name: 'Traditore Segreto', faction: 'Traditori' },
  investigatore: { name: 'Investigatore', faction: 'Fedeli' },
  guardia: { name: 'Guardia', faction: 'Fedeli' },
  martire: { name: 'Martire', faction: 'Fedeli' },
  mediatore: { name: 'Mediatore', faction: 'Fedeli' },
  ispiratore: { name: 'Ispiratore', faction: 'Fedeli' },
  cacciatore: { name: 'Cacciatore', faction: 'Neutro' }
};

const FACTIONS = ['Fedeli', 'Traditori', 'Neutro'];

const POWER_COSTS = {
  kill: 2,
  sabotage: 1,
  investigator_clue: 1,
  guard_shield: 1,
  martyr_shield: 1,
  martyr_unmask: 2,
  mediator_argue: 1,
  inspirer_give: 1,
  hunter_clue: 1,
  hunter_faction: 5,
  hunter_kill: 3
};

const db = initFirestore();
const session = readSessionContext('Giocatore');

const state = {
  roomCode: session.roomCode,
  playerName: session.playerName,
  syncStatus: db ? 'Cloud Firestore attivo' : 'Locale',
  players: [],
  missionAssignments: {},
  playerPoints: {},
  eliminatedPlayers: [],
  shieldedPlayers: [],
  martyrShieldedPlayers: [],
  sabotagedPlayers: [],
  mediatorBoosted: false,
  nightOpen: false,
  nightCount: 0,
  nightKillTarget: '',
  nightKillCandidates: [],
  tvMode: 'idle',
  tvVideo: '',
  tvRevealTick: 0,
  investigatorNotebook: [],
  hunterNotebook: [],
  selectedTargetName: '',
  selectedRoleGuess: 'assassino',
  selectedFactionGuess: 'Traditori',
  hunterTargets: ['', '', ''],
  hunterRoleGuesses: ['assassino', 'assassino', 'assassino'],
  banner: null
};

function getMyKey() {
  return nameKey(state.playerName);
}

function getMyPlayer() {
  const k = getMyKey();
  return (state.players || []).find((p) => nameKey(p && p.name) === k) || null;
}

function isEliminatedName(name) {
  const k = nameKey(name);
  if (!k) return false;
  if ((state.eliminatedPlayers || []).some((x) => nameKey(x) === k)) return true;
  const p = (state.players || []).find((pl) => nameKey(pl && pl.name) === k);
  return Boolean(p && (p.eliminated === true || p.alive === false || p.status === 'eliminated'));
}

function getMyRoleKey() {
  const p = getMyPlayer();
  return (p && p.assignedRoleKey) ? String(p.assignedRoleKey) : '';
}

function getMyPoints() {
  if (isEliminatedName(state.playerName)) return 0;
  const k = getMyKey();
  return Math.max(0, Number((state.playerPoints && state.playerPoints[k]) || 0));
}

function getAliveTargets(excludeSelf = true) {
  const myK = getMyKey();
  return (state.players || []).filter((p) => {
    if (!p || !p.name || p.isMaster === true || nameKey(p.name) === 'master') return false;
    if (isEliminatedName(p.name)) return false;
    if (excludeSelf && nameKey(p.name) === myK) return false;
    return true;
  });
}

function getAllRosterPlayers(excludeSelf = false) {
  const myK = getMyKey();
  return (state.players || []).filter((p) => {
    if (!p || !p.name || p.isMaster === true || nameKey(p.name) === 'master') return false;
    if (excludeSelf && nameKey(p.name) === myK) return false;
    return true;
  });
}

function consumeSilentSabotageIfAny() {
  const myK = getMyKey();
  const had = (state.sabotagedPlayers || []).some((n) => nameKey(n) === myK);
  if (had) {
    state.sabotagedPlayers = (state.sabotagedPlayers || []).filter((n) => nameKey(n) !== myK);
  }
  return had;
}

async function spendPointsAndSync(cost, extraPatch = {}) {
  const myK = getMyKey();
  const curPts = getMyPoints();
  const c = Number(cost || 0);
  if (curPts < c) {
    state.banner = { text: `Punti insufficienti: servono ${c} pt, ne hai ${curPts}.`, type: 'error' };
    renderAbilities();
    return false;
  }
  state.playerPoints[myK] = Math.max(0, curPts - c);
  const res = await saveRoomPatch(db, state.roomCode, Object.assign({
    playerPoints: state.playerPoints,
    sabotagedPlayers: state.sabotagedPlayers
  }, extraPatch));
  state.syncStatus = res.status;
  return true;
}

function applySnapshot(data) {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.players)) state.players = data.players;
  if (data.missionAssignments && typeof data.missionAssignments === 'object') {
    state.missionAssignments = Object.assign({}, data.missionAssignments);
  }
  if (data.playerPoints && typeof data.playerPoints === 'object') {
    state.playerPoints = Object.assign({}, data.playerPoints);
  }
  if (Array.isArray(data.eliminatedPlayers)) state.eliminatedPlayers = data.eliminatedPlayers.slice();
  if (Array.isArray(data.shieldedPlayers)) state.shieldedPlayers = data.shieldedPlayers.slice();
  if (Array.isArray(data.martyrShieldedPlayers)) state.martyrShieldedPlayers = data.martyrShieldedPlayers.slice();
  if (Array.isArray(data.sabotagedPlayers)) state.sabotagedPlayers = data.sabotagedPlayers.slice();
  if (typeof data.mediatorBoosted === 'boolean') state.mediatorBoosted = data.mediatorBoosted;
  if (typeof data.nightOpen === 'boolean') state.nightOpen = data.nightOpen;
  if (typeof data.nightCount === 'number') state.nightCount = Number(data.nightCount);
  if (typeof data.nightKillTarget === 'string') state.nightKillTarget = data.nightKillTarget;
  if (Array.isArray(data.nightKillCandidates)) state.nightKillCandidates = data.nightKillCandidates.slice();
  if (typeof data.tvMode === 'string') state.tvMode = data.tvMode;
  if (typeof data.tvVideo === 'string') state.tvVideo = data.tvVideo;
  if (typeof data.tvRevealTick === 'number') state.tvRevealTick = Number(data.tvRevealTick);

  const myK = getMyKey();
  if (data.investigatorNotebooks && typeof data.investigatorNotebooks === 'object' && Array.isArray(data.investigatorNotebooks[myK])) {
    state.investigatorNotebook = data.investigatorNotebooks[myK].slice();
  }
  if (data.hunterNotebooks && typeof data.hunterNotebooks === 'object' && Array.isArray(data.hunterNotebooks[myK])) {
    state.hunterNotebook = data.hunterNotebooks[myK].slice();
  }
}

function findTraitorMissionClue() {
  const allLists = Object.values(state.missionAssignments || {});
  for (const list of allLists) {
    if (!Array.isArray(list)) continue;
    for (const m of list) {
      if (!m) continue;
      const f = String(m.faction || '').toLowerCase();
      if (f === 'traditori' || f === 'traitors') {
        const alreadyKnown = (state.investigatorNotebook || []).some((entry) => entry.title === m.title);
        if (!alreadyKnown) {
          return {
            title: m.title || 'Missione Traditore',
            type: m.type || 'Verbale',
            desc: m.desc || '',
            repeatable: isRepeatableMission(m)
          };
        }
      }
    }
  }
  return {
    title: 'Sguardo d’Intesa',
    type: 'Contatto',
    desc: 'Stabilisci un contatto visivo o un cenno d’intesa discreto al tavolo.',
    repeatable: true
  };
}

window.setAbilityTarget = function (val) { state.selectedTargetName = String(val || ''); };
window.setAbilityRoleGuess = function (val) { state.selectedRoleGuess = String(val || 'assassino'); };
window.setAbilityFactionGuess = function (val) { state.selectedFactionGuess = String(val || 'Traditori'); };
window.setHunterSlotTarget = function (idx, val) { state.hunterTargets[Number(idx)] = String(val || ''); };
window.setHunterSlotRole = function (idx, val) { state.hunterRoleGuesses[Number(idx)] = String(val || 'assassino'); };

window.useAssassinKill = async function () {
  const target = state.selectedTargetName;
  if (!target) {
    state.banner = { text: 'Seleziona un bersaglio vivo prima di attivare Uccidi.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.kill);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { sabotagedPlayers: state.sabotagedPlayers, playerPoints: state.playerPoints });
    state.banner = { text: 'Potere attivato: hai speso i punti ma l’azione non ha avuto effetto.', type: 'info' };
    renderAbilities();
    return;
  }

  const hasSecretTraitor = (state.players || []).some((p) => p && !isEliminatedName(p.name) && p.assignedRoleKey === 'traditore_segreto');
  if (hasSecretTraitor) {
    const cands = (state.nightKillCandidates || []).filter((n) => nameKey(n) !== nameKey(target)).slice(0, 1);
    cands.push(target);
    state.nightKillCandidates = cands;
    if (cands.length >= 2) {
      state.nightKillTarget = cands[0];
    }
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      nightKillCandidates: state.nightKillCandidates,
      nightKillTarget: state.nightKillTarget
    });
    state.banner = { text: `Candidato notturno registrato (${cands.join(' / ')}). Il Traditore Segreto deciderà la vittima.`, type: 'success' };
  } else {
    state.nightKillTarget = target;
    state.nightKillCandidates = [target];
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      nightKillTarget: state.nightKillTarget,
      nightKillCandidates: state.nightKillCandidates
    });
    state.banner = { text: `Bersaglio notturno impostato su ${target}.`, type: 'success' };
  }
  renderAbilities();
};

window.useSabotage = async function () {
  const target = state.selectedTargetName;
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore da sabotare.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.sabotage);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { sabotagedPlayers: state.sabotagedPlayers, playerPoints: state.playerPoints });
    state.banner = { text: 'Potere attivato: hai speso i punti ma l’azione non ha avuto effetto.', type: 'info' };
    renderAbilities();
    return;
  }

  const tk = nameKey(target);
  if (!(state.sabotagedPlayers || []).some((n) => nameKey(n) === tk)) {
    state.sabotagedPlayers.push(target);
  }
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    sabotagedPlayers: state.sabotagedPlayers
  });
  state.banner = { text: `Azione Sabota registrata su ${target}.`, type: 'success' };
  renderAbilities();
};

window.useInvestigatorClue = async function () {
  const ok = await spendPointsAndSync(POWER_COSTS.investigator_clue);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { sabotagedPlayers: state.sabotagedPlayers, playerPoints: state.playerPoints });
    state.banner = { text: 'Hai speso 1 pt per Indizio, ma il taccuino non ha rilevato nulla.', type: 'info' };
    renderAbilities();
    return;
  }

  const clue = findTraitorMissionClue();
  state.investigatorNotebook.push(Object.assign({}, clue, { at: Date.now() }));
  const myK = getMyKey();
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    sabotagedPlayers: state.sabotagedPlayers,
    investigatorNotebooks: { [myK]: state.investigatorNotebook }
  });
  state.banner = { text: `Nuovo indizio aggiunto al taccuino: "${clue.title}".`, type: 'success' };
  renderAbilities();
};

window.useGuardShield = async function () {
  const target = state.selectedTargetName;
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore da difendere con lo scudo notturno.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.guard_shield);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { sabotagedPlayers: state.sabotagedPlayers, playerPoints: state.playerPoints });
    state.banner = { text: 'Scudo attivato ma privo di effetto.', type: 'info' };
    renderAbilities();
    return;
  }

  const tk = nameKey(target);
  if (!(state.shieldedPlayers || []).some((n) => nameKey(n) === tk)) {
    state.shieldedPlayers.push(target);
  }
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    shieldedPlayers: state.shieldedPlayers
  });
  state.banner = { text: `Scudo temporaneo assegnato a ${target} per la notte.`, type: 'success' };
  renderAbilities();
};

window.useMartyrShield = async function () {
  const target = state.selectedTargetName;
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore per lo scudo persistente del Martire.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.martyr_shield);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { sabotagedPlayers: state.sabotagedPlayers, playerPoints: state.playerPoints });
    state.banner = { text: 'Scudo del Martire attivato ma privo di effetto.', type: 'info' };
    renderAbilities();
    return;
  }

  const tk = nameKey(target);
  if (!(state.martyrShieldedPlayers || []).some((n) => nameKey(n) === tk)) {
    state.martyrShieldedPlayers.push(target);
  }
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    martyrShieldedPlayers: state.martyrShieldedPlayers
  });
  state.banner = { text: `Scudo persistente del Martire assegnato a ${target}.`, type: 'success' };
  renderAbilities();
};

window.useMartyrUnmask = async function () {
  const target = state.selectedTargetName;
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore da smascherare.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.martyr_unmask);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { sabotagedPlayers: state.sabotagedPlayers, playerPoints: state.playerPoints });
    state.banner = { text: 'Smascheramento attivato ma privo di effetto.', type: 'info' };
    renderAbilities();
    return;
  }

  const found = (state.players || []).find((p) => nameKey(p && p.name) === nameKey(target));
  const rInfo = found && ROLE_LABELS[found.assignedRoleKey] ? ROLE_LABELS[found.assignedRoleKey] : { name: 'Ruolo non assegnato', faction: 'Neutro' };
  state.banner = { text: `${target} ha il ruolo: ${rInfo.name} (${rInfo.faction}).`, type: 'success' };
  renderAbilities();
};

window.useMediatorArgue = async function () {
  const ok = await spendPointsAndSync(POWER_COSTS.mediator_argue);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    state.mediatorBoosted = false;
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      mediatorBoosted: false
    });
    state.banner = { text: 'Argomenta attivato, ma il voto extra non è stato applicato.', type: 'info' };
    renderAbilities();
    return;
  }

  state.mediatorBoosted = true;
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    mediatorBoosted: true
  });
  state.banner = { text: 'Argomenta attivato: il tuo voto al Tavolo Ovale vale +1.', type: 'success' };
  renderAbilities();
};

window.useInspirerTransferPoint = async function () {
  const target = state.selectedTargetName;
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore dal menu a tendina.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.inspirer_give);
  if (!ok) return;

  const targetPlayer = (state.players || []).find((p) => nameKey(p && p.name) === nameKey(target));
  const targetFaction = targetPlayer && ROLE_LABELS[targetPlayer.assignedRoleKey]
    ? ROLE_LABELS[targetPlayer.assignedRoleKey].faction
    : '';
  const isTraitor = targetFaction === 'Traditori';

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers
    });
    state.banner = { text: 'Azione completata: il punto è stato speso.', type: 'info' };
    renderAbilities();
    return;
  }

  if (!isTraitor) {
    const tk = nameKey(target);
    state.playerPoints[tk] = Math.max(0, Number(state.playerPoints[tk] || 0)) + 1;
  }

  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints
  });

  state.banner = { text: 'Azione completata: il punto è stato speso.', type: 'info' };
  renderAbilities();
};

window.useHunterClue = async function () {
  const target = state.selectedTargetName;
  const guessRole = state.selectedRoleGuess;
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore da verificare.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.hunter_clue);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    const entry = {
      targetName: target,
      guessedRole: guessRole,
      correct: false,
      at: Date.now()
    };
    state.hunterNotebook.push(entry);
    const myK = getMyKey();
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      hunterNotebooks: { [myK]: state.hunterNotebook }
    });
    state.banner = { text: `Verifica su ${target}: ESITO SBAGLIATO.`, type: 'info' };
    renderAbilities();
    return;
  }

  const found = (state.players || []).find((p) => nameKey(p && p.name) === nameKey(target));
  const isCorrect = Boolean(found && found.assignedRoleKey === guessRole);
  state.hunterNotebook.push({
    targetName: target,
    guessedRole: guessRole,
    correct: isCorrect,
    at: Date.now()
  });
  const myK = getMyKey();
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    hunterNotebooks: { [myK]: state.hunterNotebook }
  });
  state.banner = {
    text: `Verifica su ${target} per "${(ROLE_LABELS[guessRole] || {}).name || guessRole}": ${isCorrect ? 'CORRETTO ✓' : 'SBAGLIATO ✗'}.`,
    type: isCorrect ? 'success' : 'info'
  };
  renderAbilities();
};

window.useHunterFactionCheck = async function () {
  const target = state.selectedTargetName;
  const factionGuess = state.selectedFactionGuess || 'Traditori';
  if (!target) {
    state.banner = { text: 'Seleziona un giocatore per verificare la fazione.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.hunter_faction);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    state.hunterNotebook.push({
      targetName: target,
      guessedFaction: factionGuess,
      correct: false,
      at: Date.now()
    });
    const myK = getMyKey();
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      hunterNotebooks: { [myK]: state.hunterNotebook }
    });
    state.banner = { text: `Verifica fazione su ${target}: ESITO NEGATIVO.`, type: 'info' };
    renderAbilities();
    return;
  }

  const found = (state.players || []).find((p) => nameKey(p && p.name) === nameKey(target));
  const actualFaction = found && ROLE_LABELS[found.assignedRoleKey] ? ROLE_LABELS[found.assignedRoleKey].faction : '';
  const isCorrect = Boolean(actualFaction && actualFaction === factionGuess);

  state.hunterNotebook.push({
    targetName: target,
    guessedFaction: factionGuess,
    correct: isCorrect,
    at: Date.now()
  });
  const myK = getMyKey();
  await saveRoomPatch(db, state.roomCode, {
    playerPoints: state.playerPoints,
    hunterNotebooks: { [myK]: state.hunterNotebook }
  });
  state.banner = {
    text: `Verifica fazione su ${target} (${factionGuess}): ${isCorrect ? 'CORRETTO ✓' : 'SBAGLIATO ✗'}.`,
    type: isCorrect ? 'success' : 'info'
  };
  renderAbilities();
};

window.executeHunterKill = async function () {
  const targets = state.hunterTargets.map((t) => String(t || '').trim());
  const roles = state.hunterRoleGuesses.map((r) => String(r || '').trim());
  if (targets.some((t) => !t)) {
    state.banner = { text: 'Seleziona tutti e 3 i bersagli per attivare Uccidi.', type: 'error' };
    renderAbilities();
    return;
  }
  const ok = await spendPointsAndSync(POWER_COSTS.hunter_kill);
  if (!ok) return;

  if (consumeSilentSabotageIfAny()) {
    await saveRoomPatch(db, state.roomCode, { playerPoints: state.playerPoints, sabotagedPlayers: state.sabotagedPlayers });
    state.banner = { text: 'Colpo del Cacciatore attivato ma privo di effetto.', type: 'info' };
    renderAbilities();
    return;
  }

  const allThreeCorrect = [0, 1, 2].every((idx) => {
    const found = (state.players || []).find((p) => nameKey(p && p.name) === nameKey(targets[idx]));
    return Boolean(found && found.assignedRoleKey === roles[idx]);
  });

  if (allThreeCorrect) {
    state.tvMode = 'win_solitario';
    state.tvVideo = 'video/vittoria-solitario.mp4';
    state.tvRevealTick = Number(state.tvRevealTick || 0) + 1;
    await saveRoomPatch(db, state.roomCode, {
      playerPoints: state.playerPoints,
      hunterWinner: state.playerName,
      tvMode: state.tvMode,
      tvVideo: state.tvVideo,
      tvRevealTick: state.tvRevealTick
    });
    state.banner = { text: 'VITTORIA SOLITARIA! Hai indovinato tutti e 3 i ruoli e proclamato la vittoria sulla TV.', type: 'success' };
  } else {
    state.banner = { text: 'Colpo del Cacciatore non andato a segno: almeno uno dei 3 ruoli non corrisponde.', type: 'error' };
  }
  renderAbilities();
};

function buildTargetOptions(list, selectedVal) {
  return '<option value="">-- Seleziona giocatore --</option>' + (list || []).map((p) =>
    `<option value="${escHtml(p.name)}"${nameKey(p.name) === nameKey(selectedVal) ? ' selected' : ''}>${escHtml(p.name)}${isEliminatedName(p.name) ? ' (Eliminato)' : ''}</option>`
  ).join('');
}

function buildRoleOptions(selectedRole) {
  return Object.keys(ROLE_LABELS).map((rk) =>
    `<option value="${rk}"${rk === selectedRole ? ' selected' : ''}>${escHtml(ROLE_LABELS[rk].name)}</option>`
  ).join('');
}

function buildFactionOptions(selectedFaction) {
  return FACTIONS.map((f) =>
    `<option value="${escHtml(f)}"${f === selectedFaction ? ' selected' : ''}>${escHtml(f)}</option>`
  ).join('');
}

export function renderAbilities() {
  const container = document.getElementById('abilities-panel');
  if (!container) return;

  const myRoleKey = getMyRoleKey();
  const roleInfo = ROLE_LABELS[myRoleKey] || { name: 'Ruolo non assegnato', faction: 'Neutro' };
  const pts = getMyPoints();
  const eliminated = isEliminatedName(state.playerName);
  const aliveTargets = getAliveTargets(true);
  const allTargets = getAllRosterPlayers(true);

  const bannerHtml = state.banner
    ? `<div class="banner banner-${state.banner.type}" style="margin-bottom:12px;">${escHtml(state.banner.text)}</div>`
    : '';

  if (eliminated) {
    container.innerHTML = `${bannerHtml}<p class="subtext">Sei eliminato: i poteri attivi non sono più disponibili.</p>`;
    return;
  }

  let bodyHtml = '';

  if (myRoleKey === 'assassino') {
    bodyHtml = `
      <div class="grid-2">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Bersaglio notturno</label>
          <select onchange="setAbilityTarget(this.value)">${buildTargetOptions(aliveTargets, state.selectedTargetName)}</select>
        </div>
        <div class="btn-row" style="align-items:flex-end;">
          <button type="button" class="btn-crimson" ${pts < POWER_COSTS.kill ? 'disabled' : ''} onclick="useAssassinKill()">Uccidi (${POWER_COSTS.kill} pt)</button>
        </div>
      </div>
    `;
  } else if (myRoleKey === 'sabotatore' || myRoleKey === 'traditore_segreto') {
    bodyHtml = `
      <div class="grid-2">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Bersaglio da sabotare</label>
          <select onchange="setAbilityTarget(this.value)">${buildTargetOptions(aliveTargets, state.selectedTargetName)}</select>
        </div>
        <div class="btn-row" style="align-items:flex-end;">
          <button type="button" class="btn-crimson" ${pts < POWER_COSTS.sabotage ? 'disabled' : ''} onclick="useSabotage()">Sabota (${POWER_COSTS.sabotage} pt)</button>
        </div>
      </div>
    `;
  } else if (myRoleKey === 'investigatore') {
    const notesHtml = (state.investigatorNotebook || []).length
      ? state.investigatorNotebook.map((n) => `<li><strong>${escHtml(n.title)}</strong> (${escHtml(n.type)}) — ${escHtml(n.desc)}</li>`).join('')
      : '<li class="subtext">Nessun indizio ancora svelato nel taccuino.</li>';
    bodyHtml = `
      <div class="btn-row" style="margin-bottom:12px;">
        <button type="button" class="btn-gold" ${pts < POWER_COSTS.investigator_clue ? 'disabled' : ''} onclick="useInvestigatorClue()">Indizio (${POWER_COSTS.investigator_clue} pt)</button>
      </div>
      <div class="status-box">
        <span class="eyebrow">Taccuino Investigatore</span>
        <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;">${notesHtml}</ul>
      </div>
    `;
  } else if (myRoleKey === 'guardia') {
    bodyHtml = `
      <div class="grid-2">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Giocatore da difendere per la notte</label>
          <select onchange="setAbilityTarget(this.value)">${buildTargetOptions(aliveTargets, state.selectedTargetName)}</select>
        </div>
        <div class="btn-row" style="align-items:flex-end;">
          <button type="button" class="btn-emerald" ${pts < POWER_COSTS.guard_shield ? 'disabled' : ''} onclick="useGuardShield()">Difendi (${POWER_COSTS.guard_shield} pt)</button>
        </div>
      </div>
    `;
  } else if (myRoleKey === 'martire') {
    bodyHtml = `
      <div class="grid-2">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Bersaglio</label>
          <select onchange="setAbilityTarget(this.value)">${buildTargetOptions(aliveTargets, state.selectedTargetName)}</select>
        </div>
        <div class="btn-row" style="align-items:flex-end;">
          <button type="button" class="btn-emerald" ${pts < POWER_COSTS.martyr_shield ? 'disabled' : ''} onclick="useMartyrShield()">Difendi (${POWER_COSTS.martyr_shield} pt)</button>
          <button type="button" class="btn-gold" ${pts < POWER_COSTS.martyr_unmask ? 'disabled' : ''} onclick="useMartyrUnmask()">Smaschera (${POWER_COSTS.martyr_unmask} pt)</button>
        </div>
      </div>
    `;
  } else if (myRoleKey === 'mediatore') {
    bodyHtml = `
      <div class="btn-row">
        <button type="button" class="btn-gold" ${pts < POWER_COSTS.mediator_argue ? 'disabled' : ''} onclick="useMediatorArgue()">Argomenta (${POWER_COSTS.mediator_argue} pt)</button>
        <span class="badge ${state.mediatorBoosted ? 'badge-Fedeli' : 'badge-Muted'}">${state.mediatorBoosted ? 'Voto +1 attivo' : 'Voto standard'}</span>
      </div>
    `;
  } else if (myRoleKey === 'ispiratore') {
    bodyHtml = `
      <div class="grid-2">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Giocatore a cui donare il punto</label>
          <select onchange="setAbilityTarget(this.value)">${buildTargetOptions(aliveTargets, state.selectedTargetName)}</select>
        </div>
        <div class="btn-row" style="align-items:flex-end;">
          <button type="button" class="btn-emerald" ${pts < POWER_COSTS.inspirer_give ? 'disabled' : ''} onclick="useInspirerTransferPoint()">Dona Punto (${POWER_COSTS.inspirer_give} pt)</button>
        </div>
      </div>
      <p class="subtext" style="margin-top:10px;">Se il bersaglio non è un Traditore riceve +1 punto; se è un Traditore il punto va perso. Non potrai vedere l’esito.</p>
    `;
  } else if (myRoleKey === 'cacciatore') {
    const slotsHtml = [0, 1, 2].map((idx) => `
      <div class="grid-2" style="margin-bottom:8px;">
        <select onchange="setHunterSlotTarget(${idx}, this.value)">${buildTargetOptions(allTargets, state.hunterTargets[idx])}</select>
        <select onchange="setHunterSlotRole(${idx}, this.value)">${buildRoleOptions(state.hunterRoleGuesses[idx])}</select>
      </div>
    `).join('');
    const hNotesHtml = (state.hunterNotebook || []).length
      ? state.hunterNotebook.map((n) => {
          const label = n.guessedFaction
            ? `${escHtml(n.targetName)} · Fazione: ${escHtml(n.guessedFaction)}`
            : `${escHtml(n.targetName)} · Ruolo: ${escHtml((ROLE_LABELS[n.guessedRole] || {}).name || n.guessedRole)}`;
          return `<li><strong>${label}</strong> → <strong>${n.correct ? 'CORRETTO' : 'SBAGLIATO'}</strong></li>`;
        }).join('')
      : '<li class="subtext">Nessuna verifica registrata nel taccuino.</li>';

    bodyHtml = `
      <div class="grid-2" style="margin-bottom:14px;">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Giocatore da verificare</label>
          <select onchange="setAbilityTarget(this.value)">${buildTargetOptions(allTargets, state.selectedTargetName)}</select>
        </div>
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Ruolo ipotizzato (1 pt)</label>
          <select onchange="setAbilityRoleGuess(this.value)">${buildRoleOptions(state.selectedRoleGuess)}</select>
        </div>
      </div>
      <div class="grid-2" style="margin-bottom:14px;">
        <div>
          <label class="subtext" style="display:block;margin-bottom:4px;">Fazione ipotizzata (5 pt)</label>
          <select onchange="setAbilityFactionGuess(this.value)">${buildFactionOptions(state.selectedFactionGuess)}</select>
        </div>
        <div class="btn-row" style="align-items:flex-end;">
          <button type="button" class="btn-gold" ${pts < POWER_COSTS.hunter_clue ? 'disabled' : ''} onclick="useHunterClue()">Indizio Ruolo (${POWER_COSTS.hunter_clue} pt)</button>
          <button type="button" class="btn-indigo" ${pts < POWER_COSTS.hunter_faction ? 'disabled' : ''} onclick="useHunterFactionCheck()">Verifica Fazione (${POWER_COSTS.hunter_faction} pt)</button>
        </div>
      </div>
      <div class="status-box" style="margin-bottom:14px;">
        <span class="eyebrow">Colpo Finale del Cacciatore (3 bersagli)</span>
        <div style="margin-top:8px;">${slotsHtml}</div>
        <button type="button" class="btn-crimson" ${pts < POWER_COSTS.hunter_kill ? 'disabled' : ''} onclick="executeHunterKill()">Uccidi (${POWER_COSTS.hunter_kill} pt)</button>
      </div>
      <div class="status-box">
        <span class="eyebrow">Taccuino Cacciatore</span>
        <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;">${hNotesHtml}</ul>
      </div>
    `;
  } else {
    bodyHtml = '<p class="subtext">Nessun potere attivo assegnato al momento.</p>';
  }

  container.innerHTML = `
    ${bannerHtml}
    <div class="header-row" style="margin-bottom:12px;">
      <div>
        <span class="badge badge-${roleInfo.faction}">${escHtml(roleInfo.name)} · ${escHtml(roleInfo.faction)}</span>
      </div>
      <span class="badge badge-Neutro">Punti disponibili: ${pts} pt</span>
    </div>
    ${bodyHtml}
  `;
}

export function initAbilities() {
  const localData = readLocalRoom(state.roomCode);
  if (localData) applySnapshot(localData);
  renderAbilities();

  subscribeRoom(db, state.roomCode, (data) => {
    applySnapshot(data);
    renderAbilities();
  });
}
