<?php
require_once __DIR__ . '/config/db.php';

$pdo = getDBConnection();
$clientIP = getClientIP();
if (isIPBlocked($clientIP, $pdo)) {
    http_response_code(403);
    die('Access denied. Your IP has been blocked by administrator.');
}

$token = trim($_GET['temp'] ?? $_GET['token'] ?? $_GET['folder'] ?? '');

if (empty($token) && !empty($_SERVER['REQUEST_URI'])) {
    if (preg_match('#/(?:share|folder|temp|t)/([a-zA-Z0-9_\-]+)#i', $_SERVER['REQUEST_URI'], $matches)) {
        $token = $matches[1];
    }
}

if (empty($token)) {
    die('Invalid or missing share link token.');
}

// 1. Check if token belongs to a Shared Folder (public share_token OR distinct unlisted_token)
$folderStmt = $pdo->prepare("
    SELECT fo.*, u.username FROM folders fo JOIN users u ON fo.user_id = u.id
    WHERE (fo.share_token = ? AND (fo.visibility IS NULL OR fo.visibility = 'public') AND fo.is_public = 1)
       OR (fo.unlisted_token = ? AND fo.visibility = 'unlisted')
");
$folderStmt->execute([$token, $token]);
$sharedFolder = $folderStmt->fetch();

if ($sharedFolder) {
    $folderName = htmlspecialchars($sharedFolder['name']);
    $folderOwner = htmlspecialchars($sharedFolder['username']);
    $folderDate = date('M d, Y', strtotime($sharedFolder['created_at']));
    $folderId = (int)$sharedFolder['id'];

    // Fetch all files currently inside this shared folder (excluding quarantined files)
    $filesStmt = $pdo->prepare("SELECT * FROM files WHERE folder_id = ? AND (is_visibility_blocked = 0 OR is_visibility_blocked IS NULL) ORDER BY created_at DESC, id DESC");
    $filesStmt->execute([$folderId]);
    $folderFiles = $filesStmt->fetchAll();

    $totalBytes = array_sum(array_column($folderFiles, 'size_bytes'));
    $totalCount = count($folderFiles);
    $totalMb = round($totalBytes / (1024 * 1024), 2);
    $totalSizeStr = $totalMb < 1 ? round($totalBytes / 1024, 1) . ' KB' : ($totalMb > 1024 ? round($totalMb / 1024, 2) . ' GB' : $totalMb . ' MB');

    // Subfolders (public or unlisted)
    $subStmt = $pdo->prepare("SELECT * FROM folders WHERE parent_id = ? AND (is_public = 1 OR visibility IN ('public', 'unlisted')) ORDER BY name ASC");
    $subStmt->execute([$folderId]);
    $subFolders = $subStmt->fetchAll();

    // Build clickable breadcrumb trail (Public Library / bb / ok / trhf)
    $breadcrumbs = [];
    $currParentId = !empty($sharedFolder['parent_id']) ? (int)$sharedFolder['parent_id'] : null;
    while ($currParentId !== null) {
        $bcStmt = $pdo->prepare("SELECT id, name, parent_id, share_token, unlisted_token, is_public, visibility FROM folders WHERE id = ? LIMIT 1");
        $bcStmt->execute([$currParentId]);
        $bcRow = $bcStmt->fetch();
        if (!$bcRow) break;
        $bcVis = $bcRow['visibility'] ?? (!empty($bcRow['is_public']) ? 'public' : 'private');
        if ($bcVis === 'private' && empty($bcRow['is_public'])) break;
        $bcTok = $bcVis === 'unlisted' ? ($bcRow['unlisted_token'] ?? '') : ($bcRow['share_token'] ?? '');
        array_unshift($breadcrumbs, ['id' => (int)$bcRow['id'], 'name' => $bcRow['name'], 'token' => $bcTok]);
        $currParentId = !empty($bcRow['parent_id']) ? (int)$bcRow['parent_id'] : null;
    }
    ?>
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title><?= $folderName ?> — Shared Folder | CloudUpload</title>
        <?php
          $seoTitle = $sharedFolder['name'] . ' — Shared Folder | CloudUpload';
          $seoDescription = 'Browse and download "' . $sharedFolder['name'] . '" (' . $totalCount . ' files, ' . $totalSizeStr . ') shared by @' . $sharedFolder['username'] . ' on CloudUpload.';
          require __DIR__ . '/includes/seo_head.php';
        ?>
        <script src="https://cdn.tailwindcss.com"></script>
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&family=Share+Tech+Mono&display=swap" rel="stylesheet">
        <link rel="stylesheet" href="/assets/css/stude-theme.css?v=5">
        <script src="/assets/js/vfx.js" defer></script>
        <script src="/assets/js/yt-player.js" defer></script>
        <script src="/assets/js/audio-player.js?v=4" defer></script>
        <script src="/assets/js/turbo-transfer.js" defer></script>
        <script src="/assets/js/stude-nav.js?v=5" defer></script>
    </head>
    <body class="bg-slate-50 text-slate-900 font-sans antialiased min-h-screen flex flex-col justify-between selection:bg-blue-600 selection:text-white">

        <!-- Top Navigation Bar (matches My Drive) -->
        <header class="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30 shadow-xs">
            <div class="flex items-center space-x-3">
                <a href="/public_library.php" class="flex items-center space-x-2.5">
                    <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
                        <i class="fa-solid fa-folder-open text-base"></i>
                    </div>
                    <div>
                        <span class="font-bold text-base sm:text-lg text-slate-800 tracking-tight">Public Library</span>
                        <span class="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 ml-1">Folder</span>
                    </div>
                </a>
            </div>

            <!-- Search Input -->
            <div class="hidden sm:flex items-center flex-1 max-w-md mx-6">
                <div class="relative w-full">
                    <i class="fa-solid fa-magnifying-glass absolute left-3 top-2.5 text-slate-400 text-xs"></i>
                    <input type="text" id="folder-search-input" oninput="filterSharedFiles()" placeholder="Search in this folder..." class="w-full pl-9 pr-4 py-2 bg-slate-100 hover:bg-slate-200/70 focus:bg-white border border-transparent focus:border-blue-500 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 outline-none transition">
                </div>
            </div>

            <div class="flex items-center space-x-2 sm:space-x-3">
                <div class="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs font-semibold">
                    <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span class="hidden sm:inline">Live Synced</span>
                </div>
                <button onclick="pollSharedFolder(true)" class="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 rounded-xl transition" title="Check for latest uploads">
                    <i class="fa-solid fa-arrows-rotate text-xs" id="refresh-icon"></i>
                </button>
            </div>
        </header>

        <!-- Main Content -->
        <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">

            <!-- Live Upload Alert Banner -->
            <div id="live-upload-banner" class="hidden p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between text-emerald-700 text-xs font-medium">
                <div class="flex items-center space-x-2">
                    <i class="fa-solid fa-circle-check text-emerald-500 text-base"></i>
                    <span id="live-upload-text">Owner uploaded new files! Synced just now.</span>
                </div>
                <button onclick="document.getElementById('live-upload-banner').classList.add('hidden')" class="text-emerald-500 hover:text-emerald-700">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <!-- Folder Header Card (matches My Drive clean white surface) -->
            <div class="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-xs">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div class="flex items-start space-x-4 min-w-0">
                        <div class="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-500 text-2xl shrink-0">
                            <i class="fa-solid fa-folder-open"></i>
                        </div>
                        <div class="min-w-0">
                            <h1 class="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate"><?= $folderName ?></h1>
                            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-1">
                                <span><i class="fa-solid fa-user mr-1 text-slate-400"></i> Shared by <strong class="text-slate-700">@<?= $folderOwner ?></strong></span>
                                <span>•</span>
                                <span><i class="fa-solid fa-calendar mr-1 text-slate-400"></i> <?= $folderDate ?></span>
                                <span>•</span>
                                <span id="summary-badge" class="text-blue-600 font-bold"><?= $totalCount ?> files (<?= $totalSizeStr ?>)</span>
                            </div>
                        </div>
                    </div>

                    <div class="flex items-center space-x-2 shrink-0">
                        <a href="/api/download_folder_zip.php?token=<?= urlencode($token) ?>" class="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center space-x-1.5 transition shadow-xs">
                            <i class="fa-solid fa-file-zipper"></i>
                            <span>Download ZIP</span>
                        </a>
                        <button onclick="copyFolderShareLink()" class="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 flex items-center space-x-1.5 transition">
                            <i class="fa-solid fa-copy"></i>
                            <span>Copy Link</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Folder Breadcrumbs -->
            <nav class="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-500">
                <a href="/public_library.php" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 transition shadow-2xs">
                    <i class="fa-solid fa-globe text-blue-600"></i>
                    <span>Public Library</span>
                </a>
                <?php foreach ($breadcrumbs as $bc): ?>
                <span class="opacity-40">/</span>
                <a href="/share/<?= urlencode($bc['token']) ?>" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:border-amber-400 hover:text-amber-700 transition shadow-2xs">
                    <i class="fa-solid fa-folder text-amber-400"></i>
                    <span><?= htmlspecialchars($bc['name']) ?></span>
                </a>
                <?php endforeach; ?>
                <span class="opacity-40">/</span>
                <span class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700">
                    <i class="fa-solid fa-folder-open"></i>
                    <span><?= $folderName ?></span>
                </span>
            </nav>

            <!-- Subfolders (matches My Drive open card grid) -->
            <?php if (!empty($subFolders)): ?>
            <div>
                <h3 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Folders</h3>
                <div class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5 w-full">
                    <?php foreach ($subFolders as $sf):
                        $sfVis = $sf['visibility'] ?? (!empty($sf['is_public']) ? 'public' : 'private');
                        $sfTok = $sfVis === 'unlisted' ? ($sf['unlisted_token'] ?? '') : ($sf['share_token'] ?? '');
                        $sfBadge = $sfVis === 'unlisted'
                            ? '<span class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold uppercase">Unlisted</span>'
                            : '<span class="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[9px] font-bold uppercase">Public</span>';
                    ?>
                    <a href="/share/<?= urlencode($sfTok) ?>" class="lib-open-item group flex flex-col gap-2 cursor-pointer select-none transition-transform duration-200">
                        <div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl bg-amber-50/80 flex items-center justify-center group-hover:bg-amber-50 transition">
                            <i class="fa-solid fa-folder text-5xl text-amber-400 group-hover:scale-105 transition-transform"></i>
                        </div>
                        <div class="min-w-0 px-0.5">
                            <div class="font-bold text-xs truncate text-slate-900"><?= htmlspecialchars($sf['name']) ?></div>
                            <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">
                                <span>Folder</span>
                                <?= $sfBadge ?>
                            </div>
                        </div>
                    </a>
                    <?php endforeach; ?>
                </div>
            </div>
            <?php endif; ?>

            <!-- Files Grid (matches My Drive open card grid) -->
            <div>
                <div class="flex items-center justify-between mb-4">
                    <h3 class="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-2">
                        <span>Files</span>
                        <span id="files-counter-pill" class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold"><?= $totalCount ?></span>
                    </h3>
                    <span class="text-[11px] text-slate-400">Auto-updated live</span>
                </div>

                <div id="shared-files-grid" class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5 w-full">
                    <?php if (empty($folderFiles)): ?>
                    <div id="empty-state-card" class="col-span-full py-16 text-center text-slate-500 bg-white rounded-3xl border border-slate-200">
                        <div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 text-2xl">
                            <i class="fa-regular fa-folder-open"></i>
                        </div>
                        <p class="font-semibold text-slate-700 text-sm">No files uploaded in this folder yet</p>
                        <p class="text-xs text-slate-400 mt-1">Whenever @<?= $folderOwner ?> uploads files to this folder, they will appear here automatically.</p>
                    </div>
                    <?php else: ?>
                    <?php foreach ($folderFiles as $ff):
                        $fName = htmlspecialchars($ff['name']);
                        $fExt = strtolower(pathinfo($ff['name'], PATHINFO_EXTENSION));
                        $fExtUpper = strtoupper($fExt ?: 'FILE');
                        $fBytes = (int)$ff['size_bytes'];
                        $fMb = round($fBytes / (1024 * 1024), 2);
                        $fSizeStr = $fMb < 0.1 ? round($fBytes / 1024, 1) . ' KB' : $fMb . ' MB';
                        $fVis = $ff['visibility'] ?? (!empty($ff['is_public']) ? 'public' : 'private');
                        $fToken = $fVis === 'unlisted' ? ($ff['unlisted_token'] ?? '') : ($ff['share_token'] ?? '');
                        $fDate = date('M d, H:i', strtotime($ff['created_at']));
                        $isImg = in_array($fExt, ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif']);
                        $isVid = in_array($fExt, ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v']);
                        $isAud = in_array($fExt, ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus']);
                        $isPdf = ($fExt === 'pdf');
                        $isArc = in_array($fExt, ['zip', 'rar', '7z', 'tar', 'gz']);
                        $streamTokUrl = '/stream.php?token=' . urlencode($fToken);
                        $dlTokUrl = $streamTokUrl . '&download=1';
                    ?>
                    <div class="file-card lib-open-item group flex flex-col gap-2 cursor-pointer select-none transition-transform duration-200" data-filename="<?= strtolower($fName) ?>"
                         onclick="openSharedPreview(<?= htmlspecialchars(json_encode([
                             'id' => (int)$ff['id'],
                             'name' => $ff['name'],
                             'mime' => $ff['mime_type'] ?: 'application/octet-stream',
                             'url' => $streamTokUrl,
                             'download_url' => $dlTokUrl,
                             'share_url' => '/share/' . $fToken,
                         ]), ENT_QUOTES) ?>)">
                        <div class="lib-thumb-host relative aspect-[16/10] w-full rounded-xl overflow-hidden <?php if ($isVid) echo 'bg-slate-900'; elseif ($isAud) echo 'bg-gradient-to-br from-indigo-50 to-sky-50'; elseif ($isImg) echo 'bg-slate-100'; else echo 'bg-slate-50'; ?> flex items-center justify-center">
                            <?php if ($isImg): ?>
                                <img src="<?= $streamTokUrl ?>" alt="<?= $fName ?>" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                                <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-bold font-mono"><?= $fExtUpper ?></span>
                            <?php elseif ($isVid): ?>
                                <div class="w-10 h-10 rounded-full bg-white/95 flex items-center justify-center text-slate-900 shadow-lg group-hover:scale-110 transition-transform">
                                    <i class="fa-solid fa-play text-xs ml-0.5"></i>
                                </div>
                                <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold font-mono"><?= $fExtUpper ?></span>
                            <?php elseif ($isAud): ?>
                                <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-lg text-2xl">
                                    <i class="fa-solid fa-music"></i>
                                </div>
                                <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-indigo-900/80 text-white text-[9px] font-bold font-mono"><?= $fExtUpper ?></span>
                            <?php elseif ($isPdf): ?>
                                <div class="w-16 h-20 rounded-md bg-white border border-slate-200 shadow-sm flex flex-col items-center justify-center">
                                    <span class="px-2 py-0.5 rounded bg-red-100 text-red-600 text-[10px] font-black tracking-wider">PDF</span>
                                </div>
                            <?php elseif ($isArc): ?>
                                <div class="relative w-20 h-16 rounded-md bg-gradient-to-b from-amber-300 to-amber-500 shadow-md flex items-center justify-center">
                                    <div class="w-full h-2 bg-amber-100/80 border-y border-dashed border-amber-700/40"></div>
                                    <span class="absolute bottom-1 right-1.5 text-[9px] font-mono font-black text-amber-950/80"><?= $fExtUpper ?></span>
                                </div>
                            <?php else: ?>
                                <div class="w-16 h-20 rounded-md bg-white border border-slate-200 shadow-sm flex flex-col items-center justify-center gap-1.5">
                                    <i class="fa-solid fa-file text-2xl text-slate-400"></i>
                                    <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-bold font-mono text-slate-600"><?= $fExtUpper ?></span>
                                </div>
                            <?php endif; ?>
                            <a href="<?= $dlTokUrl ?>" onclick="event.stopPropagation()" class="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-700 hover:text-blue-600 shadow flex items-center justify-center transition" title="Download">
                                <i class="fa-solid fa-download text-[10px]"></i>
                            </a>
                        </div>

                        <div class="min-w-0 px-0.5">
                            <div class="font-bold text-xs truncate text-slate-900" title="<?= $fName ?>"><?= $fName ?></div>
                            <div class="text-[10px] text-slate-500 mt-0.5 font-mono flex items-center justify-between gap-2">
                                <span><?= $fSizeStr ?></span>
                                <span><?= $fDate ?></span>
                            </div>
                        </div>
                    </div>
                    <?php endforeach; ?>
                    <?php endif; ?>
                </div>
            </div>

        </main>

        <!-- Footer -->
        <footer class="border-t border-slate-200 bg-white px-6 py-4 text-center text-xs text-slate-500">
            CloudUpload Multi-Account Storage &bull; Live Synced Shared Folder
        </footer>

        <!-- Shared File Preview Modal (Download + Direct-Link Share only) -->
        <div id="sf-preview-modal" class="fixed inset-0 z-[10200] hidden items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm" onclick="if(event.target===this) closeSharedPreview()">
            <div class="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
                    <h3 id="sf-preview-title" class="text-sm font-extrabold text-slate-900 truncate">Preview</h3>
                    <button type="button" onclick="closeSharedPreview()" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div id="sf-preview-body" class="p-4 sm:p-6 overflow-auto flex-1 flex flex-col items-center justify-center"></div>
            </div>
        </div>

        <!-- FLOATING TOAST CONTAINER -->
        <div id="toast-container" class="fixed bottom-5 right-5 z-50 flex flex-col space-y-2 pointer-events-none max-w-sm w-full px-4"></div>

        <script>
          const folderToken = <?= json_encode($token) ?>;
          let currentFileCount = <?= (int)$totalCount ?>;

          async function shareDirectLink(rawUrl, title) {
            const fullUrl = String(rawUrl || '').startsWith('http')
              ? rawUrl
              : (window.location.origin + (String(rawUrl || '').startsWith('/') ? rawUrl : '/' + rawUrl));
            if (navigator.share) {
              try {
                await navigator.share({ title: title || 'Shared File', url: fullUrl });
                return;
              } catch (err) {
                if (err && err.name === 'AbortError') return;
              }
            }
            try {
              await navigator.clipboard.writeText(fullUrl);
            } catch (_) {
              const inp = document.createElement('input');
              inp.value = fullUrl;
              document.body.appendChild(inp);
              inp.select();
              document.execCommand('copy');
              inp.remove();
            }
            showInAppToast('Share link copied to clipboard!', 'success');
          }

          function openSharedPreview(fileObj) {
            if (!fileObj) return;
            const mime = String(fileObj.mime || '').toLowerCase();
            const fullShare = window.location.origin + fileObj.share_url;
            if (mime.startsWith('audio/') && window.StudEAudioPlayer) {
              window.StudEAudioPlayer.play({
                id: fileObj.id,
                name: fileObj.name,
                url: fileObj.url,
                download_url: fileObj.download_url,
                share_url: fullShare,
              });
              return;
            }
            const modal = document.getElementById('sf-preview-modal');
            const title = document.getElementById('sf-preview-title');
            const body = document.getElementById('sf-preview-body');
            title.textContent = fileObj.name || 'Preview';
            const actionsHtml =
              '<div class="w-full flex flex-col items-center gap-3 pt-4">' +
              '  <div class="flex flex-wrap items-center justify-center gap-2">' +
              '    <a href="' + fileObj.download_url + '" download class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"><i class="fa-solid fa-download"></i>Download</a>' +
              '    <button type="button" id="sf-share-btn" class="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"><i class="fa-solid fa-share-nodes text-blue-600"></i>Share</button>' +
              '  </div>' +
              '  <input type="text" readonly value="' + fullShare.replace(/"/g, '&quot;') + '" onclick="this.select()" class="w-full max-w-md px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 outline-none">' +
              '</div>';
            if (mime.startsWith('image/')) {
              body.innerHTML = '<img src="' + fileObj.url + '" class="max-h-[65vh] rounded-xl object-contain">' + actionsHtml;
            } else if (mime.startsWith('video/')) {
              body.innerHTML = '<div id="sf-yt-wrap" class="w-full"></div>' + actionsHtml;
              const wrap = document.getElementById('sf-yt-wrap');
              if (window.StudEYTPlayer && wrap) window.StudEYTPlayer.create(wrap, { src: fileObj.url, title: fileObj.name, autoplay: true });
              else if (wrap) wrap.innerHTML = '<video src="' + fileObj.url + '" controls autoplay class="w-full max-h-[65vh] rounded-xl bg-black"></video>';
            } else if (mime.includes('pdf')) {
              body.innerHTML = '<iframe src="' + fileObj.url + '" class="w-full h-[64vh] rounded-xl border-0"></iframe>' + actionsHtml;
            } else {
              body.innerHTML = '<div class="text-center py-8 space-y-2"><i class="fa-solid fa-file text-4xl text-blue-500"></i><p class="text-xs text-slate-400">Preview not available for this file type.</p></div>' + actionsHtml;
            }
            const shareBtn = document.getElementById('sf-share-btn');
            if (shareBtn) shareBtn.onclick = () => shareDirectLink(fullShare, fileObj.name);
            modal.classList.remove('hidden');
            modal.classList.add('flex');
          }

          function closeSharedPreview() {
            const modal = document.getElementById('sf-preview-modal');
            document.getElementById('sf-preview-body').innerHTML = '';
            modal.classList.add('hidden');
            modal.classList.remove('flex');
          }

          function showInAppToast(message, type = 'info') {
            const container = document.getElementById('toast-container');
            if (!container) return;
            const toast = document.createElement('div');
            const bg = type === 'success' ? 'bg-slate-900 border-emerald-500/50 text-emerald-300 ring-1 ring-emerald-500/30' :
                       type === 'error' ? 'bg-slate-900 border-rose-500/50 text-rose-300 ring-1 ring-rose-500/30' :
                       'bg-slate-900 border-slate-700 text-white shadow-xl';
            const icon = type === 'success' ? '<i class="fa-solid fa-circle-check text-emerald-400 mr-2 text-sm"></i>' :
                         type === 'error' ? '<i class="fa-solid fa-circle-exclamation text-rose-400 mr-2 text-sm"></i>' :
                         '<i class="fa-solid fa-circle-info text-blue-400 mr-2 text-sm"></i>';
            toast.className = `${bg} pointer-events-auto border rounded-2xl px-4 py-3 text-xs font-semibold shadow-2xl flex items-center justify-between backdrop-blur-md transition-all duration-300 transform translate-y-3 opacity-0`;
            toast.innerHTML = `
              <div class="flex items-center truncate mr-2">
                ${icon}
                <span class="truncate">${message}</span>
              </div>
              <button onclick="this.parentElement.remove()" class="text-slate-400 hover:text-white p-0.5 ml-2 transition">
                <i class="fa-solid fa-xmark text-xs"></i>
              </button>
            `;
            container.appendChild(toast);
            requestAnimationFrame(() => toast.classList.remove('translate-y-3', 'opacity-0'));
            setTimeout(() => {
              toast.classList.add('translate-y-3', 'opacity-0');
              setTimeout(() => toast.remove(), 350);
            }, 3200);
          }
          window.alert = (m) => showInAppToast(String(m), 'info');

          function copyFolderShareLink() {
            navigator.clipboard.writeText(window.location.href);
            showInAppToast('Folder link copied to clipboard! Anyone with this link can view this folder.', 'success');
          }

          function filterSharedFiles() {
            const query = (document.getElementById('folder-search-input')?.value || '').toLowerCase().trim();
            const cards = document.querySelectorAll('.file-card');
            cards.forEach(card => {
              const name = card.getAttribute('data-filename') || '';
              if (!query || name.includes(query)) {
                card.classList.remove('hidden');
              } else {
                card.classList.add('hidden');
              }
            });
          }

          // Live Polling Engine: checks for new uploads every 12 seconds
          async function pollSharedFolder(manual = false) {
            const icon = document.getElementById('refresh-icon');
            if (icon) icon.classList.add('fa-spin');

            try {
              const res = await fetch(`/api/files.php?action=shared_folder_contents&token=${encodeURIComponent(folderToken)}`);
              const data = await res.json();
              if (data.success && data.files) {
                if (data.files.length > currentFileCount) {
                  const added = data.files.length - currentFileCount;
                  const banner = document.getElementById('live-upload-banner');
                  const bannerText = document.getElementById('live-upload-text');
                  if (banner && bannerText) {
                    bannerText.textContent = `✨ Owner uploaded ${added} new file${added > 1 ? 's' : ''}! Updated live.`;
                    banner.classList.remove('hidden');
                  }
                  // Refresh files list
                  window.location.reload();
                } else if (manual) {
                  showInAppToast('Folder is up-to-date!', 'info');
                }
              }
            } catch (e) {
              console.warn('Poll error:', e);
            } finally {
              if (icon) setTimeout(() => icon.classList.remove('fa-spin'), 600);
            }
          }

          // Auto-poll every 12 seconds
          setInterval(() => pollSharedFolder(false), 12000);
        </script>
    </body>
    </html>
    <?php
    exit;
}

// 2. Otherwise Fetch File by public share_token OR distinct unlisted_token
$stmt = $pdo->prepare("
    SELECT f.*, u.username FROM files f JOIN users u ON f.user_id = u.id
    WHERE (f.share_token = ? AND (f.visibility IS NULL OR f.visibility = 'public'))
       OR (f.unlisted_token = ? AND f.visibility = 'unlisted')
");
$stmt->execute([$token, $token]);
$file = $stmt->fetch();

if (!$file) {
    http_response_code(404);
    die('File or folder not found, or share link has been disabled.');
}

if (!empty($file['is_visibility_blocked'])) {
    http_response_code(403);
    die('<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;"><h2>Access Denied</h2><p>This file has been quarantined by administrator for policy violation. Public access is disabled.</p></body></html>');
}

// Redirect human visitors straight into Public Library preview, while letting WhatsApp/social crawlers read dynamic OG meta tags!
$__ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
$__isCrawler = (bool)preg_match('/WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Discordbot|LinkedInBot|Slackbot|Googlebot|bingbot|Applebot/i', $__ua);
if (empty($_GET['raw']) && !$__isCrawler) {
    header('Location: /public_library.php?file=' . urlencode($token), true, 302);
    exit;
}

$fileName = htmlspecialchars($file['name']);
$ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
$mimeType = $file['mime_type'] ?: 'application/octet-stream';
$fileSizeMb = round($file['size_bytes'] / (1024 * 1024), 2);
if ($fileSizeMb < 0.1) {
    $fileSizeDisplay = round($file['size_bytes'] / 1024, 1) . ' KB';
} else {
    $fileSizeDisplay = $fileSizeMb . ' MB';
}

$videoExts = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'm4v'];
$imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'];
$audioExts = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];
$codeExts  = ['txt', 'json', 'html', 'htm', 'css', 'js', 'ts', 'jsx', 'tsx', 'py', 'php', 'md', 'csv', 'xml', 'sql', 'sh', 'yaml', 'yml', 'c', 'cpp', 'java', 'log'];

