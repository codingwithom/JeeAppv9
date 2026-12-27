/* ============================================================================
   StudE Custom YouTube-Style HTML5 Video Player
   Replaces native browser .mp4 controls with a sleek, fast, keyboard-enabled
   custom player: seek bar + buffer bar + hover preview, play/pause, ±10s skip,
   volume slider, speed selector (0.5x–2x), PiP, fullscreen & auto-hide UI.
   ============================================================================ */
(function () {
  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return m + ':' + String(s).padStart(2, '0');
  }

  function injectStyles() {
    if (document.getElementById('stude-yt-player-styles')) return;
    const style = document.createElement('style');
    style.id = 'stude-yt-player-styles';
    style.textContent = `
      .ytp-wrap { position: relative; width: 100%; background: #000; border-radius: 16px; overflow: hidden; user-select: none; font-family: Inter, system-ui, sans-serif; box-shadow: 0 20px 60px rgba(0,0,0,0.45); aspect-ratio: 16/9; max-height: 74vh; }
      .ytp-wrap video { width: 100%; height: 100%; display: block; object-fit: contain; background: #000; cursor: pointer; }
      .ytp-spinner { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: 0; transition: opacity 0.2s; }
      .ytp-wrap.is-buffering .ytp-spinner { opacity: 1; }
      .ytp-spinner-ring { width: 52px; height: 52px; border-radius: 50%; border: 4px solid rgba(255,255,255,0.2); border-top-color: #ff2d2d; animation: ytp-spin 0.8s linear infinite; }
      @keyframes ytp-spin { to { transform: rotate(360deg); } }
      .ytp-big-play { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.22); cursor: pointer; transition: opacity 0.2s; }
      .ytp-wrap.is-playing .ytp-big-play { opacity: 0; pointer-events: none; }
      .ytp-big-play-btn { width: 72px; height: 50px; border-radius: 14px; background: rgba(255,0,0,0.92); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 8px 30px rgba(0,0,0,0.5); transition: transform 0.16s ease, background 0.16s ease; }
      .ytp-big-play:hover .ytp-big-play-btn { transform: scale(1.08); background: #ff0000; }
      .ytp-skip-badge { position: absolute; top: 50%; transform: translateY(-50%); padding: 10px 16px; border-radius: 999px; background: rgba(0,0,0,0.65); color: #fff; font-weight: 700; font-size: 13px; pointer-events: none; opacity: 0; transition: opacity 0.2s; }
      .ytp-skip-badge.left { left: 16%; }
      .ytp-skip-badge.right { right: 16%; }
      .ytp-skip-badge.show { opacity: 1; }
      .ytp-controls { position: absolute; inset-x: 0; bottom: 0; left: 0; right: 0; padding: 28px 14px 10px; background: linear-gradient(transparent, rgba(0,0,0,0.72) 45%, rgba(0,0,0,0.92)); opacity: 0; transform: translateY(6px); transition: opacity 0.22s ease, transform 0.22s ease; }
      .ytp-wrap.show-controls .ytp-controls, .ytp-wrap:not(.is-playing) .ytp-controls { opacity: 1; transform: translateY(0); }
      .ytp-progress { position: relative; height: 14px; display: flex; align-items: center; cursor: pointer; margin-bottom: 6px; }
      .ytp-track { position: relative; width: 100%; height: 4px; border-radius: 999px; background: rgba(255,255,255,0.25); transition: height 0.15s ease; }
      .ytp-progress:hover .ytp-track { height: 6px; }
      .ytp-buffered { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 999px; background: rgba(255,255,255,0.42); }
      .ytp-played { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 999px; background: #ff2d2d; }
      .ytp-thumb { position: absolute; top: 50%; transform: translate(-50%, -50%) scale(0); width: 14px; height: 14px; border-radius: 50%; background: #ff2d2d; box-shadow: 0 0 8px rgba(0,0,0,0.6); transition: transform 0.12s ease; }
      .ytp-progress:hover .ytp-thumb { transform: translate(-50%, -50%) scale(1); }
      .ytp-tooltip { position: absolute; bottom: 18px; transform: translateX(-50%); padding: 3px 7px; border-radius: 6px; background: rgba(0,0,0,0.85); color: #fff; font-size: 11px; font-weight: 600; pointer-events: none; opacity: 0; white-space: nowrap; }
      .ytp-progress:hover .ytp-tooltip { opacity: 1; }
      .ytp-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #fff; }
      .ytp-left, .ytp-right { display: flex; align-items: center; gap: 6px; }
      .ytp-btn { width: 34px; height: 34px; border-radius: 8px; border: 0; background: transparent; color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-size: 14px; transition: background 0.15s; }
      .ytp-btn:hover { background: rgba(255,255,255,0.16); }
      .ytp-time { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; margin-left: 4px; opacity: 0.92; }
      .ytp-vol { width: 72px; accent-color: #ff2d2d; cursor: pointer; height: 4px; }
      .ytp-speed { background: rgba(255,255,255,0.14); color: #fff; border: 1px solid rgba(255,255,255,0.2); border-radius: 8px; padding: 3px 6px; font-size: 11px; font-weight: 700; cursor: pointer; outline: none; }
      .ytp-speed option { color: #111; background: #fff; }
      .ytp-title { position: absolute; top: 0; left: 0; right: 0; padding: 12px 16px; background: linear-gradient(rgba(0,0,0,0.75), transparent); color: #fff; font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0; transition: opacity 0.22s; pointer-events: none; }
      .ytp-wrap.show-controls .ytp-title, .ytp-wrap:not(.is-playing) .ytp-title { opacity: 1; }
      .ytp-error { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(0,0,0,0.88); color: #fff; text-align: center; padding: 20px; }
      .ytp-wrap.is-error .ytp-error { display: flex; }
      .ytp-wrap:fullscreen { border-radius: 0; max-height: 100vh; }
    `;
    document.head.appendChild(style);
  }

  function createYTPlayer(container, options) {
    injectStyles();
    const opts = options || {};
    const src = opts.src || '';
    const title = opts.title || '';
    const autoplay = opts.autoplay !== false;

    const wrap = document.createElement('div');
    wrap.className = 'ytp-wrap show-controls';
    wrap.tabIndex = 0;

    wrap.innerHTML =
      '<video playsinline preload="metadata"></video>' +
      (title ? '<div class="ytp-title"></div>' : '') +
      '<div class="ytp-spinner"><div class="ytp-spinner-ring"></div></div>' +
      '<div class="ytp-big-play"><div class="ytp-big-play-btn"><i class="fa-solid fa-play" style="margin-left:3px;"></i></div></div>' +
      '<div class="ytp-skip-badge left">-10s</div>' +
      '<div class="ytp-skip-badge right">+10s</div>' +
      '<div class="ytp-error">' +
      '  <i class="fa-solid fa-triangle-exclamation" style="font-size:28px;color:#fbbf24;"></i>' +
      '  <div style="font-size:13px;font-weight:700;">Video failed to load</div>' +
      '  <button type="button" class="ytp-retry" style="padding:7px 16px;border-radius:10px;border:0;background:#ff2d2d;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">Retry Stream</button>' +
      '</div>' +
      '<div class="ytp-controls">' +
      '  <div class="ytp-progress">' +
      '    <div class="ytp-track">' +
      '      <div class="ytp-buffered" style="width:0%"></div>' +
      '      <div class="ytp-played" style="width:0%"></div>' +
      '      <div class="ytp-thumb" style="left:0%"></div>' +
      '    </div>' +
      '    <div class="ytp-tooltip" style="left:0%">0:00</div>' +
      '  </div>' +
      '  <div class="ytp-row">' +
      '    <div class="ytp-left">' +
      '      <button type="button" class="ytp-btn ytp-play" title="Play/Pause (Space)"><i class="fa-solid fa-play"></i></button>' +
      '      <button type="button" class="ytp-btn ytp-back" title="Back 10s (←)"><i class="fa-solid fa-rotate-left"></i></button>' +
      '      <button type="button" class="ytp-btn ytp-fwd" title="Forward 10s (→)"><i class="fa-solid fa-rotate-right"></i></button>' +
      '      <button type="button" class="ytp-btn ytp-mute" title="Mute (M)"><i class="fa-solid fa-volume-high"></i></button>' +
      '      <input type="range" class="ytp-vol" min="0" max="1" step="0.05" value="1" />' +
      '      <span class="ytp-time">0:00 / 0:00</span>' +
      '    </div>' +
      '    <div class="ytp-right">' +
      '      <select class="ytp-speed" title="Playback speed">' +
      '        <option value="0.5">0.5x</option>' +
      '        <option value="0.75">0.75x</option>' +
      '        <option value="1" selected>1x</option>' +
      '        <option value="1.25">1.25x</option>' +
      '        <option value="1.5">1.5x</option>' +
      '        <option value="2">2x</option>' +
      '      </select>' +
      '      <button type="button" class="ytp-btn ytp-pip" title="Picture in Picture"><i class="fa-solid fa-clone"></i></button>' +
      '      <button type="button" class="ytp-btn ytp-fs" title="Fullscreen (F)"><i class="fa-solid fa-expand"></i></button>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    const video = wrap.querySelector('video');
    video.src = src;
    if (title) wrap.querySelector('.ytp-title').textContent = title;

    const btnPlay = wrap.querySelector('.ytp-play');
    const bigPlay = wrap.querySelector('.ytp-big-play');
    const btnMute = wrap.querySelector('.ytp-mute');
    const volSlider = wrap.querySelector('.ytp-vol');
    const timeEl = wrap.querySelector('.ytp-time');
    const progress = wrap.querySelector('.ytp-progress');
    const playedBar = wrap.querySelector('.ytp-played');
    const bufBar = wrap.querySelector('.ytp-buffered');
    const thumb = wrap.querySelector('.ytp-thumb');
    const tooltip = wrap.querySelector('.ytp-tooltip');
    const speedSel = wrap.querySelector('.ytp-speed');
    const btnFs = wrap.querySelector('.ytp-fs');
    const btnPip = wrap.querySelector('.ytp-pip');
    const skipL = wrap.querySelector('.ytp-skip-badge.left');
    const skipR = wrap.querySelector('.ytp-skip-badge.right');

    let hideTimer;
    const pokeControls = () => {
      wrap.classList.add('show-controls');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (!video.paused) wrap.classList.remove('show-controls');
      }, 2600);
    };

    const flashSkip = (dir) => {
      const el = dir < 0 ? skipL : skipR;
      el.classList.add('show');
      setTimeout(() => el.classList.remove('show'), 550);
    };

    const togglePlay = () => {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
      pokeControls();
    };

    const syncUI = () => {
      wrap.classList.toggle('is-playing', !video.paused);
      btnPlay.innerHTML = video.paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
      const dur = video.duration || 0;
      const cur = video.currentTime || 0;
      const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
      playedBar.style.width = pct + '%';
      thumb.style.left = pct + '%';
      timeEl.textContent = fmtTime(cur) + ' / ' + fmtTime(dur);
      if (video.buffered && video.buffered.length && dur > 0) {
        const bufEnd = video.buffered.end(video.buffered.length - 1);
        bufBar.style.width = Math.min(100, (bufEnd / dur) * 100) + '%';
      }
      btnMute.innerHTML = (video.muted || video.volume === 0)
        ? '<i class="fa-solid fa-volume-xmark"></i>'
        : video.volume < 0.5
        ? '<i class="fa-solid fa-volume-low"></i>'
        : '<i class="fa-solid fa-volume-high"></i>';
    };

    const seekFromEvent = (e) => {
      const rect = progress.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      if (video.duration) video.currentTime = frac * video.duration;
      tooltip.style.left = (frac * 100) + '%';
      tooltip.textContent = fmtTime(frac * (video.duration || 0));
    };

    let dragging = false;
    progress.addEventListener('pointerdown', (e) => { dragging = true; seekFromEvent(e); });
    window.addEventListener('pointermove', (e) => { if (dragging) seekFromEvent(e); });
    window.addEventListener('pointerup', () => { dragging = false; });
    progress.addEventListener('pointermove', (e) => {
      const rect = progress.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      tooltip.style.left = (frac * 100) + '%';
      tooltip.textContent = fmtTime(frac * (video.duration || 0));
    });

    btnPlay.addEventListener('click', togglePlay);
    bigPlay.addEventListener('click', togglePlay);
    video.addEventListener('click', togglePlay);
    video.addEventListener('dblclick', (e) => {
      const rect = video.getBoundingClientRect();
      const leftSide = e.clientX < rect.left + rect.width / 2;
      video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + (leftSide ? -10 : 10)));
      flashSkip(leftSide ? -1 : 1);
    });

    wrap.querySelector('.ytp-back').addEventListener('click', () => {
      video.currentTime = Math.max(0, video.currentTime - 10);
      flashSkip(-1);
    });
    wrap.querySelector('.ytp-fwd').addEventListener('click', () => {
      video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
      flashSkip(1);
    });
    btnMute.addEventListener('click', () => { video.muted = !video.muted; syncUI(); });
    volSlider.addEventListener('input', () => {
      video.volume = parseFloat(volSlider.value);
      video.muted = video.volume === 0;
      syncUI();
    });
    speedSel.addEventListener('change', () => { video.playbackRate = parseFloat(speedSel.value); });
    btnPip.addEventListener('click', () => {
      if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
      else if (video.requestPictureInPicture) video.requestPictureInPicture().catch(() => {});
    });
    btnFs.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
    });
    wrap.querySelector('.ytp-retry').addEventListener('click', () => {
      wrap.classList.remove('is-error');
      const cur = video.currentTime || 0;
      video.src = src + (src.includes('?') ? '&' : '?') + '_r=' + Date.now();
      video.currentTime = cur;
      video.play().catch(() => {});
    });

    wrap.addEventListener('mousemove', pokeControls);
    wrap.addEventListener('keydown', (e) => {
      if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - 5); flashSkip(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); video.currentTime = Math.min(video.duration || 0, video.currentTime + 5); flashSkip(1); }
      else if (e.key === 'm' || e.key === 'M') { video.muted = !video.muted; syncUI(); }
      else if (e.key === 'f' || e.key === 'F') { btnFs.click(); }
    });

    ['play', 'pause', 'timeupdate', 'progress', 'volumechange', 'loadedmetadata'].forEach((ev) => video.addEventListener(ev, syncUI));
    video.addEventListener('waiting', () => wrap.classList.add('is-buffering'));
    video.addEventListener('playing', () => { wrap.classList.remove('is-buffering', 'is-error'); pokeControls(); });
    video.addEventListener('canplay', () => wrap.classList.remove('is-buffering'));
    video.addEventListener('error', () => { wrap.classList.remove('is-buffering'); wrap.classList.add('is-error'); });

    container.innerHTML = '';
    container.appendChild(wrap);
    if (autoplay) video.play().catch(() => {});
    return wrap;
  }

  window.StudEYTPlayer = { create: createYTPlayer };

  function autoMount() {
    document.querySelectorAll('#share-yt-player-mount[data-src]').forEach((el) => {
      if (el.dataset.ytMounted) return;
      el.dataset.ytMounted = '1';
      createYTPlayer(el, {
        src: el.getAttribute('data-src'),
        title: el.getAttribute('data-title') || '',
        autoplay: true,
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
  else autoMount();
})();
