<?php
/**
 * Fast Thumbnail Upload & Cached Serving Pipeline
 * - POST: accepts client-generated lightweight WebP/JPEG thumbnail (~300-512px)
 * - GET:  serves cached thumbnail immediately (ETag / 304 / immutable 7d cache),
 *         or fetches ONLY needed Drive metadata fields (thumbnailLink, md5Checksum)
 *         with rate-limit backoff & caches to disk keyed by driveFileId + md5Checksum.
 */
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/google.php';

$pdo = getDBConnection();
$cacheDir = __DIR__ . '/../cache/thumbs';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0775, true);
}

function safeThumbKey(string $googleFileId, string $md5 = ''): string {
    $raw = $googleFileId . ($md5 ? '_' . $md5 : '');
    return preg_replace('/[^a-zA-Z0-9_\-]/', '_', $raw);
}

function fetchDriveMetaWithRetry(string $googleFileId, string $accessToken): ?array {
    $fields = 'id,name,mimeType,size,thumbnailLink,md5Checksum,modifiedTime';
    $url = 'https://www.googleapis.com/drive/v3/files/' . urlencode($googleFileId) . '?fields=' . urlencode($fields);

    for ($attempt = 0; $attempt < 3; $attempt++) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $accessToken],
            CURLOPT_TIMEOUT => 8,
            CURLOPT_CONNECTTIMEOUT => 5,
        ]);
        $res = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($code === 200 && $res) {
            return json_decode($res, true) ?: null;
        }
        // Exponential backoff on rate-limit (429) or transient 5xx
        if ($code === 429 || $code >= 500) {
            usleep((int)(250000 * pow(2, $attempt)));
            continue;
        }
        break;
    }
    return null;
}

