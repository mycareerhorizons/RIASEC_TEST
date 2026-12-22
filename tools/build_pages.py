"""Build the three test pages from one engine, so they stay identical apart from their questions.

python tools/build_pages.py <OCEAN_TEST folder> <Work_Values_TEST folder>

Writes index.html here (RIASEC) and into the two other repos. The CSS is the original RIASEC page's CSS
(tools/book.css). Item lists and keys come from the build plan's appendix.
"""
import json
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools"
PAGES = "https://mycareerhorizons.github.io/RIASEC_TEST/shared/"

RIASEC_Q = """I like to work on cars
I like to do puzzles
I am good at working independently
I like to work in teams
I am an ambitious person, I set goals for myself
I like to organize things (files, desks, offices)
I like to build things
I like to read about art and music
I like to have clear instructions to follow
I like to try to influence or persuade people
I like to do experiments
I like to teach or train people
I like trying to help people solve their problems
I like to take care of animals
I wouldn’t mind working 8 hours per day in an office
I like selling things
I enjoy creative writing
I enjoy science
I am quick to take on new responsibilities
I am interested in healing people
I enjoy trying to figure out how things work
I like putting things together or assembling things
I am a creative person
I pay attention to details
I like to do filing or typing
I like to analyze things (problems, situations)
I like to play instruments or sing
I enjoy learning about other cultures
I would like to start my own business
I like to cook
I like acting in plays
I am a practical person
I like working with numbers or charts
I like to get into discussions about issues
I am good at keeping records of my work
I like to lead
I like working outdoors
I would like to work in an office
I’m good at math
I like helping people
I like to draw
I like to give speeches""".split("\n")

OCEAN_Q = """I enjoy meeting new people and being the center of attention
I keep my tasks well-organized and complete work on time
I stay calm even in stressful situations
I enjoy learning new things and exploring new ideas
I care about others’ feelings and try to help them
I like participating in group discussions
I am detail-oriented in my work
I bounce back quickly after disappointments
I am curious and enjoy intellectual challenges
I avoid conflicts and try to maintain harmony
I feel energized when I’m around others
I take responsibilities seriously
I don’t get anxious easily when performing under pressure
I enjoy artistic or creative activities
I enjoy cooperating with others on shared goals
I am energetic and enthusiastic in group settings
I plan ahead before starting a task
I can keep my emotions in check during difficult times
I get excited about trying new experiences
I am considerate and polite in interactions
I enjoy being part of social or team activities
I follow through on commitments consistently
I handle setbacks without getting overly upset
I am open to different opinions and perspectives
I try to be empathetic and understanding""".split("\n")

WV_Q = """I feel fulfilled when I know my work benefits other people
I prefer working on tasks where I can decide how to get them done
I enjoy tasks that push me to learn new things
I prefer jobs that have a fixed routine and long-term security
I want to work in a field where I can earn respect from others
I enjoy being part of a team where people support each other
It is important for me to have time for my personal life outside of work
I would enjoy starting something of my own instead of working for someone else
I want a career that lets me make a difference in the world
I enjoy coming up with new ideas and creative solutions
I want a job that helps me grow both personally and professionally
Knowing that my job is stable is very important to me
I am motivated by promotions and career advancement
I want a workplace where I feel like I belong
I want a job that allows for a flexible schedule
I like taking initiative and turning ideas into action
Helping others is more important to me than earning a high salary
I would rather have a flexible role than one with strict rules
I get bored doing the same type of work for a long time
I value a career that offers steady income and clear expectations
I like being recognized for my achievements
I do my best work when I collaborate with others
I would rather have a job with balance than one that takes up all my time
I prefer work where I can take risks and make bold decisions
I would enjoy solving problems that affect my community or society
I like thinking outside the box, even if it means taking risks
I am motivated by challenging goals
I would rather avoid careers that are unpredictable or risky
I want to be in a career where I can reach a high position
I prefer environments where people value kindness and empathy
I value being able to decide when and where I work
I would rather create new solutions than follow existing methods""".split("\n")

WV_KEYS = ["PUR", "AUT", "GRO", "STA", "REC", "COL", "LIF", "ENT"]
WV_NAMES = ["Purpose & Social Impact", "Autonomy & Creativity", "Growth & Challenge", "Stability & Security",
            "Recognition & Advancement", "Collaboration & Belonging", "Lifestyle & Flexibility", "Entrepreneurial Drive"]

