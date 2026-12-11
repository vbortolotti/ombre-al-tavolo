<script src="night-engine.js"></script>
<script type="module">
  import { resolveNightWithEngine } from "./night-resolver.js";
  // ... mantieni i tuoi import esistenti da firebase-firestore.js e game-state.js ...

  var nightEngine = window.NightEngine.createNightEngine({
    initialNightNumber: 1,
    roundTableCompleted: true,
    onRoundTableRequired: async function ({ nightNumber, triggerSource }) {
      await triggerOvalFromTimerOrAction(triggerSource === 'timer' ? 'Timer scaduto (Notte ' + nightNumber + ')' : 'Avvio Notte ' + nightNumber);
    },
    onAssassinActivation: function ({ nightNumber }) {
      state.nightAlertBanner = NEW_NIGHT_PLAYER_ALERT;
    },
    onResolveNight: async function (ctx) {
      return resolveNightWithEngine(state, ctx);
    },
    onRemoveTemporaryShields: function () {
      // resolveNightOutcomeAndCleanup ha già svuotato gli scudi temporanei su state
      state.shieldedPlayers = Array.isArray(state.shieldedPlayers) ? state.shieldedPlayers : [];
    },
    onPlayVideo: async function (payload) {
      state.tvMode = payload.tvMode;
      state.tvVideo = payload.videoSrc;
      state.tvKillTarget = payload.tvKillTarget;
      state.tvVideoPaused = false;
      state.tvRevealTick = Number(state.tvRevealTick || 0) + 1;
    }
  });

  async function startNightPhase(isFirstNight, sourceLabel) {
    state.nightTimerRunning = false;
    state.nightTimerRemainingSeconds = 0;
    if (nightTimerInterval) {
      clearInterval(nightTimerInterval);
      nightTimerInterval = null;
    }

    var nextNightNumber = isFirstNight ? 1 : Math.max(2, Number(state.nightCount || 0) + 1);
    nightEngine.setNightNumber(nextNightNumber);
    if (nextNightNumber >= 2 && state.ovalRoundCount > 0) {
      nightEngine.markRoundTableCompleted(true);
    }

    var startResult = await nightEngine.startNight(sourceLabel === 'Timer scaduto' ? 'timer' : 'master_button', {
      nightNumber: nextNightNumber
    });
    if (startResult && startResult.blockedByRoundTable) {
      return;
    }

    state.nightKillTarget = '';
    state.nightKillCandidates = [];
    state.tvKillTarget = '';
    state.nightOpen = true;
    state.ovalActive = false;
    state.nightCount = nextNightNumber;
    if (!isFirstNight) {
      state.firstNightDone = true;
    }
    state.currentProgramSlot = isFirstNight ? 'first_night' : 'night';
    state.nightAlertBanner = NEW_NIGHT_PLAYER_ALERT;
    state.tvMode = 'idle';
    state.tvVideo = '';
    state.tvVideoPaused = false;
    state.tvRevealTick = Number(state.tvRevealTick || 0) + 1;

    state.masterChat = (state.masterChat || []).concat([{
      id: 'night_alert_' + Date.now(),
      fromMaster: true,
      senderName: state.masterName || 'Master',
      playerName: '',
      text: NEW_NIGHT_PLAYER_ALERT,
      createdAt: Date.now()
    }]).slice(-150);

    state.banner = {
      text: sourceLabel + (isFirstNight
        ? (' — PRIMA NOTTE avviata (Notte #' + state.nightCount + ', Assassino attivo).')
        : (' — NOTTE #' + state.nightCount + ' avviata.')),
      type: 'info'
    };

    await pushRoomUpdate({
      firstNightDone: state.firstNightDone,
      nightOpen: true,
      ovalActive: false,
      nightCount: state.nightCount,
      nightKillTarget: '',
      nightKillCandidates: [],
      tvKillTarget: '',
      nightAlertBanner: state.nightAlertBanner,
      masterChat: state.masterChat,
      currentProgramSlot: state.currentProgramSlot,
      tvMode: 'idle',
      tvVideo: '',
      tvAssassinTarget: '',
      tvVideoPaused: false,
      tvRevealTick: state.tvRevealTick,
      roomTimer: buildRoomTimerPayload()
    });
    render();
  }

  async function concludeNightPhase() {
    try {
      var res = await nightEngine.resolveNightAndPlayVideo();
      var raw = res.rawOutcome || {};
      var victimName = String(raw.victim || '').trim();
      var vKey = nameKeyOf(victimName);

      state.nightOpen = false;
      state.ovalActive = false;
      state.firstNightDone = true;
      state.nightAlertBanner = '';
      state.currentProgramSlot = 'ceremony';

      if (res.hasVictim && victimName) {
        var nextEliminated = (state.eliminatedPlayers || []).slice();
        if (vKey && !nextEliminated.some(function (x) { return nameKeyOf(x) === vKey; })) {
          nextEliminated.push(victimName);
        }
        state.eliminatedPlayers = nextEliminated;
        state.players = (state.players || []).map(function (pl) {
          if (pl && nameKeyOf(pl.name) === vKey) {
            return Object.assign({}, pl, {
              eliminated: true,
              alive: false,
              status: 'eliminated'
            });
          }
          return pl;
        });
        state.banner = {
          text: 'Notte conclusa: eliminato ' + victimName + '. Scudi temporanei rimossi e video avviato.',
          type: 'success'
        };
      } else if (raw.savedByShield) {
        state.banner = {
          text: 'Notte conclusa: ' + (victimName || 'il bersaglio') + ' salvato da scudo (' + raw.shieldType + '). Scudi temporanei rimossi e video avviato.',
          type: 'success'
        };
      } else {
        state.banner = {
          text: 'Notte conclusa: nessuna vittima. Scudi temporanei rimossi e video avviato.',
          type: 'success'
        };
      }

      nightEngine.completeNight();

      await pushRoomUpdate({
        firstNightDone: true,
        nightOpen: false,
        ovalActive: false,
        nightAlertBanner: '',
        players: state.players,
        eliminatedPlayers: state.eliminatedPlayers,
        shieldedPlayers: state.shieldedPlayers,
        martyrShieldedPlayers: state.martyrShieldedPlayers,
        nightKillTarget: '',
        nightKillCandidates: [],
        tvKillTarget: state.tvKillTarget,
        tvVideo: state.tvVideo,
        currentProgramSlot: state.currentProgramSlot,
        tvMode: state.tvMode,
        tvVideoPaused: state.tvVideoPaused,
        tvRevealTick: state.tvRevealTick,
        roomTimer: buildRoomTimerPayload()
      });

      render();
    } catch (err) {
      state.banner = {
        text: 'Errore durante la conclusione della notte: ' + (err && err.message ? err.message : 'errore sconosciuto'),
        type: 'error'
      };
      render();
    }
  }
</script>
