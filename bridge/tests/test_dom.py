"""Offline browser fixture; never connects to the real ChatGPT website."""
import os
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = "https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc"
SCRIPT = (Path(__file__).resolve().parents[1] / "extension/policy.js").read_text()
FILL = SCRIPT.split("export function fillComposer", 1)[1]
FILL = "(function fillComposer" + FILL + ")"


class DOMTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = sync_playwright().start()
        cls.browser = cls.p.chromium.launch(executable_path=os.environ.get("TVL_CHROMIUM") or None, headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()

    def setUp(self):
        self.page = self.browser.new_page()
        self.page.route("**/*", lambda route: route.fulfill(
            status=200, content_type="text/html", body="<html><body></body></html>"
        ) if route.request.is_navigation_request() else route.abort())
        self.page.goto(URL)

    def tearDown(self):
        self.page.close()

    def fixture(self, html):
        self.page.evaluate("(html) => document.body.innerHTML=html", html)
        self.page.evaluate("window.sends=0; window.addEventListener('keydown', e=>{if(e.key==='Enter')window.sends++}); document.querySelector('button')?.addEventListener('click',()=>window.sends++);")

    def fill(self, body="Tìm việc & <test>", url=URL):
        return self.page.evaluate(f"([url,body])=>{FILL}(url,body)", [url,body])

    def test_contenteditable_plain_text_no_send(self):
        self.fixture('<div id="prompt-textarea" contenteditable="true"><p><br></p></div><button>Send</button>')
        self.assertEqual(self.fill()["ok"],True)
        self.assertEqual(self.page.locator("#prompt-textarea").inner_text(),"Tìm việc & <test>")
        self.assertEqual(self.page.locator("#prompt-textarea test").count(),0)
        self.assertEqual(self.page.evaluate("window.sends"),0)

    def test_textarea_no_send(self):
        self.fixture('<textarea id="prompt-textarea"></textarea><button>Send</button>')
        self.assertEqual(self.fill()["ok"],True)
        self.assertEqual(self.page.locator("textarea").input_value(),"Tìm việc & <test>")
        self.assertEqual(self.page.evaluate("window.sends"),0)

    def test_reject_existing_even_whitespace(self):
        for content in ("already typing"," "):
            self.fixture(f'<textarea id="prompt-textarea">{content}</textarea>')
            self.assertEqual(self.fill()["code"],"occupied")
            self.assertEqual(self.page.locator("textarea").input_value(),content)

    def test_reject_wrong_conversation(self):
        self.fixture('<textarea id="prompt-textarea"></textarea>')
        self.assertEqual(self.fill(url=URL.replace("abc","def"))["code"],"target")
        self.assertEqual(self.page.locator("textarea").input_value(),"")

    def test_reject_missing_ambiguous_hidden_or_disabled(self):
        for html in ('<textarea></textarea>','<textarea id="prompt-textarea"></textarea>'*2,
                     '<textarea id="prompt-textarea" hidden></textarea>',
                     '<textarea id="prompt-textarea" disabled></textarea>'):
            self.fixture(html)
            self.assertEqual(self.fill()["code"],"composer")

    def test_reject_target_changed_during_focus(self):
        self.fixture('<textarea id="prompt-textarea"></textarea>')
        self.page.evaluate("document.querySelector('textarea').addEventListener('focus',()=>history.pushState({},'', '/c/other'))")
        self.assertEqual(self.fill()["code"],"changed")
        self.assertEqual(self.page.locator("textarea").input_value(),"")

    def test_multiline_vietnamese(self):
        self.fixture('<div id="prompt-textarea" contenteditable="true"><p><br></p></div>')
        body="Dòng một\nDòng hai"
        self.assertEqual(self.fill(body)["ok"],True)
        self.assertEqual(self.page.locator("#prompt-textarea").inner_text(),body)


if __name__ == "__main__":
    unittest.main(verbosity=2)
