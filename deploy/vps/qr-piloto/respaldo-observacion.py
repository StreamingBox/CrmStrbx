"""Respaldo cifrado de MariaDB antes de preparar la vinculación en la VPS."""
import json
import os
import secrets
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path

from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes


def main():
    privado = Path("/opt/strbx/sites/crm/whatsapp-observacion")
    destino = Path("/opt/strbx/backups")
    privado.mkdir(mode=0o700, parents=True, exist_ok=True)
    clave_path = privado / "respaldo.key"
    if not clave_path.exists():
        with os.fdopen(os.open(clave_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
            f.write(secrets.token_bytes(32))
    clave = clave_path.read_bytes()
    if len(clave) != 32:
        raise ValueError("Clave de respaldo inválida")
    url = subprocess.check_output(
        ["docker", "exec", "strbx-crm-app-1", "printenv", "DATABASE_URL"], text=True
    ).strip()
    db = urllib.parse.urlsplit(url)
    if db.scheme not in ("mysql", "mariadb") or not db.hostname or not db.username:
        raise ValueError("URL de base de datos inválida")

    def citar(v):
        return json.dumps(urllib.parse.unquote(v), ensure_ascii=False)

    config = (
        "[client]\n"
        f"host={citar(db.hostname)}\nport={db.port or 3306}\n"
        f"user={citar(db.username)}\npassword={citar(db.password or '')}\n"
        "ssl-verify-server-cert\n"
    )
    nombre = urllib.parse.unquote(db.path.lstrip("/"))
    comando = [
        "docker", "run", "--rm", "-i", "--network", "host", "--tmpfs", "/tmp",
        "--entrypoint", "sh", "mariadb:11.8.9", "-c",
        'umask 077; cat > /tmp/cliente.cnf; exec mariadb-dump --defaults-file=/tmp/cliente.cnf '
        '--single-transaction --quick --skip-lock-tables --databases "$1"',
        "sh", nombre,
    ]
    destino.mkdir(mode=0o700, parents=True, exist_ok=True)
    final = destino / "crm-pre-whatsapp-observacion.sql.gz.aesgcm"
    if final.exists():
        raise ValueError("El respaldo de esta operación ya existe")
    nonce = secrets.token_bytes(12)
    cifrador = Cipher(algorithms.AES(clave), modes.GCM(nonce)).encryptor()
    with tempfile.NamedTemporaryFile(dir=destino, delete=False) as salida:
        temporal = Path(salida.name)
        try:
            salida.write(b"STRBXGCM1" + nonce)
            compresor = __import__("zlib").compressobj(level=6, wbits=31)
            with tempfile.TemporaryFile() as errores:
                proceso = subprocess.Popen(comando, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=errores)
                assert proceso.stdin and proceso.stdout
                proceso.stdin.write(config.encode())
                proceso.stdin.close()
                total = 0
                while bloque := proceso.stdout.read(1024 * 1024):
                    total += len(bloque)
                    salida.write(cifrador.update(compresor.compress(bloque)))
                if proceso.wait() != 0 or total < 1024:
                    raise RuntimeError("Falló la exportación de la base de datos")
            salida.write(cifrador.update(compresor.flush()) + cifrador.finalize() + cifrador.tag)
            salida.flush()
            os.fsync(salida.fileno())
        except BaseException:
            temporal.unlink(missing_ok=True)
            raise
    temporal.rename(final)
    # Verifica autenticación y descompresión del archivo antes de darlo por válido.
    import zlib
    with final.open("rb") as f:
        if f.read(9) != b"STRBXGCM1":
            raise ValueError("Cabecera inválida")
        iv = f.read(12)
        f.seek(-16, 2)
        tag = f.read(16)
        restante = f.tell() - 16 - 21
        f.seek(21)
        descifrador = Cipher(algorithms.AES(clave), modes.GCM(iv, tag)).decryptor()
        descompresor = zlib.decompressobj(31)
        recuperado = 0
        while restante:
            bloque = f.read(min(restante, 1024 * 1024))
            if not bloque:
                raise ValueError("Respaldo truncado")
            restante -= len(bloque)
            recuperado += len(descompresor.decompress(descifrador.update(bloque)))
        recuperado += len(descompresor.decompress(descifrador.finalize()))
        if not descompresor.eof or recuperado != total:
            raise ValueError("La verificación del respaldo falló")
    print(f"Respaldo verificado, {final.stat().st_size} bytes")


if __name__ == "__main__":
    main()