// ── POST: Store client-generated thumbnail during upload ───────────────────
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    if (empty($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Unauthorized']);
        exit;
    }

    $googleFileId = trim($_POST['google_file_id'] ?? '');
    $md5 = trim($_POST['md5_checksum'] ?? '');
    if (empty($googleFileId) || empty($_FILES['thumb']['tmp_name'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Missing google_file_id or thumb file']);
        exit;
    }

    $tmp = $_FILES['thumb']['tmp_name'];
    $size = (int)($_FILES['thumb']['size'] ?? 0);
    if ($size <= 0 || $size > 512 * 1024) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Thumbnail must be between 1 byte and 512 KB']);
        exit;
    }

    $mime = @mime_content_type($tmp) ?: '';
    if (!in_array($mime, ['image/webp', 'image/jpeg', 'image/png'], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid thumbnail mime type']);
        exit;
    }

    $ext = $mime === 'image/jpeg' ? 'jpg' : ($mime === 'image/png' ? 'png' : 'webp');
    $key = safeThumbKey($googleFileId, $md5);
    $dest = $cacheDir . '/' . $key . '.' . $ext;
    @move_uploaded_file($tmp, $dest);

    echo json_encode(['success' => true, 'key' => $key, 'ext' => $ext]);
    exit;
}

// ── GET: Serve cached thumbnail or lazily fetch from Drive thumbnailLink ───
$ref = trim($_GET['ref'] ?? '');
$fileId = isset($_GET['id']) ? (int)$_GET['id'] : 0;
$file = null;

if (!empty($ref)) {
    $decoded = decryptStreamRef($ref, $pdo);
    if (!$decoded) {
        http_response_code(403);
        exit;
    }
    $targetId = $decoded['id'];
    if (isset($_SESSION['user_id'])) {
        $uid = (int)$_SESSION['user_id'];
        $role = $_SESSION['role'] ?? 'user';
        if ($role === 'admin') {
            $st = $pdo->prepare("SELECT f.*, g.access_token, g.refresh_token, g.client_id, g.client_secret, g.token_expires_at, g.id AS ga_id, g.account_email FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ?");
            $st->execute([$targetId]);
        } else {
            $st = $pdo->prepare("SELECT f.*, g.access_token, g.refresh_token, g.client_id, g.client_secret, g.token_expires_at, g.id AS ga_id, g.account_email FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND (f.user_id = ? OR f.is_public = 1)");
            $st->execute([$targetId, $uid]);
        }
        $file = $st->fetch();
    } elseif ($decoded['public_allowed']) {
        $st = $pdo->prepare("SELECT f.*, g.access_token, g.refresh_token, g.client_id, g.client_secret, g.token_expires_at, g.id AS ga_id, g.account_email FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.is_public = 1");
        $st->execute([$targetId]);
        $file = $st->fetch();
    }
} elseif ($fileId > 0 && isset($_SESSION['user_id'])) {
    $uid = (int)$_SESSION['user_id'];
    $role = $_SESSION['role'] ?? 'user';
    if ($role === 'admin') {
        $st = $pdo->prepare("SELECT f.*, g.access_token, g.refresh_token, g.client_id, g.client_secret, g.token_expires_at, g.id AS ga_id, g.account_email FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ?");
        $st->execute([$fileId]);
    } else {
        $st = $pdo->prepare("SELECT f.*, g.access_token, g.refresh_token, g.client_id, g.client_secret, g.token_expires_at, g.id AS ga_id, g.account_email FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.user_id = ?");
        $st->execute([$fileId, $uid]);
    }
    $file = $st->fetch();
}

if (!$file) {
    http_response_code(404);
    exit;
}

session_write_close();

$googleFileId = $file['google_file_id'];
$md5 = $file['md5_checksum'] ?? '';
$key = safeThumbKey($googleFileId, $md5);

// 1. Serve from local disk cache immediately if available!
foreach (['webp' => 'image/webp', 'jpg' => 'image/jpeg', 'png' => 'image/png'] as $ext => $mime) {
    $path = $cacheDir . '/' . $key . '.' . $ext;
    if (is_file($path) && filesize($path) > 0) {
        $etag = '"' . md5_file($path) . '"';
        header('ETag: ' . $etag);
        header('Content-Type: ' . $mime);
        header('Cache-Control: public, max-age=604800, immutable');
        if (isset($_SERVER['HTTP_IF_NONE_MATCH']) && trim($_SERVER['HTTP_IF_NONE_MATCH']) === $etag) {
            http_response_code(304);
            exit;
        }
        readfile($path);
        exit;
    }
}

// 2. Fallback: fetch lightweight thumbnailLink from Google Drive (optimized fields only!)
$accRow = [
    'id' => $file['ga_id'],
    'account_email' => $file['account_email'],
    'access_token' => $file['access_token'],
    'refresh_token' => $file['refresh_token'],
    'client_id' => $file['client_id'],
    'client_secret' => $file['client_secret'],
    'token_expires_at' => $file['token_expires_at'],
];
$accessToken = GoogleDriveManager::getValidAccessToken($accRow, $pdo);
if (!$accessToken) {
    http_response_code(404);
    exit;
}

$meta = fetchDriveMetaWithRetry($googleFileId, $accessToken);
if (!$meta) {
    http_response_code(404);
    exit;
}

// Save md5Checksum into DB if missing so cache keys stay permanently accurate
if (empty($md5) && !empty($meta['md5Checksum'])) {
    $md5 = $meta['md5Checksum'];
    try {
        $pdo->prepare("UPDATE files SET md5_checksum = ? WHERE id = ?")->execute([$md5, (int)$file['id']]);
    } catch (Exception $e) {}
    $key = safeThumbKey($googleFileId, $md5);
}

$thumbLink = $meta['thumbnailLink'] ?? '';
if (empty($thumbLink)) {
    http_response_code(404);
    exit;
}

// Resize thumbnailLink to ~420px wide for ultra-fast transfer
$thumbLink = preg_replace('/=s\d+$/', '=s420', $thumbLink);

$ch = curl_init($thumbLink);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $accessToken],
    CURLOPT_TIMEOUT => 8,
    CURLOPT_CONNECTTIMEOUT => 5,
]);
$bytes = curl_exec($ch);
$httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
$cType = curl_getinfo($ch, CURLINFO_CONTENT_TYPE) ?: 'image/jpeg';
curl_close($ch);

if ($httpCode !== 200 || !$bytes || strlen($bytes) < 64) {
    http_response_code(404);
    exit;
}

$ext = strpos($cType, 'webp') !== false ? 'webp' : (strpos($cType, 'png') !== false ? 'png' : 'jpg');
$dest = $cacheDir . '/' . $key . '.' . $ext;
@file_put_contents($dest, $bytes);

header('Content-Type: ' . $cType);
header('Cache-Control: public, max-age=604800, immutable');
header('ETag: "' . md5($bytes) . '"');
echo $bytes;
exit;
