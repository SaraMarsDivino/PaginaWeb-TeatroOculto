#!/usr/bin/env sh
# Actualiza la web en el Raspberry Pi con lo último de GitHub (rama main).
#
# Desde tu PC (Windows), con la llave SSH configurada:
#   ssh teatro "sh ~/teatro_project/scripts/deploy.sh"
#
# Pasos: git pull → npm ci (solo si cambiaron las dependencias) → build de
# Astro → valida y reinicia nginx. Si algo falla, se detiene y la web sigue
# mostrando la versión anterior.

set -eu

PROJECT_DIR=${PROJECT_DIR:-"$HOME/teatro_project"}
cd "$PROJECT_DIR"

log() { echo "[deploy] $*"; }

# npm en el Pi reescribe package-lock.json al instalar; esos cambios no sirven
git checkout -- frontend/package-lock.json 2>/dev/null || true

DIRTY=$(git status --porcelain --untracked-files=no | grep -v 'db\.sqlite3$' || true)
if [ -n "$DIRTY" ]; then
  log "ERROR: hay archivos modificados a mano en el servidor:"
  echo "$DIRTY"
  log "Guárdalos en GitHub o descártalos (git checkout -- <archivo>) y vuelve a intentar."
  exit 2
fi

OLD=$(git rev-parse HEAD)
log "Bajando cambios de GitHub..."
git pull --ff-only origin main
NEW=$(git rev-parse HEAD)
log "Versión: $(git log -1 --format='%h %s')"

cd frontend
if [ ! -d node_modules ] || ! git diff --quiet "$OLD" "$NEW" -- package.json package-lock.json; then
  log "Instalando dependencias (npm ci)..."
  npm ci --no-audit --no-fund
fi

# Se construye en dist-new: si el build falla, dist (lo que se ve en vivo)
# queda intacto. Al final se intercambian las carpetas.
log "Construyendo el sitio..."
rm -rf dist-new
ASTRO_OUT_DIR=./dist-new npm run build
rm -rf dist-old
[ -d dist ] && mv dist dist-old
mv dist-new dist

cd "$PROJECT_DIR"
if command -v docker-compose >/dev/null 2>&1; then DC="docker-compose"; else DC="docker compose"; fi

if ! git diff --quiet "$OLD" "$NEW" -- docker-compose.yml; then
  log "docker-compose.yml cambió: recreando nginx..."
  $DC up -d nginx
fi

# Se valida en un contenedor desechable (sin puertos) para no tocar el que está
# en vivo. Luego se reinicia: con un archivo montado suelto, "nginx -s reload"
# puede seguir viendo la versión anterior tras un git pull.
log "Revisando la configuración de nginx..."
$DC run --rm --no-deps -T nginx nginx -t
log "Reiniciando nginx..."
$DC restart nginx

log "Listo: https://teatrooculto.cl"
