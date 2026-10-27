"""Configura allowlist de prueba o atención WhatsApp en todas las líneas."""
import argparse
import os
import re
import secrets
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path


def configure(env_path: Path, phone: str) -> None:
    if not re.fullmatch(r"[1-9][0-9]{7,14}", phone):
        raise ValueError("Usa un teléfono internacional, solo dígitos")
    text = env_path.read_text(encoding="utf-8")
    # Estos valores son generados por este instalador; otros secretos del .env
    # se conservan byte a byte y nunca se interpretan ni imprimen.
    def current(key: str) -> str:
        found = re.findall(rf"^{re.escape(key)}=(.*)$", text, re.MULTILINE)
        if len(found) > 1:
            raise ValueError(f"Hay varias entradas {key}; revísalas primero")
        return found[0].strip().strip("\"'") if found else ""

    target = "http://agent:8000/vocero/dispatch"
    if current("BRAIN_DISPATCH_URL") not in ("", target):
        raise ValueError("Ya hay otro agente configurado; no se reemplazó")
    bot_key = current("BOT_API_KEY") or secrets.token_hex(32)
    password = current("NEA_DB_PASSWORD") or secrets.token_hex(32)
    if len(bot_key) < 32 or not re.fullmatch(r"[A-Za-z0-9_-]+", password):
        raise ValueError("La llave existente es corta o la contraseña requiere codificación URL")
    tester_ids = current("NEA_TESTER_WA_IDS") or (
        current("NEA_ALLOWED_WA_IDS")
        if current("AGENT_AUTO_REPLY_ALLOWLIST") == phone
        else phone
    )
    updates = {
        "BOT_API_KEY": bot_key,
        "NEA_DB_PASSWORD": password,
        "BRAIN_DISPATCH_URL": target,
        "BRAIN_HEALTH_URL": "http://agent:8000/health",
        "AGENT_AUTO_REPLY_ALLOWLIST": phone,
        "NEA_ALLOWED_WA_IDS": (current("NEA_ALLOWED_WA_IDS") or phone)
        if current("AGENT_AUTO_REPLY_ALLOWLIST") == phone else phone,
        "NEA_TESTER_WA_IDS": tester_ids,
    }
    for key, value in updates.items():
        line = f"{key}={value}"
        pattern = rf"^{re.escape(key)}=.*$"
        if re.search(pattern, text, re.MULTILINE):
            text = re.sub(pattern, lambda _: line, text, flags=re.MULTILINE)
        else:
            text = text.rstrip("\n") + "\n" + line + "\n"
    _guardar_env(env_path, text)
    print("Configuración preparada; secretos conservados en .env (0600).")
    print("Piloto restringido al teléfono indicado. El interruptor del CRM no se modificó.")


def configure_all_lines(env_path: Path) -> None:
    """Abre WhatsApp individual en todas las líneas sin perder /reset del tester."""
    text = env_path.read_text(encoding="utf-8")

    def current(key: str) -> str:
        found = re.findall(rf"^{re.escape(key)}=(.*)$", text, re.MULTILINE)
        if len(found) > 1:
            raise ValueError(f"Hay varias entradas {key}; revísalas primero")
        return found[0].strip().strip("\"'") if found else ""

    # Conserva la identidad de prueba solo para el comando /reset; no restringe
    # los mensajes automáticos a los otros contactos de WhatsApp.
    testers = current("NEA_TESTER_WA_IDS") or current("NEA_ALLOWED_WA_IDS")
    updates = {
        "AGENT_AUTO_REPLY_ALLOWLIST": "",
        "NEA_ALLOWED_WA_IDS": "",
        "NEA_TESTER_WA_IDS": testers,
    }
    for key, value in updates.items():
        line = f"{key}={value}"
        pattern = rf"^{re.escape(key)}=.*$"
        if re.search(pattern, text, re.MULTILINE):
            text = re.sub(pattern, lambda _: line, text, flags=re.MULTILINE)
        else:
            text = text.rstrip("\n") + "\n" + line + "\n"

    _guardar_env(env_path, text)
    print("WhatsApp individual habilitado en todas las líneas; grupos excluidos.")
    print("La lista de prueba se conserva solo para /reset; secretos intactos.")


def _guardar_env(env_path: Path, text: str) -> None:
    backup = env_path.with_name(".env.agent-backup-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))
    shutil.copyfile(env_path, backup)
    os.chmod(backup, 0o600)
    fd, temp_path = tempfile.mkstemp(prefix=".env.agent-", dir=env_path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
        os.chmod(temp_path, 0o600)
        os.replace(temp_path, env_path)
    finally:
        if os.path.exists(temp_path):
            os.unlink(temp_path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", type=Path, default=Path(".env"))
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--test-phone")
    mode.add_argument("--all-lines", action="store_true")
    arguments = parser.parse_args()
    try:
        if arguments.all_lines:
            configure_all_lines(arguments.env_file)
        else:
            configure(arguments.env_file, arguments.test_phone)
    except (ValueError, OSError):
        # Un error de sistema puede incluir datos de ruta/configuración; no
        # imprimir el entorno ni el contenido de sus variables.
        raise SystemExit("No se pudo preparar el piloto. Revisa el archivo y las entradas duplicadas/existentes.")
