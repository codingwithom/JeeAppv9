/* Smart Cutout AI — Central Application State */

export const state = {
  route: "dashboard",
  theme: localStorage.getItem("scai_theme") || "dark",
  processingMode: localStorage.getItem("scai_proc_mode") || "auto", // auto | gpu | cpu
  statusText: "Detecting hardware",
  hardware: null,
  registry: null,
  modelStatus: {},
  online: navigator.onLine,
  privacyBlocks: [],
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setState(patch) {
  Object.assign(state, patch);
  if (patch.theme) {
    localStorage.setItem("scai_theme", patch.theme);
    document.documentElement.setAttribute("data-theme", patch.theme);
  }
  if (patch.processingMode) {
    localStorage.setItem("scai_proc_mode", patch.processingMode);
  }
  for (const fn of listeners) fn(state);
}
