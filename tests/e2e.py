"""Browser tests for the three test pages against the mock backend (real backend code, in-memory Google).

python tests/e2e.py <OCEAN_TEST folder> <Work_Values_TEST folder> [RIASEC|OCEAN|WV]
Needs: pip install playwright, node, and Google Chrome.
"""
import json
import pathlib
import random
import re
import subprocess
import sys
import urllib.request

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
ONLY = sys.argv[3] if len(sys.argv) > 3 else None
SITES = {"RIASEC": ("RIASEC_TEST", ROOT, 42), "OCEAN": ("OCEAN_TEST", pathlib.Path(sys.argv[1]).resolve(), 25),
         "WV": ("Work_Values_TEST", pathlib.Path(sys.argv[2]).resolve(), 32)}
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css"}
failures = []


class Server:
    def __init__(self):
        self.p = subprocess.Popen(["node", str(ROOT / "backend/test/dev_server.js"), "0"], stdout=subprocess.PIPE, text=True)
        self.url = "http://127.0.0.1:" + self.p.stdout.readline().split()[1]

    def req(self, path, data=None):
        r = urllib.request.Request(self.url + path, data=data.encode() if isinstance(data, str) else data)
        with urllib.request.urlopen(r, timeout=30) as res:
            return json.loads(res.read())

    def tabs(self):
        return self.req("/__state")["tabs"]

    def students(self):
        return self.tabs()["Students"]


