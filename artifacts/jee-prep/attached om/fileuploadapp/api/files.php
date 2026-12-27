<?php
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/google.php';
require_once __DIR__ . '/../services/VideoTranscoder.php';

header('Content-Type: application/json');
$pdo = getDBConnection();

$clientIP = getClientIP();
if (isIPBlocked($clientIP, $pdo)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Your IP address has been blocked by administrator.']);
    exit;
}

if (isset($_SESSION['user_id'])) {
    $uCheck = $pdo->prepare("SELECT is_blocked FROM users WHERE id = ?");
    $uCheck->execute([$_SESSION['user_id']]);
    if ($uCheck->fetchColumn()) {
        session_unset();
        session_destroy();
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Your account has been blocked by administrator.']);
        exit;
    }
}

$action = $_GET['action'] ?? $_POST['action'] ?? 'list';

// Auto-delete any files whose expiry timer has passed
try {
    $nowStr = date('Y-m-d H:i:s');
    $expStmt = $pdo->prepare("SELECT id, google_account_id, google_file_id, size_bytes FROM files WHERE expires_at IS NOT NULL AND expires_at <= ?");
    $expStmt->execute([$nowStr]);
    $expiredFiles = $expStmt->fetchAll();
    foreach ($expiredFiles as $ef) {
        try {
            $accStmt = $pdo->prepare("SELECT * FROM google_accounts WHERE id = ?");
            $accStmt->execute([$ef['google_account_id']]);
            $acc = $accStmt->fetch();
            if ($acc && !empty($ef['google_file_id'])) {
                GoogleDriveManager::deleteGoogleFile($acc, $pdo, $ef['google_file_id']);
            }
        } catch (Exception $e) {}
        $pdo->prepare("DELETE FROM files WHERE id = ?")->execute([(int)$ef['id']]);
    }
} catch (Exception $e) {}

// Set / clear auto-delete expiry timer on any regular file
if ($action === 'set_expiry') {
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Please log in first.']);
        exit;
    }
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true) ?: $_POST;
    $fileId = (int)($body['file_id'] ?? 0);
    $minutes = (int)($body['expiry_minutes'] ?? 0);

    $chk = $pdo->prepare("SELECT id, user_id FROM files WHERE id = ?");
    $chk->execute([$fileId]);
    $row = $chk->fetch();
    if (!$row) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }
    $isOwner = ((int)$row['user_id'] === (int)$_SESSION['user_id']);
    $isAdmin = (($_SESSION['role'] ?? '') === 'admin');
    if (!$isOwner && !$isAdmin) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Only the uploader or admin can change auto-delete timer.']);
        exit;
    }
    $expiresAt = $minutes > 0 ? date('Y-m-d H:i:s', time() + ($minutes * 60)) : null;
    $pdo->prepare("UPDATE files SET expires_at = ? WHERE id = ?")->execute([$expiresAt, $fileId]);
    echo json_encode(['success' => true, 'file_id' => $fileId, 'expires_at' => $expiresAt]);
    exit;
}

// Get / set user's default upload visibility preference ('both' = My Drive + Public, 'private' = My Drive Only)
if ($action === 'get_user_prefs') {
    if (!isset($_SESSION['user_id'])) {
        echo json_encode(['success' => true, 'default_upload_visibility' => 'both']);
        exit;
    }
    $st = $pdo->prepare("SELECT default_upload_visibility FROM users WHERE id = ? LIMIT 1");
    $st->execute([(int)$_SESSION['user_id']]);
    $vis = $st->fetchColumn() ?: 'both';
    echo json_encode(['success' => true, 'default_upload_visibility' => ($vis === 'private' ? 'private' : 'both')]);
    exit;
}

if ($action === 'set_user_prefs') {
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Please log in first.']);
        exit;
    }
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true) ?: $_POST;
    $vis = ($body['default_upload_visibility'] ?? 'both') === 'private' ? 'private' : 'both';
    $pdo->prepare("UPDATE users SET default_upload_visibility = ? WHERE id = ?")->execute([$vis, (int)$_SESSION['user_id']]);
    echo json_encode(['success' => true, 'default_upload_visibility' => $vis]);
    exit;
}

// Change file visibility ('public' | 'unlisted' | 'private') & reset links — ONLY owner or admin!
if ($action === 'set_visibility') {
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Please log in first.']);
        exit;
    }
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true) ?: $_POST;
    $fileId = (int)($body['file_id'] ?? 0);
    $resetLink = !empty($body['reset_link']);

    $chk = $pdo->prepare("SELECT id, user_id, share_token, unlisted_token, is_public, visibility FROM files WHERE id = ?");
    $chk->execute([$fileId]);
    $row = $chk->fetch();
    if (!$row) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }
    $isOwner = ((int)$row['user_id'] === (int)$_SESSION['user_id']);
    $isAdmin = (($_SESSION['role'] ?? '') === 'admin');
    if (!$isOwner && !$isAdmin) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Only the file owner or admin can change visibility.']);
        exit;
    }

    $visibility = trim($body['visibility'] ?? '');
    if (!in_array($visibility, ['public', 'unlisted', 'private'], true)) {
        if (array_key_exists('is_public', $body)) {
            $visibility = !empty($body['is_public']) ? 'public' : 'private';
        } else {
            $visibility = $row['visibility'] ?: (!empty($row['is_public']) ? 'public' : 'private');
        }
    }

    $isPublic = $visibility === 'public' ? 1 : 0;
    $shareToken = $row['share_token'];
    $unlistedToken = $row['unlisted_token'] ?? null;

    if ($visibility === 'public') {
        if (empty($shareToken) || $resetLink) {
            $shareToken = bin2hex(random_bytes(16));
        }
    } elseif ($visibility === 'unlisted') {
        if (empty($unlistedToken) || $resetLink) {
            $unlistedToken = 'u_' . bin2hex(random_bytes(16));
        }
    } else {
        // Private: store non-shareable internal token (satisfies NOT NULL UNIQUE while disabling all links!)
        $shareToken = 'priv_' . bin2hex(random_bytes(16));
        $unlistedToken = null;
    }

    $pdo->prepare("UPDATE files SET is_public = ?, visibility = ?, share_token = ?, unlisted_token = ? WHERE id = ?")
        ->execute([$isPublic, $visibility, $shareToken, $unlistedToken, $fileId]);

    $newRef = encryptStreamRef($fileId, $pdo, $visibility === 'public');
    $activeToken = $visibility === 'public' ? $shareToken : ($visibility === 'unlisted' ? $unlistedToken : null);
    echo json_encode([
        'success' => true,
        'file_id' => $fileId,
        'visibility' => $visibility,
        'is_public' => $isPublic,
        'share_token' => $visibility === 'public' ? $shareToken : null,
        'unlisted_token' => $unlistedToken,
        'share_url' => $activeToken ? ('/share/' . $activeToken) : null,
        'ref' => $newRef,
        'stream_url' => '/stream.php?ref=' . urlencode($newRef),
        'thumb_url' => '/api/thumbs.php?ref=' . urlencode($newRef),
    ]);
    exit;
}

