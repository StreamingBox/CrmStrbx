#!/usr/bin/env python3
"""Deduplica adjuntos inmutables por contenido. Conserva todas las rutas."""
import argparse
import collections
import ctypes
import hashlib
import json
import os
import re
import stat
import time
import uuid


def signature(s):
    return (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_mode, s.st_uid, s.st_gid)


def digest(path, expected):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as f:
        if signature(os.fstat(f.fileno())) != signature(expected):
            return None
        value = hashlib.file_digest(f, "sha256").digest()
        return value if signature(os.fstat(f.fileno())) == signature(expected) else None


def exchange(a, b):
    libc = ctypes.CDLL(None, use_errno=True)
    fn = getattr(libc, "renameat2", None)
    if fn is None:
        raise OSError("renameat2 no disponible")
    if fn(-100, os.fsencode(a), -100, os.fsencode(b), 2) != 0:
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--min-age-hours", type=int, default=24)
    args = parser.parse_args()
    root = os.path.realpath(args.root)
    if not os.path.isabs(args.root) or not os.path.isdir(root) or args.min_age_hours < 1:
        raise SystemExit("Directorio o antigüedad inválidos")
    by_size = collections.defaultdict(list)
    now = time.time()
    for org in os.scandir(root):
        if not org.is_dir(follow_symlinks=False) or not re.fullmatch(r"org_[a-z0-9]{20}", org.name):
            continue
        for entry in os.scandir(org.path):
            if not re.fullmatch(r"ma_[a-z0-9]{20}", entry.name):
                continue
            try:
                s = entry.stat(follow_symlinks=False)
                if (not stat.S_ISREG(s.st_mode) or not s.st_size or
                    now - s.st_mtime < args.min_age_hours * 3600 or os.listxattr(entry.path)):
                    continue
                key = (org.name, s.st_dev, s.st_size, stat.S_IMODE(s.st_mode), s.st_uid, s.st_gid)
                by_size[key].append((entry.path, s))
            except OSError:
                continue
    counts = dict(hashed=0, duplicatePaths=0, linked=0, reclaimedBytes=0, errors=0)
    for entries in by_size.values():
        if len(entries) < 2:
            continue
        by_hash = collections.defaultdict(list)
        cached = {}
        for path, s in entries:
            inode = (s.st_dev, s.st_ino)
            try:
                if inode not in cached:
                    cached[inode] = digest(path, s)
                    counts["hashed"] += 1
                h = cached[inode]
                if h is not None:
                    by_hash[h].append((path, s))
            except OSError:
                counts["errors"] += 1
        for matches in by_hash.values():
            source, ss = matches[0]
            for target, ts in matches[1:]:
                if (ss.st_dev, ss.st_ino) == (ts.st_dev, ts.st_ino) or ts.st_nlink != 1:
                    continue
                counts["duplicatePaths"] += 1
                if not args.apply:
                    continue
                temp = target + ".dedup-" + uuid.uuid4().hex
                swapped = False
                try:
                    if signature(os.lstat(source)) != signature(ss) or signature(os.lstat(target)) != signature(ts):
                        continue
                    os.link(source, temp, follow_symlinks=False)
                    if signature(os.lstat(temp)) != signature(ss):
                        os.unlink(temp)
                        continue
                    exchange(temp, target)
                    swapped = True
                    old = os.lstat(temp)
                    if signature(old) != signature(ts):
                        # Conserva ambos archivos si otro proceso cambió el destino.
                        if signature(os.lstat(target)) == signature(ss):
                            exchange(temp, target)
                            swapped = False
                            os.unlink(temp)
                        counts["errors"] += 1
                        continue
                    os.unlink(temp)
                    counts["linked"] += 1
                    counts["reclaimedBytes"] += old.st_blocks * 512
                except OSError:
                    counts["errors"] += 1
                    if not swapped:
                        try:
                            os.unlink(temp)
                        except FileNotFoundError:
                            pass
    print(json.dumps(counts))
    if counts["errors"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