$isVideo = in_array($ext, $videoExts) || strpos($mimeType, 'video/') === 0;
$isImage = in_array($ext, $imageExts) || strpos($mimeType, 'image/') === 0;
$isAudio = in_array($ext, $audioExts) || strpos($mimeType, 'audio/') === 0;
$isPdf   = $ext === 'pdf' || $mimeType === 'application/pdf';
$isCode  = in_array($ext, $codeExts) || strpos($mimeType, 'text/') === 0;
$isHtml  = in_array($ext, ['html', 'htm']);

$streamUrl = "/stream.php?token=" . urlencode($token);
$downloadUrl = "/stream.php?token=" . urlencode($token) . "&download=1";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= $fileName ?> — Shared File | CloudUpload</title>
    <?php
      $seoTitle = $file['name'] . ' — Shared File | CloudUpload';
      $seoDescription = 'Preview and download "' . $file['name'] . '" (' . $fileSizeDisplay . ') shared on CloudUpload.';
      require __DIR__ . '/includes/seo_head.php';
    ?>
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <style>
      .code-container {
        counter-reset: line;
      }
      .code-line {
        display: block;
        line-height: 1.6;
      }
      .code-line::before {
        counter-increment: line;
        content: counter(line);
        display: inline-block;
        width: 3.5em;
        padding-right: 1.2em;
        margin-right: 0.8em;
        color: #64748b;
        text-align: right;
        border-right: 1px solid #334155;
        user-select: none;
      }
    </style>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&family=Share+Tech+Mono&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/assets/css/stude-theme.css?v=2">
    <script src="/assets/js/vfx.js" defer></script>
    <script src="/assets/js/turbo-transfer.js" defer></script>
    <script src="/assets/js/yt-player.js" defer></script>
  <script src="/assets/js/stude-nav.js?v=5" defer></script>
