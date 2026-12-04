"""Runs the page's own JavaScript without a browser, so a check can paste several chats in a row.

Uses the JavaScript engine built into macOS (osascript), so it only works on a Mac.
"""
import json
import re
import subprocess
import tempfile
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent.parent / "app" / "static"
FILES = ("format", "api", "state", "questions", "view-questions", "view-decisions", "view-events", "view-panel")

REPLAY = """
function run() {
  const answers = %s, steps = [];
  const board = () => Object.fromEntries(state.events.flatMap((e) => e.tasks.map((t) => [t.id,
    { event: e.name, task: t.task, status: STATUS[t.status].label, detail: fullDetail(t), changes: (t.history || []).length }])));
  for (const answer of answers) {
    const before = board();
    startReview(fromResponse(answer));
    const review = pasteHtml();
    applyReview();
    steps.push({ before, after: board(), review, decisions: decisionsHtml(),
      offers: openDecisions().filter((d) => d.settled).map((d) => placeOf(d.id).task.id) });
  }
  return JSON.stringify({ steps, request: toRequest('', state.events) });
}"""


def replay(answers):
    """Paste each of the server's answers in order, applying all of it. Returns what the page shows
    after each one, and the events the page would send with the next paste."""
    code = "var console = { log() {}, warn() {} };\nvar data = " + (STATIC / "data.json").read_text(encoding="utf-8") + ";\n"
    for name in FILES:
        source = (STATIC / "js" / (name + ".js")).read_text(encoding="utf-8")
        source = re.sub(r"^import .*?;$", "", source, flags=re.M)
        code += re.sub(r"^export ", "", source, flags=re.M) + "\n"
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as script:
        script.write(code + REPLAY % json.dumps(answers))
        script.flush()
        done = subprocess.run(["osascript", "-l", "JavaScript", script.name], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(done.stderr)
    return json.loads(done.stdout)


def visible_text(html):
    """What the president reads on the review screen: no buttons, menus or folded-away messages."""
    html = re.sub(r"<(details|select|button|label)\b.*?</\1>", " ", html, flags=re.S)
    text = re.sub(r"<[^>]+>", " ", html)
    for code, char in (("&#39;", "'"), ("&quot;", '"'), ("&lt;", "<"), ("&gt;", ">"), ("&amp;", "&")):
        text = text.replace(code, char)
    return re.sub(r"\s+", " ", text).strip()


def count_words(text):
    """English words, plus one for each Chinese character."""
    return len(re.findall(r"[一-鿿]|[A-Za-z0-9$']+", text))