TESTS = {
    "RIASEC": {
        "page_title": "RIASEC Interest Book", "eyebrow": "Career interest inventory", "h1": "The RIASEC Test",
        "cfg": {"TEST": "RIASEC", "TITLE": "The RIASEC Test", "QUESTIONS": RIASEC_Q, "MAX": 35,
                "KEY": {"R": [1, 7, 14, 22, 30, 32, 37], "I": [2, 11, 18, 21, 26, 33, 39],
                        "A": [3, 8, 17, 23, 27, 31, 41], "S": [4, 12, 13, 20, 28, 34, 40],
                        "E": [5, 10, 16, 19, 29, 36, 42], "C": [6, 9, 15, 24, 25, 35, 38]},
                "NAMES": {"R": "Realistic", "I": "Investigative", "A": "Artistic", "S": "Social",
                          "E": "Enterprising", "C": "Conventional"}},
    },
    "OCEAN": {
        "page_title": "OCEAN Personality Book", "eyebrow": "Personality inventory", "h1": "The OCEAN Test",
        "cfg": {"TEST": "OCEAN", "TITLE": "The OCEAN Test", "QUESTIONS": OCEAN_Q, "MAX": 25,
                "KEY": {"O": [4, 9, 14, 19, 24], "C": [2, 7, 12, 17, 22], "E": [1, 6, 11, 16, 21],
                        "A": [5, 10, 15, 20, 25], "ES": [3, 8, 13, 18, 23]},
                "NAMES": {"O": "Openness", "C": "Conscientiousness", "E": "Extraversion", "A": "Agreeableness",
                          "ES": "Emotional Stability"}},
    },
    "WV": {
        "page_title": "Work Values Book", "eyebrow": "Work values inventory", "h1": "The Work Values Test",
        "cfg": {"TEST": "WV", "TITLE": "The Work Values Test", "QUESTIONS": WV_Q, "MAX": 20,
                "KEY": {k: [i + 1 + 8 * n for n in range(4)] for i, k in enumerate(WV_KEYS)},
                "NAMES": dict(zip(WV_KEYS, WV_NAMES))},
    },
}

LOCAL = """<link rel="stylesheet" href="shared/intake.css">
<script src="shared/submit.js?v=4"></script>
<script src="shared/intake.js?v=4"></script>"""
# Shared files come from the RIASEC site; the copy in this repo is used if that site is missing them or has an older one.
# Raise ?v= whenever a shared file changes, so browsers do not mix an old copy with a new page.
REMOTE = f"""<link rel="stylesheet" href="{PAGES}intake.css" onerror="this.onerror=null;this.href='shared/intake.css'">
<script src="{PAGES}submit.js?v=4"></script>
<script>(window.CHSubmit && CHSubmit.overflow) || document.write('<script src="shared/submit.js?v=4"><\\/script>')</script>
<script src="{PAGES}intake.js?v=4"></script>
<script>window.CHIntake || document.write('<script src="shared/intake.js?v=4"><\\/script>')</script>"""


def page(test, shared):
    t = TESTS[test]
    cfg = t["cfg"]
    assert len(cfg["QUESTIONS"]) == {"RIASEC": 42, "OCEAN": 25, "WV": 32}[test]
    assert sorted(q for v in cfg["KEY"].values() for q in v) == list(range(1, len(cfg["QUESTIONS"]) + 1))
    n = len(cfg["QUESTIONS"])
    css = (TOOLS / "book.css").read_text(encoding="utf-8")
    engine = (TOOLS / "engine.js").read_text(encoding="utf-8")
    config = json.dumps(cfg, ensure_ascii=False, indent=1)
    return f"""<!DOCTYPE html>
<!-- Generated by RIASEC_TEST/tools/build_pages.py. Edit the tools folder, then rebuild. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t["page_title"]}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IM+Fell+English:ital@0;1&family=IM+Fell+English+SC&family=Alegreya+Sans:wght@400;500;700&display=swap">
<style>
{css}</style>
{shared}
</head>
<body>

<div class="wrap">
  <header>
    <p class="eyebrow">{t["eyebrow"]}</p>
    <h1>{t["h1"]}</h1>
    <p class="instructions">Read the statement on each page, then rate how much it sounds like you using the 1 to 5 buttons on the page. The page turns to the next statement as soon as you choose. There are {n} statements and no wrong answers. Enter your details below to begin. You can also press the <kbd>1</kbd>–<kbd>5</kbd> keys.</p>
  </header>

  <form class="intro" id="intro" novalidate hidden></form>

  <div class="book-stage" id="stage" hidden>
    <div class="book">
      <div class="block">
        <div class="leaf under" id="under"><div class="face"><div class="content"></div><div class="shade"></div></div></div>
        <div class="leaf top" id="top">
          <div class="face front"><div class="content"></div><div class="shade"></div></div>
          <div class="face back"></div>
        </div>
      </div>
    </div>
  </div>

  <div class="controls" id="controls" hidden>
    <button class="back" id="back" disabled>← Previous page</button>
    <span id="status" aria-live="polite">Statement 1 of {n}</span>
  </div>
</div>

<script>
const CONFIG = {config};
{engine}</script>

</body>
</html>
"""


def main():
    (ROOT / "index.html").write_text(page("RIASEC", LOCAL), encoding="utf-8", newline="\n")
    for test, folder in zip(("OCEAN", "WV"), sys.argv[1:3]):
        dest = pathlib.Path(folder)
        (dest / "index.html").write_text(page(test, REMOTE), encoding="utf-8", newline="\n")
        (dest / "shared").mkdir(exist_ok=True)
        for name in ("intake.js", "intake.css", "submit.js"):
            shutil.copyfile(ROOT / "shared" / name, dest / "shared" / name)
    print("built", 1 + len(sys.argv[1:3]), "pages")


if __name__ == "__main__":
    main()
