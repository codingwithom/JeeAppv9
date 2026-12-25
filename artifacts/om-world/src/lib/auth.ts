// OM World local-first auth helper.
// Password is verified against a salted SHA-256 digest (not stored in plaintext).
// When connecting a live backend later, swap verifyCredentials() with your API / Firebase Auth call.

export const OWNER_EMAIL = "omkumar.working@gmail.com";
const PASSWORD_SALT = "om-world-v1:";
const PASSWORD_DIGEST = "730665bf350f40f804a77aee1303fa8e2a9be0f308733866647be8c1ef8ebc31";

const SESSION_KEY = "om_world_session";
const BIOMETRIC_PREFS_KEY = "om_world_biometric_prefs";

export type BiometricMethod = "voice" | "face" | "fingerprint";

export interface BiometricPrefs {
  enforceSecondFactor: boolean;
  enabledMethods: Record<BiometricMethod, boolean>;
  voicePhrase: string;
}

export interface AuthSession {
  email: string;
  name: string;
  loggedInAt: string;
  remember: boolean;
  method: "password" | "password+voice" | "password+face" | "password+fingerprint";
}

export const DEFAULT_BIOMETRIC_PREFS: BiometricPrefs = {
  // Currently paused by user preference (laptop camera quality) — Step 1 email+password only.
  enforceSecondFactor: false,
  enabledMethods: {
    voice: false,
    face: false,
    fingerprint: false,
  },
  voicePhrase: "Welcome back OM",
};

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Minimal pure-JS fallback isn't needed on HTTPS/localhost, return empty so caller reports context error.
  throw new Error("Secure Web Crypto API is unavailable in this browser context.");
}

export async function verifyCredentials(
  email: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return { ok: false, error: "Please enter both email and password." };
  }
  if (normalizedEmail !== OWNER_EMAIL) {
    return { ok: false, error: "Unrecognized email address for this personal workspace." };
  }
  try {
    const digest = await sha256Hex(`${PASSWORD_SALT}${password}`);
    if (digest !== PASSWORD_DIGEST) {
      return { ok: false, error: "Incorrect password. Please try again." };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to verify credentials in this environment.",
    };
  }
}

export function createSession(remember: boolean): AuthSession {
  const session: AuthSession = {
    email: OWNER_EMAIL,
    name: "OM",
    loggedInAt: new Date().toISOString(),
    remember,
    method: "password",
  };
  const payload = JSON.stringify(session);
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    if (remember) {
      localStorage.setItem(SESSION_KEY, payload);
    } else {
      sessionStorage.setItem(SESSION_KEY, payload);
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
  return session;
}

export function loadSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed && parsed.email === OWNER_EMAIL) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function loadBiometricPrefs(): BiometricPrefs {
  try {
    const raw = localStorage.getItem(BIOMETRIC_PREFS_KEY);
    if (!raw) return DEFAULT_BIOMETRIC_PREFS;
    return { ...DEFAULT_BIOMETRIC_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_BIOMETRIC_PREFS;
  }
}

export function saveBiometricPrefs(prefs: BiometricPrefs): void {
  try {
    localStorage.setItem(BIOMETRIC_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}