// Recursive helper: apply visibility ('public'|'unlisted'|'private') to a folder,
// ALL nested subfolders, and ALL files inside them (Google Drive + SQLite in sync).
function cascadeFolderVisibility(PDO $pdo, int $rootFolderId, string $visibility, bool $resetLink = false): array {
    $isPublic = $visibility === 'public' ? 1 : 0;
    $affectedFolders = 0;
    $affectedFiles = 0;
    $rootResult = ['share_token' => null, 'unlisted_token' => null];

    $walk = function (int $fid, bool $isRoot) use (&$walk, $pdo, $visibility, $isPublic, $resetLink, &$affectedFolders, &$affectedFiles, &$rootResult) {
        $fStmt = $pdo->prepare("SELECT id, share_token, unlisted_token FROM folders WHERE id = ?");
        $fStmt->execute([$fid]);
        $fol = $fStmt->fetch();
        if (!$fol) return;

        $shareToken = $fol['share_token'] ?? null;
        $unlistedToken = $fol['unlisted_token'] ?? null;

        if ($visibility === 'public') {
            if (empty($shareToken) || strpos((string)$shareToken, 'priv_') === 0 || ($isRoot && $resetLink)) {
                $shareToken = bin2hex(random_bytes(16));
            }
        } elseif ($visibility === 'unlisted') {
            if (empty($unlistedToken) || ($isRoot && $resetLink) || $unlistedToken === $shareToken) {
                $unlistedToken = 'fu_' . bin2hex(random_bytes(16));
            }
        } else {
            $shareToken = null;
            $unlistedToken = null;
        }

        $pdo->prepare("UPDATE folders SET is_public = ?, visibility = ?, share_token = ?, unlisted_token = ? WHERE id = ?")
            ->execute([$isPublic, $visibility, $shareToken, $unlistedToken, $fid]);
        $affectedFolders++;

        if ($isRoot) {
            $rootResult = ['share_token' => $shareToken, 'unlisted_token' => $unlistedToken];
        }

        // Cascade to ALL files directly inside this folder (skip quarantined)
        $filesStmt = $pdo->prepare("
            SELECT f.id, f.share_token, f.unlisted_token, f.google_file_id, f.google_account_id,
                   g.id AS account_id, g.account_email, g.client_id, g.client_secret, g.refresh_token, g.access_token, g.token_expires_at
            FROM files f
            LEFT JOIN google_accounts g ON f.google_account_id = g.id
            WHERE f.folder_id = ? AND (f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)
        ");
        $filesStmt->execute([$fid]);
        foreach ($filesStmt->fetchAll() as $file) {
            $fPubTok = $file['share_token'] ?? '';
            $fUnlTok = $file['unlisted_token'] ?? null;

            if ($visibility === 'public') {
                if (empty($fPubTok) || strpos((string)$fPubTok, 'priv_') === 0) {
                    $fPubTok = bin2hex(random_bytes(16));
                }
                if (!empty($fUnlTok) && $fUnlTok === $fPubTok) {
                    $fUnlTok = bin2hex(random_bytes(16));
                }
            } elseif ($visibility === 'unlisted') {
                if (empty($fPubTok)) {
                    $fPubTok = 'priv_' . bin2hex(random_bytes(16));
                }
                if (empty($fUnlTok) || $fUnlTok === $fPubTok) {
                    $fUnlTok = bin2hex(random_bytes(16));
                }
            } else {
                $fPubTok = 'priv_' . bin2hex(random_bytes(16));
                $fUnlTok = null;
            }

            $pdo->prepare("UPDATE files SET is_public = ?, visibility = ?, share_token = ?, unlisted_token = ? WHERE id = ?")
                ->execute([$isPublic, $visibility, $fPubTok, $fUnlTok, (int)$file['id']]);
            $affectedFiles++;

            if ($visibility !== 'private' && !empty($file['google_file_id']) && !empty($file['account_id'])) {
                try {
                    GoogleDriveManager::setGoogleFilePublic([
                        'id' => $file['account_id'],
                        'account_email' => $file['account_email'],
                        'client_id' => $file['client_id'],
                        'client_secret' => $file['client_secret'],
                        'refresh_token' => $file['refresh_token'],
                        'access_token' => $file['access_token'],
                        'token_expires_at' => $file['token_expires_at'],
                    ], $pdo, $file['google_file_id'], true);
                } catch (Exception $e) {}
            }
        }

        // Recurse into ALL nested subfolders
        $subStmt = $pdo->prepare("SELECT id FROM folders WHERE parent_id = ? ORDER BY id ASC");
        $subStmt->execute([$fid]);
        foreach ($subStmt->fetchAll() as $sub) {
            $walk((int)$sub['id'], false);
        }
    };

    $walk($rootFolderId, true);

    return [
        'share_token' => $rootResult['share_token'],
        'unlisted_token' => $rootResult['unlisted_token'],
        'affected_folders' => $affectedFolders,
        'affected_files' => $affectedFiles,
    ];
}

// Change FOLDER visibility ('public' | 'unlisted' | 'private') & reset links — ONLY owner or admin!
if ($action === 'set_folder_visibility') {
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Please log in first.']);
        exit;
    }
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true) ?: $_POST;
    $folderId = (int)($body['folder_id'] ?? 0);
    $resetLink = !empty($body['reset_link']);

    $chk = $pdo->prepare("SELECT id, user_id, share_token, unlisted_token, is_public, visibility FROM folders WHERE id = ?");
    $chk->execute([$folderId]);
    $row = $chk->fetch();
    if (!$row) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Folder not found.']);
        exit;
    }
    $isOwner = ((int)$row['user_id'] === (int)$_SESSION['user_id']);
    $isAdmin = (($_SESSION['role'] ?? '') === 'admin');
    if (!$isOwner && !$isAdmin) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Only the folder owner or admin can change visibility.']);
        exit;
    }

    $visibility = trim($body['visibility'] ?? 'public');
    if (!in_array($visibility, ['public', 'unlisted', 'private'], true)) {
        $visibility = 'private';
    }

    $isPublic = $visibility === 'public' ? 1 : 0;
    $cascaded = cascadeFolderVisibility($pdo, $folderId, $visibility, $resetLink);
    $shareToken = $cascaded['share_token'];
    $unlistedToken = $cascaded['unlisted_token'];

    $activeToken = $visibility === 'public' ? $shareToken : ($visibility === 'unlisted' ? $unlistedToken : null);
    echo json_encode([
        'success' => true,
        'folder_id' => $folderId,
        'visibility' => $visibility,
        'is_public' => $isPublic,
        'share_token' => $shareToken,
        'unlisted_token' => $unlistedToken,
        'affected_folders' => $cascaded['affected_folders'],
        'affected_files' => $cascaded['affected_files'],
        'share_url' => $activeToken ? ('/share/' . $activeToken) : null,
    ]);
    exit;
}

// Smart search helper: matches name, folder path, date, uploader (name/email/id), or file size (e.g. "1.2 MB", "500 KB").
function cdFormatBytesForSearch(int $bytes): string {
    if ($bytes <= 0) return '0 b';
    $units = ['b', 'kb', 'mb', 'gb', 'tb'];
    $i = min(count($units) - 1, (int)floor(log($bytes, 1024)));
    $val = $bytes / pow(1024, $i);
    return round($val, $i === 0 ? 0 : 2) . ' ' . $units[$i] . ' ' . round($val, $i === 0 ? 0 : 1) . $units[$i];
}

function cdBuildFolderPathMap(PDO $pdo, ?int $onlyUserId = null): array {
    if ($onlyUserId !== null) {
        $st = $pdo->prepare("SELECT id, name, parent_id FROM folders WHERE user_id = ?");
        $st->execute([$onlyUserId]);
    } else {
        $st = $pdo->query("SELECT id, name, parent_id FROM folders");
    }
    $byId = [];
    foreach ($st->fetchAll() as $r) {
        $byId[(int)$r['id']] = ['name' => $r['name'], 'parent_id' => $r['parent_id'] !== null ? (int)$r['parent_id'] : null];
    }
    $paths = [];
    foreach (array_keys($byId) as $fid) {
        $parts = [];
        $cur = $fid;
        $guard = 0;
        while ($cur !== null && isset($byId[$cur]) && $guard++ < 30) {
            array_unshift($parts, $byId[$cur]['name']);
            $cur = $byId[$cur]['parent_id'];
        }
        $paths[$fid] = implode(' / ', $parts);
    }
    return $paths;
}

function cdMatchesSearch(array $row, string $q, string $folderPath = '', bool $isFolder = false): bool {
    $needle = mb_strtolower(trim($q));
    if ($needle === '') return true;
    $compactNeedle = preg_replace('/\s+/', '', $needle);

    $createdRaw = (string)($row['created_at'] ?? '');
    $ts = $createdRaw !== '' ? strtotime($createdRaw) : false;
    $dateVariants = $ts
        ? (date('Y-m-d H:i', $ts) . ' ' . date('M d Y', $ts) . ' ' . date('d M Y', $ts) . ' ' . date('d/m/Y', $ts) . ' ' . date('F j Y', $ts))
        : $createdRaw;

    $bytes = $isFolder ? 0 : (int)($row['size_bytes'] ?? 0);
    $sizeStr = $isFolder ? 'folder' : (cdFormatBytesForSearch($bytes) . ' ' . $bytes);

    $haystack = mb_strtolower(implode(' | ', [
        $row['name'] ?? '',
        $folderPath,
        $row['mime_type'] ?? '',
        $createdRaw,
        $dateVariants,
        $row['uploader_name'] ?? ($row['username'] ?? ''),
        $row['uploader_email'] ?? ($row['email'] ?? ''),
        'id' . ($row['user_id'] ?? ($row['uploader_id'] ?? '')),
        (string)($row['user_id'] ?? ($row['uploader_id'] ?? '')),
        ($row['uploader_role'] ?? '') === 'guest' ? 'guest' : '',
        $sizeStr,
    ]));

    if (mb_strpos($haystack, $needle) !== false) return true;
    $compactHay = preg_replace('/\s+/', '', $haystack);
    return ($compactNeedle !== '' && mb_strpos($compactHay, $compactNeedle) !== false);
}

