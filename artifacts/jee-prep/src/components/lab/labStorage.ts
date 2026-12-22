/**
 * LocalStorage persistence for Interactive Learning Lab preferences,
 * favourites, recently used simulators, and learning progress.
 */

const KEYS = {
  favourites: "jee_lab_favourites_v1",
  recents: "jee_lab_recents_v1",
  progress: "jee_lab_progress_v1",
};

export interface LabProgress {
  explored: string[];
  challengesCompleted: Record<string, string[]>; // simId -> completed challenge ids
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, val: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function getLabFavourites(): string[] {
  return readJson<string[]>(KEYS.favourites, []);
}

export function toggleLabFavourite(id: string): string[] {
  const cur = getLabFavourites();
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
  writeJson(KEYS.favourites, next);
  return next;
}

export function getLabRecents(): string[] {
  return readJson<string[]>(KEYS.recents, []);
}

export function recordLabRecent(id: string): string[] {
  const cur = getLabRecents().filter((x) => x !== id);
  const next = [id, ...cur].slice(0, 6);
  writeJson(KEYS.recents, next);
  return next;
}

export function getLabProgress(): LabProgress {
  return readJson<LabProgress>(KEYS.progress, { explored: [], challengesCompleted: {} });
}

export function markLabExplored(id: string): LabProgress {
  const cur = getLabProgress();
  if (cur.explored.includes(id)) return cur;
  const next: LabProgress = { ...cur, explored: [...cur.explored, id] };
  writeJson(KEYS.progress, next);
  return next;
}

export function markChallengeDone(simId: string, challengeId: string): LabProgress {
  const cur = getLabProgress();
  const existing = cur.challengesCompleted[simId] ?? [];
  if (existing.includes(challengeId)) return cur;
  const next: LabProgress = {
    explored: cur.explored.includes(simId) ? cur.explored : [...cur.explored, simId],
    challengesCompleted: {
      ...cur.challengesCompleted,
      [simId]: [...existing, challengeId],
    },
  };
  writeJson(KEYS.progress, next);
  return next;
}
