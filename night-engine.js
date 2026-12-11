(function (global) {
  'use strict';

  function createNightEngine(options = {}) {
    let nightNumber = Number(options.initialNightNumber || 1);
    let roundTableCompleted = options.roundTableCompleted !== undefined ? Boolean(options.roundTableCompleted) : true;
    let nightActive = false;

    const callbacks = {
      onRoundTableRequired: typeof options.onRoundTableRequired === 'function' ? options.onRoundTableRequired : async () => {},
      onAssassinActivation: typeof options.onAssassinActivation === 'function' ? options.onAssassinActivation : () => {},
      onResolveNight: typeof options.onResolveNight === 'function' ? options.onResolveNight : async () => ({}),
      onRemoveTemporaryShields: typeof options.onRemoveTemporaryShields === 'function' ? options.onRemoveTemporaryShields : () => {},
      onPlayVideo: typeof options.onPlayVideo === 'function' ? options.onPlayVideo : async () => {}
    };

    function setNightNumber(num) {
      const parsed = Number(num);
      if (!Number.isNaN(parsed) && parsed >= 1) {
        nightNumber = parsed;
      }
      return nightNumber;
    }

    function getNightNumber() {
      return nightNumber;
    }

    function markRoundTableCompleted(completed = true) {
      roundTableCompleted = Boolean(completed);
      return roundTableCompleted;
    }

    function isRoundTableCompleted() {
      return roundTableCompleted;
    }

    async function startNight(triggerSource = 'master_button', extraContext = {}) {
      const targetNight = extraContext && extraContext.nightNumber ? setNightNumber(extraContext.nightNumber) : nightNumber;

      if (targetNight >= 2 && !roundTableCompleted) {
        await callbacks.onRoundTableRequired({
          nightNumber: targetNight,
          triggerSource,
          context: extraContext
        });
        return {
          ok: false,
          blockedByRoundTable: true,
          nightNumber: targetNight
        };
      }

      nightActive = true;
      await callbacks.onAssassinActivation({
        nightNumber: targetNight,
        triggerSource,
        context: extraContext
      });

      return {
        ok: true,
        blockedByRoundTable: false,
        nightNumber: targetNight,
        nightActive: true
      };
    }

    async function resolveNightAndPlayVideo(extraContext = {}) {
      const outcome = await callbacks.onResolveNight({
        nightNumber,
        context: extraContext
      });

      callbacks.onRemoveTemporaryShields({
        nightNumber,
        outcome
      });

      const hasVictim = Boolean(outcome && outcome.hasVictim);
      const tvMode = outcome && outcome.tvMode ? outcome.tvMode : (hasVictim ? 'kill' : 'no_kill');
      const videoSrc = outcome && outcome.videoSrc
        ? outcome.videoSrc
        : (hasVictim ? 'video/eliminazione.mp4' : 'video/nessuna-vittima.mp4');
      const tvKillTarget = outcome && outcome.tvKillTarget
        ? String(outcome.tvKillTarget)
        : (hasVictim ? String(outcome.victimName || outcome.victimId || '') : '');

      await callbacks.onPlayVideo({
        nightNumber,
        tvMode,
        videoSrc,
        tvKillTarget,
        outcome
      });

      return Object.assign({}, outcome || {}, {
        nightNumber,
        hasVictim,
        tvMode,
        videoSrc,
        tvKillTarget
      });
    }

    function completeNight() {
      nightActive = false;
      roundTableCompleted = false;
      return {
        nightActive: false,
        roundTableCompleted: false,
        nightNumber
      };
    }

    return {
      setNightNumber,
      getNightNumber,
      markRoundTableCompleted,
      isRoundTableCompleted,
      startNight,
      resolveNightAndPlayVideo,
      completeNight,
      isNightActive: () => nightActive
    };
  }

  const api = { createNightEngine };

  if (typeof global !== 'undefined') {
    global.NightEngine = api;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
