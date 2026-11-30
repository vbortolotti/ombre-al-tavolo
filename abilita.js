export var ROLE_INFO = {
  assassino: {
    name: 'Assassino',
    faction: 'Traditori',
    desc: 'Usa "Uccidi" (1 pt) per designare 1 bersaglio (2 se c’è il Traditore Segreto); la morte si risolve durante "La Notte". Se esce, il Sabotatore diventa Assassino.'
  },
  sabotatore: {
    name: 'Sabotatore',
    faction: 'Traditori',
    desc: 'Usa "Sabota" (1 pt per giocatore) per sabotare silenziosamente uno o più giocatori: quando attiveranno il potere lo perderanno senza effetto. Se esce l’Assassino diventa lui Assassino.'
  },
  traditore_segreto: {
    name: 'Traditore Segreto',
    faction: 'Traditori',
    desc: 'Conosce i Traditori (restando nascosto a loro), ha il tasto "Sabota", riceve avviso quando l’Assassino designa i 2 bersagli e sceglie chi deve morire. Se resta l’ultimo Traditore diventa Assassino.'
  },
  investigatore: {
    name: 'Investigatore',
    faction: 'Fedeli',
    desc: 'Usa "Taccuino" per consultare le missioni scoperte e "Indizio" (1 pt) per rivelare nel taccuino una missione dei Traditori.'
  },
  guardia: {
    name: 'Guardia',
    faction: 'Fedeli',
    desc: 'Usa "Difendi" (1 pt per giocatore) per dare uno scudo temporaneo di 1 notte contro l’Assassino.'
  },
  martire: {
    name: 'Martire',
    faction: 'Fedeli',
    desc: 'Non vede le missioni (guadagna punti subendole). Usa "Difendi" (1 pt: scudo persistente nelle notti successive) e "Smaschera" (2 pt: rivela il ruolo di un giocatore).'
  },
  mediatore: {
    name: 'Mediatore',
    faction: 'Fedeli',
    desc: 'Usa "Argomenta" (1 pt) per ottenere +1 voto al Tavolo Ovale. In caso di ballottaggio a pari voti con un altro giocatore, esce l’altro giocatore.'
  },
  cacciatore: {
    name: 'Cacciatore',
    faction: 'Neutro',
    desc: 'Usa "Taccuino" per lo storico verifiche, "Indizio" (1 pt) per testare il ruolo di un giocatore tra quelli presenti in partita, e "Uccidi" per indovinare 3 ruoli.'
  }
};

function nameKey(n) {
  return String(n || '').trim().toLowerCase();
}

export function resetNightAbilitiesState(state) {
  if (!state || typeof state !== 'object') return;
  state.assassinKillOpen = false;
  state.assassinDraftTargets = [];
  state.assassinFeedback = null;
  state.secretTraitorFeedback = null;
  state.nightKillTarget = '';
  state.nightKillCandidates = [];
}

export function isPlayerEliminatedByName(state, name) {
  var k = nameKey(name);
  if (!k) return false;
  if ((state.eliminatedPlayers || []).some(function (x) { return nameKey(x) === k; })) return true;
  var p = (state.players || []).find(function (pl) { return nameKey(pl.name) === k; });
  return Boolean(p && (p.eliminated === true || p.alive === false || p.status === 'eliminated'));
}

export function isAssassinEliminated(state) {
  var assassins = (state.players || []).filter(function (p) { return p && p.assignedRoleKey === 'assassino'; });
  if (!assassins.length) return false;
  return assassins.every(function (a) { return isPlayerEliminatedByName(state, a.name); });
}

export function isLastTraitorAlive(state, playerObj) {
  if (!playerObj || isPlayerEliminatedByName(state, playerObj.name)) return false;
  var aliveTraitors = (state.players || []).filter(function (p) {
    if (!p || !p.name || isPlayerEliminatedByName(state, p.name)) return false;
    var rk = p.assignedRoleKey;
    return rk && ROLE_INFO[rk] && ROLE_INFO[rk].faction === 'Traditori';
  });
  return aliveTraitors.length === 1 && nameKey(aliveTraitors[0].name) === nameKey(playerObj.name);
}

export function getEffectiveRoleKeyForPlayer(state, pObj) {
  if (!pObj || !pObj.assignedRoleKey) return '';
  if (pObj.assignedRoleKey === 'sabotatore' && isAssassinEliminated(state)) return 'assassino';
  if (pObj.assignedRoleKey === 'traditore_segreto' && isLastTraitorAlive(state, pObj)) return 'assassino';
  return pObj.assignedRoleKey;
}

export function hasAliveSecretTraitor(state) {
  return (state.players || []).some(function (p) {
    return p && p.name && !isPlayerEliminatedByName(state, p.name) &&
      p.assignedRoleKey === 'traditore_segreto' &&
      getEffectiveRoleKeyForPlayer(state, p) === 'traditore_segreto';
  });
}

export function consumeSilentSabotageIfAny(state) {
  var myK = nameKey(state.playerName);
  var wasSabotaged = (state.sabotagedPlayers || []).some(function (n) { return nameKey(n) === myK; });
  if (wasSabotaged) {
    state.sabotagedPlayers = (state.sabotagedPlayers || []).filter(function (n) { return nameKey(n) !== myK; });
  }
  return wasSabotaged;
}

