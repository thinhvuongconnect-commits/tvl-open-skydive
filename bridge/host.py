"""One-shot local Chrome Native Messaging bridge. Standard library only."""
import contextlib
import fcntl
import json
import os
import re
import stat
import struct
import sys
import time
import unicodedata
from pathlib import Path

HOST = "com.tvl.dot_bridge"
ROOT = ".tvl-dot-bridge"
TTL = 300
MAX_BODY = 8192
MAX_FRAME = 32768
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
CHAT = re.compile(r"https://chatgpt\.com/(?:g/g-[A-Za-z0-9_-]{3,200}/)?c/" + UUID + r"\Z")
ORIGIN = re.compile(r"chrome-extension://[a-p]{32}/\Z")
ID = re.compile(r"[0-9a-f]{1,32}-[0-9a-f]{1,32}\Z")


def valid_url(url):
    return isinstance(url, str) and CHAT.fullmatch(url) is not None


def check_file(fd, mode=0o600):
    s = os.fstat(fd)
    if not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != mode:
        raise PermissionError("unsafe file")


@contextlib.contextmanager
def private_dir(root):
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        s = os.fstat(fd)
        if s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o700:
            raise PermissionError("unsafe bridge directory")
        yield fd
    finally:
        os.close(fd)


def read_private(dfd, name, limit):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dfd)
    with os.fdopen(fd, "rb") as stream:
        check_file(stream.fileno())
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError("oversized file")
    return data


@contextlib.contextmanager
def locked(dfd):
    fd = os.open("lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600, dir_fd=dfd)
    try:
        check_file(fd)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield
    finally:
        os.close(fd)


def parse_pending(data, now):
    version, task_id, ts, body = data.decode("utf-8").split("\n", 3)
    if version != "TVL1" or not ID.fullmatch(task_id) or not re.fullmatch(r"[0-9]{1,12}", ts):
        raise ValueError("bad pending record")
    created = int(ts)
    if len(body.encode("utf-8")) > MAX_BODY or not body.strip() or any(
        unicodedata.category(c) == "Cc" and c not in "\n\t" for c in body
    ):
        raise ValueError("bad task body")
    if created > now + 5 or now - created >= TTL:
        return None
    return {"id": task_id, "body": body, "expires": created + TTL}


def dispatch(root, origin, request, now=None):
    """No network, shell, credentials, browser state, or arbitrary paths."""
    now = int(time.time()) if now is None else now
    if not isinstance(origin, str) or not ORIGIN.fullmatch(origin):
        return {"ok": False, "code": "origin"}
    if not isinstance(request, dict) or not valid_url(request.get("url")):
        return {"ok": False, "code": "target"}
    op = request.get("op")
    if op not in ("peek", "consume", "discard"):
        return {"ok": False, "code": "op"}
    allowed = {"op", "url"} if op == "peek" else {"op", "url", "id"}
    if set(request) != allowed or (op != "peek" and not isinstance(request.get("id"), str)):
        return {"ok": False, "code": "schema"}
    try:
        with private_dir(root) as dfd:
            if read_private(dfd, "origin.txt", 128).decode("ascii").strip() != origin:
                return {"ok": False, "code": "origin"}
            with locked(dfd):
                try:
                    raw = read_private(dfd, "pending.txt", MAX_BODY + 256)
                except FileNotFoundError:
                    return {"ok": False, "code": "empty"}
                pending = parse_pending(raw, now)
                if pending is None:
                    os.unlink("pending.txt", dir_fd=dfd)
                    return {"ok": False, "code": "expired"}
                if op == "peek":
                    return {"ok": True, **pending}
                if request["id"] != pending["id"]:
                    return {"ok": False, "code": "changed"}
                # Consume before returning body. Never silently retry a failed fill.
                os.unlink("pending.txt", dir_fd=dfd)
                if op == "discard":
                    return {"ok": True}
                return {"ok": True, **pending}
    except BlockingIOError:
        return {"ok": False, "code": "busy"}
    except (OSError, ValueError, UnicodeError):
        return {"ok": False, "code": "unsafe"}


def read_frame(stream):
    header = stream.read(4)
    if len(header) != 4:
        raise ValueError("short frame")
    size = struct.unpack("=I", header)[0]
    if not 1 <= size <= MAX_FRAME:
        raise ValueError("frame size")
    payload = stream.read(size)
    if len(payload) != size:
        raise ValueError("short payload")
    return json.loads(payload.decode("utf-8"))


def write_frame(stream, value):
    raw = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(raw) > MAX_FRAME:
        raise ValueError("response size")
    stream.write(struct.pack("=I", len(raw)) + raw)
    stream.flush()


def main():
    try:
        request = read_frame(sys.stdin.buffer)
        response = dispatch(Path.home() / ROOT, sys.argv[1] if len(sys.argv) == 2 else "", request)
    except (ValueError, UnicodeError, OSError):
        response = {"ok": False, "code": "frame"}
    write_frame(sys.stdout.buffer, response)


if __name__ == "__main__":
    main()
