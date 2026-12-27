<?php
/**
 * Recursive Folder ZIP Downloader
 * Streams any authorized or public/unlisted folder (including nested subfolders and files) as a .zip archive.
 * Uses pure-PHP PKZIP builder so it works even when PHP's ext-zip (ZipArchive) is not installed.
 */
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/google.php';

$pdo = getDBConnection();
$clientIP = getClientIP();
if (isIPBlocked($clientIP, $pdo)) {
    http_response_code(403);
    die('Access denied.');
}

$folderId = isset($_GET['folder_id']) ? (int)$_GET['folder_id'] : 0;
$token = trim($_GET['token'] ?? '');
$folder = null;
$isAuthorizedOwnerOrAdmin = false;

if (!empty($token)) {
    $stmt = $pdo->prepare("
        SELECT * FROM folders
        WHERE (share_token = ? AND (visibility IS NULL OR visibility = 'public') AND is_public = 1)
           OR (unlisted_token = ? AND visibility = 'unlisted')
        LIMIT 1
    ");
    $stmt->execute([$token, $token]);
    $folder = $stmt->fetch();
} elseif ($folderId > 0) {
    $stmt = $pdo->prepare("SELECT * FROM folders WHERE id = ? LIMIT 1");
    $stmt->execute([$folderId]);
    $candidate = $stmt->fetch();
    if ($candidate) {
        $isOwner = isset($_SESSION['user_id']) && ((int)$candidate['user_id'] === (int)$_SESSION['user_id']);
        $isAdmin = isset($_SESSION['user_id']) && (($_SESSION['role'] ?? '') === 'admin');
        $isPublicFolder = !empty($candidate['is_public']) && (($candidate['visibility'] ?? 'public') === 'public');
        if ($isOwner || $isAdmin || $isPublicFolder) {
            $folder = $candidate;
            $isAuthorizedOwnerOrAdmin = ($isOwner || $isAdmin);
        }
    }
}

if (!$folder) {
    http_response_code(404);
    die('Folder not found or access denied.');
}

session_write_close();
@set_time_limit(0);
@ini_set('zlib.output_compression', '0');

/**
 * Minimal pure-PHP PKZIP archive builder (STORE / DEFLATE with CRC32).
 */
class PureZipBuilder {
    private string $tempFile;
    /** @var resource */
    private $fp;
    private array $centralDir = [];
    private int $offset = 0;

    public function __construct() {
        $this->tempFile = tempnam(sys_get_temp_dir(), 'cdzip_');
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
        if ($method === 0) {
            $compressed = $data;
        }
        $compressedSize = strlen($compressed);

        $dosTime = 0x0000;
        $dosDate = 0x5421;
        $nameLen = strlen($name);

        $localHeader = pack(
            'VvvvvvVVVvv',
            0x04034b50,
            20,
            0x0800, // UTF-8 filename flag
            $method,
            $dosTime,
            $dosDate,
            $crc,
            $compressedSize,
            $uncompressedSize,
            $nameLen,
            0
        ) . $name;

        fwrite($this->fp, $localHeader);
        if ($compressedSize > 0) {
            fwrite($this->fp, $compressed);
        }

        $cdHeader = pack(
            'VvvvvvvVVVvvvvvVV',
            0x02014b50,
            20,
            20,
            0x0800,
            $method,
            $dosTime,
            $dosDate,
            $crc,
            $compressedSize,
            $uncompressedSize,
            $nameLen,
            0,
            0,
            0,
            0,
            $isDir ? 16 : 32,
            $this->offset
        ) . $name;

        $this->centralDir[] = $cdHeader;
        $this->offset += strlen($localHeader) + $compressedSize;
    }

    public function outputAndCleanup(string $downloadName): void {
        $cdOffset = $this->offset;
        $cdData = implode('', $this->centralDir);
        fwrite($this->fp, $cdData);
        $count = count($this->centralDir);
        $eocd = pack(
            'VvvvvVVv',
            0x06054b50,
            0,
            0,
            $count,
            $count,
            strlen($cdData),
            $cdOffset,
            0
        );
        fwrite($this->fp, $eocd);
        fflush($this->fp);
        $totalSize = filesize($this->tempFile);

        while (ob_get_level()) {
            ob_end_clean();
        }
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

function fetchDriveBytes(array $fileRow, PDO $pdo): ?string {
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

$zip = new PureZipBuilder();
$rootName = preg_replace('/[\\\\\\/\\:\\*\\?\\"\\<\\>\\|]+/', '_', $folder['name']) ?: 'folder';

$walkFolder = function (int $curFolderId, string $relPath) use (&$walkFolder, $pdo, $zip, $isAuthorizedOwnerOrAdmin) {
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
    foreach ($fStmt->fetchAll() as $fileRow) {
        $bytes = fetchDriveBytes($fileRow, $pdo);
        if ($bytes !== null) {
            $safeName = preg_replace('/[\\\\\\/]+/', '_', $fileRow['name']);
            $zip->addFileFromBytes($relPath . '/' . $safeName, $bytes);
        }
    }

    if ($isAuthorizedOwnerOrAdmin) {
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

$walkFolder((int)$folder['id'], $rootName);
$zip->outputAndCleanup($rootName);
