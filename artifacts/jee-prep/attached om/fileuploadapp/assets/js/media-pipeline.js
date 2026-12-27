/* ============================================================================
   StudE Fast Media-Loading Pipeline (Web)
   1. Local client-side WebP/JPEG thumbnail generation during upload
      - Images resized to ~420px max dimension
      - Videos captured at 0.8s (or 10% duration) onto offscreen canvas
   2. Persistent IndexedDB cache keyed by driveFileId + md5Checksum
   3. Progressive loading (cached thumb -> /api/thumbs.php -> fallback icon)
   4. Adjacent gallery item prefetching via requestIdleCallback
   5. Clean fallback handling for expired thumbnailLink / auth / CORS / 429
   ============================================================================ */
(function () {
  const DB_NAME = 'stude_media_cache_v1';
  const STORE = 'thumbs';
  const MAX_THUMB_DIM = 420;
  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function cacheKey(driveFileId, md5Checksum) {
    return String(driveFileId || 'unknown') + '_' + String(md5Checksum || 'v1');
  }

  async function idbGet(key) {
    const db = await openDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbSet(key, blob) {
    const db = await openDB();
    if (!db || !blob) return;
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, key);
    } catch {}
  }

  /** Encode canvas to compact WebP (fallback JPEG) */
  function canvasToBlob(canvas, quality) {
    return new Promise((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b && b.size > 0) return resolve(b);
          canvas.toBlob((jb) => resolve(jb || null), 'image/jpeg', quality || 0.78);
        },
        'image/webp',
        quality || 0.76
      );
    });
  }

  /** Generate lightweight thumbnail from an image or video File object on the client */
  async function generateLocalThumbnail(file) {
    if (!file) return null;
    const type = file.type || '';
    const ext = (String(file.name || '').match(/\.([a-zA-Z0-9]+)$/) || ['', ''])[1].toLowerCase();

    // Image resize (~420px max side)
    if (type.startsWith('image/') || /^(png|jpe?g|webp|gif|bmp)$/.test(ext)) {
      return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = async () => {
          try {
            const scale = Math.min(1, MAX_THUMB_DIM / Math.max(img.width || 1, img.height || 1));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const blob = await canvasToBlob(canvas, 0.76);
            URL.revokeObjectURL(url);
            resolve(blob);
          } catch {
            URL.revokeObjectURL(url);
            resolve(null);
          }
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
    }

    // Video frame capture at 0.8s (or 10% of duration)
    if (type.startsWith('video/') || /^(mp4|webm|mov|m4v|mkv)$/.test(ext)) {
      return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'metadata';

        const cleanup = () => {
          try { video.pause(); } catch {}
          video.removeAttribute('src');
          URL.revokeObjectURL(url);
        };

        const timer = setTimeout(() => { cleanup(); resolve(null); }, 7000);

        video.onloadedmetadata = () => {
          const targetTime = video.duration && video.duration > 1.2 ? 0.8 : Math.min(0.5, (video.duration || 0) * 0.1);
          try { video.currentTime = targetTime; } catch { clearTimeout(timer); cleanup(); resolve(null); }
        };

        video.onseeked = async () => {
          clearTimeout(timer);
          try {
            const vw = video.videoWidth || 420;
            const vh = video.videoHeight || 236;
            const scale = Math.min(1, MAX_THUMB_DIM / Math.max(vw, vh));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(vw * scale));
            canvas.height = Math.max(1, Math.round(vh * scale));
            canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
            const blob = await canvasToBlob(canvas, 0.78);
            cleanup();
            resolve(blob);
          } catch {
            cleanup();
            resolve(null);
          }
        };

        video.onerror = () => { clearTimeout(timer); cleanup(); resolve(null); };
        video.src = url;
      });
    }

    return null;
  }

  /** Upload generated thumbnail to backend disk cache & save in local IndexedDB */
  async function uploadAndCacheThumbnail(blob, googleFileId, md5Checksum) {
    if (!blob || !googleFileId) return;
    const key = cacheKey(googleFileId, md5Checksum);
    await idbSet(key, blob);
    try {
      const fd = new FormData();
      fd.append('google_file_id', googleFileId);
      if (md5Checksum) fd.append('md5_checksum', md5Checksum);
      fd.append('thumb', blob, 'thumb.' + (blob.type.includes('webp') ? 'webp' : 'jpg'));
      await fetch('/api/thumbs.php', { method: 'POST', body: fd });
    } catch {}
  }

  /** Progressive thumbnail loader: IndexedDB instant hit -> /api/thumbs.php -> fallback */
  async function loadThumbProgressive(imgEl, info, onFallback) {
    if (!imgEl || !info) return;
    const key = cacheKey(info.google_file_id || info.id, info.md5_checksum || info.size_bytes);
    const cachedBlob = await idbGet(key);
    if (cachedBlob) {
      imgEl.src = URL.createObjectURL(cachedBlob);
      return;
    }

    const remoteUrl = info.thumb_url || (info.ref ? '/api/thumbs.php?ref=' + encodeURIComponent(info.ref) : '');
    if (!remoteUrl) {
      if (onFallback) onFallback();
      return;
    }

    try {
      const res = await fetch(remoteUrl);
      if (res.status === 429 || res.status === 401 || res.status === 403 || !res.ok) {
        if (onFallback) onFallback();
        return;
      }
      const blob = await res.blob();
      if (blob && blob.size > 64) {
        await idbSet(key, blob);
        imgEl.src = URL.createObjectURL(blob);
      } else if (onFallback) {
        onFallback();
      }
    } catch {
      if (onFallback) onFallback();
    }
  }

  /** Prefetch adjacent gallery thumbnails during browser idle time */
  function prefetchAdjacentThumbs(files, currentIndex, radius) {
    if (!Array.isArray(files) || files.length === 0) return;
    const r = radius || 2;
    const schedule = window.requestIdleCallback || ((fn) => setTimeout(fn, 180));
    schedule(async () => {
      for (let d = -r; d <= r; d++) {
        if (d === 0) continue;
        const f = files[currentIndex + d];
        if (!f || !f.thumb_url) continue;
        const mime = f.mime_type || '';
        if (!mime.startsWith('image/') && !mime.startsWith('video/')) continue;
        const key = cacheKey(f.google_file_id || f.id, f.md5_checksum || f.size_bytes);
        const exists = await idbGet(key);
        if (exists) continue;
        try {
          const res = await fetch(f.thumb_url);
          if (res.ok) {
            const blob = await res.blob();
            if (blob && blob.size > 64) await idbSet(key, blob);
          }
        } catch {}
      }
    });
  }

  window.StudEMediaPipeline = {
    generateLocalThumbnail,
    uploadAndCacheThumbnail,
    loadThumbProgressive,
    prefetchAdjacentThumbs,
    cacheKey,
  };
})();