class Device:
    """One browser context. `net` switches the mock web app: ok / down / old (the script still deployed today)."""

    def __init__(self, browser, server, shared_remote=True):
        self.server, self.shared_remote, self.net, self.sent = server, shared_remote, "ok", []
        self.firebase, self.docs = None, []  # None = switched off in the page; ok / down
        self.ctx = browser.new_context(reduced_motion="reduce")
        self.ctx.route("**/*", self.route)

    def route(self, route):
        url = route.request.url
        if url.startswith("https://script.google.com/"):
            body = json.loads(route.request.post_data)
            self.sent.append(body)
            if self.net == "down" or self.net == body["action"] + "-down":
                return route.abort()
            if self.net == "old":
                out = {"ok": False, "error": "bad sid"}
            else:
                out = self.server.req("/exec", route.request.post_data)
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(out),
                                 headers={"Access-Control-Allow-Origin": "*"})
        if url.startswith("https://firestore.googleapis.com/"):
            if self.firebase != "ok":
                return route.abort()
            if route.request.method == "POST":
                self.docs.append({"name": url.split("documentId=")[1], "createTime": "2026-12-22T10:00:00Z",
                                  **json.loads(route.request.post_data)})
            return route.fulfill(status=200, content_type="application/json", body="{}",
                                 headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"})
        if url.startswith("https://mycareerhorizons.github.io/"):
            repo, _, rest = url.split(".io/", 1)[1].split("?")[0].partition("/")
            if repo == "RIASEC_TEST" and rest.startswith("shared/") and not self.shared_remote:
                return route.fulfill(status=404, body="not yet")
            folder = next(f for name, f, _ in SITES.values() if name == repo)
            file = folder / (rest or "index.html")
            if not file.is_file():
                return route.fulfill(status=404, body="")
            body = file.read_text(encoding="utf-8")
            if file.name == "submit.js":
                body = re.sub(r'FIREBASE_PROJECT = "[^"]*"', f'FIREBASE_PROJECT = "{"demo" if self.firebase else ""}"', body)
            return route.fulfill(status=200, content_type=TYPES.get(file.suffix, "text/plain"), body=body)
        return route.abort()  # web fonts etc.

    def open(self, test, client="TEST-A", page=None):
        page = page or self.ctx.new_page()
        page.errors = []
        page.on("pageerror", lambda e: page.errors.append(str(e)))
        page.clock.install()
        q = f"?client={client}" if client is not None else ""
        page.goto(f"https://mycareerhorizons.github.io/{SITES[test][0]}/{q}")
        return page


def screen1(page, name, email):
    page.get_by_label("Full name").fill(name)
    page.get_by_label("Email").fill(email)
    page.get_by_role("button", name="Continue").click()


def screen2(page, dream="To fly", phone=""):
    page.get_by_label("Phone (optional)").fill(phone)
    page.get_by_label("Age").fill("16")
    page.get_by_label("Year / grade").select_option("Year 11")
    page.get_by_label("Hobbies").fill("Chess")
    page.get_by_label("Your impossible dream").fill(dream)
    page.get_by_role("button", name="Begin the test").click()


def answer_all(page, answers):
    expect(page.locator(".qtext")).to_be_visible()
    for i, a in enumerate(answers, 1):
        expect(page.locator("#status")).to_have_text(f"Statement {i} of {len(answers)}")
        page.keyboard.press(str(a))
        page.clock.run_for(1300)
    expect(page.locator(".results")).to_be_visible()


def fail_for_a_while(page):
    """Run through the quiet retries until the page admits it could not save."""
    for _ in range(20):
        page.wait_for_timeout(150)
        if page.locator(".savebox .bad").count():
            return
        page.clock.run_for(30000)


def case(name):
    def wrap(fn):
        def run(*args):
            try:
                fn(*args)
                print(f"  ok   {name} [{args[2]}]")
            except Exception as exc:
                failures.append(name)
                print(f"  FAIL {name} [{args[2]}]: {str(exc)[:600]}")
        return run
    return wrap


@case("new student: full form, test, one row, scores match")
def new_student(browser, server, test):
    d = Device(browser, server)
    page = d.open(test)
    screen1(page, "Sam Example", "Sam@Example.com")
    screen2(page, dream="x" * 600)
    n = SITES[test][2]
    answer_all(page, [random.randint(1, 5) for _ in range(n)])
    expect(page.locator(".savebox .ok")).to_be_visible()
    sent = d.sent[-1]
    assert sent["action"] == "submit" and sent["test"] == test and sent["client"] == "TEST-A" and f"q{n}" in sent
    row = server.students()[0]
    assert row["email"] == "sam@example.com" and len(row["dream"]) == 600 and row["grade"] == "Year 11"
    stored = page.evaluate("JSON.stringify(localStorage)")
    assert "sam@example.com" in stored and "Chess" not in stored and "xxxx" not in stored
    profile = json.loads(json.loads(stored)["ch_profile_TEST-A"])
    assert sorted(profile) == ["client", "email", "name"]
    assert not page.errors, page.errors
    d.ctx.close()


@case("returning student on a new device: welcome back, no details asked")
def returning(browser, server, test):
    first = Device(browser, server)
    page = first.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page, phone="+971 50 000 0000")
    answer_all(page, [3] * SITES[test][2])
    expect(page.locator(".savebox .ok")).to_be_visible()
    d = Device(browser, server)
    page = d.open(test)
    screen1(page, "Sam Example", "SAM@example.com")
    expect(page.get_by_role("heading", name="Welcome back, Sam")).to_be_visible()
    expect(page.get_by_label("Age")).to_have_count(0)
    page.get_by_role("button", name="Start the test").click()
    answer_all(page, [4] * SITES[test][2])
    expect(page.locator(".savebox .ok")).to_be_visible()
    assert d.sent[-1]["dream"] == "" and d.sent[-1]["phone"] == ""
    rows = server.students()
    assert len(rows) == 1 and rows[0]["phone"] == "+971 50 000 0000"
    # same device, new tab: the stored name and email go straight to the lookup
    again = d.open(test)
    expect(again.get_by_role("heading", name="Welcome back, Sam")).to_be_visible()
    again.get_by_role("button", name="Not you?").click()
    expect(again.get_by_label("Full name")).to_have_value("")


