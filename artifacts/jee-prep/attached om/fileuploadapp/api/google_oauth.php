<?php
// ============================================================================
// One-Link Google OAuth 2.0 Gmail Storage Account Connector
//   - GET /api/google_oauth.php?action=url       -> returns copyable sign-in URL
//   - GET /api/google_oauth.php?action=start     -> redirects straight to Google Sign-In
//   - GET /api/google_oauth.php?action=callback  -> handles Google code exchange & saves account
// ============================================================================
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/google.php';

$pdo = getDBConnection();
$action = $_GET['action'] ?? 'url';

$settings = $pdo->query("SELECT key_name, key_value FROM settings")->fetchAll(PDO::FETCH_KEY_PAIR);
$clientId = trim($settings['google_client_id'] ?? getenv('GOOGLE_CLIENT_ID') ?: '');
$clientSecret = trim($settings['google_client_secret'] ?? getenv('GOOGLE_CLIENT_SECRET') ?: '');

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') ? 'https' : 'http';
$host = $_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? 'localhost:8000';
$redirectUri = $scheme . '://' . $host . '/api/google_oauth.php?action=callback';

function oauthPage(string $title, string $message, bool $ok = true): void {
    $color = $ok ? '#38E038' : '#b85c54';
    echo '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">'
       . '<title>' . htmlspecialchars($title) . '</title>'
       . '<link rel="stylesheet" href="/assets/css/stude-theme.css">'
       . '</head><body style="display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;">'
       . '<div class="bg-white" style="max-width:460px;width:100%;padding:32px;border-radius:24px;text-align:center;">'
       . '<div style="width:52px;height:52px;border-radius:16px;margin:0 auto 14px;background:' . $color . ';color:#0C2B0C;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:bold;">' . ($ok ? '✓' : '!') . '</div>'
       . '<h1 style="font-size:20px;font-weight:800;margin:0 0 10px;">' . htmlspecialchars($title) . '</h1>'
       . '<p style="font-size:13px;opacity:0.8;margin:0 0 22px;">' . htmlspecialchars($message) . '</p>'
       . '<a href="/admin/" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#38E038;color:#0C2B0C;font-weight:700;text-decoration:none;font-size:13px;">Back to Admin Panel</a>'
       . '</div></body></html>';
    exit;
}

if ($action === 'url') {
    header('Content-Type: application/json');
    if ($clientId === '' || $clientSecret === '') {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'error' => 'Please save your Master Google Client ID & Client Secret once in Admin Settings first. After that, every Gmail account connects with a single sign-in link!',
            'redirect_uri' => $redirectUri,
        ]);
        exit;
    }

    $params = http_build_query([
        'client_id' => $clientId,
        'redirect_uri' => $redirectUri,
        'response_type' => 'code',
        'scope' => 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
        'access_type' => 'offline',
        'prompt' => 'consent select_account',
    ]);

    echo json_encode([
        'success' => true,
        'auth_url' => 'https://accounts.google.com/o/oauth2/v2/auth?' . $params,
        'redirect_uri' => $redirectUri,
        'share_link' => $scheme . '://' . $host . '/api/google_oauth.php?action=start',
    ]);
    exit;
}

if ($action === 'start') {
    if ($clientId === '' || $clientSecret === '') {
        oauthPage('Setup Needed Once', 'Ask the admin to save the Master Google Client ID and Client Secret once in Admin Panel → Google Accounts. Redirect URI to add in Google Console: ' . $redirectUri, false);
    }
    $params = http_build_query([
        'client_id' => $clientId,
        'redirect_uri' => $redirectUri,
        'response_type' => 'code',
        'scope' => 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
        'access_type' => 'offline',
        'prompt' => 'consent select_account',
    ]);
    header('Location: https://accounts.google.com/o/oauth2/v2/auth?' . $params);
    exit;
}