export function hunterGuessMatchesPlayer(state, pObj, guessedRoleKey) {
  if (!pObj || !pObj.assignedRoleKey || !guessedRoleKey) return false;
  if (pObj.assignedRoleKey === guessedRoleKey) return true;
  return getEffectiveRoleKeyForPlayer(state, pObj) === guessedRoleKey;
}

export function getActiveGameRoleKeys(state) {
  var seen = {};
  var keys = [];
  (state.players || []).forEach(function (p) {
    if (!p || !p.assignedRoleKey || !ROLE_INFO[p.assignedRoleKey]) return;
    if (!seen[p.assignedRoleKey]) {
      seen[p.assignedRoleKey] = true;
      keys.push(p.assignedRoleKey);
    }
    var eff = getEffectiveRoleKeyForPlayer(state, p);
    if (eff && ROLE_INFO[eff] && !seen[eff]) {
      seen[eff] = true;
      keys.push(eff);
    }
  });
  return keys.length ? keys : Object.keys(ROLE_INFO);
}

export function bindAbilityActions(ctx) {
  var state = ctx.state;
  var render = ctx.render;
  var syncState = ctx.syncState;
  var getMyRoleKey = ctx.getMyRoleKey;
  var isEliminated = ctx.isEliminated;

  window.toggleAssassinKill = function () {
    if (isEliminated() || getMyRoleKey() !== 'assassino') return;
    state.assassinKillOpen = !state.assassinKillOpen;
    state.assassinDraftTargets = [];
    state.assassinFeedback = null;
    render();
  };

  window.selectAssassinTarget = async function (targetName) {
    if (isEliminated() || getMyRoleKey() !== 'assassino') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.assassinFeedback = { ok: false, text: 'Ti serve almeno 1 punto missione per usare Uccidi.' };
      render();
      return;
    }
    if (!targetName || isPlayerEliminatedByName(state, targetName)) return;

    var needsTwo = hasAliveSecretTraitor(state);
    if (needsTwo) {
      var already = state.assassinDraftTargets.some(function (n) { return nameKey(n) === nameKey(targetName); });
      if (already) {
        state.assassinDraftTargets = state.assassinDraftTargets.filter(function (n) { return nameKey(n) !== nameKey(targetName); });
        render();
        return;
      }
      state.assassinDraftTargets.push(targetName);
      if (state.assassinDraftTargets.length < 2) {
        state.assassinFeedback = { ok: true, text: 'Primo bersaglio selezionato: ' + targetName + '. Seleziona un secondo giocatore.' };
        render();
        return;
      }
    } else {
      state.assassinDraftTargets = [targetName];
    }

    state.playerPoints[k] = Math.max(0, pts - 1);
    var sabotaged = consumeSilentSabotageIfAny(state);

    if (!sabotaged) {
      if (needsTwo) {
        state.nightKillCandidates = state.assassinDraftTargets.slice(0, 2);
        state.nightKillTarget = '';
      } else {
        state.nightKillCandidates = [];
        state.nightKillTarget = state.assassinDraftTargets[0];
      }
    }

    var chosenSummary = state.assassinDraftTargets.join(' e ');
    state.assassinKillOpen = false;
    state.assassinDraftTargets = [];
    state.assassinFeedback = {
      ok: true,
      text: needsTwo
        ? ('Bersagli inviati al Traditore Segreto: ' + chosenSummary + ' (-1 punto). Sceglierà lui chi eliminare durante La Notte.')
        : ('Bersaglio designato per La Notte: ' + chosenSummary + ' (-1 punto). L’esito sarà confermato durante La Notte.')
    };

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      nightKillCandidates: state.nightKillCandidates,
      nightKillTarget: state.nightKillTarget
    });
    render();
  };

  window.secretTraitorChooseVictim = async function (victimName) {
    if (isEliminated() || getMyRoleKey() !== 'traditore_segreto') return;
    if (!victimName) return;
    state.nightKillTarget = victimName;
    state.secretTraitorFeedback = {
      ok: true,
      text: 'Hai scelto ' + victimName + ' come vittima per La Notte (salvo scudi).'
    };
    await syncState({ nightKillTarget: state.nightKillTarget });
    render();
  };

  window.toggleSaboteurPanel = function () {
    var rk = getMyRoleKey();
    if (isEliminated() || (rk !== 'sabotatore' && rk !== 'traditore_segreto')) return;
    state.saboteurOpen = !state.saboteurOpen;
    state.saboteurFeedback = null;
    render();
  };

  window.sabotageTargetPlayer = async function (targetName) {
    var rk = getMyRoleKey();
    if (isEliminated() || (rk !== 'sabotatore' && rk !== 'traditore_segreto')) return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.saboteurFeedback = { ok: false, text: 'Non hai più punti missione per sabotare altri giocatori.' };
      render();
      return;
    }
    var targetK = nameKey(targetName);
    if (!targetK || isPlayerEliminatedByName(state, targetName)) return;
    if ((state.sabotagedPlayers || []).some(function (n) { return nameKey(n) === targetK; })) {
      state.saboteurFeedback = { ok: false, text: targetName + ' è già nella lista sabotati.' };
      render();
      return;
    }

    state.playerPoints[k] = Math.max(0, pts - 1);
    var selfSabotaged = consumeSilentSabotageIfAny(state);
    if (!selfSabotaged) {
      state.sabotagedPlayers.push(targetName);
    }

    state.saboteurFeedback = {
      ok: true,
      text: 'Sabotaggio registrato su ' + targetName + ' (-1 punto). Puoi continuare o premere Esci.'
    };

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers
    });
    render();
  };

  window.toggleInvestigatorNotebook = function () {
    if (isEliminated() || getMyRoleKey() !== 'investigatore') return;
    state.investigatorNotebookOpen = !state.investigatorNotebookOpen;
    render();
  };

  window.useInvestigatorClue = async function () {
    if (isEliminated() || getMyRoleKey() !== 'investigatore') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.investigatorFeedback = { ok: false, text: 'Ti serve almeno 1 punto missione per usare Indizio.' };
      render();
      return;
    }

    var traitorMissions = [];
    (state.players || []).forEach(function (p) {
      if (!p || !p.name || !p.assignedRoleKey || !ROLE_INFO[p.assignedRoleKey]) return;
      if (ROLE_INFO[p.assignedRoleKey].faction !== 'Traditori') return;
      var pk = nameKey(p.name);
      var list = Array.isArray(state.missionAssignments[pk]) ? state.missionAssignments[pk] : [];
      list.forEach(function (m) {
        if (m && m.title) {
          traitorMissions.push({
            id: m.id || m.title,
            title: m.title,
            desc: m.desc || ''
          });
        }
      });
    });

    var myNotebook = Array.isArray(state.investigatorNotebooks[k]) ? state.investigatorNotebooks[k].slice() : [];
    var unseen = traitorMissions.filter(function (tm) {
      return !myNotebook.some(function (n) { return n.title === tm.title; });
    });

    if (!unseen.length) {
      state.investigatorFeedback = { ok: false, text: 'Nessuna nuova missione dei Traditori da scoprire al momento.' };
      render();
      return;
    }

    state.playerPoints[k] = Math.max(0, pts - 1);
    var sabotaged = consumeSilentSabotageIfAny(state);

    if (sabotaged) {
      state.investigatorFeedback = { ok: true, text: 'Indizio completato (-1 punto). Controlla il Taccuino.' };
    } else {
      var picked = unseen[Math.floor(Math.random() * unseen.length)];
      myNotebook.push(picked);
      state.investigatorNotebooks[k] = myNotebook;
      state.investigatorNotebookOpen = true;
      state.investigatorFeedback = { ok: true, text: 'Nuova missione dei Traditori aggiunta al Taccuino: "' + picked.title + '" (-1 punto).' };
    }

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      investigatorNotebooks: state.investigatorNotebooks
    });
    render();
  };

  window.toggleGuardPanel = function () {
    if (isEliminated() || getMyRoleKey() !== 'guardia') return;
    state.guardOpen = !state.guardOpen;
    state.guardFeedback = null;
    render();
  };

  window.guardProtectPlayer = async function (targetName) {
    if (isEliminated() || getMyRoleKey() !== 'guardia') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.guardFeedback = { ok: false, text: 'Non hai più punti missione per assegnare altri scudi.' };
      render();
      return;
    }
    var targetK = nameKey(targetName);
    if (!targetK || isPlayerEliminatedByName(state, targetName)) return;
    if ((state.shieldedPlayers || []).some(function (n) { return nameKey(n) === targetK; })) {
      state.guardFeedback = { ok: false, text: targetName + ' ha già lo scudo temporaneo per questa notte.' };
      render();
      return;
    }

    state.playerPoints[k] = Math.max(0, pts - 1);
    var sabotaged = consumeSilentSabotageIfAny(state);
    if (!sabotaged) {
      state.shieldedPlayers.push(targetName);
    }

    state.guardFeedback = {
      ok: true,
      text: 'Scudo temporaneo (1 notte) assegnato a ' + targetName + ' (-1 punto). Seleziona altri giocatori o premi Esci.'
    };

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      shieldedPlayers: state.shieldedPlayers
    });
    render();
  };

  window.toggleMartyrDefend = function () {
    if (isEliminated() || getMyRoleKey() !== 'martire') return;
    state.martyrDefendOpen = !state.martyrDefendOpen;
    state.martyrUnmaskOpen = false;
    state.martyrFeedback = null;
    render();
  };

  window.toggleMartyrUnmask = function () {
    if (isEliminated() || getMyRoleKey() !== 'martire') return;
    state.martyrUnmaskOpen = !state.martyrUnmaskOpen;
    state.martyrDefendOpen = false;
    state.martyrFeedback = null;
    render();
  };

  window.martyrProtectPlayer = async function (targetName) {
    if (isEliminated() || getMyRoleKey() !== 'martire') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.martyrFeedback = { ok: false, text: 'Ti serve almeno 1 punto missione per Difendi.' };
      render();
      return;
    }
    var targetK = nameKey(targetName);
    if (!targetK || isPlayerEliminatedByName(state, targetName)) return;
    if ((state.martyrShieldedPlayers || []).some(function (n) { return nameKey(n) === targetK; })) {
      state.martyrFeedback = { ok: false, text: targetName + ' ha già uno scudo persistente del Martire.' };
      render();
      return;
    }

    state.playerPoints[k] = Math.max(0, pts - 1);
    var sabotaged = consumeSilentSabotageIfAny(state);
    if (!sabotaged) {
      state.martyrShieldedPlayers.push(targetName);
    }

    state.martyrDefendOpen = false;
    state.martyrFeedback = {
      ok: true,
      text: 'Scudo persistente assegnato a ' + targetName + ' (-1 punto).'
    };

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      martyrShieldedPlayers: state.martyrShieldedPlayers
    });
    render();
  };

  window.martyrUnmaskPlayer = async function (targetName) {
    if (isEliminated() || getMyRoleKey() !== 'martire') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 2) {
      state.martyrFeedback = { ok: false, text: 'Ti servono 2 punti missione per usare Smaschera.' };
      render();
      return;
    }
    var targetObj = (state.players || []).find(function (p) { return nameKey(p.name) === nameKey(targetName); });
    if (!targetObj) return;

    state.playerPoints[k] = Math.max(0, pts - 2);
    var sabotaged = consumeSilentSabotageIfAny(state);

    state.martyrUnmaskOpen = false;
    if (sabotaged) {
      state.martyrFeedback = { ok: false, text: 'Smaschera eseguito (-2 punti), ma non è stato possibile rivelare il ruolo.' };
    } else {
      var effRole = getEffectiveRoleKeyForPlayer(state, targetObj);
      var roleName = (effRole && ROLE_INFO[effRole]) ? ROLE_INFO[effRole].name : 'Ruolo non assegnato';
      var myReveals = Array.isArray(state.martyrReveals[k]) ? state.martyrReveals[k].slice() : [];
      myReveals.push({ player: targetObj.name, roleName: roleName });
      state.martyrReveals[k] = myReveals;
      state.martyrFeedback = {
        ok: true,
        text: 'Smascherato! ' + targetObj.name + ' è: ' + roleName + ' (-2 punti).'
      };
    }

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      martyrReveals: state.martyrReveals
    });
    render();
  };

  window.activateMediatorArgue = async function () {
    if (isEliminated() || getMyRoleKey() !== 'mediatore') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.mediatorFeedback = { ok: false, text: 'Ti serve almeno 1 punto missione per usare Argomenta.' };
      render();
      return;
    }
    if (state.mediatorBoosted) {
      state.mediatorFeedback = { ok: false, text: 'Hai già attivato Argomenta (+1 voto) per questa votazione.' };
      render();
      return;
    }

    state.playerPoints[k] = Math.max(0, pts - 1);
    var sabotaged = consumeSilentSabotageIfAny(state);
    if (!sabotaged) {
      state.mediatorBoosted = true;
    }

    state.mediatorFeedback = {
      ok: true,
      text: 'Potere "Argomenta" attivato (-1 punto): il tuo voto al Tavolo Ovale vale +1 per questo turno.'
    };

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      mediatorBoosted: state.mediatorBoosted
    });
    render();
  };

  window.toggleHunterNotebook = function () {
    if (isEliminated() || getMyRoleKey() !== 'cacciatore') return;
    state.hunterNotebookOpen = !state.hunterNotebookOpen;
    render();
  };

  window.toggleHunterInform = function () {
    if (isEliminated() || getMyRoleKey() !== 'cacciatore') return;
    state.hunterInformOpen = !state.hunterInformOpen;
    state.hunterInformLastResult = null;
    render();
  };

  window.pickHunterInformPlayer = function (playerName) {
    if (isEliminated() || getMyRoleKey() !== 'cacciatore') return;
    state.hunterInformTarget = String(playerName || '');
    state.hunterInformRoleChoice = '';
    state.hunterInformLastResult = null;
    render();
  };

  window.chooseHunterInformRole = async function (roleKey) {
    if (isEliminated() || getMyRoleKey() !== 'cacciatore') return;
    var k = nameKey(state.playerName);
    var pts = Number(state.playerPoints[k] || 0);
    if (pts < 1) {
      state.hunterInformLastResult = { ok: false, text: 'Ti serve almeno 1 punto missione per usare Indizio.' };
      render();
      return;
    }
    var targetObj = (state.players || []).find(function (p) { return nameKey(p.name) === nameKey(state.hunterInformTarget); });
    if (!targetObj || !roleKey || !ROLE_INFO[roleKey]) return;

    state.playerPoints[k] = Math.max(0, pts - 1);
    var sabotaged = consumeSilentSabotageIfAny(state);

    var guessedRoleName = ROLE_INFO[roleKey].name;
    var matched = !sabotaged && hunterGuessMatchesPlayer(state, targetObj, roleKey);
    var effRole = getEffectiveRoleKeyForPlayer(state, targetObj);
    var realRoleName = (effRole && ROLE_INFO[effRole]) ? ROLE_INFO[effRole].name : 'Ruolo non assegnato';

    state.hunterInformRoleChoice = roleKey;
    var logList = Array.isArray(state.hunterNotebook[k]) ? state.hunterNotebook[k].slice() : [];
    logList.push({
      player: targetObj.name,
      chosenRole: guessedRoleName,
      correct: matched
    });
    state.hunterNotebook[k] = logList;
    state.hunterNotebookOpen = true;

    if (matched) {
      state.hunterKnownRoles[nameKey(targetObj.name)] = realRoleName;
      state.hunterInformLastResult = { ok: true, text: 'Corretto! ' + targetObj.name + ' è ' + guessedRoleName + ' (salvato nel Taccuino).' };
    } else {
      state.hunterInformLastResult = { ok: false, text: 'Non corretto! ' + targetObj.name + ' non è ' + guessedRoleName + ' (salvato nel Taccuino).' };
    }

    await syncState({
      playerPoints: state.playerPoints,
      sabotagedPlayers: state.sabotagedPlayers,
      hunterKnownRoles: state.hunterKnownRoles,
      hunterNotebook: state.hunterNotebook
    });
    render();
  };

  window.toggleHunterKill = function () {
    if (isEliminated() || getMyRoleKey() !== 'cacciatore') return;
    state.hunterKillOpen = !state.hunterKillOpen;
    state.hunterKillVerdict = null;
    render();
  };

  window.updateHunterKillGuess = function (slotIdx, field, val) {
    if (isEliminated() || !state.hunterKillGuesses[slotIdx]) return;
    state.hunterKillGuesses[slotIdx][field] = String(val || '');
    state.hunterKillVerdict = null;
    render();
  };

  window.executeHunterKill = function () {
    if (isEliminated() || getMyRoleKey() !== 'cacciatore') return;
    var chosen = (state.hunterKillGuesses || []).filter(function (g) { return g && g.player && g.role; });
    if (chosen.length < 3) {
      state.hunterKillVerdict = { ok: false, text: 'Seleziona giocatore e ruolo per tutti e 3 i bersagli.' };
      render();
      return;
    }
    var allCorrect = chosen.every(function (g) {
      var pObj = (state.players || []).find(function (p) { return nameKey(p.name) === nameKey(g.player); });
      return hunterGuessMatchesPlayer(state, pObj, g.role);
    });
    state.hunterKillVerdict = allCorrect
      ? { ok: true, text: 'Colpo riuscito! Tutti e 3 i ruoli indicati sono corretti: il Cacciatore ha vinto!' }
      : { ok: false, text: 'Tentativo fallito: almeno uno dei 3 ruoli non corrisponde.' };
    render();
  };
}

