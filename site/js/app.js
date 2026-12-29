// ==========================================================================
// Litoteca UNSA · SPA moderna (Catálogo en tarjetas + Modal 3D + Mapa + Stats)
// ==========================================================================

import {
  boxBadgeClass,
  boxGroupName,
  escapeHtml,
  rockTypeColor,
  store,
  uniqueSorted,
} from "./data.js";
import { exportMuestraPdf } from "./exports.js";

const TEAM = [
  "Emiliano Romero", "Álvaro Rodríguez", "Camila Leiva", "Sonia Tapia",
  "Ana Rebuffi", "Martina Contreras", "Julieta Vargas", "Nahuel Díaz",
  "Ernestina Elena", "Julieta Cancinos", "Gastón Maidana", "Lourdes Isasmendi",
  "Fabiola Cruz", "Gastón Santillán", "Agustín Beleizán",
];

const $ = (id) => document.getElementById(id);

const state = {
  view: "catalogo",
  filtered: [],
  page: 1,
  pageSize: 24,
  charts: {},
  statsReady: false,
};

let map = null;
let clusterLayer = null;
let highlightRing = null;
let baseLayers = {};
let markersByCode = new Map();
let toastTimer = null;

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
}

function isDark() {
  return document.documentElement.getAttribute("data-theme") === "dark";
}

function updateThemeIcon() {
  $("themeIcon").innerHTML = isDark()
    ? '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
}

function toggleTheme() {
  const next = isDark() ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem("lito_theme", next); } catch {}
  updateThemeIcon();
  if (state.view === "estadisticas") renderStats();
}

function populateSelect(el, values, placeholder) {
  const prev = el.value;
  el.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` +
    values.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
  if (values.includes(prev)) el.value = prev;
}

// ---------------- Navegación ----------------
function switchView(view, { skipMapFit = false } = {}) {
  state.view = view;
  document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  document.querySelectorAll(".section-view").forEach((s) => s.classList.toggle("hidden", s.id !== `view-${view}`));

  if (view === "mapa") {
    if (!map) {
      initMap();
      renderMapMarkers({ fit: !skipMapFit });
    } else {
      map.invalidateSize();
      setTimeout(() => map.invalidateSize(), 60);
    }
  }
  if (view === "estadisticas" && !state.statsReady) {
    renderStats();
  }
  if (!location.hash.startsWith("#muestra=")) {
    try { history.replaceState(null, "", `#${view}`); } catch {}
  }
}

