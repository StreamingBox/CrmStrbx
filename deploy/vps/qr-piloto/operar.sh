#!/usr/bin/env bash
set -euo pipefail
umask 077

base=$(cd -- "$(dirname -- "$0")" && pwd -P)
imagen=strbx-qr-piloto:0.1.0
nombre=strbx-qr-piloto
datos="$base/datos"
claves="$base/claves"
respaldos="$base/respaldos"

bloquear() {
  exec 9>"$base/.operacion.lock"
  flock -n 9 || { echo 'Hay otra operación del piloto en curso.' >&2; exit 1; }
  if docker inspect "$nombre" >/dev/null 2>&1; then
    echo 'Ya existe un contenedor del piloto. Comprueba su estado.' >&2
    exit 1
  fi
}

preparar() {
  install -d -m 0700 "$respaldos" "$claves"
  if [[ ! -d "$datos" ]]; then
    install -d -m 0700 -o 65532 -g 65532 "$datos"
  fi
  for clave in sesion registro; do
    if [[ ! -s "$claves/$clave.key" ]]; then
      if [[ -e "$datos/$clave.db" ]]; then
        echo "Falta la clave del almacén existente de $clave. Recupera la clave original." >&2
        exit 1
      fi
      openssl rand -hex 32 >"$claves/$clave.key"
      chown 65532:65532 "$claves/$clave.key"
      chmod 0400 "$claves/$clave.key"
    fi
    [[ $(wc -c <"$claves/$clave.key") == 65 ]]
  done
}

respaldar() {
  local dir copia
  dir=$(mktemp -d "$respaldos/$(date -u +%Y%m%dT%H%M%SZ).XXXXXX")
  copia="$dir/datos.tar.gz"
  # Las claves viven fuera del volumen. Incluir solo las bases y sus diarios cifrados.
  (
    cd "$datos"
    local archivos=()
    for item in sesion.db registro.db sesion.db-{wal,shm,journal} registro.db-{wal,shm,journal}; do
      if [[ -f "$item" && ! -L "$item" ]]; then archivos+=("$item"); fi
    done
    tar -czf "$copia" --files-from=/dev/null "${archivos[@]}"
  )
  (
    cd "$dir"
    sha256sum datos.tar.gz >SHA256SUMS
    sha256sum -c SHA256SUMS
  )
  gzip -t "$copia"
  printf 'Respaldo verificado %s\n' "$dir"
}

restaurar() {
  local id="${1:-}" origen destino
  [[ "$id" =~ ^[0-9]{8}T[0-9]{6}Z\.[A-Za-z0-9]{6}$ ]] || exit 2
  origen="$respaldos/$id"
  [[ -d "$origen" && ! -L "$origen" && -f "$origen/datos.tar.gz" ]]
  (
    cd "$origen"
    sha256sum -c SHA256SUMS
    gzip -t datos.tar.gz
    # Solo se admiten los archivos normales de las dos bases del piloto.
    tar -tzf datos.tar.gz | while IFS= read -r ruta; do
      [[ "$ruta" =~ ^(sesion|registro)\.db(-(wal|shm|journal))?$ ]] || exit 1
    done
    tar -tvzf datos.tar.gz | while IFS= read -r entrada; do
      [[ "$entrada" == -* ]] || exit 1
    done
  )
  destino=$(mktemp -d "$base/restauracion.XXXXXX")
  tar -xzf "$origen/datos.tar.gz" --no-same-owner --no-same-permissions -C "$destino"
  printf 'Respaldo extraído para revisión en %s\n' "$destino"
}

medir() {
  local limite="${1:-180}" etiqueta="${2:-ensayo}" nombre_muestra="${3:-$nombre}" pid cg pico
  [[ "$limite" =~ ^[1-9][0-9]{0,3}$ ]] && (( limite <= 720 )) || exit 2
  [[ "$etiqueta" =~ ^[A-Za-z0-9_-]{1,32}$ ]] || exit 2
  [[ "$nombre_muestra" = "$nombre" || "$nombre_muestra" = 'strbx-crm-app-1' ]] || exit 2
  local ficha
  ficha=$(mktemp "$base/medicion-$etiqueta.XXXXXX")
  printf 'utc\tcontenedor\tram_docker\tcpu_pct\tpids\tpico_cgroup_bytes\n' > "$ficha"
  printf 'Medición en %s\n' "$ficha"
  for (( i=0; i<limite; i++ )); do
    if pid=$(docker inspect -f '{{.State.Pid}}' "$nombre_muestra" 2>/dev/null) && [[ "$pid" != 0 ]]; then
      cg=$(awk -F: '$1 == "0" {print $3}' "/proc/$pid/cgroup" 2>/dev/null || true)
      pico=NA
      if [[ -n "$cg" && -r "/sys/fs/cgroup$cg/memory.peak" ]]; then
        pico=$(cat "/sys/fs/cgroup$cg/memory.peak" 2>/dev/null || echo NA)
      fi
      if muestra=$(docker stats --no-stream --format '{{.MemUsage}}\t{{.CPUPerc}}\t{{.PIDs}}' "$nombre_muestra" 2>/dev/null) && [[ -n "$muestra" ]]; then
        printf '%s\t%s\t%s\t%s\n' "$(date -u +%FT%TZ)" "$nombre_muestra" "$muestra" "$pico" >> "$ficha"
      fi
    fi
    sleep 5
  done
}

case "${1:-}" in
  verificar)
    docker run --rm --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,size=32m,mode=1777 \
      -e STRBX_QR_VERIFICACION=/tmp/verificacion "$imagen" verificar
    ;;
  respaldo)
    bloquear
    preparar
    respaldar
    ;;
  restaurar)
    bloquear
    restaurar "${2:-}"
    ;;
  iniciar)
    bloquear
    docker image inspect "$imagen" >/dev/null
    preparar
    if [[ ! -t 0 || ! -t 1 ]]; then
      echo 'Abre el piloto en una terminal privada interactiva para escanear el QR.' >&2
      exit 1
    fi
    if [[ ! -f "$base/ensayo.env" || $(stat -c %a "$base/ensayo.env") != 600 ]]; then
      echo 'Configura ensayo.env con permisos 600 y los dos números de ensayo.' >&2
      exit 1
    fi
    respaldar
    codigo=0
    docker run --rm -it --name "$nombre" --log-driver none --read-only \
      --cpus 1 --memory 512m --memory-swap 512m --pids-limit 64 \
      --cap-drop ALL --security-opt no-new-privileges \
      --tmpfs /tmp:rw,nosuid,nodev,size=32m,mode=1777 \
      --env-file "$base/ensayo.env" \
      --mount "type=bind,source=$datos,target=/datos" \
      --mount "type=bind,source=$claves/sesion.key,target=/datos/sesion.key,readonly" \
      --mount "type=bind,source=$claves/registro.key,target=/datos/registro.key,readonly" \
      "$imagen" piloto || codigo=$?
    if ! docker inspect "$nombre" >/dev/null 2>&1; then
      respaldar
    fi
    exit "$codigo"
    ;;
  medir)
    medir "${2:-180}" "${3:-ensayo}" "${4:-$nombre}"
    ;;
  *)
    echo 'Uso: bash operar.sh verificar | respaldo | restaurar ID | iniciar | medir [muestras] [etiqueta]'
    exit 2
    ;;
esac
