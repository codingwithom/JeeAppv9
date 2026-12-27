<?php
// ========================================================
// Database Configuration (InfinityFree MySQL / Local)
// ========================================================

// Set your InfinityFree MySQL database details here:
define('DB_HOST', getenv('DB_HOST') ?: 'sql200.infinityfree.com');
define('DB_PORT', getenv('DB_PORT') ?: '3306');
define('DB_NAME', getenv('DB_NAME') ?: 'if0_37976074_fileupload');
define('DB_USER', getenv('DB_USER') ?: 'if0_37976074');
define('DB_PASS', getenv('DB_PASS') ?: 'fACI2gSxa2zDmYT');

// SQLite local fallback support if MySQL is firewalled from outside
define('USE_SQLITE_FALLBACK', true);

// Auto-migrate InfinityFree MySQL / MariaDB schema safely (idempotent, works on all MySQL versions)
function ensureMySQLMigrations(PDO $pdo): void {
    static $done = false;
    if ($done) return;
    $done = true;

    $addCol = static function (string $table, string $col, string $def) use ($pdo): void {
        try {
            $chk = $pdo->query("SHOW COLUMNS FROM `{$table}` LIKE " . $pdo->quote($col));
            if (!$chk || !$chk->fetch()) {
                $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$col}` {$def}");
            }
        } catch (Exception $e) {}
    };

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `blocked_ips` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `ip_address` VARCHAR(45) NOT NULL UNIQUE,
            `reason` VARCHAR(255) DEFAULT '',
            `blocked_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `live_visitors` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `session_id` VARCHAR(64) NOT NULL UNIQUE,
            `user_id` INT NULL,
            `username` VARCHAR(100) DEFAULT 'Guest',
            `ip_address` VARCHAR(45) NOT NULL,
            `device_type` VARCHAR(20) DEFAULT 'Desktop',
            `os_name` VARCHAR(50) DEFAULT 'Unknown',
            `browser_name` VARCHAR(50) DEFAULT 'Unknown',
            `current_page` VARCHAR(150) DEFAULT 'Home',
            `last_active_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `login_ip_logs` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `user_id` INT NULL,
            `username` VARCHAR(100) DEFAULT 'Guest',
            `email` VARCHAR(150) DEFAULT '',
            `role` VARCHAR(20) DEFAULT 'user',
            `ip_address` VARCHAR(45) NOT NULL,
            `device_type` VARCHAR(20) DEFAULT 'Desktop',
            `os_name` VARCHAR(50) DEFAULT 'Unknown',
            `browser_name` VARCHAR(50) DEFAULT 'Unknown',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Exception $e) {}

    // users table columns
    $addCol('users', 'is_blocked', 'TINYINT(1) DEFAULT 0');
    $addCol('users', 'storage_limit_bytes', 'BIGINT DEFAULT NULL');
    $addCol('users', 'registration_ip', 'VARCHAR(45) NULL');
    $addCol('users', 'last_login_ip', 'VARCHAR(45) NULL');
    $addCol('users', 'remember_token', 'VARCHAR(64) NULL');
    $addCol('users', 'default_upload_visibility', "VARCHAR(20) DEFAULT 'both'");

    // folders table columns
    $addCol('folders', 'visibility', "VARCHAR(20) DEFAULT 'private'");
    $addCol('folders', 'unlisted_token', 'VARCHAR(64) NULL');
    try {
        $pdo->exec("ALTER TABLE `folders` MODIFY COLUMN `share_token` VARCHAR(64) NULL");
    } catch (Exception $e) {}

    // files table columns
    $addCol('files', 'video_height', 'INT NULL');
    $addCol('files', 'content_tag', "VARCHAR(50) DEFAULT 'unclassified'");
    $addCol('files', 'content_confidence', 'INT DEFAULT 0');
    $addCol('files', 'content_details', 'TEXT NULL');
    $addCol('files', 'is_visibility_blocked', 'TINYINT(1) DEFAULT 0');
    $addCol('files', 'blocked_reason', 'VARCHAR(255) NULL');
    $addCol('files', 'blocked_at', 'TIMESTAMP NULL');
    $addCol('files', 'expires_at', 'TIMESTAMP NULL');
    $addCol('files', 'md5_checksum', 'VARCHAR(64) NULL');
    $addCol('files', 'visibility', "VARCHAR(20) DEFAULT 'public'");
    $addCol('files', 'unlisted_token', 'VARCHAR(64) NULL');
}

function getDBConnection(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    // Connect to InfinityFree MySQL
    try {
        $dsn = "mysql:host=" . DB_HOST . ";port=" . DB_PORT . ";dbname=" . DB_NAME . ";charset=utf8mb4";
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 3,
        ]);
        ensureMySQLMigrations($pdo);
        initAppSession($pdo);
        return $pdo;
    } catch (PDOException $e) {
        if (!USE_SQLITE_FALLBACK) {
            http_response_code(500);
            echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
            exit;
        }
    }

    // Local SQLite fallback (so local testing and development work out of the box)
    $sqliteFile = __DIR__ . '/../database.sqlite';
    $initSchema = !file_exists($sqliteFile);
    $pdo = new PDO("sqlite:" . $sqliteFile);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    try {
        $pdo->exec("PRAGMA journal_mode = WAL;");
        $pdo->exec("PRAGMA busy_timeout = 5000;");
    } catch (Exception $e) {}

    if ($initSchema) {
        $schemaPath = file_exists(__DIR__ . '/../schema.sql') ? __DIR__ . '/../schema.sql' : __DIR__ . '/../infydb.sql';
        $schema = file_get_contents($schemaPath);
        // Clean MySQL-specific syntax for SQLite
        $schema = preg_replace('/^SET\s+[^;]+;\s*$/mi', '', $schema);
        $schema = preg_replace('/,\s*INDEX\s*\([^)]+\)/i', '', $schema);
        $schema = preg_replace('/ENGINE=InnoDB.*?;\s*/i', ";\n", $schema);
        $schema = preg_replace('/INT AUTO_INCREMENT PRIMARY KEY/i', 'INTEGER PRIMARY KEY AUTOINCREMENT', $schema);
        $schema = preg_replace('/ENUM\([^)]+\)/i', 'VARCHAR(20)', $schema);
        $schema = preg_replace('/INSERT IGNORE INTO/i', 'INSERT OR IGNORE INTO', $schema);
        $pdo->exec($schema);
    }

    // Auto-ensure migrations exist for backward compatibility
    static $migrated = false;
    if (!$migrated) {
        $migrated = true;
        try {
            $pdo->exec("CREATE TABLE IF NOT EXISTS blocked_ips (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ip_address VARCHAR(45) NOT NULL UNIQUE,
                reason VARCHAR(255) DEFAULT '',
                blocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )");

            $pdo->exec("CREATE TABLE IF NOT EXISTS live_visitors (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id VARCHAR(64) NOT NULL UNIQUE,
                user_id INT NULL,
                username VARCHAR(100) DEFAULT 'Guest',
                ip_address VARCHAR(45) NOT NULL,
                device_type VARCHAR(20) DEFAULT 'Desktop',
                os_name VARCHAR(50) DEFAULT 'Unknown',
                browser_name VARCHAR(50) DEFAULT 'Unknown',
                current_page VARCHAR(150) DEFAULT 'Home',
                last_active_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )");

            // Check users and files columns
            $isSqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
            if ($isSqlite) {
                $colsU = $pdo->query("PRAGMA table_info(users)")->fetchAll(PDO::FETCH_COLUMN, 1);
                if (!in_array('is_blocked', $colsU)) $pdo->exec("ALTER TABLE users ADD COLUMN is_blocked INTEGER DEFAULT 0");
                if (!in_array('storage_limit_bytes', $colsU)) $pdo->exec("ALTER TABLE users ADD COLUMN storage_limit_bytes BIGINT DEFAULT NULL");
                if (!in_array('registration_ip', $colsU)) $pdo->exec("ALTER TABLE users ADD COLUMN registration_ip VARCHAR(45) DEFAULT NULL");
                if (!in_array('last_login_ip', $colsU)) $pdo->exec("ALTER TABLE users ADD COLUMN last_login_ip VARCHAR(45) DEFAULT NULL");
                if (!in_array('remember_token', $colsU)) $pdo->exec("ALTER TABLE users ADD COLUMN remember_token VARCHAR(64) DEFAULT NULL");
                if (!in_array('default_upload_visibility', $colsU)) $pdo->exec("ALTER TABLE users ADD COLUMN default_upload_visibility VARCHAR(20) DEFAULT 'both'");

                $colsF = $pdo->query("PRAGMA table_info(files)")->fetchAll(PDO::FETCH_COLUMN, 1);
                if (!in_array('content_tag', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN content_tag VARCHAR(50) DEFAULT 'unclassified'");
                if (!in_array('content_confidence', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN content_confidence INT DEFAULT 0");
                if (!in_array('content_details', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN content_details TEXT NULL");
                if (!in_array('is_visibility_blocked', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN is_visibility_blocked TINYINT(1) DEFAULT 0");
                if (!in_array('blocked_reason', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN blocked_reason VARCHAR(255) NULL");
                if (!in_array('blocked_at', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN blocked_at TIMESTAMP NULL");
                if (!in_array('expires_at', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN expires_at TIMESTAMP NULL");
                if (!in_array('md5_checksum', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN md5_checksum VARCHAR(64) NULL");
                if (!in_array('visibility', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN visibility VARCHAR(20) DEFAULT 'public'");
                if (!in_array('unlisted_token', $colsF)) $pdo->exec("ALTER TABLE files ADD COLUMN unlisted_token VARCHAR(64) NULL");

                $colsFol = $pdo->query("PRAGMA table_info(folders)")->fetchAll(PDO::FETCH_COLUMN, 1);
                if (!in_array('visibility', $colsFol)) $pdo->exec("ALTER TABLE folders ADD COLUMN visibility VARCHAR(20) DEFAULT 'private'");
                if (!in_array('unlisted_token', $colsFol)) $pdo->exec("ALTER TABLE folders ADD COLUMN unlisted_token VARCHAR(64) NULL");

                $pdo->exec("CREATE TABLE IF NOT EXISTS login_ip_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INT NULL,
                    username VARCHAR(100) DEFAULT '',
                    email VARCHAR(150) DEFAULT '',
                    role VARCHAR(20) DEFAULT 'user',
                    ip_address VARCHAR(45) NOT NULL,
                    user_agent VARCHAR(255) DEFAULT '',
                    logged_in_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )");
            } else {
                // MySQL migrations
                try { $pdo->exec("ALTER TABLE users ADD COLUMN remember_token VARCHAR(64) NULL"); } catch (Exception $e) {}
                try { $pdo->exec("ALTER TABLE files ADD COLUMN expires_at DATETIME NULL"); } catch (Exception $e) {}
                try {
                    $pdo->exec("CREATE TABLE IF NOT EXISTS login_ip_logs (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        user_id INT NULL,
                        username VARCHAR(100) DEFAULT '',
                        email VARCHAR(150) DEFAULT '',
                        role VARCHAR(20) DEFAULT 'user',
                        ip_address VARCHAR(45) NOT NULL,
                        user_agent VARCHAR(255) DEFAULT '',
                        logged_in_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        INDEX (ip_address),
                        INDEX (logged_in_at)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
                } catch (Exception $e) {}
            }
        } catch (Exception $e) {
            // Ignore if columns already exist or on restricted permission
        }
    }

    initAppSession($pdo);
    return $pdo;
}

function initAppSession(?PDO $pdo = null): void {
    if (session_status() === PHP_SESSION_NONE) {
        $lifetime = 365 * 86400; // 1 year persistent session
        ini_set('session.cookie_lifetime', (string)$lifetime);
        ini_set('session.gc_maxlifetime', (string)$lifetime);
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
        session_set_cookie_params([
            'lifetime' => $lifetime,
            'path' => '/',
            'domain' => '',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        @session_start();
    }

    // Auto-restore session from persistent token if session expired or browser refreshed
    if (empty($_SESSION['user_id']) && $pdo !== null) {
        $token = $_COOKIE['clouddrive_remember'] ?? '';
        if (empty($token) && !empty($_SERVER['HTTP_AUTHORIZATION'])) {
            if (preg_match('/Bearer\s+(\S+)/i', $_SERVER['HTTP_AUTHORIZATION'], $m)) {
                $token = $m[1];
            }
        }
        if (empty($token) && !empty($_SERVER['HTTP_X_AUTH_TOKEN'])) {
            $token = trim($_SERVER['HTTP_X_AUTH_TOKEN']);
        }
        if (empty($token) && !empty($_GET['auth_token'])) {
            $token = trim($_GET['auth_token']);
        }

        if (!empty($token) && strlen($token) >= 32) {
            try {
                $stmt = $pdo->prepare("SELECT id, username, email, role, is_blocked, storage_limit_bytes FROM users WHERE remember_token = ?");
                $stmt->execute([$token]);
                $u = $stmt->fetch(PDO::FETCH_ASSOC);
                if ($u && empty($u['is_blocked'])) {
                    $_SESSION['user_id'] = (int)$u['id'];
                    $_SESSION['username'] = $u['username'];
                    $_SESSION['email'] = $u['email'];
                    $_SESSION['role'] = $u['role'];
                }
            } catch (Exception $e) {}
        }
    }
}

function getClientIP(): string {
    $headers = [
        'HTTP_CF_CONNECTING_IP',
        'HTTP_X_FORWARDED_FOR',
        'HTTP_X_REAL_IP',
        'HTTP_CLIENT_IP',
        'REMOTE_ADDR'
    ];
    foreach ($headers as $header) {
        if (!empty($_SERVER[$header])) {
            $ip = trim(explode(',', $_SERVER[$header])[0]);
            if (filter_var($ip, FILTER_VALIDATE_IP)) {
                return $ip;
            }
        }
    }
    return $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
}

function isIPBlocked(string $ip, PDO $pdo): bool {
    if ($ip === '127.0.0.1' || $ip === '::1' || $ip === 'localhost') {
        return false;
    }
    try {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM blocked_ips WHERE ip_address = ?");
        $stmt->execute([$ip]);
        return (int)$stmt->fetchColumn() > 0;
    } catch (Exception $e) {
        return false;
    }
}

function parseUserAgent(?string $ua = null): array {
    $ua = $ua ?: ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $device = 'Desktop';
    $os = 'Unknown OS';
    $browser = 'Unknown Browser';

    if (empty($ua)) {
        return ['device' => 'Desktop', 'os' => 'Unknown', 'browser' => 'Unknown'];
    }

    // Device Detection
    if (preg_match('/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i', $ua)) {
        $device = 'Tablet';
    } elseif (preg_match('/(mobile|iphone|ipod|blackberry|opera mini|iemobile|wpdesktop)/i', $ua)) {
        $device = 'Mobile';
    } else {
        $device = 'Desktop';
    }

    // OS Detection
    if (preg_match('/windows nt 10/i', $ua)) $os = 'Windows 10/11';
    elseif (preg_match('/windows nt 6\.3/i', $ua)) $os = 'Windows 8.1';
    elseif (preg_match('/windows nt 6\.2/i', $ua)) $os = 'Windows 8';
    elseif (preg_match('/windows nt 6\.1/i', $ua)) $os = 'Windows 7';
    elseif (preg_match('/windows/i', $ua)) $os = 'Windows';
    elseif (preg_match('/android/i', $ua)) $os = 'Android';
    elseif (preg_match('/iphone|ipad|ipod/i', $ua)) $os = 'iOS';
    elseif (preg_match('/macintosh|mac os x/i', $ua)) $os = 'macOS';
    elseif (preg_match('/linux/i', $ua)) $os = 'Linux';

    // Browser Detection
    if (preg_match('/edg/i', $ua)) $browser = 'Edge';
    elseif (preg_match('/chrome|crios/i', $ua)) $browser = 'Chrome';
    elseif (preg_match('/firefox|fxios/i', $ua)) $browser = 'Firefox';
    elseif (preg_match('/safari/i', $ua)) $browser = 'Safari';
    elseif (preg_match('/opera|opr/i', $ua)) $browser = 'Opera';
    elseif (preg_match('/msie|trident/i', $ua)) $browser = 'Internet Explorer';

    return ['device' => $device, 'os' => $os, 'browser' => $browser];
}

function trackLiveVisitor(PDO $pdo, string $page = 'Home'): void {
    try {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }
        $sessId = session_id();
        if (empty($sessId)) {
            $sessId = md5(getClientIP() . ($_SERVER['HTTP_USER_AGENT'] ?? ''));
        }

        $userId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
        $username = isset($_SESSION['username']) ? $_SESSION['username'] : 'Guest Visitor';
        $ip = getClientIP();
        $uaInfo = parseUserAgent();

        $stmt = $pdo->prepare("
            INSERT INTO live_visitors (session_id, user_id, username, ip_address, device_type, os_name, browser_name, current_page, last_active_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(session_id) DO UPDATE SET
                user_id = excluded.user_id,
                username = excluded.username,
                ip_address = excluded.ip_address,
                device_type = excluded.device_type,
                os_name = excluded.os_name,
                browser_name = excluded.browser_name,
                current_page = excluded.current_page,
                last_active_at = CURRENT_TIMESTAMP
        ");
        $stmt->execute([
            $sessId,
            $userId,
            $username,
            $ip,
            $uaInfo['device'],
            $uaInfo['os'],
            $uaInfo['browser'],
            $page
        ]);

        // Occasional cleanup of stale visitors (older than 15 minutes)
        if (mt_rand(1, 20) === 1) {
            $pdo->exec("DELETE FROM live_visitors WHERE last_active_at < datetime('now', '-15 minutes')");
        }
    } catch (Exception $e) {
        // Silently skip tracking errors so main execution never breaks
    }
}

// Record every user login IP for the Admin Unique Login IPs tracker
function recordLoginIP(PDO $pdo, int $userId, string $username, string $email, string $role, string $ip): void {
    try {
        $ua = substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 250);
        $stmt = $pdo->prepare("INSERT INTO login_ip_logs (user_id, username, email, role, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?)");
        $stmt->execute([$userId, $username, $email, $role, $ip, $ua]);
    } catch (Exception $e) {
        // Never block login if logging fails
    }
}

// Strict server-side admin verification (only omkumar.working@gmail.com with role='admin')
define('ADMIN_ALLOWED_EMAIL', 'omkumar.working@gmail.com');

function getAuthorizedAdmin(PDO $pdo): ?array {
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $uid = (int)$_SESSION['user_id'];
    if ($uid <= 0) {
        return null;
    }
    try {
        $stmt = $pdo->prepare("SELECT id, username, email, role, is_blocked FROM users WHERE id = ? LIMIT 1");
        $stmt->execute([$uid]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) return null;
        if (!empty($row['is_blocked'])) return null;
        if (($row['role'] ?? '') !== 'admin') return null;
        if (strtolower(trim($row['email'] ?? '')) !== strtolower(ADMIN_ALLOWED_EMAIL)) return null;
        return $row;
    } catch (Exception $e) {
        return null;
    }
}

// Auto-initialize persistent 1-year session settings on include
initAppSession();

// ========================================================
// Encrypted Stream URL Reference Helpers (AES-256-CBC + HMAC-SHA256)
// Prevents anyone from guessing/changing ?id=3 in stream URLs.
// ========================================================
function getStreamSecretKey(PDO $pdo): string {
    static $cachedKey = null;
    if ($cachedKey !== null) return $cachedKey;

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS app_secrets (
            secret_key VARCHAR(64) PRIMARY KEY,
            secret_value VARCHAR(128) NOT NULL
        )");
        $stmt = $pdo->prepare("SELECT secret_value FROM app_secrets WHERE secret_key = 'stream_hmac_key' LIMIT 1");
        $stmt->execute();
        $val = $stmt->fetchColumn();
        if (is_string($val) && strlen($val) >= 32) {
            $cachedKey = $val;
            return $cachedKey;
        }
        $generated = bin2hex(random_bytes(32));
        $ins = $pdo->prepare("INSERT OR IGNORE INTO app_secrets (secret_key, secret_value) VALUES ('stream_hmac_key', ?)");
        try {
            $ins->execute([$generated]);
        } catch (Exception $e) {
            $ins2 = $pdo->prepare("INSERT IGNORE INTO app_secrets (secret_key, secret_value) VALUES ('stream_hmac_key', ?)");
            $ins2->execute([$generated]);
        }
        $stmt->execute();
        $val = $stmt->fetchColumn();
        $cachedKey = (is_string($val) && strlen($val) >= 32) ? $val : $generated;
        return $cachedKey;
    } catch (Exception $e) {
        $cachedKey = hash('sha256', DB_PASS . '|stude_clouddrive_stream_v1|' . __FILE__);
        return $cachedKey;
    }
}

function base64UrlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string {
    $pad = strlen($data) % 4;
    if ($pad) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/')) ?: '';
}

/** Generate an opaque, tamper-proof encrypted reference hash for a file ID */
function encryptStreamRef(int $fileId, PDO $pdo, bool $publicAllowed = false): string {
    $keyBin = hash('sha256', getStreamSecretKey($pdo), true);
    $iv = random_bytes(12); // compact IV prefix
    $ivFull = str_pad($iv, 16, "\0");
    $payload = json_encode(['i' => $fileId, 'p' => $publicAllowed ? 1 : 0, 'n' => bin2hex(random_bytes(4))]);
    $cipher = openssl_encrypt($payload, 'AES-256-CBC', $keyBin, OPENSSL_RAW_DATA, $ivFull);
    $body = $iv . $cipher;
    $sig = hash_hmac('sha256', $body, $keyBin, true);
    return base64UrlEncode(substr($sig, 0, 12) . $body);
}

/** Verify & decrypt an encrypted stream reference hash. Returns null if invalid or tampered. */
function decryptStreamRef(string $ref, PDO $pdo): ?array {
    if (empty($ref) || strlen($ref) < 28) return null;
    $raw = base64UrlDecode($ref);
    if (strlen($raw) < 28) return null;

    $keyBin = hash('sha256', getStreamSecretKey($pdo), true);
    $sig = substr($raw, 0, 12);
    $body = substr($raw, 12);
    $expected = substr(hash_hmac('sha256', $body, $keyBin, true), 0, 12);
    if (!hash_equals($expected, $sig)) return null;

    $iv = substr($body, 0, 12);
    $cipher = substr($body, 12);
    $ivFull = str_pad($iv, 16, "\0");
    $plain = openssl_decrypt($cipher, 'AES-256-CBC', $keyBin, OPENSSL_RAW_DATA, $ivFull);
    if ($plain === false) return null;

    $data = json_decode($plain, true);
    if (!is_array($data) || empty($data['i'])) return null;
    return [
        'id' => (int)$data['i'],
        'public_allowed' => !empty($data['p']),
    ];
}