if ($action === 'callback') {
    if (!empty($_GET['error'])) {
        oauthPage('Google Sign-In Cancelled', 'Error: ' . $_GET['error'], false);
    }
    $code = trim($_GET['code'] ?? '');
    if ($code === '') {
        oauthPage('Missing Auth Code', 'Google did not return an authorization code. Please try the sign-in link again.', false);
    }
    if ($clientId === '' || $clientSecret === '') {
        oauthPage('Master Credentials Missing', 'Please save Client ID and Client Secret in the Admin Panel first.', false);
    }

    // Exchange authorization code for access + refresh tokens
    $ch = curl_init('https://oauth2.googleapis.com/token');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query([
            'code' => $code,
            'client_id' => $clientId,
            'client_secret' => $clientSecret,
            'redirect_uri' => $redirectUri,
            'grant_type' => 'authorization_code',
        ]),
        CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
        CURLOPT_TIMEOUT => 20,
    ]);
    $tokenRes = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $tokenData = json_decode($tokenRes, true) ?: [];

    if ($httpCode !== 200 || empty($tokenData['access_token'])) {
        oauthPage('Connection Failed', 'Google token exchange failed: ' . ($tokenData['error_description'] ?? $tokenRes), false);
    }

    $accessToken = $tokenData['access_token'];
    $refreshToken = $tokenData['refresh_token'] ?? '';
    $expiresAt = time() + (int)($tokenData['expires_in'] ?? 3500) - 60;

    // Detect Gmail email & Drive storage quota
    $ch2 = curl_init('https://www.googleapis.com/drive/v3/about?fields=user,storageQuota');
    curl_setopt_array($ch2, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $accessToken],
        CURLOPT_TIMEOUT => 15,
    ]);
    $aboutRes = curl_exec($ch2);
    curl_close($ch2);
    $about = json_decode($aboutRes, true) ?: [];

    $email = $about['user']['emailAddress'] ?? ('storage_' . time() . '@gmail.com');
    $totalCap = (int)($about['storageQuota']['limit'] ?? (15 * 1024 * 1024 * 1024));
    if ($totalCap <= 0) $totalCap = 15 * 1024 * 1024 * 1024;
    $used = (int)($about['storageQuota']['usage'] ?? 0);
    $allowedLimit = max(0, ($totalCap - $used) - (2 * 1024 * 1024 * 1024));

    $existing = $pdo->prepare("SELECT id, refresh_token, drive_folder_id FROM google_accounts WHERE account_email = ?");
    $existing->execute([$email]);
    $row = $existing->fetch();

    if ($row) {
        $finalRefresh = $refreshToken !== '' ? $refreshToken : $row['refresh_token'];
        $pdo->prepare("UPDATE google_accounts SET client_id=?, client_secret=?, refresh_token=?, access_token=?, token_expires_at=?, total_capacity_bytes=?, initial_used_bytes=?, storage_limit_bytes=?, is_active=1 WHERE id=?")
            ->execute([$clientId, $clientSecret, $finalRefresh, $accessToken, $expiresAt, $totalCap, $used, $allowedLimit, $row['id']]);
        $accId = (int)$row['id'];
        $folderId = $row['drive_folder_id'];
    } else {
        if ($refreshToken === '') {
            oauthPage('Reconnect Required', 'Google did not issue a refresh token. Please remove prior access in Google Account permissions and try the link again.', false);
        }
        $pdo->prepare("INSERT INTO google_accounts (account_email, client_id, client_secret, refresh_token, access_token, token_expires_at, used_storage_bytes, storage_limit_bytes, total_capacity_bytes, initial_used_bytes, is_active) VALUES (?,?,?,?,?,?,0,?,?,?,1)")
            ->execute([$email, $clientId, $clientSecret, $refreshToken, $accessToken, $expiresAt, $allowedLimit, $totalCap, $used]);
        $accId = (int)$pdo->lastInsertId();
        $folderId = null;
    }

    try {
        GoogleDriveManager::getOrCreateCloudDriveFolder([
            'id' => $accId,
            'account_email' => $email,
            'client_id' => $clientId,
            'client_secret' => $clientSecret,
            'refresh_token' => $refreshToken ?: ($row['refresh_token'] ?? ''),
            'access_token' => $accessToken,
            'token_expires_at' => $expiresAt,
            'drive_folder_id' => $folderId,
        ], $pdo);
    } catch (Exception $e) {}

    oauthPage('Gmail Connected!', "Account {$email} is now connected and ready to store CloudUpload files automatically.", true);
}

oauthPage('Invalid Action', 'Unknown OAuth action.', false);
