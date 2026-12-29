// ==========================================================================
// Generador de Ficha Técnica PDF institucional · Litoteca UNSA (Versión 2.0.0)
// ==========================================================================

import { boxBadgeHex } from "./data.js";

let _logoPromise = null;

function loadImageAsDataUrl(url, { maxWidth = 1000, timeoutMs = 9000, jpeg = false } = {}) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => {
      img.src = "";
      resolve(null);
    }, timeoutMs);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (jpeg) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          dataUrl: canvas.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.86),
          width: w,
          height: h,
          format: jpeg ? "JPEG" : "PNG",
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function getLogoLito() {
  if (!_logoPromise) {
    _logoPromise = loadImageAsDataUrl("assets/logolito.png", { maxWidth: 256, jpeg: false });
  }
  return _logoPromise;
}

function fitInBox(srcW, srcH, maxW, maxH) {
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return { w: srcW * scale, h: srcH * scale };
}

export async function exportMuestraPdf(muestra) {
  if (!window.jspdf?.jsPDF) {
    throw new Error("Librería jsPDF no disponible.");
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;

  const photoUrl = muestra.img_pdf || muestra.img_full || muestra.img_original;
  const [logo, foto] = await Promise.all([
    getLogoLito(),
    photoUrl ? loadImageAsDataUrl(photoUrl, { maxWidth: 1100, jpeg: true, timeoutMs: 10000 }) : Promise.resolve(null),
  ]);

  // Encabezado institucional UNSa
  if (logo) {
    try {
      const sz = fitInBox(logo.width, logo.height, 20, 20);
      doc.addImage(logo.dataUrl, "PNG", margin, 11 + (20 - sz.h) / 2, sz.w, sz.h);
    } catch {}
  }

  doc.setTextColor(25, 28, 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("REPOSITORIO DE ROCAS", pageW / 2, 16.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.text("Litoteca – Geología", pageW / 2, 22, { align: "center" });
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text("Facultad de Ciencias Naturales – UNSa", pageW / 2, 27, { align: "center" });

  // Línea decorativa institucional roja
  doc.setFillColor(220, 38, 38);
  doc.rect(margin, 33, contentW, 1.1, "F");

  // Título + badge de color de caja
  let y = 44;
  const titleText = `Ficha Técnica Muestra: ${muestra.codigo}`;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15.5);
  doc.setTextColor(20, 24, 32);
  doc.text(titleText, margin, y);

  if (muestra.fullname) {
    const titleW = doc.getTextWidth(titleText);
    const [r, g, b] = boxBadgeHex(muestra.fullname);
    doc.setFontSize(10.5);
    const badgeW = doc.getTextWidth(muestra.fullname) + 7;
    const bx = margin + titleW + 4;
    if (bx + badgeW < pageW - margin) {
      doc.setFillColor(r, g, b);
      doc.roundedRect(bx, y - 5.3, badgeW, 7.2, 1.6, 1.6, "F");
      doc.setTextColor(255, 255, 255);
      doc.text(muestra.fullname, bx + 3.5, y - 0.5);
    }
  }

  y += 6;

  // Tabla de datos geológicos
  const coords =
    muestra.lat !== null && muestra.lon !== null
      ? `${Number(muestra.lat).toFixed(5)}, ${Number(muestra.lon).toFixed(5)}`
      : "No georreferenciada";

  const body = [
    ["Código", muestra.codigo || "—", "Tipo de roca", muestra.tipo || "—"],
    ["Subtipo", muestra.subtipo || "—", "Nombre roca", muestra.roca || "—"],
    ["Color", muestra.color || "—", "Coordenadas", coords],
  ];

  if (muestra.sed) {
    const s = muestra.sed;
    body.push(
      ["Textura / Estructura", `${s.textura || "—"} / ${s.estructura || "—"}`, "Minerales (Pri/Sec)", `${s.mineral_pri || "—"} / ${s.mineral_secu || "—"}`],
      [{ content: "Clasto / Matriz / Cemento", styles: { fontStyle: "bold", fillColor: [241, 245, 249] } },
       { content: `Clasto: ${s.clasto || "—"}  |  Matriz: ${s.matriz || "—"}  |  Cemento: ${s.cemento || "—"}`, colSpan: 3 }]
    );
  }

  body.push([
    { content: "Observaciones", styles: { fontStyle: "bold", fillColor: [241, 245, 249] } },
    { content: muestra.observaciones || "Sin observaciones particulares.", colSpan: 3 },
  ]);

  doc.autoTable({
    startY: y,
    body,
    theme: "grid",
    styles: { fontSize: 9.2, cellPadding: 2.8, textColor: [15, 23, 42], overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: "bold", fillColor: [241, 245, 249], textColor: [30, 41, 59] },
      1: { cellWidth: 54 },
      2: { cellWidth: 36, fontStyle: "bold", fillColor: [241, 245, 249], textColor: [30, 41, 59] },
      3: { cellWidth: 54 },
    },
    margin: { left: margin, right: margin },
  });

  y = (doc.lastAutoTable?.finalY || 110) + 9;

  // Registro fotográfico respetando aspecto original
  if (foto) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text("Registro Fotográfico", margin, y);
    y += 4;

    const maxImgH = pageH - 28 - y;
    const sz = fitInBox(foto.width, foto.height, contentW, Math.max(40, maxImgH));
    const ix = margin + (contentW - sz.w) / 2;
    doc.setDrawColor(203, 213, 225);
    doc.rect(ix - 0.5, y - 0.5, sz.w + 1, sz.h + 1, "S");
    doc.addImage(foto.dataUrl, "JPEG", ix, y, sz.w, sz.h);
    y += sz.h + 6;
  }

  // Enlace Sketchfab si tiene modelo 3D
  if (muestra.sketchfab_id && y + 10 < pageH - 20) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(21, 101, 192);
    const skUrl = `https://sketchfab.com/models/${muestra.sketchfab_id}`;
    doc.textWithLink(`Modelo 3D interactivo disponible en Sketchfab: ${skUrl}`, margin, y + 3, { url: skUrl });
  }

  // Pie de página institucional
  const footerY = pageH - 18;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, footerY, pageW - margin, footerY);

  doc.setFillColor(245, 245, 245);
  doc.rect(margin, footerY + 2, contentW, 10, "F");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    "Escuela de Geología, Facultad de Ciencias Naturales, UNSa   |   litoteca2023@gmail.com   |   Litoteca Digital v2.0.0",
    pageW / 2,
    footerY + 8.3,
    { align: "center" }
  );

  doc.save(`Ficha_${muestra.codigo}.pdf`);
}
