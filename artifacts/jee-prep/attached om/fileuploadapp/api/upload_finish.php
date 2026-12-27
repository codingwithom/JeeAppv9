<?php
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/google.php';

header('Content-Type: application/json');
$pdo = getDBConnection();

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Unauthorized.']);
    exit;
}
$userId = (int)$_SESSION['user_id'];

$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?: $_POST;

$googleAccountId = (int)($data['google_account_id'] ?? 0);
$googleFileId = trim($data['google_file_id'] ?? '');
$name = trim($data['name'] ?? '');
$size = (int)($data['size'] ?? 0);
$mimeType = trim($data['mime_type'] ?? 'application/octet-stream');
$folderId = !empty($data['folder_id']) ? (int)$data['folder_id'] : null;
$shareToken = trim($data['share_token'] ?? '');

if (!$googleAccountId || empty($googleFileId) || empty($name)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Missing upload completion parameters.']);
    exit;
}

if (empty($shareToken)) {
    $shareToken = bin2hex(random_bytes(16));
}

// Respect user's visibility choice (Both: My Drive + Public Library, or My Drive Only)
// Default: read user's saved default_upload_visibility preference ('both' -> 1, 'private' -> 0)
$isFilePublic = 1;
try {
    $prefStmt = $pdo->prepare("SELECT default_upload_visibility FROM users WHERE id = ? LIMIT 1");
    $prefStmt->execute([$userId]);
    $userPref = $prefStmt->fetchColumn() ?: 'both';
    if ($userPref === 'private') {
        $isFilePublic = 0;
    }
} catch (Exception $e) {}

if (array_key_exists('is_public', $data)) {
    $isFilePublic = !empty($data['is_public']) ? 1 : 0;
}

$fileVisibility = $isFilePublic ? 'public' : 'private';
$unlistedToken = null;

// Inherit parent folder visibility when uploading inside a public or unlisted folder
if ($folderId !== null) {
    try {
        $pfStmt = $pdo->prepare("SELECT visibility, is_public FROM folders WHERE id = ? LIMIT 1");
        $pfStmt->execute([$folderId]);
        $pfRow = $pfStmt->fetch();
        if ($pfRow) {
            $pfVis = $pfRow['visibility'] ?? (!empty($pfRow['is_public']) ? 'public' : 'private');
            if ($pfVis === 'public') {
                $isFilePublic = 1;
                $fileVisibility = 'public';
            } elseif ($pfVis === 'unlisted') {
                $isFilePublic = 0;
                $fileVisibility = 'unlisted';
                $unlistedToken = bin2hex(random_bytes(16));
                $shareToken = 'priv_' . bin2hex(random_bytes(16));
            }
        }
    } catch (Exception $e) {}
}

// NO automatic 60-minute auto-delete! Only expire if caller explicitly passes positive expiry_minutes.
$expiryMinutes = isset($data['expiry_minutes']) ? (int)$data['expiry_minutes'] : 0;
$expiresAt = $expiryMinutes > 0 ? date('Y-m-d H:i:s', time() + ($expiryMinutes * 60)) : null;
$md5Checksum = trim($data['md5_checksum'] ?? '') ?: null;

// Idempotency guard: if this google_file_id was already finalized (e.g. retry after network blip),
// return the existing record cleanly instead of throwing a duplicate error!
try {
    $dupStmt = $pdo->prepare("SELECT * FROM files WHERE google_file_id = ? LIMIT 1");
    $dupStmt->execute([$googleFileId]);
    $existing = $dupStmt->fetch();
    if ($existing) {
        $ref = encryptStreamRef((int)$existing['id'], $pdo, !empty($existing['is_public']));
        echo json_encode([
            'success' => true,
            'duplicate' => true,
            'file' => [
                'id' => (int)$existing['id'],
                'ref' => $ref,
                'google_file_id' => $existing['google_file_id'],
                'md5_checksum' => $existing['md5_checksum'] ?? null,
                'user_id' => (int)$existing['user_id'],
                'folder_id' => $existing['folder_id'] !== null ? (int)$existing['folder_id'] : null,
                'name' => $existing['name'],
                'size_bytes' => (int)$existing['size_bytes'],
                'mime_type' => $existing['mime_type'],
                'share_token' => $existing['share_token'],
                'is_public' => (int)$existing['is_public'],
                'expires_at' => $existing['expires_at'] ?? null,
                'stream_url' => '/stream.php?ref=' . urlencode($ref),
                'download_url' => '/stream.php?ref=' . urlencode($ref) . '&download=1',
                'thumb_url' => '/api/thumbs.php?ref=' . urlencode($ref),
                'created_at' => $existing['created_at'],
            ],
        ]);
        exit;
    }
} catch (Exception $e) {}

