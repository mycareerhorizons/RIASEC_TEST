"""Regenerate backend/Content_seed.js from the renderer's content.py.
python tools/export_content.py <folder holding content.py>"""
import json, pathlib, sys

sys.path.insert(0, sys.argv[1])
import content as c  # noqa: E402

interp = []
for test, cfg in c.TESTS.items():
    for k in cfg["order"]:
        d = c.DIMS[c.OCEAN_KEYS[k]] if test == "OCEAN" else c.DIMS[k]
        interp += [{"test": test, "dimension": k, "band": b, "heading": d["name"], "text": d[b]} for b in ("low", "mid", "high")]
careers = [{"type": t, "key": k, "careers": v}
           for t, m in (("RIASEC pair", c.RIASEC_PAIRS), ("OCEAN trait", c.OCEAN_CAREERS), ("WV value", c.WV_CAREERS))
           for k, v in m.items()]
out = pathlib.Path(__file__).resolve().parents[1] / "backend" / "Content_seed.js"
out.write_text("/** Generated from content.py by tools/export_content.py. Edit the Sheet tabs, not this file. */\n"
               "const CONTENT_SEED = " + json.dumps({"interpretations": interp, "careermap": careers}, indent=1, ensure_ascii=False)
               + ";\n", encoding="utf-8", newline="\n")
print(len(interp), "interpretations,", len(careers), "career rules")
