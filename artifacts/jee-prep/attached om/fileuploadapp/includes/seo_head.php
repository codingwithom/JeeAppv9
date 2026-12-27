<?php
/**
 * Shared SEO, Favicon, Open Graph (WhatsApp / Facebook / Telegram / Discord),
 * Twitter Card & Google JSON-LD Structured Data Head Partial.
 *
 * Expected optional variables before require:
 *   $seoTitle       string
 *   $seoDescription string
 *   $seoKeywords    string
 *   $seoImage       string (relative or absolute URL)
 *   $seoRobots      string (default 'index, follow')
 *   $seoType        string (default 'website')
 */
$__seoScheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$__seoHost = $_SERVER['HTTP_HOST'] ?? '127.0.0.1:8000';
$__seoOrigin = $__seoScheme . '://' . $__seoHost;
$__seoPath = strtok($_SERVER['REQUEST_URI'] ?? '/', '?') ?: '/';
$__seoCanonical = $__seoOrigin . $__seoPath;

$__seoTitle = $seoTitle ?? 'CloudUpload — Secure Cloud Storage, Public Library & Instant Sharing';
$__seoDesc = $seoDescription ?? 'Upload, organize, preview, and share files & folders seamlessly with CloudUpload. Fast cloud storage, open Public Library, LocalSend v2 P2P transfer, and ZIP downloads.';
$__seoKeys = $seoKeywords ?? 'CloudUpload, cloud storage, file sharing, public library, LocalSend, secure file upload, download ZIP, media streaming';
$__seoRobots = $seoRobots ?? 'index, follow, max-image-preview:large';
$__seoType = $seoType ?? 'website';
$__seoImgRaw = $seoImage ?? '/assets/img/og-banner.png';
$__seoImg = (strpos($__seoImgRaw, 'http://') === 0 || strpos($__seoImgRaw, 'https://') === 0)
    ? $__seoImgRaw
    : ($__seoOrigin . (strpos($__seoImgRaw, '/') === 0 ? $__seoImgRaw : '/' . $__seoImgRaw));

$__esc = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
?>
  <!-- Branded Favicons (All Pages & Devices) -->
  <link rel="icon" type="image/svg+xml" href="/assets/img/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/img/favicon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/img/favicon-192.png">
  <link rel="shortcut icon" href="/assets/img/favicon-32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/img/apple-touch-icon.png">
  <meta name="theme-color" content="#2563eb">
  <meta name="application-name" content="CloudUpload">

  <!-- Google Search SEO Meta Tags -->
  <meta name="description" content="<?= $__esc($__seoDesc) ?>">
  <meta name="keywords" content="<?= $__esc($__seoKeys) ?>">
  <meta name="robots" content="<?= $__esc($__seoRobots) ?>">
  <meta name="author" content="CloudUpload">
  <link rel="canonical" href="<?= $__esc($__seoCanonical) ?>">

  <!-- Open Graph / WhatsApp / Telegram / Facebook Link Preview -->
  <meta property="og:type" content="<?= $__esc($__seoType) ?>">
  <meta property="og:site_name" content="CloudUpload">
  <meta property="og:title" content="<?= $__esc($__seoTitle) ?>">
  <meta property="og:description" content="<?= $__esc($__seoDesc) ?>">
  <meta property="og:url" content="<?= $__esc($__seoCanonical) ?>">
  <meta property="og:image" content="<?= $__esc($__seoImg) ?>">
  <meta property="og:image:secure_url" content="<?= $__esc($__seoImg) ?>">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="<?= $__esc($__seoTitle) ?>">

  <!-- Twitter / X Large Card Preview -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="<?= $__esc($__seoTitle) ?>">
  <meta name="twitter:description" content="<?= $__esc($__seoDesc) ?>">
  <meta name="twitter:image" content="<?= $__esc($__seoImg) ?>">

<?php if (strpos($__seoRobots, 'noindex') === false): ?>
  <!-- Google Structured Data (JSON-LD) -->
  <script type="application/ld+json">
  <?= json_encode([
      '@context' => 'https://schema.org',
      '@type' => 'WebApplication',
      'name' => 'CloudUpload',
      'url' => $__seoOrigin . '/',
      'applicationCategory' => 'UtilitiesApplication',
      'operatingSystem' => 'Any',
      'description' => $__seoDesc,
      'image' => $__seoImg,
  ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>
  </script>
<?php endif; ?>