// Ensure share_token is unique even on retried finishes
try {
    $tokChk = $pdo->prepare("SELECT id FROM files WHERE share_token = ? LIMIT 1");
    $tokChk->execute([$shareToken]);
    if ($tokChk->fetchColumn()) {
        $shareToken = bin2hex(random_bytes(16));
    }
} catch (Exception $e) {}

// 1. Insert file into database
try {
    $stmt = $pdo->prepare("
        INSERT INTO files (user_id, folder_id, google_account_id, google_file_id, name, size_bytes, mime_type, share_token, unlisted_token, is_public, visibility, expires_at, md5_checksum)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    $stmt->execute([
        $userId,
        $folderId,
        $googleAccountId,
        $googleFileId,
        $name,
        $size,
        $mimeType,
        $shareToken,
        $unlistedToken,
        $isFilePublic,
        $fileVisibility,
        $expiresAt,
        $md5Checksum
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database save failed: ' . $e->getMessage()]);
    exit;
}
$fileId = $pdo->lastInsertId();

// 2. Increment used_storage_bytes for this Google storage account
$updateAcc = $pdo->prepare("UPDATE google_accounts SET used_storage_bytes = used_storage_bytes + ? WHERE id = ?");
$updateAcc->execute([$size, $googleAccountId]);

// 3. Unlock Google Edge CDN & Adaptive Video Streaming for instant load
$accStmt = $pdo->prepare("SELECT * FROM google_accounts WHERE id = ?");
$accStmt->execute([$googleAccountId]);
$accRow = $accStmt->fetch();
if ($accRow) {
    try {
        GoogleDriveManager::setGoogleFilePublic($accRow, $pdo, $googleFileId, true);
    } catch (Exception $e) {
        error_log("Failed to set file reader permission: " . $e->getMessage());
    }
}

// 4. If uploaded file is a video, trigger background multi-resolution transcoding (skip if exec() disabled on shared host)
$ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
$videoExts = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'm4v'];
if (function_exists('exec') && (in_array($ext, $videoExts) || strpos($mimeType, 'video/') === 0)) {
    $workerScript = escapeshellarg(__DIR__ . '/../workers/transcode_worker.php');
    @exec("php {$workerScript} " . (int)$fileId . " > /dev/null 2>&1 &");
}

// 5. Automatic Content Analyzer scan (Non-blocking background worker; skip if exec() disabled)
if (function_exists('exec')) {
    try {
        $pythonBin = is_executable('/workspaces/upd/.venv/bin/python') ? '/workspaces/upd/.venv/bin/python' : 'python3';
        $analyzerScript = escapeshellarg(__DIR__ . '/../workers/content_analyzer.py');
        @exec("{$pythonBin} {$analyzerScript} --file-id " . (int)$fileId . " > /dev/null 2>&1 &");
    } catch (Exception $e) {
        error_log("ContentAnalyzer error on upload: " . $e->getMessage());
    }
}

$ref = encryptStreamRef((int)$fileId, $pdo, (bool)$isFilePublic);

echo json_encode([
    'success' => true,
    'file' => [
        'id' => (int)$fileId,
        'ref' => $ref,
        'google_file_id' => $googleFileId,
        'md5_checksum' => $md5Checksum,
        'user_id' => $userId,
        'folder_id' => $folderId,
        'name' => $name,
        'size_bytes' => $size,
        'mime_type' => $mimeType,
        'share_token' => $shareToken,
        'is_public' => $isFilePublic,
        'expires_at' => $expiresAt,
        'stream_url' => '/stream.php?ref=' . urlencode($ref),
        'download_url' => '/stream.php?ref=' . urlencode($ref) . '&download=1',
        'thumb_url' => '/api/thumbs.php?ref=' . urlencode($ref),
        'created_at' => date('Y-m-d H:i:s'),
    ]
]);
