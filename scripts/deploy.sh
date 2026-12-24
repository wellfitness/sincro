#!/bin/bash
# Deploy Sincro a Hostinger via FTPS (FTP sobre TLS, certificado verificado).
#
# Uso:
#   bash scripts/deploy.sh          sube todos los archivos de producción
#   bash scripts/deploy.sh --check  solo prueba la conexión (TLS, certificado,
#                                   login y listado remoto) y no sube nada
#
# Sube TODO el shell estático (HTML + sw + manifest + iconos + imágenes +
# stepmania-web/) a public_html del subdominio play.movimientofuncional.app.
#
# Estrategia: git como fuente de verdad.
#   - Enumeramos con `git ls-files` (no se filtran archivos sin trackear).
#   - Excluimos sólo categorías claramente NO-prod (docs/.md, scripts dev,
#     fuentes .png originales 7 MB, tests, dirs de dev como design-system/,
#     stepmania-5_1-new/, .claude/, .husky/, etc.).
#   - Resultado: todo asset versionado y necesario para producción se sube
#     automáticamente. Añades una imagen nueva, la commiteas, y sube sola.
#
# Patron base mantenido (mismo que cadencia y KinesisLab): bash + curl,
# cero deps, lee credenciales de .env.local (gitignored).

set -e

# Permite invocar el script desde cualquier directorio. cwd queda en la raíz.
cd "$(dirname "$0")/.."

CHECK_ONLY=0
if [ "${1:-}" = "--check" ]; then CHECK_ONLY=1; fi

# Cargar variables FTP. DEPLOY_ENV_FILE permite apuntar a otro archivo (por
# ejemplo uno con credenciales ficticias para probar el script) sin tocar el
# .env.local real.
ENV_FILE="${DEPLOY_ENV_FILE:-.env.local}"
if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: No existe $ENV_FILE en la raíz del proyecto."
  echo "Debe contener: FTP_HOST, FTP_USER, FTP_PASS, FTP_REMOTE_DIR"
  echo "Opcional: FTP_TLS_NAME (nombre que cubre el certificado del servidor, por defecto hstgr.io)"
  exit 1
fi
source "$ENV_FILE"

if [ -z "$FTP_HOST" ] || [ -z "$FTP_USER" ] || [ -z "$FTP_PASS" ]; then
  echo "ERROR: Faltan credenciales FTP en $ENV_FILE"
  echo "Necesitas: FTP_HOST, FTP_USER, FTP_PASS, FTP_REMOTE_DIR"
  exit 1
fi

# ──────────────────────────────────────────────
# Conexión FTPS con el certificado verificado
# ──────────────────────────────────────────────
# Hostinger acepta FTP explícito sobre TLS en el puerto 21, pero presenta su
# certificado comodín *.hstgr.io y no uno de nuestro dominio. Por eso la URL
# usa un nombre que ese certificado cubre (FTP_TLS_NAME) y --connect-to manda
# la conexión TCP a FTP_HOST. curl valida el certificado contra FTP_TLS_NAME y
# la conexión sigue llegando a nuestro servidor. Si hPanel muestra un nombre
# de servidor propio (srvXXXX.hstgr.io), se puede poner en FTP_TLS_NAME.
#
# Antes se usaba ftp:// sin --ssl-reqd, así que usuario y contraseña viajaban
# en claro, y -k tapaba el error de certificado. Ese error no era de
# revocación OCSP, como decía el comentario antiguo, sino de nombre
# (SEC_E_WRONG_PRINCIPAL). No volver a añadir -k: si el certificado no
# valida, el deploy tiene que pararse.
FTP_TLS_NAME="${FTP_TLS_NAME:-hstgr.io}"
FTP_PORT=21
BASE_URL="ftp://${FTP_TLS_NAME}${FTP_REMOTE_DIR}"
CURL_OPTS=(
  --ssl-reqd                       # TLS obligatorio en control y datos; sin él curl cae a FTP en claro
  --connect-to "${FTP_TLS_NAME}:${FTP_PORT}:${FTP_HOST}:${FTP_PORT}"
  --connect-timeout 20
  --ftp-create-dirs                # crea carpetas remotas al subir el primer archivo
)

