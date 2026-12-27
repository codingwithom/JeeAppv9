// CloudUpload Offline-First PWA Service Worker + Background Resumable Upload Worker
const CACHE_NAME = 'cloudupload-v13';
const API_CACHE = 'cloudupload-api-v13';
const DB_NAME = 'cd_offline_uploads';
const STORE_NAME = 'jobs';
const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB (multiple of Google Drive's 256 KB)

const PRECACHE_SHELL = [
  '/',
  '/index.php',
  '/public_library.php',
  '/localsend.php',
  '/localsend',
  '/manifest.json',
  '/assets/css/style.css',
  '/assets/css/stude-theme.css?v=5',
  '/assets/css/stude-theme.css',
  '/assets/js/qrcode.min.js',
  '/assets/js/app.js',
  '/assets/js/p2p.js',
  '/assets/js/chart.umd.min.js',
  '/assets/js/vfx.js',
  '/assets/js/stude-nav.js?v=5',
  '/assets/js/drive-actions.js?v=3',
  '/assets/js/explorer-thumbs.js?v=15',
  '/assets/js/share-modal.js?v=3',
  '/assets/js/audio-player.js?v=4',
  '/assets/js/media-pipeline.js',
  '/assets/js/turbo-transfer.js',
  '/assets/js/yt-player.js',
  '/assets/js/offline-uploads.js?v=2',
  '/assets/img/favicon.svg',
  '/assets/img/favicon-32.png',
  '/assets/img/favicon-192.png',
  '/assets/img/apple-touch-icon.png',
  '/assets/img/og-banner.png',
];

const READONLY_API_ACTIONS = ['action=list', 'action=public_library', 'action=folder_tree', 'action=me'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_SHELL.map((url) => cache.add(url).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME && k !== API_CACHE).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// ── IndexedDB helpers shared with offline-uploads.js ────────────────────────
function openUploadDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbGetAll(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function dbPut(db, job) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(job);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function broadcast(msg) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  for (const c of clients) {
    try { c.postMessage(msg); } catch (_) {}
  }
}

function parseGoogleRangeEnd(rangeHeader) {
  if (!rangeHeader) return null;
  const m = String(rangeHeader).match(/bytes=0-(\d+)/i);
  return m ? (parseInt(m[1], 10) + 1) : null;
}

let swQueueRunning = false;

async function processResumableQueue() {
  if (swQueueRunning) return;
  swQueueRunning = true;
  try {
    const db = await openUploadDB();
    const jobs = (await dbGetAll(db)).filter((j) =>
      j && (j.status === 'queued' || j.status === 'paused' || j.status === 'uploading' || j.status === 'error')
    );

    for (const job of jobs) {
      if (!job.file) continue;
      if (job.manualPause || job.status === 'cancelled') continue;
      // Stop infinite retry loops on non-retryable failures
      if (job.status === 'error' && (job.retryCount || 0) >= 3) continue;

      job.status = 'uploading';
      job.lastError = '';
      job.updatedAt = Date.now();
      await dbPut(db, job);
      await broadcast({ type: 'UPLOAD_PROGRESS', jobId: job.id, bytesUploaded: job.bytesUploaded || 0, status: 'uploading' });

      try {
        // 1. Initialize Google Drive resumable upload session if missing
        if (!job.uploadUrl) {
          const initRes = await fetch('/api/upload_init.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: job.name,
              size: job.size,
              mimeType: job.mimeType || 'application/octet-stream',
              folder_id: job.folderId || null,
            }),
          });
          const initData = await initRes.json().catch(() => ({}));
          if (!initRes.ok || !initData || !initData.success || !initData.upload_url) {
            const err = new Error((initData && initData.error) || ('Init HTTP ' + initRes.status));
            err.fatal = (initRes.status >= 400 && initRes.status < 500 && initRes.status !== 429);
            throw err;
          }
          job.uploadUrl = initData.upload_url;
          job.googleAccountId = initData.google_account_id;
          job.shareToken = initData.share_token;
          job.bytesUploaded = 0;
          job.googleFileId = '';
          await dbPut(db, job);
        }

        // 2. Probe exact confirmed byte offset (also catches already-finished sessions!)
        let offset = Number(job.bytesUploaded) || 0;
        let googleFileId = job.googleFileId || '';
        let md5Checksum = job.md5Checksum || '';
        if ((offset > 0 && offset < job.size) || (offset >= job.size && !googleFileId)) {
          try {
            const probeRes = await fetch('/api/upload_chunk.php?upload_url=' + encodeURIComponent(job.uploadUrl), {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Range': 'bytes */' + job.size },
            });
            const probeJson = await probeRes.json().catch(() => ({}));
            if ((probeRes.status === 200 || probeRes.status === 201) && probeJson.id) {
              googleFileId = probeJson.id;
              md5Checksum = probeJson.md5Checksum || md5Checksum;
              offset = job.size;
            } else if (probeRes.status === 404 || probeRes.status === 410) {
              // Resumable session expired — restart cleanly once
              job.uploadUrl = null;
              job.bytesUploaded = 0;
              job.googleFileId = '';
              await dbPut(db, job);
              throw new Error('Upload session expired — please retry.');
            } else {
              const confirmed = parseGoogleRangeEnd(probeRes.headers.get('Range') || probeJson.range);
              if (confirmed !== null) offset = confirmed;
              else if (offset >= job.size && !googleFileId) offset = 0;
            }
          } catch (probeErr) {
            if (offset >= job.size && !googleFileId) throw probeErr;
          }
        }

        // 3. Upload remaining 2 MB chunks from exact saved byte offset using POST relay
        while (offset < job.size) {
          const freshAll = await dbGetAll(db);
          const fresh = freshAll.find((x) => x.id === job.id);
          if (!fresh || fresh.manualPause || fresh.status === 'cancelled') {
            offset = -1;
            break;
          }

          const end = Math.min(job.size, offset + CHUNK_SIZE);
          const chunk = job.file.slice(offset, end);
          const chunkRes = await fetch('/api/upload_chunk.php?upload_url=' + encodeURIComponent(job.uploadUrl), {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Range': `bytes ${offset}-${end - 1}/${job.size}`,
              'Content-Type': job.mimeType || 'application/octet-stream',
            },
            body: chunk,
          });

          const chunkJson = await chunkRes.json().catch(() => ({}));
          if (!chunkRes.ok && chunkRes.status !== 308) {
            const err = new Error((chunkJson && chunkJson.error) || ('Chunk HTTP ' + chunkRes.status));
            err.fatal = (chunkRes.status >= 400 && chunkRes.status < 500 && chunkRes.status !== 408 && chunkRes.status !== 429);
            if (chunkRes.status === 404 || chunkRes.status === 410) {
              job.uploadUrl = null;
              job.bytesUploaded = 0;
            }
            throw err;
          }

          if (chunkRes.status === 200 || chunkRes.status === 201) {
            if (chunkJson && chunkJson.id) {
              googleFileId = chunkJson.id;
              md5Checksum = chunkJson.md5Checksum || '';
              offset = job.size;
            } else {
              throw new Error('Google Drive did not return a file ID.');
            }
          } else {
            const confirmed = parseGoogleRangeEnd(chunkRes.headers.get('Range') || chunkJson.range);
            if (confirmed !== null) {
              offset = confirmed;
            } else if (end < job.size) {
              offset = end;
            } else {
              // Last chunk returned 308 without a file ID -> probe once instead of faking 100%!
              throw new Error('Final chunk did not complete — retrying...');
            }
          }

          job.bytesUploaded = offset;
          job.googleFileId = googleFileId;
          job.md5Checksum = md5Checksum;
          job.retryCount = 0;
          job.updatedAt = Date.now();
          await dbPut(db, job);
          await broadcast({ type: 'UPLOAD_PROGRESS', jobId: job.id, bytesUploaded: offset, status: 'uploading' });
        }

        if (offset < 0) continue; // paused or cancelled

        if (!googleFileId) {
          job.uploadUrl = null;
          job.bytesUploaded = 0;
          const missErr = new Error('Upload reached 100% without a Drive file ID. Tap Retry.');
          missErr.fatal = true;
          throw missErr;
        }

        // 4. Finalize record in database
        const finRes = await fetch('/api/upload_finish.php', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            google_account_id: job.googleAccountId,
            google_file_id: googleFileId,
            md5_checksum: md5Checksum,
            folder_id: job.folderId || null,
            name: job.name,
            size: job.size,
            mime_type: job.mimeType || 'application/octet-stream',
            share_token: job.shareToken,
            is_public: job.isPublic !== undefined ? job.isPublic : 1,
            expiry_minutes: 0,
          }),
        });
        const finJson = await finRes.json().catch(() => ({}));
        if (!finRes.ok || !finJson || !finJson.success) {
          const err = new Error((finJson && finJson.error) || ('Finish HTTP ' + finRes.status));
          err.fatal = (finRes.status >= 400 && finRes.status < 500 && finRes.status !== 429);
          throw err;
        }

        job.status = 'done';
        job.bytesUploaded = job.size;
        job.file = null;
        job.lastError = '';
        job.retryCount = 0;
        job.updatedAt = Date.now();
        await dbPut(db, job);
        await broadcast({ type: 'UPLOAD_DONE', jobId: job.id, name: job.name });

        if (self.registration && self.registration.showNotification && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          self.registration.showNotification('CloudUpload Upload Complete', {
            body: `${job.name} finished uploading.`,
            icon: '/assets/img/favicon-192.png',
          });
        }
      } catch (err) {
        const retries = (job.retryCount || 0) + 1;
        job.retryCount = retries;
        job.lastError = String((err && err.message) || 'Network interrupted');
        // Never infinite-loop pause/resume! Mark 'error' on fatal errors or after 3 failed retries.
        const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (!isOffline && (err.fatal || retries >= 3)) {
          job.status = 'error';
        } else {
          job.status = 'paused';
        }
        job.updatedAt = Date.now();
        await dbPut(db, job);
        await broadcast({ type: 'UPLOAD_PAUSED', jobId: job.id, bytesUploaded: job.bytesUploaded || 0, status: job.status, error: job.lastError });

        // Only re-register Background Sync when truly offline or retryable & under retry limit
        if (job.status === 'paused' && isOffline && self.registration && self.registration.sync) {
          try { await self.registration.sync.register('cd-resumable-uploads'); } catch (_) {}
        }
      }
    }
  } catch (_) {} finally {
    swQueueRunning = false;
  }
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'cd-resumable-uploads') {
    event.waitUntil(processResumableQueue());
  }
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'RUN_UPLOAD_QUEUE') {
    event.waitUntil(processResumableQueue());
  }
});

