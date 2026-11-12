#!/usr/bin/env python3
"""Publica cantidades de inventario verificadas para el agente, sin secretos.

Se ejecuta en la VPS y reutiliza el lector de inventario de ventas desplegado:
plataformas activas, vencimientos y equivalencias. Nunca vende ni lee claves
de cuentas. Si falla no renueva el archivo: el CRM descarta lecturas caducadas.
"""
import argparse
import datetime
import json
import os
from pathlib import Path
import subprocess
import tempfile

# Identidades verificadas, sin mezclar modalidades o duraciones.
PLATFORMS = {
    "netflix": (11, "Netflix"), "disney": (6, "Disney Premium"),
    "prime": (3, "Amazon Prime Video"), "max": (5, "HBO Max"),
    "paramount": (45, "Paramount Plus"), "crunchyroll": (9, "Crunchyroll"),
    "spotify": (35, "Spotify 1 Mes"), "vix": (1, "Vix"),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--organization", required=True)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    if not args.organization.startswith("org_") or not args.organization[4:].isalnum():
        parser.error("Se requiere un ID de organización válido")
    script = '''
const pool = require('./src/db');
const {getSellableInventory} = require('./src/services/inventory.service');
const mapping = MAPPING;
(async () => {
  const items = [];
  for (const [key, [id, expectedName]] of Object.entries(mapping)) {
    const [[platform]] = await pool.query('SELECT id,name,is_active FROM platforms WHERE id=?', [id]);
    if (!platform || platform.name !== expectedName) continue;
    const stock = Number(platform.is_active) === 1
      ? await getSellableInventory({platformId:id,page:1,limit:1}) : {total:0};
    if (!Number.isInteger(stock.total) || stock.total < 0) throw Error('invalid_stock');
    items.push({key,platformId:id,platformName:expectedName,durationDays:30,available:stock.total});
  }
  console.log(JSON.stringify({items}));
  await pool.end();
})().catch(() => { console.error('stock_read_failed'); process.exit(1); });
'''.replace("MAPPING", json.dumps(PLATFORMS, ensure_ascii=True))
    result = subprocess.run(["docker", "exec", "-i", "-w", "/app/backend", "pagev3-migration-api-1", "node"], input=script, text=True, capture_output=True, check=True, timeout=45)
    items = json.loads(result.stdout)["items"]
    snapshot = {"version": 1, "organizationId": args.organization,
                "verifiedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(), "items": items}
    # Rename en el mismo volumen: la app solo ve el snapshot anterior o el nuevo.
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.output.parent, prefix=".commercial-stock-", delete=False) as file:
            temporary = Path(file.name)
            json.dump(snapshot, file, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())
        os.chmod(temporary, 0o644)
        os.replace(temporary, args.output)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()
    print(json.dumps({"verifiedAt": snapshot["verifiedAt"], "platforms": len(items), "available": sum(item["available"] > 0 for item in items)}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("stock_sync_failed: no se renovó la disponibilidad; revisa el servicio de inventario")