</head>
<body class="bg-slate-900 text-slate-100 min-h-screen flex flex-col justify-between selection:bg-blue-600 selection:text-white">

    <!-- Top Navigation Bar -->
    <header class="border-b border-slate-800 bg-slate-950/80 backdrop-blur px-6 py-4 flex items-center justify-between sticky top-0 z-40">
        <div class="flex items-center space-x-3">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
                <i class="fa-solid fa-cloud text-lg"></i>
            </div>
            <div>
                <span class="font-bold text-lg text-white">CloudUpload</span>
                <span class="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 ml-1.5 border border-blue-500/30">Shared File</span>
            </div>
        </div>
        <div class="flex items-center space-x-3">
            <a href="<?= $downloadUrl ?>" class="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center space-x-2 transition shadow-lg shadow-blue-600/30">
                <i class="fa-solid fa-download"></i>
                <span>Download (<?= $fileSizeDisplay ?>)</span>
            </a>
        </div>
    </header>

    <!-- Content Workspace -->
    <main class="flex-1 flex flex-col items-center justify-center p-4 sm:p-8">
        <div class="w-full max-w-5xl bg-slate-950/70 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl backdrop-blur flex flex-col">

            <!-- File Header Info -->
            <div class="p-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-slate-900/60">
                <div class="flex items-center space-x-3 truncate">
                    <div class="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center text-xl shrink-0">
                        <?php if ($isVideo): ?>
                            <i class="fa-regular fa-file-video text-purple-400"></i>
                        <?php elseif ($isImage): ?>
                            <i class="fa-regular fa-file-image text-emerald-400"></i>
                        <?php elseif ($isAudio): ?>
                            <i class="fa-regular fa-file-audio text-amber-400"></i>
                        <?php elseif ($isPdf): ?>
                            <i class="fa-regular fa-file-pdf text-rose-400"></i>
                        <?php elseif ($isCode): ?>
                            <i class="fa-regular fa-file-code text-blue-400"></i>
                        <?php else: ?>
                            <i class="fa-regular fa-file text-slate-400"></i>
                        <?php endif; ?>
                    </div>
                    <div class="truncate">
                        <h1 class="text-base sm:text-lg font-bold text-white truncate"><?= $fileName ?></h1>
                        <div class="text-xs text-slate-400 flex items-center space-x-2">
                            <span><?= $fileSizeDisplay ?></span>
                            <span>•</span>
                            <span>Shared by <strong><?= htmlspecialchars($file['username']) ?></strong></span>
                        </div>
                    </div>
                </div>

                <!-- Code / HTML view toggles if applicable -->
                <?php if ($isHtml): ?>
                <div class="flex items-center bg-slate-800/80 p-1 rounded-xl text-xs">
                    <button onclick="switchHtmlView('preview')" id="btn-html-preview" class="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold transition">
                        <i class="fa-solid fa-eye mr-1"></i> Rendered Web View
                    </button>
                    <button onclick="switchHtmlView('code')" id="btn-html-code" class="px-3 py-1.5 rounded-lg text-slate-400 hover:text-white font-semibold transition">
                        <i class="fa-solid fa-code mr-1"></i> Source Code
                    </button>
                </div>
                <?php endif; ?>
            </div>

            <!-- Media Preview Body -->
            <div class="bg-black/40 flex items-center justify-center min-h-[400px] max-h-[75vh] overflow-auto p-4 relative">
                <?php if ($isVideo): ?>
                    <!-- INTEGRATED VIDEO VIEWER WITH YOUTUBE-STYLE QUALITY SELECTOR -->
                    <div class="w-full max-w-4xl flex flex-col items-center">
                        <div class="relative w-full rounded-2xl overflow-hidden shadow-2xl bg-black group">
                            <div id="share-yt-player-mount" data-src="<?= $streamUrl ?>" data-title="<?= htmlspecialchars($fileName) ?>" class="w-full">
                                <video id="player-video" controls autoplay class="w-full max-h-[70vh] bg-black" preload="metadata">
                                    <source src="<?= $streamUrl ?>" type="<?= htmlspecialchars($mimeType) ?>">
                                    Your browser does not support video playback.
                                </video>
                            </div>
                        </div>
                    </div>

                <?php elseif ($isImage): ?>
                    <!-- INTEGRATED IMAGE VIEWER -->
                    <div class="flex flex-col items-center justify-center space-y-4">
                        <img id="shared-img" src="<?= $streamUrl ?>" alt="<?= $fileName ?>" class="max-h-[70vh] max-w-full object-contain rounded-2xl shadow-2xl transition-transform duration-200">
                        <div class="flex items-center space-x-2 bg-slate-800/90 border border-slate-700/80 px-3 py-1.5 rounded-xl text-xs text-slate-300">
                            <button onclick="zoomImg(-0.2)" class="px-2 py-1 hover:text-white"><i class="fa-solid fa-magnifying-glass-minus"></i></button>
                            <span id="zoom-text" class="font-mono px-2">100%</span>
                            <button onclick="zoomImg(0.2)" class="px-2 py-1 hover:text-white"><i class="fa-solid fa-magnifying-glass-plus"></i></button>
                            <button onclick="rotateImg()" class="px-2 py-1 hover:text-white"><i class="fa-solid fa-rotate"></i></button>
                        </div>
                    </div>

                <?php elseif ($isAudio): ?>
                    <!-- AUDIO VIEWER -->
                    <div class="p-12 text-center w-full max-w-md mx-auto space-y-6">
                        <div class="w-24 h-24 mx-auto rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center text-4xl shadow-inner">
                            <i class="fa-solid fa-music"></i>
                        </div>
                        <div>
                            <h3 class="text-lg font-bold text-white"><?= $fileName ?></h3>
                            <p class="text-xs text-slate-400 mt-1"><?= $fileSizeDisplay ?></p>
                        </div>
                        <audio controls class="w-full">
                            <source src="<?= $streamUrl ?>" type="<?= htmlspecialchars($mimeType) ?>">
                        </audio>
                    </div>

                <?php elseif ($isPdf): ?>
                    <!-- INTEGRATED PDF VIEWER -->
                    <iframe src="<?= $streamUrl ?>" class="w-full h-[70vh] rounded-2xl border border-slate-800"></iframe>

                <?php elseif ($isHtml): ?>
                    <!-- HTML VIEWER (RENDERED OR CODE) -->
                    <div id="html-render-container" class="w-full h-[70vh] rounded-2xl overflow-hidden bg-white">
                        <iframe src="<?= $streamUrl ?>" class="w-full h-full border-0"></iframe>
                    </div>
                    <div id="html-code-container" class="w-full h-[70vh] rounded-2xl overflow-auto hidden bg-slate-950 p-4 font-mono text-xs text-slate-200">
                        <pre id="code-box" class="code-container">Loading code...</pre>
                    </div>

                <?php elseif ($isCode): ?>
                    <!-- CODE & TEXT VIEWER -->
                    <div class="w-full max-h-[70vh] rounded-2xl overflow-auto bg-slate-950 p-4 font-mono text-xs text-slate-200 border border-slate-800">
                        <div class="flex justify-end pb-2 mb-2 border-b border-slate-800">
                            <button onclick="copyCode()" class="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs transition">
                                <i class="fa-solid fa-copy mr-1"></i> Copy Code
                            </button>
                        </div>
                        <pre id="code-box" class="code-container">Loading content...</pre>
                    </div>

                <?php else: ?>
                    <!-- GENERIC FILE CARD -->
                    <div class="text-center p-16 space-y-4">
                        <div class="w-20 h-20 mx-auto rounded-3xl bg-slate-800 text-slate-400 flex items-center justify-center text-4xl">
                            <i class="fa-solid fa-file"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-white"><?= $fileName ?></h3>
                            <p class="text-xs text-slate-400 mt-1">This file type is best viewed by downloading to your device.</p>
                        </div>
                        <a href="<?= $downloadUrl ?>" class="inline-flex items-center space-x-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-2xl shadow-lg shadow-blue-500/25 transition">
                            <i class="fa-solid fa-download"></i>
                            <span>Download File</span>
                        </a>
                    </div>
                <?php endif; ?>
            </div>

            <!-- Footer Details -->
            <div class="p-5 border-t border-slate-800 bg-slate-950 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-3">
                <div class="flex items-center space-x-2">
                    <i class="fa-solid fa-shield-halved text-emerald-400"></i>
                    <span>Securely verified & served from Google Drive cloud pool</span>
                </div>
                <div>
                    <a href="<?= $downloadUrl ?>" class="text-blue-400 hover:text-blue-300 font-semibold inline-flex items-center">
                        <i class="fa-solid fa-download mr-1"></i> Direct Download
                    </a>
                </div>
            </div>

        </div>
    </main>

    <footer class="py-4 text-center text-xs text-slate-600 border-t border-slate-900">
        Powered by CloudUpload Multi-Account Storage Engine
    </footer>

    <script>
      let currentZoom = 1;
      let currentRot = 0;
      function zoomImg(delta) {
        currentZoom = Math.max(0.4, Math.min(3, currentZoom + delta));
        updateImg();
      }
      function rotateImg() {
        currentRot = (currentRot + 90) % 360;
        updateImg();
      }
      function updateImg() {
        const img = document.getElementById('shared-img');
        const txt = document.getElementById('zoom-text');
        if (img) img.style.transform = `scale(${currentZoom}) rotate(${currentRot}deg)`;
        if (txt) txt.textContent = Math.round(currentZoom * 100) + '%';
      }

      // --- YOUTUBE-STYLE VIDEO RESOLUTION SWITCHING ---
      let currentQuality = 'auto';
      const shareToken = '<?= $token ?>';

      function loadVideoQualities() {
        fetch(`api/files.php?action=video_qualities&token=${encodeURIComponent(shareToken)}`)
          .then(r => r.json())
          .then(data => {
            if (data.success && data.qualities) {
              renderQualityOptions(data.qualities);
            }
          })
          .catch(() => {});
      }

      function renderQualityOptions(qualities) {
        const container = document.getElementById('quality-options');
        if (!container) return;

        container.innerHTML = qualities.map(q => `
          <button type="button" onclick="changeQuality('${q.value}', '${q.label}')" class="w-full text-left px-2.5 py-1.5 hover:bg-slate-800 rounded-lg flex items-center justify-between transition ${currentQuality === q.value ? 'text-blue-400 font-bold bg-blue-500/10' : 'text-slate-200'}">
            <span>${q.label}</span>
            ${currentQuality === q.value ? '<i class="fa-solid fa-check text-xs text-blue-400"></i>' : ''}
          </button>
        `).join('');
      }

      function toggleQualityMenu() {
        const menu = document.getElementById('quality-menu');
        if (menu) menu.classList.toggle('hidden');
      }

      function changeQuality(quality, label) {
        currentQuality = quality;
        const labelEl = document.getElementById('quality-current-label');
        if (labelEl) labelEl.textContent = label;

        toggleQualityMenu();

        const wrap = document.getElementById('share-yt-player-mount');
        const video = (wrap && wrap.querySelector('video')) || document.getElementById('player-video');
        if (!video) return;

        const currentTime = video.currentTime;
        const isPaused = video.paused;

        video.src = `stream.php?token=${encodeURIComponent(shareToken)}&quality=${encodeURIComponent(quality)}`;
        video.load();

        video.onloadedmetadata = () => {
          video.currentTime = currentTime;
          if (!isPaused) {
            video.play();
          }
        };

        loadVideoQualities();
      }

      document.addEventListener('click', (e) => {
        const btn = document.getElementById('quality-btn');
        const menu = document.getElementById('quality-menu');
        if (btn && menu && !btn.contains(e.target) && !menu.contains(e.target)) {
          menu.classList.add('hidden');
        }
      });

      <?php if ($isVideo): ?>
      document.addEventListener('DOMContentLoaded', loadVideoQualities);
      <?php endif; ?>

      // Load code text if code viewer is active
      <?php if ($isCode || $isHtml): ?>
      fetch('<?= $streamUrl ?>')
        .then(r => r.text())
        .then(text => {
          const box = document.getElementById('code-box');
          if (box) {
            const lines = text.split('\n');
            box.innerHTML = lines.map(line => `<span class="code-line">${escapeHtml(line)}</span>`).join('');
          }
        })
        .catch(() => {
          const box = document.getElementById('code-box');
          if (box) box.textContent = 'Failed to load text content.';
        });

      function escapeHtml(str) {
        return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      }

      function copyCode() {
        const box = document.getElementById('code-box');
        if (box) {
          navigator.clipboard.writeText(box.innerText);
          showInAppToast('Code copied to clipboard!', 'success');
        }
      }

      function switchHtmlView(view) {
        const renderC = document.getElementById('html-render-container');
        const codeC = document.getElementById('html-code-container');
        const btnP = document.getElementById('btn-html-preview');
        const btnC = document.getElementById('btn-html-code');

        if (view === 'preview') {
          renderC.classList.remove('hidden');
          codeC.classList.add('hidden');
          btnP.className = 'px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold transition';
          btnC.className = 'px-3 py-1.5 rounded-lg text-slate-400 hover:text-white font-semibold transition';
        } else {
          renderC.classList.add('hidden');
          codeC.classList.remove('hidden');
          btnC.className = 'px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold transition';
          btnP.className = 'px-3 py-1.5 rounded-lg text-slate-400 hover:text-white font-semibold transition';
        }
      }
      <?php endif; ?>

      function showInAppToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        const bg = type === 'success' ? 'bg-slate-900 border-emerald-500/50 text-emerald-300 ring-1 ring-emerald-500/30' :
                   type === 'error' ? 'bg-slate-900 border-rose-500/50 text-rose-300 ring-1 ring-rose-500/30' :
                   'bg-slate-900 border-slate-700 text-white shadow-xl';
        const icon = type === 'success' ? '<i class="fa-solid fa-circle-check text-emerald-400 mr-2 text-sm"></i>' :
                     type === 'error' ? '<i class="fa-solid fa-circle-exclamation text-rose-400 mr-2 text-sm"></i>' :
                     '<i class="fa-solid fa-circle-info text-blue-400 mr-2 text-sm"></i>';
        toast.className = `${bg} pointer-events-auto border rounded-2xl px-4 py-3 text-xs font-semibold shadow-2xl flex items-center justify-between backdrop-blur-md transition-all duration-300 transform translate-y-3 opacity-0`;
        toast.innerHTML = `
          <div class="flex items-center truncate mr-2">
            ${icon}
            <span class="truncate">${message}</span>
          </div>
          <button onclick="this.parentElement.remove()" class="text-slate-400 hover:text-white p-0.5 ml-2 transition">
            <i class="fa-solid fa-xmark text-xs"></i>
          </button>
        `;
        container.appendChild(toast);
        requestAnimationFrame(() => toast.classList.remove('translate-y-3', 'opacity-0'));
        setTimeout(() => {
          toast.classList.add('translate-y-3', 'opacity-0');
          setTimeout(() => toast.remove(), 350);
        }, 3200);
      }
      window.alert = (m) => showInAppToast(String(m), 'info');
    </script>

  <!-- FLOATING TOAST CONTAINER -->
  <div id="toast-container" class="fixed bottom-5 right-5 z-50 flex flex-col space-y-2 pointer-events-none max-w-sm w-full px-4"></div>
</body>
</html>