// Public Library: browse & search all public and guest-uploaded files (no login required, paginated)
if ($action === 'public_library') {
    $q = trim($_GET['q'] ?? '');
    $type = trim($_GET['type'] ?? 'all');
    $sort = trim($_GET['sort'] ?? 'newest');
    $page = max(1, (int)($_GET['page'] ?? 1));
    $limit = max(1, min(100, (int)($_GET['limit'] ?? 48)));
    $offset = ($page - 1) * $limit;

    $where = ["f.is_public = 1", "(f.visibility IS NULL OR f.visibility = 'public')", "(f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)"];
    $params = [];

    if ($q === '') {
        // When browsing Public Library root, keep files inside public folders nested inside their folder!
        $where[] = "(f.folder_id IS NULL OR NOT EXISTS (SELECT 1 FROM folders pf WHERE pf.id = f.folder_id AND pf.is_public = 1 AND (pf.visibility IS NULL OR pf.visibility = 'public')))";
    }

    if ($type === 'image') {
        $where[] = "f.mime_type LIKE 'image/%'";
    } elseif ($type === 'video') {
        $where[] = "f.mime_type LIKE 'video/%'";
    } elseif ($type === 'audio') {
        $where[] = "f.mime_type LIKE 'audio/%'";
    } elseif ($type === 'document') {
        $where[] = "(f.mime_type LIKE '%pdf%' OR f.mime_type LIKE '%document%' OR f.mime_type LIKE '%text%' OR f.mime_type LIKE '%sheet%' OR f.mime_type LIKE '%presentation%' OR f.mime_type LIKE '%msword%')";
    } elseif ($type === 'archive') {
        $where[] = "(f.mime_type LIKE '%zip%' OR f.mime_type LIKE '%rar%' OR f.mime_type LIKE '%tar%' OR f.mime_type LIKE '%7z%' OR f.mime_type LIKE '%compressed%')";
    }

    $orderSql = "f.created_at DESC, f.id DESC";
    if ($sort === 'oldest') $orderSql = "f.created_at ASC, f.id ASC";
    elseif ($sort === 'largest') $orderSql = "f.size_bytes DESC";
    elseif ($sort === 'name') $orderSql = "f.name ASC";

    $currentUserId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : 0;
    $isAdmin = (($_SESSION['role'] ?? '') === 'admin');
    $folderPaths = cdBuildFolderPathMap($pdo, null);

    $sql = "
        SELECT f.id, f.user_id, f.folder_id, f.google_file_id, f.md5_checksum, f.name, f.size_bytes, f.mime_type, f.share_token, f.is_public, f.expires_at, f.created_at,
               u.username AS uploader_name, u.email AS uploader_email, u.role AS uploader_role
        FROM files f
        LEFT JOIN users u ON f.user_id = u.id
        WHERE " . implode(' AND ', $where) . "
        ORDER BY $orderSql
    ";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $allRows = $stmt->fetchAll();

    if ($q !== '') {
        $allRows = array_values(array_filter($allRows, function ($r) use ($q, $folderPaths) {
            $fp = !empty($r['folder_id']) ? ($folderPaths[(int)$r['folder_id']] ?? '') : '';
            return cdMatchesSearch($r, $q, $fp, false);
        }));
    }

    $totalCount = count($allRows);
    $rows = array_slice($allRows, $offset, $limit);

    $files = array_map(function ($r) use ($pdo, $currentUserId, $isAdmin, $folderPaths) {
        $ref = encryptStreamRef((int)$r['id'], $pdo, true);
        $canManage = $isAdmin || ($currentUserId > 0 && (int)$r['user_id'] === $currentUserId);
        $role = $r['uploader_role'] ?? 'guest';
        $fp = !empty($r['folder_id']) ? ($folderPaths[(int)$r['folder_id']] ?? '') : '';
        return [
            'id' => (int)$r['id'],
            'ref' => $ref,
            'google_file_id' => $r['google_file_id'],
            'md5_checksum' => $r['md5_checksum'] ?? '',
            'name' => $r['name'],
            'folder_id' => $r['folder_id'] !== null ? (int)$r['folder_id'] : null,
            'folder_path' => $fp,
            'size_bytes' => (int)$r['size_bytes'],
            'mime_type' => $r['mime_type'] ?: 'application/octet-stream',
            'share_token' => $r['share_token'],
            'is_public' => (int)$r['is_public'],
            'can_manage' => $canManage,
            'expires_at' => $r['expires_at'] ?? null,
            'created_at' => $r['created_at'],
            'uploader_id' => (int)$r['user_id'],
            'uploader_name' => $r['uploader_name'] ?: 'Guest',
            'uploader_email' => $r['uploader_email'] ?: '',
            'uploader_role' => $role,
            'is_guest' => $role === 'guest',
            'download_url' => '/stream.php?ref=' . urlencode($ref) . '&download=1',
            'stream_url' => '/stream.php?ref=' . urlencode($ref),
            'thumb_url' => '/api/thumbs.php?ref=' . urlencode($ref),
            'share_url' => '/share/' . $r['share_token'],
        ];
    }, $rows);

    // Also include Public Folders in Public Library
    // When browsing (no search query), only show top-level public folders so nested subfolders
    // (e.g. bb -> ok -> trhf) appear strictly inside their parent folder instead of flatly duplicated!
    $pubFolders = [];
    if ($page === 1 && ($type === 'all')) {
        $fWhere = ["fo.is_public = 1", "(fo.visibility IS NULL OR fo.visibility = 'public')"];
        if ($q === '') {
            $fWhere[] = "(fo.parent_id IS NULL OR NOT EXISTS (SELECT 1 FROM folders pf WHERE pf.id = fo.parent_id AND pf.is_public = 1 AND (pf.visibility IS NULL OR pf.visibility = 'public')))";
        }
        $foStmt = $pdo->prepare("SELECT fo.*, u.username AS uploader_name, u.email AS uploader_email, u.role AS uploader_role FROM folders fo LEFT JOIN users u ON fo.user_id = u.id WHERE " . implode(' AND ', $fWhere) . " ORDER BY fo.created_at DESC");
        $foStmt->execute();
        $folRows = $foStmt->fetchAll();
        if ($q !== '') {
            $folRows = array_values(array_filter($folRows, function ($fo) use ($q, $folderPaths) {
                $fp = !empty($fo['parent_id']) ? ($folderPaths[(int)$fo['parent_id']] ?? '') : '';
                return cdMatchesSearch($fo, $q, $fp, true);
            }));
        }
        $folRows = array_slice($folRows, 0, 50);
        $pubFolders = array_map(function ($fo) use ($currentUserId, $isAdmin, $folderPaths) {
            $role = $fo['uploader_role'] ?? 'user';
            $fp = !empty($fo['parent_id']) ? ($folderPaths[(int)$fo['parent_id']] ?? '') : '';
            return [
                'id' => (int)$fo['id'],
                'name' => $fo['name'],
                'folder_path' => $fp,
                'visibility' => $fo['visibility'] ?: 'public',
                'is_public' => (int)$fo['is_public'],
                'share_token' => $fo['share_token'],
                'unlisted_token' => $fo['unlisted_token'] ?? null,
                'created_at' => $fo['created_at'],
                'uploader_id' => (int)$fo['user_id'],
                'uploader_name' => $fo['uploader_name'] ?: 'User',
                'uploader_email' => $fo['uploader_email'] ?: '',
                'uploader_role' => $role,
                'is_guest' => $role === 'guest',
                'can_manage' => $isAdmin || ($currentUserId > 0 && (int)$fo['user_id'] === $currentUserId),
                'share_url' => $fo['share_token'] ? ('/share/' . $fo['share_token']) : null,
            ];
        }, $folRows);
    }

    echo json_encode([
        'success' => true,
        'count' => count($files),
        'total' => $totalCount,
        'page' => $page,
        'limit' => $limit,
        'has_more' => ($offset + count($files)) < $totalCount,
        'folders' => $pubFolders,
        'files' => $files,
    ]);
    exit;
}

// Fetch available video resolutions (YouTube style)
if ($action === 'video_qualities') {
    $fileId = isset($_GET['file_id']) ? (int)$_GET['file_id'] : 0;
    $token = trim($_GET['token'] ?? '');

    $file = null;
    if (!empty($token)) {
        $stmt = $pdo->prepare("SELECT * FROM files WHERE share_token = ?");
        $stmt->execute([$token]);
        $file = $stmt->fetch();
    } elseif ($fileId > 0 && isset($_SESSION['user_id'])) {
        $stmt = $pdo->prepare("SELECT * FROM files WHERE id = ?");
        $stmt->execute([$fileId]);
        $file = $stmt->fetch();
    }

    if (!$file) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }

    $height = (int)($file['video_height'] ?? 0);
    if ($height <= 0) {
        $height = 1080;
    }

    $qualities = VideoTranscoder::getAvailableQualities($height);
    $list = [
        ['value' => 'auto', 'label' => 'Auto', 'ready' => true],
        ['value' => 'original', 'label' => 'Original', 'ready' => true],
    ];

    foreach ($qualities as $q) {
        $isReady = VideoTranscoder::hasTranscoded((int)$file['id'], $q);
        $label = $q;
        if ($q === '4k') $label = '4K (2160p)';
        elseif ($q === '1440p') $label = '2K (1440p)';
        elseif ($q === '1080p') $label = '1080p (HD)';

        $list[] = [
            'value' => $q,
            'label' => $label,
            'ready' => $isReady,
        ];
    }

    echo json_encode([
        'success' => true,
        'qualities' => $list,
        'current' => 'auto',
    ]);
    exit;
}

