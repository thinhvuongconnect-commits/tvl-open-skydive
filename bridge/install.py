"""Explicit per-user macOS registration. No sudo, network or auto-start."""
import argparse
import json
import os
import re
import shlex
import stat
import sys
from pathlib import Path

HOST = "com.tvl.dot_bridge"


def safe_root(home):
    root = home / ".tvl-dot-bridge"
    root.mkdir(mode=0o700, exist_ok=True)
    s = root.lstat()
    if not stat.S_ISDIR(s.st_mode) or s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o700:
        raise RuntimeError("unsafe existing directory")
    return root


def write_new(path, content, mode=0o600):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "wb") as stream:
        stream.write(content)


def register(home, extension_id, python, source):
    if not re.fullmatch("[a-p]{32}", extension_id) or not python.is_absolute():
        raise ValueError("invalid native host registration")
    root = safe_root(home)
    origin = f"chrome-extension://{extension_id}/"
    manifest_dir = home / "Library/Application Support/Google/Chrome/NativeMessagingHosts"
    manifest_dir.mkdir(parents=True, exist_ok=True)
    paths = [root / "origin.txt", root / "host.py", root / "host", manifest_dir / f"{HOST}.json"]
    if any(p.exists() or p.is_symlink() for p in paths):
        raise RuntimeError("registration already exists; do not overwrite")
    created = []
    try:
        # Registration is fixed to the ID of this unpacked extension.
        for path, data, mode in [
            (paths[0], (origin + "\n").encode(), 0o600),
            (paths[1], source.read_bytes(), 0o600),
            (paths[2], ("#!/bin/sh\nexec " + shlex.quote(str(python)) + " -I " + shlex.quote(str(paths[1])) + ' "$@"\n').encode(), 0o700),
            (paths[3], json.dumps({"name": HOST, "description": "TVL local draft bridge", "path": str(paths[2]), "type": "stdio", "allowed_origins": [origin]}, indent=2).encode(), 0o600),
        ]:
            write_new(path, data, mode)
            created.append(path)
    except Exception:
        for p in reversed(created):
            p.unlink(missing_ok=True)
        raise
    return paths


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--extension-id", required=True)
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    if sys.platform != "darwin" or not re.fullmatch("[a-p]{32}", args.extension_id):
        p.error("requires macOS and a valid Chrome extension ID")
    if sys.version_info < (3, 9):
        p.error("requires Python 3.9+")
    if not args.apply:
        print("Preview only: would register this extension ID for this user; no files changed.")
        return
    register(Path.home(), args.extension_id, Path(sys.executable).resolve(), Path(__file__).with_name("host.py"))
    print("TVL bridge registered locally. No task sent.")


if __name__ == "__main__":
    main()
