/* ============================================================================
   CloudDrive My Drive — Clean Non-Invasive Explorer Enhancer
   - Preserves ALL native app.js behaviors:
       * openFolder(id) -> create folder inside subfolders works 100%
       * openFilePreview(id) -> preview & download works 100%
       * showContextMenu(event, 'file'|'folder', id) -> Delete, Rename, Download, etc. all appear!
   - Upgrades card visuals to the clean 3p3.png open invisible-grid thumbnails
   - Single-click opens files & folders on both PC & mobile
   - Renames "Share Link" in the native context menu to "Share" and opens StudEShareModal
   ============================================================================ */
(function () {
  const filesById = new Map();
  const foldersById = new Map();

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return (bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 2) + ' ' + sizes[i];
  }

  function fileExt(name) {
    const m = String(name || '').match(/\.([a-zA-Z0-9]{1,8})$/);
    return m ? m[1].toUpperCase() : 'FILE';
  }

  function classifyFile(f) {
    const mime = String(f.mime_type || '').toLowerCase().trim();
    const ext = fileExt(f.name).toLowerCase();
    if (mime.startsWith('image/') || /^(png|jpe?g|webp|gif|bmp|svg|avif)$/.test(ext)) return 'image';
    if (mime.startsWith('audio/') || /^(mp3|wav|ogg|m4a|flac|aac|opus)$/.test(ext)) return 'audio';
    if (mime.startsWith('video/') || /^(mp4|mkv|webm|mov|avi|flv|m4v)$/.test(ext)) return 'video';
    if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (/^(zip|rar|7z|tar|gz|bz2)$/.test(ext) || mime.includes('zip') || mime.includes('rar') || mime.includes('compressed')) return 'archive';
    return 'file';
  }

  function visBadge(vis) {
    if (vis === 'public') return '<span class="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[9px] font-bold uppercase">Public</span>';
    if (vis === 'unlisted') return '<span class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold uppercase">Unlisted</span>';
    return '<span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold uppercase">Private</span>';
  }

  function buildThumbHtml(f) {
    const kind = classifyFile(f);
    const ext = esc(fileExt(f.name));
    const fid = esc(String(f.id));
    if (kind === 'image') {
      return (
        '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center">' +
        '  <img data-drive-thumb-id="' + fid + '" alt="' + esc(f.name) + '" loading="lazy" decoding="async" class="w-full h-full object-cover">' +
        '  <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-bold font-mono">' + ext + '</span>' +
        '</div>'
      );
    }
    if (kind === 'video') {
      return (
        '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">' +
        '  <img data-drive-thumb-id="' + fid + '" alt="' + esc(f.name) + '" loading="lazy" decoding="async" class="w-full h-full object-cover opacity-0 transition-opacity duration-300">' +
        '  <div class="absolute inset-0 flex items-center justify-center bg-slate-950/25 pointer-events-none">' +
        '    <div class="w-10 h-10 rounded-full bg-white/95 flex items-center justify-center text-slate-900 shadow-lg">' +
        '      <i class="fa-solid fa-play text-xs ml-0.5"></i>' +
        '    </div>' +
        '  </div>' +
        '  <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold font-mono">' + ext + '</span>' +
        '</div>'
      );
    }
    if (kind === 'audio') {
      return (
        '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-gradient-to-br from-indigo-50 to-sky-50 flex items-center justify-center">' +
        '  <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-lg text-2xl"><i class="fa-solid fa-music"></i></div>' +
        '  <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-indigo-900/80 text-white text-[9px] font-bold font-mono">' + ext + '</span>' +
        '</div>'
      );
    }
    if (kind === 'pdf') {
      return (
        '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-slate-50 flex items-center justify-center">' +
        '  <div class="w-16 h-20 rounded-md bg-white border border-slate-200 shadow-sm flex flex-col items-center justify-center">' +
        '    <span class="px-2 py-0.5 rounded bg-red-100 text-red-600 text-[10px] font-black tracking-wider">PDF</span>' +
        '  </div>' +
        '</div>'
      );
    }
    if (kind === 'archive') {
      return (
        '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-slate-50 flex items-center justify-center">' +
        '  <div class="relative w-20 h-16 rounded-md bg-gradient-to-b from-amber-300 to-amber-500 shadow-md flex items-center justify-center">' +
        '    <div class="w-full h-2 bg-amber-100/80 border-y border-dashed border-amber-700/40"></div>' +
        '    <span class="absolute bottom-1 right-1.5 text-[9px] font-mono font-black text-amber-950/80">' + ext + '</span>' +
        '  </div>' +
        '</div>'
      );
    }
    return (
      '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-slate-50 flex items-center justify-center">' +
      '  <div class="w-16 h-20 rounded-md bg-white border border-slate-200 shadow-sm flex flex-col items-center justify-center gap-1.5">' +
      '    <i class="fa-solid fa-file text-2xl text-slate-400"></i>' +
      '    <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-bold font-mono text-slate-600">' + ext + '</span>' +
      '  </div>' +
      '</div>'
    );
  }

  function enhanceNativeCards() {
    // 1. Enhance native folder cards rendered by app.js (app.js uses ondblclick="loadFiles(ID)")
    document.querySelectorAll('[ondblclick^="openFolder("], [ondblclick^="loadFiles("]').forEach((card) => {
      if (card.tagName === 'TR' || card.dataset.expDone === '1') return;
      const m = (card.getAttribute('ondblclick') || '').match(/(?:openFolder|loadFiles)\((\d+)\)/);
      if (!m) return;
      const fol = foldersById.get(m[1]);
      if (!fol) return;
      card.dataset.expDone = '1';
      card.dataset.folderId = m[1];
      card.removeAttribute('ondblclick');
      card.removeAttribute('onclick');
      card.className = 'lib-open-item group flex flex-col gap-2 cursor-pointer select-none transition-transform duration-200';
      if (card.parentElement) {
        card.parentElement.className = 'grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5 w-full';
      }
      const vis = fol.visibility || (Number(fol.is_public) === 1 ? 'public' : 'private');
      card.innerHTML =
        '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-amber-50/80 flex items-center justify-center">' +
        '  <i class="fa-solid fa-folder text-5xl text-amber-400"></i>' +
        '  <span data-cd-sel-badge class="hidden absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 border-slate-300 bg-white/90 text-transparent items-center justify-center z-10 text-[10px]"><i class="fa-solid fa-check"></i></span>' +
        '  <button type="button" class="cd-mobile-dots lg:hidden absolute top-1.5 right-1.5 w-7 h-7 flex items-center justify-center z-10 cursor-pointer" aria-label="Folder options">' +
        '    <i class="fa-solid fa-ellipsis-vertical text-sm"></i>' +
        '  </button>' +
        '</div>' +
        '<div class="min-w-0 px-0.5">' +
        '  <div class="font-bold text-xs truncate text-slate-900">' + esc(fol.name) + '</div>' +
        '  <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">' +
        '    <span>Folder</span>' +
             visBadge(vis) +
        '  </div>' +
        '</div>';

      const dotBtn = card.querySelector('.cd-mobile-dots');
      if (dotBtn) {
        dotBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (window.StudEDriveActions) window.StudEDriveActions.openItemMenu(dotBtn, fol, 'folder');
        });
      }

      // Single-click / tap opens folder natively via app.js loadFiles(id)
      let lastOpenAt = 0;
      const triggerOpenFolder = (e) => {
        if (e.target.closest('.cd-mobile-dots') || e.target.closest('button')) return;
        if (window.StudEDriveActions && window.StudEDriveActions.isSelectMode()) {
          window.StudEDriveActions.toggleCardSelect('folder', fol.id);
          return;
        }
        const now = Date.now();
        if (now - lastOpenAt < 350) return;
        lastOpenAt = now;
        if (typeof window.loadFiles === 'function') window.loadFiles(fol.id);
        else if (typeof window.openFolder === 'function') window.openFolder(fol.id);
      };
      card.addEventListener('click', triggerOpenFolder);
    });

    // 2. Enhance native file cards rendered by app.js (preserve all native attributes!)
    document.querySelectorAll('[ondblclick^="openFilePreview("]').forEach((card) => {
      if (card.dataset.expDone === '1') return;
      const m = (card.getAttribute('ondblclick') || '').match(/openFilePreview\((\d+)\)/);
      if (!m) return;
      const f = filesById.get(m[1]);
      if (!f) return;
      card.dataset.expDone = '1';
      card.dataset.fileId = m[1];
      card.removeAttribute('ondblclick');
      card.className = 'lib-open-item group flex flex-col gap-2 cursor-pointer select-none transition-transform duration-200';
      if (card.parentElement) {
        card.parentElement.className = 'grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5 w-full';
      }
      const vis = f.visibility || (Number(f.is_public) === 1 ? 'public' : 'private');
      card.innerHTML =
        buildThumbHtml(f) +
        '<div class="min-w-0 px-0.5">' +
        '  <div class="font-bold text-xs truncate text-slate-900" title="' + esc(f.name) + '">' + esc(f.name) + '</div>' +
        '  <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">' +
        '    <span>' + formatBytes(Number(f.size_bytes) || 0) + '</span>' +
             visBadge(vis) +
        '  </div>' +
        '</div>';

      const thumbHost = card.querySelector('.lib-thumb-host');
      if (thumbHost) {
        const selBadge = document.createElement('span');
        selBadge.setAttribute('data-cd-sel-badge', '');
        selBadge.className = 'hidden absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 border-slate-300 bg-white/90 text-transparent items-center justify-center z-10 text-[10px]';
        selBadge.innerHTML = '<i class="fa-solid fa-check"></i>';
        thumbHost.appendChild(selBadge);

        const dotBtn = document.createElement('button');
        dotBtn.type = 'button';
        dotBtn.className = 'cd-mobile-dots lg:hidden absolute top-1.5 right-1.5 w-7 h-7 flex items-center justify-center z-10 cursor-pointer';
        dotBtn.setAttribute('aria-label', 'File options');
        dotBtn.innerHTML = '<i class="fa-solid fa-ellipsis-vertical text-sm"></i>';
        dotBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (window.StudEDriveActions) window.StudEDriveActions.openItemMenu(dotBtn, f, 'file');
        });
        thumbHost.appendChild(dotBtn);
      }

      const imgEl = card.querySelector('[data-drive-thumb-id]');
      if (imgEl) {
        const kind = classifyFile(f);
        imgEl.onload = () => { imgEl.classList.remove('opacity-0'); imgEl.classList.add('opacity-100'); };
        const fallback = () => {
          if (kind === 'image' && !imgEl.dataset.triedFull && f.stream_url) {
            imgEl.dataset.triedFull = '1';
            imgEl.src = f.stream_url;
          }
        };
        if (window.StudEMediaPipeline) window.StudEMediaPipeline.loadThumbProgressive(imgEl, f, fallback);
        else imgEl.src = f.thumb_url || (kind === 'image' ? f.stream_url : '');
      }

      // Single-click opens file natively via app.js openFilePreview(id) (or Audio Bar for audio!)
      card.addEventListener('click', (e) => {
        if (e.target.closest('.cd-mobile-dots') || e.target.closest('button')) return;
        if (window.StudEDriveActions && window.StudEDriveActions.isSelectMode()) {
          window.StudEDriveActions.toggleCardSelect('file', f.id);
          return;
        }
        if (classifyFile(f) === 'audio' && window.StudEAudioPlayer) {
          window.StudEAudioPlayer.play({ id: f.id, name: f.name, url: f.stream_url });
        } else if (typeof window.openFilePreview === 'function') {
          window.openFilePreview(f.id);
        }
      });
    });

    if (window.StudEDriveActions && window.StudEDriveActions.syncSelectionVisuals) {
      window.StudEDriveActions.syncSelectionVisuals();
    }
    if (window.StudEAudioPlayer) window.StudEAudioPlayer.refreshCardIndicators();
  }

  // Intercept native showContextMenu so Delete, Rename, Download, Move all stay intact,
  // and ONLY rename "Share Link" -> "Share" to open our 3-state Share Modal!
  let lastCtxTarget = null;
  let currentBreadcrumbFolder = null;

  function extractCardTarget(el) {
    if (!el || !el.closest) return null;
    const fEl = el.closest('[data-file-id]');
    if (fEl) return { type: 'file', id: fEl.getAttribute('data-file-id') };
    const folEl = el.closest('[data-folder-id]');
    if (folEl) return { type: 'folder', id: folEl.getAttribute('data-folder-id') };
    const ctxEl = el.closest('[oncontextmenu*="showContextMenu("]');
    if (ctxEl) {
      const m = (ctxEl.getAttribute('oncontextmenu') || '').match(/showContextMenu\([^,]+,\s*'(file|folder)'\s*,\s*(\d+)\)/);
      if (m) return { type: m[1], id: m[2] };
    }
    const dblFol = el.closest('[ondblclick^="loadFiles("], [ondblclick^="openFolder("]');
    if (dblFol) {
      const m = (dblFol.getAttribute('ondblclick') || '').match(/(?:loadFiles|openFolder)\((\d+)\)/);
      if (m) return { type: 'folder', id: m[1] };
    }
    const dblFile = el.closest('[ondblclick^="openFilePreview("]');
    if (dblFile) {
      const m = (dblFile.getAttribute('ondblclick') || '').match(/openFilePreview\((\d+)\)/);
      if (m) return { type: 'file', id: m[1] };
    }
    return null;
  }

  function resolveItem(type, id) {
    const sid = String(id);
    if (type === 'folder') {
      return foldersById.get(sid) || (typeof state !== 'undefined' && Array.isArray(state.folders) ? state.folders.find((x) => String(x.id) === sid) : null) || { id: Number(id), name: 'Folder' };
    }
    return filesById.get(sid) || (typeof state !== 'undefined' && Array.isArray(state.files) ? state.files.find((x) => String(x.id) === sid) : null) || { id: Number(id), name: 'File' };
  }

  document.addEventListener('contextmenu', (e) => {
    const target = extractCardTarget(e.target);
    if (target && window.StudEDriveActions) {
      e.preventDefault();
      e.stopPropagation();
      const item = resolveItem(target.type, target.id);
      window.StudEDriveActions.openItemMenu({ x: e.clientX, y: e.clientY }, item, target.type);
      return;
    }

    // Empty space right-click inside My Drive (never trigger if on a card/folder/button)
    const inMain = e.target.closest('main, #drive-explorer, #files-container, #explorer-grid, #grid-container, #list-container');
    if (inMain && !e.target.closest('button, a, input, textarea, select, [oncontextmenu], [ondblclick]') && window.StudEDriveActions) {
      e.preventDefault();
      e.stopPropagation();
      window.StudEDriveActions.openEmptySpaceMenu({ x: e.clientX, y: e.clientY }, currentBreadcrumbFolder);
      return;
    }

    if (target) lastCtxTarget = target;
    setTimeout(patchNativeContextMenu, 30);
    setTimeout(patchNativeContextMenu, 120);
  }, true);

  // Override native app.js showContextMenu so grid/list 3-dot buttons ALWAYS open the new menu
  function wrapNativeShowContextMenu() {
    if (typeof window.showContextMenu !== 'function' || window.showContextMenu._cdWrapped) return;
    const orig = window.showContextMenu;
    const wrapped = function (e, type, id) {
      if (window.StudEDriveActions) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        const oldMenu = document.getElementById('context-menu');
        if (oldMenu) oldMenu.classList.add('hidden');
        const item = resolveItem(type, id);
        const anchor = (e && e.currentTarget && typeof e.currentTarget.getBoundingClientRect === 'function')
          ? e.currentTarget
          : (e && typeof e.clientX === 'number' ? { x: e.clientX, y: e.clientY } : { x: 100, y: 100 });
        window.StudEDriveActions.openItemMenu(anchor, item, type);
        return false;
      }
      return orig.apply(this, arguments);
    };
    wrapped._cdWrapped = true;
    window.showContextMenu = wrapped;
  }
  wrapNativeShowContextMenu();
  window.addEventListener('DOMContentLoaded', wrapNativeShowContextMenu);
  window.addEventListener('load', wrapNativeShowContextMenu);
  setTimeout(wrapNativeShowContextMenu, 300);
  setTimeout(wrapNativeShowContextMenu, 1200);

  // Mobile long-press on empty space in My Drive -> Empty-space context menu
  let touchHoldTimer = null;
  document.addEventListener('touchstart', (e) => {
    if (!window.StudEDriveActions || e.touches.length !== 1) return;
    const inMain = e.target.closest('main, #drive-explorer, #files-container, #explorer-grid');
    if (!inMain || e.target.closest('[data-file-id], [data-folder-id], [oncontextmenu], [ondblclick], button, a, input, textarea, select')) return;
    const t = e.touches[0];
    const pt = { x: t.clientX, y: t.clientY };
    touchHoldTimer = setTimeout(() => {
      window.StudEDriveActions.openEmptySpaceMenu(pt, currentBreadcrumbFolder);
    }, 520);
  }, { passive: true });
  document.addEventListener('touchmove', () => { clearTimeout(touchHoldTimer); }, { passive: true });
  document.addEventListener('touchend', () => { clearTimeout(touchHoldTimer); }, { passive: true });

  function patchNativeContextMenu() {
    if (!lastCtxTarget) return;
    document.querySelectorAll('button, a').forEach((btn) => {
      const txt = (btn.textContent || '').trim();
      if (/^Share\s*Link$/i.test(txt) || /^Share$/i.test(txt)) {
        if (btn.dataset.sharePatched === '1') return;
        btn.dataset.sharePatched = '1';
        btn.innerHTML = '<i class="fa-solid fa-share-nodes mr-2"></i><span>Share</span>';
        btn.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          // Hide native context menu
          const menu = btn.closest('.fixed, [id*="context"]');
          if (menu) menu.classList.add('hidden');
          const item = lastCtxTarget.type === 'folder'
            ? foldersById.get(String(lastCtxTarget.id))
            : filesById.get(String(lastCtxTarget.id));
          if (item && window.StudEShareModal) {
            window.StudEShareModal.open(item, () => {
              if (typeof window.loadDrive === 'function') window.loadDrive(window.currentFolderId || null);
              else if (typeof window.fetchFiles === 'function') window.fetchFiles();
              else window.location.reload();
            }, lastCtxTarget.type);
          }
        };
      }
    });
  }

  // Upgrade preview modal <video> to YT player
  function syncPreviewVideos() {
    if (!window.StudEYTPlayer) return;
    document.querySelectorAll('video').forEach((video) => {
      if (video.closest('.ytp-wrap') || video.dataset.ytUpgraded === '1') return;
      const srcEl = video.querySelector('source');
      const src = video.getAttribute('src') || (srcEl && srcEl.getAttribute('src')) || '';
      if (!src) return;
      video.dataset.ytUpgraded = '1';
      const wrapper = document.createElement('div');
      wrapper.style.width = '100%';
      video.parentNode.insertBefore(wrapper, video);
      video.remove();
      window.StudEYTPlayer.create(wrapper, { src, title: '', autoplay: true });
    });
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (...args) {
    const res = await origFetch(...args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
      if (url.includes('api/files.php') && !url.includes('sync_version')) {
        const isListReq = url.includes('action=list');
        if (isListReq) {
          try {
            const u = new URL(url, window.location.origin);
            const rawFid = u.searchParams.get('folder_id');
            window.__cdCurrentFolderId = (rawFid && Number(rawFid) > 0) ? Number(rawFid) : null;
          } catch (_) {}
        }
        const clone = res.clone();
        clone.json().then((data) => {
          if (data && data.success) {
            if (isListReq || Object.prototype.hasOwnProperty.call(data, 'current_folder_id')) {
              const cf = data.current_folder_id;
              window.__cdCurrentFolderId = (cf !== null && cf !== undefined && cf !== '' && Number(cf) > 0) ? Number(cf) : null;
            }
            if (Array.isArray(data.files)) {
              filesById.clear();
              data.files.forEach((f) => { if (f && f.id !== undefined) filesById.set(String(f.id), f); });
              window.__cdCurrentFiles = data.files;
            }
            if (Array.isArray(data.folders)) {
              foldersById.clear();
              data.folders.forEach((fol) => { if (fol && fol.id !== undefined) foldersById.set(String(fol.id), fol); });
              window.__cdCurrentFolders = data.folders;
            }
            if (Array.isArray(data.breadcrumbs) && data.breadcrumbs.length) {
              const last = data.breadcrumbs[data.breadcrumbs.length - 1];
              currentBreadcrumbFolder = { id: last.id, name: last.name };
            } else if (data.current_folder_id === null) {
              currentBreadcrumbFolder = null;
            }
            setTimeout(enhanceNativeCards, 50);
            setTimeout(enhanceNativeCards, 240);
          }
        }).catch(() => {});
      }
    } catch {}
    return res;
  };

  // ---- Global Recursive My Drive Search (name, folder path, date, uploader, or file size) ----
  let searchTimer = null;
  let searchSeq = 0;

  function removeSearchOverlay() {
    const old = document.getElementById('cd-global-search-results');
    if (old) old.remove();
    const nativeBox = document.getElementById('file-explorer-content');
    if (nativeBox) nativeBox.style.display = '';
  }

  async function runGlobalDriveSearch(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) {
      removeSearchOverlay();
      return;
    }
    const mySeq = ++searchSeq;
    const host = document.getElementById('file-explorer-content');
    if (!host || !host.parentNode) return;

    let box = document.getElementById('cd-global-search-results');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cd-global-search-results';
      box.className = 'space-y-4';
      host.parentNode.insertBefore(box, host);
    }
    host.style.display = 'none';
    box.innerHTML = '<div class="text-xs text-slate-400 font-mono py-6 text-center"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Searching all folders...</div>';

    try {
      const res = await origFetch('/api/files.php?action=search&q=' + encodeURIComponent(q), { credentials: 'same-origin' });
      const data = await res.json();
      if (mySeq !== searchSeq) return;
      if (!data || !data.success) throw new Error((data && data.error) || 'Search failed');

      const folders = data.folders || [];
      const files = data.files || [];
      folders.forEach((fol) => { if (fol && fol.id !== undefined) foldersById.set(String(fol.id), fol); });
      files.forEach((f) => { if (f && f.id !== undefined) filesById.set(String(f.id), f); });

      if (folders.length === 0 && files.length === 0) {
        box.innerHTML =
          '<div class="py-12 text-center bg-white rounded-3xl border border-slate-200">' +
          '  <i class="fa-solid fa-magnifying-glass text-3xl text-slate-300 mb-2"></i>' +
          '  <div class="text-sm font-bold text-slate-700">No matching files or folders</div>' +
          '  <div class="text-xs text-slate-400 mt-1">Try searching by name, date (e.g. 2026-12-25), uploader, or size (e.g. 1.2 MB).</div>' +
          '</div>';
        return;
      }

      const folCards = folders.map((fol) => {
        const vis = fol.visibility || (Number(fol.is_public) === 1 ? 'public' : 'private');
        return (
          '<div data-search-fol="' + fol.id + '" data-folder-id="' + fol.id + '" class="lib-open-item group flex flex-col gap-2 cursor-pointer select-none">' +
          '  <div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-amber-50/80 flex items-center justify-center">' +
          '    <i class="fa-solid fa-folder text-5xl text-amber-400"></i>' +
          '  </div>' +
          '  <div class="min-w-0 px-0.5">' +
          '    <div class="font-bold text-xs truncate text-slate-900">' + esc(fol.name) + '</div>' +
          '    <div class="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-2">' +
          '      <span class="truncate"><i class="fa-solid fa-folder-tree text-amber-500 mr-1"></i>' + esc(fol.folder_path || 'My Drive') + '</span>' +
                 visBadge(vis) +
          '    </div>' +
          '  </div>' +
          '</div>'
        );
      }).join('');

      const fileCards = files.map((f) => {
        const vis = f.visibility || (Number(f.is_public) === 1 ? 'public' : 'private');
        return (
          '<div data-search-file="' + f.id + '" data-file-id="' + f.id + '" class="lib-open-item group flex flex-col gap-2 cursor-pointer select-none">' +
          buildThumbHtml(f) +
          '  <div class="min-w-0 px-0.5">' +
          '    <div class="font-bold text-xs truncate text-slate-900" title="' + esc(f.name) + '">' + esc(f.name) + '</div>' +
          '    <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">' +
          '      <span>' + formatBytes(Number(f.size_bytes) || 0) + '</span>' +
                 visBadge(vis) +
          '    </div>' +
          '    <div class="text-[10px] text-blue-600 truncate mt-0.5"><i class="fa-solid fa-folder mr-1 text-amber-400"></i>' + esc(f.folder_path || 'My Drive') + '</div>' +
          '  </div>' +
          '</div>'
        );
      }).join('');

      box.innerHTML =
        '<div class="flex items-center justify-between text-xs text-slate-500">' +
        '  <span>Found <b>' + (folders.length + files.length) + '</b> result(s) across all folders for "<b>' + esc(q) + '</b>"</span>' +
        '  <button type="button" id="cd-clear-search" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer">Clear</button>' +
        '</div>' +
        '<div class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5 w-full">' + folCards + fileCards + '</div>';

      box.querySelector('#cd-clear-search').onclick = () => {
        const inp = document.getElementById('search-input');
        if (inp) inp.value = '';
        removeSearchOverlay();
      };

      box.querySelectorAll('[data-search-fol]').forEach((el) => {
        const id = el.getAttribute('data-search-fol');
        el.onclick = () => {
          const inp = document.getElementById('search-input');
          if (inp) inp.value = '';
          removeSearchOverlay();
          if (typeof window.loadFiles === 'function') window.loadFiles(Number(id));
        };
      });

      box.querySelectorAll('[data-search-file]').forEach((el) => {
        const f = filesById.get(String(el.getAttribute('data-search-file')));
        if (!f) return;
        const imgEl = el.querySelector('[data-drive-thumb-id]');
        if (imgEl) {
          const kind = classifyFile(f);
          imgEl.onload = () => { imgEl.classList.remove('opacity-0'); imgEl.classList.add('opacity-100'); };
          const fallback = () => {
            if (kind === 'image' && !imgEl.dataset.triedFull && f.stream_url) {
              imgEl.dataset.triedFull = '1';
              imgEl.src = f.stream_url;
            }
          };
          if (window.StudEMediaPipeline) window.StudEMediaPipeline.loadThumbProgressive(imgEl, f, fallback);
          else imgEl.src = f.thumb_url || (kind === 'image' ? f.stream_url : '');
        }
        el.onclick = () => {
          if (classifyFile(f) === 'audio' && window.StudEAudioPlayer) {
            window.StudEAudioPlayer.play({ id: f.id, name: f.name, url: f.stream_url, download_url: f.download_url });
          } else if (typeof window.openFilePreview === 'function') {
            window.openFilePreview(f.id);
          }
        };
      });
    } catch (err) {
      if (mySeq === searchSeq) {
        box.innerHTML = '<div class="text-xs text-red-500 py-6 text-center">' + esc(err.message || 'Search failed') + '</div>';
      }
    }
  }

  function wireGlobalSearch() {
    const inp = document.getElementById('search-input');
    if (!inp || inp.dataset.cdSearchWired === '1') return;
    inp.dataset.cdSearchWired = '1';
    inp.addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      const val = e.target.value;
      if (!val.trim()) {
        removeSearchOverlay();
        return;
      }
      searchTimer = setTimeout(() => runGlobalDriveSearch(val), 220);
    });
  }

  const obs = new MutationObserver(() => {
    wireGlobalSearch();
    wrapNativeShowContextMenu();
    enhanceNativeCards();
    syncPreviewVideos();
  });
  const start = () => {
    wireGlobalSearch();
    obs.observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
