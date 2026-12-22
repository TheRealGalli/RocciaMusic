// RocciaMusic.com: a persistent music player, separate from decorative media.
(function () {
  const intro = document.getElementById('intro');
  const slash = intro ? intro.querySelector('.slash') : null;
  const audio = document.getElementById('music-audio');
  const formatTime = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  };
  // One album slot per song. Versions share its controls, never its position.
  const incoming = new URL(location.href).searchParams.get('track');
  const albumSlots = Array.from(document.querySelectorAll('.giradischi-item:not([data-unreleased])'), (item, slotIndex) => {
    const controls = {
      item, slotIndex,
      button: item.querySelector('.track-play-btn'),
      fill: item.querySelector('.track-progress-fill'),
      time: item.querySelector('.track-time-current'),
      total: item.querySelector('.track-time-duration')
    };
    return Array.from(item.querySelectorAll('.track-source'), (source) => {
      const card = source.closest('.version-card');
      return {
        ...controls, card,
        id: card?.dataset.version || item.dataset.trackId,
        title: card?.dataset.title || item.dataset.title || item.querySelector('.track-title').textContent.trim(),
        src: source.content.querySelector('audio').getAttribute('src'),
        duration: Number(source.dataset.duration) || 0,
        position: 0
      };
    });
  });
  // Keep the choice on this page even if the mobile browser reloads it after standby.
  // A fresh visit uses the front card, and a shared link always wins.
  const rememberVersion = (track) => {
    try {
      const versions = { ...history.state?.albumVersions, [track.item.dataset.trackId]: track.id };
      history.replaceState({ ...history.state, albumVersions: versions }, '');
    } catch (_) {} // Playback still works if the browser blocks history updates.
  };
  const tracks = albumSlots.map((versions) => {
    if (versions.length === 1) return versions[0];
    const linked = versions.find(v => v.id === incoming);
    if (linked) {
      rememberVersion(linked);
      return linked;
    }
    const saved = history.state?.albumVersions?.[versions[0].item.dataset.trackId];
    return versions.find(v => v.id === saved) || versions.find(v => v.card?.classList.contains('is-front')) || versions[0];
  });
  let currentTrack = null;
  let pendingSeek = null;
  let wantsPlayback = false;
  let playRequest = 0;
  let lastSyncSec = -1;
  // Self-healing: a mobile network or Bluetooth hiccup must not silently end the session.
  const STALL_LIMIT_MS = 15000;
  const MAX_RECOVERIES = 4;
  let recoveries = 0;
  let lastProgressAt = 0;
  let lastProgressTime = -1;
  let prefetchedNext = null;
  let recoveredAt = 0;
  let retryTimer = null;
  let recoverWhenVisible = false; // A failure seen in standby, to repair once back on screen.
  let sourceBroken = false; // Gave up on this load: the next Play must start a fresh one.
  const clearRetry = () => { clearTimeout(retryTimer); retryTimer = null; };
  const markProgress = () => { lastProgressAt = Date.now(); lastProgressTime = audio.currentTime; };

  // Scrive nel DOM solo i valori cambiati: timeupdate arriva più volte al secondo.
  const renderProgress = (track) => {
    const width = `${track.duration ? Math.min(100, track.position / track.duration * 100) : 0}%`;
    const time = formatTime(track.position);
    const total = formatTime(track.duration);
    if (track.fill && track.shownWidth !== width) { track.shownWidth = width; track.fill.style.width = width; }
    if (track.time && track.shownTime !== time) { track.shownTime = time; track.time.textContent = time; }
    if (track.total && track.shownTotal !== total) { track.shownTotal = total; track.total.textContent = total; }
  };
  const updatePlayState = (track, playing) => {
    track.item.classList.toggle('is-playing', playing);
    track.button?.setAttribute('title', playing ? 'Pausa' : 'Play');
    track.button?.setAttribute('aria-label', `${playing ? 'Pausa' : 'Riproduci'} ${track.title}`);
    track.button?.setAttribute('aria-pressed', String(playing));
    if (track.card) {
      track.card.setAttribute('aria-label', track.button.getAttribute('aria-label'));
      track.card.title = playing ? 'Pausa' : 'Riproduci';
    }
  };
  const setPlaybackState = (state) => {
    try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state; } catch (_) {}
  };
  const syncPositionState = () => {
    if (!currentTrack || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    try {
      navigator.mediaSession?.setPositionState?.({
        duration: audio.duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(audio.duration, Math.max(0, pendingSeek ?? audio.currentTime))
      });
    } catch (_) {}
  };
  const setMediaSession = () => {
    if (!currentTrack || !('mediaSession' in navigator)) return;
    try {
      if (typeof MediaMetadata === 'function') {
        const artwork = new URL(`giradischi/artwork/${currentTrack.id}.jpg`, document.baseURI);
        const cover = currentTrack.card?.querySelector('img');
        if (cover) artwork.search = new URL(cover.src).search;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: 'RocciaMusic.com',
          album: 'SUPERPERSONA',
          // The files really are 512x512 JPEGs. Do not advertise fictitious sizes.
          artwork: [{
            src: artwork.href,
            sizes: '512x512',
            type: 'image/jpeg'
          }]
        });
      }
    } catch (_) {}
    setPlaybackState(audio.paused ? 'paused' : 'playing');
    syncPositionState();
  };
  const preparePlayback = () => {
    // Synchronous: the hero must relinquish its media element before audio.play().
    window.dispatchEvent(new Event('rocciamusic:beforeplay'));
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {} // Older browsers can play without Audio Session API support.
  };
  const showPlaybackError = (track, error) => {
    if (error?.name === 'AbortError') return; // A new selection cancelled an old play.
    let message = track.item.querySelector('.track-playback-error');
    if (!message) {
      message = document.createElement('p');
      message.className = 'track-playback-error';
      message.setAttribute('role', 'status');
      track.item.append(message);
    }
    message.textContent = error?.name === 'NotAllowedError'
      ? 'Tocca Play per avviare la musica.'
      : 'Non riesco a riprodurre il brano. Tocca Play per riprovare.';
  };
  const applyPendingSeek = () => {
    if (pendingSeek == null || !Number.isFinite(audio.duration) || audio.readyState < 1) return;
    const target = Math.min(pendingSeek, Math.max(0, audio.duration - 0.25));
    try { audio.currentTime = target; } catch (_) {}
  };
  const seekTrack = (track, seconds) => {
    if (!Number.isFinite(seconds)) return;
    track.position = Math.max(0, Math.min(seconds, Math.max(0, track.duration - 0.25)));
    if (track === currentTrack) {
      pendingSeek = track.position;
      applyPendingSeek();
      syncPositionState();
    }
    renderProgress(track);
  };
  const pause = () => {
    wantsPlayback = false;
    ++playRequest;
    clearRetry();
    audio.pause();
    if (currentTrack) updatePlayState(currentTrack, false);
    setPlaybackState('paused');
    syncPositionState();
    // Keep the selected track and artwork so lock-screen Play resumes it.
  };
  const loadTrack = (track, restart, preload) => {
    if (currentTrack) {
      currentTrack.position = pendingSeek ?? (audio.ended ? 0 : audio.currentTime);
      updatePlayState(currentTrack, false);
      renderProgress(currentTrack);
    }
    currentTrack = track;
    recoverWhenVisible = false;
    prefetchedNext = null;
    audio.dataset.track = track.id;
    pendingSeek = restart ? 0 : track.position;
    audio.src = track.src;
    audio.preload = preload;
    audio.load();
    lastSyncSec = -1;
  };
  const playTrack = (track, restart = false) => {
    if (!track) return;
    preparePlayback();
    clearRetry();
    const request = ++playRequest;
    if (currentTrack !== track) {
      loadTrack(track, restart, 'auto');
    } else if (audio.error || sourceBroken) {
      // A failed or dead load cannot recover by itself: reload the same song at its position.
      pendingSeek = restart ? 0 : (pendingSeek ?? track.position);
      audio.src = track.src;
      audio.load();
    } else if (restart || audio.ended) {
      pendingSeek = 0;
      track.position = 0;
    }
    wantsPlayback = true;
    watchStalls();
    recoveries = 0;
    sourceBroken = false;
    track.item.querySelector('.track-playback-error')?.remove();
    applyPendingSeek();
    markProgress();
    setMediaSession();
    // Call in the original tap/transport/ended handler, without an async prefetch.
    audio.play().catch((error) => {
      if (request !== playRequest) return;
      wantsPlayback = false;
      updatePlayState(track, false);
      setPlaybackState('paused');
      showPlaybackError(track, error);
    });
  };
  const failPlayback = (track, error) => {
    clearRetry();
    wantsPlayback = false;
    ++playRequest;
    sourceBroken = true;
    if (!audio.paused) audio.pause();
    updatePlayState(track, false);
    setPlaybackState('paused');
    showPlaybackError(track, error);
  };
  // Reload the same source at the saved position on the element already unlocked by
  // the first tap: iOS and Android allow it in standby, like the automatic next track.
  const reload = () => {
    const track = currentTrack;
    preparePlayback();
    recoveries += 1;
    recoveredAt = Date.now();
    const request = ++playRequest;
    if (pendingSeek == null) pendingSeek = track.position;
    audio.src = track.src;
    audio.load();
    markProgress();
    audio.play().catch((error) => {
      if (request !== playRequest || error?.name === 'AbortError') return;
      failPlayback(track, error);
    });
  };
  // true: a retry ran or is scheduled. false: no retries left, the caller shows the error.
  // The first retry is immediate (timers may be frozen in standby), later ones back off.
  const recover = () => {
    if (!currentTrack || !wantsPlayback) return false;
    // Hidden page or locked phone: never touch the element there. A reload without a tap
    // is refused in standby and would end the music. Wait until the page is back on screen.
    if (document.hidden) { clearRetry(); recoverWhenVisible = true; return true; }
    if (retryTimer) return true;
    if (recoveries >= MAX_RECOVERIES) return false;
    if (!recoveries) { reload(); return true; }
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!currentTrack || !wantsPlayback) return;
      if (document.hidden) { recoverWhenVisible = true; return; }
      // Healed by itself while waiting: do not interrupt music that is playing again.
      if (!audio.error && !audio.paused && audio.readyState >= 3) return;
      reload();
    }, 1500 * (recoveries + 1));
    return true;
  };
  // Playback that "plays" without advancing is a stalled download: retry it.
  const checkStall = () => {
    // Never judge a stall while the page is hidden or the phone is locked: timers and
    // currentTime are throttled there, and a reload without a tap would stop the music.
    if (document.hidden) { markProgress(); return; }
    if (!currentTrack || !wantsPlayback || audio.paused || audio.ended) return;
    if (audio.currentTime !== lastProgressTime) { markProgress(); return; }
    if (Date.now() - lastProgressAt > STALL_LIMIT_MS && audio.readyState < 3 && !recover()) failPlayback(currentTrack);
  };
  // Il controllo parte solo al primo Play: chi non ascolta non tiene timer attivi.
  let stallWatch = null;
  const watchStalls = () => { if (!stallWatch) stallWatch = setInterval(checkStall, 3000); };
  // A transport step always crosses a song boundary, even for a multi-version song.
  const adjacentTrack = (offset) => {
    const index = currentTrack?.slotIndex ?? (offset > 0 ? -1 : 0);
    return tracks[(index + offset + tracks.length) % tracks.length];
  };
  // Warm the CDN and connection for the next song, so the automatic change in standby
  // does not start from a cold request. Only the beginning: no whole-album downloads.
  const prefetchNext = () => {
    if (!currentTrack || !Number.isFinite(audio.duration)) return;
    if (audio.duration - audio.currentTime > 30 || navigator.connection?.saveData) return;
    const next = adjacentTrack(1);
    if (!next || next === currentTrack || next === prefetchedNext || typeof fetch !== 'function') return;
    prefetchedNext = next;
    try {
      fetch(next.src, { headers: { Range: 'bytes=0-393215' }, priority: 'low' })
        .then((response) => (response.status === 206 ? response.arrayBuffer() : response.body?.cancel()))
        .catch(() => {});
    } catch (_) {}
  };

  const advance = (offset) => {
    if (!tracks.length) return;
    playTrack(adjacentTrack(offset), true);
  };

  // Register once: transport handlers always use the current track on this element.
  const handlers = {
    play: () => playTrack(currentTrack || tracks[0]),
    pause,
    stop: () => { pause(); if (currentTrack) seekTrack(currentTrack, 0); },
    seekbackward: (details) => { if (currentTrack) seekTrack(currentTrack, (pendingSeek ?? audio.currentTime) - (details.seekOffset || 10)); },
    seekforward: (details) => { if (currentTrack) seekTrack(currentTrack, (pendingSeek ?? audio.currentTime) + (details.seekOffset || 10)); },
    seekto: (details) => { if (currentTrack) seekTrack(currentTrack, details.seekTime); },
    nexttrack: () => advance(1),
    previoustrack: () => advance(-1)
  };
  if ('mediaSession' in navigator) {
    Object.entries(handlers).forEach(([action, handler]) => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch (_) {}
    });
  }

  audio.addEventListener('loadedmetadata', () => {
    if (!currentTrack) return;
    if (Number.isFinite(audio.duration)) currentTrack.duration = audio.duration;
    applyPendingSeek();
    renderProgress(currentTrack);
    syncPositionState();
  });
  audio.addEventListener('play', () => {
    if (!currentTrack || audio.paused) return;
    wantsPlayback = true;
    updatePlayState(currentTrack, true);
    setMediaSession();
  });
  audio.addEventListener('playing', () => {
    if (!currentTrack || audio.paused) return;
    applyPendingSeek();
    wantsPlayback = true;
    updatePlayState(currentTrack, true);
    setMediaSession();
  });
  audio.addEventListener('pause', () => {
    // load() when changing songs may queue a pause from the previous resource.
    if (!currentTrack || !audio.paused || audio.ended) return;
    wantsPlayback = false;
    updatePlayState(currentTrack, false);
    setPlaybackState('paused');
    syncPositionState();
  });
  audio.addEventListener('timeupdate', () => {
    if (!currentTrack || !audio.readyState) return;
    if (audio.currentTime !== lastProgressTime) {
      // Steady progress after a retry means the connection is healthy again.
      if (recoveries && Date.now() - recoveredAt > 20000) recoveries = 0;
      markProgress();
    }
    prefetchNext();
    currentTrack.position = pendingSeek ?? audio.currentTime;
    // A pagina nascosta (schermo bloccato) niente DOM: si aggiorna al ritorno.
    if (!document.hidden) renderProgress(currentTrack);
    const second = Math.floor(audio.currentTime);
    if (second !== lastSyncSec) { lastSyncSec = second; syncPositionState(); }
  });
  audio.addEventListener('seeked', () => {
    if (pendingSeek != null && Math.abs(audio.currentTime - pendingSeek) < 0.5 && !audio.paused) pendingSeek = null;
    if (currentTrack) { currentTrack.position = pendingSeek ?? audio.currentTime; renderProgress(currentTrack); }
    syncPositionState();
  });
  audio.addEventListener('ratechange', syncPositionState);
  audio.addEventListener('ended', () => {
    if (!currentTrack || !audio.ended) return;
    currentTrack.position = 0;
    pendingSeek = null;
    updatePlayState(currentTrack, false);
    renderProgress(currentTrack);
    // No timer: background tabs can freeze timers. Reuse the unlocked element.
    advance(1);
  });
  audio.addEventListener('error', () => {
    if (!currentTrack || !audio.error) return;
    // Network/decoding failures of a good file are transient: resume where it stopped.
    if (audio.error.code !== 1 && recover()) return;
    failPlayback(currentTrack, audio.error);
  });

  albumSlots.forEach((versions, index) => {
    let track = tracks[index];
    const { item } = track;
    const toggle = () => {
      if (track === currentTrack && (wantsPlayback || !audio.paused)) pause();
      else playTrack(track);
    };
    const showVersion = () => {
      if (track.card) {
        item.dataset.activeVersion = track.id;
        const title = item.querySelector('.track-title');
        const label = document.createElement('span');
        label.textContent = track.title;
        title.replaceChildren(label);
        title.dataset.altTitle = versions.find(version => version !== track)?.title || '';
        for (const version of versions) {
          version.card.classList.toggle('is-front', version === track);
          if (version !== track) {
            version.card.title = 'Porta davanti ' + version.title;
            version.card.setAttribute('aria-label', version.card.title);
          }
        }
        // The last rendered values belong to the other version.
        track.shownWidth = track.shownTime = track.shownTotal = null;
        item.dispatchEvent(new CustomEvent('rocciamusic:version'));
      }
      renderProgress(track);
      updatePlayState(track, track === currentTrack && wantsPlayback);
    };
    showVersion();
    track.button?.addEventListener('click', (event) => { event.stopPropagation(); toggle(); });
    if (track.card) {
      versions.forEach((version) => version.card.addEventListener('click', () => {
        if (version === track) return toggle();
        const active = currentTrack === track;
        tracks[index] = track = version;
        rememberVersion(track);
        item.querySelector('.track-playback-error')?.remove();
        if (active && wantsPlayback) {
          playTrack(track);
        } else if (active) {
          clearRetry();
          ++playRequest;
          sourceBroken = recoverWhenVisible = false;
          loadTrack(track, false, 'metadata');
          setMediaSession();
        }
        if (!active && wantsPlayback) prefetchNext();
        showVersion();
      }));
    } else {
      item.querySelector('.giradischi-vinyl-wrap')?.addEventListener('click', toggle);
    }
    item.querySelector('.track-progress-bar')?.addEventListener('click', (event) => {
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      if (!rect.width || !track.duration) return;
      seekTrack(track, Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * track.duration);
    });
  });

  // Never unload, pause or restart music just because Safari becomes hidden.
  document.addEventListener('visibilitychange', () => {
    markProgress(); // The stall clock restarts on every change of visibility.
    if (!currentTrack) return;
    if (!document.hidden && recoverWhenVisible) {
      recoverWhenVisible = false;
      // Still broken now that the page is back: repair it. Music that kept playing is left alone.
      if (wantsPlayback && !audio.ended && (audio.error || (audio.paused && audio.readyState < 3))) { recoveries = 0; recover(); }
    }
    if (!document.hidden) { renderProgress(currentTrack); setMediaSession(); }
    else syncPositionState();
  });
  window.addEventListener('pageshow', () => { if (currentTrack) setMediaSession(); });
  // Back online after a dead zone: resume a session that the network interrupted.
  window.addEventListener('online', () => {
    if (!wantsPlayback || !currentTrack || audio.ended) return;
    const stuck = audio.error || (audio.readyState < 3 && Date.now() - lastProgressAt > 3000);
    if (!stuck) return;
    clearRetry();
    recoveries = 0;
    recover();
  });

  // Respect reduced motion settings
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Intro animation: katana slash reveals website
  const runIntro = () => {
    if (!intro || !slash || typeof window.anime === 'undefined' || mq.matches) {
      if (intro) intro.classList.add('is-hidden');
      return;
    }
    const tl = window.anime.timeline({ autoplay: true });
    window.anime.set(slash, { rotate: 28, scaleY: 0, scaleX: 1, opacity: 1, translateX: '-55vw' });
    tl.add({
      targets: slash,
      scaleY: [0, 1.2, 0.9, 1],
      duration: 140,
      easing: 'easeOutQuad'
    })
    .add({
      targets: slash,
      translateX: ['-55vw', '55vw'],
      duration: 360,
      easing: 'easeInOutCubic',
      boxShadow: ['0 0 24px rgba(0,255,170,.8), 0 0 64px rgba(0,255,170,.5)','0 0 6px rgba(0,255,170,.4), 0 0 12px rgba(0,255,170,.25)']
    })
    .add({
      targets: '#intro',
      opacity: [1, 0],
      duration: 420,
      easing: 'easeOutQuad',
      complete: () => { intro.classList.add('is-hidden'); }
    }, '-=120');
  };

  // Run intro immediately
  runIntro();
  setTimeout(() => { if (intro && !intro.classList.contains('is-hidden')) intro.classList.add('is-hidden'); }, 2500);
})();
