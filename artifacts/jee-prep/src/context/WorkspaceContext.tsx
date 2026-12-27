import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from "react";
import { idbSet, idbGet, idbDelete, idbGetAllKeys } from "@/lib/idb";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Database, FolderPlus, ShieldAlert, Loader2 } from "lucide-react";
import { motion } from "framer-motion";

export type StorageMode = "folder" | "browser";

export const WORKSPACE_HANDLE_KEY = "workspace_dir_handle";
export const WORKSPACE_BYPASSED_KEY = "jee_workspace_bypassed";
export const WORKSPACE_MODE_KEY = "jee_workspace_mode";
export const BROWSER_LS_SNAPSHOT_KEY = "browser_ls_snapshot";
export const SKIP_GOAL_PROMPT_KEY = "jee_skip_goal_prompt";

export const INTERNAL_IDB_KEYS = new Set<string>([
  WORKSPACE_HANDLE_KEY,
  BROWSER_LS_SNAPSHOT_KEY,
  "jee_workspace_handle",
]);

const STORAGE_META_KEYS = new Set<string>([
  WORKSPACE_BYPASSED_KEY,
  WORKSPACE_MODE_KEY,
  "jee_workspace_handle",
  "jee_theme_explicit",
  "jee_remember_me",
  "jee_saved_username",
  "jee_last_active",
  "jee_backend_api",
  "api_server_url",
  "jee_restored_metadata",
]);

// Kept across folder/mode switches so the user stays logged in and can view
// the new workspace or immediately import a backup from Admin Panel.
const SESSION_KEEP_KEYS = new Set<string>([
  "user",
  "jee_user",
  "jee_current_user",
  "theme",
  "jee_theme",
]);

function isUserDataKey(key: string): boolean {
  if (STORAGE_META_KEYS.has(key)) return false;
  if (SESSION_KEEP_KEYS.has(key)) return false;
  return (
    key.startsWith("jee_") ||
    key.startsWith("pdf_anno_") ||
    key.startsWith("vid_") ||
    key.startsWith("pw_") ||
    key === "target_date"
  );
}

function isSyncableKey(key: string): boolean {
  if (STORAGE_META_KEYS.has(key)) return false;
  return (
    key.startsWith("jee_") ||
    key.startsWith("pdf_anno_") ||
    key.startsWith("vid_") ||
    key.startsWith("pw_") ||
    key === "theme" ||
    key === "user" ||
    key === "target_date"
  );
}

function hasAnyUserData(): boolean {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !isUserDataKey(key)) continue;
    const raw = localStorage.getItem(key);
    if (raw === null || raw === "" || raw === "null") continue;
    // Ignore untouched default UI view preferences written automatically on mount
    if (
      key === "jee_view_mode" ||
      key === "jee_pdf_view_mode" ||
      key === "jee_video_view_mode" ||
      key === "jee_saves_view_mode" ||
      key === "jee_selected_goal"
    ) {
      continue;
    }
    return true;
  }
  return false;
}

function collectLocalStorageForSync(): Record<string, any> {
  const data: Record<string, any> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !isSyncableKey(key)) continue;
    const rawVal = localStorage.getItem(key) ?? "";
    try {
      data[key] = JSON.parse(rawVal);
    } catch {
      data[key] = rawVal;
    }
  }
  return data;
}

function clearUserDataFromLocalStorage() {
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isUserDataKey(key)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    localStorage.removeItem(key);
  }
}

function applyDataToLocalStorage(data: Record<string, any>, preserveActiveSession: boolean) {
  for (const [key, raw] of Object.entries(data)) {
    if (STORAGE_META_KEYS.has(key)) continue;
    if (preserveActiveSession && SESSION_KEEP_KEYS.has(key) && localStorage.getItem(key) !== null) {
      continue;
    }
    const val = typeof raw === "string" ? raw : JSON.stringify(raw);
    try {
      localStorage.setItem(key, val);
    } catch (err) {
      console.warn("Failed to restore localStorage key:", key, err);
    }
  }
}

