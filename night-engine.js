/**
 * night-engine.js
 * Gestione centralizzata del ciclo Notte per "Ombre al Tavolo".
 *
 * Ordine operativo:
 * - Dalla Notte >= 2: richiede prima il completamento della Tavola Ovale.
 * - Avvio Notte (da timer sincronizzato o pulsante manuale del Master).
 * - Fase Notte 1: attivazione/finestra operativa dell'Assassino.
 * - Risoluzione notturna e rimozione degli scudi temporanei.
 * - Avvio del video finale della Notte (eliminazione o nessuna vittima).
 */

(function (global) {
  'use strict';

  const NIGHT_PHASES = Object.freeze({
    IDLE: 'idle',
    AWAITING_ROUND_TABLE: 'awaiting_round_table',
    NIGHT_ACTIVE: 'night_active',
    RESOLVING: 'resolving',
    CLEARING_SHIELDS: 'clearing_shields',
    PLAYING_VIDEO: 'playing_video',
    COMPLETED: 'completed'
  });

  const DEFAULT_VIDEOS = Object.freeze({
    elimination: 'video/eliminazione.mp4',
    noVictim: 'video/nessuna-vittima.mp4'
  });

  function createNightEngine(options = {}) {
    const state = {
      phase: NIGHT_PHASES.IDLE,
      nightNumber: Number(options.initialNightNumber) || 1,
      startedBy: null, // 'timer' | 'master_button'
      roundTableCompleted: Boolean(options.roundTableCompleted),
      assassinActivated: false,
      assassinTargetId: null,
      temporaryShieldsRemoved: false,
      lastResolution: null,
      videoSrc: null
    };

    const hooks = {
      onStateChange: options.onStateChange || (() => {}),
      onRoundTableRequired: options.onRoundTableRequired || (() => {}),
      onAssassinActivation: options.onAssassinActivation || (() => {}),
      onResolveNight: options.onResolveNight || null,
      onRemoveTemporaryShields: options.onRemoveTemporaryShields || null,
      onPlayVideo: options.onPlayVideo || (() => {}),
      onError: options.onError || ((err) => console.error('[NightEngine]', err))
    };

    const videos = {
      elimination: options.videos?.elimination || DEFAULT_VIDEOS.elimination,
      noVictim: options.videos?.noVictim || DEFAULT_VIDEOS.noVictim
    };

    function emitState(extra = {}) {
      hooks.onStateChange({
        ...state,
        ...extra
      });
    }

    function setPhase(nextPhase, extra = {}) {
      state.phase = nextPhase;
      emitState(extra);
    }

    /**
     * Imposta o aggiorna il numero della notte corrente.
     */
    function setNightNumber(nightNum) {
      const parsed = Number(nightNum);
      if (!Number.isFinite(parsed) || parsed < 1) {
        hooks.onError(new Error(`Numero notte non valido: ${nightNum}`));
        return false;
      }
      state.nightNumber = parsed;
      if (parsed === 1) {
        state.roundTableCompleted = true;
      }
      emitState();
      return true;
    }

    /**
     * Segna come completata la fase preliminare della Tavola Ovale (per Notte >= 2).
     */
    function markRoundTableCompleted(completed = true) {
      state.roundTableCompleted = Boolean(completed);
      if (state.roundTableCompleted && state.phase === NIGHT_PHASES.AWAITING_ROUND_TABLE) {
        setPhase(NIGHT_PHASES.IDLE);
      } else {
        emitState();
      }
    }

    /**
     * Verifica se la notte corrente richiede prima la Tavola Ovale.
     */
    function requiresRoundTableFirst() {
      return state.nightNumber >= 2 && !state.roundTableCompleted;
    }

    /**
     * Avvia la notte tramite timer ('timer') o pulsante del Master ('master_button').
     * Dalla seconda notte in poi blocca l'avvio diretto se la Tavola Ovale non è stata completata.
     */
    async function startNight(triggerSource = 'master_button', config = {}) {
      if (config.nightNumber) {
        state.nightNumber = Number(config.nightNumber);
      }

      if (requiresRoundTableFirst()) {
        state.startedBy = triggerSource;
        setPhase(NIGHT_PHASES.AWAITING_ROUND_TABLE, {
          reason: 'round_table_required',
          nightNumber: state.nightNumber
        });
        await hooks.onRoundTableRequired({
          nightNumber: state.nightNumber,
          triggerSource
        });
        return {
          ok: false,
          blockedByRoundTable: true,
          nightNumber: state.nightNumber
        };
      }

      state.startedBy = triggerSource;
      state.assassinActivated = false;
      state.assassinTargetId = null;
      state.temporaryShieldsRemoved = false;
      state.lastResolution = null;
      state.videoSrc = null;

      setPhase(NIGHT_PHASES.NIGHT_ACTIVE, {
        triggerSource,
        nightNumber: state.nightNumber
      });

      // Nella prima notte parte l'attivazione dell'Assassino
      if (state.nightNumber === 1) {
        await activateAssassin({
          nightNumber: state.nightNumber,
          triggerSource
        });
      }

      return {
        ok: true,
        nightNumber: state.nightNumber,
        triggerSource,
        assassinActivated: state.assassinActivated
      };
    }

    /**
     * Attiva la fase/abilità dell'Assassino (in particolare nella prima notte).
     */
    async function activateAssassin(payload = {}) {
      state.assassinActivated = true;
      emitState({ assassinActivated: true });
      await hooks.onAssassinActivation({
        nightNumber: state.nightNumber,
        targetId: state.assassinTargetId,
        ...payload
      });
      return true;
    }

    /**
     * Registra il bersaglio scelto dall'Assassino.
     */
    function setAssassinTarget(targetId) {
      state.assassinTargetId = targetId || null;
      emitState({ assassinTargetId: state.assassinTargetId });
    }

    /**
     * Chiude la fase attiva della notte, risolve gli esiti, rimuove gli scudi temporanei
     * e avvia il video finale della notte.
     */
    async function resolveNightAndPlayVideo(resolutionInput = {}) {
      setPhase(NIGHT_PHASES.RESOLVING);

      let resolution = resolutionInput;
      if (typeof hooks.onResolveNight === 'function') {
        const externalResult = await hooks.onResolveNight({
          nightNumber: state.nightNumber,
          assassinTargetId: state.assassinTargetId,
          input: resolutionInput
        });
        if (externalResult && typeof externalResult === 'object') {
          resolution = { ...resolution, ...externalResult };
        }
      }

      state.lastResolution = resolution;

      // Rimozione degli scudi temporanei subito dopo la risoluzione
      setPhase(NIGHT_PHASES.CLEARING_SHIELDS);
      if (typeof hooks.onRemoveTemporaryShields === 'function') {
        await hooks.onRemoveTemporaryShields({
          nightNumber: state.nightNumber,
          resolution: state.lastResolution
        });
      }
      state.temporaryShieldsRemoved = true;
      emitState({ temporaryShieldsRemoved: true });

      // Selezione e avvio del video finale
      const hasVictim = Boolean(
        resolution?.hasVictim ??
        resolution?.victimId ??
        resolution?.eliminatedPlayerId
      );

      const selectedVideo =
        resolution?.videoSrc ||
        (hasVictim ? videos.elimination : videos.noVictim);

      state.videoSrc = selectedVideo;
      setPhase(NIGHT_PHASES.PLAYING_VIDEO, {
        hasVictim,
        videoSrc: selectedVideo
      });

      await hooks.onPlayVideo({
        nightNumber: state.nightNumber,
        hasVictim,
        videoSrc: selectedVideo,
        resolution: state.lastResolution
      });

      return {
        ok: true,
        nightNumber: state.nightNumber,
        hasVictim,
        videoSrc: selectedVideo,
        temporaryShieldsRemoved: state.temporaryShieldsRemoved
      };
    }

    /**
     * Completa la notte e prepara il contatore per la notte successiva.
     * Dalla notte 2 in poi imposta roundTableCompleted = false finché non viene svolta la Tavola Ovale.
     */
    function completeNight() {
      setPhase(NIGHT_PHASES.COMPLETED);
      state.nightNumber += 1;
      state.roundTableCompleted = false;
      state.assassinActivated = false;
      state.assassinTargetId = null;
      state.temporaryShieldsRemoved = false;
      state.videoSrc = null;
      emitState();
    }

    function getState() {
      return { ...state };
    }

    return {
      NIGHT_PHASES,
      setNightNumber,
      markRoundTableCompleted,
      requiresRoundTableFirst,
      startNight,
      activateAssassin,
      setAssassinTarget,
      resolveNightAndPlayVideo,
      completeNight,
      getState
    };
  }

  global.NightEngine = {
    NIGHT_PHASES,
    createNightEngine
  };
})(typeof window !== 'undefined' ? window : globalThis);
