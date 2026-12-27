<?php
// ============================================================================
// LocalSend Protocol v2 Compatible REST API
// Based on https://github.com/localsend/protocol & localsend/localsend
// Supports:
//   - GET  /api/localsend/v2/info
//   - POST /api/localsend/v2/register
//   - GET  /api/localsend/v2/peers
//   - POST /api/localsend/v2/prepare-upload   (?pin=...)
//   - POST /api/localsend/v2/upload           (?sessionId=...&fileId=...&token=...)
//   - GET  /api/localsend/v2/download         (?sessionId=...&fileId=...&token=...)
//   - POST /api/localsend/v2/cancel           (?sessionId=...)
//   - POST /api/localsend/v2/prepare-download (Share via Link / Download Mode)
//   - GET  /api/localsend/v2/pending          (?fingerprint=...)
//   - POST /api/localsend/v2/respond          (accept / decline)
//   - GET  /api/localsend/v2/session          (?sessionId=...)
//   - POST /api/localsend/v2/text             (send text / clipboard snippet)
// ============================================================================

@ini_set('memory_limit', '1024M');
@set_time_limit(0);

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, HEAD');
header('Access-Control-Allow-Headers: Content-Type, Authorization, Range, X-Requested-With');
header('Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges, Content-Disposition');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

$baseDir = __DIR__ . '/../cache/localsend';
$filesDir = $baseDir . '/files';
$avatarsDir = $baseDir . '/avatars';
if (!is_dir($filesDir)) {
    @mkdir($filesDir, 0777, true);
}
if (!is_dir($avatarsDir)) {
    @mkdir($avatarsDir, 0777, true);
}

$peersFile = $baseDir . '/peers.json';
$sessionsFile = $baseDir . '/sessions.json';

