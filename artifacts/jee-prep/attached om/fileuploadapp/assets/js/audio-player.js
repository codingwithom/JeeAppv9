/**
 * CloudDrive Circular Spectrum Audio Visualizer Preview
 * Inspired by spectrums.png: glowing cyan-to-electric-blue radial capsule bars
 * driven by Web Audio AnalyserNode, a spinning center music icon (tap to play/pause),
 * seekable music length bar, Play/Pause + Download controls, and tap-anywhere-to-close.
 */
(function () {
  let overlayEl = null;
  let audioEl = null;
  let audioCtx = null;
  let analyser = null;
  let sourceNode = null;
  let rafId = null;
  let activeId = null;
  let barHeights = [];
  let freqData = null;
  let fallbackPhase = 0;

  const BAR_COUNT = 72;

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function injectStyles() {
    if (document.getElementById('cd-spectrum-audio-css')) return;
    const style = document.createElement('style');
    style.id = 'cd-spectrum-audio-css';
    style.textContent = `
      @keyframes cdDiscSpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes cdFadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      #cd-audio-modal {
        position: fixed;
        inset: 0;
        z-index: 10300;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 20px 16px;
        gap: 18px;
        background: radial-gradient(circle at center, rgba(6, 18, 42, 0.92) 0%, rgba(2, 6, 14, 0.97) 62%, rgba(0, 0, 0, 0.99) 100%);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        color: #f8fafc;
        animation: cdFadeIn 0.2s ease both;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }
      #cd-audio-modal .csa-stage {
        position: relative;
        width: min(76vw, 340px);
        height: min(76vw, 340px);
        max-width: 360px;
        max-height: 360px;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
      }
      #cd-audio-modal canvas.csa-canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }
      #cd-audio-modal .csa-disc {
        position: relative;
        width: 44%;
        height: 44%;
        border-radius: 50%;
        border: 2px solid rgba(56, 189, 248, 0.55);
        background: radial-gradient(circle at 35% 30%, #0f2952 0%, #040b18 65%, #00040a 100%);
        box-shadow:
          0 0 28px rgba(14, 165, 233, 0.35),
          0 0 60px rgba(37, 99, 235, 0.22),
          inset 0 0 18px rgba(56, 189, 248, 0.18);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #e0f2fe;
        font-size: clamp(28px, 8vw, 44px);
        cursor: pointer;
        pointer-events: auto;
        animation: cdDiscSpin 8s linear infinite;
        animation-play-state: paused;
        transition: box-shadow 0.2s ease, border-color 0.2s ease, transform 0.12s ease;
      }
      #cd-audio-modal .csa-disc::before {
        content: '';
        position: absolute;
        inset: 10px;
        border-radius: 50%;
        border: 1px dashed rgba(56, 189, 248, 0.28);
      }
      #cd-audio-modal .csa-disc.is-playing {
        animation-play-state: running;
        border-color: rgba(34, 211, 238, 0.85);
        box-shadow:
          0 0 36px rgba(34, 211, 238, 0.45),
          0 0 75px rgba(37, 99, 235, 0.32),
          inset 0 0 24px rgba(34, 211, 238, 0.25);
      }
      #cd-audio-modal .csa-disc:active {
        transform: scale(0.96);
      }
      #cd-audio-modal .csa-panel {
        width: 100%;
        max-width: 380px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 14px 18px;
        border-radius: 22px;
        background: rgba(15, 23, 42, 0.62);
        border: 1px solid rgba(56, 189, 248, 0.22);
        box-shadow: 0 14px 40px rgba(0, 0, 0, 0.45);
        pointer-events: auto;
      }
      #cd-audio-modal .csa-title {
        font-size: 14px;
        font-weight: 800;
        text-align: center;
        color: #f0f9ff;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        letter-spacing: 0.01em;
      }
      #cd-audio-modal .csa-seek-row {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 11px;
        font-family: 'Share Tech Mono', ui-monospace, monospace;
        color: #7dd3fc;
      }
      #cd-audio-modal .csa-seek {
        flex: 1;
        -webkit-appearance: none;
        appearance: none;
        height: 5px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.28);
        outline: none;
        cursor: pointer;
      }
      #cd-audio-modal .csa-seek::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #22d3ee;
        box-shadow: 0 0 10px rgba(34, 211, 238, 0.9);
        border: 2px solid #fff;
        cursor: pointer;
      }
      #cd-audio-modal .csa-seek::-moz-range-thumb {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #22d3ee;
        box-shadow: 0 0 10px rgba(34, 211, 238, 0.9);
        border: 2px solid #fff;
        cursor: pointer;
      }
      #cd-audio-modal .csa-actions {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
      }
      #cd-audio-modal .csa-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        height: 42px;
        padding: 0 18px;
        border-radius: 999px;
        border: 1px solid rgba(56, 189, 248, 0.35);
        background: rgba(14, 165, 233, 0.14);
        color: #e0f2fe;
        font-size: 13px;
        font-weight: 700;
        text-decoration: none;
        cursor: pointer;
        transition: transform 0.12s ease, background 0.15s ease, box-shadow 0.15s ease;
      }
      #cd-audio-modal .csa-btn:hover {
        background: rgba(14, 165, 233, 0.25);
        transform: translateY(-1px);
      }
      #cd-audio-modal .csa-btn-primary {
        background: linear-gradient(135deg, #0ea5e9, #2563eb);
        border-color: rgba(125, 211, 252, 0.65);
        color: #fff;
        box-shadow: 0 6px 22px rgba(14, 165, 233, 0.4);
      }
      #cd-audio-modal .csa-hint {
        font-size: 11px;
        color: rgba(148, 163, 184, 0.72);
        letter-spacing: 0.04em;
        text-transform: uppercase;
        font-weight: 600;
        pointer-events: none;
      }
      @media (max-width: 480px) {
        #cd-audio-modal { gap: 14px; padding: 14px 12px; }
        #cd-audio-modal .csa-stage { width: min(82vw, 310px); height: min(82vw, 310px); }
        #cd-audio-modal .csa-panel { padding: 12px 14px; border-radius: 18px; }
        #cd-audio-modal .csa-btn { flex: 1; padding: 0 12px; font-size: 12px; }
      }
    `;
    document.head.appendChild(style);
  }

  function refreshCardIndicators() {
    document.querySelectorAll('[data-file-id]').forEach((card) => {
      const id = card.getAttribute('data-file-id');
      card.classList.toggle('is-playing', activeId !== null && String(id) === String(activeId));
    });
  }

  function setupAnalyser(el) {
    try {
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return;
      if (!audioCtx) audioCtx = new AudioContextCls();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      freqData = new Uint8Array(analyser.frequencyBinCount);

      sourceNode = audioCtx.createMediaElementSource(el);
      sourceNode.connect(analyser);
      analyser.connect(audioCtx.destination);
    } catch (_) {
      analyser = null;
      freqData = null;
    }
  }

  function drawRoundedBar(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
    ctx.fill();
  }

  function stopAndClose() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (_) {}
      sourceNode = null;
    }
    if (analyser) {
      try { analyser.disconnect(); } catch (_) {}
      analyser = null;
    }
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
        audioEl.removeAttribute('src');
        audioEl.load();
      } catch (_) {}
      audioEl = null;
    }
    if (overlayEl) {
      overlayEl.remove();
      overlayEl = null;
    }
    document.removeEventListener('keydown', onKeyDown);
    activeId = null;
    refreshCardIndicators();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && overlayEl) stopAndClose();
    else if (e.key === ' ' && overlayEl && audioEl) {
      e.preventDefault();
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
    }
  }

  function startVisualizer(canvas, discEl) {
    const ctx = canvas.getContext('2d');
    barHeights = new Array(BAR_COUNT).fill(0.06);

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    function frame() {
      if (!overlayEl) return;
      const w = canvas.getBoundingClientRect().width;
      const h = canvas.getBoundingClientRect().height;
      if (Math.abs(canvas.width - Math.round(w * Math.min(window.devicePixelRatio || 1, 2))) > 2) {
        resize();
      }
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const baseRadius = Math.min(w, h) * 0.285;
      const maxBarLen = Math.min(w, h) * 0.205;
      const barWidth = Math.max(2.6, (2 * Math.PI * baseRadius) / (BAR_COUNT * 1.9));

      const isPlaying = audioEl && !audioEl.paused && !audioEl.ended;
      let hasLiveEnergy = false;
      if (isPlaying && analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        for (let k = 0; k < 24; k++) {
          if (freqData[k] > 3) { hasLiveEnergy = true; break; }
        }
      }

      fallbackPhase += isPlaying ? 0.095 : 0.015;
      let bassSum = 0;

      for (let i = 0; i < BAR_COUNT; i++) {
        let target = 0.05;
        if (isPlaying) {
          if (hasLiveEnergy && freqData) {
            // Mirror low-to-mid spectrum symmetrically around the bottom for iconic spectrums.png feel
            const distFromHalf = Math.abs(i - BAR_COUNT / 2) / (BAR_COUNT / 2);
            const bin = Math.min(freqData.length - 1, Math.floor(distFromHalf * 48));
            const raw = freqData[bin] / 255;
            target = Math.max(0.055, Math.pow(raw, 1.35));
          } else {
            // Smooth fallback pulse when browser withholds CORS frequency data
            const a = (i / BAR_COUNT) * Math.PI * 2;
            const wave1 = Math.abs(Math.sin(a * 3 + fallbackPhase));
            const wave2 = Math.abs(Math.cos(a * 5 - fallbackPhase * 1.35));
            const bassBias = Math.pow(Math.max(0, Math.sin(a)), 1.6) * 0.45;
            target = 0.08 + (wave1 * 0.35 + wave2 * 0.25) * (0.55 + bassBias);
          }
        }
        if (i < 10 || i > BAR_COUNT - 10) bassSum += target;
        const prev = barHeights[i];
        barHeights[i] = target > prev ? prev + (target - prev) * 0.48 : prev + (target - prev) * 0.14;
      }

      const bassPulse = Math.min(1, bassSum / 14);
      const radius = baseRadius + bassPulse * 4.5;

      // Subtle inner cyan glow halo matching spectrums.png
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius + maxBarLen * 0.7);
      halo.addColorStop(0, 'rgba(14, 165, 233, 0.0)');
      halo.addColorStop(0.55, `rgba(14, 165, 233, ${0.14 + bassPulse * 0.16})`);
      halo.addColorStop(1, 'rgba(37, 99, 235, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + maxBarLen * 0.7, 0, Math.PI * 2);
      ctx.fill();

      // Render glowing cyan -> electric blue rounded radial bars
      for (let i = 0; i < BAR_COUNT; i++) {
        const angle = (i / BAR_COUNT) * Math.PI * 2 - Math.PI / 2;
        const norm = barHeights[i];
        const len = Math.max(barWidth * 1.25, norm * maxBarLen);

        // Hue sweep from electric cyan (#22d3ee / 192°) to deep blue (#2563eb / 224°)
        const sweep = (Math.sin(angle - Math.PI * 0.15) + 1) / 2;
        const hue = 192 + sweep * 36;
        const light = 48 + Math.min(20, norm * 22);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle + Math.PI / 2);
        ctx.fillStyle = `hsl(${hue.toFixed(0)}, 96%, ${light.toFixed(0)}%)`;
        ctx.shadowColor = `hsla(${hue.toFixed(0)}, 100%, 58%, ${0.65 + norm * 0.3})`;
        ctx.shadowBlur = 10 + norm * 14;
        drawRoundedBar(ctx, -barWidth / 2, -(radius + len), barWidth, len, barWidth / 2);
        ctx.restore();
      }

      if (discEl) {
        const scale = isPlaying ? 1 + bassPulse * 0.055 : 1;
        discEl.style.transform = `scale(${scale.toFixed(3)})`;
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
  }

  function play(track) {
    if (!track || !track.url) return;
    injectStyles();
    stopAndClose();
    activeId = track.id !== undefined ? String(track.id) : null;

    const dlUrl = track.download_url || (track.url + (track.url.includes('?') ? '&' : '?') + 'download=1');
    const shareUrl = track.share_url
      ? (String(track.share_url).startsWith('http') ? track.share_url : (window.location.origin + track.share_url))
      : '';
    const title = track.name || 'Audio Preview';

    overlayEl = document.createElement('div');
    overlayEl.id = 'cd-audio-modal';
    overlayEl.setAttribute('role', 'dialog');
    overlayEl.setAttribute('aria-modal', 'true');
    overlayEl.innerHTML = `
      <div class="csa-stage">
        <canvas class="csa-canvas"></canvas>
        <button type="button" class="csa-disc is-playing" data-csa-toggle aria-label="Play or pause music">
          <i class="fa-solid fa-music"></i>
        </button>
      </div>

      <div class="csa-panel" data-csa-keep>
        <div class="csa-title" title="${esc(title)}">${esc(title)}</div>
        <div class="csa-seek-row">
          <span data-csa-cur>0:00</span>
          <input type="range" min="0" max="100" step="0.1" value="0" class="csa-seek" data-csa-seek aria-label="Seek audio">
          <span data-csa-dur>0:00</span>
        </div>
        <div class="csa-actions">
          <button type="button" class="csa-btn csa-btn-primary" data-csa-playbtn>
            <i class="fa-solid fa-pause"></i><span>Pause</span>
          </button>
          <a class="csa-btn" href="${esc(dlUrl)}" download="${esc(title)}">
            <i class="fa-solid fa-download"></i><span>Download</span>
          </a>
          ${shareUrl ? `<button type="button" class="csa-btn" data-csa-share><i class="fa-solid fa-share-nodes"></i><span>Share</span></button>` : ''}
        </div>
      </div>

      <div class="csa-hint">Tap anywhere outside to close</div>
    `;

    audioEl = new Audio();
    audioEl.crossOrigin = 'anonymous';
    audioEl.preload = 'metadata';
    audioEl.src = track.url;

    const discEl = overlayEl.querySelector('.csa-disc');
    const playBtn = overlayEl.querySelector('[data-csa-playbtn]');
    const shareBtn = overlayEl.querySelector('[data-csa-share]');
    if (shareBtn && shareUrl) {
      shareBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (navigator.share) {
          try {
            await navigator.share({ title, url: shareUrl });
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }
        try {
          await navigator.clipboard.writeText(shareUrl);
        } catch (_) {
          const inp = document.createElement('input');
          inp.value = shareUrl;
          document.body.appendChild(inp);
          inp.select();
          document.execCommand('copy');
          inp.remove();
        }
        const orig = shareBtn.innerHTML;
        shareBtn.innerHTML = '<i class="fa-solid fa-check"></i><span>Copied!</span>';
        setTimeout(() => { if (shareBtn) shareBtn.innerHTML = orig; }, 1600);
      });
    }
    const curEl = overlayEl.querySelector('[data-csa-cur]');
    const durEl = overlayEl.querySelector('[data-csa-dur]');
    const seekEl = overlayEl.querySelector('[data-csa-seek]');
    const canvasEl = overlayEl.querySelector('.csa-canvas');
    let isSeeking = false;

    function syncPlayUI() {
      const playing = audioEl && !audioEl.paused && !audioEl.ended;
      if (discEl) discEl.classList.toggle('is-playing', playing);
      if (playBtn) {
        playBtn.innerHTML = playing
          ? '<i class="fa-solid fa-pause"></i><span>Pause</span>'
          : '<i class="fa-solid fa-play"></i><span>Play</span>';
      }
    }

    function togglePlay(e) {
      if (e) e.stopPropagation();
      if (!audioEl) return;
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
    }

    discEl.addEventListener('click', togglePlay);
    playBtn.addEventListener('click', togglePlay);

    // Prevent clicks inside the control card from closing the overlay;
    // tapping anywhere else closes & stops the preview immediately!
    overlayEl.querySelector('[data-csa-keep]').addEventListener('click', (e) => e.stopPropagation());
    overlayEl.addEventListener('click', () => stopAndClose());

    audioEl.addEventListener('play', syncPlayUI);
    audioEl.addEventListener('pause', syncPlayUI);
    audioEl.addEventListener('ended', () => {
      syncPlayUI();
      if (seekEl) seekEl.value = 0;
      if (curEl) curEl.textContent = '0:00';
    });
    audioEl.addEventListener('loadedmetadata', () => {
      if (durEl) durEl.textContent = fmtTime(audioEl.duration);
    });
    audioEl.addEventListener('timeupdate', () => {
      if (!audioEl) return;
      if (curEl) curEl.textContent = fmtTime(audioEl.currentTime);
      if (durEl && Number.isFinite(audioEl.duration)) durEl.textContent = fmtTime(audioEl.duration);
      if (!isSeeking && seekEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        seekEl.value = ((audioEl.currentTime / audioEl.duration) * 100).toFixed(2);
      }
    });

    seekEl.addEventListener('input', () => {
      isSeeking = true;
      if (audioEl && Number.isFinite(audioEl.duration)) {
        curEl.textContent = fmtTime((Number(seekEl.value) / 100) * audioEl.duration);
      }
    });
    seekEl.addEventListener('change', () => {
      if (audioEl && Number.isFinite(audioEl.duration)) {
        audioEl.currentTime = (Number(seekEl.value) / 100) * audioEl.duration;
      }
      isSeeking = false;
    });

    document.body.appendChild(overlayEl);
    document.addEventListener('keydown', onKeyDown);
    refreshCardIndicators();

    setupAnalyser(audioEl);
    startVisualizer(canvasEl, discEl);
    audioEl.play().catch(() => syncPlayUI());
  }

  window.StudEAudioPlayer = {
    play,
    stop: stopAndClose,
    refreshCardIndicators,
  };
})();
