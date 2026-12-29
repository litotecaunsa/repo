# Litoteca UNSA · Repositorio Digital de Rocas (Versión 2.0.0)

Portal web moderno, rápido y adaptado a celulares de la **Litoteca de la Escuela de Geología (Facultad de Ciencias Naturales – UNSa)**, alojado gratis en **GitHub Pages** y actualizado automáticamente cada **6 horas** desde **Google Sheets** mediante **GitHub Actions**.

## Mejoras principales respecto a Streamlit

- **Velocidad instantánea:** el catálogo se sirve desde CDN como `muestras.json` estático. Sin esperas de Google Sheets ni recargas (`st.rerun()`).
- **Imágenes y 3D optimizados:**
  - Las fotos permanecen en **Cloudinary** (0 MB en Git): miniaturas `w_440`, vista modal `w_1200` y versión PDF con formato **`f_jpg,q_82,w_1000`** para incrustación confiable.
  - Los enlaces cortos de **Sketchfab (`skfb.ly`)** se resuelven **una sola vez** en el ETL y se cachean en `site/data/sketchfab_cache.json`. El visor 3D se carga solo al tocar **"Ver en 3D"** para ahorrar datos móviles.
- **Logos livianos:** `logolito_unsa.webp` (98 KB vs. 1,9 MB original) y `logolito.webp` (18 KB).
- **Galería visual mobile-first:** tarjetas con foto, código `samplebox`, badge de caja (`R` rojo, `V` verde, `A` azul), tipo/subtipo/roca, indicadores `3D` y `GPS`, buscador en vivo y filtros en cascada (*Tipo → Subtipo → Roca*).
- **Enlace directo por muestra:** cada muestra tiene URL compartible (`#muestra=1IA1`) con botón **"Copiar enlace"**.
- **Mapa Leaflet:** Argenmap (IGN), Google Satelital, Google Híbrido y Google Terreno, clusters, colores por tipo de roca, jitter automático y salto directo a la ficha completa.
- **Estadísticas livianas:** total de muestras, % con foto, % con 3D, % georreferenciadas, gráficos por tipo de roca, por color de caja y Top 12 litologías.
- **PDF institucional UNSa:** se genera directo en el navegador con logo, badge de caja, tabla geológica (con campos sedimentarios si corresponde), foto escalada y enlace Sketchfab.
- **Modo oscuro por defecto** (con botón a claro) y soporte **PWA**.

---

## Cómo probarlo en tu PC

El proyecto incluye datos de demostración (`is_demo: true`):

```powershell
cd C:\INTA\IA\antigra_litoteca\litoteca-web\site
python -m http.server 8080
```

Abrí `http://localhost:8080`.

Para sincronizar con tu Google Sheet real en tu PC:
1. Copiá `.env.example` como `.env` y definí `GCP_SERVICE_ACCOUNT_FILE=credenciales.json` (ubicado en la raíz de `litoteca-web\`, ignorado por `.gitignore`).
2. Ejecutá:
   ```powershell
   cd C:\INTA\IA\antigra_litoteca\litoteca-web
   pip install -r scripts\requirements.txt
   python scripts\sync_sheets.py
   ```

---

## Cómo publicarlo en GitHub Pages

1. Creá un repositorio **público** en GitHub y subí el contenido de `litoteca-web\` a la rama `main`:
   ```powershell
   cd C:\INTA\IA\antigra_litoteca\litoteca-web
   git init
   git branch -M main
   git add .
   git status   # verificá que NO aparezca .env ni credenciales.json
   git commit -m "feat: Litoteca UNSA v2.0.0"
   git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
   git push -u origin main
   ```
2. **Cargá el secret:** `Settings → Secrets and variables → Actions → New repository secret`
   - Nombre: **`GCP_SERVICE_ACCOUNT_JSON`**
   - Valor: pegá el contenido completo de tu JSON de cuenta de servicio de Google Cloud.
   *(Asegurate de que la planilla `db_litoteca_unsa` siga compartida con el email `client_email` de esa cuenta de servicio).*
3. **Permisos de escritura:** `Settings → Actions → General → Workflow permissions` → **Read and write permissions**.
4. **Activá Pages:** `Settings → Pages → Build and deployment → Source` → **`GitHub Actions`**.
5. **Primera sincronización:** `Actions → "Actualizar catálogo desde Google Sheets" → Run workflow`.
   - Automáticamente reemplaza los datos demo, resuelve los 3D y publica en GitHub Pages. Luego se actualiza solo cada **6 horas**.
