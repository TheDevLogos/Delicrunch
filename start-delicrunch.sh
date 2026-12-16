#!/usr/bin/env bash
# Starts the configured DeliCrunch backend and Expo frontend.
# It does not create or overwrite environment files, reset the database, or seed data.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PORT="${PORT:-5001}"
BACKEND_PID=""
FRONTEND_PID=""

cd "$ROOT_DIR"

if [[ ! -d Backend || ! -d Frontend ]]; then
  echo "Ejecuta este script desde una copia completa de DeliCrunch." >&2
  exit 1
fi

if [[ ! -f Backend/.env ]]; then
  echo "Falta Backend/.env. Copia Backend/.env.example y configura secretos fuera de Git." >&2
  exit 1
fi

if [[ ! -f Frontend/.env ]]; then
  echo "Aviso: no existe Frontend/.env; Expo usará la URL y la clave publicable compiladas."
fi

cleanup() {
  trap - EXIT INT TERM
  [[ -n "$FRONTEND_PID" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  [[ -n "$BACKEND_PID" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [[ ! -d Backend/node_modules ]]; then
  echo "Instalando dependencias exactas del backend…"
  (cd Backend && npm ci --no-audit --no-fund)
fi

if [[ ! -d Frontend/node_modules ]]; then
  echo "Instalando dependencias exactas del frontend…"
  (cd Frontend && npm ci --no-audit --no-fund)
fi

echo "Iniciando backend en el puerto $BACKEND_PORT…"
(cd Backend && npm start) &
BACKEND_PID=$!

ready=false
for _ in {1..30}; do
  if curl -fsS "http://127.0.0.1:$BACKEND_PORT/api/health" >/dev/null 2>&1; then
    ready=true
    break
  fi
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "El backend terminó antes de quedar disponible." >&2
    exit 1
  fi
  sleep 1
done

if [[ "$ready" != true ]]; then
  echo "El backend no respondió en /api/health." >&2
  exit 1
fi

echo "Iniciando Expo. Stripe permanece desactivado salvo configuración expresa del entorno."
(cd Frontend && npm start) &
FRONTEND_PID=$!

echo "Backend PID $BACKEND_PID; Expo PID $FRONTEND_PID."
echo "Pulsa Ctrl+C para detener solo los procesos iniciados por este script."
wait "$BACKEND_PID" "$FRONTEND_PID"