async function readFolderData(handle: any): Promise<{ found: boolean; data: Record<string, any> }> {
  // 1. Primary format: jee-data.json in folder root
  try {
    const fileHandle = await handle.getFileHandle("jee-data.json");
    const file = await fileHandle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      return { found: true, data: parsed };
    }
  } catch {
    // Not found or unreadable — check legacy fallback below
  }

  // 2. Legacy fallback: Media/jee_workspace_metadata.json
  try {
    const mediaDir = await handle.getDirectoryHandle("Media");
    const metaHandle = await mediaDir.getFileHandle("jee_workspace_metadata.json");
    const file = await metaHandle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (parsed && parsed.localStorage && typeof parsed.localStorage === "object") {
      return { found: true, data: parsed.localStorage };
    }
  } catch {
    // Folder is genuinely empty / new
  }

  return { found: false, data: {} };
}

async function flushDataToHandle(handle: any, forceCreate = false): Promise<string | null> {
  if (!handle) return null;
  try {
    let exists = false;
    if (!forceCreate) {
      try {
        await handle.getFileHandle("jee-data.json");
        exists = true;
      } catch {
        exists = false;
      }
      if (!exists && !hasAnyUserData()) {
        return null;
      }
    }
    const data = collectLocalStorageForSync();
    const dataString = JSON.stringify(data, null, 2);
    const fileHandle = await handle.getFileHandle("jee-data.json", { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(dataString);
    await writable.close();
    return dataString;
  } catch (err) {
    console.error("Workspace flush error:", err);
    return null;
  }
}

async function saveBrowserSnapshot(): Promise<void> {
  const snapshot: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !isUserDataKey(key)) continue;
    const val = localStorage.getItem(key);
    if (val !== null) snapshot[key] = val;
  }
  await idbSet(BROWSER_LS_SNAPSHOT_KEY, snapshot);
}

async function restoreBrowserSnapshot(): Promise<boolean> {
  try {
    const snapshot = await idbGet<Record<string, string>>(BROWSER_LS_SNAPSHOT_KEY);
    if (snapshot && typeof snapshot === "object") {
      for (const [key, val] of Object.entries(snapshot)) {
        if (isUserDataKey(key) && typeof val === "string") {
          localStorage.setItem(key, val);
        }
      }
      return Object.keys(snapshot).length > 0;
    }
  } catch (err) {
    console.error("Failed to restore browser snapshot:", err);
  }
  return false;
}

function getStoredMode(): StorageMode | null {
  try {
    const mode = localStorage.getItem(WORKSPACE_MODE_KEY);
    if (mode === "folder" || mode === "browser") return mode;
    if (localStorage.getItem(WORKSPACE_BYPASSED_KEY) === "true") return "browser";
  } catch {}
  return null;
}