// ---------------- Filtros en cascada + Búsqueda ----------------
function getBaseFilteredForCascades() {
  const only3d = $("f3d").checked;
  const onlyGeo = $("fGeo").checked;
  const onlyFoto = $("fFoto").checked;
  const q = $("searchInput").value.trim().toLowerCase();

  return store.muestras.filter((m) => {
    if (only3d && !m.sketchfab_id) return false;
    if (onlyGeo && (m.lat === null || m.lon === null)) return false;
    if (onlyFoto && !m.img_thumb) return false;
    if (q) {
      const hay = `${m.codigo} ${m.fullname} ${m.tipo} ${m.subtipo} ${m.roca} ${m.color} ${m.observaciones}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function applyFilters({ resetPage = true } = {}) {
  const qRaw = $("searchInput").value;
  $("searchClear").classList.toggle("hidden", !qRaw);

  let pool = getBaseFilteredForCascades();
  populateSelect($("fTipo"), uniqueSorted(pool.map((m) => m.tipo)), "Todos");

  const tipo = $("fTipo").value;
  if (tipo) pool = pool.filter((m) => m.tipo === tipo);
  populateSelect($("fSubtipo"), uniqueSorted(pool.map((m) => m.subtipo)), "Todos");

  const subtipo = $("fSubtipo").value;
  if (subtipo) pool = pool.filter((m) => m.subtipo === subtipo);
  populateSelect($("fRoca"), uniqueSorted(pool.map((m) => m.roca)), "Todas");

  const roca = $("fRoca").value;
  if (roca) pool = pool.filter((m) => m.roca === roca);

  state.filtered = pool;
  if (resetPage) state.page = 1;
  renderCatalog();
}

function resetFilters() {
  $("searchInput").value = "";
  $("fTipo").value = "";
  $("fSubtipo").value = "";
  $("fRoca").value = "";
  $("f3d").checked = false;
  $("fGeo").checked = false;
  $("fFoto").checked = false;
  applyFilters();
}

// ---------------- Catálogo en tarjetas ----------------
function renderCatalog() {
  const list = state.filtered;
  const total = list.length;
  state.pageSize = Number($("pageSize").value) || 24;
  const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;

  const start = (state.page - 1) * state.pageSize;
  const end = Math.min(start + state.pageSize, total);
  const slice = list.slice(start, end);

  $("catalogCount").innerHTML = `Mostrando <strong>${total ? `${start + 1}–${end}` : 0}</strong> de <strong>${total.toLocaleString("es-AR")}</strong> muestras`;
  $("catalogPageInfo").textContent = totalPages > 1 ? `Página ${state.page} de ${totalPages}` : "";

  const grid = $("sampleGrid");
  if (!slice.length) {
    grid.innerHTML = `<div class="card empty-state" style="grid-column:1 / -1;">No se encontraron muestras con esos filtros.</div>`;
    $("pagination").innerHTML = "";
    return;
  }

  grid.innerHTML = slice.map((m) => {
    const thumb = m.img_thumb
      ? `<img src="${escapeHtml(m.img_thumb)}" alt="Muestra ${escapeHtml(m.codigo)}" loading="lazy" />`
      : `<div class="thumb-placeholder"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg><span>Sin fotografía</span></div>`;
    const badges = [
      m.sketchfab_id ? `<span class="corner-pill p3d">3D</span>` : "",
      m.lat !== null && m.lon !== null ? `<span class="corner-pill pgps">GPS</span>` : "",
    ].join("");
    const boxHtml = m.fullname
      ? `<span class="box-badge ${boxBadgeClass(m.fullname)}">${escapeHtml(m.fullname)}</span>`
      : "";
    const tipoColor = rockTypeColor(m.tipo);

    return `
      <article class="sample-card" data-open-code="${escapeHtml(m.codigo)}" tabindex="0" role="button">
        <div class="sample-thumb-wrap">
          ${thumb}
          ${badges ? `<div class="card-corner-badges">${badges}</div>` : ""}
        </div>
        <div class="sample-card-body">
          <div class="sample-head-row">
            <span class="sample-code">${escapeHtml(m.codigo)}</span>
            ${boxHtml}
          </div>
          <div class="sample-rock">${escapeHtml(m.roca || "Sin clasificación")}</div>
          <div class="sample-tags">
            ${m.tipo ? `<span class="type-pill" style="background:${tipoColor};">${escapeHtml(m.tipo)}</span>` : ""}
            ${m.subtipo ? `<span class="sub-pill">${escapeHtml(m.subtipo)}</span>` : ""}
          </div>
          ${m.observaciones ? `<div class="sample-obs-snippet">${escapeHtml(m.observaciones)}</div>` : ""}
        </div>
      </article>
    `;
  }).join("");

  // Paginación
  const pag = $("pagination");
  if (totalPages <= 1) {
    pag.innerHTML = "";
    return;
  }
  pag.innerHTML = `
    <button class="btn btn-sm" type="button" data-page="1" ${state.page === 1 ? "disabled" : ""}>«</button>
    <button class="btn btn-sm" type="button" data-page="${state.page - 1}" ${state.page === 1 ? "disabled" : ""}>Anterior</button>
    <span class="card-caption tabular" style="padding:0 6px;">Página <strong>${state.page}</strong> / ${totalPages}</span>
    <button class="btn btn-sm" type="button" data-page="${state.page + 1}" ${state.page === totalPages ? "disabled" : ""}>Siguiente</button>
    <button class="btn btn-sm" type="button" data-page="${totalPages}" ${state.page === totalPages ? "disabled" : ""}>»</button>
  `;
}

// ---------------- Modal de Muestra ----------------
function openSampleModal(code, updateHash = true) {
  const m = store.byCode.get(String(code).toUpperCase());
  if (!m) return;

  $("modalTitle").textContent = `Muestra ${m.codigo}`;
  const badge = $("modalBoxBadge");
  if (m.fullname) {
    badge.textContent = m.fullname;
    badge.className = `box-badge ${boxBadgeClass(m.fullname)}`;
  } else {
    badge.className = "box-badge hidden";
  }

  const photoHtml = m.img_full || m.img_original
    ? `
      <div>
        <div class="modal-photo-box" id="modalPhotoBox">
          <img src="${escapeHtml(m.img_full || m.img_original)}" alt="Muestra ${escapeHtml(m.codigo)}" />
        </div>
        <div class="photo-caption-link">
          <span>Tocá la foto para ampliar</span>
          <a href="${escapeHtml(m.img_original)}" target="_blank" rel="noopener">Alta resolución ↗</a>
        </div>
      </div>
    `
    : `<div class="modal-photo-box" style="cursor:default;"><div class="thumb-placeholder"><span>Muestra sin fotografía registrada</span></div></div>`;

  const sedHtml = m.sed
    ? `
      <div class="sed-box">
        <h4>Características sedimentarias</h4>
        <div class="sed-grid">
          <div class="sed-item"><strong>Textura</strong>${escapeHtml(m.sed.textura || "—")}</div>
          <div class="sed-item"><strong>Estructura</strong>${escapeHtml(m.sed.estructura || "—")}</div>
          <div class="sed-item"><strong>Mineral primario</strong>${escapeHtml(m.sed.mineral_pri || "—")}</div>
          <div class="sed-item"><strong>Mineral secundario</strong>${escapeHtml(m.sed.mineral_secu || "—")}</div>
        </div>
        <div class="sed-components">
          <div class="sed-chip"><strong>Clasto</strong>${escapeHtml(m.sed.clasto || "—")}</div>
          <div class="sed-chip"><strong>Matriz</strong>${escapeHtml(m.sed.matriz || "—")}</div>
          <div class="sed-chip"><strong>Cemento</strong>${escapeHtml(m.sed.cemento || "—")}</div>
        </div>
      </div>
    `
    : "";

  const coordsText = m.lat !== null && m.lon !== null
    ? `${Number(m.lat).toFixed(5)}, ${Number(m.lon).toFixed(5)}`
    : "No georreferenciada";

  $("modalBody").innerHTML = `
    <div class="modal-grid">
      ${photoHtml}
      <div>
        <dl class="detail-list">
          <dt>Tipo</dt><dd><span class="type-pill" style="background:${rockTypeColor(m.tipo)};">${escapeHtml(m.tipo || "—")}</span></dd>
          <dt>Subtipo</dt><dd>${escapeHtml(m.subtipo || "—")}</dd>
          <dt>Roca</dt><dd><strong>${escapeHtml(m.roca || "—")}</strong></dd>
          <dt>Color</dt><dd>${escapeHtml(m.color || "—")}</dd>
          <dt>Coordenadas</dt><dd class="tabular">${escapeHtml(coordsText)}</dd>
        </dl>
        <div style="font-size:0.86rem;color:var(--text-secondary);">
          <strong style="color:var(--text);">Observaciones:</strong><br />
          ${escapeHtml(m.observaciones || "Sin observaciones particulares.")}
        </div>
        ${sedHtml}
      </div>
    </div>

    <div id="viewer3dHost"></div>

    <div class="modal-actions">
      <button id="btnModalPdf" class="btn btn-primary" type="button">Descargar Ficha PDF</button>
      ${m.sketchfab_id ? `<button id="btnModal3d" class="btn btn-dark" type="button">Ver en 3D (Sketchfab)</button>` : ""}
      ${m.lat !== null && m.lon !== null ? `<button id="btnModalMap" class="btn" type="button">Ubicar en Mapa</button>` : ""}
      <button id="btnModalShare" class="btn" type="button">Copiar enlace</button>
    </div>
  `;

  $("sampleModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";

  if (updateHash) {
    try { history.replaceState(null, "", `#muestra=${encodeURIComponent(m.codigo)}`); } catch {}
  }

  // Lightbox
  if ($("modalPhotoBox") && (m.img_full || m.img_original)) {
    $("modalPhotoBox").addEventListener("click", () => {
      $("lightboxImg").src = m.img_original || m.img_full;
      $("lightboxCaption").textContent = `Muestra ${m.codigo}${m.roca ? ` · ${m.roca}` : ""}${m.fullname ? ` (${m.fullname})` : ""}`;
      $("lightbox").classList.remove("hidden");
    });
  }

  // Visor 3D on-demand (ahorra datos móviles)
  if ($("btnModal3d")) {
    $("btnModal3d").addEventListener("click", () => {
      const host = $("viewer3dHost");
      if (host.innerHTML) {
        host.innerHTML = "";
        $("btnModal3d").textContent = "Ver en 3D (Sketchfab)";
      } else {
        host.innerHTML = `
          <div class="viewer-3d-wrap">
            <iframe
              title="Visor 3D muestra ${escapeHtml(m.codigo)}"
              src="https://sketchfab.com/models/${encodeURIComponent(m.sketchfab_id)}/embed?autostart=1"
              allow="autoplay; fullscreen; xr-spatial-tracking"
              allowfullscreen>
            </iframe>
          </div>
        `;
        $("btnModal3d").textContent = "Ocultar Vista 3D";
      }
    });
  }

  // Ubicar en mapa
  if ($("btnModalMap")) {
    $("btnModalMap").addEventListener("click", () => {
      closeSampleModal();
      $("mapTipoFilter").value = "";
      switchView("mapa", { skipMapFit: true });
      requestAnimationFrame(() => {
        setTimeout(() => focusSampleOnMap(m.codigo), 80);
      });
    });
  }

  // Copiar enlace directo
  $("btnModalShare").addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}#muestra=${encodeURIComponent(m.codigo)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Enlace copiado: ${m.codigo}`);
    } catch {
      showToast(url);
    }
  });

  // PDF institucional
  $("btnModalPdf").addEventListener("click", async () => {
    const btn = $("btnModalPdf");
    btn.disabled = true;
    btn.textContent = "Generando PDF...";
    try {
      await exportMuestraPdf(m);
      showToast(`Ficha PDF de ${m.codigo} descargada.`);
    } catch (err) {
      showToast(`Error al generar PDF: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "Descargar Ficha PDF";
    }
  });
}

function closeSampleModal() {
  $("sampleModal").classList.add("hidden");
  $("viewer3dHost") && ($("viewer3dHost").innerHTML = "");
  document.body.style.overflow = "";
  if (location.hash.startsWith("#muestra=")) {
    try { history.replaceState(null, "", `#${state.view}`); } catch {}
  }
}

// ---------------- Mapa Leaflet ----------------
function initMap() {
  const argenmap = L.tileLayer(
    "https://wms.ign.gob.ar/geoserver/gwc/service/tms/1.0.0/capabaseargenmap@EPSG%3A3857@png/{z}/{x}/{-y}.png",
    { attribution: "IGN Argenmap", maxZoom: 20, maxNativeZoom: 18 }
  );
  const googleSat = L.tileLayer(
    "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
    { attribution: "Google Satelital", maxZoom: 20, maxNativeZoom: 18 }
  );
  const googleHybrid = L.tileLayer(
    "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
    { attribution: "Google Híbrido", maxZoom: 20, maxNativeZoom: 18 }
  );
  const googleTerrain = L.tileLayer(
    "https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}",
    { attribution: "Google Terreno", maxZoom: 20, maxNativeZoom: 18 }
  );

  baseLayers = {
    "Argenmap (IGN)": argenmap,
    "Google Satelital": googleSat,
    "Google Híbrido": googleHybrid,
    "Google Terreno": googleTerrain,
  };

  map = L.map("mainMap", {
    center: [-24.728, -65.412],
    zoom: 7,
    maxZoom: 20,
    layers: [argenmap],
  });

  L.control.layers(baseLayers, null, { position: "topright" }).addTo(map);

  const legend = L.control({ position: "bottomright" });
  legend.onAdd = () => {
    const div = L.DomUtil.create("div", "map-legend");
    div.innerHTML = `
      <strong>Tipo de roca</strong>
      <div class="legend-row"><span class="legend-dot" style="background:#16a34a;"></span>Sedimentaria</div>
      <div class="legend-row"><span class="legend-dot" style="background:#dc2626;"></span>Ígnea</div>
      <div class="legend-row"><span class="legend-dot" style="background:#9333ea;"></span>Metamórfica</div>
      <div class="legend-row"><span class="legend-dot" style="background:#0284c7;"></span>Otros</div>
    `;
    return div;
  };
  legend.addTo(map);

  clusterLayer = L.markerClusterGroup({ maxClusterRadius: 38 });
  map.addLayer(clusterLayer);
}

function clearHighlight() {
  if (highlightRing && map) {
    map.removeLayer(highlightRing);
    highlightRing = null;
  }
}

function renderMapMarkers({ fit = true } = {}) {
  if (!map || !clusterLayer) return;
  clusterLayer.clearLayers();
  markersByCode.clear();

  const tipoFilter = $("mapTipoFilter").value;
  const geoList = store.muestras.filter(
    (m) => m.lat !== null && m.lon !== null && (!tipoFilter || m.tipo === tipoFilter)
  );
  $("mapCaption").textContent = `${geoList.length} muestras georreferenciadas mostradas · Tocá un punto para ver la ficha`;

  // Jitter determinista suave para coordenadas idénticas
  const seen = new Map();
  const bounds = [];

  for (const m of geoList) {
    const coordKey = `${m.lat.toFixed(5)},${m.lon.toFixed(5)}`;
    const idx = seen.get(coordKey) || 0;
    seen.set(coordKey, idx + 1);
    const angle = idx * 2.39996;
    const rad = idx > 0 ? 0.00018 * Math.sqrt(idx) : 0;
    const lat = m.lat + rad * Math.sin(angle);
    const lon = m.lon + rad * Math.cos(angle);

    const marker = L.circleMarker([lat, lon], {
      radius: 8,
      color: "#ffffff",
      weight: 2,
      fillColor: rockTypeColor(m.tipo),
      fillOpacity: 0.92,
    });

    const thumbHtml = m.img_thumb
      ? `<img class="popup-thumb" src="${escapeHtml(m.img_thumb)}" alt="Foto" loading="lazy" />`
      : "";
    marker.bindPopup(`
      <div class="popup-box">
        <div class="popup-title">Muestra ${escapeHtml(m.codigo)}</div>
        <div class="popup-row"><strong>Tipo:</strong> ${escapeHtml(m.tipo || "—")}</div>
        <div class="popup-row"><strong>Roca:</strong> ${escapeHtml(m.roca || "—")}</div>
        <div class="popup-row"><strong>Caja:</strong> ${escapeHtml(m.fullname || "—")}</div>
        ${thumbHtml}
        <button class="popup-btn" type="button" data-popup-code="${escapeHtml(m.codigo)}">Ver ficha completa</button>
      </div>
    `, { maxWidth: 230 });

    clusterLayer.addLayer(marker);
    markersByCode.set(m.codigo, marker);
    bounds.push([lat, lon]);
  }

  if (fit && bounds.length) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
}

function activateBaseLayer(name) {
  if (!map || !baseLayers[name]) return;
  for (const [key, layer] of Object.entries(baseLayers)) {
    if (key === name) {
      if (!map.hasLayer(layer)) map.addLayer(layer);
    } else if (map.hasLayer(layer)) {
      map.removeLayer(layer);
    }
  }
}

function focusSampleOnMap(code) {
  if (!map || !clusterLayer) return;
  map.invalidateSize();
  clearHighlight();
  // Al hacer zoom cercano en una muestra, activamos Google Híbrido para ver relieve/afloramiento
  activateBaseLayer("Google Híbrido");
  renderMapMarkers({ fit: false });

  const key = String(code).trim().toUpperCase();
  const marker = markersByCode.get(key);
  if (!marker) {
    showToast(`La muestra ${key} no tiene coordenadas válidas.`);
    return;
  }

  const targetLatLng = marker.getLatLng();
  // Anillo dorado para destacar la muestra seleccionada
  highlightRing = L.circleMarker(targetLatLng, {
    radius: 15,
    color: "#facc15",
    weight: 3.5,
    fillColor: "#fde047",
    fillOpacity: 0.28,
    interactive: false,
  }).addTo(map);

  // Centramos primero sin animación para que MarkerCluster desagrupe al instante
  map.setView(targetLatLng, 16, { animate: false });
  clusterLayer.zoomToShowLayer(marker, () => {
    map.setView(targetLatLng, 16, { animate: true });
    marker.openPopup();
  });
}

// ---------------- Estadísticas livianas ----------------
function renderStats() {
  state.statsReady = true;
  const list = store.muestras;
  const n = list.length || 1;
  const conFoto = list.filter((m) => m.img_original).length;
  const con3d = list.filter((m) => m.sketchfab_id).length;
  const conGeo = list.filter((m) => m.lat !== null && m.lon !== null).length;

  $("kpiTotal").textContent = list.length.toLocaleString("es-AR");
  $("kpiTotalMeta").textContent = `${uniqueSorted(list.map((m) => m.roca)).length} litologías registradas`;
  $("kpiFotos").textContent = conFoto.toLocaleString("es-AR");
  $("kpiFotosMeta").textContent = `${Math.round((conFoto / n) * 100)}% con fotografía`;
  $("kpi3d").textContent = con3d.toLocaleString("es-AR");
  $("kpi3dMeta").textContent = `${Math.round((con3d / n) * 100)}% con modelo Sketchfab`;
  $("kpiGeo").textContent = conGeo.toLocaleString("es-AR");
  $("kpiGeoMeta").textContent = `${Math.round((conGeo / n) * 100)}% en mapa interactivo`;

  const txtColor = isDark() ? "#cbd5e1" : "#334155";
  const gridColor = isDark() ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.08)";

  const countMap = (fn) => {
    const mp = new Map();
    for (const m of list) {
      const k = fn(m) || "Sin dato";
      mp.set(k, (mp.get(k) || 0) + 1);
    }
    return [...mp.entries()].sort((a, b) => b[1] - a[1]);
  };

  // Tipo de roca
  const tipoData = countMap((m) => m.tipo);
  if (state.charts.tipo) state.charts.tipo.destroy();
  state.charts.tipo = new Chart($("chTipo"), {
    type: "doughnut",
    data: {
      labels: tipoData.map((x) => x[0]),
      datasets: [{ data: tipoData.map((x) => x[1]), backgroundColor: tipoData.map((x) => rockTypeColor(x[0])), borderWidth: 0 }],
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: "60%", plugins: { legend: { position: "bottom", labels: { color: txtColor } } } },
  });

  // Color de caja
  const cajaColor = { "Rojo (R)": "#d32f2f", "Verde (V)": "#2e7d32", "Azul (A)": "#1565c0", "Otros / S/D": "#64748b" };
  const cajaData = countMap((m) => boxGroupName(m.fullname));
  if (state.charts.caja) state.charts.caja.destroy();
  state.charts.caja = new Chart($("chCaja"), {
    type: "doughnut",
    data: {
      labels: cajaData.map((x) => x[0]),
      datasets: [{ data: cajaData.map((x) => x[1]), backgroundColor: cajaData.map((x) => cajaColor[x[0]] || "#64748b"), borderWidth: 0 }],
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: "60%", plugins: { legend: { position: "bottom", labels: { color: txtColor } } } },
  });

  // Top 12 rocas
  const rocasData = countMap((m) => m.roca).slice(0, 12);
  if (state.charts.rocas) state.charts.rocas.destroy();
  state.charts.rocas = new Chart($("chRocas"), {
    type: "bar",
    data: {
      labels: rocasData.map((x) => x[0]),
      datasets: [{ data: rocasData.map((x) => x[1]), backgroundColor: "#dc2626", borderRadius: 6 }],
    },
    options: {
      indexAxis: "y",
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: txtColor, precision: 0 } },
        y: { grid: { display: false }, ticks: { color: txtColor, font: { weight: 600 } } },
      },
    },
  });
}

