var TV_CLIPS = {
  intro: { file: 'video/ingresso.mp4', title: 'Ingresso al Tavolo' },
  ingresso: { file: 'video/ingresso.mp4', title: 'Ingresso al Tavolo' },
  kill: { file: 'video/eliminazione.mp4', title: 'Eliminazione Notturna' },
  eliminazione: { file: 'video/eliminazione.mp4', title: 'Eliminazione Notturna' },
  no_kill: { file: 'video/nessuna-vittima.mp4', title: 'Nessuna Vittima nella Notte' },
  'nessuna-vittima': { file: 'video/nessuna-vittima.mp4', title: 'Nessuna Vittima nella Notte' },
  exile: { file: 'video/esilio.mp4', title: 'Esilio al Tavolo Ovale' },
  esilio: { file: 'video/esilio.mp4', title: 'Esilio al Tavolo Ovale' },
  win_fedeli: { file: 'video/vittoria-leali.mp4', title: 'Vittoria dei Fedeli' },
  win_leali: { file: 'video/vittoria-leali.mp4', title: 'Vittoria dei Fedeli' },
  win_traditori: { file: 'video/vittoria-traditori.mp4', title: 'Vittoria dei Traditori' },
  win_solitario: { file: 'video/vittoria-solitario.mp4', title: 'Vittoria del Cacciatore' }
};

export function buildTvClipInfo(mode, customVideo, customTitle, killTarget, exileTarget) {
  var m = String(mode || '').trim().toLowerCase();
  if (!m || m === 'idle') return null;

  var mapped = TV_CLIPS[m];
  var rawSrc = String(customVideo || (mapped ? mapped.file : '') || '').trim();
  if (!rawSrc && m) {
    rawSrc = 'video/' + m.replace(/^video\//i, '').replace(/\.mp4$/i, '') + '.mp4';
  }
  if (!rawSrc) return null;

  var src = (/^https?:\/\//i.test(rawSrc) || rawSrc.indexOf('video/') === 0)
    ? rawSrc
    : ('video/' + rawSrc.replace(/^\.\//, ''));

  var title = String(customTitle || (mapped ? mapped.title : 'Annuncio Regia TV')).trim();
  var protagonist = (m === 'kill' || m === 'eliminazione')
    ? String(killTarget || '').trim()
    : ((m === 'exile' || m === 'esilio') ? String(exileTarget || '').trim() : '');

  return { src: src, title: title, protagonist: protagonist };
}

export function triggerAutoplayIfNewTick(state, lastPlayedTickRef) {
  var tick = Number(state.tvRevealTick || 0);
  if (!state.tvMode || state.tvMode === 'idle') return;
  if (state.dismissedTick === tick || lastPlayedTickRef.value === tick) return;

  var vid = document.getElementById('player-popup-video');
  if (!vid) return;

  lastPlayedTickRef.value = tick;
  try { vid.currentTime = 0; } catch (_e) {}
  var promise = vid.play();
  if (promise && typeof promise.catch === 'function') {
    promise.catch(function () {
      // Se il browser blocca l'autoplay, l'utente può cliccare "Avvia Video" nel modale
    });
  }
}