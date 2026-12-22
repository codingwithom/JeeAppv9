<?php
// Dynamic same-origin CORS: works on ANY domain/subdomain hosting this site
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = strtolower(explode(':', $_SERVER['HTTP_HOST'] ?? '')[0]);
$originHost = $origin ? strtolower(parse_url($origin, PHP_URL_HOST) ?? '') : '';
if ($origin && $originHost && $host && $originHost === $host) {
    header("Access-Control-Allow-Origin: $origin");
    header("Vary: Origin");
}
header("X-Content-Type-Options: nosniff");
header("Referrer-Policy: strict-origin-when-cross-origin");
header("Content-Type: application/json");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$logFile = '.ht_visitor_logs.txt';
$maxLogSize = 2 * 1024 * 1024; // 2 MB cap to prevent disk exhaustion

// Rotate/truncate if log exceeds size cap
if (file_exists($logFile) && filesize($logFile) >= $maxLogSize) {
    @unlink($logFile . '.old');
    @rename($logFile, $logFile . '.old');
}

// Sanitize control characters / CRLF to prevent log injection and cap lengths
$clean = function (string $val, int $maxLen): string {
    $val = preg_replace('/[\x00-\x1F\x7F]+/', ' ', $val) ?? '';
    return substr(trim($val), 0, $maxLen);
};

$ip = $clean($_SERVER['REMOTE_ADDR'] ?? 'Unknown', 64);
$userAgent = $clean($_SERVER['HTTP_USER_AGENT'] ?? 'Unknown', 256);
$timestamp = date("Y-m-d H:i:s");

$logEntry = "Time: $timestamp | IP: $ip | Device: $userAgent\n";
@file_put_contents($logFile, $logEntry, FILE_APPEND | LOCK_EX);

echo json_encode(["status" => "success"]);
?>
