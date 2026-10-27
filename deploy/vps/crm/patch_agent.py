"""Conectar la adaptación a la versión fijada de Nea, fallando si cambia."""
from pathlib import Path

source = Path("/app/app/prompt.py")
text = source.read_text(encoding="utf-8")
needle = "    return text\n\n\ndef _business_block"
if text.count(needle) != 1:
    raise SystemExit("El punto de extensión de Nea cambió; revisar antes de construir")
replacement = "    from app.commercial_chassis import adapt_commercial_chassis\n    return adapt_commercial_chassis(text, profile.role)\n\n\ndef _business_block"
source.write_text(text.replace(needle, replacement, 1), encoding="utf-8")