@case("missing, unknown and finished client codes stop, nothing saved")
def bad_client(browser, server, test):
    for code in (None, "", "bad code!"):
        d = Device(browser, server)
        page = d.open(test, code)
        expect(page.get_by_role("alert")).to_contain_text("This link isn’t complete")
        assert not d.sent
    d = Device(browser, server)
    page = d.open(test, "NOPE")
    screen1(page, "Sam Example", "sam@example.com")
    expect(page.get_by_role("alert")).to_contain_text("This link isn’t complete")
    page.keyboard.press("3")
    expect(page.locator("#stage")).to_be_hidden()
    # finished client: the device copy is cleared
    page = d.open(test, "TEST-B")
    screen1(page, "Sam Example", "sam@example.com")
    expect(page.get_by_label("Age")).to_be_visible()
    page.evaluate("localStorage.setItem('ch_profile_TEST-B', JSON.stringify({name:'Sam',email:'sam@example.com',client:'TEST-B'}))")
    server.req("/__call", json.dumps({"fn": "finishClient", "args": ["TEST-B", "TEST-B", True]}))
    page = d.open(test, "TEST-B")
    expect(page.get_by_role("alert")).to_contain_text("This link isn’t complete")
    assert page.evaluate("localStorage.getItem('ch_profile_TEST-B')") is None
    assert not server.students()


@case("network failure during lookup still lets the student take the test")
def lookup_down(browser, server, test):
    d = Device(browser, server)
    d.net = "lookup-down"
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page)
    d.net = "ok"
    answer_all(page, [3] * SITES[test][2])
    expect(page.locator(".savebox .ok")).to_be_visible()
    assert len(server.students()) == 1


@case("failed submit can be retried (and survives a reload) without a duplicate")
def retry(browser, server, test):
    d = Device(browser, server)
    d.net = "submit-down"
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page)
    answer_all(page, [2] * SITES[test][2])
    fail_for_a_while(page)
    expect(page.locator(".savebox .bad")).to_contain_text("Couldn’t save")
    assert not server.students()
    page.once("dialog", lambda dialog: dialog.accept())  # "leave this page?" while the answers are unsaved
    page.reload()
    fail_for_a_while(page)
    expect(page.locator(".savebox .bad")).to_contain_text("Couldn’t save")
    d.net = "ok"
    page.get_by_role("button", name="Try again").click()
    expect(page.locator(".savebox .ok")).to_be_visible()
    log = server.tabs()["Log_" + test]
    assert len(server.students()) == 1 and len(log) == 1
    assert len({s["sid"] for s in d.sent if s["action"] == "submit"}) == 1


@case("busy web app: the page saves by itself, once, with no click")
def auto_retry(browser, server, test):
    d = Device(browser, server)
    d.net = "submit-down"
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page)
    answer_all(page, [2] * SITES[test][2])
    expect(page.locator(".savebox")).to_contain_text("Do not close this page")
    page.wait_for_timeout(200)
    d.net = "ok"
    page.clock.run_for(8000)
    expect(page.locator(".savebox .ok")).to_be_visible()
    assert len(server.tabs()["Log_" + test]) == 1
    assert "ch_outbox_" not in page.evaluate("JSON.stringify(localStorage)")
    assert not page.errors, page.errors


@case("Sheet busy for 5 minutes: timer runs, then Firebase takes it, then the Sheet collects it")
def overflow(browser, server, test):
    d = Device(browser, server)
    d.net, d.firebase = "submit-down", "ok"
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page, dream="To fly")
    answer_all(page, [2] * SITES[test][2])
    secs = lambda: (lambda m, s: int(m) * 60 + int(s))(*page.locator(".timer").inner_text().split(":"))
    for _ in range(9):
        page.clock.run_for(30000)
        page.wait_for_timeout(60)
    assert 265 <= secs() < 300, secs()
    assert not d.docs, "Firebase used too early"
    page.clock.run_for(50000)
    expect(page.locator(".savebox .ok")).to_be_visible()
    assert len(d.docs) == 1 and "ch_outbox_" not in page.evaluate("JSON.stringify(localStorage)")
    assert not server.students()
    server.req("/__call", json.dumps({"fn": "importDocs_", "args": [d.docs]}))
    rows = server.students()
    assert len(rows) == 1 and rows[0]["dream"] == "To fly" and len(server.tabs()["Log_" + test]) == 1
    assert not page.errors, page.errors


