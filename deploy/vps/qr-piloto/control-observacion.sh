#!/usr/bin/env bash
set -euo pipefail

# Acceso privado por SSH. Nunca imprime el token.
case "${1:-}" in
  2) puerto=18082 ;;
  4) puerto=18084 ;;
  *) exit 2 ;;
esac
case "${2:-}" in
  estado) ruta=status; metodo=GET ;;
  conectar) ruta=connect; metodo=POST ;;
  observacion) ruta=observacion; metodo=GET ;;
  auditoria) ruta=auditoria; metodo=GET ;;
  *) exit 2 ;;
esac
token=$(cat /opt/strbx/sites/crm/whatsapp-observacion/api.token)
printf 'header = "Authorization: Bearer %s"\n' "$token" |
  curl --silent --show-error --fail --max-time 8 --config - \
    --request "$metodo" "http://127.0.0.1:${puerto}/${ruta}"
