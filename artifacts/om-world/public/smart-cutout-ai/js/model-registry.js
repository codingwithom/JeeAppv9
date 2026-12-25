/* Smart Cutout AI — Model Registry Loader */

let cachedRegistry = null;

export async function loadModelRegistry(url = "./models/model-registry.json") {
  if (cachedRegistry) return cachedRegistry;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load model registry (${res.status})`);
  cachedRegistry = await res.json();
  return cachedRegistry;
}

export function findModelById(registry, id) {
  return registry?.models?.find((m) => m.id === id) || null;
}

export function getModelsForSubject(registry, subject) {
  if (!registry?.models) return [];
  const key = String(subject || "").toLowerCase();
  return registry.models.filter((m) =>
    m.supportedSubjects.some((s) => s.toLowerCase() === key)
  );
}
