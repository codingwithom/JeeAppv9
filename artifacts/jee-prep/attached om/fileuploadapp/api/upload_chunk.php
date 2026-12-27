<?php
// CORS & Preflight Headers
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Content-Range, X-Upload-Url, Authorization");
header("Access-Control-Expose-Headers: Range, Content-Range, Content-Length");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// Release session lock immediately so parallel multi-stream chunk uploads never block
@set_time_limit(0);
@ini_set('display_errors', '0');
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

header('Content-Type: application/json; charset=utf-8');

$allHeaders = function_exists('getallheaders') ? getallheaders() : [];

$uploadUrl = $_GET['upload_url']
    ?? ($_SERVER['HTTP_X_UPLOAD_URL'] ?? ($allHeaders['X-Upload-Url'] ?? ($allHeaders['x-upload-url'] ?? '')));

$contentRange = $_SERVER['HTTP_CONTENT_RANGE']
    ?? ($_SERVER['CONTENT_RANGE']
    ?? ($_SERVER['HTTP_X_CONTENT_RANGE']
    ?? ($allHeaders['Content-Range']
    ?? ($allHeaders['content-range']
    ?? ($allHeaders['X-Content-Range']
    ?? ($allHeaders['x-content-range']
    ?? ($_GET['range'] ?? '')))))));

if (empty($uploadUrl) || empty($contentRange)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Missing upload parameters.']);
    exit;
}

// Security: strictly verify destination is Google Drive API
if (strpos($uploadUrl, 'https://www.googleapis.com/upload/drive/v3/') !== 0) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Unauthorized upload destination.']);
    exit;
}

// Read raw chunk stream
$chunkData = file_get_contents('php://input');
$chunkLength = strlen($chunkData);

$resHeaders = [];
$ch = curl_init($uploadUrl);
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => 'PUT',
    CURLOPT_POSTFIELDS => $chunkData,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HEADERFUNCTION => function ($c, $h) use (&$resHeaders) {
        $len = strlen($h);
        $parts = explode(':', $h, 2);
        if (count($parts) === 2) {
            $resHeaders[strtolower(trim($parts[0]))] = trim($parts[1]);
        }
        return $len;
    },
    CURLOPT_HTTPHEADER => [
        'Content-Range: ' . $contentRange,
        'Content-Length: ' . $chunkLength,
    ],
    CURLOPT_BUFFERSIZE => 1024 * 1024,
    CURLOPT_TCP_NODELAY => 1,
    CURLOPT_TCP_KEEPALIVE => 1,
    CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_2_0,
    CURLOPT_CONNECTTIMEOUT => 15,
    CURLOPT_TIMEOUT => 180,
]);

$response = curl_exec($ch);
$curlErr = curl_error($ch);
$httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if (isset($resHeaders['range'])) {
    header('Range: ' . $resHeaders['range']);
}

// Handle cURL network failure with ALWAYS valid JSON (never empty body!)
if ($response === false || $httpCode === 0) {
    http_response_code(502);
    echo json_encode([
        'success' => false,
        'error' => $curlErr ?: 'Upstream upload connection interrupted.',
        'retryable' => true,
    ]);
    exit;
}

// Google Drive returns 308 Resume Incomplete with an EMPTY body for intermediate chunks.
// ALWAYS return valid JSON so frontend JSON.parse() never throws "Unexpected end of JSON input"!
if ($httpCode === 308) {
    http_response_code(308);
    echo json_encode([
        'success' => true,
        'incomplete' => true,
        'range' => $resHeaders['range'] ?? null,
    ]);
    exit;
}

$trimmed = trim((string)$response);
if ($trimmed === '') {
    http_response_code($httpCode ?: 200);
    echo json_encode([
        'success' => ($httpCode >= 200 && $httpCode < 300),
        'status' => $httpCode,
        'range' => $resHeaders['range'] ?? null,
    ]);
    exit;
}

// Ensure valid JSON response
json_decode($trimmed);
if (json_last_error() !== JSON_ERROR_NONE) {
    http_response_code($httpCode ?: 502);
    echo json_encode([
        'success' => false,
        'status' => $httpCode,
        'error' => substr(strip_tags($trimmed), 0, 240),
        'retryable' => ($httpCode >= 500 || $httpCode === 429),
    ]);
    exit;
}

http_response_code($httpCode ?: 200);
echo $trimmed;
exit;
