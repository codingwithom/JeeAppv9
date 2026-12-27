<?php
require_once __DIR__ . '/config/db.php';
$pdo = getDBConnection();
$clientIP = getClientIP();
if (isIPBlocked($clientIP, $pdo)) {
    http_response_code(403);
    die('Access denied. Your IP address has been blocked by administrator.');
}
$isLoggedIn = !empty($_SESSION['user_id']);
$username = $_SESSION['username'] ?? '';
$role = $_SESSION['role'] ?? '';
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Public Library — Browse &amp; Share Files | CloudUpload</title>
  <?php
    $seoTitle = 'Public Library — Browse, Preview & Share Files | CloudUpload';
    $seoDescription = 'Explore publicly shared videos, photos, music, documents, folders, and ZIP downloads on the CloudUpload Community Public Library.';
    $__sharedTok = trim($_GET['file'] ?? '');
    if ($__sharedTok !== '') {
        try {
            $__s = $pdo->prepare("SELECT name, size_bytes, mime_type FROM files WHERE (share_token = ? AND (visibility IS NULL OR visibility = 'public')) OR (unlisted_token = ? AND visibility = 'unlisted') LIMIT 1");
            $__s->execute([$__sharedTok, $__sharedTok]);
            $__sf = $__s->fetch();
            if ($__sf) {
                $__mb = round(((int)$__sf['size_bytes']) / (1024 * 1024), 2);
                $__sz = $__mb < 0.1 ? (round(((int)$__sf['size_bytes']) / 1024, 1) . ' KB') : ($__mb . ' MB');
                $seoTitle = $__sf['name'] . ' — Shared on CloudUpload';
                $seoDescription = 'Preview and download "' . $__sf['name'] . '" (' . $__sz . ') directly on CloudUpload.';
            }
        } catch (Exception $e) {}
    }
    require __DIR__ . '/includes/seo_head.php';
  ?>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&family=Share+Tech+Mono&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/stude-theme.css?v=5">
  <script src="/assets/js/vfx.js" defer></script>
  <script src="/assets/js/turbo-transfer.js" defer></script>
  <script src="/assets/js/yt-player.js" defer></script>
  <script src="/assets/js/audio-player.js?v=4" defer></script>
  <script src="/assets/js/media-pipeline.js" defer></script>
  <style>
    @keyframes uploadShimmer {
      0% { background-position: 0% 50%; }
      100% { background-position: 200% 50%; }
    }
    .upload-bar-animated {
      background: linear-gradient(90deg, #2563eb, #06b6d4, #6366f1, #2563eb);
      background-size: 200% 100%;
      animation: uploadShimmer 1.8s linear infinite;
    }
    .explorer-filmstrip {
      background: #141414;
      border-top: 8px dashed rgba(255,255,255,0.88);
      border-bottom: 8px dashed rgba(255,255,255,0.88);
    }
  </style>
  <script src="/assets/js/share-modal.js?v=3" defer></script>
  <script src="/assets/js/drive-actions.js?v=3" defer></script>
  <script src="/assets/js/stude-nav.js?v=5" defer></script>
</head>
<body class="bg-slate-50 text-slate-900 font-sans antialiased min-h-screen flex flex-col">

  <!-- Navbar -->
  <header class="bg-white border-b border-slate-200 sticky top-0 z-30 px-4 sm:px-8 py-3 flex items-center justify-between shadow-xs">
    <div class="flex items-center space-x-3">
      <a href="/" class="flex items-center space-x-2.5">
        <div class="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white">
          <i class="fa-solid fa-globe text-base"></i>
        </div>
        <div>
          <span class="font-bold text-base sm:text-lg tracking-tight">Public Library</span>
          <span class="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 ml-1">Open</span>
        </div>
      </a>
    </div>

    <div class="flex items-center space-x-2 sm:space-x-3">
      <button onclick="openGuestUploadFlow()" class="px-3.5 py-2 bg-blue-600 text-white text-xs font-bold rounded-xl flex items-center space-x-1.5">
        <i class="fa-solid fa-cloud-arrow-up"></i>
        <span><?= $isLoggedIn ? 'Upload Files' : 'Guest Upload' ?></span>
      </button>
    </div>
  </header>

  <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">

    <!-- Hero Banner -->
    <section class="rounded-3xl p-6 sm:p-8 neo-guest-banner flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
      <div class="space-y-2 max-w-2xl">
        <h1 class="text-2xl sm:text-3xl font-extrabold">Community Public Library</h1>
        <p class="text-xs sm:text-sm text-slate-500">
          Publicly shared files appear here with fast cached thumbnails. Only you or an admin can switch your files between Public and My Drive Only.
        </p>
      </div>
      <div class="flex flex-wrap gap-2.5">
        <?php if (!$isLoggedIn): ?>
          <button onclick="quickGuestLogin()" id="btn-guest-login" class="px-5 py-3 bg-blue-600 font-bold text-xs sm:text-sm rounded-2xl flex items-center space-x-2">
            <i class="fa-solid fa-user-astronaut"></i>
            <span>Continue as Guest</span>
          </button>
        <?php else: ?>
          <div class="px-4 py-2.5 rounded-2xl bg-white text-xs flex items-center space-x-2">
            <i class="fa-solid fa-circle-check text-emerald-500"></i>
            <span>Signed in as <strong><?= htmlspecialchars($username) ?></strong><?= $role === 'guest' ? ' (Guest)' : '' ?></span>
          </div>
        <?php endif; ?>
        <button onclick="loadLibrary()" class="px-4 py-3 bg-slate-100 font-semibold text-xs sm:text-sm rounded-2xl flex items-center space-x-2">
          <i class="fa-solid fa-rotate-right"></i>
          <span>Refresh</span>
        </button>
      </div>
    </section>

    <!-- Search & Filter Bar -->
    <section class="rounded-2xl bg-white p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
      <div class="relative flex-1 max-w-md">
        <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
        <input id="lib-search" type="text" placeholder="Search by name, date, uploader, or size..." class="w-full pl-9 pr-4 py-2.5 rounded-xl text-xs sm:text-sm">
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" id="lib-select-toggle" onclick="toggleSelectMode()" class="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer">
          <i class="fa-regular fa-square-check"></i>
          <span>Select</span>
        </button>
        <select id="lib-type" class="px-3 py-2.5 rounded-xl text-xs font-semibold">
          <option value="all">All Types</option>
          <option value="video">Videos</option>
          <option value="image">Images</option>
          <option value="audio">Audio</option>
          <option value="document">Documents</option>
          <option value="archive">Archives</option>
        </select>
        <select id="lib-sort" class="px-3 py-2.5 rounded-xl text-xs font-semibold">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="largest">Largest First</option>
          <option value="name">Name (A-Z)</option>
        </select>
      </div>
    </section>

    <!-- Files Grid (Windows Explorer Style Thumbnails) -->
    <section id="lib-status" class="text-xs text-slate-400 font-mono">Loading public library...</section>
    <section id="lib-grid" class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5"></section>

  </main>

  <!-- Hidden Multi-File Upload Input -->
  <input id="lib-file-input" type="file" class="hidden" multiple>

  <!-- Preview Modal -->
  <div id="preview-modal" class="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-50 hidden items-center justify-center p-4">
    <div class="bg-white rounded-3xl max-w-4xl w-full overflow-hidden shadow-2xl">
      <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <h3 id="preview-title" class="font-bold text-sm truncate pr-4">Preview</h3>
        <button onclick="closePreview()" class="p-2 rounded-xl bg-slate-100 text-xs">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div id="preview-body" class="p-4 flex items-center justify-center min-h-[260px] max-h-[75vh] overflow-auto"></div>
    </div>
  </div>

  <script>
    let isSignedIn = <?= $isLoggedIn ? 'true' : 'false' ?>;

    function formatBytes(bytes) {
      if (!bytes || bytes <= 0) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return (bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 2) + ' ' + sizes[i];
    }

    function fileExt(name) {
      const m = String(name || '').match(/\.([a-zA-Z0-9]{1,6})$/);
      return m ? m[1].toUpperCase() : 'FILE';
    }

    function iconForMime(mime) {
      if (!mime) return 'fa-file';
      if (mime.startsWith('video/')) return 'fa-film';
      if (mime.startsWith('image/')) return 'fa-image';
      if (mime.startsWith('audio/')) return 'fa-music';
      if (mime.includes('pdf')) return 'fa-file-pdf';
      if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z') || mime.includes('tar')) return 'fa-file-zipper';
      if (mime.includes('text') || mime.includes('document') || mime.includes('msword')) return 'fa-file-lines';
      return 'fa-file';
    }

    function escapeHtml(s) {
      return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function classifyLibFile(f) {
      const mime = String(f.mime_type || '').toLowerCase().trim();
      const ext = fileExt(f.name).toLowerCase();
      if (mime.startsWith('image/') || /^(png|jpe?g|webp|gif|bmp|svg|avif)$/.test(ext)) return 'image';
      if (mime.startsWith('audio/') || /^(mp3|wav|ogg|m4a|flac|aac|opus)$/.test(ext)) return 'audio';
      if (mime.startsWith('video/') || /^(mp4|mkv|webm|mov|avi|flv|m4v)$/.test(ext)) return 'video';
      if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
      if (/^(zip|rar|7z|tar|gz|bz2)$/.test(ext) || mime.includes('zip') || mime.includes('rar') || mime.includes('compressed')) return 'archive';
      return 'file';
    }

    function buildThumbHtml(f) {
      const kind = classifyLibFile(f);
      const ext = escapeHtml(fileExt(f.name));
      const fid = escapeHtml(String(f.id));
      if (kind === 'image') {
        return (
          '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center">' +
          '  <img data-lib-thumb-id="' + fid + '" alt="' + escapeHtml(f.name) + '" loading="lazy" decoding="async" class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105">' +
          '  <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-bold font-mono">' + ext + '</span>' +
          '</div>'
        );
      }
      if (kind === 'video') {
        return (
          '<div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">' +
          '  <img data-lib-thumb-id="' + fid + '" alt="' + escapeHtml(f.name) + '" loading="lazy" decoding="async" class="w-full h-full object-cover opacity-0 transition-opacity duration-300">' +
          '  <div class="absolute inset-0 flex items-center justify-center bg-slate-950/25 pointer-events-none">' +
          '    <div class="w-10 h-10 rounded-full bg-white/95 flex items-center justify-center text-slate-900 shadow-lg transition-transform duration-200 group-hover:scale-110">' +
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

    async function loadLibrary() {
      const q = document.getElementById('lib-search').value.trim();
      const type = document.getElementById('lib-type').value;
      const sort = document.getElementById('lib-sort').value;
      const status = document.getElementById('lib-status');
      const grid = document.getElementById('lib-grid');

      status.textContent = 'Scanning public library...';
      try {
        const res = await fetch('/api/files.php?action=public_library&q=' + encodeURIComponent(q) + '&type=' + encodeURIComponent(type) + '&sort=' + encodeURIComponent(sort));
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to load library');
        const files = data.files || [];
        const folders = data.folders || [];
        status.textContent = folders.length + ' folder(s), ' + files.length + ' public file(s) available';

        if (files.length === 0 && folders.length === 0) {
          grid.innerHTML =
            '<div class="col-span-full rounded-3xl bg-white p-10 text-center space-y-3">' +
            '  <i class="fa-solid fa-box-open text-4xl text-blue-500"></i>' +
            '  <h3 class="font-bold text-lg">No public files yet</h3>' +
            '  <p class="text-xs text-slate-400">Upload one or multiple files to share them with everyone!</p>' +
            '  <button onclick="openGuestUploadFlow()" class="mt-2 px-5 py-2.5 bg-blue-600 text-xs font-bold rounded-xl">Upload Files</button>' +
            '</div>';
          return;
        }

        const folderHtml = folders.map((fo, fIdx) => {
          const safeName = escapeHtml(fo.name);
          const isSel = selectedFolders.has(Number(fo.id));
          return (
            '<div data-lib-folder="' + fIdx + '" data-folder-id="' + escapeHtml(String(fo.id)) + '" class="lib-open-item group flex flex-col gap-2 cursor-pointer select-none transition-transform duration-200 rounded-2xl p-1 ' + (isSel ? 'ring-2 ring-blue-600 bg-blue-50/40' : '') + '" title="' + safeName + '">' +
            '  <div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-amber-50/80 flex items-center justify-center">' +
            '    <i class="fa-solid fa-folder text-5xl text-amber-400"></i>' +
            '    <span data-sel-badge class="' + (selectMode ? 'flex' : 'hidden') + ' absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 items-center justify-center z-10 text-[10px] ' + (isSel ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white/90 border-slate-300 text-transparent') + '"><i class="fa-solid fa-check"></i></span>' +
            '    <button type="button" data-lib-folder-dots="' + fIdx + '" class="absolute top-1.5 right-1.5 w-7 h-7 flex items-center justify-center z-10 cursor-pointer" title="Folder options">' +
            '      <i class="fa-solid fa-ellipsis-vertical text-sm"></i>' +
            '    </button>' +
            '  </div>' +
            '  <div class="min-w-0 px-0.5">' +
            '    <div class="font-bold text-xs truncate text-slate-900">' + safeName + '</div>' +
            '    <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">' +
            '      <span>Folder</span>' +
            '      <span class="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[9px] font-bold uppercase">Public</span>' +
            '    </div>' +
            '  </div>' +
            '</div>'
          );
        }).join('');

        lastLoadedFolders = folders;
        lastLoadedFiles = files;

        grid.innerHTML = folderHtml + files.map((f, idx) => {
          const safeName = escapeHtml(f.name);
          const safeUploader = escapeHtml(f.uploader_name);
          const isSel = selectedFiles.has(Number(f.id));
          const guestBadge = f.is_guest ? '<span class="px-1.5 py-0.5 rounded bg-blue-100 text-[9px] font-bold uppercase ml-1">Guest</span>' : '';
          const expBadge = f.expires_at ? '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 text-[9px] font-mono mt-1"><i class="fa-solid fa-clock"></i>Auto-del ' + escapeHtml(f.expires_at.slice(0, 16)) + '</span>' : '';
          return (
            '<div data-file-id="' + escapeHtml(String(f.id)) + '" data-lib-open="' + idx + '" class="lib-open-item group flex flex-col gap-2 cursor-pointer select-none transition-transform duration-200 rounded-2xl p-1 ' + (isSel ? 'ring-2 ring-blue-600 bg-blue-50/40' : '') + '" title="' + safeName + ' — click to open">' +
            buildThumbHtml(f).replace('</div>', '<span data-sel-badge class="' + (selectMode ? 'flex' : 'hidden') + ' absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 items-center justify-center z-10 text-[10px] ' + (isSel ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white/90 border-slate-300 text-transparent') + '"><i class="fa-solid fa-check"></i></span><button type="button" data-lib-file-dots="' + idx + '" class="absolute top-1.5 right-1.5 w-7 h-7 flex items-center justify-center z-10 cursor-pointer" title="File options"><i class="fa-solid fa-ellipsis-vertical text-sm"></i></button></div>') +
            '  <div class="min-w-0 px-0.5">' +
            '    <div class="font-bold text-xs truncate text-slate-900" title="' + safeName + '">' + safeName + '</div>' +
            '    <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">' +
            '      <span>' + formatBytes(f.size_bytes) + '</span>' +
            '      <span class="truncate"><i class="fa-solid fa-user mr-1"></i>' + safeUploader + guestBadge + '</span>' +
            '    </div>' +
            (f.folder_path ? '    <div class="text-[10px] text-blue-600 truncate mt-0.5"><i class="fa-solid fa-folder mr-1 text-amber-400"></i>' + escapeHtml(f.folder_path) + '</div>' : '') +
            expBadge +
            '  </div>' +
            '</div>'
          );
        }).join('');

        grid.querySelectorAll('[data-lib-thumb-id]').forEach((imgEl) => {
          const id = imgEl.getAttribute('data-lib-thumb-id');
          const f = files.find((item) => String(item.id) === String(id));
          if (!f) return;
          const kind = classifyLibFile(f);
          imgEl.onload = () => { imgEl.classList.remove('opacity-0'); imgEl.classList.add('opacity-100'); };
          const fallback = () => {
            if (kind === 'image' && !imgEl.dataset.triedFull && f.stream_url) {
              imgEl.dataset.triedFull = '1';
              imgEl.src = f.stream_url;
            }
          };
          if (window.StudEMediaPipeline) {
            window.StudEMediaPipeline.loadThumbProgressive(imgEl, f, fallback);
          } else {
            imgEl.src = f.thumb_url || (kind === 'image' ? f.stream_url : '');
          }
        });
        if (window.StudEAudioPlayer) window.StudEAudioPlayer.refreshCardIndicators();

        const bindLongPress = (el, getItem, kind) => {
          let holdTimer = null;
          el.addEventListener('touchstart', (ev) => {
            if (selectMode || ev.touches.length !== 1 || ev.target.closest('button')) return;
            const t = ev.touches[0];
            const pt = { x: t.clientX, y: t.clientY };
            holdTimer = setTimeout(() => {
              holdTimer = null;
              openLibItemMenu(pt, getItem(), kind);
            }, 520);
          }, { passive: true });
          el.addEventListener('touchmove', () => { clearTimeout(holdTimer); holdTimer = null; }, { passive: true });
          el.addEventListener('touchend', () => { clearTimeout(holdTimer); holdTimer = null; }, { passive: true });
        };

        grid.querySelectorAll('[data-lib-folder]').forEach(card => {
          const fIdx = parseInt(card.getAttribute('data-lib-folder'), 10);
          const fo = folders[fIdx];
          if (!fo) return;
          card.addEventListener('click', (e) => {
            if (e.target.closest('[data-lib-folder-dots]')) return;
            if (selectMode) {
              toggleItemSelected('folder', fo.id, card);
              return;
            }
            if (fo.share_url) window.location.href = fo.share_url;
          });
          card.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            openLibItemMenu({ x: e.clientX, y: e.clientY }, fo, 'folder');
          });
          bindLongPress(card, () => fo, 'folder');
        });

        grid.querySelectorAll('[data-lib-folder-dots]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const fIdx = parseInt(btn.getAttribute('data-lib-folder-dots'), 10);
            const fo = folders[fIdx];
            if (fo) openLibItemMenu(btn, fo, 'folder');
          });
        });

        grid.querySelectorAll('[data-lib-file-dots]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const idx = parseInt(btn.getAttribute('data-lib-file-dots'), 10);
            const f = files[idx];
            if (f) openLibItemMenu(btn, f, 'file');
          });
        });

        grid.querySelectorAll('[data-lib-open]').forEach(card => {
          const idx = parseInt(card.getAttribute('data-lib-open'), 10);
          const f = files[idx];
          if (!f) return;
          card.addEventListener('click', (e) => {
            if (e.target.closest('[data-lib-file-dots]')) return;
            if (selectMode) {
              toggleItemSelected('file', f.id, card);
              return;
            }
            if (classifyLibFile(f) === 'audio' && window.StudEAudioPlayer) {
              window.StudEAudioPlayer.play({
                id: f.id,
                name: f.name,
                url: f.stream_url,
                download_url: f.download_url,
                share_url: f.share_url || ('/share/' + f.share_token),
              });
              return;
            }
            if (window.StudEMediaPipeline) window.StudEMediaPipeline.prefetchAdjacentThumbs(files, idx, 2);
            previewFile(f.name, f.mime_type, f.stream_url, f);
          });
          card.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            openLibItemMenu({ x: e.clientX, y: e.clientY }, f, 'file');
          });
          bindLongPress(card, () => f, 'file');
        });
        updateSelectionBar();
      } catch (e) {
        status.textContent = 'Error: ' + e.message;
      }
    }

    // ---- Multi-Select Mode ----
    let selectMode = false;
    let lastLoadedFolders = [];
    let lastLoadedFiles = [];
    const selectedFiles = new Set();
    const selectedFolders = new Set();

    function toggleSelectMode(forceState) {
      selectMode = typeof forceState === 'boolean' ? forceState : !selectMode;
      const btn = document.getElementById('lib-select-toggle');
      if (btn) {
        btn.className = selectMode
          ? 'px-3.5 py-2.5 rounded-xl text-xs font-bold bg-blue-600 text-white inline-flex items-center gap-1.5 transition cursor-pointer shadow-sm'
          : 'px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer';
        btn.innerHTML = selectMode
          ? '<i class="fa-solid fa-xmark"></i><span>Cancel Select</span>'
          : '<i class="fa-regular fa-square-check"></i><span>Select</span>';
      }
      if (!selectMode) {
        selectedFiles.clear();
        selectedFolders.clear();
      }
      document.querySelectorAll('[data-sel-badge]').forEach((el) => {
        el.classList.toggle('hidden', !selectMode);
        el.classList.toggle('flex', selectMode);
      });
      if (!selectMode) {
        document.querySelectorAll('[data-lib-open], [data-lib-folder]').forEach((c) => {
          c.classList.remove('ring-2', 'ring-blue-600', 'bg-blue-50/40');
          const b = c.querySelector('[data-sel-badge]');
          if (b) { b.className = 'hidden absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 items-center justify-center z-10 text-[10px] bg-white/90 border-slate-300 text-transparent'; }
        });
      }
      updateSelectionBar();
    }

    function toggleItemSelected(kind, id, cardEl) {
      const nid = Number(id);
      const set = kind === 'folder' ? selectedFolders : selectedFiles;
      const isNow = !set.has(nid);
      if (isNow) set.add(nid);
      else set.delete(nid);
      if (cardEl) {
        cardEl.classList.toggle('ring-2', isNow);
        cardEl.classList.toggle('ring-blue-600', isNow);
        cardEl.classList.toggle('bg-blue-50/40', isNow);
        const b = cardEl.querySelector('[data-sel-badge]');
        if (b) {
          b.className = 'flex absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 items-center justify-center z-10 text-[10px] ' +
            (isNow ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white/90 border-slate-300 text-transparent');
        }
      }
      updateSelectionBar();
    }

    function updateSelectionBar() {
      const total = selectedFiles.size + selectedFolders.size;
      let bar = document.getElementById('lib-selection-bar');
      if (!selectMode && total === 0) {
        if (bar) bar.remove();
        return;
      }
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'lib-selection-bar';
        bar.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:10040;max-width:calc(100vw - 24px);';
        bar.className = 'bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-slate-700 flex flex-wrap items-center gap-2.5 text-xs font-bold';
        document.body.appendChild(bar);
      }
      bar.innerHTML =
        '<span class="px-2.5 py-1 rounded-lg bg-blue-600/30 text-blue-300">' + total + ' selected</span>' +
        '<button type="button" id="sel-all-btn" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer">Select All</button>' +
        '<button type="button" id="sel-dl-btn" ' + (total === 0 ? 'disabled' : '') + ' class="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-download"></i><span>Download ' + (total > 1 ? 'ZIP' : '') + '</span></button>' +
        '<button type="button" id="sel-cancel-btn" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer">Cancel</button>';

      bar.querySelector('#sel-all-btn').onclick = () => {
        lastLoadedFolders.forEach((fo) => selectedFolders.add(Number(fo.id)));
        lastLoadedFiles.forEach((f) => selectedFiles.add(Number(f.id)));
        document.querySelectorAll('[data-lib-open], [data-lib-folder]').forEach((c) => {
          c.classList.add('ring-2', 'ring-blue-600', 'bg-blue-50/40');
          const b = c.querySelector('[data-sel-badge]');
          if (b) b.className = 'flex absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 items-center justify-center z-10 text-[10px] bg-blue-600 border-blue-600 text-white';
        });
        updateSelectionBar();
      };
      bar.querySelector('#sel-cancel-btn').onclick = () => toggleSelectMode(false);
      bar.querySelector('#sel-dl-btn').onclick = () => downloadSelectedItems();
    }

    function openPublicDownloadChoice(fileIds, folderIds, label) {
      const fIds = Array.isArray(fileIds) ? fileIds.filter(Boolean) : [];
      const foIds = Array.isArray(folderIds) ? folderIds.filter(Boolean) : [];
      if (!fIds.length && !foIds.length) return;
      const runOriginal = async () => {
        if (fIds.length === 1 && foIds.length === 0) {
          const found = lastLoadedFiles.find((x) => Number(x.id) === Number(fIds[0]));
          if (found && (found.download_url || found.stream_url)) {
            const a = document.createElement('a');
            a.href = found.download_url || found.stream_url;
            a.download = found.name || 'file';
            document.body.appendChild(a); a.click(); a.remove();
            showLibToast('Downloading original file...');
            return;
          }
        }
        try {
          const res = await fetch('/api/files.php?action=public_download_urls&file_ids=' + encodeURIComponent(fIds.join(',')) + '&folder_ids=' + encodeURIComponent(foIds.join(',')));
          const data = await res.json();
          if (!data.success || !Array.isArray(data.files) || data.files.length === 0) throw new Error('No downloadable files found.');
          if (window.StudEDriveActions) window.StudEDriveActions.triggerMultipleDownloads(data.files);
          else {
            data.files.forEach((it, i) => setTimeout(() => {
              const a = document.createElement('a'); a.href = it.url; a.download = it.name || 'file';
              document.body.appendChild(a); a.click(); a.remove();
            }, i * 320));
          }
          showLibToast('Downloading ' + data.files.length + ' original file(s)...');
        } catch (err) {
          showLibToast(err.message || 'Download failed.');
        }
      };
      const runZip = () => {
        if (foIds.length === 1 && fIds.length === 0) {
          const fo = lastLoadedFolders.find((x) => Number(x.id) === Number(foIds[0]));
          if (fo && fo.share_token) {
            window.location.href = '/api/download_folder_zip.php?token=' + encodeURIComponent(fo.share_token);
            showLibToast('Preparing folder ZIP...');
            return;
          }
        }
        window.location.href = '/api/download_multi_zip.php?file_ids=' + encodeURIComponent(fIds.join(',')) + '&folder_ids=' + encodeURIComponent(foIds.join(','));
        showLibToast('Preparing ZIP download...');
      };
      if (window.StudEDriveActions && window.StudEDriveActions.openDownloadChoiceModal) {
        window.StudEDriveActions.openDownloadChoiceModal({
          title: label || 'Download',
          onOriginal: runOriginal,
          onZip: runZip,
        });
      } else {
        runZip();
      }
    }

    function downloadSelectedItems() {
      const fIds = Array.from(selectedFiles);
      const foIds = Array.from(selectedFolders);
      if (fIds.length === 0 && foIds.length === 0) return;
      openPublicDownloadChoice(fIds, foIds, (fIds.length + foIds.length) + ' selected item(s)');
    }

    // ---- Context / Long-Press / 3-Dot Menu: Info, Download, Share ----
    function openLibItemMenu(anchorOrPt, item, kind) {
      if (!item) return;
      const oldM = document.getElementById('lib-dot-menu');
      if (oldM) oldM.remove();

      const menu = document.createElement('div');
      menu.id = 'lib-dot-menu';
      menu.style.cssText = 'position:fixed;z-index:10050;min-width:190px;background:var(--nm-surface,#fff);color:var(--nm-text,#0f172a);border:1px solid var(--nm-border,rgba(148,163,184,.25));border-radius:16px;padding:6px;box-shadow:0 16px 38px rgba(0,0,0,.22);font-size:12.5px;font-weight:700;';
      menu.innerHTML =
        '<button type="button" data-act="info" style="width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border:none;border-radius:10px;background:transparent;cursor:pointer;text-align:left;"><i class="fa-solid fa-circle-info text-blue-600 w-4"></i>Info</button>' +
        '<button type="button" data-act="dl" style="width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border:none;border-radius:10px;background:transparent;cursor:pointer;text-align:left;"><i class="fa-solid ' + (kind === 'folder' ? 'fa-file-zipper' : 'fa-download') + ' text-emerald-600 w-4"></i>' + (kind === 'folder' ? 'Download (ZIP)' : 'Download') + '</button>' +
        '<button type="button" data-act="share" style="width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border:none;border-radius:10px;background:transparent;cursor:pointer;text-align:left;"><i class="fa-solid fa-share-nodes text-indigo-600 w-4"></i>Share</button>';

      document.body.appendChild(menu);
      const mw = 195, mh = 132;
      let left = 12, top = 12;
      if (anchorOrPt && typeof anchorOrPt.getBoundingClientRect === 'function') {
        const r = anchorOrPt.getBoundingClientRect();
        left = Math.min(r.right - mw, window.innerWidth - mw - 12);
        top = r.bottom + 6;
      } else if (anchorOrPt && typeof anchorOrPt.x === 'number') {
        left = Math.min(anchorOrPt.x, window.innerWidth - mw - 12);
        top = Math.min(anchorOrPt.y, window.innerHeight - mh - 12);
      }
      menu.style.left = Math.max(12, left) + 'px';
      menu.style.top = Math.max(12, top) + 'px';

      menu.querySelector('[data-act="info"]').onclick = () => { menu.remove(); openLibInfoModal(item, kind); };
      menu.querySelector('[data-act="dl"]').onclick = () => {
        menu.remove();
        if (kind === 'folder') openPublicDownloadChoice([], [item.id], item.name || 'Folder');
        else openPublicDownloadChoice([item.id], [], item.name || 'File');
      };
      menu.querySelector('[data-act="share"]').onclick = () => {
        menu.remove();
        openShareCardModal(item.share_url || ('/share/' + item.share_token), item.name);
      };

      setTimeout(() => {
        const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', close, true); document.removeEventListener('contextmenu', close, true); } };
        document.addEventListener('click', close, true);
        document.addEventListener('contextmenu', close, true);
      }, 15);
    }

    // ---- Info Modal (File + Owner Details) ----
    function openLibInfoModal(item, kind) {
      const old = document.getElementById('lib-info-modal');
      if (old) old.remove();
      const relUrl = item.share_url || (item.share_token ? '/share/' + item.share_token : '');
      const fullUrl = relUrl ? (window.location.origin + relUrl) : '';
      const isGuest = !!item.is_guest || (item.uploader_role === 'guest');
      const idLabel = isGuest ? ('Guest ID #' + (item.uploader_id || '—')) : ('User ID #' + (item.uploader_id || '—'));
      const createdStr = item.created_at ? new Date(String(item.created_at).replace(' ', 'T')).toLocaleString() : '—';

      const modal = document.createElement('div');
      modal.id = 'lib-info-modal';
      modal.className = 'fixed inset-0 z-[10300] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4';
      modal.innerHTML =
        '<div class="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4">' +
        '  <div class="flex items-start justify-between gap-3">' +
        '    <div class="flex items-center gap-3 min-w-0">' +
        '      <div class="w-11 h-11 rounded-2xl ' + (kind === 'folder' ? 'bg-amber-50 text-amber-500' : 'bg-blue-50 text-blue-600') + ' flex items-center justify-center text-lg shrink-0"><i class="fa-solid ' + (kind === 'folder' ? 'fa-folder' : 'fa-file') + '"></i></div>' +
        '      <div class="min-w-0">' +
        '        <h3 class="text-sm font-extrabold text-slate-900 truncate" title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '</h3>' +
        '        <p class="text-[11px] text-slate-500">' + (kind === 'folder' ? 'Public Folder' : escapeHtml(item.mime_type || 'File')) + '</p>' +
        '      </div>' +
        '    </div>' +
        '    <button type="button" id="info-close" class="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"><i class="fa-solid fa-xmark"></i></button>' +
        '  </div>' +
        '  <div class="space-y-2 text-xs bg-slate-50 rounded-2xl p-4 border border-slate-200">' +
        (kind === 'folder' ? '' : '    <div class="flex justify-between gap-2"><span class="text-slate-500">Size</span><span class="font-bold text-slate-800 font-mono">' + formatBytes(item.size_bytes) + '</span></div>') +
        '    <div class="flex justify-between gap-2"><span class="text-slate-500">Uploaded</span><span class="font-semibold text-slate-800 text-right">' + escapeHtml(createdStr) + '</span></div>' +
        '    <div class="flex justify-between gap-2"><span class="text-slate-500">Owner</span><span class="font-bold text-slate-800">' + escapeHtml(item.uploader_name || 'Guest') + (isGuest ? ' <span class="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[9px]">GUEST</span>' : '') + '</span></div>' +
        '    <div class="flex justify-between gap-2"><span class="text-slate-500">Account ID</span><span class="font-mono font-semibold text-slate-800">' + escapeHtml(idLabel) + '</span></div>' +
        '    <div class="flex justify-between gap-2"><span class="text-slate-500">Email</span><span class="font-semibold text-slate-800 truncate">' + escapeHtml(item.uploader_email || (isGuest ? 'Guest session (no email)' : '—')) + '</span></div>' +
        '  </div>' +
        (fullUrl ? '  <div class="flex gap-2"><input type="text" readonly value="' + escapeHtml(fullUrl) + '" onclick="this.select()" class="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700"><button type="button" id="info-copy" class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">Copy</button></div>' : '') +
        '</div>';
      modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
      modal.querySelector('#info-close').onclick = () => modal.remove();
      const copyBtn = modal.querySelector('#info-copy');
      if (copyBtn) copyBtn.onclick = async () => { await copyTextSafe(fullUrl); showLibToast('Link copied!'); };
      document.body.appendChild(modal);
    }

    // ---- Share Card Modal (WhatsApp, Telegram, X, Facebook, SMS, Email, Native Phone Sheet, Copy Link) ----
    function openShareCardModal(rawUrl, title) {
      const old = document.getElementById('lib-share-card-modal');
      if (old) old.remove();
      const fullUrl = String(rawUrl || '').startsWith('http')
        ? rawUrl
        : (window.location.origin + (String(rawUrl || '').startsWith('/') ? rawUrl : '/' + rawUrl));
      const encUrl = encodeURIComponent(fullUrl);
      const encText = encodeURIComponent((title ? title + ' — ' : '') + fullUrl);
      const encTitle = encodeURIComponent(title || 'Shared via CloudUpload');

      const apps = [
        { label: 'WhatsApp', icon: 'fa-brands fa-whatsapp', bg: '#25D366', href: 'https://wa.me/?text=' + encText },
        { label: 'Telegram', icon: 'fa-brands fa-telegram', bg: '#229ED9', href: 'https://t.me/share/url?url=' + encUrl + '&text=' + encTitle },
        { label: 'SMS', icon: 'fa-solid fa-comment-sms', bg: '#0ea5e9', href: 'sms:?body=' + encText },
        { label: 'Email', icon: 'fa-solid fa-envelope', bg: '#6366f1', href: 'mailto:?subject=' + encTitle + '&body=' + encText },
        { label: 'Facebook', icon: 'fa-brands fa-facebook-f', bg: '#1877F2', href: 'https://www.facebook.com/sharer/sharer.php?u=' + encUrl },
        { label: 'X / Twitter', icon: 'fa-brands fa-x-twitter', bg: '#0f172a', href: 'https://twitter.com/intent/tweet?url=' + encUrl + '&text=' + encTitle },
      ];

      const modal = document.createElement('div');
      modal.id = 'lib-share-card-modal';
      modal.className = 'fixed inset-0 z-[10300] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4';
      modal.innerHTML =
        '<div class="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4">' +
        '  <div class="flex items-center justify-between gap-3">' +
        '    <div class="min-w-0">' +
        '      <h3 class="text-base font-extrabold text-slate-900">Share</h3>' +
        '      <p class="text-[11px] text-slate-500 truncate">' + escapeHtml(title || 'Public Link') + '</p>' +
        '    </div>' +
        '    <button type="button" id="sc-close" class="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"><i class="fa-solid fa-xmark"></i></button>' +
        '  </div>' +
        '  <div class="grid grid-cols-3 gap-2.5">' +
        apps.map((a) =>
          '<a href="' + a.href + '" target="_blank" rel="noopener" class="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition text-center">' +
          '  <span class="w-10 h-10 rounded-full text-white flex items-center justify-center text-lg shadow-sm" style="background:' + a.bg + '"><i class="' + a.icon + '"></i></span>' +
          '  <span class="text-[11px] font-bold text-slate-700">' + a.label + '</span>' +
          '</a>'
        ).join('') +
        '  </div>' +
        (navigator.share
          ? '  <button type="button" id="sc-native" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"><i class="fa-solid fa-share-from-square"></i><span>More Apps (Phone Share Menu)</span></button>'
          : '') +
        '  <div class="flex gap-2">' +
        '    <input type="text" readonly value="' + escapeHtml(fullUrl) + '" onclick="this.select()" class="flex-1 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 outline-none">' +
        '    <button type="button" id="sc-copy" class="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">Copy</button>' +
        '  </div>' +
        '</div>';

      modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
      modal.querySelector('#sc-close').onclick = () => modal.remove();
      modal.querySelector('#sc-copy').onclick = async () => {
        await copyTextSafe(fullUrl);
        showLibToast('Share link copied!');
      };
      const nativeBtn = modal.querySelector('#sc-native');
      if (nativeBtn) {
        nativeBtn.onclick = async () => {
          try { await navigator.share({ title: title || 'Shared File', url: fullUrl }); } catch (_) {}
        };
      }
      document.body.appendChild(modal);
    }

    function showLibToast(msg) {
      let el = document.getElementById('lib-share-toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'lib-share-toast';
        el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:10500;padding:10px 18px;border-radius:999px;background:#0f172a;color:#fff;font-size:12px;font-weight:700;box-shadow:0 12px 30px rgba(0,0,0,.25);transition:opacity .2s ease;pointer-events:none;';
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.opacity = '1';
      clearTimeout(el._t);
      el._t = setTimeout(() => { el.style.opacity = '0'; }, 2200);
    }

    async function copyTextSafe(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        const inp = document.createElement('input');
        inp.value = text;
        document.body.appendChild(inp);
        inp.select();
        const ok = document.execCommand('copy');
        inp.remove();
        return ok;
      }
    }

    async function sharePublicLink(rawUrl, title) {
      openShareCardModal(rawUrl, title);
    }

    function previewFile(name, mime, url, fileObj) {
      const modal = document.getElementById('preview-modal');
      const title = document.getElementById('preview-title');
      const body = document.getElementById('preview-body');
      title.textContent = name;
      let actionsHtml = '';
      let shareFullUrl = '';
      if (fileObj) {
        const relShare = fileObj.share_url || (fileObj.share_token ? ('/share/' + fileObj.share_token) : '');
        shareFullUrl = relShare
          ? (relShare.startsWith('http') ? relShare : (window.location.origin + relShare))
          : '';
        actionsHtml =
          '<div class="w-full flex flex-col items-center gap-3 pt-4">' +
          '  <div class="flex flex-wrap items-center justify-center gap-2">' +
          '    <button type="button" id="preview-dl-btn" class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"><i class="fa-solid fa-download"></i>Download</button>' +
          (shareFullUrl
            ? '    <button type="button" id="preview-share-btn" class="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"><i class="fa-solid fa-share-nodes text-blue-600"></i>Share</button>'
            : '') +
          '  </div>' +
          (shareFullUrl
            ? '  <div class="w-full max-w-md flex items-center gap-2">' +
              '    <input type="text" readonly value="' + escapeHtml(shareFullUrl) + '" onclick="this.select()" class="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 outline-none">' +
              '  </div>'
            : '') +
          '</div>';
      }
      if (mime.startsWith('image/')) {
        body.innerHTML = '<div class="w-full flex flex-col items-center"><img src="' + url + '" class="max-h-[65vh] rounded-xl">' + actionsHtml + '</div>';
      } else if (mime.startsWith('video/')) {
        body.innerHTML = '<div class="w-full flex flex-col items-center"><div id="lib-yt-wrap" class="w-full"></div>' + actionsHtml + '</div>';
        const wrap = document.getElementById('lib-yt-wrap');
        if (window.StudEYTPlayer && wrap) {
          window.StudEYTPlayer.create(wrap, { src: url, title: name, autoplay: true });
        } else if (wrap) {
          wrap.innerHTML = '<video src="' + url + '" controls autoplay class="w-full max-h-[65vh] rounded-xl bg-black"></video>';
        }
      } else if (mime.startsWith('audio/')) {
        if (window.StudEAudioPlayer) {
          modal.classList.add('hidden');
          window.StudEAudioPlayer.play({
            id: fileObj ? fileObj.id : undefined,
            name,
            url,
            download_url: fileObj ? fileObj.download_url : undefined,
            share_url: shareFullUrl || undefined,
          });
          return;
        }
        body.innerHTML =
          '<div class="w-full max-w-lg mx-auto flex flex-col items-center gap-4 py-2">' +
          '  <audio src="' + url + '" controls autoplay preload="metadata" class="w-full rounded-xl"></audio>' +
             actionsHtml +
          '</div>';
      } else if (mime.includes('pdf')) {
        body.innerHTML = '<div class="w-full flex flex-col items-center"><iframe src="' + url + '" class="w-full h-[64vh] rounded-xl border-0"></iframe>' + actionsHtml + '</div>';
      } else {
        body.innerHTML = '<div class="text-center space-y-3 py-8"><i class="fa-solid fa-file text-4xl text-blue-500"></i><p class="text-xs text-slate-400">Preview not available for this file type.</p>' + actionsHtml + '</div>';
      }
      const dlBtn = document.getElementById('preview-dl-btn');
      if (dlBtn && fileObj) {
        dlBtn.addEventListener('click', () => {
          if (window.StudEDriveActions && window.StudEDriveActions.openDownloadChoiceModal) {
            window.StudEDriveActions.openDownloadChoiceModal({
              title: fileObj.name || 'File',
              onOriginal: () => {
                const a = document.createElement('a');
                a.href = fileObj.download_url || fileObj.stream_url;
                a.download = fileObj.name || 'file';
                document.body.appendChild(a); a.click(); a.remove();
              },
              onZip: () => {
                window.location.href = '/api/download_multi_zip.php?file_ids=' + encodeURIComponent(fileObj.id);
                showLibToast('Preparing ZIP download...');
              },
            });
          } else {
            openPublicDownloadChoice([fileObj.id], [], fileObj.name || 'File');
          }
        });
      }
      const shareBtn = document.getElementById('preview-share-btn');
      if (shareBtn && shareFullUrl) {
        shareBtn.addEventListener('click', () => sharePublicLink(shareFullUrl, name));
      }
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closePreview() {
      const modal = document.getElementById('preview-modal');
      document.getElementById('preview-body').innerHTML = '';
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    async function quickGuestLogin() {
      const btn = document.getElementById('btn-guest-login');
      if (btn) { btn.disabled = true; btn.textContent = 'Entering as Guest...'; }
      try {
        const res = await fetch('/api/auth.php?action=guest_login', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          isSignedIn = true;
          if (data.remember_token) localStorage.setItem('clouddrive_token', data.remember_token);
          window.location.reload();
        } else {
          alert(data.error || 'Guest login failed');
        }
      } catch (e) {
        alert('Connection error: ' + e.message);
      }
    }

    async function openGuestUploadFlow() {
      if (!isSignedIn) {
        const res = await fetch('/api/auth.php?action=guest_login', { method: 'POST' });
        const data = await res.json();
        if (!data.success) return alert(data.error || 'Could not start guest session.');
        isSignedIn = true;
        if (data.remember_token) localStorage.setItem('clouddrive_token', data.remember_token);
      }
      document.getElementById('lib-file-input').click();
    }

    function ensureUploadTray() {
      let tray = document.getElementById('realtime-upload-tray');
      if (!tray) {
        tray = document.createElement('div');
        tray.id = 'realtime-upload-tray';
        tray.className = 'fixed bottom-5 right-5 z-50 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl bg-slate-900/95 text-white border border-white/10 shadow-2xl p-4 space-y-2.5 backdrop-blur-xl transition-all duration-300';
        tray.innerHTML =
          '<div class="flex items-center justify-between gap-2">' +
          '  <div class="flex items-center gap-2 min-w-0">' +
          '    <span id="rut-icon" class="w-7 h-7 rounded-lg bg-blue-500/20 text-sky-400 flex items-center justify-center shrink-0"><i class="fa-solid fa-cloud-arrow-up animate-pulse"></i></span>' +
          '    <div class="min-w-0">' +
          '      <div id="rut-title" class="text-xs font-bold truncate">Uploading...</div>' +
          '      <div id="rut-sub" class="text-[10px] text-slate-400 font-mono truncate">Preparing stream</div>' +
          '    </div>' +
          '  </div>' +
          '  <span id="rut-pct" class="text-sm font-black font-mono text-sky-400 tabular-nums">0%</span>' +
          '</div>' +
          '<div class="h-2.5 rounded-full bg-white/10 overflow-hidden">' +
          '  <div id="rut-bar" class="h-full rounded-full upload-bar-animated transition-[width] duration-150" style="width:0%"></div>' +
          '</div>' +
          '<div class="flex justify-between text-[10px] font-mono text-slate-400">' +
          '  <span id="rut-speed">0.00 MB/s</span>' +
          '  <span id="rut-bytes">0 B / 0 B</span>' +
          '</div>';
        document.body.appendChild(tray);
      }
      tray.style.opacity = '1';
      tray.style.transform = 'translateY(0)';
      tray.style.display = 'block';
      return tray;
    }

    function updateUploadTray(title, sub, loaded, total, startTime, done, failed) {
      ensureUploadTray();
      const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      const elapsed = Math.max(0.1, (performance.now() - startTime) / 1000);
      const speed = (loaded / (1024 * 1024) / elapsed).toFixed(2);
      document.getElementById('rut-title').textContent = title;
      document.getElementById('rut-sub').textContent = sub;
      document.getElementById('rut-pct').textContent = pct + '%';
      document.getElementById('rut-bar').style.width = pct + '%';
      document.getElementById('rut-speed').textContent = done ? 'Complete' : failed ? 'Error' : speed + ' MB/s';
      document.getElementById('rut-bytes').textContent = formatBytes(loaded) + ' / ' + formatBytes(total);
      const icon = document.getElementById('rut-icon');
      if (done) icon.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i>';
      else if (failed) icon.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-amber-400"></i>';
    }

    function uploadChunkXHR(url, slice, contentRange, onProgress) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', url, true);
        xhr.setRequestHeader('Content-Range', contentRange);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && onProgress) onProgress(e.loaded);
        };
        xhr.onload = () => {
          let json = {};
          try { json = JSON.parse(xhr.responseText || '{}'); } catch (e) { json = {}; }
          resolve({ status: xhr.status, json });
        };
        xhr.onerror = () => reject(new Error('Network error while uploading chunk.'));
        xhr.send(slice);
      });
    }

    document.getElementById('lib-file-input').addEventListener('change', async function (e) {
      const files = Array.from(e.target.files || []);
      const isPublicFlag = 1;
      const status = document.getElementById('lib-status');

      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const startTime = performance.now();
        updateUploadTray(file.name, 'File ' + (idx + 1) + ' of ' + files.length, 0, file.size, startTime, false, false);
        status.textContent = 'Uploading (' + (idx + 1) + '/' + files.length + '): ' + file.name;
        try {
          // 1. Generate lightweight local thumbnail (WebP/JPEG ~420px) in parallel with upload init!
          const thumbPromise = window.StudEMediaPipeline
            ? window.StudEMediaPipeline.generateLocalThumbnail(file)
            : Promise.resolve(null);

          const initRes = await fetch('/api/upload_init.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream' }),
          });
          const initText = await initRes.text();
          let initData = {};
          try { initData = JSON.parse(initText || '{}'); } catch (err) { throw new Error('Invalid server response during init.'); }
          if (!initData.success) {
            updateUploadTray(file.name, initData.error || 'Init failed', 0, file.size, startTime, false, true);
            continue;
          }
          const chunkSize = window.TurboTransfer ? window.TurboTransfer.recommendedChunkSize(file.size) : (2 * 1024 * 1024);
          let offset = 0;
          let googleFileId = '';
          let md5Checksum = '';
          while (offset < file.size) {
            const end = Math.min(offset + chunkSize, file.size);
            const slice = file.slice(offset, end);
            const chunkResult = await uploadChunkXHR(
              '/api/upload_chunk.php?upload_url=' + encodeURIComponent(initData.upload_url),
              slice,
              'bytes ' + offset + '-' + (end - 1) + '/' + file.size,
              (loaded) => updateUploadTray(file.name, 'Uploading chunk...', offset + loaded, file.size, startTime, false, false)
            );
            if (chunkResult.status === 200 || chunkResult.status === 201) {
              googleFileId = (chunkResult.json && chunkResult.json.id) || '';
              md5Checksum = (chunkResult.json && chunkResult.json.md5Checksum) || '';
            }
            offset = end;
            updateUploadTray(file.name, 'Uploading (' + (idx + 1) + '/' + files.length + ')', offset, file.size, startTime, false, false);
          }
          if (googleFileId) {
            await fetch('/api/upload_finish.php', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                google_account_id: initData.google_account_id,
                google_file_id: googleFileId,
                md5_checksum: md5Checksum,
                name: file.name,
                size: file.size,
                mime_type: file.type || 'application/octet-stream',
                share_token: initData.share_token,
                is_public: isPublicFlag,
                expiry_minutes: 0,
              }),
            });
            // Upload & cache local thumbnail keyed by driveFileId + md5Checksum
            const thumbBlob = await thumbPromise;
            if (thumbBlob && window.StudEMediaPipeline) {
              window.StudEMediaPipeline.uploadAndCacheThumbnail(thumbBlob, googleFileId, md5Checksum);
            }
            updateUploadTray(file.name, 'Upload complete!', file.size, file.size, startTime, true, false);
          }
        } catch (err) {
          updateUploadTray(file.name, err.message || 'Upload error', 0, file.size, startTime, false, true);
        }
      }
      e.target.value = '';
      setTimeout(() => {
        const tray = document.getElementById('realtime-upload-tray');
        if (tray) tray.style.display = 'none';
      }, 2800);
      loadLibrary();
    });

    let searchTimer;
    document.getElementById('lib-search').addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadLibrary, 250);
    });
    document.getElementById('lib-type').addEventListener('change', loadLibrary);
    document.getElementById('lib-sort').addEventListener('change', loadLibrary);

    loadLibrary().then(async () => {
      // Deep-link support: /public_library.php?file=<token> (from /share/<token> redirect)
      const params = new URLSearchParams(window.location.search);
      const sharedTok = (params.get('file') || '').trim();
      if (!sharedTok) return;
      try {
        const res = await fetch('/api/files.php?action=lookup_shared_file&token=' + encodeURIComponent(sharedTok));
        const data = await res.json();
        if (data && data.success && data.file) {
          const f = data.file;
          const card = document.querySelector('[data-file-id="' + f.id + '"]');
          if (card) {
            card.classList.add('ring-2', 'ring-blue-600', 'bg-blue-50/40');
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          previewFile(f.name, f.mime_type, f.stream_url, f);
        } else {
          showLibToast((data && data.error) || 'Shared file not found.');
        }
      } catch (_) {}
    });
  </script>
</body>
</html>
