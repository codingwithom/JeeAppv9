/* Smart Cutout AI — Hash Router */
import { setState } from "./state.js";

const VALID_ROUTES = ["dashboard", "image", "video", "models", "privacy"];

export function initRouter() {
  const sync = () => {
    const raw = (window.location.hash || "#dashboard").replace(/^#/, "").toLowerCase();
    const route = VALID_ROUTES.includes(raw) ? raw : "dashboard";
    setState({ route });
  };
  window.addEventListener("hashchange", sync);
  sync();
}

export function navigate(route) {
  if (!VALID_ROUTES.includes(route)) return;
  window.location.hash = `#${route}`;
}
