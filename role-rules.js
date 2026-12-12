import { nameKey } from "./ombre-shared.js";

export const ROLE_CATALOG = {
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

export function getPlayerFaction(player) {
  if (!player || !player.assignedRoleKey) return '';
  return ROLE_CATALOG[player.assignedRoleKey]?.faction || '';
}

function shuffle(items) {
  const arr = (items || []).slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Genera un mazzo di ruoli per `playerCount` giocatori garantendo almeno un
 * `assassino` quando ci sono almeno 2 giocatori, anche con ripetizioni attive.
 */
export function buildRoleDeckWithAssassin(playerCount, allowDuplicates = true) {
  const count = Math.max(0, Number(playerCount || 0));
  if (count === 0) return [];

  const allKeys = Object.keys(ROLE_CATALOG);
  if (count === 1) {
    return [allKeys[Math.floor(Math.random() * allKeys.length)]];
  }

  const deck = ['assassino'];
  if (!allowDuplicates && count >= 2) {
    deck.push('investigatore');
  }

  const pool = allowDuplicates
    ? allKeys
    : shuffle(allKeys.filter((k) => !deck.includes(k)));

  let bag = shuffle(pool);
  while (deck.length < count) {
    if (!bag.length) {
      bag = shuffle(pool.length ? pool : allKeys);
    }
    deck.push(bag.pop());
  }

  return shuffle(deck.slice(0, count));
}

/**
 * Controlla se esiste almeno un `assassino` vivo. Se non ce n'è nessuno,
 * promuove in automatico un `sabotatore` vivo oppure un `traditore_segreto` vivo.
 */
export function promoteSuccessorAssassinIfNeeded(players = [], eliminatedPlayers = []) {
  const list = Array.isArray(players) ? players.map((p) => Object.assign({}, p)) : [];
  const elimSet = new Set((eliminatedPlayers || []).map((n) => nameKey(n)).filter(Boolean));

  const isAlive = (p) => {
    if (!p || !p.name || p.isMaster === true || nameKey(p.name) === 'master') return false;
    const k = nameKey(p.name);
    if (elimSet.has(k)) return false;
    return p.eliminated !== true && p.alive !== false && p.status !== 'eliminated';
  };

  const hasAliveAssassin = list.some((p) => isAlive(p) && p.assignedRoleKey === 'assassino');
  if (hasAliveAssassin) {
    return { players: list, promotedPlayer: null, previousRoleKey: null };
  }

  const candidateIndex = list.findIndex((p) => isAlive(p) && p.assignedRoleKey === 'sabotatore');
  const fallbackIndex = candidateIndex !== -1
    ? candidateIndex
    : list.findIndex((p) => isAlive(p) && p.assignedRoleKey === 'traditore_segreto');

  if (fallbackIndex === -1) {
    return { players: list, promotedPlayer: null, previousRoleKey: null };
  }

  const previousRoleKey = list[fallbackIndex].assignedRoleKey;
  list[fallbackIndex].assignedRoleKey = 'assassino';

  return {
    players: list,
    promotedPlayer: list[fallbackIndex],
    previousRoleKey
  };
}
