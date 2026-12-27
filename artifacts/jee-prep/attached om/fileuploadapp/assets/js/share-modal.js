/* ============================================================================
   CloudDrive Unified Soft-Neumorphic Share Modal (Files & Folders)
   - Matches CloudDrive / StudE soft UI classes (studio-card, bg-slate-100, bg-blue-600)
   - Supports Public / Unlisted / Private + distinct links + Reset Link
   ============================================================================ */
(function () {
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function openShareModal(item, onUpdated, itemType) {
    if (!item || !item.id) return;
    const isFolder = itemType === 'folder';
    const endpoint = isFolder ? '/api/files.php?action=set_folder_visibility' : '/api/files.php?action=set_visibility';
    const idKey = isFolder ? 'folder_id' : 'file_id';

    let currentVis = item.visibility || (Number(item.is_public) === 1 ? 'public' : 'private');
    let publicToken = (item.share_token && !String(item.share_token).startsWith('priv_')) ? item.share_token : null;
    let unlistedToken = item.unlisted_token || null;

    const old = document.getElementById('stude-share-modal');
    if (old) old.remove();

    const modal = document.createElement('div');
    modal.id = 'stude-share-modal';
    modal.className = 'fixed inset-0 z-[10200] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm';

    const card = document.createElement('div');
    card.className = 'studio-card w-full max-w-md rounded-3xl p-6 space-y-5';
    modal.appendChild(card);

    function render() {
      const origin = window.location.origin;
      const activeToken = currentVis === 'public' ? publicToken : (currentVis === 'unlisted' ? unlistedToken : null);
      const shareUrl = activeToken ? (origin + '/share/' + activeToken) : '';

      const visOption = (mode, label, desc, icon) => {
        const active = currentVis === mode;
        return (
          '<button type="button" data-vis="' + mode + '" class="flex-1 p-3 rounded-2xl text-center transition cursor-pointer ' +
          (active ? 'bg-blue-600 text-white shadow-md' : 'bg-slate-100 text-slate-700 hover:opacity-90') + '">' +
          '  <i class="fa-solid ' + icon + ' text-sm mb-1 block"></i>' +
          '  <div class="text-xs font-bold">' + label + '</div>' +
          '  <div class="text-[10px] opacity-80 mt-0.5">' + desc + '</div>' +
          '</button>'
        );
      };

      card.innerHTML =
        '<div class="flex items-center justify-between gap-3">' +
        '  <div class="flex items-center gap-3 min-width-0" style="min-width:0;">' +
        '    <div class="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">' +
        '      <i class="fa-solid ' + (isFolder ? 'fa-folder' : 'fa-share-nodes') + '"></i>' +
        '    </div>' +
        '    <div style="min-width:0;">' +
        '      <h3 class="text-base font-extrabold truncate">Share ' + (isFolder ? 'Folder' : 'File') + '</h3>' +
        '      <p class="text-[11px] text-slate-500 truncate">' + esc(item.name) + '</p>' +
        '    </div>' +
        '  </div>' +
        '  <button type="button" id="sm-close" class="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer shrink-0">' +
        '    <i class="fa-solid fa-xmark"></i>' +
        '  </button>' +
        '</div>' +
        '<div class="flex gap-2">' +
        visOption('public', 'Public', 'Library + Link', 'fa-globe') +
        visOption('unlisted', 'Unlisted', 'Link only', 'fa-link') +
        visOption('private', 'Private', 'Only you', 'fa-lock') +
        '</div>' +
        '<div class="p-3 rounded-2xl bg-slate-100/90 text-[11px] text-slate-600 leading-relaxed">' +
        (currentVis === 'private'
          ? '<b>Private:</b> Only you can see this in your My Drive (and Admin via Admin Panel). Hidden from Public Library with no active share link.'
          : currentVis === 'unlisted'
            ? '<b>Unlisted:</b> Hidden from Public Library. Anyone with this dedicated unlisted link can view and download.'
            : '<b>Public:</b> Shown in Public Library and accessible via its public link (different from Unlisted link).' + (isFolder ? ' All nested subfolders & files inside can be browsed and downloaded as ZIP.' : '')) +
        '</div>' +
        (currentVis === 'private'
          ? '<div class="p-3.5 rounded-2xl bg-slate-100 text-xs text-slate-600 text-center">' +
            '  <i class="fa-solid fa-shield-halved mr-1.5 text-blue-500"></i>No share link generated while Private.' +
            '</div>'
          : '<div class="space-y-2.5">' +
            '  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">' +
                 (currentVis === 'public' ? 'Public Share Link' : 'Unlisted Link (separate from Public)') +
            '  </div>' +
            '  <div class="flex gap-2">' +
            '    <input id="sm-url" type="text" readonly value="' + esc(shareUrl) + '" class="flex-1 px-3 py-2 rounded-xl text-xs font-mono" />' +
            '    <button type="button" id="sm-copy" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">Copy</button>' +
            '  </div>' +
            '  <button type="button" id="sm-reset" class="w-full py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">' +
            '    <i class="fa-solid fa-rotate-right mr-1.5"></i>Reset Link (invalidate old URL)' +
            '  </button>' +
            '</div>'
        );

      card.querySelector('#sm-close').onclick = () => modal.remove();
      modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

      card.querySelectorAll('[data-vis]').forEach((btn) => {
        btn.onclick = async () => {
          const next = btn.getAttribute('data-vis');
          const payload = { visibility: next };
          payload[idKey] = item.id;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const d = await res.json();
          if (d && d.success) {
            currentVis = d.visibility;
            publicToken = d.share_token;
            unlistedToken = d.unlisted_token;
            item.visibility = currentVis;
            item.is_public = d.is_public;
            item.share_token = publicToken;
            item.unlisted_token = unlistedToken;
            if (onUpdated) onUpdated(item);
            render();
          } else {
            alert((d && d.error) || 'Failed to update visibility.');
          }
        };
      });

      const copyBtn = card.querySelector('#sm-copy');
      if (copyBtn) {
        copyBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(shareUrl);
            copyBtn.textContent = 'Copied!';
          } catch {
            card.querySelector('#sm-url').select();
            document.execCommand('copy');
            copyBtn.textContent = 'Copied!';
          }
          setTimeout(() => { if (copyBtn) copyBtn.textContent = 'Copy'; }, 1400);
        };
      }

      const resetBtn = card.querySelector('#sm-reset');
      if (resetBtn) {
        resetBtn.onclick = async () => {
          const payload = { visibility: currentVis, reset_link: true };
          payload[idKey] = item.id;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const d = await res.json();
          if (d && d.success) {
            publicToken = d.share_token;
            unlistedToken = d.unlisted_token;
            item.share_token = publicToken;
            item.unlisted_token = unlistedToken;
            if (onUpdated) onUpdated(item);
            render();
          }
        };
      }
    }

    render();
    document.body.appendChild(modal);
  }

  function openInfoModal() {
    const old = document.getElementById('stude-share-modal');
    if (old) old.remove();
    const modal = document.createElement('div');
    modal.id = 'stude-share-modal';
    modal.className = 'fixed inset-0 z-[10200] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm';
    modal.innerHTML =
      '<div class="studio-card w-full max-w-md rounded-3xl p-6 space-y-4">' +
      '  <div class="flex items-center justify-between">' +
      '    <h3 class="text-base font-extrabold flex items-center gap-2"><i class="fa-solid fa-share-nodes text-blue-600"></i>Share Visibility Guide</h3>' +
      '    <button type="button" id="sm-info-close" class="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"><i class="fa-solid fa-xmark"></i></button>' +
      '  </div>' +
      '  <div class="space-y-2.5 text-xs text-slate-600">' +
      '    <div class="p-3 rounded-2xl bg-slate-100"><b>Private:</b> Only you (My Drive) and Admin (Admin Panel) can see it. Hidden from Public Library with no share link.</div>' +
      '    <div class="p-3 rounded-2xl bg-slate-100"><b>Unlisted:</b> Generates a unique link so anyone with the link can view or download. Not shown in Public Library.</div>' +
      '    <div class="p-3 rounded-2xl bg-slate-100"><b>Public:</b> Generates a distinct Public link and lists the file or folder (including nested folders & ZIP download) in Public Library.</div>' +
      '  </div>' +
      '  <p class="text-[11px] text-slate-500">Right-click any file or folder (or tap the 3-dot icon on phone) and choose <b>Share</b> to switch visibility.</p>' +
      '</div>';
    modal.querySelector('#sm-info-close').onclick = () => modal.remove();
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    document.body.appendChild(modal);
  }

  window.StudEShareModal = { open: openShareModal, openInfoModal };
})();
