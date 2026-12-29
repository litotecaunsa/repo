#!/usr/bin/env python3
"""
Genera muestras de DEMOSTRACIÓN para previsualizar Litoteca UNSA antes de
configurar GCP_SERVICE_ACCOUNT_JSON en GitHub Secrets.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync_sheets  # noqa: E402

DEMO_SAMPLES = [
    {
        "codigo": "1IA1",
        "fullname": "R-A1-C1",
        "tipo": "Ígnea",
        "subtipo": "Plutónica",
        "roca": "Granito",
        "color": "Gris rosado",
        "observaciones": "Textura fanerítica equigranular con cuarzo, feldespato potásico y biotita visible.",
        "lat": -24.7821,
        "lon": -65.4232,
        "sketchfab_id": None,
        "img": False,
    },
    {
        "codigo": "1IB4",
        "fullname": "R-A2-C4",
        "tipo": "Ígnea",
        "subtipo": "Volcánica",
        "roca": "Basalto",
        "color": "Negro grisáceo",
        "observaciones": "Roca afanítica densa con vesículas aisladas rellenas de zeolitas.",
        "lat": -24.1984,
        "lon": -66.1211,
        "sketchfab_id": None,
        "img": False,
    },
    {
        "codigo": "2SA3",
        "fullname": "V-B1-C3",
        "tipo": "Sedimentaria",
        "subtipo": "Silicoclástica",
        "roca": "Arenisca",
        "color": "Rojizo ocráceo",
        "observaciones": "Afloramiento del Subgrupo Pirgua con estratificación cruzada en artesa.",
        "lat": -25.1255,
        "lon": -65.5812,
        "sketchfab_id": None,
        "img": False,
        "sed": {
            "textura": "Clástica media (arena)",
            "estructura": "Estratificación cruzada",
            "mineral_pri": "Cuarzo",
            "mineral_secu": "Óxidos de hierro",
            "clasto": "Cuarzo subredondeado (75%)",
            "matriz": "Arcillosa escasa",
            "cemento": "Ferruginoso",
        },
    },
    {
        "codigo": "2SB7",
        "fullname": "V-B2-C7",
        "tipo": "Sedimentaria",
        "subtipo": "Carbonática",
        "roca": "Caliza",
        "color": "Crema pálido",
        "observaciones": "Estromatolitos característicos de la Formación Yacoraite.",
        "lat": -25.0412,
        "lon": -65.1180,
        "sketchfab_id": None,
        "img": False,
        "sed": {
            "textura": "Micrítica / biogénica",
            "estructura": "Laminación estromatolítica",
            "mineral_pri": "Calcita",
            "mineral_secu": "Dolomita",
            "clasto": "Aloquímicos aislados",
            "matriz": "Micrita",
            "cemento": "Esparita",
        },
    },
    {
        "codigo": "3MA2",
        "fullname": "A-C1-C2",
        "tipo": "Metamórfica",
        "subtipo": "Regional",
        "roca": "Esquisto",
        "color": "Gris verdoso brillante",
        "observaciones": "Esquistosidad marcada por orientación preferencial de muscovita y biotita.",
        "lat": -24.7120,
        "lon": -65.3988,
        "sketchfab_id": None,
        "img": False,
    },
    {
        "codigo": "3MB5",
        "fullname": "A-C2-C5",
        "tipo": "Metamórfica",
        "subtipo": "De contacto",
        "roca": "Mármol",
        "color": "Blanco veteado",
        "observaciones": "Recristalización granoblástica de calcita con venillas oscuras.",
        "lat": None,
        "lon": None,
        "sketchfab_id": None,
        "img": False,
    },
]


def main() -> int:
    muestras = []
    for s in DEMO_SAMPLES:
        item = {
            "codigo": s["codigo"],
            "fullname": s["fullname"],
            "tipo": s["tipo"],
            "subtipo": s["subtipo"],
            "roca": s["roca"],
            "color": s["color"],
            "observaciones": s["observaciones"],
            "lat": s["lat"],
            "lon": s["lon"],
            "img_original": None,
            "img_thumb": None,
            "img_full": None,
            "img_pdf": None,
            "sketchfab_id": s["sketchfab_id"],
        }
        if "sed" in s:
            item["sed"] = s["sed"]
        muestras.append(item)

    sync_sheets.write_outputs(muestras, is_demo=True, force_rebuild=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
