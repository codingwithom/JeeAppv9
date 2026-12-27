<?php
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/config/google.php';
require_once __DIR__ . '/services/VideoTranscoder.php';

$pdo = getDBConnection();

$clientIP = getClientIP();
if (isIPBlocked($clientIP, $pdo)) {
    http_response_code(403);
    die('Access denied. Your IP has been blocked by administrator.');
}

// Support opaque encrypted hash (?ref=...) as primary secure identifier
$ref = trim($_GET['ref'] ?? '');
$token = trim($_GET['token'] ?? '');
$tempFileId = isset($_GET['temp_file_id']) ? (int)$_GET['temp_file_id'] : 0;
$fileId = isset($_GET['id']) ? (int)$_GET['id'] : 0;
$download = !empty($_GET['download']);
$quality = trim($_GET['quality'] ?? '');

$file = null;

if ($tempFileId > 0 && !empty($token)) {
    // Temporary upload access (requires valid random share token)
    $stmt = $pdo->prepare("
        SELECT tf.*, ga.*, tu.expires_at, tu.share_token
        FROM temp_files tf
        JOIN temp_uploads tu ON tf.temp_upload_id = tu.id
        JOIN google_accounts ga ON tf.google_account_id = ga.id
        WHERE tf.id = ? AND tu.share_token = ?
    ");
    $stmt->execute([$tempFileId, $token]);
    $file = $stmt->fetch();

    if ($file && strtotime($file['expires_at']) <= time()) {
        http_response_code(410);
        die('This temporary link has expired and files have been permanently deleted.');
    }
} elseif (!empty($token)) {
    // Access by public share_token OR distinct unlisted_token
    $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE (f.share_token = ? AND (f.visibility IS NULL OR f.visibility = 'public')) OR (f.unlisted_token = ? AND f.visibility = 'unlisted')");
    $stmt->execute([$token, $token]);
    $file = $stmt->fetch();
} elseif (!empty($ref)) {
    // Access by AES-256-CBC + HMAC encrypted hash (impossible to forge or enumerate IDs)
    $decoded = decryptStreamRef($ref, $pdo);
    if (!$decoded) {
        http_response_code(403);
        die('Invalid or tampered file reference.');
    }
    $refId = $decoded['id'];
    if (isset($_SESSION['user_id'])) {
        $userId = (int)$_SESSION['user_id'];
        $role = $_SESSION['role'] ?? 'user';
        if ($role === 'admin') {
            $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ?");
            $stmt->execute([$refId]);
        } else {
            $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND (f.user_id = ? OR f.is_public = 1)");
            $stmt->execute([$refId, $userId]);
        }
        $file = $stmt->fetch();
    } elseif ($decoded['public_allowed']) {
        $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.is_public = 1");
        $stmt->execute([$refId]);
        $file = $stmt->fetch();
    }
} elseif ($fileId > 0) {
    // Direct sequential ?id= access is BLOCKED for unauthenticated users (prevents ID enumeration!)
    if (!isset($_SESSION['user_id'])) {
        http_response_code(403);
        die('Access denied. Login required or use a valid encrypted share link.');
    }
    $userId = (int)$_SESSION['user_id'];
    $role = $_SESSION['role'] ?? 'user';
    if ($role === 'admin') {
        $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ?");
        $stmt->execute([$fileId]);
    } else {
        // Logged-in non-admin can ONLY access their own files via ?id=; public files use encrypted ?ref=
        $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id = ? AND f.user_id = ?");
        $stmt->execute([$fileId, $userId]);
    }
    $file = $stmt->fetch();
}

if (!$file) {
    http_response_code(404);
    die('File not found or access denied.');
}

// Quarantine / Block Visibility check: Only admin can view quarantined files
if (!empty($file['is_visibility_blocked'])) {
    $isAdmin = isset($_SESSION['user_id']) && ($_SESSION['role'] ?? '') === 'admin';
    if (!$isAdmin) {
        http_response_code(403);
        die('<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;"><h2>Access Denied</h2><p>This file has been quarantined by administrator for policy violation.</p></body></html>');
    }
}

// Release session lock immediately so parallel video range requests & images load simultaneously!
session_write_close();

$mimeType = $file['mime_type'] ?: 'application/octet-stream';
$ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
$videoExts = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'm4v'];
$isVideo = in_array($ext, $videoExts) || strpos($mimeType, 'video/') === 0;
if ($isVideo && $mimeType === 'application/octet-stream') {
    $mimeType = ($ext === 'webm') ? 'video/webm' : 'video/mp4';
}

// Get valid Google access token
$accessToken = GoogleDriveManager::getValidAccessToken($file, $pdo);
if (!$accessToken) {
    http_response_code(502);
    die('Failed to authorize with Google Drive.');
}

$googleFileId = $file['google_file_id'];
$fileName = $file['name'];
$fileSize = (int)$file['size_bytes'];

// High-performance browser caching headers
$etag = '"' . md5($googleFileId . '_' . $fileSize) . '"';
header('ETag: ' . $etag);
header('Cache-Control: private, max-age=604800, stale-while-revalidate=86400');
header('Expires: ' . gmdate('D, d M Y H:i:s \G\M\T', time() + 604800));

if (isset($_SERVER['HTTP_IF_NONE_MATCH']) && trim($_SERVER['HTTP_IF_NONE_MATCH']) === $etag) {
    http_response_code(304);
    exit;
}

// Clear PHP buffers & disable compression for raw byte streaming & instant first-frame video load
@set_time_limit(0);
@ini_set('zlib.output_compression', '0');
while (ob_get_level()) {
    ob_end_clean();
}

header('X-Accel-Buffering: no');
header('Accept-Ranges: bytes');
header('Content-Type: ' . $mimeType);

$disposition = $download ? 'attachment' : 'inline';
header('Content-Disposition: ' . $disposition . '; filename="' . rawurlencode($fileName) . '"');

$rangeHeader = $_SERVER['HTTP_RANGE'] ?? null;
$reqHeaders = [
    'Authorization: Bearer ' . $accessToken,
];
if ($rangeHeader) {
    $reqHeaders[] = 'Range: ' . $rangeHeader;
}

$url = "https://www.googleapis.com/drive/v3/files/{$googleFileId}?alt=media";
$headersSent = false;

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_HTTPHEADER => $reqHeaders,
    CURLOPT_RETURNTRANSFER => false,
    CURLOPT_HEADERFUNCTION => function ($ch, $headerLine) use (&$headersSent) {
        $len = strlen($headerLine);
        $parts = explode(':', $headerLine, 2);
        if (count($parts) === 2) {
            $k = strtolower(trim($parts[0]));
            $v = trim($parts[1]);
            if ($k === 'content-range') {
                http_response_code(206);
                header('Content-Range: ' . $v);
            } elseif ($k === 'content-length') {
                header('Content-Length: ' . $v);
            }
        }
        return $len;
    },
    CURLOPT_WRITEFUNCTION => function ($ch, $chunk) use (&$headersSent) {
        if (connection_aborted()) {
            return 0;
        }
        $headersSent = true;
        echo $chunk;
        flush();
        return strlen($chunk);
    },
    CURLOPT_BUFFERSIZE => 512 * 1024, // 512 KB low-latency buffer for faster video start
    CURLOPT_TCP_NODELAY => 1,
    CURLOPT_TCP_KEEPALIVE => 1,
    CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_2_0,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_LOW_SPEED_LIMIT => 1,
    CURLOPT_LOW_SPEED_TIME => 60,
    CURLOPT_TIMEOUT => 0,
]);

curl_exec($ch);
curl_close($ch);
exit;
