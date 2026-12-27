/* ============================================================================
   CloudUpload Unified Fixed Navigation Sidebar
   - Desktop (>= 1024px): fixed 240px sidebar at z-index 35 (preview modals sit ABOVE it!)
   - Mobile (< 1024px): hamburger button is mounted INSIDE <header> (scrolls with header,
     never floats fixed over content!) and opens a slide-in drawer with X close button.
   ============================================================================ */
(function () {
  function initNav() {
    if (document.getElementById('stude-fixed-nav')) return;

    const path = (window.location.pathname || '/').toLowerCase();
    const ADMIN_EMAIL = 'omkumar.working@gmail.com';
    const items = [
      { href: '/', label: 'My Drive', icon: 'fa-folder-open', match: (p) => p === '/' || p === '/index.php' },
      { href: '/public_library.php', label: 'Public Library', icon: 'fa-globe', badge: 'OPEN', match: (p) => p.includes('public_library') || p.includes('/library') },
      { href: '/localsend', label: 'LocalSend', icon: 'fa-paper-plane', badge: 'V2', match: (p) => p.includes('localsend') || p.includes('/send') },
    ];

    const style = document.createElement('style');
    style.id = 'stude-fixed-nav-css';
    style.textContent = `
      aside#app-sidebar, #sidebar-overlay { display: none !important; }
      #stude-fixed-nav {
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        width: 240px;
        z-index: 35; /* Below preview modals (z-50+) so preview covers sidebar on PC! */
        display: flex;
        flex-direction: column;
        padding: 18px 14px;
        background: var(--nm-bg, #eef2f7);
        border-right: 1px solid var(--nm-divider, rgba(148,163,184,0.22));
        box-shadow: 6px 0 24px rgba(15, 23, 42, 0.06);
        transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      }
      #stude-nav-backdrop {
        position: fixed;
        inset: 0;
        z-index: 55;
        background: rgba(15, 23, 42, 0.45);
        backdrop-filter: blur(4px);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.22s ease;
      }
      #stude-nav-backdrop.open { opacity: 1; pointer-events: auto; }
      /* Mounted INSIDE <header> so it NEVER floats over page elements on scroll! */
      #stude-nav-toggle {
        width: 36px;
        height: 36px;
        border-radius: 10px;
        border: 1px solid var(--nm-divider, rgba(148,163,184,0.28));
        background: var(--nm-recessed, #e6ecf4);
        color: var(--nm-text, #162235);
        display: none;
        align-items: center;
        justify-content: center;
        font-size: 15px;
        cursor: pointer;
        flex-shrink: 0;
        margin-right: 8px;
      }
      .sn-close-btn {
        margin-left: auto;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: 0;
        background: transparent;
        color: var(--nm-muted, #5a6b82);
        cursor: pointer;
        display: none;
        align-items: center;
        justify-content: center;
        font-size: 15px;
      }
      .sn-brand {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 8px 18px;
        margin-bottom: 10px;
        border-bottom: 1px solid var(--nm-divider, rgba(148,163,184,0.2));
        color: var(--nm-text, #162235);
      }
      .sn-logo {
        width: 36px;
        height: 36px;
        border-radius: 12px;
        background: linear-gradient(135deg, #2563eb, #4f46e5);
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 16px;
        box-shadow: 0 6px 16px rgba(37, 99, 235, 0.3);
        flex-shrink: 0;
      }
      .sn-brand-title { font-family: 'Plus Jakarta Sans', sans-serif; font-weight: 800; font-size: 15px; line-height: 1.1; }
      .sn-brand-sub { font-size: 10px; font-weight: 600; color: var(--nm-muted, #5a6b82); }
      .sn-list { display: flex; flex-direction: column; gap: 6px; flex: 1; overflow-y: auto; }
      .sn-link {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 11px 13px;
        border-radius: 14px;
        text-decoration: none;
        font-size: 13px;
        font-weight: 600;
        color: var(--nm-muted, #5a6b82);
        transition: all 0.18s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .sn-link:hover {
        background: var(--nm-recessed, #e6ecf4);
        color: var(--nm-text, #162235);
        transform: translateX(3px);
      }
      .sn-link.active {
        background: var(--nm-accent-soft, rgba(37, 99, 235, 0.12));
        color: var(--nm-accent, #2563eb);
        font-weight: 700;
      }
      .sn-link i { width: 18px; text-align: center; font-size: 14px; }
      .sn-badge {
        margin-left: auto;
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.05em;
        padding: 2px 6px;
        border-radius: 6px;
        background: var(--nm-accent-soft, rgba(37, 99, 235, 0.14));
        color: var(--nm-accent, #2563eb);
      }
      .sn-footer {
        padding-top: 12px;
        border-top: 1px solid var(--nm-divider, rgba(148,163,184,0.2));
      }
      .sn-theme-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        width: 100%;
        padding: 9px 12px;
        border-radius: 12px;
        border: 1px solid var(--nm-border, rgba(255,255,255,0.6));
        background: var(--nm-surface, #f2f5fa);
        color: var(--nm-text, #162235);
        box-shadow: var(--nm-out-sm, 3px 3px 9px rgba(176,190,210,0.4));
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      @media (min-width: 1024px) {
        body.has-stude-nav { padding-left: 240px !important; }
      }
      @media (max-width: 1023px) {
        #stude-fixed-nav { transform: translateX(-105%); width: 256px; z-index: 60; }
        #stude-fixed-nav.open { transform: translateX(0); }
        #stude-nav-toggle { display: inline-flex; }
        .sn-close-btn { display: inline-flex; }
      }
    `;
    document.head.appendChild(style);
    document.body.classList.add('has-stude-nav');

    const backdrop = document.createElement('div');
    backdrop.id = 'stude-nav-backdrop';
    document.body.appendChild(backdrop);

    // Mount hamburger button directly inside the page <header> so it stays WITH the header!
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'stude-nav-toggle';
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-label', 'Open navigation menu');
    toggleBtn.innerHTML = '<i class="fa-solid fa-bars"></i>';

    const header = document.querySelector('header');
    if (header) {
      const leftGroup = header.firstElementChild;
      if (leftGroup) leftGroup.insertBefore(toggleBtn, leftGroup.firstChild);
      else header.insertBefore(toggleBtn, header.firstChild);
    } else {
      document.body.appendChild(toggleBtn);
    }

    const nav = document.createElement('nav');
    nav.id = 'stude-fixed-nav';
    nav.setAttribute('aria-label', 'CloudUpload Navigation');

    const linksHtml = items.map((item) => {
      const isActive = item.match(path);
      return (
        '<a href="' + item.href + '" class="sn-link' + (isActive ? ' active' : '') + '">' +
        '  <i class="fa-solid ' + item.icon + '"></i>' +
        '  <span>' + item.label + '</span>' +
        (item.badge ? '<span class="sn-badge">' + item.badge + '</span>' : '') +
        '</a>'
      );
    }).join('');

    const isDarkInit = document.documentElement.classList.contains('dark');
    nav.innerHTML =
      '<div class="sn-brand">' +
      '  <a href="/" style="display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit;flex:1;min-width:0;">' +
      '    <div class="sn-logo"><i class="fa-solid fa-cloud"></i></div>' +
      '    <div>' +
      '      <div class="sn-brand-title">CloudUpload</div>' +
      '      <div class="sn-brand-sub">StudE Hub</div>' +
      '    </div>' +
      '  </a>' +
      '  <button type="button" id="sn-close-btn" class="sn-close-btn" aria-label="Close menu"><i class="fa-solid fa-xmark"></i></button>' +
      '</div>' +
      '<div class="sn-list">' + linksHtml + '</div>' +
      '<div class="sn-footer">' +
      '  <button type="button" id="sn-theme-toggle" class="sn-theme-btn">' +
      '    <i class="fa-solid ' + (isDarkInit ? 'fa-sun' : 'fa-moon') + '"></i>' +
      '    <span>' + (isDarkInit ? 'Light Mode' : 'Dark Mode') + '</span>' +
      '  </button>' +
      '</div>';

    document.body.appendChild(nav);

    const setOpen = (open) => {
      nav.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
    };
    toggleBtn.addEventListener('click', () => setOpen(true));
    const closeBtn = nav.querySelector('#sn-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => setOpen(false));
    backdrop.addEventListener('click', () => setOpen(false));
    nav.querySelectorAll('.sn-link').forEach((a) => a.addEventListener('click', () => setOpen(false)));

    // Strictly hide Admin Panel from guests and non-admin users.
    // Only reveal when the authenticated session matches the admin role + authorized Gmail.
    fetch('/api/auth.php?action=me', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((data) => {
        const u = data && data.user;
        const isAuthorizedAdmin = !!(
          u &&
          u.role === 'admin' &&
          String(u.email || '').trim().toLowerCase() === ADMIN_EMAIL
        );
        if (!isAuthorizedAdmin) return;
        const list = nav.querySelector('.sn-list');
        if (!list || list.querySelector('a[href="/admin/"]')) return;
        const a = document.createElement('a');
        a.href = '/admin/';
        a.className = 'sn-link' + (path.includes('/admin') ? ' active' : '');
        a.innerHTML = '<i class="fa-solid fa-shield-halved"></i><span>Admin Panel</span>';
        a.addEventListener('click', () => setOpen(false));
        list.appendChild(a);
      })
      .catch(() => {});

    const themeBtn = nav.querySelector('#sn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const dark = document.documentElement.classList.toggle('dark');
        try { localStorage.setItem('cd_theme', dark ? 'dark' : 'light'); } catch {}
        themeBtn.innerHTML =
          '<i class="fa-solid ' + (dark ? 'fa-sun' : 'fa-moon') + '"></i>' +
          '<span>' + (dark ? 'Light Mode' : 'Dark Mode') + '</span>';
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initNav);
  else initNav();
})();