// Public Action: Get direct download URLs for selected public files & folders (for Download Original choice)
if ($action === 'public_download_urls') {
    $parseIds = function ($v): array {
        if (is_array($v)) return array_values(array_unique(array_filter(array_map('intval', $v), fn($x) => $x > 0)));
        $s = trim((string)$v);
        return $s === '' ? [] : array_values(array_unique(array_filter(array_map('intval', explode(',', $s)), fn($x) => $x > 0)));
    };
    $fileIds = $parseIds($_GET['file_ids'] ?? '');
    $folderIds = $parseIds($_GET['folder_ids'] ?? '');
    $items = [];
    $seen = [];

    $pushFile = function ($row) use (&$items, &$seen, $pdo) {
        $id = (int)$row['id'];
        if (isset($seen[$id])) return;
        $seen[$id] = true;
        $ref = encryptStreamRef($id, $pdo, true);
        $items[] = [
            'id' => $id,
            'name' => $row['name'],
            'url' => '/stream.php?ref=' . urlencode($ref) . '&download=1',
        ];
    };

    if (!empty($fileIds)) {
        $ph = implode(',', array_fill(0, count($fileIds), '?'));
        $s = $pdo->prepare("SELECT id, name FROM files WHERE id IN ({$ph}) AND is_public = 1 AND (visibility IS NULL OR visibility = 'public') AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0)");
        $s->execute($fileIds);
        foreach ($s->fetchAll() as $r) $pushFile($r);
    }

    $walk = function (int $fid) use (&$walk, $pdo, $pushFile) {
        $fs = $pdo->prepare("SELECT id, name FROM files WHERE folder_id = ? AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0) ORDER BY name ASC");
        $fs->execute([$fid]);
        foreach ($fs->fetchAll() as $r) $pushFile($r);
        $ss = $pdo->prepare("SELECT id FROM folders WHERE parent_id = ? AND (is_public = 1 OR visibility IN ('public', 'unlisted'))");
        $ss->execute([$fid]);
        foreach ($ss->fetchAll() as $sub) $walk((int)$sub['id']);
    };
    foreach ($folderIds as $fid) {
        $chk = $pdo->prepare("SELECT id FROM folders WHERE id = ? AND is_public = 1 AND (visibility IS NULL OR visibility = 'public') LIMIT 1");
        $chk->execute([$fid]);
        if ($chk->fetchColumn()) $walk($fid);
    }
    echo json_encode(['success' => true, 'files' => $items]);
    exit;
}

// Public Action: Lookup a single shared file by token (used when opening /share/<token> -> /public_library.php?file=<token>)
if ($action === 'lookup_shared_file') {
    $token = trim($_GET['token'] ?? '');
    if ($token === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Missing token.']);
        exit;
    }
    $stmt = $pdo->prepare("
        SELECT f.*, u.username AS uploader_name, u.email AS uploader_email, u.role AS uploader_role
        FROM files f
        LEFT JOIN users u ON f.user_id = u.id
        WHERE (f.share_token = ? AND (f.visibility IS NULL OR f.visibility = 'public'))
           OR (f.unlisted_token = ? AND f.visibility = 'unlisted')
        LIMIT 1
    ");
    $stmt->execute([$token, $token]);
    $r = $stmt->fetch();
    if (!$r || !empty($r['is_visibility_blocked'])) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Shared file not found or link is disabled.']);
        exit;
    }
    $ref = encryptStreamRef((int)$r['id'], $pdo, true);
    $role = $r['uploader_role'] ?? 'guest';
    echo json_encode([
        'success' => true,
        'file' => [
            'id' => (int)$r['id'],
            'ref' => $ref,
            'name' => $r['name'],
            'size_bytes' => (int)$r['size_bytes'],
            'mime_type' => $r['mime_type'] ?: 'application/octet-stream',
            'share_token' => $token,
            'is_public' => (int)$r['is_public'],
            'created_at' => $r['created_at'],
            'uploader_id' => (int)$r['user_id'],
            'uploader_name' => $r['uploader_name'] ?: 'Guest',
            'uploader_email' => $r['uploader_email'] ?: '',
            'uploader_role' => $role,
            'is_guest' => $role === 'guest',
            'stream_url' => '/stream.php?token=' . urlencode($token),
            'download_url' => '/stream.php?token=' . urlencode($token) . '&download=1',
            'thumb_url' => '/api/thumbs.php?ref=' . urlencode($ref),
            'share_url' => '/share/' . $token,
        ],
    ]);
    exit;
}

// Public Action: View shared folder contents (No login required - Google Drive style)
if ($action === 'shared_folder_contents') {
    $token = trim($_GET['token'] ?? $_GET['folder'] ?? '');
    if (empty($token)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Missing folder token.']);
        exit;
    }

    $stmt = $pdo->prepare("
        SELECT f.*, u.username FROM folders f JOIN users u ON f.user_id = u.id
        WHERE (f.share_token = ? AND (f.visibility IS NULL OR f.visibility = 'public') AND f.is_public = 1)
           OR (f.unlisted_token = ? AND f.visibility = 'unlisted')
    ");
    $stmt->execute([$token, $token]);
    $folder = $stmt->fetch();

    if (!$folder) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Shared folder not found or link is private.']);
        exit;
    }

    $folderId = (int)$folder['id'];

    // Subfolders inside this shared folder (public or unlisted)
    $subStmt = $pdo->prepare("
        SELECT id, name, created_at, share_token, unlisted_token, is_public, visibility
        FROM folders
        WHERE parent_id = ? AND (is_public = 1 OR visibility IN ('public', 'unlisted'))
        ORDER BY name ASC
    ");
    $subStmt->execute([$folderId]);
    $subfolders = array_map(function ($sf) {
        $vis = $sf['visibility'] ?? (!empty($sf['is_public']) ? 'public' : 'private');
        $tok = $vis === 'unlisted' ? ($sf['unlisted_token'] ?? '') : ($sf['share_token'] ?? '');
        $sf['active_token'] = $tok;
        $sf['share_url'] = $tok ? ('/share/' . $tok) : null;
        return $sf;
    }, $subStmt->fetchAll());

    // Files inside this shared folder (always fresh from database, excluding blocked)
    $filesStmt = $pdo->prepare("
        SELECT id, name, size_bytes, mime_type, share_token, unlisted_token, is_public, visibility, created_at
        FROM files
        WHERE folder_id = ? AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0)
        ORDER BY created_at DESC, id DESC
    ");
    $filesStmt->execute([$folderId]);
    $files = array_map(function ($fl) {
        $vis = $fl['visibility'] ?? (!empty($fl['is_public']) ? 'public' : 'private');
        $tok = $vis === 'unlisted' ? ($fl['unlisted_token'] ?? '') : ($fl['share_token'] ?? '');
        $fl['active_token'] = $tok;
        $fl['stream_url'] = $tok ? ('/stream.php?token=' . urlencode($tok)) : null;
        $fl['download_url'] = $tok ? ('/stream.php?token=' . urlencode($tok) . '&download=1') : null;
        $fl['share_url'] = $tok ? ('/share/' . $tok) : null;
        return $fl;
    }, $filesStmt->fetchAll());

    echo json_encode([
        'success' => true,
        'folder' => [
            'id' => $folder['id'],
            'name' => $folder['name'],
            'owner' => $folder['username'],
            'created_at' => $folder['created_at'],
            'share_token' => $folder['share_token'],
        ],
        'subfolders' => $subfolders,
        'files' => $files,
        'file_count' => count($files),
        'total_size' => array_sum(array_column($files, 'size_bytes')),
    ]);
    exit;
}

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Unauthorized.']);
    exit;
}

$userId = (int)$_SESSION['user_id'];

$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?: $_POST;

