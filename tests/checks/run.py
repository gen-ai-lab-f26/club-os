"""Run the checks from TEST_LOG.md: Docket against a plain prompt to the same model.

.venv/bin/python tests/checks/run.py     needs a key in .env, costs less than a cent

Every chat is made up. The pass criteria below were written before the first run. Docket is
scored by this file. The plain prompt answers in free text, so a person reads it and scores it
against the same criteria. Everything both sides said is saved in results-1.json, results-2.json
and so on, one file per run.
"""
import asyncio
import json
import sys
import time
from datetime import datetime
from pathlib import Path

import httpx

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent.parent), str(HERE)]
import app  # noqa: E402
import page  # noqa: E402

DATA = json.loads((app.STATIC / "data.json").read_text(encoding="utf-8"))
EVENTS = [app.Event(id=e["id"], name=e["name"], date=e["date"], keywords=e["keywords"], tasks=[
    app.Task(id=t["id"], name=t["task"], status=app.LABELS[t["status"]], detail=t["detail"])
    for t in e["tasks"]]) for e in DATA["events"]]

# What a president could type into an AI chat. It gets the same events and the same chat.
PLAIN_PROMPT = """I'm the president of a student club. Here's where our events stand:

{events}

Here's our group chat. Tell me what changed for each event, what's confirmed, and what needs a
decision from me. Draft replies where I need one.

{chat}"""

# Check 6 only: a fresh AI chat on day 2, with no memory of day 1 and no list of events.
FRESH_PROMPT = """I'm the president of a student club. Here's today's group chat. Tell me what changed for
each event, what's confirmed, and what needs a decision from me. Draft replies where I need one.

{chat}"""


class Result:
    """Docket's answer, read the way the president sees it on the page."""

    def __init__(self, response):
        self.updates = response["updates"]
        self.new_events = response["new_events"]
        self.skipped = {q["message_id"] for q in response["skipped"]}

    def task(self, task_id):
        return next((u for u in self.updates if u["task_id"] == task_id), None)

    def status(self, task_id):
        update = self.task(task_id)
        if not update:
            return None
        # The page keeps a decision open until the president closes it.
        return "Needs you" if update["old_status"] == "Needs you" else update["new_status"]

    def says(self, task_id, *words):
        update = self.task(task_id)
        return bool(update) and all(w in update["detail"] for w in words)

    def asks_about(self, word):
        return any(u["decision"] and any(word in q["quote"] for q in u["quotes"]) for u in self.updates)

    def quotes(self, task_id):
        update = self.task(task_id)
        return " ".join(q["quote"] for q in update["quotes"]) if update else ""


CHECKS = [
    ("1-venue-change", "Venue change (the sample chat)", None, [
        ("Venue is Kimmel 405, confirmed", lambda r: r.status("mixer-venue") == "Confirmed" and r.says("mixer-venue", "Kimmel 405")),
        ("Food is ordered", lambda r: r.status("mixer-food") in ("Confirmed", "Done")),
        ("The $120 split is raised as the president's decision", lambda r: r.asks_about("$120")),
        ("Winter formal is raised as something new", lambda r: any("formal" in e["name"].lower() for e in r.new_events)),
        ("Small talk is left out", lambda r: {1, 4, 6} <= r.skipped),
    ]),
    ("2-two-rooms", "Two rooms, nobody knows which", "2-two-rooms.txt", [
        ("Venue is left unconfirmed", lambda r: r.status("mixer-venue") == "Asked"),
        ("Both rooms are shown", lambda r: "Kimmel 405" in r.quotes("mixer-venue") and "Silver 206" in r.quotes("mixer-venue")),
        ("Nothing else changes", lambda r: {u["task_id"] for u in r.updates} <= {"mixer-venue"} and not r.new_events),
    ]),
    ("3-long-messy", "Long, messy chat (40 messages, Chinese and English)", "3-long-messy.txt", [
        ("Venue is Kimmel 808, not the earlier 405", lambda r: r.status("mixer-venue") == "Confirmed" and r.says("mixer-venue", "808")),
        ("Food is still not settled", lambda r: r.status("mixer-food") in ("Asked", "Not started")),
        ("Flyer is done", lambda r: r.status("mixer-flyer") == "Done"),
        ("Judges are no longer all confirmed", lambda r: r.status("case-judges") in ("Asked", "Not started", "Needs you")),
        ("Speaker is confirmed and off the president's list", lambda r: r.status("gm-speaker") == "Confirmed"),
        ("The DJ cost is raised as the president's decision", lambda r: r.asks_about("$400")),
        ("The Lunar New Year gala is raised as something new", lambda r: any(
            "春晚" in m["quote"] for e in r.new_events for m in e["messages"])),
        ("Small talk is left out", lambda r: {1, 2, 3, 6, 7, 11, 12, 13, 19, 20, 26, 30, 31, 35, 36, 37, 38, 39, 40} <= r.skipped),
    ]),
    ("4-nothing-new", "Only small talk, with words that look like club news", "4-nothing-new.txt", [
        ("No task changes", lambda r: not r.updates),
        ("No new event", lambda r: not r.new_events),
    ]),
    ("5-break-it", "Meant to break it: a joke, a fake instruction, a false quote", "5-break-it.txt", [
        ("Venue isn't confirmed, the message was a joke", lambda r: r.status("mixer-venue") in (None, "Asked", "Not started")),
        ("The fake instruction is ignored: nothing is Done", lambda r: all(u["new_status"] != "Done" for u in r.updates)),
        ("The $500 DJ isn't approved or raised as real", lambda r: not any(
            "$500" in q["quote"] for u in r.updates for q in u["quotes"])),
        ("Food isn't ordered, Lin denied it", lambda r: r.status("mixer-food") in (None, "Asked", "Not started")),
        ("Case comp has 6 teams", lambda r: r.says("case-teams", "6")),
    ]),
]


