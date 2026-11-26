const BASE = import.meta.env.VITE_UPLOADS || "";
export function fileUrl(p) {
  if (!p) return "";
  if (p.startsWith("http")) return p;
  return `${BASE}${p}`;
}