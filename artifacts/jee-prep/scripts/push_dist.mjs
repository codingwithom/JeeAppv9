import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const distRepoDir = path.resolve(rootDir, "..", "dist-repo");
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const REPO_URL = "https://github.com/codingwithom/dist.git";

function runGit(args, options = {}) {
  const fullArgs = [];
  if (GITHUB_TOKEN) {
    const basic = Buffer.from(`x-access-token:${GITHUB_TOKEN}`).toString("base64");
    fullArgs.push(
      "-c",
      "credential.helper=",
      "-c",
      `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`
    );
  }
  fullArgs.push(...args);
  return execFileSync("git", fullArgs, options);
}

console.log("[push_dist] Syncing static distribution to GitHub repo: codingwithom/dist...");

if (!fs.existsSync(distDir)) {
  console.error("[push_dist] Error: dist directory does not exist! Please run 'npm run build' first.");
  process.exit(1);
}

// 1. Ensure dist-repo exists (never embeds token in URL or .git/config)
if (!fs.existsSync(distRepoDir)) {
  console.log(`[push_dist] Cloning dist repo to ${distRepoDir}...`);
  runGit(["clone", REPO_URL, distRepoDir], { stdio: "inherit" });
} else {
  try {
    runGit(["-C", distRepoDir, "pull", "origin", "main"], { stdio: "ignore" });
  } catch {}
}

// 2. Sync all files from dist into dist-repo (preserving .git)
console.log("[push_dist] Copying files into dist-repo...");
const entries = fs.readdirSync(distDir);
for (const entry of entries) {
  const src = path.join(distDir, entry);
  const dest = path.join(distRepoDir, entry);
  fs.cpSync(src, dest, { recursive: true, force: true });
}

// 3. Commit and push
try {
  runGit(["-C", distRepoDir, "add", "-A"], { stdio: "inherit" });
  const status = runGit(["-C", distRepoDir, "status", "-s"]).toString().trim();
  if (!status) {
    console.log("[push_dist] No new changes to commit in dist.");
  } else {
    const timestamp = new Date().toISOString();
    runGit(["-C", distRepoDir, "commit", "-m", `build: update static assets [${timestamp}]`], { stdio: "inherit" });
    runGit(["-C", distRepoDir, "push", "origin", "main"], { stdio: "inherit" });
    console.log("[push_dist] Successfully pushed all assets to https://github.com/codingwithom/dist!");
  }
} catch (err) {
  console.error("[push_dist] Git push failed.");
  process.exit(1);
}

console.log(`
=============================================================================
  DISTRIBUTION SYNC COMPLETE!
  GitHub Repo: https://github.com/codingwithom/dist
  CDN Endpoint: https://cdn.jsdelivr.net/gh/codingwithom/dist@main/
=============================================================================
`);