// 1. LIST FILES & FOLDERS
if ($action === 'list') {
    $folderId = isset($_GET['folder_id']) && $_GET['folder_id'] !== '' ? (int)$_GET['folder_id'] : null;

    // Get folders
    if ($folderId === null) {
        $stmtF = $pdo->prepare("SELECT * FROM folders WHERE user_id = ? AND parent_id IS NULL ORDER BY name ASC");
        $stmtF->execute([$userId]);
    } else {
        $stmtF = $pdo->prepare("SELECT * FROM folders WHERE user_id = ? AND parent_id = ? ORDER BY name ASC");
        $stmtF->execute([$userId, $folderId]);
    }
    $folders = $stmtF->fetchAll();

    // Get files (excluding blocked/quarantined files from user view)
    if ($folderId === null) {
        $stmtFiles = $pdo->prepare("SELECT * FROM files WHERE user_id = ? AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0) AND folder_id IS NULL ORDER BY created_at DESC, id DESC");
        $stmtFiles->execute([$userId]);
    } else {
        $stmtFiles = $pdo->prepare("SELECT * FROM files WHERE user_id = ? AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0) AND folder_id = ? ORDER BY created_at DESC, id DESC");
        $stmtFiles->execute([$userId, $folderId]);
    }
    $files = $stmtFiles->fetchAll();

    // Build breadcrumb trail
    $breadcrumbs = [];
    $curr = $folderId;
    while ($curr !== null) {
        $stmtB = $pdo->prepare("SELECT id, name, parent_id FROM folders WHERE id = ? AND user_id = ?");
        $stmtB->execute([$curr, $userId]);
        $fRow = $stmtB->fetch();
        if ($fRow) {
            array_unshift($breadcrumbs, ['id' => $fRow['id'], 'name' => $fRow['name']]);
            $curr = $fRow['parent_id'];
        } else {
            break;
        }
    }

    // Attach encrypted hash stream URLs, visibility & cached thumbnail URLs to every file
    $files = array_map(function ($f) use ($pdo) {
        $vis = $f['visibility'] ?? (!empty($f['is_public']) ? 'public' : 'private');
        $ref = encryptStreamRef((int)$f['id'], $pdo, $vis === 'public');
        $f['visibility'] = $vis;
        $f['ref'] = $ref;
        $f['stream_url'] = '/stream.php?ref=' . urlencode($ref);
        $f['download_url'] = '/stream.php?ref=' . urlencode($ref) . '&download=1';
        $f['thumb_url'] = '/api/thumbs.php?ref=' . urlencode($ref);
        $f['can_manage'] = true;
        return $f;
    }, $files);

    // Total storage used by user
    $stmtTotal = $pdo->prepare("SELECT COALESCE(SUM(size_bytes), 0) FROM files WHERE user_id = ?");
    $stmtTotal->execute([$userId]);
    $totalUserBytes = (int)$stmtTotal->fetchColumn();

    echo json_encode([
        'success' => true,
        'current_folder_id' => $folderId,
        'breadcrumbs' => $breadcrumbs,
        'folders' => $folders,
        'files' => $files,
        'total_user_bytes' => $totalUserBytes,
    ]);
    exit;
}

