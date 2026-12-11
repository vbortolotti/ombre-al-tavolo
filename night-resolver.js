// night-resolver.js
import { resolveNightOutcomeAndCleanup } from "./game-state.js";

/**
 * Risolve l'esito della notte e rimuove gli scudi temporanei tramite game-state.js.
 */
export function resolveNightWithEngine(roomState, context = {}) {
  const outcome = resolveNightOutcomeAndCleanup(roomState);
  const victimName = String(outcome?.victim || '').trim();
  const savedByShield = Boolean(outcome?.savedByShield);
  const eliminated = Boolean(victimName && !savedByShield);

  return {
    nightNumber: context.nightNumber ?? roomState?.nightCount ?? 1,
    hasVictim: eliminated,
    victimId: eliminated ? victimName : '',
    victimName: victimName,
    savedByShield,
    shieldType: outcome?.shieldType || '',
    videoSrc: eliminated ? 'video/eliminazione.mp4' : 'video/nessuna-vittima.mp4',
    tvMode: eliminated ? 'kill' : 'no_kill',
    tvKillTarget: eliminated ? victimName : '',
    rawOutcome: outcome
  };
}