function lsReadJson(string $path): array {
    if (!file_exists($path)) return [];
    $fp = @fopen($path, 'r');
    if (!$fp) return [];
    flock($fp, LOCK_SH);
    $raw = stream_get_contents($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function lsWriteJson(string $path, array $data): void {
    $fp = @fopen($path, 'c+');
    if (!$fp) return;
    flock($fp, LOCK_EX);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
    flock($fp, LOCK_UN);
    fclose($fp);
}

function lsJson(array $payload, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

function lsClientIp(): string {
    return $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
}

function lsRemoveDir(string $dir): void {
    if (!is_dir($dir)) return;
    foreach (scandir($dir) as $item) {
        if ($item === '.' || $item === '..') continue;
        $p = $dir . '/' . $item;
        is_dir($p) ? lsRemoveDir($p) : @unlink($p);
    }
    @rmdir($dir);
}

// Resolve endpoint name from either rewrite param or REQUEST_URI
$endpoint = strtolower(trim($_GET['endpoint'] ?? ''));
if ($endpoint === '') {
    $uriPath = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '';
    if (preg_match('#/api/localsend/v2/([a-z0-9\-]+)#i', $uriPath, $m)) {
        $endpoint = strtolower($m[1]);
    }
}

$rawBody = file_get_contents('php://input');
$body = json_decode($rawBody, true);
if (!is_array($body)) $body = $_POST ?: [];

$now = time();

// Cleanup expired sessions (> 30 minutes old) occasionally
if (mt_rand(1, 15) === 1) {
    $sessions = lsReadJson($sessionsFile);
    $changed = false;
    foreach ($sessions as $sid => $s) {
        if ($now - ($s['createdAt'] ?? 0) > 1800) {
            lsRemoveDir($filesDir . '/' . $sid);
            unset($sessions[$sid]);
            $changed = true;
        }
    }
    if ($changed) lsWriteJson($sessionsFile, $sessions);
}

// ── 1. GET /api/localsend/v2/info ──────────────────────────────────────────
if ($endpoint === 'info') {
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    lsJson([
        'alias' => 'CloudUpload LocalSend Hub',
        'version' => '2.0',
        'deviceModel' => 'Web Hub (PHP)',
        'deviceType' => 'headless',
        'fingerprint' => hash('sha256', ($_SERVER['HTTP_HOST'] ?? 'localhost') . '_clouddrive_ls'),
        'port' => (int)($_SERVER['SERVER_PORT'] ?? 8000),
        'protocol' => $isHttps ? 'https' : 'http',
        'download' => true,
        'hasWebInterface' => true,
    ]);
}

// ── 2. POST /api/localsend/v2/register ─────────────────────────────────────
if ($endpoint === 'register') {
    $fingerprint = trim($body['fingerprint'] ?? '');
    if ($fingerprint === '') {
        lsJson(['message' => 'Missing fingerprint'], 400);
    }

    $peers = lsReadJson($peersFile);
    $prevAvatar = $peers[$fingerprint]['avatarUrl'] ?? '';
    $avatarUrl = trim($body['avatarUrl'] ?? $prevAvatar);
    $entry = [
        'alias' => trim($body['alias'] ?? 'Unnamed Device'),
        'version' => trim($body['version'] ?? '2.0'),
        'deviceModel' => trim($body['deviceModel'] ?? 'Browser'),
        'deviceType' => trim($body['deviceType'] ?? 'web'),
        'fingerprint' => $fingerprint,
        'avatarUrl' => $avatarUrl,
        'port' => (int)($body['port'] ?? ($_SERVER['SERVER_PORT'] ?? 8000)),
        'protocol' => trim($body['protocol'] ?? 'http'),
        'download' => !empty($body['download']),
        'quickSave' => !empty($body['quickSave']),
        'pinRequired' => !empty($body['pinHash']),
        'pinHash' => trim($body['pinHash'] ?? ''),
        'ip' => lsClientIp(),
        'lastSeen' => $now,
    ];
    $peers[$fingerprint] = $entry;

    // Prune peers silent > 30s
    $active = [];
    foreach ($peers as $fp => $p) {
        if ($now - ($p['lastSeen'] ?? 0) <= 30) {
            $active[$fp] = $p;
        }
    }
    lsWriteJson($peersFile, $active);

    lsJson([
        'alias' => 'CloudUpload LocalSend Hub',
        'version' => '2.0',
        'deviceModel' => 'Web Hub (PHP)',
        'deviceType' => 'headless',
        'fingerprint' => $fingerprint,
        'download' => true,
        'peersCount' => count($active),
    ]);
}

// ── 3. GET /api/localsend/v2/peers ─────────────────────────────────────────
if ($endpoint === 'peers') {
    $exclude = trim($_GET['exclude'] ?? '');
    $peers = lsReadJson($peersFile);
    $list = [];
    $active = [];
    foreach ($peers as $fp => $p) {
        if ($now - ($p['lastSeen'] ?? 0) <= 30) {
            $active[$fp] = $p;
            if ($fp !== $exclude) {
                $safe = $p;
                unset($safe['pinHash']);
                $list[] = $safe;
            }
        }
    }
    if (count($active) !== count($peers)) {
        lsWriteJson($peersFile, $active);
    }
    lsJson(['peers' => $list]);
}

// ── 4. POST /api/localsend/v2/prepare-upload ───────────────────────────────
if ($endpoint === 'prepare-upload') {
    $info = $body['info'] ?? [];
    $files = $body['files'] ?? [];
    $targetFingerprint = trim($_GET['target'] ?? $body['target'] ?? '');
    $pin = trim($_GET['pin'] ?? $body['pin'] ?? '');
    $mode = trim($body['mode'] ?? 'peer'); // 'peer' | 'link' | 'text'

    if (empty($files) || !is_array($files)) {
        lsJson(['message' => 'No files provided'], 400);
    }

    // Verify PIN if target requires one
    if ($targetFingerprint !== '') {
        $peers = lsReadJson($peersFile);
        $target = $peers[$targetFingerprint] ?? null;
        if ($target && !empty($target['pinHash'])) {
            if ($pin === '' || hash('sha256', $pin) !== $target['pinHash']) {
                lsJson(['message' => 'Invalid PIN'], 401);
            }
        }
    }

    $sessionId = bin2hex(random_bytes(8));
    $tokens = [];
    $metaFiles = [];

    foreach ($files as $fileId => $meta) {
        $cleanId = preg_replace('/[^a-zA-Z0-9_\-]/', '_', (string)$fileId);
        $tok = bin2hex(random_bytes(12));
        $tokens[$cleanId] = $tok;
        $metaFiles[$cleanId] = [
            'id' => $cleanId,
            'fileName' => (string)($meta['fileName'] ?? 'file.bin'),
            'size' => (int)($meta['size'] ?? 0),
            'fileType' => (string)($meta['fileType'] ?? 'application/octet-stream'),
            'sha256' => $meta['sha256'] ?? null,
            'preview' => $meta['preview'] ?? null,
            'token' => $tok,
            'uploaded' => false,
            'receivedBytes' => 0,
        ];
    }

    // Auto-approve if link mode or target has quickSave enabled
    $autoAccept = ($mode === 'link' || $mode === 'text');
    if (!$autoAccept && $targetFingerprint !== '') {
        $peers = $peers ?? lsReadJson($peersFile);
        if (!empty($peers[$targetFingerprint]['quickSave'])) {
            $autoAccept = true;
        }
    }

    $sessions = lsReadJson($sessionsFile);
    $sessions[$sessionId] = [
        'sessionId' => $sessionId,
        'mode' => $mode,
        'status' => $autoAccept ? 'accepted' : 'pending',
        'sender' => [
            'alias' => (string)($info['alias'] ?? 'Unknown Sender'),
            'deviceModel' => (string)($info['deviceModel'] ?? 'Browser'),
            'deviceType' => (string)($info['deviceType'] ?? 'web'),
            'fingerprint' => (string)($info['fingerprint'] ?? ''),
        ],
        'target' => $targetFingerprint,
        'files' => $metaFiles,
        'createdAt' => $now,
        'updatedAt' => $now,
    ];
    lsWriteJson($sessionsFile, $sessions);

    lsJson([
        'sessionId' => $sessionId,
        'status' => $sessions[$sessionId]['status'],
        'files' => $tokens,
    ]);
}

// ── 5. GET /api/localsend/v2/pending ───────────────────────────────────────
if ($endpoint === 'pending') {
    $fp = trim($_GET['fingerprint'] ?? '');
    if ($fp === '') lsJson(['sessions' => []]);

    $sessions = lsReadJson($sessionsFile);
    $out = [];
    foreach ($sessions as $s) {
        if (($s['target'] ?? '') === $fp && in_array($s['status'] ?? '', ['pending', 'accepted', 'completed'], true)) {
            if ($now - ($s['updatedAt'] ?? 0) <= 300) {
                $out[] = $s;
            }
        }
    }
    usort($out, fn($a, $b) => ($b['createdAt'] ?? 0) <=> ($a['createdAt'] ?? 0));
    lsJson(['sessions' => $out]);
}

// ── 6. POST /api/localsend/v2/respond ──────────────────────────────────────
if ($endpoint === 'respond') {
    $sessionId = trim($body['sessionId'] ?? '');
    $decision = trim($body['decision'] ?? ''); // 'accept' | 'decline'
    $sessions = lsReadJson($sessionsFile);
    if (!isset($sessions[$sessionId])) {
        lsJson(['message' => 'Session not found'], 404);
    }
    if ($decision === 'accept') {
        $sessions[$sessionId]['status'] = 'accepted';
    } elseif ($decision === 'decline') {
        $sessions[$sessionId]['status'] = 'declined';
        lsRemoveDir($filesDir . '/' . $sessionId);
    } else {
        lsJson(['message' => 'Invalid decision'], 400);
    }
    $sessions[$sessionId]['updatedAt'] = $now;
    lsWriteJson($sessionsFile, $sessions);
    lsJson(['success' => true, 'status' => $sessions[$sessionId]['status']]);
}

// ── 7. GET /api/localsend/v2/session ───────────────────────────────────────
if ($endpoint === 'session') {
    $sessionId = trim($_GET['sessionId'] ?? '');
    $sessions = lsReadJson($sessionsFile);
    if (!isset($sessions[$sessionId])) {
        lsJson(['message' => 'Session not found'], 404);
    }
    lsJson(['success' => true, 'session' => $sessions[$sessionId]]);
}

// ── 8. POST /api/localsend/v2/upload ───────────────────────────────────────
if ($endpoint === 'upload') {
    $sessionId = preg_replace('/[^a-zA-Z0-9_\-]/', '', trim($_GET['sessionId'] ?? ''));
    $fileId = preg_replace('/[^a-zA-Z0-9_\-]/', '_', trim($_GET['fileId'] ?? ''));
    $token = trim($_GET['token'] ?? '');

    $sessions = lsReadJson($sessionsFile);
    if (!isset($sessions[$sessionId]) || !isset($sessions[$sessionId]['files'][$fileId])) {
        lsJson(['message' => 'Invalid sessionId or fileId'], 404);
    }
    $session = &$sessions[$sessionId];
    $fileMeta = &$session['files'][$fileId];

    if ($token === '' || !hash_equals($fileMeta['token'], $token)) {
        lsJson(['message' => 'Invalid token'], 403);
    }
    if (($session['status'] ?? '') === 'declined' || ($session['status'] ?? '') === 'cancelled') {
        lsJson(['message' => 'Transfer cancelled'], 409);
    }

    $destDir = $filesDir . '/' . $sessionId;
    if (!is_dir($destDir)) @mkdir($destDir, 0777, true);
    $destPath = $destDir . '/' . $fileId;

    // Stream raw request body straight to disk in C at full network/disk speed
    $in = fopen('php://input', 'rb');
    $out = fopen($destPath, 'wb');
    if (!$in || !$out) {
        lsJson(['message' => 'Failed to write file'], 500);
    }
    $bytes = (int)stream_copy_to_stream($in, $out);
    fclose($in);
    fclose($out);

    // Optional SHA-256 verification per LocalSend v2 spec
    if (!empty($fileMeta['sha256'])) {
        $actualHash = hash_file('sha256', $destPath);
        if (!hash_equals(strtolower($fileMeta['sha256']), strtolower($actualHash))) {
            @unlink($destPath);
            lsJson(['message' => 'Checksum mismatch'], 422);
        }
    }

    $fileMeta['uploaded'] = true;
    $fileMeta['receivedBytes'] = $bytes;
    $fileMeta['size'] = $fileMeta['size'] ?: $bytes;

    // Check if all files in session completed
    $allDone = true;
    foreach ($session['files'] as $f) {
        if (empty($f['uploaded'])) { $allDone = false; break; }
    }
    $session['status'] = $allDone ? 'completed' : 'accepted';
    $session['updatedAt'] = $now;
    lsWriteJson($sessionsFile, $sessions);

    lsJson(['success' => true, 'bytes' => $bytes, 'status' => $session['status']]);
}

// ── 9. GET /api/localsend/v2/download ──────────────────────────────────────
if ($endpoint === 'download') {
    $sessionId = preg_replace('/[^a-zA-Z0-9_\-]/', '', trim($_GET['sessionId'] ?? ''));
    $fileId = preg_replace('/[^a-zA-Z0-9_\-]/', '_', trim($_GET['fileId'] ?? ''));
    $token = trim($_GET['token'] ?? '');

    $sessions = lsReadJson($sessionsFile);
    if (!isset($sessions[$sessionId]) || !isset($sessions[$sessionId]['files'][$fileId])) {
        lsJson(['message' => 'File not found'], 404);
    }
    $fileMeta = $sessions[$sessionId]['files'][$fileId];
    if ($token !== '' && !hash_equals($fileMeta['token'], $token)) {
        lsJson(['message' => 'Invalid token'], 403);
    }

    $filePath = $filesDir . '/' . $sessionId . '/' . $fileId;
    if (!file_exists($filePath)) {
        lsJson(['message' => 'File payload not uploaded yet'], 404);
    }

    $fileSize = filesize($filePath);
    $mime = $fileMeta['fileType'] ?: 'application/octet-stream';
    $name = $fileMeta['fileName'] ?: 'download.bin';

    @ini_set('zlib.output_compression', '0');
    while (ob_get_level()) ob_end_clean();

    header('X-Accel-Buffering: no');
    header('Accept-Ranges: bytes');
    header('Content-Type: ' . $mime);
    header('Content-Disposition: attachment; filename="' . rawurlencode($name) . '"');

    $start = 0;
    $end = $fileSize - 1;
    if (!empty($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d+)-(\d*)/', $_SERVER['HTTP_RANGE'], $m)) {
        $start = (int)$m[1];
        if ($m[2] !== '') $end = min($end, (int)$m[2]);
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$fileSize");
    }
    header('Content-Length: ' . ($end - $start + 1));

    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;

    $fp = fopen($filePath, 'rb');
    fseek($fp, $start);
    stream_copy_to_stream($fp, fopen('php://output', 'wb'), $end - $start + 1);
    fclose($fp);
    exit;
}

// ── 10. POST /api/localsend/v2/cancel ──────────────────────────────────────
if ($endpoint === 'cancel') {
    $sessionId = preg_replace('/[^a-zA-Z0-9_\-]/', '', trim($_GET['sessionId'] ?? $body['sessionId'] ?? ''));
    $sessions = lsReadJson($sessionsFile);
    if (isset($sessions[$sessionId])) {
        $sessions[$sessionId]['status'] = 'cancelled';
        $sessions[$sessionId]['updatedAt'] = $now;
        lsWriteJson($sessionsFile, $sessions);
        lsRemoveDir($filesDir . '/' . $sessionId);
    }
    lsJson(['success' => true]);
}

// ── 10b. POST /api/localsend/v2/upload-avatar & GET /api/localsend/v2/avatar ─
if ($endpoint === 'upload-avatar') {
    $fp = preg_replace('/[^a-zA-Z0-9_\-]/', '', trim($body['fingerprint'] ?? $_POST['fingerprint'] ?? ''));
    if ($fp === '') lsJson(['message' => 'Missing fingerprint'], 400);

    $remove = !empty($body['remove']) || !empty($_POST['remove']);
    $avatarUrl = '';
    foreach (glob($avatarsDir . '/' . $fp . '.*') ?: [] as $oldFile) {
        @unlink($oldFile);
    }

    if (!$remove) {
        $dataUrl = trim($body['dataUrl'] ?? '');
        if ($dataUrl !== '' && preg_match('#^data:image/(png|jpe?g|webp|gif);base64,(.+)$#i', $dataUrl, $m)) {
            $ext = strtolower($m[1]) === 'jpeg' ? 'jpg' : strtolower($m[1]);
            $bytes = base64_decode($m[2], true);
            if ($bytes === false || strlen($bytes) > 2 * 1024 * 1024) {
                lsJson(['message' => 'Invalid or oversized avatar image (max 2MB).'], 400);
            }
            file_put_contents($avatarsDir . '/' . $fp . '.' . $ext, $bytes);
            $avatarUrl = '/api/localsend/v2/avatar?fp=' . urlencode($fp) . '&v=' . $now;
        } elseif (!empty($_FILES['avatar']['tmp_name'])) {
            $info = @getimagesize($_FILES['avatar']['tmp_name']);
            if (!$info || $_FILES['avatar']['size'] > 2 * 1024 * 1024) {
                lsJson(['message' => 'Invalid or oversized avatar image (max 2MB).'], 400);
            }
            $extMap = [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_WEBP => 'webp', IMAGETYPE_GIF => 'gif'];
            $ext = $extMap[$info[2]] ?? null;
            if (!$ext) lsJson(['message' => 'Unsupported image type.'], 400);
            move_uploaded_file($_FILES['avatar']['tmp_name'], $avatarsDir . '/' . $fp . '.' . $ext);
            $avatarUrl = '/api/localsend/v2/avatar?fp=' . urlencode($fp) . '&v=' . $now;
        } else {
            lsJson(['message' => 'No image provided.'], 400);
        }
    }

    $peers = lsReadJson($peersFile);
    if (isset($peers[$fp])) {
        $peers[$fp]['avatarUrl'] = $avatarUrl;
        lsWriteJson($peersFile, $peers);
    }
    lsJson(['success' => true, 'avatarUrl' => $avatarUrl]);
}

if ($endpoint === 'avatar') {
    $fp = preg_replace('/[^a-zA-Z0-9_\-]/', '', trim($_GET['fp'] ?? ''));
    $matches = $fp !== '' ? (glob($avatarsDir . '/' . $fp . '.*') ?: []) : [];
    if (empty($matches)) {
        http_response_code(404);
        exit;
    }
    $path = $matches[0];
    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    $mimeMap = ['png' => 'image/png', 'jpg' => 'image/jpeg', 'webp' => 'image/webp', 'gif' => 'image/gif'];
    header('Content-Type: ' . ($mimeMap[$ext] ?? 'image/png'));
    header('Cache-Control: public, max-age=3600');
    readfile($path);
    exit;
}

// ── 11. Ephemeral Chat: auto-pruned, cleared on demand or when users leave ─
$chatFile = $baseDir . '/messages.json';
$pruneChat = function (array $msgs) use ($now): array {
    // Never keep chat forever: automatically drop anything older than 10 minutes
    return array_values(array_filter($msgs, fn($m) => ($now - (int)($m['ts'] ?? 0)) <= 600));
};

if ($endpoint === 'chat-send') {
    $senderFp = trim($body['senderFp'] ?? '');
    $senderAlias = trim($body['senderAlias'] ?? 'Guest');
    $senderAvatar = trim($body['senderAvatar'] ?? '');
    $targetFp = trim($body['targetFp'] ?? 'global');
    $text = trim($body['text'] ?? '');
    if ($text === '') lsJson(['message' => 'Empty message'], 400);
    if (mb_strlen($text) > 4000) $text = mb_substr($text, 0, 4000);

    $msgs = $pruneChat(lsReadJson($chatFile));
    $msg = [
        'id' => bin2hex(random_bytes(6)),
        'senderFp' => $senderFp,
        'senderAlias' => $senderAlias,
        'senderAvatar' => $senderAvatar,
        'targetFp' => $targetFp !== '' ? $targetFp : 'global',
        'text' => $text,
        'ts' => $now,
        'time' => date('H:i', $now),
    ];
    $msgs[] = $msg;
    if (count($msgs) > 200) {
        $msgs = array_slice($msgs, -200);
    }
    lsWriteJson($chatFile, $msgs);
    lsJson(['success' => true, 'message' => $msg]);
}

// ── 12. GET /api/localsend/v2/chat-list ────────────────────────────────────
if ($endpoint === 'chat-list') {
    $me = trim($_GET['me'] ?? '');
    $peer = trim($_GET['peer'] ?? 'global');
    $rawMsgs = lsReadJson($chatFile);
    $msgs = $pruneChat($rawMsgs);
    if (count($msgs) !== count($rawMsgs)) {
        lsWriteJson($chatFile, $msgs);
    }
    $peers = lsReadJson($peersFile);
    $out = [];
    foreach ($msgs as $m) {
        $t = $m['targetFp'] ?? 'global';
        $s = $m['senderFp'] ?? '';
        if (empty($m['senderAvatar']) && !empty($peers[$s]['avatarUrl'])) {
            $m['senderAvatar'] = $peers[$s]['avatarUrl'];
        }
        if ($peer === 'global') {
            if ($t === 'global') $out[] = $m;
        } else {
            if (($s === $me && $t === $peer) || ($s === $peer && $t === $me)) {
                $out[] = $m;
            }
        }
    }
    lsJson(['messages' => array_slice($out, -150)]);
}

// ── 13. POST /api/localsend/v2/chat-clear (wipe active conversation) ───────
if ($endpoint === 'chat-clear') {
    $me = trim($body['me'] ?? '');
    $peer = trim($body['peer'] ?? 'global');
    $msgs = lsReadJson($chatFile);
    $kept = [];
    foreach ($msgs as $m) {
        $t = $m['targetFp'] ?? 'global';
        $s = $m['senderFp'] ?? '';
        if ($peer === 'global') {
            if ($t !== 'global') $kept[] = $m;
        } else {
            $inPair = (($s === $me && $t === $peer) || ($s === $peer && $t === $me));
            if (!$inPair) $kept[] = $m;
        }
    }
    lsWriteJson($chatFile, $kept);
    lsJson(['success' => true, 'remaining' => count($kept)]);
}

// ── 14. POST /api/localsend/v2/chat-leave (auto-delete when leaving chat) ──
if ($endpoint === 'chat-leave') {
    $rawBeacon = file_get_contents('php://input');
    $bData = json_decode($rawBeacon, true) ?: $body;
    $me = trim($bData['me'] ?? $_GET['me'] ?? '');
    $msgs = lsReadJson($chatFile);
    $peers = lsReadJson($peersFile);
    if ($me !== '') unset($peers[$me]);
    lsWriteJson($peersFile, $peers);

    $activePeers = array_filter($peers, fn($p) => ($now - (int)($p['lastSeen'] ?? 0)) <= 30);
    if (empty($activePeers)) {
        // Nobody left in chat -> wipe ALL messages permanently
        lsWriteJson($chatFile, []);
    } elseif ($me !== '') {
        // Remove all direct chats involving the departing user
        $kept = array_values(array_filter($msgs, function ($m) use ($me) {
            $t = $m['targetFp'] ?? 'global';
            $s = $m['senderFp'] ?? '';
            if ($t === 'global') return $s !== $me;
            return ($s !== $me && $t !== $me);
        }));
        lsWriteJson($chatFile, $kept);
    }
    lsJson(['success' => true]);
}

lsJson(['message' => 'Unknown LocalSend v2 endpoint: ' . $endpoint], 404);