// 1c. RECURSIVE MY DRIVE SEARCH (name, folder path, date, uploader, or file size across ALL subfolders)
if ($action === 'search') {
    $q = trim($_GET['q'] ?? '');
    if ($q === '') {
        echo json_encode(['success' => true, 'folders' => [], 'files' => []]);
        exit;
    }
    $folderPaths = cdBuildFolderPathMap($pdo, $userId);

    $fStmt = $pdo->prepare("
        SELECT fo.*, u.username AS uploader_name, u.email AS uploader_email, u.role AS uploader_role
        FROM folders fo
        LEFT JOIN users u ON fo.user_id = u.id
        WHERE fo.user_id = ?
        ORDER BY fo.name ASC
    ");
    $fStmt->execute([$userId]);
    $matchedFolders = array_values(array_filter($fStmt->fetchAll(), function ($fo) use ($q, $folderPaths) {
        $fp = !empty($fo['parent_id']) ? ($folderPaths[(int)$fo['parent_id']] ?? '') : '';
        return cdMatchesSearch($fo, $q, $fp, true);
    }));
    $matchedFolders = array_map(function ($fo) use ($folderPaths) {
        $fo['id'] = (int)$fo['id'];
        $fo['folder_path'] = !empty($fo['parent_id']) ? ($folderPaths[(int)$fo['parent_id']] ?? '') : 'My Drive';
        return $fo;
    }, array_slice($matchedFolders, 0, 50));

    $flStmt = $pdo->prepare("
        SELECT f.*, u.username AS uploader_name, u.email AS uploader_email, u.role AS uploader_role
        FROM files f
        LEFT JOIN users u ON f.user_id = u.id
        WHERE f.user_id = ? AND (f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)
        ORDER BY f.created_at DESC, f.id DESC
    ");
    $flStmt->execute([$userId]);
    $matchedFiles = array_values(array_filter($flStmt->fetchAll(), function ($f) use ($q, $folderPaths) {
        $fp = !empty($f['folder_id']) ? ($folderPaths[(int)$f['folder_id']] ?? '') : '';
        return cdMatchesSearch($f, $q, $fp, false);
    }));
    $matchedFiles = array_map(function ($f) use ($pdo, $folderPaths) {
        $vis = $f['visibility'] ?? (!empty($f['is_public']) ? 'public' : 'private');
        $ref = encryptStreamRef((int)$f['id'], $pdo, $vis === 'public');
        $f['id'] = (int)$f['id'];
        $f['visibility'] = $vis;
        $f['folder_path'] = !empty($f['folder_id']) ? ($folderPaths[(int)$f['folder_id']] ?? '') : 'My Drive';
        $f['ref'] = $ref;
        $f['stream_url'] = '/stream.php?ref=' . urlencode($ref);
        $f['download_url'] = '/stream.php?ref=' . urlencode($ref) . '&download=1';
        $f['thumb_url'] = '/api/thumbs.php?ref=' . urlencode($ref);
        $f['can_manage'] = true;
        return $f;
    }, array_slice($matchedFiles, 0, 100));

    echo json_encode([
        'success' => true,
        'query' => $q,
        'folders' => $matchedFolders,
        'files' => $matchedFiles,
    ]);
    exit;
}

// 1b. ULTRA-FAST REALTIME SYNC VERSION PROBE
if ($action === 'sync_version') {
    $folderId = isset($_GET['folder_id']) && $_GET['folder_id'] !== '' ? (int)$_GET['folder_id'] : null;
    $stmtF = $pdo->prepare("SELECT COUNT(*), COALESCE(MAX(id), 0), COALESCE(SUM(size_bytes), 0) FROM files WHERE user_id = ?" . ($folderId === null ? " AND folder_id IS NULL" : " AND folder_id = ?"));
    $stmtF->execute($folderId === null ? [$userId] : [$userId, $folderId]);
    $fStats = $stmtF->fetch(PDO::FETCH_NUM);

    $stmtFol = $pdo->prepare("SELECT COUNT(*), COALESCE(MAX(id), 0) FROM folders WHERE user_id = ?" . ($folderId === null ? " AND parent_id IS NULL" : " AND parent_id = ?"));
    $stmtFol->execute($folderId === null ? [$userId] : [$userId, $folderId]);
    $folStats = $stmtFol->fetch(PDO::FETCH_NUM);

    $version = md5("{$fStats[0]}-{$fStats[1]}-{$fStats[2]}-{$folStats[0]}-{$folStats[1]}");
    echo json_encode([
        'success' => true,
        'version' => $version,
        'files_count' => (int)$fStats[0],
        'folders_count' => (int)$folStats[0],
        'total_user_bytes' => (int)$fStats[2],
    ]);
    exit;
}

// 2. CREATE FOLDER
if ($action === 'create_folder') {
    $name = trim($data['name'] ?? '');
    $parentId = !empty($data['parent_id']) ? (int)$data['parent_id'] : null;

    if (empty($name)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Folder name is required.']);
        exit;
    }

    // Inherit parent folder visibility when creating a subfolder inside a public/unlisted folder
    $newVis = 'private';
    $newIsPublic = 0;
    $shareToken = null;
    $unlistedToken = null;
    if ($parentId !== null) {
        $pStmt = $pdo->prepare("SELECT visibility, is_public FROM folders WHERE id = ? AND user_id = ?");
        $pStmt->execute([$parentId, $userId]);
        $parentRow = $pStmt->fetch();
        if ($parentRow) {
            $pVis = $parentRow['visibility'] ?? (!empty($parentRow['is_public']) ? 'public' : 'private');
            if ($pVis === 'public') {
                $newVis = 'public';
                $newIsPublic = 1;
                $shareToken = bin2hex(random_bytes(16));
            } elseif ($pVis === 'unlisted') {
                $newVis = 'unlisted';
                $newIsPublic = 0;
                $unlistedToken = 'fu_' . bin2hex(random_bytes(16));
            }
        }
    }

    try {
        $stmt = $pdo->prepare("INSERT INTO folders (user_id, parent_id, name, share_token, unlisted_token, is_public, visibility) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$userId, $parentId, $name, $shareToken, $unlistedToken, $newIsPublic, $newVis]);
        $folderId = $pdo->lastInsertId();
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Database error creating folder: ' . $e->getMessage()]);
        exit;
    }

    echo json_encode([
        'success' => true,
        'folder' => [
            'id' => (int)$folderId,
            'name' => $name,
            'parent_id' => $parentId,
            'share_token' => $shareToken,
            'unlisted_token' => $unlistedToken,
            'is_public' => $newIsPublic,
            'visibility' => $newVis,
        ]
    ]);
    exit;
}

// 3. RENAME
if ($action === 'rename') {
    $type = $data['type'] ?? 'file';
    $id = (int)($data['id'] ?? 0);
    $newName = trim($data['new_name'] ?? '');

    if (!$id || empty($newName)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid parameters.']);
        exit;
    }

    if ($type === 'folder') {
        $stmt = $pdo->prepare("UPDATE folders SET name = ? WHERE id = ? AND user_id = ?");
        $stmt->execute([$newName, $id, $userId]);
        echo json_encode(['success' => true]);
        exit;
    }

    // File rename
    $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.user_id = ?");
    $stmt->execute([$id, $userId]);
    $row = $stmt->fetch();

    if (!$row) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }

    if (!empty($row['is_visibility_blocked'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'This file has been quarantined by administrator. Modifications are prohibited.']);
        exit;
    }

    GoogleDriveManager::renameGoogleFile($row, $pdo, $row['google_file_id'], $newName);

    $upd = $pdo->prepare("UPDATE files SET name = ? WHERE id = ?");
    $upd->execute([$newName, $id]);

    echo json_encode(['success' => true, 'name' => $newName]);
    exit;
}

// 4. DELETE
if ($action === 'delete') {
    $type = $data['type'] ?? 'file';
    $id = (int)($data['id'] ?? 0);

    if (!$id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid ID.']);
        exit;
    }

    if ($type === 'folder') {
        // Delete all files inside recursively
        $filesInside = $pdo->prepare("
            SELECT f.id as file_id, f.size_bytes, f.google_file_id, f.google_account_id,
                   g.id as account_id, g.account_email, g.client_id, g.client_secret, g.refresh_token, g.access_token, g.token_expires_at
            FROM files f 
            JOIN google_accounts g ON f.google_account_id = g.id 
            WHERE f.folder_id = ? AND f.user_id = ?
        ");
        $filesInside->execute([$id, $userId]);
        $files = $filesInside->fetchAll();

        foreach ($files as $f) {
            $accountData = [
                'id' => $f['account_id'],
                'account_email' => $f['account_email'],
                'client_id' => $f['client_id'],
                'client_secret' => $f['client_secret'],
                'refresh_token' => $f['refresh_token'],
                'access_token' => $f['access_token'],
                'token_expires_at' => $f['token_expires_at'],
            ];
            try {
                GoogleDriveManager::deleteGoogleFile($accountData, $pdo, $f['google_file_id']);
            } catch (Exception $e) {
                // Ignore remote deletion errors during batch delete
            }
            $pdo->prepare("
                UPDATE google_accounts 
                SET used_storage_bytes = CASE 
                    WHEN used_storage_bytes > ? THEN used_storage_bytes - ? 
                    ELSE 0 
                END 
                WHERE id = ?
            ")->execute([$f['size_bytes'], $f['size_bytes'], $f['google_account_id']]);
        }
        $pdo->prepare("DELETE FROM files WHERE folder_id = ? AND user_id = ?")->execute([$id, $userId]);
        $pdo->prepare("DELETE FROM folders WHERE id = ? AND user_id = ?")->execute([$id, $userId]);
        echo json_encode(['success' => true]);
        exit;
    }

    // Delete single file
    $stmt = $pdo->prepare("
        SELECT f.id as file_id, f.user_id, f.size_bytes, f.google_file_id, f.google_account_id, f.is_visibility_blocked,
               g.id as account_id, g.account_email, g.client_id, g.client_secret, g.refresh_token, g.access_token, g.token_expires_at
        FROM files f 
        JOIN google_accounts g ON f.google_account_id = g.id 
        WHERE f.id = ? AND f.user_id = ?
    ");
    $stmt->execute([$id, $userId]);
    $file = $stmt->fetch();

    if (!$file) {
        // If not found in JOIN, clean up if record exists in files
        $pdo->prepare("DELETE FROM files WHERE id = ? AND user_id = ?")->execute([$id, $userId]);
        echo json_encode(['success' => true, 'cleaned' => true]);
        exit;
    }

    if (!empty($file['is_visibility_blocked'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'This file has been quarantined by administrator for review. You cannot delete this file. Only administrator can modify or delete it.']);
        exit;
    }

    $accountData = [
        'id' => $file['account_id'],
        'account_email' => $file['account_email'],
        'client_id' => $file['client_id'],
        'client_secret' => $file['client_secret'],
        'refresh_token' => $file['refresh_token'],
        'access_token' => $file['access_token'],
        'token_expires_at' => $file['token_expires_at'],
    ];

    // Delete in Google Drive (silently handled if already 404 in Drive)
    try {
        GoogleDriveManager::deleteGoogleFile($accountData, $pdo, $file['google_file_id']);
    } catch (Exception $e) {
        error_log("Google delete warning: " . $e->getMessage());
    }

    // Reduce storage counter using universal ANSI SQL
    $pdo->prepare("
        UPDATE google_accounts 
        SET used_storage_bytes = CASE 
            WHEN used_storage_bytes > ? THEN used_storage_bytes - ? 
            ELSE 0 
        END 
        WHERE id = ?
    ")->execute([$file['size_bytes'], $file['size_bytes'], $file['google_account_id']]);

    // Delete in DB
    $pdo->prepare("DELETE FROM files WHERE id = ? AND user_id = ?")->execute([$id, $userId]);

    echo json_encode(['success' => true]);
    exit;
}

// 5. FOLDER TREE (Replica of My Drive for Move modal)
if ($action === 'folder_tree') {
    $stmt = $pdo->prepare("SELECT id, name, parent_id, is_public, visibility, share_token, unlisted_token, created_at FROM folders WHERE user_id = ? ORDER BY name ASC");
    $stmt->execute([$userId]);
    echo json_encode([
        'success' => true,
        'folders' => $stmt->fetchAll(),
    ]);
    exit;
}

// 5b. MOVE FILE OR FOLDER
if ($action === 'move' || $action === 'move_item') {
    $type = ($data['type'] ?? 'file') === 'folder' ? 'folder' : 'file';
    $itemId = (int)($data['id'] ?? $data['file_id'] ?? $data['folder_id'] ?? 0);
    $rawTarget = $data['target_folder_id'] ?? ($data['folder_id'] ?? null);
    $targetFolderId = ($rawTarget !== null && $rawTarget !== '' && (int)$rawTarget > 0) ? (int)$rawTarget : null;

    if ($itemId <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid item ID.']);
        exit;
    }

    if ($targetFolderId !== null) {
        $chkTarget = $pdo->prepare("SELECT id FROM folders WHERE id = ? AND user_id = ?");
        $chkTarget->execute([$targetFolderId, $userId]);
        if (!$chkTarget->fetch()) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Destination folder not found.']);
            exit;
        }
    }

    if ($type === 'folder') {
        $chkFol = $pdo->prepare("SELECT id FROM folders WHERE id = ? AND user_id = ?");
        $chkFol->execute([$itemId, $userId]);
        if (!$chkFol->fetch()) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Folder not found.']);
            exit;
        }
        // Prevent moving a folder into itself or any of its descendants
        $curr = $targetFolderId;
        while ($curr !== null) {
            if ((int)$curr === $itemId) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Cannot move a folder into itself or its subfolder.']);
                exit;
            }
            $pStmt = $pdo->prepare("SELECT parent_id FROM folders WHERE id = ? AND user_id = ?");
            $pStmt->execute([$curr, $userId]);
            $pVal = $pStmt->fetchColumn();
            $curr = ($pVal !== false && $pVal !== null) ? (int)$pVal : null;
        }
        $pdo->prepare("UPDATE folders SET parent_id = ? WHERE id = ? AND user_id = ?")->execute([$targetFolderId, $itemId, $userId]);
        echo json_encode(['success' => true, 'type' => 'folder', 'id' => $itemId, 'target_folder_id' => $targetFolderId]);
        exit;
    }

    $chk = $pdo->prepare("SELECT is_visibility_blocked FROM files WHERE id = ? AND user_id = ?");
    $chk->execute([$itemId, $userId]);
    $blocked = $chk->fetchColumn();
    if ($blocked === false) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }
    if ($blocked) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'This file has been quarantined by administrator. You cannot move it.']);
        exit;
    }

    $stmt = $pdo->prepare("UPDATE files SET folder_id = ? WHERE id = ? AND user_id = ?");
    $stmt->execute([$targetFolderId, $itemId, $userId]);

    echo json_encode(['success' => true, 'type' => 'file', 'id' => $itemId, 'target_folder_id' => $targetFolderId]);
    exit;
}