// ---------------- Eventos ----------------
function bindEvents() {
  $("themeToggle").addEventListener("click", toggleTheme);
  document.querySelectorAll(".nav-tab").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));

  $("searchInput").addEventListener("input", () => applyFilters());
  $("searchClear").addEventListener("click", () => { $("searchInput").value = ""; applyFilters(); });
  $("resetFiltersBtn").addEventListener("click", resetFilters);
  ["fTipo", "fSubtipo", "fRoca", "f3d", "fGeo", "fFoto", "pageSize"].forEach((id) => {
    $(id).addEventListener("change", () => applyFilters());
  });

  $("sampleGrid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-open-code]");
    if (card) openSampleModal(card.dataset.openCode);
  });
  $("sampleGrid").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      const card = e.target.closest("[data-open-code]");
      if (card) { e.preventDefault(); openSampleModal(card.dataset.openCode); }
    }
  });

  $("pagination").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    state.page = Number(btn.dataset.page);
    renderCatalog();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Popup de mapa -> abrir modal
  $("mainMap").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-popup-code]");
    if (btn) openSampleModal(btn.dataset.popupCode);
  });
  $("mapTipoFilter").addEventListener("change", () => { clearHighlight(); renderMapMarkers({ fit: true }); });
  $("fitMapBtn").addEventListener("click", () => { clearHighlight(); renderMapMarkers({ fit: true }); });

  // Cerrar modal & lightbox
  $("modalClose").addEventListener("click", closeSampleModal);
  $("sampleModal").addEventListener("click", (e) => {
    if (e.target === $("sampleModal")) closeSampleModal();
  });
  $("lightboxClose").addEventListener("click", () => $("lightbox").classList.add("hidden"));
  $("lightbox").addEventListener("click", (e) => {
    if (e.target === $("lightbox")) $("lightbox").classList.add("hidden");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("lightbox").classList.contains("hidden")) $("lightbox").classList.add("hidden");
      else if (!$("sampleModal").classList.contains("hidden")) closeSampleModal();
    }
  });
}

