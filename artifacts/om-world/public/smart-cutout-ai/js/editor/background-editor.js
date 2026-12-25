/* Smart Cutout AI — Background Presets & Custom Image Loader */
export const BACKGROUND_PRESETS = [
  { id: "transparent", label: "Transparent", type: "transparent" },
  { id: "white", label: "White", type: "solid", color: "#FFFFFF" },
  { id: "charcoal", label: "Charcoal", type: "solid", color: "#18181B" },
  { id: "azure", label: "Azure", type: "solid", color: "#2563EB" },
  { id: "emerald", label: "Green Screen", type: "solid", color: "#00B140" },
  { id: "grad-sunset", label: "Sunset", type: "gradient", from: "#F97316", to: "#EC4899" },
  { id: "grad-indigo", label: "Studio Blue", type: "gradient", from: "#3B82F6", to: "#8B5CF6" },
  { id: "blur", label: "Bokeh Blur", type: "blur", blur: 14 },
];

export async function loadLocalBackgroundImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode background image"));
      el.src = url;
    });
    return { type: "image", label: file.name, imageEl: img };
  } finally {
    URL.revokeObjectURL(url);
  }
}
