#!/usr/bin/env python3
"""
ETL de sincronización Litoteca UNSA (Google Sheets -> JSON estático).

Ejecutado por GitHub Actions cada 6 horas (o manualmente) con GCP_SERVICE_ACCOUNT_JSON.
- Limpia y normaliza todos los campos (incluye el alias mimeral_pri / mineral_pri).
- Repara coordenadas decimales según la lógica original de Litoteca.
- Genera variantes optimizadas de Cloudinary:
    * img_thumb: f_auto,q_auto,w_440  (galería y popups)
    * img_full:  f_auto,q_auto,w_1200 (modal y lightbox)
    * img_pdf:   f_jpg,q_82,w_1000    (JPEG garantizado para jsPDF)
- Resuelve redirecciones cortas de Sketchfab (skfb.ly) UNA SOLA VEZ y cachea
  el ID de 32 caracteres para no hacer peticiones bloqueantes al navegar.
- Compara hash SHA-256 para evitar commits vacíos si la planilla no cambió.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

DEFAULT_SHEET_NAME = "db_litoteca_unsa"
DEFAULT_WORKSHEET_NAME = "MUESTRAS"
ART_TZ = timezone(timedelta(hours=-3))

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "site" / "data"
SKETCHFAB_CACHE_PATH = DATA_DIR / "sketchfab_cache.json"

SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
]

EMPTY_TOKENS = {"", "0", "0.0", "nan", "none", "sin foto", "no", "<na>", "null"}
HEX32_RE = re.compile(r"([a-f0-9]{32})")


# ---------------------------------------------------------------------------
# Entorno y credenciales
# ---------------------------------------------------------------------------

def load_local_env() -> None:
    env_path = ROOT_DIR / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def build_gspread_client():
    import gspread
    from google.oauth2.service_account import Credentials

    raw_json = os.environ.get("GCP_SERVICE_ACCOUNT_JSON", "").strip()
    cred_file = os.environ.get("GCP_SERVICE_ACCOUNT_FILE", "").strip()

    if raw_json:
        info = json.loads(raw_json)
        creds = Credentials.from_service_account_info(info, scopes=SCOPES)
        return gspread.authorize(creds)

    if cred_file:
        p = Path(cred_file)
        if not p.is_absolute():
            p = ROOT_DIR / p
        if p.exists():
            creds = Credentials.from_service_account_file(str(p), scopes=SCOPES)
            return gspread.authorize(creds)

    raise RuntimeError(
        "Faltan credenciales de Google Cloud. Definí GCP_SERVICE_ACCOUNT_JSON "
        "(GitHub Secret) o GCP_SERVICE_ACCOUNT_FILE (archivo local)."
    )


# ---------------------------------------------------------------------------
# Limpieza y normalización
# ---------------------------------------------------------------------------

def clean_text(val: Any) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if s.lower() in {"", "nan", "none", "null", "<na>"}:
        return ""
    return s


def first_non_empty(row: dict[str, Any], keys: list[str]) -> str:
    for k in keys:
        if k in row:
            s = clean_text(row.get(k))
            if s:
                return s
    return ""


def fix_coord(val: Any, kind: str = "lat") -> float | None:
    s = clean_text(val)
    if not s:
        return None
    try:
        cleaned = s.replace(",", ".")
        cleaned = "".join(c for c in cleaned if c.isdigit() or c in ".-")
        if not cleaned or cleaned in ("-", ".", "-."):
            return None
        num = float(cleaned)
        limit = 90.0 if kind == "lat" else 180.0
        while abs(num) > limit:
            num /= 10.0
        if num == 0.0:
            return None
        return round(num, 6)
    except ValueError:
        return None


def clean_image_url(val: Any) -> str | None:
    s = clean_text(val)
    if s.lower() in EMPTY_TOKENS:
        return None
    if s.startswith("http://") or s.startswith("https://"):
        return s
    return None


def cloudinary_variant(url: str | None, transform: str) -> str | None:
    if not url:
        return None
    if "cloudinary.com" not in url or "/image/upload/" not in url:
        return url
    return url.replace("/image/upload/", f"/image/upload/{transform}/", 1)


def load_sketchfab_cache() -> dict[str, str]:
    if not SKETCHFAB_CACHE_PATH.exists():
        return {}
    try:
        data = json.loads(SKETCHFAB_CACHE_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def resolve_sketchfab_id(raw_url: Any, cache: dict[str, str], session: requests.Session) -> str | None:
    s = clean_text(raw_url)
    if not s or s.lower() in EMPTY_TOKENS:
        return None
    if s in cache:
        return cache[s] or None

    match = HEX32_RE.search(s)
    if match:
        sid = match.group(1)
        cache[s] = sid
        return sid

    if "skfb.ly" in s or s.startswith("http"):
        target = s
        try:
            r = session.get(s, allow_redirects=True, timeout=8)
            target = r.url
        except Exception as exc:
            print(f"[AVISO] No se pudo resolver link 3D '{s}': {exc}")
            return None
        match = HEX32_RE.search(target)
        if match:
            sid = match.group(1)
            cache[s] = sid
            return sid

    cache[s] = ""
    return None


# ---------------------------------------------------------------------------
# Escritura de salidas
# ---------------------------------------------------------------------------

def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def compute_hash(muestras: list[dict[str, Any]]) -> str:
    return hashlib.sha256(
        json.dumps(muestras, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:16]


def write_outputs(
    muestras: list[dict[str, Any]],
    is_demo: bool = False,
    force_rebuild: bool = False,
    sketchfab_cache: dict[str, str] | None = None,
) -> bool:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    new_hash = compute_hash(muestras)
    meta_path = DATA_DIR / "meta.json"

    if not force_rebuild and meta_path.exists():
        try:
            old = json.loads(meta_path.read_text(encoding="utf-8"))
            if old.get("data_hash") == new_hash and old.get("is_demo") == is_demo:
                print(f"[INFO] Sin cambios en la litoteca (hash={new_hash}).")
                return False
        except Exception:
            pass

    muestras.sort(key=lambda m: (m.get("codigo") or ""))
    now_utc = datetime.now(timezone.utc)
    now_art = now_utc.astimezone(ART_TZ)

    write_json(DATA_DIR / "muestras.json", muestras)
    if sketchfab_cache is not None:
        write_json(SKETCHFAB_CACHE_PATH, sketchfab_cache)

    meta = {
        "updated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "updated_at_art": now_art.strftime("%d/%m/%Y %H:%M h"),
        "data_hash": new_hash,
        "is_demo": is_demo,
        "total_muestras": len(muestras),
        "con_foto": sum(1 for m in muestras if m.get("img_original")),
        "con_3d": sum(1 for m in muestras if m.get("sketchfab_id")),
        "georreferenciadas": sum(1 for m in muestras if m.get("lat") is not None and m.get("lon") is not None),
        "tipos": sorted({m["tipo"] for m in muestras if m.get("tipo")}),
    }
    write_json(meta_path, meta)

    print(
        f"[OK] Publicadas {meta['total_muestras']} muestras "
        f"(foto: {meta['con_foto']}, 3D: {meta['con_3d']}, GPS: {meta['georreferenciadas']}) "
        f"| hash={new_hash} | demo={is_demo}"
    )
    return True


def main() -> int:
    load_local_env()
    sheet_name = os.environ.get("SHEET_NAME", DEFAULT_SHEET_NAME).strip()
    ws_name = os.environ.get("WORKSHEET_NAME", DEFAULT_WORKSHEET_NAME).strip()
    force = os.environ.get("FORCE_REBUILD", "").lower() in ("1", "true", "yes")

    print(f"[1/3] Leyendo Google Sheet '{sheet_name}' -> hoja '{ws_name}'...")
    client = build_gspread_client()
    records = client.open(sheet_name).worksheet(ws_name).get_all_records()
    if not records:
        print("[ERROR] La hoja devolvió vacía; se aborta para no pisar datos buenos.", file=sys.stderr)
        return 1
    print(f"      -> {len(records)} filas recibidas.")

    print("[2/3] Normalizando registros, Cloudinary y enlaces 3D Sketchfab...")
    skfb_cache = load_sketchfab_cache()
    session = requests.Session()
    muestras: list[dict[str, Any]] = []

    for row in records:
        codigo = clean_text(row.get("samplebox")).upper()
        if not codigo:
            continue

        img_orig = clean_image_url(row.get("foto_url1"))
        tipo = clean_text(row.get("tipo"))
        es_sed = tipo.lower() == "sedimentaria"
        skfb_id = resolve_sketchfab_id(row.get("3d"), skfb_cache, session)

        item: dict[str, Any] = {
            "codigo": codigo,
            "fullname": clean_text(row.get("fullname")).upper(),
            "tipo": tipo,
            "subtipo": clean_text(row.get("subtipo")),
            "roca": clean_text(row.get("roca")),
            "color": clean_text(row.get("color")),
            "observaciones": clean_text(row.get("observaciones")),
            "lat": fix_coord(row.get("latitud"), "lat"),
            "lon": fix_coord(row.get("longitud"), "lon"),
            "img_original": img_orig,
            "img_thumb": cloudinary_variant(img_orig, "f_auto,q_auto,w_440"),
            "img_full": cloudinary_variant(img_orig, "f_auto,q_auto,w_1200"),
            "img_pdf": cloudinary_variant(img_orig, "f_jpg,q_82,w_1000"),
            "sketchfab_id": skfb_id,
        }

        if es_sed:
            item["sed"] = {
                "textura": clean_text(row.get("textura")),
                "estructura": clean_text(row.get("estructura")),
                "mineral_pri": first_non_empty(row, ["mimeral_pri", "mineral_pri"]),
                "mineral_secu": clean_text(row.get("mineral_secu")),
                "clasto": clean_text(row.get("clasto_sed")),
                "matriz": clean_text(row.get("matriz_sed")),
                "cemento": clean_text(row.get("cemento_sed")),
            }

        muestras.append(item)

    if not muestras:
        print("[ERROR] No se obtuvieron muestras válidas.", file=sys.stderr)
        return 1

    print("[3/3] Generando muestras.json y meta.json...")
    changed = write_outputs(muestras, is_demo=False, force_rebuild=force, sketchfab_cache=skfb_cache)
    print(f"Finalizado. Cambios escritos: {'SÍ' if changed else 'NO'}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
