<?php
/**
 * Multi-Item ZIP Downloader for Public Library Select Mode.
 * Packages multiple selected public files and/or recursive public folders into one .zip download.
 */
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/google.php';

$pdo = getDBConnection();
$clientIP = getClientIP();
if (isIPBlocked($clientIP, $pdo)) {
    http_response_code(403);
    die('Access denied.');
}

$parseIds = function ($val): array {
    if (is_array($val)) {
        return array_values(array_unique(array_filter(array_map('intval', $val), fn($x) => $x > 0)));
    }
    $str = trim((string)$val);
    if ($str === '') return [];
    return array_values(array_unique(array_filter(array_map('intval', explode(',', $str)), fn($x) => $x > 0)));
};

$fileIds = $parseIds($_POST['file_ids'] ?? $_GET['file_ids'] ?? '');
$folderIds = $parseIds($_POST['folder_ids'] ?? $_GET['folder_ids'] ?? '');

if (empty($fileIds) && empty($folderIds)) {
    http_response_code(400);
    die('No items selected.');
}

session_write_close();
@set_time_limit(0);
@ini_set('zlib.output_compression', '0');

class MultiZipBuilder {
    private string $tempFile;
    /** @var resource */
    private $fp;
    private array $centralDir = [];
    private int $offset = 0;

    public function __construct() {
        $this->tempFile = tempnam(sys_get_temp_dir(), 'cdmzip_');
        $this->fp = fopen($this->tempFile, 'wb+');
    }

    public function addDirectory(string $path): void {
        $path = trim(str_replace('\\', '/', $path), '/') . '/';
        if ($path === '/') return;
        $this->writeEntry($path, '');
    }

    public function addFileFromBytes(string $path, string $data): void {
        $path = ltrim(str_replace('\\', '/', $path), '/');
        $this->writeEntry($path, $data);
    }

    private function writeEntry(string $name, string $data): void {
        $isDir = substr($name, -1) === '/';
        $uncompressedSize = strlen($data);
        $crc = $isDir ? 0 : crc32($data);
        $compressed = ($isDir || $uncompressedSize === 0 || !function_exists('gzdeflate'))
            ? $data
            : gzdeflate($data, 6);
        $method = ($compressed !== $data && strlen($compressed) < $uncompressedSize) ? 8 : 0;
        if ($method === 0) $compressed = $data;
        $compressedSize = strlen($compressed);
        $nameLen = strlen($name);

        $localHeader = pack('VvvvvvVVVvv', 0x04034b50, 20, 0x0800, $method, 0x0000, 0x5421, $crc, $compressedSize, $uncompressedSize, $nameLen, 0) . $name;
        fwrite($this->fp, $localHeader);
        if ($compressedSize > 0) fwrite($this->fp, $compressed);

        $cdHeader = pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, 0x0800, $method, 0x0000, 0x5421, $crc, $compressedSize, $uncompressedSize, $nameLen, 0, 0, 0, 0, $isDir ? 16 : 32, $this->offset) . $name;
        $this->centralDir[] = $cdHeader;
        $this->offset += strlen($localHeader) + $compressedSize;
    }

    public function outputAndCleanup(string $downloadName): void {
        $cdOffset = $this->offset;
        $cdData = implode('', $this->centralDir);
        fwrite($this->fp, $cdData);
        $count = count($this->centralDir);
        fwrite($this->fp, pack('VvvvvVVv', 0x06054b50, 0, 0, $count, $count, strlen($cdData), $cdOffset, 0));
        fflush($this->fp);
        $totalSize = filesize($this->tempFile);

        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/zip');
        header('Content-Disposition: attachment; filename="' . rawurlencode($downloadName) . '.zip"');
        header('Content-Length: ' . $totalSize);
        header('X-Accel-Buffering: no');

        rewind($this->fp);
        while (!feof($this->fp)) {
            echo fread($this->fp, 65536);
            flush();
        }
        fclose($this->fp);
        @unlink($this->tempFile);
    }
}

function multiFetchDriveBytes(array $fileRow, PDO $pdo): ?string {
    $accessToken = GoogleDriveManager::getValidAccessToken($fileRow, $pdo);
    if (!$accessToken) return null;
    $url = 'https://www.googleapis.com/drive/v3/files/' . rawurlencode($fileRow['google_file_id']) . '?alt=media';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $accessToken],
        CURLOPT_TIMEOUT => 60,
    ]);
    $bytes = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ($code >= 200 && $code < 300 && $bytes !== false) ? $bytes : null;
}

$zip = new MultiZipBuilder();
$usedNames = [];

$uniqueName = function (string $path) use (&$usedNames): string {
    if (!isset($usedNames[$path])) {
        $usedNames[$path] = 1;
        return $path;
    }
    $idx = $usedNames[$path]++;
    $ext = pathinfo($path, PATHINFO_EXTENSION);
    $base = $ext !== '' ? substr($path, 0, -(strlen($ext) + 1)) : $path;
    return $ext !== '' ? "{$base} ({$idx}).{$ext}" : "{$base} ({$idx})";
};