// ── Offline-First Fetch Caching Strategy ──────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;

  // Never cache live upload/download/stream bytes or admin mutations
  if (
    isSameOrigin && (
      url.pathname.startsWith('/stream.php') ||
      url.pathname.startsWith('/api/upload_') ||
      url.pathname.startsWith('/api/download_') ||
      url.pathname.startsWith('/api/admin.php') ||
      url.pathname.startsWith('/admin')
    )
  ) {
    return;
  }

  // Read-only API JSON: network-first with cache fallback so My Drive & Library work offline!
  if (isSameOrigin && url.pathname.startsWith('/api/')) {
    const isReadonly = READONLY_API_ACTIONS.some((a) => url.search.includes(a)) || url.pathname.includes('/localsend/v2/peers');
    if (!isReadonly) return;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(API_CACHE).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || new Response(JSON.stringify({ success: false, offline: true, error: 'Offline — showing cached data.' }), { headers: { 'Content-Type': 'application/json' } })))
    );
    return;
  }

  // Local static assets & CDN fonts/icons/Tailwind: cache-first for instant offline load
  const isStaticAsset =
    (isSameOrigin && (url.pathname.startsWith('/assets/') || url.pathname === '/manifest.json')) ||
    (!isSameOrigin && (url.hostname.includes('cdn.tailwindcss.com') || url.hostname.includes('cdnjs.cloudflare.com') || url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')));

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, clone));
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // HTML page navigations: network-first with offline cache fallback
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || caches.match('/') || caches.match('/localsend'))
      )
  );
});