// 6. COPY / PASTE FILE OR FOLDER
if ($action === 'copy' || $action === 'copy_file' || $action === 'paste_item') {
    $type = ($data['type'] ?? 'file') === 'folder' ? 'folder' : 'file';
    $itemId = (int)($data['id'] ?? $data['file_id'] ?? $data['folder_id'] ?? 0);
    $hasTarget = array_key_exists('target_folder_id', $data);
    $targetFolderId = ($hasTarget && $data['target_folder_id'] !== null && $data['target_folder_id'] !== '' && (int)$data['target_folder_id'] > 0)
        ? (int)$data['target_folder_id']
        : null;

    if ($type === 'folder') {
        $fStmt = $pdo->prepare("SELECT * FROM folders WHERE id = ? AND user_id = ?");
        $fStmt->execute([$itemId, $userId]);
        $srcFolder = $fStmt->fetch();
        if (!$srcFolder) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Folder not found.']);
            exit;
        }
        $destParent = $hasTarget ? $targetFolderId : ($srcFolder['parent_id'] !== null ? (int)$srcFolder['parent_id'] : null);
        // Prevent pasting a folder into itself or its own descendant
        $curr = $destParent;
        while ($curr !== null) {
            if ((int)$curr === $itemId) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Cannot paste a folder inside itself.']);
                exit;
            }
            $pStmt = $pdo->prepare("SELECT parent_id FROM folders WHERE id = ? AND user_id = ?");
            $pStmt->execute([$curr, $userId]);
            $pVal = $pStmt->fetchColumn();
            $curr = ($pVal !== false && $pVal !== null) ? (int)$pVal : null;
        }

        $copyFolderRecursive = function ($srcFolId, $newParentId, $overrideName = null) use (&$copyFolderRecursive, $pdo, $userId) {
            $s = $pdo->prepare("SELECT * FROM folders WHERE id = ? AND user_id = ?");
            $s->execute([$srcFolId, $userId]);
            $fol = $s->fetch();
            if (!$fol) return null;
            $newName = $overrideName ?: $fol['name'];
            $tok = bin2hex(random_bytes(16));
            $unlistedTok = bin2hex(random_bytes(16));
            $pdo->prepare("INSERT INTO folders (user_id, parent_id, name, share_token, unlisted_token, is_public, visibility) VALUES (?, ?, ?, ?, ?, 0, 'private')")
                ->execute([$userId, $newParentId, $newName, $tok, $unlistedTok]);
            $newFolId = (int)$pdo->lastInsertId();

            $filesInFol = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.folder_id = ? AND f.user_id = ? AND (f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)");
            $filesInFol->execute([$srcFolId, $userId]);
            foreach ($filesInFol->fetchAll() as $sf) {
                $newGId = GoogleDriveManager::copyGoogleFile($sf, $pdo, $sf['google_file_id'], $sf['name']);
                if (!$newGId) continue;
                $fTok = 'priv_' . bin2hex(random_bytes(16));
                $fUnl = bin2hex(random_bytes(16));
                $pdo->prepare("INSERT INTO files (user_id, folder_id, google_account_id, google_file_id, name, size_bytes, mime_type, share_token, unlisted_token, is_public, visibility) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'private')")
                    ->execute([$userId, $newFolId, $sf['google_account_id'], $newGId, $sf['name'], $sf['size_bytes'], $sf['mime_type'], $fTok, $fUnl]);
                $pdo->prepare("UPDATE google_accounts SET used_storage_bytes = used_storage_bytes + ? WHERE id = ?")
                    ->execute([$sf['size_bytes'], $sf['google_account_id']]);
            }

            $subFols = $pdo->prepare("SELECT id FROM folders WHERE parent_id = ? AND user_id = ?");
            $subFols->execute([$srcFolId, $userId]);
            foreach ($subFols->fetchAll() as $sub) {
                $copyFolderRecursive((int)$sub['id'], $newFolId, null);
            }
            return $newFolId;
        };

        $copyName = ($destParent === ($srcFolder['parent_id'] !== null ? (int)$srcFolder['parent_id'] : null))
            ? ('Copy of ' . $srcFolder['name'])
            : $srcFolder['name'];
        $newFolderId = $copyFolderRecursive($itemId, $destParent, $copyName);
        echo json_encode(['success' => true, 'type' => 'folder', 'folder' => ['id' => $newFolderId, 'name' => $copyName]]);
        exit;
    }

    $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.user_id = ?");
    $stmt->execute([$itemId, $userId]);
    $file = $stmt->fetch();

    if (!$file) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }

    if (!empty($file['is_visibility_blocked'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'This file has been quarantined by administrator. Duplicating is prohibited.']);
        exit;
    }

    $destFolderId = $hasTarget ? $targetFolderId : ($file['folder_id'] !== null ? (int)$file['folder_id'] : null);
    $sameFolder = ($destFolderId === ($file['folder_id'] !== null ? (int)$file['folder_id'] : null));
    $copyName = $sameFolder ? ('Copy of ' . $file['name']) : $file['name'];
    $newGoogleFileId = GoogleDriveManager::copyGoogleFile($file, $pdo, $file['google_file_id'], $copyName);

    if (!$newGoogleFileId) {
        http_response_code(502);
        echo json_encode(['success' => false, 'error' => 'Failed to duplicate file in Google Drive.']);
        exit;
    }

    $newShareToken = 'priv_' . bin2hex(random_bytes(16));
    $newUnlistedToken = bin2hex(random_bytes(16));
    $ins = $pdo->prepare("
        INSERT INTO files (user_id, folder_id, google_account_id, google_file_id, name, size_bytes, mime_type, share_token, unlisted_token, is_public, visibility)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'private')
    ");
    $ins->execute([
        $userId,
        $destFolderId,
        $file['google_account_id'],
        $newGoogleFileId,
        $copyName,
        $file['size_bytes'],
        $file['mime_type'],
        $newShareToken,
        $newUnlistedToken
    ]);
    $newId = $pdo->lastInsertId();

    // Increment storage counter
    $pdo->prepare("UPDATE google_accounts SET used_storage_bytes = used_storage_bytes + ? WHERE id = ?")
        ->execute([$file['size_bytes'], $file['google_account_id']]);

    echo json_encode([
        'success' => true,
        'type' => 'file',
        'file' => [
            'id' => (int)$newId,
            'name' => $copyName,
            'folder_id' => $destFolderId,
            'size_bytes' => $file['size_bytes'],
            'mime_type' => $file['mime_type'],
            'share_token' => $newShareToken,
        ]
    ]);
    exit;
}

// 7. TOGGLE SHARE (FILES & FOLDERS)
if ($action === 'toggle_share') {
    $type = $data['type'] ?? '';
    $folderId = isset($data['folder_id']) ? (int)$data['folder_id'] : ($type === 'folder' && isset($data['id']) ? (int)$data['id'] : 0);
    $fileId = isset($data['file_id']) ? (int)$data['file_id'] : ($type !== 'folder' && isset($data['id']) ? (int)$data['id'] : 0);
    if (empty($type)) {
        $type = $folderId > 0 ? 'folder' : 'file';
    }
    $isPublic = !empty($data['is_public']) ? 1 : 0;

    if ($type === 'folder' || $folderId > 0) {
        $fId = $folderId > 0 ? $folderId : $fileId;
        $stmt = $pdo->prepare("SELECT * FROM folders WHERE id = ? AND user_id = ?");
        $stmt->execute([$fId, $userId]);
        $folder = $stmt->fetch();

        if (!$folder) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Folder not found.']);
            exit;
        }

        $targetVis = $isPublic ? 'public' : 'private';
        $cascaded = cascadeFolderVisibility($pdo, $fId, $targetVis, false);

        echo json_encode([
            'success' => true,
            'type' => 'folder',
            'is_public' => $isPublic,
            'visibility' => $targetVis,
            'share_token' => $cascaded['share_token'],
            'unlisted_token' => $cascaded['unlisted_token'],
            'affected_folders' => $cascaded['affected_folders'],
            'affected_files' => $cascaded['affected_files'],
        ]);
        exit;
    }

    // Otherwise handle File share
    $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.user_id = ?");
    $stmt->execute([$fileId, $userId]);
    $file = $stmt->fetch();

    if (!$file) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'File not found.']);
        exit;
    }

    if (!empty($file['is_visibility_blocked'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'This file has been quarantined by administrator. Sharing is prohibited.']);
        exit;
    }

    $shareToken = $file['share_token'] ?? '';
    if (empty($shareToken)) {
        $shareToken = bin2hex(random_bytes(16));
    }

    if ($isPublic) {
        GoogleDriveManager::setGoogleFilePublic($file, $pdo, $file['google_file_id'], true);
    }

    $upd = $pdo->prepare("UPDATE files SET is_public = ?, share_token = ? WHERE id = ?");
    $upd->execute([$isPublic, $shareToken, $fileId]);

    echo json_encode([
        'success' => true,
        'type' => 'file',
        'is_public' => $isPublic,
        'share_token' => $shareToken,
    ]);
    exit;
}