// ---------------- Arranque ----------------
async function bootstrap() {
  updateThemeIcon();
  $("teamGrid").innerHTML = TEAM.map((n) => `<div class="team-tag">${escapeHtml(n)}</div>`).join("");

  try {
    await store.init();
  } catch (err) {
    $("loadingOverlay").innerHTML = `
      <div style="max-width:420px;text-align:center;padding:24px;">
        <div style="font-weight:800;font-size:1.1rem;margin-bottom:8px;">No se pudo cargar la Litoteca</div>
        <div style="font-size:0.85rem;color:var(--text-muted);">${escapeHtml(err.message)}</div>
      </div>
    `;
    return;
  }

  const m = store.meta;
  $("statusText").textContent = m.is_demo ? `Demo · ${m.updated_at_art}` : `Actualizado: ${m.updated_at_art}`;
  $("statusDot").classList.toggle("demo", Boolean(m.is_demo));
  $("demoBanner").classList.toggle("hidden", !m.is_demo);
  $("footerMeta").textContent = `${m.total_muestras} muestras · © 2026 Litoteca Digital · CC BY-NC-SA 4.0`;

  populateSelect($("mapTipoFilter"), uniqueSorted(store.muestras.map((x) => x.tipo)), "Todos los tipos");
  bindEvents();
  applyFilters();

  $("loadingOverlay").classList.add("hidden");

  // Soportar enlace directo #muestra=1IA1 o pestaña
  const hash = location.hash;
  if (hash.startsWith("#muestra=")) {
    const code = decodeURIComponent(hash.replace("#muestra=", ""));
    openSampleModal(code, false);
  } else if (["#mapa", "#estadisticas", "#acerca"].includes(hash)) {
    switchView(hash.slice(1));
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

bootstrap();
