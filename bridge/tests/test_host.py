import io
import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import host
import install

URL = "https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc"
ORIGIN = "chrome-extension://" + "a" * 32 + "/"


class HostTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name)
        self.root = self.home / host.ROOT
        self.root.mkdir(mode=0o700)
        self.write("origin.txt", ORIGIN.encode())
        self.now = 1_700_000_000

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, data, mode=0o600):
        p = self.root / name
        p.write_bytes(data)
        p.chmod(mode)

    def queue(self, id="a-b", created=None, body="Tìm 5 tin mới\nĐừng gửi email."):
        self.write("pending.txt", f"TVL1\n{id}\n{self.now if created is None else created}\n{body}".encode())

    def call(self, op="peek", url=URL, origin=ORIGIN, **kwargs):
        return host.dispatch(self.root, origin, {"op":op,"url":url,**kwargs}, self.now)

    def test_dynamic_account_selection_and_exact_url(self):
        self.queue()
        self.assertTrue(self.call()["ok"])
        another = "https://chatgpt.com/g/g-otherDot/c/abcdefab-1234-1234-1234-abcdefabcdef"
        self.assertTrue(self.call(url=another)["ok"])
        for url in ["https://chatgpt.com/", URL+"?x=1", URL+"#x", URL+"/", URL+"\n",
                    "https://chatgpt.com.evil.test/c/123", URL.replace("https","http"),
                    URL.replace("/c/","/share/"), URL.replace("chatgpt.com","chatgpt.com@evil.test")]:
            self.assertEqual(self.call(url=url)["code"], "target", url)

    def test_peek_consume_once_and_unicode(self):
        self.queue()
        task = self.call()
        self.assertEqual(task["body"], "Tìm 5 tin mới\nĐừng gửi email.")
        self.assertEqual(self.call("consume",id=task["id"]), task)
        self.assertEqual(self.call("consume",id=task["id"])["code"],"empty")

    def test_wrong_id_and_origin_do_not_consume(self):
        self.queue()
        self.assertEqual(self.call("consume",id="b-c")["code"],"changed")
        self.assertEqual(self.call("consume",id="a-b",origin="chrome-extension://"+"b"*32+"/")["code"],"origin")
        self.assertTrue(self.call()["ok"])

    def test_expired_and_future_fail_closed(self):
        for created in (self.now-300,self.now+6):
            self.queue(created=created)
            self.assertEqual(self.call()["code"],"expired")
            self.assertFalse((self.root/"pending.txt").exists())

    def test_discard_requires_id(self):
        self.queue()
        self.assertEqual(self.call("discard",id="bad")["code"],"changed")
        self.assertEqual(self.call("discard",id="a-b"),{"ok":True})
        self.assertEqual(self.call()["code"],"empty")

    def test_symlink_and_world_readable_rejected(self):
        self.queue()
        (self.root/"pending.txt").chmod(0o644)
        self.assertEqual(self.call()["code"],"unsafe")
        (self.root/"pending.txt").unlink()
        other = self.home/"private"
        other.write_text("fake")
        (self.root/"pending.txt").symlink_to(other)
        self.assertEqual(self.call()["code"],"unsafe")
        self.assertEqual(other.read_text(),"fake")

    def test_root_permissions(self):
        self.queue()
        self.root.chmod(0o755)
        self.assertEqual(self.call()["code"],"unsafe")

    def test_malformed_and_control_chars(self):
        for body in ("", "x\0y", "a"*8193):
            self.queue(body=body)
            self.assertEqual(self.call()["code"],"unsafe")
        self.write("pending.txt", b"broken record")
        self.assertEqual(self.call()["code"],"unsafe")

    def test_schema_and_unrecognized_operation(self):
        self.queue()
        self.assertEqual(self.call("exec")["code"],"op")
        self.assertEqual(self.call("peek",path="/etc/passwd")["code"],"schema")
        self.assertTrue(self.call()["ok"])

    def test_busy_lock(self):
        self.queue()
        with host.private_dir(self.root) as dfd, host.locked(dfd):
            self.assertEqual(self.call()["code"],"busy")

    def test_framing(self):
        s = io.BytesIO()
        host.write_frame(s, {"body":"Tiếng Việt"})
        s.seek(0)
        self.assertEqual(host.read_frame(s),{"body":"Tiếng Việt"})
        for malformed in (b"", b"123", struct.pack("=I",host.MAX_FRAME+1), struct.pack("=I",5)+b"{}"):
            with self.assertRaises(ValueError):
                host.read_frame(io.BytesIO(malformed))
        self.queue(body='"' * 8192)
        s = io.BytesIO()
        host.write_frame(s,self.call())
        s.seek(0)
        self.assertEqual(len(host.read_frame(s)["body"]),8192)

    def test_registration_no_overwrite(self):
        self.root.joinpath("origin.txt").unlink()
        python = Path(sys.executable)
        paths = install.register(self.home,"a"*32,python,Path(host.__file__))
        manifest = json.loads(paths[-1].read_text())
        self.assertEqual(manifest["allowed_origins"],[ORIGIN])
        self.assertTrue(paths[2].stat().st_mode & 0o100)
        with self.assertRaises(RuntimeError):
            install.register(self.home,"b"*32,python,Path(host.__file__))
        self.assertEqual(paths[0].read_text().strip(),ORIGIN)

    def test_real_native_host_process_with_dummy_home(self):
        import time
        self.queue(created=int(time.time()))
        frame = io.BytesIO()
        host.write_frame(frame, {"op":"peek","url":URL})
        env = {**os.environ,"HOME":str(self.home)}
        result = subprocess.run([sys.executable,"-I",host.__file__,ORIGIN],
                                input=frame.getvalue(),capture_output=True,env=env,timeout=5,check=True)
        self.assertEqual(result.stderr,b"")
        self.assertEqual(host.read_frame(io.BytesIO(result.stdout))["body"],"Tìm 5 tin mới\nĐừng gửi email.")


if __name__ == "__main__":
    unittest.main(verbosity=2)
