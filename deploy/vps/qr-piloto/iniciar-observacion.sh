#!/usr/bin/env bash
set -euo pipefail
umask 077

base=/opt/strbx/sites/crm/whatsapp-observacion
datos=/srv/strbx/data/crm/whatsapp-observacion
directorio=$(cd -- "$(dirname -- "$0")" && pwd)
docker image inspect strbx-qr-observacion:1.11.11 >/dev/null
install -d -m 700 "$base"
for linea in wa2 wa4; do
  if [[ ! -e "$base/$linea.key" ]]; then
    openssl rand -hex 32 > "$base/$linea.key"
    chown 65532:65532 "$base/$linea.key"
    chmod 400 "$base/$linea.key"
  fi
  install -d -o 65532 -g 65532 -m 700 "$datos/$linea"
done
if [[ ! -e "$base/compose.env" ]]; then
  api=$(openssl rand -hex 32)
  crm=$(openssl rand -hex 32)
  printf 'WHATSAPP_SHADOW_IMAGE=strbx-qr-observacion:1.11.11\nWHATSAPP_SHADOW_API_TOKEN=%s\nWHATSAPP_SHADOW_CRM_TOKEN=%s\n' "$api" "$crm" > "$base/compose.env"
  printf '%s' "$api" > "$base/api.token"
fi
docker compose --env-file "$base/compose.env" -f "$directorio/compose-observacion.yml" config --quiet
docker compose --env-file "$base/compose.env" -f "$directorio/compose-observacion.yml" up -d
