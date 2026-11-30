import { nameKeyOf, resolveNightOutcomeAndCleanup } from "./game-state.js";
import { resetNightAbilitiesState } from "./abilita.js";

export function finalizeNightWithShieldCleanup(state) {
  var outcome = resolveNightOutcomeAndCleanup(state);
  resetNightAbilitiesState(state);

  var victim = String(outcome.victim || '').trim();
  var savedByShield = Boolean(outcome.savedByShield);
  var victimKey = nameKeyOf(victim);

  // Rimuove esplicitamente lo scudo (temporaneo o persistente) dal giocatore colpito
  if (victimKey) {
    state.shieldedPlayers = (state.shieldedPlayers || []).filter(function (n) {
      return nameKeyOf(n) !== victimKey;
    });
    if (savedByShield) {
      state.martyrShieldedPlayers = (state.martyrShieldedPlayers || []).filter(function (n) {
        return nameKeyOf(n) !== victimKey;
      });
    }
  }

  state.nightKillTarget = '';
  state.nightKillCandidates = [];
  state.tvKillTarget = '';

  if (victim && !savedByShield) {
    var nextEliminated = (state.eliminatedPlayers || []).slice();
    if (!nextEliminated.some(function (x) { return nameKeyOf(x) === victimKey; })) {
      nextEliminated.push(victim);
    }
    state.eliminatedPlayers = nextEliminated;
    state.players = (state.players || []).map(function (pl) {
      if (pl && nameKeyOf(pl.name) === victimKey) {
        return Object.assign({}, pl, {
          eliminated: true,
          alive: false,
          status: 'eliminated'
        });
      }
      return pl;
    });
    state.tvMode = 'kill';
    state.tvVideo = 'eliminazione.mp4';
    state.tvKillTarget = victim;
    return {
      status: 'killed',
      victim: victim,
      shieldType: ''
    };
  }

  if (victim && savedByShield) {
    state.tvMode = 'no_kill';
    state.tvVideo = 'nessuna-vittima.mp4';
    state.tvKillTarget = '';
    return {
      status: 'shielded',
      victim: victim,
      shieldType: outcome.shieldType || 'scudo'
    };
  }

  state.tvMode = 'no_kill';
  state.tvVideo = 'nessuna-vittima.mp4';
  state.tvKillTarget = '';
  return {
    status: 'no_target',
    victim: '',
    shieldType: ''
  };
}