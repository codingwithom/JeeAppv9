/**
 * CloudDrive Drive Actions: Move Modal (My Drive Replica), Copy/Paste Clipboard,
 * Folder ZIP Download, Mobile 3-Dot Menu, & Empty-Space Context Menu.
 */
(function () {
  if (window.StudEDriveActions) return;

  const CLIP_KEY = 'cd_clipboard_item';

  function loadClipboard() {
    if (window.__cdClipboard && window.__cdClipboard.id) return window.__cdClipboard;
    try {
      const raw = sessionStorage.getItem(CLIP_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.id) {
          window.__cdClipboard = parsed;
          return parsed;
        }
      }
    } catch (_) {}
    return null;
  }

  function saveClipboard(entry) {
    window.__cdClipboard = entry;
    try {
      if (entry) sessionStorage.setItem(CLIP_KEY, JSON.stringify(entry));
      else sessionStorage.removeItem(CLIP_KEY);
    } catch (_) {}
  }

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, isErr) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, isErr ? 'error' : 'success');
      return;
    }
    let el = document.getElementById('cd-action-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cd-action-toast';
      el.style.cssText = 'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:10050;padding:10px 18px;border-radius:14px;font-size:13px;font-weight:700;box-shadow:var(--nm-out);transition:opacity .2s ease;pointer-events:none;';
      document.body.appendChild(el);
    }
    el.style.background = isErr ? '#dc2626' : 'var(--nm-surface, #1e293b)';
    el.style.color = isErr ? '#fff' : 'var(--nm-text, #f8fafc)';
    el.style.border = isErr ? '1px solid #ef4444' : '1px solid var(--nm-border, rgba(148,163,184,.25))';
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 2800);
  }

  function getCurrentFolderId() {
    try {
      if (typeof state !== 'undefined' && state && Object.prototype.hasOwnProperty.call(state, 'currentFolderId')) {
        const sn = Number(state.currentFolderId);
        return (state.currentFolderId !== null && state.currentFolderId !== '' && Number.isFinite(sn) && sn > 0) ? sn : null;
      }
    } catch (_) {}
    if (window.__cdCurrentFolderId !== undefined && window.__cdCurrentFolderId !== null && window.__cdCurrentFolderId !== '') {
      const wn = Number(window.__cdCurrentFolderId);
      if (Number.isFinite(wn) && wn > 0) return wn;
    }
    if (typeof window.currentFolderId !== 'undefined' && window.currentFolderId !== null && window.currentFolderId !== '') {
      const n = Number(window.currentFolderId);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  }

  function refreshDriveView() {
    if (typeof window.loadFiles === 'function') {
      window.loadFiles(getCurrentFolderId());
    } else {
      window.location.reload();
    }
  }

  function copyItem(item, type) {
    if (!item || !item.id) return;
    const entry = {
      id: Number(item.id),
      type: type === 'folder' ? 'folder' : 'file',
      name: item.name || (type === 'folder' ? 'Folder' : 'File'),
    };
    saveClipboard(entry);
    toast(`Copied "${entry.name}". Open a menu anywhere to Paste.`);
  }

  async function pasteHere(targetFolderId, onDone) {
    const clip = loadClipboard();
    if (!clip) {
      toast('Nothing copied yet.', true);
      return;
    }
    const destId = targetFolderId !== undefined ? targetFolderId : getCurrentFolderId();
    toast(`Pasting "${clip.name}"...`);
    try {
      const res = await fetch('/api/files.php?action=copy_file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: clip.type,
          id: clip.id,
          target_folder_id: destId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Paste failed');
      toast(`Pasted "${clip.name}"`);
      if (typeof onDone === 'function') onDone(data);
      else refreshDriveView();
    } catch (err) {
      toast(err.message || 'Failed to paste item', true);
    }
  }

  function openDownloadChoiceModal(opts) {
    const old = document.getElementById('cd-download-choice-modal');
    if (old) old.remove();
    const title = (opts && opts.title) || 'Download';
    const modal = document.createElement('div');
    modal.id = 'cd-download-choice-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:10400;background:rgba(15,23,42,.58);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="width:100%;max-width:380px;background:var(--nm-surface,#fff);color:var(--nm-text,#0f172a);border:1px solid var(--nm-border,rgba(148,163,184,.25));border-radius:24px;box-shadow:0 24px 60px rgba(0,0,0,.25);padding:22px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="min-width:0;">
            <div style="font-size:15px;font-weight:800;">Choose Download Format</div>
            <div style="font-size:11px;color:var(--nm-muted,#64748b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(title)}</div>
          </div>
          <button type="button" data-dl-close style="width:32px;height:32px;border-radius:10px;border:none;background:var(--nm-recessed,#f1f5f9);color:inherit;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <button type="button" data-dl-original style="width:100%;padding:13px 16px;border-radius:16px;border:none;background:#2563eb;color:#fff;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:10px;cursor:pointer;box-shadow:0 8px 20px rgba(37,99,235,.28);">
          <i class="fa-solid fa-download"></i>
          <span>Download Original</span>
        </button>
        <button type="button" data-dl-zip style="width:100%;padding:13px 16px;border-radius:16px;border:1px solid var(--nm-border,rgba(148,163,184,.3));background:var(--nm-recessed,#f1f5f9);color:inherit;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:10px;cursor:pointer;">
          <i class="fa-solid fa-file-zipper" style="color:#d97706;"></i>
          <span>Download as ZIP</span>
        </button>
      </div>
    `;
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    modal.querySelector('[data-dl-close]').onclick = () => modal.remove();
    modal.querySelector('[data-dl-original]').onclick = () => {
      modal.remove();
      if (opts && typeof opts.onOriginal === 'function') opts.onOriginal();
    };
    modal.querySelector('[data-dl-zip]').onclick = () => {
      modal.remove();
      if (opts && typeof opts.onZip === 'function') opts.onZip();
    };
    document.body.appendChild(modal);
  }

  function triggerMultipleDownloads(items) {
    if (!Array.isArray(items) || items.length === 0) {
      toast('No files found to download.', true);
      return;
    }
    toast(`Downloading ${items.length} file${items.length > 1 ? 's' : ''}...`);
    items.forEach((it, idx) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = it.url;
        a.download = it.name || 'download';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 320);
    });
  }

  function openBulkVisibilityModal(fileIds, folderIds, onDone) {
    const old = document.getElementById('cd-bulk-vis-modal');
    if (old) old.remove();
    const total = fileIds.length + folderIds.length;
    const modal = document.createElement('div');
    modal.id = 'cd-bulk-vis-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:10400;background:rgba(15,23,42,.58);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="width:100%;max-width:420px;background:var(--nm-surface,#fff);color:var(--nm-text,#0f172a);border:1px solid var(--nm-border,rgba(148,163,184,.25));border-radius:24px;box-shadow:0 24px 60px rgba(0,0,0,.25);padding:22px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:15px;font-weight:800;">Set Visibility (${total} selected)</div>
            <div style="font-size:11px;color:var(--nm-muted,#64748b);margin-top:2px;">Applies to all selected files &amp; folders (including subfolders).</div>
          </div>
          <button type="button" data-bv-close style="width:32px;height:32px;border-radius:10px;border:none;background:var(--nm-recessed,#f1f5f9);color:inherit;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
          <button type="button" data-bv="private" style="padding:14px 10px;border-radius:16px;border:1px solid var(--nm-border,rgba(148,163,184,.3));background:var(--nm-recessed,#f1f5f9);color:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;font-weight:800;font-size:12px;">
            <i class="fa-solid fa-lock" style="font-size:18px;color:#475569;"></i>
            <span>Private</span>
            <span style="font-size:10px;font-weight:500;color:var(--nm-muted,#64748b);">Only you</span>
          </button>
          <button type="button" data-bv="unlisted" style="padding:14px 10px;border-radius:16px;border:1px solid var(--nm-border,rgba(148,163,184,.3));background:var(--nm-recessed,#f1f5f9);color:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;font-weight:800;font-size:12px;">
            <i class="fa-solid fa-link" style="font-size:18px;color:#4f46e5;"></i>
            <span>Unlisted</span>
            <span style="font-size:10px;font-weight:500;color:var(--nm-muted,#64748b);">Link only</span>
          </button>
          <button type="button" data-bv="public" style="padding:14px 10px;border-radius:16px;border:1px solid var(--nm-border,rgba(148,163,184,.3));background:var(--nm-recessed,#f1f5f9);color:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;font-weight:800;font-size:12px;">
            <i class="fa-solid fa-globe" style="font-size:18px;color:#2563eb;"></i>
            <span>Public</span>
            <span style="font-size:10px;font-weight:500;color:var(--nm-muted,#64748b);">Library</span>
          </button>
        </div>
      </div>
    `;
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    modal.querySelector('[data-bv-close]').onclick = () => modal.remove();
    modal.querySelectorAll('[data-bv]').forEach((btn) => {
      btn.onclick = async () => {
        const vis = btn.getAttribute('data-bv');
        btn.disabled = true;
        try {
          const res = await fetch('/api/files.php?action=bulk_visibility', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_ids: fileIds, folder_ids: folderIds, visibility: vis }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update visibility.');
          modal.remove();
          toast(`Updated ${data.updated_folders} folder(s) & ${data.updated_files} file(s) to ${vis.toUpperCase()}`);
          if (typeof onDone === 'function') onDone(data);
        } catch (err) {
          toast(err.message || 'Visibility update failed', true);
          btn.disabled = false;
        }
      };
    });
    document.body.appendChild(modal);
  }

  // ---- My Drive Multi-Select Mode ----
  let driveSelectMode = false;
  const selFiles = new Set();
  const selFolders = new Set();

  function isSelectMode() {
    return driveSelectMode;
  }

  function isSelected(type, id) {
    return (type === 'folder' ? selFolders : selFiles).has(Number(id));
  }

  function toggleSelectMode(force) {
    driveSelectMode = typeof force === 'boolean' ? force : !driveSelectMode;
    const btn = document.getElementById('drive-select-toggle');
    if (btn) {
      btn.className = driveSelectMode
        ? 'px-3 py-1.5 bg-blue-600 text-white border border-blue-600 text-xs font-bold rounded-xl transition shadow-xs inline-flex items-center space-x-1.5 cursor-pointer'
        : 'px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition shadow-2xs inline-flex items-center space-x-1.5 cursor-pointer';
      btn.innerHTML = driveSelectMode
        ? '<i class="fa-solid fa-xmark"></i><span class="hidden sm:inline">Cancel</span>'
        : '<i class="fa-regular fa-square-check text-blue-600"></i><span class="hidden sm:inline">Select</span>';
    }
    if (!driveSelectMode) {
      selFiles.clear();
      selFolders.clear();
    }
    syncSelectionVisuals();
    updateSelectionBar();
  }

  function toggleCardSelect(type, id) {
    const nid = Number(id);
    const set = type === 'folder' ? selFolders : selFiles;
    if (set.has(nid)) set.delete(nid);
    else set.add(nid);
    syncSelectionVisuals();
    updateSelectionBar();
  }

  function syncSelectionVisuals() {
    document.querySelectorAll('[data-file-id], [data-folder-id]').forEach((card) => {
      const isFol = card.hasAttribute('data-folder-id');
      const id = isFol ? card.getAttribute('data-folder-id') : card.getAttribute('data-file-id');
      if (!id) return;
      const selected = isSelected(isFol ? 'folder' : 'file', id);
      card.classList.toggle('ring-2', selected);
      card.classList.toggle('ring-blue-600', selected);
      card.classList.toggle('bg-blue-50/40', selected);
      const badge = card.querySelector('[data-cd-sel-badge]');
      if (badge) {
        badge.classList.toggle('hidden', !driveSelectMode);
        badge.classList.toggle('flex', driveSelectMode);
        badge.classList.toggle('bg-blue-600', selected);
        badge.classList.toggle('border-blue-600', selected);
        badge.classList.toggle('text-white', selected);
        badge.classList.toggle('bg-white/90', !selected);
        badge.classList.toggle('border-slate-300', !selected);
        badge.classList.toggle('text-transparent', !selected);
      }
    });
  }

  function updateSelectionBar() {
    const total = selFiles.size + selFolders.size;
    let bar = document.getElementById('drive-selection-bar');
    if (!driveSelectMode && total === 0) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'drive-selection-bar';
      bar.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:10040;max-width:calc(100vw - 24px);background:#0f172a;color:#fff;border:1px solid rgba(148,163,184,.28);border-radius:18px;padding:10px 14px;box-shadow:0 18px 40px rgba(0,0,0,.35);display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;font-weight:700;';
      document.body.appendChild(bar);
    }
    const dis = total === 0 ? 'disabled style="opacity:.4;cursor:not-allowed;"' : 'style="cursor:pointer;"';
    bar.innerHTML = `
      <span style="padding:4px 10px;border-radius:10px;background:rgba(37,99,235,.28);color:#93c5fd;">${total} selected</span>
      <button type="button" data-ds="all" style="padding:6px 10px;border-radius:10px;border:none;background:#1e293b;color:#fff;cursor:pointer;">All</button>
      <button type="button" data-ds="dl" ${dis} class="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5"><i class="fa-solid fa-download"></i><span>Download</span></button>
      <button type="button" data-ds="share" ${dis} class="bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5"><i class="fa-solid fa-share-nodes"></i><span>Share</span></button>
      <button type="button" data-ds="del" ${dis} class="bg-red-600 hover:bg-red-500 text-white px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5"><i class="fa-solid fa-trash"></i><span>Delete</span></button>
      <button type="button" data-ds="cancel" style="padding:6px 10px;border-radius:10px;border:none;background:#1e293b;color:#cbd5e1;cursor:pointer;">Cancel</button>
    `;

    bar.querySelector('[data-ds="all"]').onclick = () => {
      (window.__cdCurrentFolders || []).forEach((fo) => selFolders.add(Number(fo.id)));
      (window.__cdCurrentFiles || []).forEach((f) => selFiles.add(Number(f.id)));
      syncSelectionVisuals();
      updateSelectionBar();
    };
    bar.querySelector('[data-ds="cancel"]').onclick = () => toggleSelectMode(false);
    bar.querySelector('[data-ds="dl"]').onclick = () => {
      const fIds = Array.from(selFiles);
      const foIds = Array.from(selFolders);
      if (fIds.length + foIds.length === 0) return;
      openDownloadChoiceModal({
        title: `${fIds.length + foIds.length} selected item(s)`,
        onOriginal: async () => {
          try {
            const res = await fetch('/api/files.php?action=bulk_download_urls', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ file_ids: fIds, folder_ids: foIds }),
            });
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Could not fetch downloads');
            triggerMultipleDownloads(data.files || []);
          } catch (err) {
            toast(err.message || 'Download failed', true);
          }
        },
        onZip: () => {
          window.location.href = `/api/download_multi_zip.php?scope=drive&file_ids=${encodeURIComponent(fIds.join(','))}&folder_ids=${encodeURIComponent(foIds.join(','))}`;
          toast('Preparing ZIP download...');
        },
      });
    };
    bar.querySelector('[data-ds="share"]').onclick = () => {
      const fIds = Array.from(selFiles);
      const foIds = Array.from(selFolders);
      if (fIds.length + foIds.length === 0) return;
      openBulkVisibilityModal(fIds, foIds, () => {
        toggleSelectMode(false);
        refreshDriveView();
      });
    };
    bar.querySelector('[data-ds="del"]').onclick = async () => {
      const fIds = Array.from(selFiles);
      const foIds = Array.from(selFolders);
      const n = fIds.length + foIds.length;
      if (n === 0) return;
      if (!window.confirm(`Permanently delete ${n} selected item(s)? Folders will delete all files inside them.`)) return;
      try {
        const res = await fetch('/api/files.php?action=bulk_delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_ids: fIds, folder_ids: foIds }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Delete failed');
        toast(`Deleted ${data.deleted_folders} folder(s) & ${data.deleted_files} file(s)`);
        toggleSelectMode(false);
        refreshDriveView();
      } catch (err) {
        toast(err.message || 'Bulk delete failed', true);
      }
    };
  }

  function downloadFolderZip(folderId, token) {
    const url = token
      ? `/api/download_folder_zip.php?token=${encodeURIComponent(token)}`
      : `/api/download_folder_zip.php?folder_id=${encodeURIComponent(folderId)}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('Preparing ZIP download...');
  }

  async function openMoveModal(item, type, onMoved) {
    const itemType = type === 'folder' ? 'folder' : 'file';
    const itemId = Number(item && item.id);
    if (!itemId) return;

    let allFolders = [];
    try {
      const res = await fetch('/api/files.php?action=folder_tree');
      const data = await res.json();
      if (data.success && Array.isArray(data.folders)) {
        allFolders = data.folders.map((f) => ({
          id: Number(f.id),
          parent_id: f.parent_id !== null && f.parent_id !== '' ? Number(f.parent_id) : null,
          name: f.name,
        }));
      }
    } catch (_) {}

    // Collect excluded folder IDs (cannot move a folder into itself or descendants)
    const excludedIds = new Set();
    if (itemType === 'folder') {
      const addDesc = (fid) => {
        excludedIds.add(fid);
        allFolders.filter((f) => f.parent_id === fid).forEach((c) => addDesc(c.id));
      };
      addDesc(itemId);
    }

    const old = document.getElementById('stude-move-backdrop');
    if (old) old.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'stude-move-backdrop';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.55);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';

    const card = document.createElement('div');
    card.style.cssText = 'width:100%;max-width:460px;background:var(--nm-surface,#f1f5f9);color:var(--nm-text,#0f172a);border:1px solid var(--nm-border,rgba(148,163,184,.25));border-radius:24px;box-shadow:var(--nm-out,0 20px 50px rgba(0,0,0,.25));overflow:hidden;display:flex;flex-direction:column;max-height:85vh;';
    backdrop.appendChild(card);

    let browseFolderId = null;

    function buildBreadcrumbs(fid) {
      const trail = [];
      let cur = fid;
      while (cur !== null) {
        const found = allFolders.find((f) => f.id === cur);
        if (!found) break;
        trail.unshift(found);
        cur = found.parent_id;
      }
      return trail;
    }

    function renderMoveBody() {
      const children = allFolders.filter((f) => f.parent_id === browseFolderId && !excludedIds.has(f.id));
      const trail = buildBreadcrumbs(browseFolderId);
      const currentName = trail.length ? trail[trail.length - 1].name : 'My Drive';

      card.innerHTML = `
        <div style="padding:18px 20px;border-bottom:1px solid var(--nm-border,rgba(148,163,184,.2));display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="min-width:0;">
            <div style="font-size:15px;font-weight:800;display:flex;align-items:center;gap:8px;">
              <i class="fa-solid fa-folder-tree" style="color:var(--nm-accent,#3b82f6);"></i>
              <span>Move "${escHtml(item.name || 'Item')}"</span>
            </div>
            <div style="font-size:11px;color:var(--nm-muted,#64748b);margin-top:2px;">Navigate My Drive and tap <b>Move Here</b></div>
          </div>
          <button type="button" id="mv-close" style="width:32px;height:32px;border-radius:10px;border:none;background:var(--nm-surface-alt,#e2e8f0);color:var(--nm-text,#0f172a);cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
        </div>

        <div id="mv-crumbs" style="padding:10px 18px;border-bottom:1px solid var(--nm-border,rgba(148,163,184,.15));display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;font-weight:600;">
          <button type="button" data-crumb="" style="padding:4px 8px;border-radius:8px;border:none;background:var(--nm-surface-alt,#e2e8f0);color:var(--nm-text,#0f172a);cursor:pointer;display:inline-flex;align-items:center;gap:5px;">
            <i class="fa-solid fa-hard-drive" style="color:var(--nm-accent,#3b82f6);"></i> My Drive
          </button>
          ${trail.map((t) => `
            <span style="opacity:.45;">/</span>
            <button type="button" data-crumb="${t.id}" style="padding:4px 8px;border-radius:8px;border:none;background:var(--nm-surface-alt,#e2e8f0);color:var(--nm-text,#0f172a);cursor:pointer;">${escHtml(t.name)}</button>
          `).join('')}
        </div>

        <div id="mv-list" style="padding:12px 16px;overflow-y:auto;flex:1;min-height:190px;max-height:320px;display:flex;flex-direction:column;gap:8px;">
          ${children.length === 0 ? `
            <div style="text-align:center;padding:36px 12px;color:var(--nm-muted,#64748b);font-size:12px;">
              <i class="fa-regular fa-folder-open" style="font-size:26px;opacity:.5;display:block;margin-bottom:8px;"></i>
              No subfolders inside "${escHtml(currentName)}"
            </div>
          ` : children.map((f) => `
            <button type="button" data-open-folder="${f.id}" style="width:100%;text-align:left;padding:11px 14px;border-radius:14px;border:1px solid var(--nm-border,rgba(148,163,184,.2));background:var(--nm-surface,#f8fafc);color:var(--nm-text,#0f172a);display:flex;align-items:center;justify-content:space-between;cursor:pointer;font-size:13px;font-weight:600;box-shadow:var(--nm-out-sm,0 2px 6px rgba(0,0,0,.06));">
              <span style="display:flex;align-items:center;gap:10px;min-width:0;">
                <i class="fa-solid fa-folder" style="color:#f59e0b;font-size:16px;"></i>
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(f.name)}</span>
              </span>
              <i class="fa-solid fa-chevron-right" style="font-size:11px;opacity:.5;"></i>
            </button>
          `).join('')}
        </div>

        <div style="padding:14px 18px;border-top:1px solid var(--nm-border,rgba(148,163,184,.2));display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="font-size:11px;color:var(--nm-muted,#64748b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Destination: <b>${escHtml(currentName)}</b></span>
          <div style="display:flex;gap:8px;flex-shrink:0;">
            <button type="button" id="mv-cancel" style="padding:9px 14px;border-radius:12px;border:1px solid var(--nm-border,rgba(148,163,184,.25));background:transparent;color:var(--nm-text,#0f172a);font-size:12px;font-weight:700;cursor:pointer;">Cancel</button>
            <button type="button" id="mv-confirm" style="padding:9px 16px;border-radius:12px;border:none;background:var(--nm-accent,#3b82f6);color:#fff;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 6px 16px rgba(59,130,246,.3);">Move Here</button>
          </div>
        </div>
      `;

      card.querySelector('#mv-close').onclick = () => backdrop.remove();
      card.querySelector('#mv-cancel').onclick = () => backdrop.remove();
      card.querySelectorAll('[data-crumb]').forEach((b) => {
        b.onclick = () => {
          const val = b.getAttribute('data-crumb');
          browseFolderId = val ? Number(val) : null;
          renderMoveBody();
        };
      });
      card.querySelectorAll('[data-open-folder]').forEach((b) => {
        b.onclick = () => {
          browseFolderId = Number(b.getAttribute('data-open-folder'));
          renderMoveBody();
        };
      });
      card.querySelector('#mv-confirm').onclick = async () => {
        const btn = card.querySelector('#mv-confirm');
        btn.disabled = true;
        btn.textContent = 'Moving...';
        try {
          const res = await fetch('/api/files.php?action=move_item', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: itemType,
              id: itemId,
              target_folder_id: browseFolderId,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) throw new Error(data.error || 'Move failed');
          backdrop.remove();
          toast(`Moved "${item.name || itemType}" to ${currentName}`);
          if (typeof onMoved === 'function') onMoved(data);
          else refreshDriveView();
        } catch (err) {
          toast(err.message || 'Move failed', true);
          btn.disabled = false;
          btn.textContent = 'Move Here';
        }
      };
    }

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.remove();
    });

    renderMoveBody();
    document.body.appendChild(backdrop);
  }

  function closeMenus() {
    document.querySelectorAll('.cd-floating-menu').forEach((m) => m.remove());
  }

  function positionMenu(menu, anchorOrPoint) {
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    let x = 16;
    let y = 16;
    if (anchorOrPoint && typeof anchorOrPoint.getBoundingClientRect === 'function') {
      const ar = anchorOrPoint.getBoundingClientRect();
      x = Math.min(ar.right - rect.width, window.innerWidth - rect.width - 12);
      y = ar.bottom + 6;
      if (y + rect.height > window.innerHeight - 12) {
        y = Math.max(12, ar.top - rect.height - 6);
      }
    } else if (anchorOrPoint && typeof anchorOrPoint.x === 'number') {
      x = Math.min(anchorOrPoint.x, window.innerWidth - rect.width - 12);
      y = Math.min(anchorOrPoint.y, window.innerHeight - rect.height - 12);
    }
    menu.style.left = Math.max(12, x) + 'px';
    menu.style.top = Math.max(12, y) + 'px';
  }

  function buildMenuContainer(rows) {
    closeMenus();
    const menu = document.createElement('div');
    menu.className = 'cd-floating-menu';
    menu.style.cssText = 'position:fixed;z-index:10020;min-width:200px;max-width:260px;background:var(--nm-surface,#f8fafc);color:var(--nm-text,#0f172a);border:1px solid var(--nm-border,rgba(148,163,184,.25));border-radius:16px;padding:6px;box-shadow:var(--nm-out,0 16px 38px rgba(0,0,0,.22));font-size:13px;font-weight:600;';

    rows.forEach((row) => {
      if (row.divider) {
        const hr = document.createElement('div');
        hr.style.cssText = 'height:1px;background:var(--nm-border,rgba(148,163,184,.2));margin:4px 6px;';
        menu.appendChild(hr);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.cssText = `width:100%;display:flex;align-items:center;gap:10px;padding:9px 12px;border:none;border-radius:11px;background:transparent;color:${row.danger ? '#ef4444' : 'inherit'};cursor:pointer;text-align:left;font-size:12.5px;font-weight:600;`;
      btn.innerHTML = `<i class="${row.icon}" style="width:16px;text-align:center;opacity:.85;"></i><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(row.label)}</span>`;
      btn.onmouseenter = () => { btn.style.background = row.danger ? 'rgba(239,68,68,.1)' : 'var(--nm-surface-alt,rgba(148,163,184,.16))'; };
      btn.onmouseleave = () => { btn.style.background = 'transparent'; };
      btn.onclick = (e) => {
        e.stopPropagation();
        closeMenus();
        row.onClick();
      };
      menu.appendChild(btn);
    });

    setTimeout(() => {
      const dismiss = (ev) => {
        if (!menu.contains(ev.target)) {
          menu.remove();
          document.removeEventListener('click', dismiss, true);
          document.removeEventListener('contextmenu', dismiss, true);
        }
      };
      document.addEventListener('click', dismiss, true);
      document.addEventListener('contextmenu', dismiss, true);
    }, 10);

    return menu;
  }

  function openItemMenu(anchorOrPoint, item, type, callbacks) {
    const itemType = type === 'folder' ? 'folder' : 'file';
    const cb = callbacks || {};
    const clip = loadClipboard();

    const rows = [
      {
        label: 'Open',
        icon: itemType === 'folder' ? 'fa-solid fa-folder-open' : 'fa-solid fa-up-right-from-square',
        onClick: () => {
          if (typeof cb.onOpen === 'function') cb.onOpen(item);
          else if (itemType === 'folder') {
            if (typeof window.loadFiles === 'function') window.loadFiles(item.id);
            else if (typeof window.openFolder === 'function') window.openFolder(item.id);
          } else if (itemType === 'file' && typeof window.openFilePreview === 'function') {
            window.openFilePreview(item.id);
          }
        },
      },
      {
        label: 'Share',
        icon: 'fa-solid fa-share-nodes',
        onClick: () => {
          if (window.StudEShareModal) {
            window.StudEShareModal.open(item, () => refreshDriveView(), itemType);
          }
        },
      },
      {
        label: 'Make a Copy',
        icon: 'fa-regular fa-copy',
        onClick: () => copyItem(item, itemType),
      },
    ];

    if (clip) {
      rows.push({
        label: `Paste "${clip.name}"`,
        icon: 'fa-regular fa-paste',
        onClick: () => pasteHere(getCurrentFolderId()),
      });
    }

    rows.push({
      label: 'Move',
      icon: 'fa-solid fa-folder-tree',
      onClick: () => openMoveModal(item, itemType),
    });

    rows.push({
      label: 'Download',
      icon: 'fa-solid fa-download',
      onClick: () => {
        if (itemType === 'folder') {
          openDownloadChoiceModal({
            title: item.name || 'Folder',
            onOriginal: async () => {
              try {
                const res = await fetch('/api/files.php?action=bulk_download_urls', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ file_ids: [], folder_ids: [item.id] }),
                });
                const data = await res.json();
                if (!data.success) throw new Error(data.error || 'Failed to fetch folder files');
                triggerMultipleDownloads(data.files || []);
              } catch (err) {
                toast(err.message || 'Download failed', true);
              }
            },
            onZip: () => downloadFolderZip(item.id, item.share_token || null),
          });
        } else {
          openDownloadChoiceModal({
            title: item.name || 'File',
            onOriginal: () => {
              if (item.download_url) {
                const a = document.createElement('a');
                a.href = item.download_url;
                a.download = item.name || 'download';
                document.body.appendChild(a);
                a.click();
                a.remove();
              }
            },
            onZip: () => {
              window.location.href = `/api/download_multi_zip.php?scope=drive&file_ids=${encodeURIComponent(item.id)}`;
              toast('Preparing ZIP download...');
            },
          });
        }
      },
    });

    rows.push({ divider: true });
    rows.push({
      label: 'Rename',
      icon: 'fa-solid fa-pen',
      onClick: async () => {
        const next = window.prompt(`Rename ${itemType}:`, item.name || '');
        if (!next || !next.trim() || next.trim() === item.name) return;
        const res = await fetch('/api/files.php?action=rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: itemType, id: item.id, new_name: next.trim() }),
        });
        const data = await res.json();
        if (data.success) {
          toast('Renamed successfully');
          refreshDriveView();
        } else {
          toast(data.error || 'Rename failed', true);
        }
      },
    });

    rows.push({
      label: 'Delete',
      icon: 'fa-solid fa-trash',
      danger: true,
      onClick: async () => {
        if (!window.confirm(`Delete "${item.name || itemType}"?`)) return;
        const res = await fetch('/api/files.php?action=delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: itemType, id: item.id }),
        });
        const data = await res.json();
        if (data.success) {
          toast('Deleted');
          refreshDriveView();
        } else {
          toast(data.error || 'Delete failed', true);
        }
      },
    });

    const menu = buildMenuContainer(rows);
    positionMenu(menu, anchorOrPoint);
  }

  function openEmptySpaceMenu(point, currentFolderObj) {
    const clip = loadClipboard();
    const curId = getCurrentFolderId();
    const rows = [
      {
        label: 'New Folder',
        icon: 'fa-solid fa-folder-plus',
        onClick: () => {
          if (typeof window.promptNewFolder === 'function') {
            window.promptNewFolder();
          } else {
            const modal = document.getElementById('new-folder-modal');
            const inp = document.getElementById('new-folder-name');
            if (modal) {
              modal.classList.remove('hidden');
              if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
              return;
            }
            const btn = document.querySelector('[onclick*="promptNewFolder"], [onclick*="openNewFolderModal"]');
            if (btn) btn.click();
          }
        },
      },
      {
        label: 'Upload Files',
        icon: 'fa-solid fa-cloud-arrow-up',
        onClick: () => {
          const inp = document.getElementById('file-input') || document.querySelector('input[type="file"]');
          if (inp) inp.click();
        },
      },
    ];

    if (currentFolderObj && currentFolderObj.id) {
      rows.push({
        label: 'Share Current Folder',
        icon: 'fa-solid fa-share-nodes',
        onClick: () => {
          if (window.StudEShareModal) {
            window.StudEShareModal.open(currentFolderObj, () => refreshDriveView(), 'folder');
          }
        },
      });
    } else {
      rows.push({
        label: 'Share Settings',
        icon: 'fa-solid fa-share-nodes',
        onClick: () => {
          if (window.StudEShareModal) {
            window.StudEShareModal.openInfoModal();
          }
        },
      });
    }

    if (clip) {
      rows.push({
        label: `Paste "${clip.name}"`,
        icon: 'fa-regular fa-paste',
        onClick: () => pasteHere(curId),
      });
    }

    rows.push({ divider: true });
    rows.push({
      label: 'Refresh',
      icon: 'fa-solid fa-arrows-rotate',
      onClick: () => refreshDriveView(),
    });

    const menu = buildMenuContainer(rows);
    positionMenu(menu, point);
  }

  window.StudEDriveActions = {
    copyItem,
    hasClipboard: loadClipboard,
    pasteHere,
    openMoveModal,
    downloadFolderZip,
    openDownloadChoiceModal,
    triggerMultipleDownloads,
    openBulkVisibilityModal,
    toggleSelectMode,
    isSelectMode,
    isSelected,
    toggleCardSelect,
    syncSelectionVisuals,
    openItemMenu,
    openEmptySpaceMenu,
    closeMenus,
  };
})();