# Las credenciales llegan a curl por su entrada estándar (-K -) y no como
# argumento, así no aparecen en la lista de procesos del sistema. printf es
# interno de bash y tampoco lanza un proceso con ellas. Las comillas y barras
# se escapan porque el formato de configuración de curl las interpreta.
curl_auth_config() {
  local cred="${FTP_USER}:${FTP_PASS}"
  cred=${cred//\\/\\\\}
  cred=${cred//\"/\\\"}
  printf 'user = "%s"\n' "$cred"
}

COUNTER=0
ERRORS=0
FAILED_FILES=()

upload_file() {
  local local_path="$1"
  local remote_path="$2"

  if [ ! -f "$local_path" ]; then
    ERRORS=$((ERRORS + 1))
    FAILED_FILES+=("$remote_path (no existe en local)")
    echo "  SKIP: $remote_path (no existe en local)"
    return
  fi

  local err
  if err=$(curl_auth_config | curl -s -S -K - -T "$local_path" "${CURL_OPTS[@]}" "${BASE_URL}${remote_path}" 2>&1); then
    COUNTER=$((COUNTER + 1))
    echo "  OK: $remote_path"
  else
    ERRORS=$((ERRORS + 1))
    FAILED_FILES+=("$remote_path")
    echo "  FAIL: $remote_path"
    echo "        $err"
  fi
}

# ──────────────────────────────────────────────
# Construir lista de archivos a subir
# ──────────────────────────────────────────────
# Patrones EXCLUIDOS (no van a producción):
#   - Docs/configs locales: TODOS los *.md (en cualquier carpeta: README,
#     CLAUDE, PROJECT-DETAILS, DESIGN, PLAN-*, docs/…), .gitignore, LICENSE,
#     package.json, pnpm-lock.yaml, vitest.config.mjs
#   - Scripts dev: scripts/, *.py
#   - Tests: tests/
#   - Imagen fuente: *.png (las .webp optimizadas SÍ se suben — los .png
#     originales pesan ~7 MB cada uno y no se referencian en HTML)
#   - Dirs ajenos: .claude/, .husky/, design-system/, stepmania-5_1-new/
#
# Si algún día necesitas subir un .md o un .png a producción, ajusta la
# regex aquí abajo — pero piensa dos veces (¿de verdad lo quieren ver los
# crawlers / es seguro?).

# Patterns con `/` matchean prefijo de directorio (sin $); patterns de archivo
# exacto llevan `$`. Bash regex no permite mezclar bien anclas dentro de
# alternativas con un solo `^...$`, así que cada item lleva su propio anchor.
EXCLUDE_REGEX='^(\.gitignore$|\.claude/|\.husky/|design-system/|stepmania-5_1-new/|scripts/|tests/|node_modules/|LICENSE$|package\.json$|pnpm-lock\.yaml$|vitest\.config\.mjs$)|\.md$|\.py$|\.png$'

echo "=========================================="
echo "  Deploy Sincro a Hostinger"
echo "=========================================="
echo "Host: $FTP_HOST"
echo "Dir:  $FTP_REMOTE_DIR (relativo al public_html del subdominio)"
echo "Certificado esperado: $FTP_TLS_NAME"
echo ""

# Prueba de conexión antes de subir nada (TLS, certificado, login y listado
# del directorio remoto). Si falla, el script se para aquí con el error de
# curl en lugar de acumular un FAIL por cada archivo.
echo "Comprobando la conexión FTPS..."
check_code=0
check_err=$(curl_auth_config | curl -s -S -K - --list-only "${CURL_OPTS[@]}" "${BASE_URL%/}/" 2>&1 >/dev/null) || check_code=$?
if [ "$check_code" -ne 0 ]; then
  echo "ERROR: falló la prueba de conexión FTPS (código $check_code de curl)."
  echo "  $check_err"
  case "$check_code" in
    35|60|64|83|90|91)
      echo "Es un fallo de TLS o de certificado. Revisa FTP_TLS_NAME en $ENV_FILE." ;;
    67)
      echo "El cifrado y el certificado están bien, pero el servidor rechazó el usuario o la contraseña. Revisa FTP_USER y FTP_PASS en $ENV_FILE." ;;
    6|7|28)
      echo "No se pudo llegar al servidor. Revisa FTP_HOST y la conexión a internet." ;;
  esac
  exit 1
fi
echo "Conexión FTPS verificada."
echo ""
if [ "$CHECK_ONLY" -eq 1 ]; then
  echo "Modo --check: no se ha subido ningún archivo."
  exit 0
fi

# Recolectar archivos: todo lo trackeado por git que no matchee el regex de exclusión.
FILES=()
while IFS= read -r f; do
  if [[ ! "$f" =~ $EXCLUDE_REGEX ]]; then
    FILES+=("$f")
  fi
done < <(git ls-files | sort)

TOTAL=${#FILES[@]}
echo "Archivos a subir: $TOTAL"
echo ""

# Orden de subida: primero los recursos (JS, CSS, imágenes), luego los HTML y
# sw.js el último. Los HTML piden el JS con la versión en la dirección
# (`?v=N`). Si subieran antes, quien entrase a mitad del deploy guardaría el JS
# viejo en su caché bajo la dirección nueva.
ASSETS=(); PAGES=(); SW=()
for f in "${FILES[@]}"; do
  case "$f" in
    sw.js)  SW+=("$f") ;;
    *.html) PAGES+=("$f") ;;
    *)      ASSETS+=("$f") ;;
  esac
done

# Cada tanda se para si falla algún archivo. sw.js solo sube con todo lo demás
# en su sitio: si se publicara con un HTML viejo en el servidor, quien
# actualizase guardaría esa página para uso sin conexión, y repetir el deploy
# no lo corregiría sin cambiar CACHE_VERSION.
upload_batch() {
  local pending="$1"; shift
  local f
  for f in "$@"; do
    upload_file "$f" "$f"
  done
  [ "$ERRORS" -eq 0 ] && return 0

  echo ""
  echo "=========================================="
  echo "  DEPLOY INCOMPLETO"
  echo "=========================================="
  echo "Subidos: $COUNTER / $TOTAL archivos. Han fallado $ERRORS:"
  printf '  - %s\n' "${FAILED_FILES[@]}"
  if [ -n "$pending" ]; then
    echo "No se ha subido: $pending."
  fi
  echo ""
  echo "La web publicada mezcla ahora archivos nuevos y anteriores, y puede fallar a"
  echo "quien entre sin caché. Repite el deploy enseguida."
  exit 1
}

upload_batch "los HTML ni sw.js" "${ASSETS[@]}"
upload_batch "sw.js" "${PAGES[@]}"
upload_batch "" "${SW[@]}"

echo ""
echo "=========================================="
echo "  Deploy completado"
echo "=========================================="
echo "Subidos: $COUNTER / $TOTAL archivos"
echo "Errores: 0"
echo ""
echo "URL: https://play.movimientofuncional.app"
echo ""
echo "Recordatorios:"
echo "  - Si tocaste archivos del precache, asegúrate de haber bumpeado"
echo "    CACHE_VERSION en sw.js (regla CLAUDE.md)."
echo "  - Usuarios con PWA instalada verán el cambio en la próxima carga"
echo "    cuando el SW nuevo se active (self.clients.claim() lo fuerza)."