// BULK ACTIONS FOR MY DRIVE SELECT MODE: Delete, Visibility (no links), Download URLs
if ($action === 'bulk_delete') {
    $fileIds = array_values(array_unique(array_filter(array_map('intval', $data['file_ids'] ?? []), fn($x) => $x > 0)));
    $folderIds = array_values(array_unique(array_filter(array_map('intval', $data['folder_ids'] ?? []), fn($x) => $x > 0)));
    $deletedFiles = 0;
    $deletedFolders = 0;

    $deleteOneFile = function (int $fid) use ($pdo, $userId, &$deletedFiles) {
        $st = $pdo->prepare("
            SELECT f.id, f.size_bytes, f.google_file_id, f.google_account_id, f.is_visibility_blocked,
                   g.id AS account_id, g.account_email, g.client_id, g.client_secret, g.refresh_token, g.access_token, g.token_expires_at
            FROM files f
            LEFT JOIN google_accounts g ON f.google_account_id = g.id
            WHERE f.id = ? AND f.user_id = ?
        ");
        $st->execute([$fid, $userId]);
        $row = $st->fetch();
        if (!$row || !empty($row['is_visibility_blocked'])) return;
        if (!empty($row['google_file_id']) && !empty($row['account_id'])) {
            try {
                GoogleDriveManager::deleteGoogleFile([
                    'id' => $row['account_id'],
                    'account_email' => $row['account_email'],
                    'client_id' => $row['client_id'],
                    'client_secret' => $row['client_secret'],
                    'refresh_token' => $row['refresh_token'],
                    'access_token' => $row['access_token'],
                    'token_expires_at' => $row['token_expires_at'],
                ], $pdo, $row['google_file_id']);
            } catch (Exception $e) {}
            $pdo->prepare("UPDATE google_accounts SET used_storage_bytes = CASE WHEN used_storage_bytes > ? THEN used_storage_bytes - ? ELSE 0 END WHERE id = ?")
                ->execute([$row['size_bytes'], $row['size_bytes'], $row['google_account_id']]);
        }
        $pdo->prepare("DELETE FROM files WHERE id = ? AND user_id = ?")->execute([$fid, $userId]);
        $deletedFiles++;
    };

    $deleteFolderRec = function (int $folId) use (&$deleteFolderRec, $pdo, $userId, $deleteOneFile, &$deletedFolders) {
        $chk = $pdo->prepare("SELECT id FROM folders WHERE id = ? AND user_id = ?");
        $chk->execute([$folId, $userId]);
        if (!$chk->fetchColumn()) return;
        $fs = $pdo->prepare("SELECT id FROM files WHERE folder_id = ? AND user_id = ?");
        $fs->execute([$folId, $userId]);
        foreach ($fs->fetchAll() as $r) $deleteOneFile((int)$r['id']);
        $ss = $pdo->prepare("SELECT id FROM folders WHERE parent_id = ? AND user_id = ?");
        $ss->execute([$folId, $userId]);
        foreach ($ss->fetchAll() as $sub) $deleteFolderRec((int)$sub['id']);
        $pdo->prepare("DELETE FROM folders WHERE id = ? AND user_id = ?")->execute([$folId, $userId]);
        $deletedFolders++;
    };

    foreach ($fileIds as $fid) $deleteOneFile($fid);
    foreach ($folderIds as $folId) $deleteFolderRec($folId);

    echo json_encode(['success' => true, 'deleted_files' => $deletedFiles, 'deleted_folders' => $deletedFolders]);
    exit;
}

if ($action === 'bulk_visibility') {
    $visibility = trim((string)($data['visibility'] ?? ''));
    if (!in_array($visibility, ['public', 'unlisted', 'private'], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid visibility value.']);
        exit;
    }
    $fileIds = array_values(array_unique(array_filter(array_map('intval', $data['file_ids'] ?? []), fn($x) => $x > 0)));
    $folderIds = array_values(array_unique(array_filter(array_map('intval', $data['folder_ids'] ?? []), fn($x) => $x > 0)));
    $isPublic = $visibility === 'public' ? 1 : 0;
    $updatedFiles = 0;
    $updatedFolders = 0;

    foreach ($fileIds as $fid) {
        $st = $pdo->prepare("
            SELECT f.id, f.share_token, f.unlisted_token, f.google_file_id, f.is_visibility_blocked,
                   g.id AS account_id, g.account_email, g.client_id, g.client_secret, g.refresh_token, g.access_token, g.token_expires_at
            FROM files f
            LEFT JOIN google_accounts g ON f.google_account_id = g.id
            WHERE f.id = ? AND f.user_id = ?
        ");
        $st->execute([$fid, $userId]);
        $row = $st->fetch();
        if (!$row || !empty($row['is_visibility_blocked'])) continue;

        $pubTok = $row['share_token'] ?? '';
        $unlTok = $row['unlisted_token'] ?? null;
        if ($visibility === 'public') {
            if (empty($pubTok) || strpos((string)$pubTok, 'priv_') === 0) $pubTok = bin2hex(random_bytes(16));
            if (!empty($unlTok) && $unlTok === $pubTok) $unlTok = bin2hex(random_bytes(16));
        } elseif ($visibility === 'unlisted') {
            if (empty($pubTok)) $pubTok = 'priv_' . bin2hex(random_bytes(16));
            if (empty($unlTok) || $unlTok === $pubTok) $unlTok = bin2hex(random_bytes(16));
        } else {
            $pubTok = 'priv_' . bin2hex(random_bytes(16));
            $unlTok = null;
        }
        $pdo->prepare("UPDATE files SET is_public = ?, visibility = ?, share_token = ?, unlisted_token = ? WHERE id = ?")
            ->execute([$isPublic, $visibility, $pubTok, $unlTok, $fid]);
        if ($visibility !== 'private' && !empty($row['google_file_id']) && !empty($row['account_id'])) {
            try {
                GoogleDriveManager::setGoogleFilePublic([
                    'id' => $row['account_id'],
                    'account_email' => $row['account_email'],
                    'client_id' => $row['client_id'],
                    'client_secret' => $row['client_secret'],
                    'refresh_token' => $row['refresh_token'],
                    'access_token' => $row['access_token'],
                    'token_expires_at' => $row['token_expires_at'],
                ], $pdo, $row['google_file_id'], true);
            } catch (Exception $e) {}
        }
        $updatedFiles++;
    }

    foreach ($folderIds as $folId) {
        $chk = $pdo->prepare("SELECT id FROM folders WHERE id = ? AND user_id = ?");
        $chk->execute([$folId, $userId]);
        if (!$chk->fetchColumn()) continue;
        $c = cascadeFolderVisibility($pdo, $folId, $visibility, false);
        $updatedFolders += $c['affected_folders'];
        $updatedFiles += $c['affected_files'];
    }

    echo json_encode([
        'success' => true,
        'visibility' => $visibility,
        'updated_folders' => $updatedFolders,
        'updated_files' => $updatedFiles,
    ]);
    exit;
}

if ($action === 'bulk_download_urls') {
    $fileIds = array_values(array_unique(array_filter(array_map('intval', $data['file_ids'] ?? []), fn($x) => $x > 0)));
    $folderIds = array_values(array_unique(array_filter(array_map('intval', $data['folder_ids'] ?? []), fn($x) => $x > 0)));
    $items = [];
    $seen = [];

    $push = function ($row) use (&$items, &$seen, $pdo) {
        $id = (int)$row['id'];
        if (isset($seen[$id])) return;
        $seen[$id] = true;
        $ref = encryptStreamRef($id, $pdo, !empty($row['is_public']));
        $items[] = ['id' => $id, 'name' => $row['name'], 'url' => '/stream.php?ref=' . urlencode($ref) . '&download=1'];
    };

    if (!empty($fileIds)) {
        $ph = implode(',', array_fill(0, count($fileIds), '?'));
        $st = $pdo->prepare("SELECT id, name, is_public FROM files WHERE id IN ({$ph}) AND user_id = ? AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0)");
        $st->execute(array_merge($fileIds, [$userId]));
        foreach ($st->fetchAll() as $r) $push($r);
    }
    $walk = function (int $fid) use (&$walk, $pdo, $userId, $push) {
        $fs = $pdo->prepare("SELECT id, name, is_public FROM files WHERE folder_id = ? AND user_id = ? AND (is_visibility_blocked IS NULL OR is_visibility_blocked = 0) ORDER BY name ASC");
        $fs->execute([$fid, $userId]);
        foreach ($fs->fetchAll() as $r) $push($r);
        $ss = $pdo->prepare("SELECT id FROM folders WHERE parent_id = ? AND user_id = ?");
        $ss->execute([$fid, $userId]);
        foreach ($ss->fetchAll() as $sub) $walk((int)$sub['id']);
    };
    foreach ($folderIds as $fid) {
        $chk = $pdo->prepare("SELECT id FROM folders WHERE id = ? AND user_id = ?");
        $chk->execute([$fid, $userId]);
        if ($chk->fetchColumn()) $walk($fid);
    }
    echo json_encode(['success' => true, 'files' => $items]);
    exit;
}

http_response_code(404);
echo json_encode(['success' => false, 'error' => 'Action not found.']);
