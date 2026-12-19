"""Whole report run without Google or GitHub: 60 fictional students submit to the mock backend,
staff press Make reports, the real render.py fetches, renders and uploads.

python tests/render_e2e.py <renderer folder>
"""
import base64
import io
import json
import os
import pathlib
import random
import subprocess
import sys
import time
import zipfile

import pymupdf

sys.path.insert(0, str(pathlib.Path(__file__).parent))
_argv, sys.argv = sys.argv, [sys.argv[0], ".", "."]
from e2e import ROOT, Server  # noqa: E402
sys.argv = _argv

RENDERER = pathlib.Path(sys.argv[1]).resolve()
KEY = "test-render-key-not-a-secret-0123456789abcdef"
ITEMS = {"RIASEC": 42, "OCEAN": 25, "WV": 32}
COMBOS = [["RIASEC"], ["OCEAN"], ["WV"], ["RIASEC", "OCEAN"], ["RIASEC", "WV"], ["OCEAN", "WV"], ["RIASEC", "OCEAN", "WV"]]
PAGES = {1: 5, 2: 8, 3: 10}


def render(server, job_id, key=KEY):
    env = dict(os.environ, APPS_SCRIPT_URL=server.url + "/exec", RENDER_KEY=key)
    return subprocess.run([sys.executable, "render.py", "--job-id", job_id], cwd=RENDERER, env=env,
                          capture_output=True, text=True, timeout=600)


def main():
    rng = random.Random(3)
    server = Server()
    try:
        want = {}
        first = ["Aisha", "Ben", "Chen", "Dina", "Emil", "Farah", "Goran", "Hana", "Ivo", "Jana", "Kofi", "Lina"]
        last = ["Testwell", "Sample", "Example", "Demo", "Mockford"]
        for i in range(60):
            tests = COMBOS[i % 7]
            name = f"{first[i % 12]} {last[i % 5]} {i:02d}"
            want[name] = tests
            for t in tests:
                p = {"action": "submit", "test": t, "client": "TEST-A", "sid": f"sid-{i:02d}-{t}-xx", "name": name,
                     "email": f"student{i}@example.com", "age": "16", "grade": "Year 11", "hobbies": "Chess",
                     "phone": "" if i % 3 else "+971 50 000 0000", "dream": ("I would build a school on the moon. " * 20)[:600]}
                p.update({f"q{n}": rng.randint(1, 5) for n in range(1, ITEMS[t] + 1)})
                assert server.req("/exec", json.dumps(p))["ok"]
        rows = server.students()
        assert len(rows) == 60
        items = [{"id": r["row id"], "tests": ["RIASEC", "OCEAN", "WV"]} for r in rows]  # tick everything
        made = server.req("/__call", json.dumps({"fn": "createJobs", "args": [items]}))["value"]
        job_id = made["jobs"][0]["job_id"]

        bad = render(server, job_id, key="wrong-key")
        assert bad.returncode == 1 and "not allowed" in bad.stdout, bad.stdout
        assert server.tabs()["Jobs"][0]["status"] == "Queued"

        t0 = time.time()
        run = render(server, job_id)
        took = time.time() - t0
        assert run.returncode == 0, run.stdout + run.stderr
        log = run.stdout + run.stderr
        assert "example.com" not in log and not any(n in log for n in want), "student data in the log"

        state = server.req("/__state?files=1")
        tabs, files = state["tabs"], [f for f in state["files"] if not f["trashed"]]
        job = tabs["Jobs"][0]
        assert job["status"] == "Done" and job["message"] == "60 of 60 PDFs saved", job
        assert all(r["PDF link"] and r["made on"] for r in tabs["Students"])
        by_name = {f["path"].split("/")[-1]: f for f in files}
        pdfs = {n: f for n, f in by_name.items() if n.endswith(").pdf")}
        assert len(pdfs) == 60
        total = 0
        for student, tests in want.items():
            [name] = [n for n in pdfs if n.startswith(student + " - ")]
            doc = pymupdf.open(stream=base64.b64decode(pdfs[name]["b64"]))
            assert len(doc) == PAGES[len(tests)], (name, len(doc))
            total += len(doc)
            text = "".join(p.get_text() for p in doc)
            assert student in text
            assert not [o for o in want if o != student and o in text], "another student's pages in " + name
            assert ("OCEAN Personality" in text) == ("OCEAN" in tests)
            assert ("RIASEC Interests" in text) == ("RIASEC" in tests)
            assert ("Your eight work values" in text) == ("WV" in tests)
        merged = pymupdf.open(stream=base64.b64decode(by_name["batch-merged.pdf"]["b64"]))
        assert len(merged) == total
        archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(by_name["batch.zip"]["b64"])))
        assert sorted(archive.namelist()) == sorted(pdfs)
        assert not [f for f in state["files"] if "/job-" in "/" + f["path"] and not f["trashed"]]
        assert render(server, job_id).returncode == 1, "a finished job cannot be fetched again"
        mb = lambda n: by_name[n]["size"] / 1e6
        print(f"OK: 60 students, {total} pages, {took:.0f}s, merged {mb('batch-merged.pdf'):.1f} MB, zip {mb('batch.zip'):.1f} MB")
        print("sample file name:", sorted(pdfs)[0])
    finally:
        server.p.kill()


if __name__ == "__main__":
    main()
