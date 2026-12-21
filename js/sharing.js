// Sharing is deliberately separate from main.js: playback uses its existing play button.
(function () {
  'use strict';

  const items = Array.from(document.querySelectorAll('.giradischi-item:not([data-unreleased])'));
  if (!items.length) return;
  const siteRoot = new URL('.', document.baseURI);
  const trackURL = (id) => new URL(`brani/${id}/`, siteRoot).href;
  const feedback = document.createElement('p');
  feedback.className = 'share-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = true;
  document.body.append(feedback);
  let feedbackTimer;
  let sharing = false;
  const notify = (message) => {
    clearTimeout(feedbackTimer);
    feedback.textContent = message;
    feedback.hidden = false;
    feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 4000);
  };
  const copyLink = async (url) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      notify('Link copiato. Incollalo nella chat.');
    } catch (_) {
      // Only for browsers that offer neither native sharing nor clipboard access.
      window.prompt('Copia il link della traccia:', url);
    }
  };

  items.forEach((item) => {
    const versionId = () => item.dataset.activeVersion || item.dataset.trackId;
    const trackTitle = () => item.dataset.title || item.querySelector('.track-title').textContent.trim();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track-share-btn';
    button.title = 'Condividi traccia';
    button.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg>';
    const actions = document.createElement('div');
    actions.className = 'track-actions';
    const download = document.createElement('a');
    const syncVersion = () => {
      const title = trackTitle();
      const active = item.querySelector('.version-card.is-front') || item;
      const source = active.querySelector('.track-source')?.content.querySelector('audio')?.getAttribute('src');
      button.setAttribute('aria-label', `Condividi ${title}`);
      if (!source) return;
      download.href = source;
      download.download = decodeURIComponent(new URL(source, siteRoot).pathname.split('/').pop());
      download.setAttribute('aria-label', `Scarica ${title} in MP3`);
    };
    syncVersion();
    item.addEventListener('rocciamusic:version', syncVersion);
    if (download.hasAttribute('href')) {
      download.className = 'track-download-btn';
      download.title = 'Scarica MP3';
      download.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>';
      download.addEventListener('click', (event) => event.stopPropagation());
      actions.append(download);
    }
    // A card without its own brani/<id>/ page (e.g. a beat still untitled) is downloadable, not shareable.
    if (!item.hasAttribute('data-no-share')) actions.append(button);
    // Siblings of the vinyl: neither action triggers its playback handler.
    item.classList.add('share-enabled');
    item.prepend(actions);
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      if (sharing) return;
      sharing = true;
      button.disabled = true;
      feedback.hidden = true;
      const url = trackURL(versionId());
      const title = trackTitle();
      try {
        if (typeof navigator.share === 'function') {
          // Called directly during the tap: just the URL and title, no files or extra menu.
          await navigator.share({ title, url });
        } else {
          await copyLink(url);
        }
      } catch (error) {
        if (error.name !== 'AbortError') await copyLink(url);
      } finally {
        sharing = false;
        button.disabled = false;
      }
    });
  });

  // Only a valid incoming track link requests playback. Ordinary visits are unchanged.
  const address = new URL(window.location.href);
  const incoming = address.searchParams.get('track');
  const target = items.find((item) => (item.dataset.activeVersion || item.dataset.trackId) === incoming);
  if (!target) return;
  const audio = document.getElementById('music-audio');
  const play = target.querySelector('.track-play-btn');
  if (!audio || !play) return;
  // The link only says which track to start: the address goes back to the usual one.
  address.searchParams.delete('track');
  try { history.replaceState(history.state, '', address.pathname + address.search + address.hash); } catch (_) {}
  target.classList.add('is-shared-track', 'awaiting-touch');
  // Phones block sound until the visitor touches the page, so there is no button and no notice:
  // the track starts on its own when the browser allows it, otherwise on the first touch anywhere.
  const hideBlockedNotice = () => target.querySelectorAll('.track-playback-error').forEach((n) => n.remove());
  const GESTURES = ['touchend', 'click', 'keydown'];
  const disarm = () => {
    target.classList.remove('awaiting-touch');
    GESTURES.forEach((type) => document.removeEventListener(type, onGesture, true));
  };
  function onGesture(event) {
    // Only a real touch counts: the page's own play.click() below is not the visitor choosing.
    if (!event.isTrusted) return;
    // Already starting: a tap sends touchend and then click, and only the first one plays.
    if (!audio.paused) { disarm(); return; }
    // A tap on any track's own controls does what it says, and the link stops waiting.
    if (event.target.closest && event.target.closest('.track-play-btn, .track-share-btn, .track-download-btn, .track-progress, .giradischi-vinyl-wrap, a, button, input')) { disarm(); return; }
    // A swipe may not unlock sound: the browser refuses, nothing is shown, and the next touch tries again.
    play.click();
  }
  GESTURES.forEach((type) => document.addEventListener(type, onGesture, true));
  const onPlaying = () => {
    disarm();
    hideBlockedNotice();
    audio.removeEventListener('playing', onPlaying);
  };
  audio.addEventListener('playing', onPlaying);
  const intro = document.getElementById('intro');
  if (intro) intro.classList.add('is-hidden');
  requestAnimationFrame(() => target.scrollIntoView({ block: 'center', behavior: 'instant' }));
  play.click();
})();