$sessionUserId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : 0;
$isAdmin = isset($_SESSION['user_id']) && (($_SESSION['role'] ?? '') === 'admin');
$scope = trim((string)($_POST['scope'] ?? $_GET['scope'] ?? 'public'));
$allowOwned = ($scope === 'drive' && $sessionUserId > 0);

// Add selected files (public for Public Library; owned/admin when scope=drive)
if (!empty($fileIds)) {
    $placeholders = implode(',', array_fill(0, count($fileIds), '?'));
    if ($allowOwned && $isAdmin) {
        $stmt = $pdo->prepare("SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id WHERE f.id IN ({$placeholders})");
        $stmt->execute($fileIds);
    } elseif ($allowOwned) {
        $stmt = $pdo->prepare("
            SELECT f.*, g.* FROM files f JOIN google_accounts g ON f.google_account_id = g.id
            WHERE f.id IN ({$placeholders}) AND f.user_id = ? AND (f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)
        ");
        $stmt->execute(array_merge($fileIds, [$sessionUserId]));
    } else {
        $stmt = $pdo->prepare("
            SELECT f.*, g.*
            FROM files f
            JOIN google_accounts g ON f.google_account_id = g.id
            WHERE f.id IN ({$placeholders})
              AND f.is_public = 1
              AND (f.visibility IS NULL OR f.visibility = 'public')
              AND (f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)
        ");
        $stmt->execute($fileIds);
    }
    foreach ($stmt->fetchAll() as $row) {
        $bytes = multiFetchDriveBytes($row, $pdo);
        if ($bytes !== null) {
            $safe = preg_replace('/[\\\\\\/]+/', '_', $row['name']) ?: ('file_' . $row['id']);
            $zip->addFileFromBytes($uniqueName($safe), $bytes);
        }
    }
}

// Add selected folders recursively
$walkFolder = function (int $curFolderId, string $relPath) use (&$walkFolder, $pdo, $zip, $uniqueName, $allowOwned, $isAdmin) {
    $zip->addDirectory($relPath);
    $fStmt = $pdo->prepare("
        SELECT f.*, g.*
        FROM files f
        JOIN google_accounts g ON f.google_account_id = g.id
        WHERE f.folder_id = ?
          AND (f.is_visibility_blocked IS NULL OR f.is_visibility_blocked = 0)
        ORDER BY f.name ASC
    ");
    $fStmt->execute([$curFolderId]);
    foreach ($fStmt->fetchAll() as $row) {
        $bytes = multiFetchDriveBytes($row, $pdo);
        if ($bytes !== null) {
            $safe = preg_replace('/[\\\\\\/]+/', '_', $row['name']) ?: ('file_' . $row['id']);
            $zip->addFileFromBytes($uniqueName($relPath . '/' . $safe), $bytes);
        }
    }
    if ($allowOwned || $isAdmin) {
        $subStmt = $pdo->prepare("SELECT id, name FROM folders WHERE parent_id = ? ORDER BY name ASC");
        $subStmt->execute([$curFolderId]);
    } else {
        $subStmt = $pdo->prepare("SELECT id, name FROM folders WHERE parent_id = ? AND (is_public = 1 OR visibility IN ('public', 'unlisted')) ORDER BY name ASC");
        $subStmt->execute([$curFolderId]);
    }
    foreach ($subStmt->fetchAll() as $sub) {
        $safeSub = preg_replace('/[\\\\\\/\\:\\*\\?\\"\\<\\>\\|]+/', '_', $sub['name']) ?: ('folder_' . $sub['id']);
        $walkFolder((int)$sub['id'], $relPath . '/' . $safeSub);
    }
};

foreach ($folderIds as $fid) {
    if ($allowOwned && $isAdmin) {
        $fChk = $pdo->prepare("SELECT id, name FROM folders WHERE id = ? LIMIT 1");
        $fChk->execute([$fid]);
    } elseif ($allowOwned) {
        $fChk = $pdo->prepare("SELECT id, name FROM folders WHERE id = ? AND user_id = ? LIMIT 1");
        $fChk->execute([$fid, $sessionUserId]);
    } else {
        $fChk = $pdo->prepare("SELECT id, name FROM folders WHERE id = ? AND is_public = 1 AND (visibility IS NULL OR visibility = 'public') LIMIT 1");
        $fChk->execute([$fid]);
    }
    $fol = $fChk->fetch();
    if ($fol) {
        $safeRoot = preg_replace('/[\\\\\\/\\:\\*\\?\\"\\<\\>\\|]+/', '_', $fol['name']) ?: ('folder_' . $fol['id']);
        $walkFolder((int)$fol['id'], $uniqueName($safeRoot));
    }
}

$outName = ($allowOwned && count($fileIds) === 1 && empty($folderIds)) ? ('file_' . $fileIds[0]) : 'CloudUpload_Selection';
$zip->outputAndCleanup($outName);