@case("tab closed before saving: opening any of the three tests later sends it")
def outbox(browser, server, test):
    d = Device(browser, server)
    d.net = "submit-down"
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page, dream="To fly")
    answer_all(page, [2] * SITES[test][2])
    page.wait_for_timeout(200)
    page.close()
    assert not server.students()
    d.net = "ok"
    other = d.open("OCEAN" if test != "OCEAN" else "RIASEC")
    expect(other.locator("#intro")).to_be_visible()
    other.wait_for_function("!JSON.stringify(localStorage).includes('ch_outbox_')")
    rows = server.students()
    assert len(rows) == 1 and rows[0]["dream"] == "To fly" and len(server.tabs()["Log_" + test]) == 1


@case("an older cached submit.js from the RIASEC site: the local copy takes over")
def old_shared(browser, server, test):
    d = Device(browser, server)
    d.ctx.route("**/RIASEC_TEST/shared/submit.js*", lambda r: r.fulfill(
        status=200, content_type="text/javascript", body="window.CHSubmit={post(){}}"))
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    screen2(page)
    answer_all(page, [3] * SITES[test][2])
    expect(page.locator(".savebox .ok")).to_be_visible()


@case("old script still deployed: page says it is not open, nothing is sent to it but the lookup")
def old_backend(browser, server, test):
    d = Device(browser, server)
    d.net = "old"
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    expect(page.get_by_role("alert")).to_contain_text("isn’t open yet")
    assert [s["action"] for s in d.sent] == ["lookup"]


@case("shared files missing on the RIASEC site: the local copy is used")
def fallback(browser, server, test):
    d = Device(browser, server, shared_remote=False)
    page = d.open(test)
    screen1(page, "Sam Example", "sam@example.com")
    expect(page.get_by_label("Age")).to_be_visible()


@case("results on a small phone: save status and retry button are visible inside the book")
def small_screen(browser, server, test):
    for net in ("ok", "submit-down"):
        d = Device(browser, server)
        d.net = net
        page = d.open(test)
        page.set_viewport_size({"width": 360, "height": 700})
        screen1(page, "Sam Example", f"{net}@example.com")
        screen2(page)
        answer_all(page, [5] * SITES[test][2])
        if net != "ok":
            fail_for_a_while(page)
        target = page.locator(".savebox .ok" if net == "ok" else ".savebox .retry")
        expect(target).to_be_visible()
        book, box = page.locator(".book").bounding_box(), target.bounding_box()
        assert box["y"] + box["height"] <= book["y"] + book["height"], (box, book)
        d.ctx.close()


@case("20 random answer sets: page scores equal backend scores")
def scoring(browser, server, test):
    n = SITES[test][2]
    rng = random.Random(7)
    for i in range(20):
        d = Device(browser, server)
        page = d.ctx.new_page()
        d.open(test, page=page)
        answers = [rng.randint(1, 5) for _ in range(n)]
        key = f"{test.lower()}_v2_TEST-A"
        saved = {"info": {"client": "TEST-A", "name": f"Student {i:02d}", "email": f"s{i}@example.com", "isNew": False},
                 "answers": answers, "idx": n, "sid": f"random-sid-{test}-{i:03d}", "saved": False}
        page.evaluate("([k, v]) => sessionStorage.setItem(k, v)", [key, json.dumps(saved)])
        page.reload()
        expect(page.locator(".savebox .ok")).to_be_visible()
        d.ctx.close()
    tabs = server.tabs()
    assert len(tabs["Log_" + test]) == 20
    assert not [r for r in tabs["Review"] if "mismatch" in r["reason"]], "page and backend disagree"


def main():
    server = Server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            for test in SITES:
                if ONLY and test != ONLY:
                    continue
                for fn in (new_student, returning, bad_client, lookup_down, retry, auto_retry, overflow, outbox, old_shared, old_backend, fallback, small_screen, scoring):
                    if test == "RIASEC" and fn in (fallback, old_shared):  # RIASEC serves its own shared files
                        continue
                    server.req("/__reset", "{}")
                    fn(browser, server, test)
            browser.close()
    finally:
        server.p.kill()
    print(f"{len(failures)} failures")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
