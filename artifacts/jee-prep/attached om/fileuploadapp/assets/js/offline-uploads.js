/**
 * CloudDrive Persistent Offline & Background Resumable Upload Queue
 * - Stores queued/in-progress uploads (with exact bytesUploaded offset) in IndexedDB.
 * - Survives internet drops, page refreshes, and tab/browser restarts.
 * - Delegates execution to the Service Worker + Background Sync ('cd-resumable-uploads')
 *   so uploads continue in background and auto-resume the moment connectivity returns.
 */
(function () {
  if (window.StudEOfflineUploads) return;

  const DB_NAME = 'cd_offline_uploads';
  const STORE_NAME = 'jobs';

  function openDB() {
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

  async function listJobs() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
      req.onerror = () => reject(req.error);
    });
  }

  async function putJob(job) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(job);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteJob(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function fmtBytes(b) {
    if (!b || b <= 0) return '0 B';
    const k = 1024;
    const s = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return (b / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1) + ' ' + s[i];
  }

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function triggerWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg.active) {
        reg.active.postMessage({ type: 'RUN_UPLOAD_QUEUE' });
      }
      if (reg.sync) {
        reg.sync.register('cd-resumable-uploads').catch(() => {});
      }
    } catch (_) {}
  }

  async function enqueue(file, opts) {
    if (!file) return null;
    const o = opts || {};
    const job = {
      id: 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      name: file.name,
      size: file.size,
      mimeType: file.type || 'application/octet-stream',
      folderId: o.folderId !== undefined ? o.folderId : null,
      isPublic: o.isPublic !== undefined ? o.isPublic : 1,
      file,
      bytesUploaded: 0,
      status: navigator.onLine ? 'queued' : 'paused',
      manualPause: false,
      uploadUrl: null,
      googleAccountId: null,
      googleFileId: '',
      md5Checksum: '',
      shareToken: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastError: '',
    };
    await putJob(job);
    renderTray();

    // Ask notification permission softly once for background upload completion alerts
    if ('Notification' in window && Notification.permission === 'default') {
      try { Notification.requestPermission().catch(() => {}); } catch (_) {}
    }

    triggerWorker();
    return job;
  }

  async function pauseJob(id) {
    const jobs = await listJobs();
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    job.manualPause = true;
    job.status = 'paused';
    job.updatedAt = Date.now();
    await putJob(job);
    renderTray();
  }

  async function resumeJob(id) {
    const jobs = await listJobs();
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    job.manualPause = false;
    job.retryCount = 0;
    job.lastError = '';
    if (job.bytesUploaded >= job.size && !job.googleFileId) {
      job.uploadUrl = null;
      job.bytesUploaded = 0;
    }
    job.status = 'queued';
    job.updatedAt = Date.now();
    await putJob(job);
    renderTray();
    triggerWorker();
  }

  async function cancelJob(id) {
    await deleteJob(id);
    renderTray();
  }

  async function clearFinished() {
    const jobs = await listJobs();
    for (const j of jobs) {
      if (j.status === 'done') await deleteJob(j.id);
    }
    renderTray();
  }

  function updateOfflineBanner() {
    let banner = document.getElementById('cd-offline-banner');
    if (navigator.onLine) {
      if (banner) banner.remove();
      return;
    }
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'cd-offline-banner';
      banner.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10600;padding:8px 16px;border-radius:999px;background:#0f172a;color:#fde68a;border:1px solid rgba(251,191,36,.45);font-size:11.5px;font-weight:700;box-shadow:0 10px 26px rgba(0,0,0,.28);display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);';
      banner.innerHTML = '<i class="fa-solid fa-wifi-slash"></i><span>Offline mode — cached pages work. Uploads auto-resume online.</span>';
      document.body.appendChild(banner);
    }
  }

  async function renderTray() {
    const jobs = await listJobs().catch(() => []);
    const active = jobs.filter((j) => j.status !== 'done' || (Date.now() - (j.updatedAt || 0) < 12000));
    let tray = document.getElementById('cd-offline-queue-tray');
    if (active.length === 0) {
      if (tray) tray.remove();
      return;
    }
    if (!tray) {
      tray = document.createElement('div');
      tray.id = 'cd-offline-queue-tray';
      tray.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:10035;width:320px;max-width:calc(100vw - 24px);background:var(--nm-surface,#fff);color:var(--nm-text,#0f172a);border:1px solid var(--nm-border,rgba(148,163,184,.3));border-radius:18px;box-shadow:0 18px 42px rgba(0,0,0,.22);padding:12px;display:flex;flex-direction:column;gap:8px;font-size:12px;';
      document.body.appendChild(tray);
    }
    const hasDone = active.some((j) => j.status === 'done');
    tray.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:11.5px;padding:0 2px;">
        <span><i class="fa-solid fa-cloud-arrow-up text-blue-600 mr-1.5"></i>Resumable Uploads (${active.length})</span>
        ${hasDone ? '<button type="button" data-oq-clear style="border:none;background:transparent;color:#2563eb;font-size:11px;font-weight:700;cursor:pointer;">Clear done</button>' : ''}
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto;">
        ${active.map((j) => {
          const pct = j.size > 0 ? Math.min(100, Math.round(((j.bytesUploaded || 0) / j.size) * 100)) : 0;
          const badge = j.status === 'done'
            ? '<span style="color:#059669;font-weight:700;">Done</span>'
            : j.status === 'error'
              ? '<span style="color:#dc2626;font-weight:700;">Failed</span>'
              : j.status === 'paused'
                ? '<span style="color:#d97706;font-weight:700;">Paused</span>'
                : '<span style="color:#2563eb;font-weight:700;">' + pct + '%</span>';
          return `
            <div style="padding:8px 10px;border-radius:12px;background:var(--nm-recessed,#f1f5f9);display:flex;flex-direction:column;gap:5px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;" title="${esc(j.name)}">${esc(j.name)}</span>
                ${badge}
              </div>
              <div style="height:5px;border-radius:999px;background:rgba(148,163,184,.3);overflow:hidden;">
                <div style="height:100%;width:${pct}%;background:${j.status === 'done' ? '#10b981' : (j.status === 'error' ? '#dc2626' : (j.status === 'paused' ? '#f59e0b' : '#2563eb'))};transition:width .25s ease;"></div>
              </div>
              ${j.lastError && (j.status === 'error' || j.status === 'paused') ? `<div style="font-size:10px;color:${j.status === 'error' ? '#dc2626' : '#b45309'};line-height:1.3;">${esc(j.lastError)}</div>` : ''}
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:10.5px;color:var(--nm-muted,#64748b);">
                <span>${fmtBytes(j.bytesUploaded || 0)} / ${fmtBytes(j.size)}</span>
                <div style="display:flex;gap:8px;">
                  ${j.status === 'uploading' || j.status === 'queued'
                    ? `<button type="button" data-oq-pause="${j.id}" style="border:none;background:transparent;color:#d97706;font-weight:700;cursor:pointer;">Pause</button>`
                    : (j.status === 'paused' || j.status === 'error'
                      ? `<button type="button" data-oq-resume="${j.id}" style="border:none;background:transparent;color:#2563eb;font-weight:700;cursor:pointer;">${j.status === 'error' ? 'Retry' : 'Resume'}</button>`
                      : '')}
                  <button type="button" data-oq-cancel="${j.id}" style="border:none;background:transparent;color:#ef4444;font-weight:700;cursor:pointer;">${j.status === 'done' ? 'Hide' : 'Cancel'}</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const clr = tray.querySelector('[data-oq-clear]');
    if (clr) clr.onclick = clearFinished;
    tray.querySelectorAll('[data-oq-pause]').forEach((b) => { b.onclick = () => pauseJob(b.getAttribute('data-oq-pause')); });
    tray.querySelectorAll('[data-oq-resume]').forEach((b) => { b.onclick = () => resumeJob(b.getAttribute('data-oq-resume')); });
    tray.querySelectorAll('[data-oq-cancel]').forEach((b) => { b.onclick = () => cancelJob(b.getAttribute('data-oq-cancel')); });
  }

  // Listen to Service Worker progress messages
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const d = event.data || {};
      if (d.type === 'UPLOAD_PROGRESS' || d.type === 'UPLOAD_PAUSED') {
        renderTray();
      } else if (d.type === 'UPLOAD_DONE') {
        renderTray();
        if (typeof window.loadFiles === 'function') {
          window.loadFiles(window.__cdCurrentFolderId || null);
        }
        if (typeof window.loadLibrary === 'function') {
          window.loadLibrary();
        }
      }
    });
  }

  // Auto-resume queued/paused uploads the instant internet returns!
  window.addEventListener('online', () => {
    updateOfflineBanner();
    triggerWorker();
    renderTray();
  });
  window.addEventListener('offline', () => {
    updateOfflineBanner();
    renderTray();
  });

  // Intercept My Drive (#cloud-file-input) & Public Library (#lib-file-input) uploads
  // so every upload persists in IndexedDB, runs through the Service Worker, and auto-resumes!
  function hookDriveFileInput() {
    const driveInp = document.getElementById('cloud-file-input');
    if (driveInp && driveInp.dataset.cdOfflineHooked !== '1') {
      driveInp.dataset.cdOfflineHooked = '1';
      driveInp.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        e.stopImmediatePropagation();
        const folderId = window.__cdCurrentFolderId || null;
        for (const f of files) {
          await enqueue(f, { folderId, isPublic: 1 });
        }
        e.target.value = '';
      }, true);
    }

    const libInp = document.getElementById('lib-file-input');
    if (libInp && libInp.dataset.cdOfflineHooked !== '1') {
      libInp.dataset.cdOfflineHooked = '1';
      libInp.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        e.stopImmediatePropagation();
        for (const f of files) {
          await enqueue(f, { folderId: null, isPublic: 1 });
        }
        e.target.value = '';
      }, true);
    }
  }

  function boot() {
    updateOfflineBanner();
    renderTray();
    hookDriveFileInput();
    if (navigator.onLine) triggerWorker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.StudEOfflineUploads = {
    enqueue,
    listJobs,
    pauseJob,
    resumeJob,
    cancelJob,
    resumeAll: triggerWorker,
    clearFinished,
    renderTray,
  };
})();
