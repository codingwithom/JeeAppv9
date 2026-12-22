import fs from "fs";
import path from "path";

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const publicDir = path.join(rootDir, "public");
const distData = path.join(distDir, "data");

console.log("[post_build] Preparing clean static distribution for stude.is-best.net & omnetwork.in...");

// Ensure dist directory exists
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// 1. Copy all static public assets (icons, manifest, .htaccess, logger.php, etc.) into dist/
if (fs.existsSync(publicDir)) {
  console.log("[post_build] Copying public assets to dist/...");
  fs.cpSync(publicDir, distDir, { recursive: true });
}

// 2. Write universal .htaccess in dist/ (mirror public/.htaccess)
const publicHtaccess = path.join(publicDir, ".htaccess");
if (fs.existsSync(publicHtaccess)) {
  fs.copyFileSync(publicHtaccess, path.join(distDir, ".htaccess"));
} else {
  const htaccessContent = `# ==============================================================================
# StudE & OM Network Universal Apache / cPanel / InfinityFree Configuration
# ==============================================================================

<FilesMatch "^\\.ht|\\.env$|\\.log$|\\.txt$">
  <IfModule mod_authz_core.c>
    Require all denied
  </IfModule>
</FilesMatch>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]
  RewriteRule ^ index.html [QSA,L]
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set X-Frame-Options "SAMEORIGIN"
</IfModule>
`;
  fs.writeFileSync(path.join(distDir, ".htaccess"), htaccessContent, "utf8");
}

// 3. Ensure dist/data does NOT exist (keep build lightweight for InfinityFree cPanel upload)
if (fs.existsSync(distData)) {
  console.log("[post_build] Removing dist/data to preserve lightweight static build...");
  fs.rmSync(distData, { recursive: true, force: true });
}

// 4. Write serve.json for SPA routing in dist/
const serveConf = JSON.stringify({
  rewrites: [
    { source: "**", destination: "/index.html" }
  ]
}, null, 2);
fs.writeFileSync(path.join(distDir, "serve.json"), serveConf);

// 5. Ensure root /workspaces/JeeAppv9/dist symlink is intact
const rootWorkspaceDist = "/workspaces/JeeAppv9/dist";
try {
  if (!fs.existsSync(rootWorkspaceDist)) {
    fs.symlinkSync(distDir, rootWorkspaceDist);
  }
} catch (e) {}

console.log("[post_build] Build complete! Clean SPA distribution ready for stude.is-best.net and omnetwork.in.");