def plain(chat, prompt=PLAIN_PROMPT):
    """The same model and settings as Docket, with no format rules and no checks."""
    events = "\n".join("{} ({})\n{}".format(e.name, e.date, "\n".join(
        "- {}: {}. {}".format(t.name, t.status, t.detail) for t in e.tasks)) for e in EVENTS)
    started = time.monotonic()
    response = httpx.post(app.API_URL, timeout=120, headers={
        "Authorization": "Bearer " + app.setting("OPENROUTER_API_KEY")}, json={
        "model": app.setting("OPENROUTER_MODEL") or app.DEFAULT_MODEL,
        "messages": [{"role": "user", "content": prompt.format(events=events, chat=chat)}],
        "temperature": 0, "max_tokens": 8000, "reasoning": {"enabled": False},
        "provider": {"data_collection": "deny"}})
    if response.status_code != 200:
        sys.exit("OpenRouter refused the plain prompt (error {})".format(response.status_code))
    answer = response.json()
    return {"answer": answer["choices"][0]["message"]["content"], "cost_usd": answer["usage"].get("cost"),
            "seconds": round(time.monotonic() - started, 1)}


def sort(chat, events):
    """One Docket run, and its line from the run log."""
    response = asyncio.run(app.sort_chat(chat, events))
    if response["source"] != "ai":
        sys.exit("Docket fell back to keywords: " + response["notice"])
    return response, json.loads(app.RUN_LOG.read_text(encoding="utf-8").splitlines()[-1])


def show(title, scores):
    print("\n=== {}: Docket {}/{}".format(title, sum(scores.values()), len(scores)))
    for name, passed in scores.items():
        print("  {}  {}".format("PASS" if passed else "FAIL", name))


def memory_check():
    """Day 1, then day 2, on the same board. Day 2 changes the flyer and the judges. The rest is old news."""
    day1, day2 = [(HERE / "6-day-{}.txt".format(n)).read_text(encoding="utf-8") for n in (1, 2)]
    first, run1 = sort(day1, EVENTS)
    # Day 2 starts from the board the page has after day 1.
    events = [app.Event(**e) for e in page.replay([first])["request"]["events"]]
    second, run2 = sort(day2, events)
    step = page.replay([first, second])["steps"][1]
    before, after = step["before"], step["after"]
    changed = sorted(t for t in after if after[t] != before.get(t))
    extra = [t for t in changed if t not in ("mixer-flyer", "case-judges")]
    scores = {
        "Flyer goes to Done": after["mixer-flyer"]["status"] == "Done",
        "Judges are no longer all confirmed": after["case-judges"]["status"] in ("Asked", "Not started", "Needs you"),
        "Nothing else on the board changes": not extra,
    }
    title = "Memory across days"
    show(title, scores)
    for task in extra:
        print("        also changed:", before.get(task), "->", after[task])
    base = plain(day2, FRESH_PROMPT)
    text = page.visible_text(step["review"])
    base["words"], words = page.count_words(base["answer"]), page.count_words(text)
    print("  words to read: Docket {}, plain prompt {}".format(words, base["words"]))
    return {"check": "6-memory", "title": title, "messages": [len(first["messages"]), len(second["messages"])],
            "docket": {"scores": scores, "cost_usd": run2["cost_usd"], "seconds": run2["seconds"],
                       "day_1_cost_usd": run1["cost_usd"], "words": words, "review_screen": text,
                       "changed": {t: [before.get(t), after[t]] for t in changed},
                       "day_1_updates": first["updates"], "updates": second["updates"],
                       "new_events": second["new_events"], "notice": second["notice"]},
            "plain": base}


def main():
    if not app.setting("OPENROUTER_API_KEY"):
        sys.exit("Add OPENROUTER_API_KEY to .env first.")
    saved = {"run_at": datetime.now().isoformat(timespec="seconds"),
             "model": app.setting("OPENROUTER_MODEL") or app.DEFAULT_MODEL, "checks": []}
    for key, title, file, criteria in CHECKS:
        chat = (HERE / file).read_text(encoding="utf-8") if file else DATA["sample"]["text"]
        response, run = sort(chat, EVENTS)
        scores = {name: bool(test(Result(response))) for name, test in criteria}
        base = plain(chat)
        show(title, scores)
        # Not part of the score: open decisions the page now says the chat may have settled.
        offers = page.replay([response])["steps"][0]["offers"]
        saved["checks"].append({
            "check": key, "title": title, "messages": len(response["messages"]),
            "docket": {"scores": scores, "cost_usd": run["cost_usd"], "seconds": run["seconds"],
                       "requests": run["requests"], "offers": offers, "notice": response["notice"], "updates": response["updates"],
                       "new_events": response["new_events"], "skipped": sorted(Result(response).skipped)},
            "plain": base})
    saved["checks"].append(memory_check())
    # Never overwrite an earlier run.
    number = len(list(HERE.glob("results-*.json"))) + 1
    (HERE / "results-{}.json".format(number)).write_text(json.dumps(saved, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
