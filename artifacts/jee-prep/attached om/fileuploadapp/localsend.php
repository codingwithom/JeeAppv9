<?php
require_once __DIR__ . '/config/db.php';
$pdo = getDBConnection();
trackLiveVisitor($pdo, 'LocalSend P2P');
$receiveSession = trim($_GET['session'] ?? '');
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LocalSend v2 — Instant P2P File Transfer &amp; Chat | CloudUpload</title>
  <?php
    $seoTitle = 'LocalSend v2 — Instant File Transfer & Temporary Chat | CloudUpload';
    $seoDescription = 'Send files, folders, and temporary chat messages instantly between phones and computers with CloudUpload LocalSend v2.';
    require __DIR__ . '/includes/seo_head.php';
  ?>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&family=Share+Tech+Mono&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/stude-theme.css?v=2">
  <script src="/assets/js/vfx.js" defer></script>
  <script src="/assets/js/turbo-transfer.js" defer></script>
  <script src="/assets/js/stude-nav.js?v=5" defer></script>
</head>
<body class="font-sans antialiased min-h-screen flex flex-col">

  <!-- Header -->
  <header class="sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex items-center justify-between">
    <div class="flex items-center space-x-3">
      <a href="/" class="flex items-center space-x-2.5">
        <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white">
          <i class="fa-solid fa-paper-plane text-base"></i>
        </div>
        <div>
          <span class="font-bold text-base sm:text-lg tracking-tight">LocalSend</span>
          <span class="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 ml-1">v2</span>
        </div>
      </a>
    </div>
    <div class="flex items-center space-x-2">
      <span id="ls-my-alias-badge" class="hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 text-[11px] font-mono">...</span>
      <a href="/library" class="px-3 py-2 bg-slate-100 text-xs font-semibold rounded-xl flex items-center space-x-1.5">
        <i class="fa-solid fa-globe text-blue-500"></i>
        <span class="hidden sm:inline">Library</span>
      </a>
      <a href="/" class="px-3 py-2 bg-slate-100 text-xs font-semibold rounded-xl flex items-center space-x-1.5">
        <i class="fa-solid fa-folder-open text-amber-500"></i>
        <span class="hidden sm:inline">My Drive</span>
      </a>
    </div>
  </header>

  <main class="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6">

    <!-- LocalSend Tab Bar (Responsive across all devices) -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div class="grid grid-cols-4 sm:inline-flex w-full sm:w-auto p-1.5 rounded-2xl bg-white border border-slate-200 gap-1 overflow-x-auto">
        <button id="tab-send" onclick="switchTab('send')" class="px-2 sm:px-5 py-2.5 rounded-xl text-[11px] sm:text-xs font-bold bg-blue-600 text-white flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap">
          <i class="fa-solid fa-paper-plane"></i><span>Send</span>
        </button>
        <button id="tab-receive" onclick="switchTab('receive')" class="px-2 sm:px-5 py-2.5 rounded-xl text-[11px] sm:text-xs font-semibold text-slate-500 flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap">
          <i class="fa-solid fa-satellite-dish"></i><span>Receive</span>
          <span id="pending-dot" class="hidden w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
        </button>
        <button id="tab-chat" onclick="switchTab('chat')" class="px-2 sm:px-5 py-2.5 rounded-xl text-[11px] sm:text-xs font-semibold text-slate-500 flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap">
          <i class="fa-solid fa-comments"></i><span>Chat</span>
        </button>
        <button id="tab-settings" onclick="switchTab('settings')" class="px-2 sm:px-5 py-2.5 rounded-xl text-[11px] sm:text-xs font-semibold text-slate-500 flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap">
          <i class="fa-solid fa-sliders"></i><span>Settings</span>
        </button>
      </div>
      <div class="text-[11px] font-mono text-slate-400">
        Protocol: <span class="text-blue-500">LocalSend v2 REST</span> · Port <span class="text-blue-500">53317 / Web</span>
      </div>
    </div>

    <!-- ============ SEND TAB ============ -->
    <section id="panel-send" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Selection Column -->
      <div class="rounded-3xl bg-white p-6 space-y-5 studio-card">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-extrabold flex items-center gap-2"><i class="fa-solid fa-layer-group text-blue-500"></i> Selection</h2>
          <button onclick="clearSelection()" class="text-[11px] text-slate-400 hover:text-red-500">Clear</button>
        </div>

        <input id="ls-file-input" type="file" multiple class="hidden">
        <div id="ls-dropzone" onclick="document.getElementById('ls-file-input').click()" class="border-2 border-dashed border-slate-300 rounded-2xl p-8 text-center cursor-pointer transition hover:border-blue-500 space-y-2">
          <i class="fa-solid fa-cloud-arrow-up text-4xl text-blue-500"></i>
          <div class="font-bold text-sm">Drop files here or click to pick</div>
          <div class="text-[11px] text-slate-400">Any file type · Multiple files · Full-speed binary stream</div>
        </div>

        <!-- Quick Text Send -->
        <div class="space-y-2">
          <label class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Or send a text message</label>
          <div class="flex gap-2">
            <input id="ls-text-input" type="text" placeholder="Type message or URL..." class="flex-1 px-3.5 py-2.5 rounded-xl text-xs">
            <button onclick="addTextMessage()" class="px-4 py-2.5 bg-slate-100 rounded-xl text-xs font-bold"><i class="fa-solid fa-plus mr-1"></i>Add</button>
          </div>
        </div>

        <div id="ls-selected-list" class="space-y-2 max-h-56 overflow-y-auto"></div>

        <!-- Share via Link (LocalSend Download Mode) -->
        <div class="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
          <button onclick="shareViaLink()" class="flex-1 py-3 bg-blue-600 rounded-xl text-xs font-bold flex items-center justify-center gap-2">
            <i class="fa-solid fa-link"></i><span>Share via Link (Instant)</span>
          </button>
        </div>
        <div id="ls-link-box" class="hidden p-3.5 rounded-2xl bg-slate-100 space-y-2">
          <div class="text-[10px] font-bold uppercase tracking-wider text-blue-500">Anyone with this link can download immediately</div>
          <div class="flex gap-2">
            <input id="ls-share-url" type="text" readonly class="flex-1 px-3 py-2 rounded-xl text-[11px] font-mono">
            <button onclick="copyShareUrl()" class="px-3 py-2 bg-blue-600 rounded-xl text-xs font-bold">Copy</button>
          </div>
        </div>
      </div>

      <!-- Nearby Devices Column -->
      <div class="rounded-3xl bg-white p-6 space-y-5 studio-card">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-extrabold flex items-center gap-2"><i class="fa-solid fa-radar text-emerald-500"></i> Nearby Devices</h2>
          <button onclick="refreshPeers()" class="px-3 py-1.5 bg-slate-100 rounded-xl text-[11px] font-semibold"><i class="fa-solid fa-rotate-right mr-1"></i>Scan</button>
        </div>
        <div id="ls-peers-list" class="space-y-3 min-h-[200px]">
          <div class="text-center py-10 text-xs text-slate-400">Scanning for nearby LocalSend devices...</div>
        </div>

        <!-- Active Transfer Progress -->
        <div id="ls-send-progress" class="hidden p-4 rounded-2xl bg-slate-100 space-y-2">
          <div class="flex items-center justify-between text-xs font-bold">
            <span id="ls-send-status">Preparing upload...</span>
            <span id="ls-send-speed" class="font-mono text-blue-500">0 MB/s</span>
          </div>
          <div class="h-2 rounded-full bg-slate-200 overflow-hidden">
            <div id="ls-send-bar" class="h-full w-0 bg-blue-600 transition-all duration-150"></div>
          </div>
          <div class="flex justify-between text-[10px] font-mono text-slate-400">
            <span id="ls-send-pct">0%</span>
            <button onclick="cancelActiveSession()" class="text-red-500 font-bold">Cancel</button>
          </div>
        </div>
      </div>
    </section>

    <!-- ============ RECEIVE TAB ============ -->
    <section id="panel-receive" class="hidden grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div class="rounded-3xl bg-white p-6 space-y-5 text-center studio-card">
        <div class="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white text-3xl animate-pulse-glow">
          <i class="fa-solid fa-satellite-dish"></i>
        </div>
        <div>
          <div class="text-[11px] uppercase tracking-wider text-slate-400 font-mono">You are visible as</div>
          <h2 id="ls-recv-alias" class="text-2xl font-extrabold mt-1">...</h2>
          <div id="ls-recv-fp" class="text-[10px] font-mono text-slate-400 mt-1 break-all"></div>
        </div>
        <div class="flex items-center justify-center gap-3 flex-wrap text-xs">
          <label class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 cursor-pointer">
            <input type="checkbox" id="ls-quicksave-toggle" onchange="saveSettings()">
            <span>Quick Save (auto-accept)</span>
          </label>
        </div>
      </div>

      <div class="rounded-3xl bg-white p-6 space-y-4 studio-card">
        <h3 class="text-lg font-extrabold flex items-center gap-2"><i class="fa-solid fa-inbox text-blue-500"></i> Incoming &amp; Shared Files</h3>
        <div id="ls-incoming-list" class="space-y-3">
          <div class="text-xs text-slate-400 py-8 text-center">Waiting for incoming LocalSend transfers...</div>
        </div>
      </div>
    </section>

    <!-- ============ CHAT TAB (WHATSAPP-STYLE INSTANT MESSAGING) ============ -->
    <section id="panel-chat" class="hidden">
      <div class="rounded-3xl bg-white p-5 sm:p-6 studio-card max-w-3xl mx-auto flex flex-col gap-4" style="min-height: 520px;">
        <div class="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-slate-200">
          <div class="flex items-center gap-2.5">
            <div class="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center text-base">
              <i class="fa-solid fa-comments"></i>
            </div>
            <div>
              <h2 class="text-base font-extrabold">Instant Chat</h2>
              <div class="text-[11px] text-slate-400">Temporary chat — auto-deletes after you leave or end chat</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <select id="chat-target-select" onchange="loadChatMessages()" class="px-3 py-2 rounded-xl text-xs font-semibold">
              <option value="global">Everyone (All Devices)</option>
            </select>
            <button type="button" onclick="clearCurrentChat()" class="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold flex items-center gap-1.5" title="Clear & delete all chat messages">
              <i class="fa-solid fa-trash"></i><span class="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        <div id="chat-messages-box" class="flex-1 overflow-y-auto space-y-2.5 p-3 rounded-2xl bg-slate-100" style="min-height: 320px; max-height: 440px;">
          <div class="text-center text-xs text-slate-400 py-10">Say hi! Messages send instantly like WhatsApp.</div>
        </div>

        <form onsubmit="sendChatMessage(event)" class="flex gap-2">
          <input id="chat-input" type="text" placeholder="Type a message..." autocomplete="off" class="flex-1 px-4 py-3 rounded-2xl text-sm">
          <button type="submit" class="px-5 py-3 bg-blue-600 rounded-2xl text-xs font-bold flex items-center gap-2">
            <i class="fa-solid fa-paper-plane"></i><span>Send</span>
          </button>
        </form>
      </div>
    </section>

    <!-- ============ SETTINGS TAB ============ -->
    <section id="panel-settings" class="hidden max-w-2xl mx-auto">
      <div class="rounded-3xl bg-white p-6 space-y-5 studio-card">
        <h3 class="text-lg font-extrabold">Device &amp; Profile Settings</h3>

        <!-- Profile Picture Upload (visible to other LocalSend users) -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
          <div id="ls-avatar-preview" class="w-16 h-16 rounded-full bg-blue-600 text-white flex items-center justify-center text-2xl font-bold overflow-hidden shrink-0 border-2 border-white shadow">
            <i class="fa-solid fa-user"></i>
          </div>
          <div class="space-y-1.5 flex-1 min-w-0">
            <div class="text-xs font-extrabold text-slate-800">Profile Picture</div>
            <div class="text-[11px] text-slate-500">Other users will see this photo on your device card and in chat.</div>
            <div class="flex flex-wrap items-center gap-2 pt-1">
              <input id="ls-avatar-input" type="file" accept="image/*" class="hidden" onchange="handleAvatarUpload(this)">
              <button type="button" onclick="document.getElementById('ls-avatar-input').click()" class="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
                <i class="fa-solid fa-camera"></i><span>Upload Photo</span>
              </button>
              <button type="button" onclick="removeAvatar()" id="ls-avatar-remove-btn" class="hidden px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-red-100 text-slate-700 hover:text-red-600 text-xs font-bold">
                Remove
              </button>
            </div>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-bold text-slate-400">Device Alias</label>
          <input id="ls-set-alias" type="text" class="w-full px-4 py-2.5 rounded-xl text-sm">
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-bold text-slate-400">Receive PIN (optional, 4-6 digits)</label>
          <input id="ls-set-pin" type="text" maxlength="6" placeholder="Leave empty for no PIN" class="w-full px-4 py-2.5 rounded-xl text-sm font-mono">
        </div>
        <button onclick="saveSettings(true)" class="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold">Save &amp; Sync</button>
      </div>
    </section>

  </main>

  <script>
    const ADJECTIVES = ['Neon', 'Cyber', 'Cosmic', 'Hyper', 'Swift', 'Bright', 'Stellar', 'Nova'];
    const NOUNS = ['Falcon', 'Lotus', 'Comet', 'Pulse', 'Phoenix', 'Orbit', 'Tiger', 'Wave'];
    const INITIAL_SESSION = <?= json_encode($receiveSession) ?>;

    function randomAlias() {
      return ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)] + ' ' + NOUNS[Math.floor(Math.random() * NOUNS.length)];
    }

    function randomHex(len) {
      const arr = new Uint8Array(len / 2);
      crypto.getRandomValues(arr);
      return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    }

    const lsState = {
      alias: localStorage.getItem('ls_alias') || randomAlias(),
      fingerprint: localStorage.getItem('ls_fp') || randomHex(24),
      quickSave: localStorage.getItem('ls_quicksave') === '1',
      pin: localStorage.getItem('ls_pin') || '',
      selected: [],
      activeSessionId: null,
    };
    localStorage.setItem('ls_alias', lsState.alias);
    localStorage.setItem('ls_fp', lsState.fingerprint);

    document.getElementById('ls-my-alias-badge').textContent = lsState.alias;
    document.getElementById('ls-recv-alias').textContent = lsState.alias;
    document.getElementById('ls-recv-fp').textContent = 'FP: ' + lsState.fingerprint;
    document.getElementById('ls-set-alias').value = lsState.alias;
    document.getElementById('ls-set-pin').value = lsState.pin;
    document.getElementById('ls-quicksave-toggle').checked = lsState.quickSave;

    async function sha256Hex(str) {
      if (!str || !crypto.subtle) return '';
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
    }

    function formatBytes(b) {
      if (!b) return '0 B';
      const u = ['B', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(b) / Math.log(1024));
      return (b / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2) + ' ' + u[i];
    }

    function esc(s) {
      return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function switchTab(tab) {
      ['send', 'receive', 'chat', 'settings'].forEach(t => {
        document.getElementById('panel-' + t).classList.toggle('hidden', t !== tab);
        const btn = document.getElementById('tab-' + t);
        if (t === tab) {
          btn.className = 'px-5 py-2.5 rounded-xl text-xs font-bold bg-blue-600 flex items-center space-x-2';
        } else {
          btn.className = 'px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-500 flex items-center space-x-2';
        }
      });
      if (tab === 'chat') loadChatMessages();
    }

    async function saveSettings(notify) {
      lsState.alias = document.getElementById('ls-set-alias').value.trim() || lsState.alias;
      lsState.pin = document.getElementById('ls-set-pin').value.trim();
      lsState.quickSave = document.getElementById('ls-quicksave-toggle').checked;
      localStorage.setItem('ls_alias', lsState.alias);
      localStorage.setItem('ls_pin', lsState.pin);
      localStorage.setItem('ls_quicksave', lsState.quickSave ? '1' : '0');
      document.getElementById('ls-my-alias-badge').textContent = lsState.alias;
      document.getElementById('ls-recv-alias').textContent = lsState.alias;
      await registerDevice();
      if (notify) alert('LocalSend settings saved!');
    }

    async function registerDevice() {
      const pinHash = lsState.pin ? await sha256Hex(lsState.pin) : '';
      const avatarUrl = localStorage.getItem('ls_avatar_url') || '';
      await fetch('/api/localsend/v2/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alias: lsState.alias,
          version: '2.0',
          deviceModel: /Mobile|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile Browser' : 'Desktop Browser',
          deviceType: /Mobile|Android|iPhone/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
          fingerprint: lsState.fingerprint,
          avatarUrl,
          protocol: location.protocol.replace(':', ''),
          download: true,
          quickSave: lsState.quickSave,
          pinHash,
        }),
      }).catch(() => {});
    }

    function syncAvatarPreviewUI() {
      const url = localStorage.getItem('ls_avatar_url') || '';
      const prev = document.getElementById('ls-avatar-preview');
      const rem = document.getElementById('ls-avatar-remove-btn');
      if (prev) {
        if (url) {
          prev.innerHTML = '<img src="' + esc(url) + '" alt="Profile" class="w-full h-full object-cover">';
        } else {
          prev.innerHTML = '<i class="fa-solid fa-user"></i>';
        }
      }
      if (rem) rem.classList.toggle('hidden', !url);
    }

    async function handleAvatarUpload(input) {
      const file = input && input.files && input.files[0];
      if (!file) return;
      input.value = '';
      try {
        // Resize client-side to crisp 200x200 image for instant loading across all peers
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Could not read image'));
          reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Invalid image file'));
            img.onload = () => {
              const size = 200;
              const c = document.createElement('canvas');
              c.width = size; c.height = size;
              const ctx = c.getContext('2d');
              const min = Math.min(img.width, img.height);
              const sx = (img.width - min) / 2;
              const sy = (img.height - min) / 2;
              ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
              resolve(c.toDataURL('image/jpeg', 0.85));
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        });

        const res = await fetch('/api/localsend/v2/upload-avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fingerprint: lsState.fingerprint, dataUrl }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Upload failed');
        localStorage.setItem('ls_avatar_url', data.avatarUrl || '');
        syncAvatarPreviewUI();
        await registerDevice();
        alert('Profile picture updated! Other users can now see it.');
      } catch (err) {
        alert(err.message || 'Failed to upload profile picture.');
      }
    }

    async function removeAvatar() {
      await fetch('/api/localsend/v2/upload-avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fingerprint: lsState.fingerprint, remove: true }),
      }).catch(() => {});
      localStorage.removeItem('ls_avatar_url');
      syncAvatarPreviewUI();
      await registerDevice();
    }

    async function refreshPeers() {
      await registerDevice();
      const res = await fetch('/api/localsend/v2/peers?exclude=' + encodeURIComponent(lsState.fingerprint)).catch(() => null);
      if (!res) return;
      const data = await res.json();
      const peers = data.peers || [];
      if (typeof syncChatTargets === 'function') syncChatTargets(peers);
      const container = document.getElementById('ls-peers-list');
      if (peers.length === 0) {
        container.innerHTML =
          '<div class="text-center py-8 text-xs text-slate-400 space-y-2">' +
          '  <i class="fa-solid fa-wifi text-3xl text-blue-500"></i>' +
          '  <div>No other LocalSend tabs/devices online right now.</div>' +
          '  <div class="text-[10px]">Open <strong>/localsend</strong> on another device/tab, or use <strong>Share via Link</strong>!</div>' +
          '</div>';
        return;
      }
      container.innerHTML = peers.map((p, idx) =>
        '<button type="button" data-ls-send="' + idx + '" class="w-full p-4 rounded-2xl bg-slate-100 flex items-center justify-between text-left transition">' +
        '  <div class="flex items-center space-x-3">' +
        '    <div class="w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center text-lg overflow-hidden shrink-0">' +
        (p.avatarUrl
          ? '<img src="' + esc(p.avatarUrl) + '" alt="' + esc(p.alias) + '" class="w-full h-full object-cover">'
          : '<i class="fa-solid ' + (p.deviceType === 'mobile' ? 'fa-mobile-screen-button' : 'fa-desktop') + '"></i>') +
        '    </div>' +
        '    <div>' +
        '      <div class="font-bold text-sm">' + esc(p.alias) + (p.pinRequired ? ' <i class="fa-solid fa-lock text-[10px] text-amber-500"></i>' : '') + '</div>' +
        '      <div class="text-[10px] font-mono text-slate-400">' + esc(p.deviceModel) + ' · ' + esc(p.ip) + '</div>' +
        '    </div>' +
        '  </div>' +
        '  <span class="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-[10px] font-bold">Send</span>' +
        '</button>'
      ).join('');
      container.querySelectorAll('[data-ls-send]').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = peers[parseInt(btn.getAttribute('data-ls-send'), 10)];
          if (p) sendToPeer(p.fingerprint, !!p.pinRequired);
        });
      });
    }

    function renderSelection() {
      const list = document.getElementById('ls-selected-list');
      if (lsState.selected.length === 0) { list.innerHTML = ''; return; }
      list.innerHTML = lsState.selected.map((item, i) =>
        '<div class="p-3 rounded-xl bg-slate-100 flex items-center justify-between text-xs gap-2">' +
        '  <div class="truncate flex-1"><i class="fa-solid ' + (item.isText ? 'fa-message' : 'fa-file') + ' text-blue-500 mr-2"></i>' + esc(item.name) + ' <span class="text-slate-400 font-mono">(' + formatBytes(item.file.size) + ')</span></div>' +
        '  <button onclick="removeSelected(' + i + ')" class="text-red-500"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>'
      ).join('');
    }

    function removeSelected(i) { lsState.selected.splice(i, 1); renderSelection(); }
    function clearSelection() { lsState.selected = []; renderSelection(); }

    function addTextMessage() {
      const inp = document.getElementById('ls-text-input');
      const text = inp.value.trim();
      if (!text) return;
      const blob = new Blob([text], { type: 'text/plain' });
      lsState.selected.push({ id: 'txt_' + randomHex(6), name: 'message.txt', file: blob, type: 'text/plain', isText: true });
      inp.value = '';
      renderSelection();
    }

    document.getElementById('ls-file-input').addEventListener('change', e => {
      for (const f of Array.from(e.target.files || [])) {
        lsState.selected.push({ id: 'f_' + randomHex(6), name: f.name, file: f, type: f.type || 'application/octet-stream' });
      }
      renderSelection();
      e.target.value = '';
    });

    const dz = document.getElementById('ls-dropzone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('border-blue-500'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('border-blue-500'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('border-blue-500');
      for (const f of Array.from(e.dataTransfer.files || [])) {
        lsState.selected.push({ id: 'f_' + randomHex(6), name: f.name, file: f, type: f.type || 'application/octet-stream' });
      }
      renderSelection();
    });

    async function executePrepareAndUpload(targetFp, mode, pinRequired) {
      if (lsState.selected.length === 0) return alert('Select at least one file or add a text message first.');
      let pin = '';
      if (pinRequired) {
        pin = prompt('Enter receiver PIN:') || '';
        if (!pin) return;
      }

      const filesMeta = {};
      for (const item of lsState.selected) {
        filesMeta[item.id] = { fileName: item.name, size: item.file.size, fileType: item.type };
      }

      const prog = document.getElementById('ls-send-progress');
      const statusEl = document.getElementById('ls-send-status');
      const barEl = document.getElementById('ls-send-bar');
      const pctEl = document.getElementById('ls-send-pct');
      const spdEl = document.getElementById('ls-send-speed');
      prog.classList.remove('hidden');
      statusEl.textContent = 'Preparing LocalSend v2 session...';

      const prepRes = await fetch('/api/localsend/v2/prepare-upload?target=' + encodeURIComponent(targetFp || '') + '&pin=' + encodeURIComponent(pin), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          target: targetFp || '',
          info: { alias: lsState.alias, fingerprint: lsState.fingerprint, deviceType: 'web', deviceModel: 'Browser' },
          files: filesMeta,
        }),
      });
      const prepData = await prepRes.json();
      if (!prepRes.ok) {
        statusEl.textContent = prepData.message || 'Prepare failed';
        return alert(prepData.message || 'Prepare failed');
      }

      lsState.activeSessionId = prepData.sessionId;
      const tokens = prepData.files;

      // Upload all selected files concurrently for full internet speed!
      const totalBytes = lsState.selected.reduce((s, it) => s + it.file.size, 0);
      const startTime = performance.now();
      let sentBytes = 0;
      statusEl.textContent = mode === 'link' ? 'Uploading for instant share link...' : 'Streaming files to peer...';

      await Promise.all(lsState.selected.map(async (item) => {
        const tok = tokens[item.id];
        await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/localsend/v2/upload?sessionId=' + encodeURIComponent(prepData.sessionId) + '&fileId=' + encodeURIComponent(item.id) + '&token=' + encodeURIComponent(tok));
          let lastLoaded = 0;
          xhr.upload.onprogress = ev => {
            sentBytes += (ev.loaded - lastLoaded);
            lastLoaded = ev.loaded;
            const pct = totalBytes > 0 ? Math.min(100, Math.round((sentBytes / totalBytes) * 100)) : 100;
            const elapsed = Math.max(0.1, (performance.now() - startTime) / 1000);
            barEl.style.width = pct + '%';
            pctEl.textContent = pct + '%';
            spdEl.textContent = (sentBytes / (1024 * 1024) / elapsed).toFixed(2) + ' MB/s';
          };
          xhr.onload = () => xhr.status < 300 ? resolve() : reject(new Error('Upload error ' + xhr.status));
          xhr.onerror = () => reject(new Error('Network error'));
          xhr.send(item.file);
        });
      }));

      statusEl.textContent = mode === 'link' ? 'Ready to download!' : 'Sent successfully!';
      barEl.style.width = '100%';
      pctEl.textContent = '100%';

      if (mode === 'link') {
        const shareUrl = location.origin + '/localsend?session=' + prepData.sessionId;
        document.getElementById('ls-share-url').value = shareUrl;
        document.getElementById('ls-link-box').classList.remove('hidden');
      }
    }

    function sendToPeer(fp, pinRequired) { executePrepareAndUpload(fp, 'peer', pinRequired); }
    function shareViaLink() { executePrepareAndUpload('', 'link', false); }
    function copyShareUrl() {
      const inp = document.getElementById('ls-share-url');
      inp.select();
      navigator.clipboard?.writeText(inp.value);
    }
    async function cancelActiveSession() {
      if (!lsState.activeSessionId) return;
      await fetch('/api/localsend/v2/cancel?sessionId=' + encodeURIComponent(lsState.activeSessionId), { method: 'POST' });
      document.getElementById('ls-send-status').textContent = 'Cancelled.';
    }

    async function respondSession(sid, decision) {
      await fetch('/api/localsend/v2/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid, decision }),
      });
      pollPending();
    }

    function renderSessionCard(s) {
      const files = Object.values(s.files || {});
      const actions = s.status === 'pending'
        ? '<div class="flex gap-2 mt-3"><button type="button" data-ls-act="accept" data-ls-sid="' + esc(s.sessionId) + '" class="flex-1 py-2 bg-blue-600 rounded-xl text-xs font-bold">Accept</button><button type="button" data-ls-act="decline" data-ls-sid="' + esc(s.sessionId) + '" class="flex-1 py-2 bg-slate-200 rounded-xl text-xs font-bold">Decline</button></div>'
        : '';
      const fileRows = files.map(f => {
        const dlUrl = '/api/localsend/v2/download?sessionId=' + encodeURIComponent(s.sessionId) + '&fileId=' + encodeURIComponent(f.id) + '&token=' + encodeURIComponent(f.token);
        const btn = f.uploaded
          ? '<button type="button" data-ls-dl="' + esc(dlUrl) + '" data-ls-name="' + esc(f.fileName) + '" data-ls-size="' + (f.size || 0) + '" class="px-3 py-1.5 bg-blue-600 rounded-lg text-[10px] font-bold"><i class="fa-solid fa-download mr-1"></i>Download</button>'
          : '<span class="text-[10px] font-mono text-slate-400">Transferring...</span>';
        return '<div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white text-xs"><span class="truncate">' + esc(f.fileName) + ' <span class="text-slate-400 font-mono">(' + formatBytes(f.size) + ')</span></span>' + btn + '</div>';
      }).join('');
      return (
        '<div class="p-4 rounded-2xl bg-slate-100 space-y-2">' +
        '  <div class="flex items-center justify-between"><strong class="text-sm">' + esc(s.sender?.alias || 'Shared Link') + '</strong><span class="px-2 py-0.5 rounded bg-blue-100 text-[9px] font-bold uppercase">' + esc(s.status) + '</span></div>' +
        '  <div class="space-y-1.5">' + fileRows + '</div>' + actions +
        '</div>'
      );
    }

    async function pollPending() {
      const container = document.getElementById('ls-incoming-list');
      let sessions = [];
      if (INITIAL_SESSION) {
        const r = await fetch('/api/localsend/v2/session?sessionId=' + encodeURIComponent(INITIAL_SESSION)).catch(() => null);
        if (r && r.ok) { const d = await r.json(); if (d.session) sessions.push(d.session); }
      }
      const res = await fetch('/api/localsend/v2/pending?fingerprint=' + encodeURIComponent(lsState.fingerprint)).catch(() => null);
      if (res && res.ok) {
        const d = await res.json();
        sessions = sessions.concat(d.sessions || []);
      }
      const hasPending = sessions.some(s => s.status === 'pending');
      document.getElementById('pending-dot').classList.toggle('hidden', !hasPending);
      if (sessions.length > 0) {
        container.innerHTML = sessions.map(renderSessionCard).join('');
        container.querySelectorAll('[data-ls-act]').forEach(btn => {
          btn.addEventListener('click', () => {
            respondSession(btn.getAttribute('data-ls-sid'), btn.getAttribute('data-ls-act'));
          });
        });
        container.querySelectorAll('[data-ls-dl]').forEach(btn => {
          btn.addEventListener('click', () => {
            TurboTransfer.download(
              btn.getAttribute('data-ls-dl'),
              btn.getAttribute('data-ls-name'),
              parseInt(btn.getAttribute('data-ls-size'), 10) || 0
            );
          });
        });
      } else {
        container.innerHTML = '<div class="text-xs text-slate-400 py-8 text-center">Waiting for incoming LocalSend transfers...</div>';
      }
    }

    function syncChatTargets(peers) {
      const sel = document.getElementById('chat-target-select');
      if (!sel) return;
      const cur = sel.value || 'global';
      sel.innerHTML = '<option value="global">Everyone (All Devices)</option>' +
        peers.map(p => '<option value="' + esc(p.fingerprint) + '">' + esc(p.alias) + '</option>').join('');
      if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
    }

    async function loadChatMessages() {
      const box = document.getElementById('chat-messages-box');
      const sel = document.getElementById('chat-target-select');
      if (!box || !sel) return;
      const peer = sel.value || 'global';
      const res = await fetch('/api/localsend/v2/chat-list?me=' + encodeURIComponent(lsState.fingerprint) + '&peer=' + encodeURIComponent(peer)).catch(() => null);
      if (!res || !res.ok) return;
      const data = await res.json();
      const msgs = data.messages || [];
      if (msgs.length === 0) {
        box.innerHTML = '<div class="text-center text-xs text-slate-400 py-10">No messages yet. Say hi!</div>';
        return;
      }
      box.innerHTML = msgs.map(m => {
        const mine = m.senderFp === lsState.fingerprint;
        const avatarHtml = (!mine && m.senderAvatar)
          ? '<img src="' + esc(m.senderAvatar) + '" alt="" class="w-7 h-7 rounded-full object-cover shrink-0 border border-white shadow-sm">'
          : (!mine ? '<div class="w-7 h-7 rounded-full bg-slate-300 text-slate-600 flex items-center justify-center text-[10px] shrink-0"><i class="fa-solid fa-user"></i></div>' : '');
        return (
          '<div class="flex items-end gap-2 ' + (mine ? 'justify-end' : 'justify-start') + '">' +
            avatarHtml +
          '  <div class="max-w-[78%] px-3.5 py-2 rounded-2xl text-xs ' + (mine ? 'bg-blue-600 text-white' : 'bg-white text-slate-900') + '" style="box-shadow:var(--nm-out-sm);">' +
          (!mine ? '<div class="text-[10px] font-bold opacity-75 mb-0.5">' + esc(m.senderAlias) + '</div>' : '') +
          '    <div class="whitespace-pre-wrap break-words">' + esc(m.text) + '</div>' +
          '    <div class="text-[9px] opacity-65 text-right mt-1 font-mono">' + esc(m.time || '') + '</div>' +
          '  </div>' +
          '</div>'
        );
      }).join('');
      box.scrollTop = box.scrollHeight;
    }

    async function sendChatMessage(e) {
      e.preventDefault();
      const inp = document.getElementById('chat-input');
      const sel = document.getElementById('chat-target-select');
      const text = inp.value.trim();
      if (!text) return;
      inp.value = '';
      await fetch('/api/localsend/v2/chat-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderFp: lsState.fingerprint,
          senderAlias: lsState.alias,
          senderAvatar: localStorage.getItem('ls_avatar_url') || '',
          targetFp: sel ? sel.value : 'global',
          text,
        }),
      });
      loadChatMessages();
    }

    async function clearCurrentChat() {
      const sel = document.getElementById('chat-target-select');
      const peer = sel ? sel.value : 'global';
      await fetch('/api/localsend/v2/chat-clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ me: lsState.fingerprint, peer }),
      }).catch(() => {});
      loadChatMessages();
    }

    // Automatically delete chat messages when leaving / closing the page
    window.addEventListener('pagehide', () => {
      try {
        const blob = new Blob([JSON.stringify({ me: lsState.fingerprint })], { type: 'application/json' });
        navigator.sendBeacon('/api/localsend/v2/chat-leave', blob);
      } catch (_) {}
    });

    syncAvatarPreviewUI();

    if (INITIAL_SESSION) switchTab('receive');
    refreshPeers();
    pollPending();
    loadChatMessages();
    setInterval(refreshPeers, 6000);
    setInterval(pollPending, 3000);
    setInterval(() => {
      if (!document.getElementById('panel-chat').classList.contains('hidden')) loadChatMessages();
    }, 2000);
  </script>
</body>
</html>