function renderAliveTargetList(state, esc, excludeSelf, alreadyMarkedList, actionFnName, btnLabel, btnClass) {
  var myK = nameKey(state.playerName);
  var targets = (state.players || []).filter(function (p) {
    if (!p || !p.name || isPlayerEliminatedByName(state, p.name)) return false;
    if (excludeSelf && nameKey(p.name) === myK) return false;
    return true;
  });
  if (!targets.length) return '<p class="subtext">Nessun giocatore vivo disponibile.</p>';
  return '<div class="roster-list">' + targets.map(function (p) {
    var safeName = esc(p.name).replace(/'/g, '&#39;');
    var marked = (alreadyMarkedList || []).some(function (n) { return nameKey(n) === nameKey(p.name); });
    return (
      '<div class="roster-row">' +
        '<strong>' + esc(p.name) + '</strong>' +
        '<button type="button" class="' + (marked ? 'btn-emerald' : btnClass) + '" onclick="' + actionFnName + '(&#39;' + safeName + '&#39;)">' +
          (marked ? 'Selezionato ✓' : btnLabel) +
        '</button>' +
      '</div>'
    );
  }).join('') + '</div>';
}

function renderHunterSection(state, esc, pts) {
  var myK = nameKey(state.playerName);
  var allPlayers = (state.players || []).filter(function (p) {
    return p && p.name && nameKey(p.name) !== myK;
  });
  var activeRoleKeys = getActiveGameRoleKeys(state);
  var notebookEntries = Array.isArray(state.hunterNotebook[myK]) ? state.hunterNotebook[myK] : [];

  var notebookPanelHtml = '';
  if (state.hunterNotebookOpen) {
    var nbRows = notebookEntries.length
      ? notebookEntries.map(function (entry, idx) {
          return (
            '<div class="roster-row">' +
              '<div><strong>' + (idx + 1) + '. ' + esc(entry.player) + '</strong> · Ruolo scelto: <strong>' + esc(entry.chosenRole) + '</strong></div>' +
              '<span class="badge ' + (entry.correct ? 'badge-Fedeli' : 'badge-Traditori') + '">' + (entry.correct ? 'Corretto ✓' : 'Sbagliato ✕') + '</span>' +
            '</div>'
          );
        }).join('')
      : '<p class="subtext">Nessuna verifica ancora registrata nel taccuino.</p>';

    notebookPanelHtml =
      '<div class="sub-panel">' +
        '<div class="header-row"><strong>Taccuino del Cacciatore (' + notebookEntries.length + ')</strong><button type="button" class="btn-ghost" onclick="toggleHunterNotebook()">Chiudi</button></div>' +
        '<div class="roster-list">' + nbRows + '</div>' +
      '</div>';
  }

  var informPanelHtml = '';
  if (state.hunterInformOpen) {
    var playerBtns = allPlayers.map(function (p) {
      var sel = nameKey(state.hunterInformTarget) === nameKey(p.name);
      var deadTag = isPlayerEliminatedByName(state, p.name) ? ' (Morto)' : '';
      return '<button type="button" class="' + (sel ? 'btn-gold' : 'btn-ghost') + '" onclick="pickHunterInformPlayer(&#39;' + esc(p.name).replace(/'/g, '&#39;') + '&#39;)">' + esc(p.name) + deadTag + '</button>';
    }).join('');

    var roleButtonsHtml = '';
    if (state.hunterInformTarget) {
      roleButtonsHtml = '<div style="margin-top:6px;"><span class="subtext" style="display:block;margin-bottom:6px;">Scegli uno dei ruoli presenti in partita per <strong>' + esc(state.hunterInformTarget) + '</strong> (1 pt):</span><div class="btn-row">' +
        activeRoleKeys.map(function (rk) {
          var isChosen = state.hunterInformRoleChoice === rk;
          var cls = isChosen && state.hunterInformLastResult
            ? (state.hunterInformLastResult.ok ? 'btn-emerald' : 'btn-crimson')
            : 'btn-ghost';
          return '<button type="button" class="' + cls + '" ' + (pts < 1 ? 'disabled' : '') + ' onclick="chooseHunterInformRole(&#39;' + rk + '&#39;)">' + esc(ROLE_INFO[rk].name) + '</button>';
        }).join('') +
      '</div></div>';
    }

    informPanelHtml =
      '<div class="sub-panel">' +
        '<div class="header-row"><strong>Indizio (1 Pt)</strong><button type="button" class="btn-ghost" onclick="toggleHunterInform()">Esci</button></div>' +
        '<div class="btn-row">' + (playerBtns || '<span class="subtext">Nessun giocatore.</span>') + '</div>' +
        roleButtonsHtml +
        (state.hunterInformLastResult
          ? '<div class="' + (state.hunterInformLastResult.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.hunterInformLastResult.text) + '</div>'
          : '') +
      '</div>';
  }

  var killPanelHtml = '';
  if (state.hunterKillOpen) {
    var boxes = [0, 1, 2].map(function (idx) {
      var g = state.hunterKillGuesses[idx] || { player: '', role: '' };

      var pOpts = '<option value="">-- Giocatore (anche morto) --</option>' + allPlayers.map(function (p) {
        var isSel = nameKey(g.player) === nameKey(p.name);
        var deadTag = isPlayerEliminatedByName(state, p.name) ? ' [Morto]' : '';
        return '<option value="' + esc(p.name) + '"' + (isSel ? ' selected' : '') + '>' + esc(p.name) + deadTag + '</option>';
      }).join('');

      var rOpts = '<option value="">-- Ruolo --</option>' + Object.keys(ROLE_INFO).map(function (rk) {
        var isSel = g.role === rk;
        return '<option value="' + rk + '"' + (isSel ? ' selected' : '') + '>' + esc(ROLE_INFO[rk].name) + '</option>';
      }).join('');

      return (
        '<div class="guess-box">' +
          '<strong>Bersaglio #' + (idx + 1) + '</strong>' +
          '<select onchange="updateHunterKillGuess(' + idx + ', &#39;player&#39;, this.value)">' + pOpts + '</select>' +
          '<select onchange="updateHunterKillGuess(' + idx + ', &#39;role&#39;, this.value)">' + rOpts + '</select>' +
        '</div>'
      );
    }).join('');

    killPanelHtml =
      '<div class="sub-panel">' +
        '<strong>Uccidi (3 ruoli, anche giocatori già morti)</strong>' +
        '<div class="guess-grid">' + boxes + '</div>' +
        '<div class="btn-row"><button type="button" class="btn-crimson" onclick="executeHunterKill()">Conferma Uccidi</button></div>' +
        (state.hunterKillVerdict
          ? '<div class="' + (state.hunterKillVerdict.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.hunterKillVerdict.text) + '</div>'
          : '') +
      '</div>';
  }

  return (
    '<section class="card card-gold">' +
      '<div class="header-row">' +
        '<div><span class="eyebrow">Cacciatore</span><h2>Taccuino, Indizi e Colpo Finale</h2></div>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn-ghost" onclick="toggleHunterNotebook()">Taccuino (' + notebookEntries.length + ')</button>' +
          '<button type="button" class="btn-indigo" ' + (pts < 1 ? 'disabled' : '') + ' onclick="toggleHunterInform()">Indizio (1 Pt)</button>' +
          '<button type="button" class="btn-crimson" onclick="toggleHunterKill()">Uccidi (3 Ruoli)</button>' +
        '</div>' +
      '</div>' +
      notebookPanelHtml +
      informPanelHtml +
      killPanelHtml +
    '</section>'
  );
}

export function renderRoleAbilitySection(ctx) {
  var state = ctx.state;
  var esc = ctx.esc;
  var pts = ctx.pts;
  var rk = ctx.roleKey;
  if (!rk) return '';
  var myK = nameKey(state.playerName);

  if (rk === 'assassino') {
    var needsTwo = hasAliveSecretTraitor(state);
    var panelHtml = state.assassinKillOpen
      ? (
          '<div class="sub-panel">' +
            '<div class="header-row">' +
              '<strong>' + (needsTwo ? 'Seleziona 2 giocatori (il Traditore Segreto sceglierà la vittima)' : 'Seleziona 1 giocatore da eliminare') + '</strong>' +
              '<button type="button" class="btn-ghost" onclick="toggleAssassinKill()">Esci</button>' +
            '</div>' +
            renderAliveTargetList(state, esc, true, state.assassinDraftTargets, 'selectAssassinTarget', 'Seleziona', 'btn-crimson') +
          '</div>'
        )
      : '';
    var currentStatus = state.nightKillTarget
      ? ('Vittima designata per La Notte: <strong>' + esc(state.nightKillTarget) + '</strong>')
      : ((state.nightKillCandidates || []).length
          ? ('Bersagli inviati al Traditore Segreto: <strong>' + esc(state.nightKillCandidates.join(' e ')) + '</strong>')
          : 'Nessun bersaglio ancora designato per questa notte.');

    return (
      '<section class="card card-crimson">' +
        '<div class="header-row">' +
          '<div>' +
            '<span class="eyebrow eyebrow-crimson">Abilità Assassino</span>' +
            '<h2>Eliminazione Notturna</h2>' +
            '<p class="subtext">' + currentStatus + '</p>' +
          '</div>' +
          '<button type="button" class="btn-crimson" ' + (pts < 1 ? 'disabled' : '') + ' onclick="toggleAssassinKill()">Uccidi (1 Pt)</button>' +
        '</div>' +
        panelHtml +
        (state.assassinFeedback ? '<div style="margin-top:8px;" class="' + (state.assassinFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.assassinFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'sabotatore') {
    var sabPanel = state.saboteurOpen
      ? (
          '<div class="sub-panel">' +
            '<div class="header-row">' +
              '<strong>Seleziona uno o più giocatori da sabotare (1 Pt ciascuno)</strong>' +
              '<button type="button" class="btn-gold" onclick="toggleSaboteurPanel()">Esci</button>' +
            '</div>' +
            renderAliveTargetList(state, esc, true, [], 'sabotageTargetPlayer', 'Sabota (-1 Pt)', 'btn-crimson') +
          '</div>'
        )
      : '';
    return (
      '<section class="card card-crimson">' +
        '<div class="header-row">' +
          '<div><span class="eyebrow eyebrow-crimson">Abilità Sabotatore</span><h2>Sabotaggio Silenzioso</h2></div>' +
          '<button type="button" class="btn-crimson" ' + (pts < 1 ? 'disabled' : '') + ' onclick="toggleSaboteurPanel()">Sabota (1 Pt)</button>' +
        '</div>' +
        sabPanel +
        (state.saboteurFeedback ? '<div style="margin-top:8px;" class="' + (state.saboteurFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.saboteurFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'traditore_segreto') {
    var cands = Array.isArray(state.nightKillCandidates) ? state.nightKillCandidates : [];
    var alertHtml = '';
    if (cands.length >= 2) {
      var candBtns = cands.map(function (cName) {
        var safeC = esc(cName).replace(/'/g, '&#39;');
        var isPicked = nameKey(state.nightKillTarget) === nameKey(cName);
        return '<button type="button" class="' + (isPicked ? 'btn-emerald' : 'btn-crimson') + '" onclick="secretTraitorChooseVictim(&#39;' + safeC + '&#39;)">' +
          (isPicked ? ('Vittima scelta: ' + esc(cName) + ' ✓') : ('Fai morire ' + esc(cName))) +
        '</button>';
      }).join('');
      alertHtml =
        '<div class="alert-box">' +
          '<span class="eyebrow eyebrow-crimson">Alert Assassino · Scelta Vittima</span>' +
          '<p class="subtext" style="color:#fff;margin-bottom:8px;">L’Assassino ha designato <strong>' + esc(cands[0]) + '</strong> e <strong>' + esc(cands[1]) + '</strong>. Scegli chi deve morire durante La Notte:</p>' +
          '<div class="btn-row">' + candBtns + '</div>' +
        '</div>';
    }

    var stSabPanel = state.saboteurOpen
      ? (
          '<div class="sub-panel">' +
            '<div class="header-row">' +
              '<strong>Seleziona uno o più giocatori da sabotare (1 Pt ciascuno)</strong>' +
              '<button type="button" class="btn-gold" onclick="toggleSaboteurPanel()">Esci</button>' +
            '</div>' +
            renderAliveTargetList(state, esc, true, [], 'sabotageTargetPlayer', 'Sabota (-1 Pt)', 'btn-crimson') +
          '</div>'
        )
      : '';

    return (
      '<section class="card card-crimson">' +
        '<div class="header-row">' +
          '<div><span class="eyebrow eyebrow-crimson">Abilità Traditore Segreto</span><h2>Decisione Notturna & Sabotaggio</h2></div>' +
          '<button type="button" class="btn-crimson" ' + (pts < 1 ? 'disabled' : '') + ' onclick="toggleSaboteurPanel()">Sabota (1 Pt)</button>' +
        '</div>' +
        alertHtml +
        stSabPanel +
        (state.secretTraitorFeedback ? '<div style="margin-top:8px;" class="' + (state.secretTraitorFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.secretTraitorFeedback.text) + '</div>' : '') +
        (state.saboteurFeedback ? '<div style="margin-top:8px;" class="' + (state.saboteurFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.saboteurFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'investigatore') {
    var entries = Array.isArray(state.investigatorNotebooks[myK]) ? state.investigatorNotebooks[myK] : [];
    var nbHtml = '';
    if (state.investigatorNotebookOpen) {
      var rows = entries.length
        ? entries.map(function (e, i) {
            return (
              '<div class="roster-row">' +
                '<div><strong>' + (i + 1) + '. ' + esc(e.title) + '</strong><div class="subtext">' + esc(e.desc || '') + '</div></div>' +
                '<span class="badge badge-Traditori">Missione Traditori</span>' +
              '</div>'
            );
          }).join('')
        : '<p class="subtext">Il taccuino è ancora vuoto. Usa "Indizio" spendendo 1 punto missione.</p>';
      nbHtml = '<div class="sub-panel"><strong>Taccuino Missioni Traditori (' + entries.length + ')</strong><div class="roster-list">' + rows + '</div></div>';
    }

    return (
      '<section class="card card-indigo">' +
        '<div class="header-row">' +
          '<div><span class="eyebrow eyebrow-indigo">Abilità Investigatore</span><h2>Indagini sui Traditori</h2></div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-ghost" onclick="toggleInvestigatorNotebook()">Taccuino (' + entries.length + ')</button>' +
            '<button type="button" class="btn-indigo" ' + (pts < 1 ? 'disabled' : '') + ' onclick="useInvestigatorClue()">Indizio (1 Pt)</button>' +
          '</div>' +
        '</div>' +
        nbHtml +
        (state.investigatorFeedback ? '<div style="margin-top:8px;" class="' + (state.investigatorFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.investigatorFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'guardia') {
    var guardPanel = state.guardOpen
      ? (
          '<div class="sub-panel">' +
            '<div class="header-row">' +
              '<strong>Assegna scudo temporaneo (1 notte · 1 Pt ciascuno)</strong>' +
              '<button type="button" class="btn-gold" onclick="toggleGuardPanel()">Esci</button>' +
            '</div>' +
            renderAliveTargetList(state, esc, false, state.shieldedPlayers, 'guardProtectPlayer', 'Dai Scudo (-1 Pt)', 'btn-emerald') +
          '</div>'
        )
      : '';
    return (
      '<section class="card card-emerald">' +
        '<div class="header-row">' +
          '<div><span class="eyebrow eyebrow-emerald">Abilità Guardia</span><h2>Scudo Temporaneo (1 Notte)</h2></div>' +
          '<button type="button" class="btn-emerald" ' + (pts < 1 ? 'disabled' : '') + ' onclick="toggleGuardPanel()">Difendi (1 Pt)</button>' +
        '</div>' +
        guardPanel +
        (state.guardFeedback ? '<div style="margin-top:8px;" class="' + (state.guardFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.guardFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'martire') {
    var reveals = Array.isArray(state.martyrReveals[myK]) ? state.martyrReveals[myK] : [];
    var defPanel = state.martyrDefendOpen
      ? (
          '<div class="sub-panel">' +
            '<div class="header-row"><strong>Difendi (1 Pt · Scudo persistente nelle notti successive)</strong><button type="button" class="btn-ghost" onclick="toggleMartyrDefend()">Esci</button></div>' +
            renderAliveTargetList(state, esc, false, state.martyrShieldedPlayers, 'martyrProtectPlayer', 'Scudo Persistente (-1 Pt)', 'btn-emerald') +
          '</div>'
        )
      : '';
    var unmaskPanel = state.martyrUnmaskOpen
      ? (
          '<div class="sub-panel">' +
            '<div class="header-row"><strong>Smaschera (2 Pt · Rivela il ruolo di un giocatore)</strong><button type="button" class="btn-ghost" onclick="toggleMartyrUnmask()">Esci</button></div>' +
            renderAliveTargetList(state, esc, true, [], 'martyrUnmaskPlayer', 'Smaschera (-2 Pt)', 'btn-gold') +
          '</div>'
        )
      : '';
    var revealsHtml = reveals.length
      ? '<div class="sub-panel"><strong>Ruoli Smascherati</strong><div class="roster-list">' + reveals.map(function (r) {
          return '<div class="roster-row"><strong>' + esc(r.player) + '</strong><span class="badge badge-Neutro">' + esc(r.roleName) + '</span></div>';
        }).join('') + '</div></div>'
      : '';

    return (
      '<section class="card card-emerald">' +
        '<div class="header-row">' +
          '<div><span class="eyebrow eyebrow-emerald">Abilità Martire</span><h2>Scudo Persistente & Smaschera</h2></div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-emerald" ' + (pts < 1 ? 'disabled' : '') + ' onclick="toggleMartyrDefend()">Difendi (1 Pt)</button>' +
            '<button type="button" class="btn-gold" ' + (pts < 2 ? 'disabled' : '') + ' onclick="toggleMartyrUnmask()">Smaschera (2 Pt)</button>' +
          '</div>' +
        '</div>' +
        defPanel +
        unmaskPanel +
        revealsHtml +
        (state.martyrFeedback ? '<div style="margin-top:8px;" class="' + (state.martyrFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.martyrFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'mediatore') {
    return (
      '<section class="card card-emerald">' +
        '<div class="header-row">' +
          '<div>' +
            '<span class="eyebrow eyebrow-emerald">Abilità Mediatore</span>' +
            '<h2>Argomenta (+1 Voto) & Spareggio</h2>' +
            '<p class="subtext">Il tuo voto vale +1 <strong>solo se attivi "Argomenta"</strong> (1 punto missione). In caso di ballottaggio a pari voti con un altro giocatore, esce l’altro giocatore.</p>' +
          '</div>' +
          '<button type="button" class="' + (state.mediatorBoosted ? 'btn-emerald' : 'btn-gold') + '" ' + ((pts < 1 || state.mediatorBoosted) ? 'disabled' : '') + ' onclick="activateMediatorArgue()">' +
            (state.mediatorBoosted ? 'Argomenta Attivo (+1) ✓' : 'Argomenta (1 Pt)') +
          '</button>' +
        '</div>' +
        (state.mediatorFeedback ? '<div style="margin-top:8px;" class="' + (state.mediatorFeedback.ok ? 'feedback-ok' : 'feedback-ko') + '">' + esc(state.mediatorFeedback.text) + '</div>' : '') +
      '</section>'
    );
  }

  if (rk === 'cacciatore') {
    return renderHunterSection(state, esc, pts);
  }

  return '';
}