interface WorkspaceContextType {
  isSupported: boolean;
  isReady: boolean;
  needsPermission: boolean;
  storageMode: StorageMode;
  workspaceName: string | null;
  selectFolder: () => Promise<void>;
  changeFolder: () => Promise<void>;
  switchToBrowserStorage: () => Promise<void>;
  flushToFolder: () => Promise<void>;
  requestPermission: () => Promise<void>;
  writeMedia: (key: string, data: Blob | ArrayBuffer) => Promise<void>;
  readMediaAsBlob: (key: string) => Promise<Blob | null>;
  readMediaAsArrayBuffer: (key: string) => Promise<ArrayBuffer | null>;
  deleteMedia: (key: string) => Promise<void>;
  listMediaKeys: () => Promise<string[]>;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const isSupported = typeof window !== "undefined" && "showDirectoryPicker" in window;
  const [dirHandle, setDirHandle] = useState<any>(null);
  const [workspaceName, setWorkspaceName] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>(() => {
    if (!isSupported) return "browser";
    return getStoredMode() === "browser" ? "browser" : "folder";
  });
  const [isReady, setIsReady] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isBypassed, setIsBypassed] = useState(() => {
    try {
      return getStoredMode() === "browser";
    } catch {
      return false;
    }
  });

  const isSwitchingRef = useRef(false);
  const folderHasDataFileRef = useRef(false);
  const lastDataStringRef = useRef("");

  const loadWorkspace = async (handle: any, skipOverwrite = false) => {
    if (skipOverwrite) {
      try {
        await handle.getFileHandle("jee-data.json");
        folderHasDataFileRef.current = true;
      } catch {
        folderHasDataFileRef.current = false;
      }
      lastDataStringRef.current = JSON.stringify(collectLocalStorageForSync(), null, 2);
      setIsReady(true);
      return;
    }

    const { found, data } = await readFolderData(handle);
    folderHasDataFileRef.current = found;

    // Strictly replace user data keys so previous folder/browser data never leaks in
    clearUserDataFromLocalStorage();
    if (found) {
      const hasSession = Boolean(
        localStorage.getItem("user") ||
          localStorage.getItem("jee_user") ||
          localStorage.getItem("jee_current_user")
      );
      applyDataToLocalStorage(data, hasSession);
    }

    lastDataStringRef.current = found
      ? JSON.stringify(collectLocalStorageForSync(), null, 2)
      : "";
    setIsReady(true);
  };

  // On Mount: Check saved storage mode and existing folder handle
  useEffect(() => {
    if (!isSupported) {
      setStorageMode("browser");
      setIsBypassed(true);
      setIsReady(true);
      setIsLoading(false);
      return;
    }

    const savedMode = getStoredMode();
    if (savedMode === "browser") {
      setStorageMode("browser");
      setIsBypassed(true);
      setIsReady(true);
      setIsLoading(false);
      return;
    }

    idbGet(WORKSPACE_HANDLE_KEY)
      .then(async (handle: any) => {
        if (handle) {
          if (typeof handle.queryPermission !== "function") {
            console.warn("Corrupted workspace handle found in IDB. Ignoring.");
            setIsLoading(false);
            return;
          }
          setDirHandle(handle);
          setWorkspaceName(handle.name || null);
          setStorageMode("folder");
          try {
            const perm = await handle.queryPermission({ mode: "readwrite" });
            if (perm === "granted") {
              const skipOverwrite = sessionStorage.getItem("jee_skip_folder_load_once") === "true";
              if (skipOverwrite) {
                sessionStorage.removeItem("jee_skip_folder_load_once");
              }
              await loadWorkspace(handle, skipOverwrite);
            } else {
              setNeedsPermission(true);
            }
          } catch (permErr) {
            console.error("Failed to query permission for workspace handle:", permErr);
            setNeedsPermission(true);
          }
        }
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load workspace handle from IndexedDB:", err);
        setIsLoading(false);
      });
  }, [isSupported]);

  // Sync Loop (only active in folder mode)
  useEffect(() => {
    if (!isReady || storageMode !== "folder" || !dirHandle) return;

    const syncNow = async () => {
      if (isSwitchingRef.current) return;
      try {
        // Don't prematurely create jee-data.json in a brand new empty folder
        if (!folderHasDataFileRef.current && !hasAnyUserData()) {
          return;
        }
        const data = collectLocalStorageForSync();
        const dataString = JSON.stringify(data, null, 2);

        if (dataString !== lastDataStringRef.current) {
          const fileHandle = await dirHandle.getFileHandle("jee-data.json", { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(dataString);
          await writable.close();
          folderHasDataFileRef.current = true;
          lastDataStringRef.current = dataString;
        }
      } catch (err) {
        console.error("Workspace sync error", err);
      }
    };

    const interval = setInterval(syncNow, 2000);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        void syncNow();
      }
    };
    const onImmediateFlush = () => {
      void syncNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("jee-workspace-flush", onImmediateFlush);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("jee-workspace-flush", onImmediateFlush);
    };
  }, [isReady, storageMode, dirHandle]);

  // Also keep Browser IndexedDB snapshot synced immediately on AI/app mutations
  useEffect(() => {
    if (storageMode !== "browser" || !isReady) return;
    const onBrowserFlush = () => {
      void saveBrowserSnapshot();
    };
    window.addEventListener("jee-workspace-flush", onBrowserFlush);
    return () => window.removeEventListener("jee-workspace-flush", onBrowserFlush);
  }, [storageMode, isReady]);

  const bypassWorkspace = () => {
    try {
      localStorage.setItem(WORKSPACE_BYPASSED_KEY, "true");
      localStorage.setItem(WORKSPACE_MODE_KEY, "browser");
    } catch {}
    setStorageMode("browser");
    setDirHandle(null);
    setWorkspaceName(null);
    setIsBypassed(true);
    setIsReady(true);
  };

  // Used on initial setup screen
  const selectFolder = async () => {
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: "readwrite" });
      await idbSet(WORKSPACE_HANDLE_KEY, handle);
      setDirHandle(handle);
      setWorkspaceName(handle.name || null);
      setStorageMode("folder");
      setNeedsPermission(false);
      try {
        localStorage.removeItem(WORKSPACE_BYPASSED_KEY);
        localStorage.setItem(WORKSPACE_MODE_KEY, "folder");
      } catch {}
      setIsBypassed(false);
      await loadWorkspace(handle, false);
    } catch (e) {
      console.error("User cancelled or failed to select directory.", e);
    }
  };

  // Used from Admin Panel to switch between folders OR from Browser Storage to a Local Folder
  const changeFolder = async () => {
    let newHandle: any;
    try {
      newHandle = await (window as any).showDirectoryPicker({ mode: "readwrite" });
    } catch (e) {
      // User cancelled picker — leave current workspace untouched
      console.error("User cancelled or failed to select directory.", e);
      return;
    }

    // If user picked the exact same folder they are already using, no switch needed
    if (storageMode === "folder" && dirHandle && typeof dirHandle.isSameEntry === "function") {
      try {
        const same = await dirHandle.isSameEntry(newHandle);
        if (same) return;
      } catch {}
    }

    isSwitchingRef.current = true;
    try {
      // 1. Save current workspace's latest state to its own home BEFORE leaving
      if (storageMode === "folder" && dirHandle) {
        try {
          const perm = await dirHandle.queryPermission?.({ mode: "readwrite" });
          if (perm === "granted") {
            await flushDataToHandle(dirHandle, false);
          }
        } catch (err) {
          console.warn("Could not flush previous folder before switch:", err);
        }
      } else if (storageMode === "browser") {
        await saveBrowserSnapshot();
      }

      // 2. Bind the new folder handle & update mode metadata
      await idbSet(WORKSPACE_HANDLE_KEY, newHandle);
      try {
        localStorage.removeItem(WORKSPACE_BYPASSED_KEY);
        localStorage.setItem(WORKSPACE_MODE_KEY, "folder");
      } catch {}

      // 3. Strictly wipe previous user data from localStorage (preserving active login session)
      clearUserDataFromLocalStorage();

      // 4. Load ONLY the new folder's own data (if any)
      const { found, data } = await readFolderData(newHandle);
      if (found) {
        applyDataToLocalStorage(data, true);
        sessionStorage.removeItem(SKIP_GOAL_PROMPT_KEY);
      } else {
        // Newly created / empty folder: stay clean and don't force goal popup over Admin Panel
        sessionStorage.setItem(SKIP_GOAL_PROMPT_KEY, "true");
      }

      // 5. Tell the reloaded page we just loaded the new folder cleanly
      sessionStorage.setItem("jee_skip_folder_load_once", "true");
      window.location.reload();
    } catch (err) {
      isSwitchingRef.current = false;
      console.error("Failed to switch folder:", err);
    }
  };

  // Used from Admin Panel to switch from Local Folder to Browser Storage
  const switchToBrowserStorage = async () => {
    isSwitchingRef.current = true;
    try {
      // 1. Flush current folder so its data stays intact in that folder
      if (storageMode === "folder" && dirHandle) {
        try {
          const perm = await dirHandle.queryPermission?.({ mode: "readwrite" });
          if (perm === "granted") {
            await flushDataToHandle(dirHandle, false);
          }
        } catch (err) {
          console.warn("Could not flush folder before switching to browser storage:", err);
        }
      }

      // 2. Switch mode metadata & clear active folder handle
      await idbDelete(WORKSPACE_HANDLE_KEY);
      try {
        localStorage.setItem(WORKSPACE_BYPASSED_KEY, "true");
        localStorage.setItem(WORKSPACE_MODE_KEY, "browser");
      } catch {}

      // 3. Clear folder user data from localStorage and restore browser snapshot if one existed
      clearUserDataFromLocalStorage();
      const restored = await restoreBrowserSnapshot();
      if (!restored && !localStorage.getItem("jee_selected_goal")) {
        sessionStorage.setItem(SKIP_GOAL_PROMPT_KEY, "true");
      } else {
        sessionStorage.removeItem(SKIP_GOAL_PROMPT_KEY);
      }

      sessionStorage.removeItem("jee_skip_folder_load_once");
      window.location.reload();
    } catch (err) {
      isSwitchingRef.current = false;
      console.error("Failed to switch to browser storage:", err);
    }
  };

  const flushToFolder = useCallback(async () => {
    if (storageMode !== "folder" || !dirHandle) return;
    const written = await flushDataToHandle(dirHandle, true);
    if (written !== null) {
      folderHasDataFileRef.current = true;
      lastDataStringRef.current = written;
    }
  }, [storageMode, dirHandle]);

  const requestPermission = async () => {
    if (!dirHandle) return;
    try {
      const perm = await dirHandle.requestPermission({ mode: "readwrite" });
      if (perm === "granted") {
        setNeedsPermission(false);
        const skipOverwrite = sessionStorage.getItem("jee_skip_folder_load_once") === "true";
        if (skipOverwrite) {
          sessionStorage.removeItem("jee_skip_folder_load_once");
        }
        await loadWorkspace(dirHandle, skipOverwrite);
      }
    } catch (e) {
      console.error("Failed to request permission:", e);
    }
  };

  const writeMedia = useCallback(
    async (key: string, data: Blob | ArrayBuffer) => {
      if (!isSupported || storageMode !== "folder" || !dirHandle) {
        await idbSet(key, data);
        return;
      }
      try {
        const mediaDir = await dirHandle.getDirectoryHandle("Media", { create: true });
        const fileHandle = await mediaDir.getFileHandle(key, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(data);
        await writable.close();
      } catch (e) {
        console.error("Failed to write media to local folder:", key, e);
      }
    },
    [isSupported, storageMode, dirHandle]
  );

  // Strictly isolated: in folder mode, never fall back to browser IDB!
  const readMediaAsBlob = useCallback(
    async (key: string): Promise<Blob | null> => {
      if (!isSupported || storageMode !== "folder" || !dirHandle) {
        return (await idbGet<Blob>(key)) ?? null;
      }
      try {
        const mediaDir = await dirHandle.getDirectoryHandle("Media");
        const fileHandle = await mediaDir.getFileHandle(key);
        return await fileHandle.getFile();
      } catch {
        return null;
      }
    },
    [isSupported, storageMode, dirHandle]
  );

  const readMediaAsArrayBuffer = useCallback(
    async (key: string): Promise<ArrayBuffer | null> => {
      if (!isSupported || storageMode !== "folder" || !dirHandle) {
        return (await idbGet<ArrayBuffer>(key)) ?? null;
      }
      try {
        const mediaDir = await dirHandle.getDirectoryHandle("Media");
        const fileHandle = await mediaDir.getFileHandle(key);
        const file = await fileHandle.getFile();
        return await file.arrayBuffer();
      } catch {
        return null;
      }
    },
    [isSupported, storageMode, dirHandle]
  );

  const deleteMedia = useCallback(
    async (key: string) => {
      if (!isSupported || storageMode !== "folder" || !dirHandle) {
        await idbDelete(key);
        return;
      }
      try {
        const mediaDir = await dirHandle.getDirectoryHandle("Media");
        await mediaDir.removeEntry(key);
      } catch {
        // File did not exist in folder
      }
    },
    [isSupported, storageMode, dirHandle]
  );

  const listMediaKeys = useCallback(async (): Promise<string[]> => {
    if (!isSupported || storageMode !== "folder" || !dirHandle) {
      const keys = await idbGetAllKeys();
      return keys.filter((k) => !INTERNAL_IDB_KEYS.has(k));
    }
    try {
      const mediaDir = await dirHandle.getDirectoryHandle("Media");
      const keys: string[] = [];
      for await (const [name, entry] of mediaDir.entries()) {
        if (entry?.kind === "file") keys.push(name);
      }
      return keys;
    } catch {
      return [];
    }
  }, [isSupported, storageMode, dirHandle]);

  // Show loading spinner while loading folder handle state from IndexedDB
  if (isSupported && isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-4 relative overflow-hidden">
        <Loader2 className="h-8 w-8 animate-spin text-primary opacity-80" />
      </div>
    );
  }

  // Render Interceptor UI until workspace is bound
  if (isSupported && !isReady && !isBypassed) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-4 relative overflow-hidden">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative z-10 w-full max-w-md">
          <Card className="p-8 text-center bg-card/80 backdrop-blur-xl border-border shadow-2xl flex flex-col gap-4">
            {needsPermission ? (
              <>
                <div>
                  <ShieldAlert className="h-12 w-12 mx-auto mb-4 text-primary opacity-80" />
                  <h1 className="text-2xl font-bold mb-2">Resume Workspace</h1>
                  <p className="text-muted-foreground text-sm mb-6">
                    Welcome back! Please grant access to your local workspace folder to continue.
                  </p>
                  {dirHandle?.name && (
                    <div className="mb-6 p-3 bg-muted/30 rounded-lg border border-border/50 flex items-center justify-center gap-2 overflow-hidden">
                      <span className="text-[10px] uppercase text-muted-foreground font-bold shrink-0">Location:</span>
                      <span className="text-xs font-mono font-semibold text-primary truncate">...\{dirHandle.name}</span>
                    </div>
                  )}
                </div>
                <Button onClick={requestPermission} className="w-full h-12 font-semibold">Grant Access</Button>
                <Button onClick={selectFolder} variant="outline" className="w-full h-10 text-xs gap-2">
                  <FolderPlus className="h-4 w-4" /> Choose Different Folder
                </Button>
              </>
            ) : (
              <>
                <div>
                  <Database className="h-12 w-12 mx-auto mb-4 text-primary opacity-80" />
                  <h1 className="text-2xl font-bold mb-2">Local Workspace</h1>
                  <p className="text-muted-foreground text-sm mb-6">
                    Select a folder on your PC (e.g. D:\JEE_Data) to save all your PDFs, Media, and site data completely locally.
                  </p>
                </div>
                <Button onClick={selectFolder} className="w-full h-12 font-semibold gap-2">
                  <FolderPlus className="h-5 w-5" /> Select Local Folder
                </Button>
              </>
            )}

            <div className="relative flex items-center py-2 shrink-0">
              <div className="flex-grow border-t border-border"></div>
              <span className="flex-shrink-0 mx-4 text-muted-foreground text-[10px] uppercase tracking-wider font-semibold">Or Bypass</span>
              <div className="flex-grow border-t border-border"></div>
            </div>

            <Button
              variant="outline"
              onClick={bypassWorkspace}
              className="w-full h-11 border-border/60 hover:bg-muted text-muted-foreground hover:text-foreground text-xs transition-all font-medium"
            >
              Use Browser Storage (Offline Only)
            </Button>
          </Card>
        </motion.div>
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider
      value={{
        isSupported,
        isReady: isReady || isBypassed,
        needsPermission,
        storageMode,
        workspaceName,
        selectFolder,
        changeFolder,
        switchToBrowserStorage,
        flushToFolder,
        requestPermission,
        writeMedia,
        readMediaAsBlob,
        readMediaAsArrayBuffer,
        deleteMedia,
        listMediaKeys,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspaceContext() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspaceContext must be used within WorkspaceProvider");
  return context;
}
