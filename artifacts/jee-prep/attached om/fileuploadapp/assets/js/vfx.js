/* ============================================================================
   CloudDrive — Dark Mode Toggle & PWA Service Worker Registration
   Loaded on every page via /assets/js/vfx.js
   ============================================================================ */
(function () {
  // 1. Apply saved theme immediately to prevent flash
  const saved = localStorage.getItem('cd_theme');
  if (saved === 'dark') {
    document.documentElement.classList.add('dark');
  } else if (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.classList.add('dark');
  }

  // 2. Inject manifest link if missing
  if (!document.querySelector('link[rel="manifest"]')) {
    const ml = document.createElement('link');
    ml.rel = 'manifest';
    ml.href = '/manifest.json';
    document.head.appendChild(ml);
  }
  if (!document.querySelector('meta[name="theme-color"]')) {
    const tc = document.createElement('meta');
    tc.name = 'theme-color';
    tc.content = '#2563EB';
    document.head.appendChild(tc);
  }

  // 3. Register PWA Service Worker + load persistent offline resumable upload queue on all pages
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').then(function (reg) {
        if (navigator.onLine && reg.active) {
          reg.active.postMessage({ type: 'RUN_UPLOAD_QUEUE' });
        }
      }).catch(function () {});
    });
  }

  if (!document.querySelector('script[src*="offline-uploads.js"]')) {
    const s = document.createElement('script');
    s.src = '/assets/js/offline-uploads.js?v=2';
    s.defer = true;
    document.head.appendChild(s);
  }

})();
