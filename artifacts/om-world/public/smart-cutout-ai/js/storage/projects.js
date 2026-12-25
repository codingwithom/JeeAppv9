/* Smart Cutout AI — Local Project History Store (IndexedDB) */
import { idbDelete, idbGetAll, idbPut } from "./database.js";

export async function saveProjectRecord({ name, type, width, height, modelUsed, notes = "" }) {
  const rec = {
    id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    type, // "image" | "video"
    width,
    height,
    modelUsed,
    notes,
    updatedAt: new Date().toISOString(),
  };
  await idbPut("projects", rec);
  return rec;
}

export async function listProjects() {
  const all = await idbGetAll("projects");
  return all.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}

export async function deleteProject(id) {
  return idbDelete("projects", id);
}
