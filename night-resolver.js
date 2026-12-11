// night-resolver.js
(function (global) {
  'use strict';

  /**
   * Risolve l'esito della notte (attacchi, protezioni/scudi, eliminazioni).
   * Ritorna un oggetto normalizzato per NightEngine.
   */
  async function resolveNightOutcome(context = {}) {
    const { nightNumber = 1, assassinTargetId = null, state = {} } = context;

    // Qui integri la tua logica esistente di controllo attacco / scudi / ruoli:
    // - Se c'è un bersaglio eliminato -> hasVictim: true, victimId: ...
    // - Se protetto da scudo o nessun bersaglio -> hasVictim: false, victimId: null
    const victimId = assassinTargetId || null;
    const hasVictim = Boolean(victimId);

    return {
      nightNumber,
      hasVictim,
      victimId,
      eliminatedPlayerId: victimId,
      videoSrc: hasVictim ? 'video/eliminazione.mp4' : 'video/nessuna-vittima.mp4',
      details: {
        fromState: Boolean(state)
      }
    };
  }

  /**
   * Rimuove esclusivamente gli scudi temporanei (es. scudo valido solo per 1 notte).
   * Non rimuove scudi persistenti (es. scudo del Martire finché non assorbe un colpo).
   */
  async function clearTemporaryShields(context = {}) {
    const { nightNumber = 1 } = context;

    // Qui aggiorni lo stato giocatori/stanza azzerando solo temporaryShield / nightShield
    return {
      cleared: true,
      nightNumber
    };
  }

  global.NightResolver = {
    resolveNightOutcome,
    clearTemporaryShields
  };
})(typeof window !== 'undefined' ? window : globalThis);
