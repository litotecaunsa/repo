// ==========================================================================
// Carga de datos y utilidades para Litoteca UNSA
// ==========================================================================

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function rockTypeColor(tipo) {
  const t = String(tipo || "").toLowerCase();
  if (t.includes("sedimentaria")) return "#16a34a";
  if (t.includes("ígnea") || t.includes("ignea")) return "#dc2626";
  if (t.includes("metamórfica") || t.includes("metamorfica")) return "#9333ea";
  return "#0284c7";
}

export function boxBadgeClass(fullname) {
  const v = String(fullname || "").trim().toUpperCase();
  if (v.startsWith("R")) return "box-R";
  if (v.startsWith("V")) return "box-V";
  if (v.startsWith("A")) return "box-A";
  return "box-default";
}

export function boxBadgeHex(fullname) {
  const v = String(fullname || "").trim().toUpperCase();
  if (v.startsWith("R")) return [211, 47, 47];
  if (v.startsWith("V")) return [46, 125, 50];
  if (v.startsWith("A")) return [21, 101, 192];
  return [100, 116, 139];
}

export function boxGroupName(fullname) {
  const v = String(fullname || "").trim().toUpperCase();
  if (v.startsWith("R")) return "Rojo (R)";
  if (v.startsWith("V")) return "Verde (V)";
  if (v.startsWith("A")) return "Azul (A)";
  return "Otros / S/D";
}

export function uniqueSorted(items) {
  return [...new Set(items.filter((v) => v !== null && v !== undefined && String(v).trim() !== ""))]
    .sort((a, b) => String(a).localeCompare(String(b), "es"));
}

class LitotecaStore {
  constructor() {
    this.meta = null;
    this.muestras = [];
    this.byCode = new Map();
  }

  async _fetchJson(path, bust = "") {
    const url = bust ? `${path}?v=${encodeURIComponent(bust)}` : path;
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status} al leer ${path}`);
    return res.json();
  }

  async init() {
    const meta = await this._fetchJson("data/meta.json", String(Date.now()));
    this.meta = meta;
    const muestras = await this._fetchJson("data/muestras.json", meta.data_hash || "1");
    this.muestras = muestras;
    this.byCode = new Map(muestras.map((m) => [m.codigo, m]));
    return this;
  }
}

export const store = new LitotecaStore();
