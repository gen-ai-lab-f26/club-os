"""Checks that the board survives a refresh. Runs the page's real JavaScript, without a browser.

Every "page load" is a new process that starts with nothing but what the last one saved. It uses
the JavaScript engine built into macOS, so these tests are skipped on other computers.
"""
import json
import subprocess
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from test_sort import HAS_KEY, ROOT, app, client

JSC = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc")
CHECKS = ROOT / "tests" / "checks"
DAY_1, DAY_2 = [(CHECKS / "6-day-{}.txt".format(n)).read_text(encoding="utf-8") for n in (1, 2)]
KEY = "docket-board"


def paste(text):
    return [["click", "paste"], ["type", "source", "Board chat"], ["type", "chat", text], ["click", "sort"]]


def made_up_model(updates):
    """A stand-in for the model: updates are (event, task ID, status, detail, message numbers)."""
    def sort(request):
        body = json.loads(request)
        messages = app.parse_chat(body["text"])
        events = [app.Event(**e) for e in body["events"]]
        made = []
        for event_id, task_id, status, detail, numbers in updates:
            event = next(e for e in events if e.id == event_id)
            task = next(t for t in event.tasks if t.id == task_id)
            made.append(app.make_update(event, task, None, status, detail, [m for m in messages if m["id"] in numbers]))
        return app.make_response(messages, made, [], "ai")
    return sort


def real_server(request):
    response = client.post("/api/sort", content=request.encode("utf-8"), headers={"Content-Type": "application/json"})
    assert response.status_code == 200 and response.json()["source"] == "ai", response.text
    return response.json()


@unittest.skipUnless(JSC.exists(), "needs macOS")
class Saving(unittest.TestCase):
    def setUp(self):
        self.storage = {}
        self.load(["click", "clear", "sample"])

    def load(self, *steps, sort=None, full=False, slack=False):
        """Open the page, do the steps and keep what it saved. Calling it again is a refresh."""
        answers, self.requests = [], []
        while True:
            with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8") as setup:
                json.dump({"root": str(app.STATIC), "storage": self.storage, "steps": steps,
                           "answers": answers, "storageFull": full, "slack": slack}, setup)
                setup.flush()
                done = subprocess.run([str(JSC), "-m", str(ROOT / "tests" / "fake_browser.js"), "--", setup.name],
                                      capture_output=True, text=True, timeout=30)
            self.assertIn("RESULT", done.stdout, done.stdout + done.stderr)
            page = json.loads(done.stdout.split("RESULT", 1)[1])
            if not page["request"]:
                self.storage = page["storage"]
                return page
            self.requests.append(json.loads(page["request"]))
            answers.append(sort(page["request"]))

    def board(self):
        return json.loads(self.storage[KEY])["board"]

    def tasks(self):
        return {t["id"]: t for e in self.board()["events"] for t in e["tasks"]}

    def day_1(self):
        return self.load(*paste(DAY_1), ["click", "apply"], ["click", "nav", "events"], sort=made_up_model([
            ("mixer", "mixer-venue", "Confirmed", "Kimmel 405 confirmed.", [2]),
            ("mixer", "mixer-flyer", "Asked", "Ivy is making it.", [5])]))

    def test_day_2_builds_on_day_1_after_a_refresh(self):
        self.day_1()
        page = self.load(["click", "nav", "events"])
        self.assertIn("Kimmel 405 confirmed.", page["view"])
        self.assertIn("pasted today", page["sidebar"])

        self.load(*paste(DAY_2), ["click", "apply"], sort=made_up_model([
            ("mixer", "mixer-flyer", "Done", "Posted on Instagram.", [6])]))
        sent = {t["id"]: t for e in self.requests[0]["events"] for t in e["tasks"]}
        self.assertEqual(sent["mixer-venue"]["detail"], "Kimmel 405 confirmed.")  # the sorter sees yesterday's board
        page = self.load(["click", "nav", "events"], ["click", "menu", "mixer:2"])
        self.assertEqual((self.tasks()["mixer-venue"]["status"], self.tasks()["mixer-flyer"]["status"]), ("confirmed", "done"))
        self.assertIn("还没做完", page["view"])  # day 1's quote is still in the flyer's history
        self.assertIn("已经发 ins 了", page["view"])

    def test_nothing_is_saved_until_something_changes(self):
        before = dict(self.storage)
        self.load(["click", "nav", "events"], ["click", "paste"], ["type", "chat", DAY_1])
        self.assertEqual(self.storage, before)
        self.storage = {}
        self.load()
        self.assertEqual(self.storage, {})

    def test_decision_survives_and_can_be_reopened(self):
        self.load(["click", "option", "room:0"], ["click", "decide", "room"])
        self.assertIn("Approved. Waiting for the KMC booking.", self.load(["click", "nav", "events"])["view"])
        self.load(["click", "nav", "events"], ["click", "menu", "gm:0"], ["click", "reopen", "room"])
        self.assertEqual(self.tasks()["gm-room"]["status"], "needs_you")

    def test_tomorrow_it_no_longer_says_today(self):
        self.day_1()
        today = date.today()
        self.storage[KEY] = self.storage[KEY].replace(today.isoformat(), (today - timedelta(days=1)).isoformat())
        page = self.load(["click", "nav", "events"])
        self.assertNotIn("pasted today", page["sidebar"])
        self.assertNotIn("Updated from Board chat today", page["view"])
        self.assertIn("Updated from Board chat on", page["view"])

    def test_start_over_asks_first(self):
        self.day_1()
        before = self.storage[KEY]
        page = self.load(["click", "start-over"])
        self.assertIn("Clear your board?", page["sheet"])
        self.load(["click", "start-over"], ["click", "close"])
        self.assertEqual(self.storage[KEY], before)

    def test_start_over_clears_everything_and_stays_clear(self):
        self.day_1()
        self.load(["click", "start-over"], ["click", "clear", "empty"])
        page = self.load()
        self.assertEqual((self.board()["events"], self.board()["decisions"], self.board()["chats"]), ([], [], {}))
        self.assertNotIn("Kimmel", self.storage[KEY])
        self.assertIn("nothing pasted yet", page["sidebar"])
        self.assertNotIn("Dec 2", page["date"])  # a real board uses the real date
        self.load(["click", "start-over"], ["click", "clear", "sample"])
        self.assertEqual(len(self.board()["events"]), 4)

    def test_says_so_when_it_cannot_save(self):
        page = self.load(["click", "option", "room:0"], full=True)
        self.assertIn("Not saved", page["sidebar"])

    def test_access_code_is_asked_for_and_kept(self):
        refused = lambda request: {"status": 401, "detail": "Enter your access code."}
        page = self.load(*paste(DAY_1), sort=refused)
        self.assertIn("Access code", page["sheet"])
        self.assertNotIn("keyword rules", page["sheet"])  # a refusal isn't a reason to sort another way
        self.load(*paste(DAY_1), ["type", "code", " made-up-code "], sort=refused)
        self.load(["click", "start-over"], ["click", "clear", "empty"])
        self.assertEqual(self.storage["docket-code"], "made-up-code")

    def test_unreadable_board_does_not_break_the_page(self):
        for broken in ("{oops", "null", '{"version": 99, "board": {}}'):
            self.storage = {KEY: broken}
            self.assertIn("What's on this week?", self.load()["view"])

    def test_two_tabs_do_not_overwrite_each_other(self):
        self.day_1()
        other = self.storage[KEY]
        self.storage = {}
        page = self.load(["otherTab", other], ["click", "nav", "events"], ["click", "menu", "mixer:1"])
        self.assertIn("Kimmel 405 confirmed.", page["view"])
        self.assertEqual(self.storage[KEY], other)

    def test_first_run_asks_for_events_before_the_first_paste(self):
        self.storage = {}
        page = self.load(["click", "paste"])
        self.assertFalse(page["panelOpen"])
        self.assertIn("events first, or skip", page["toast"])
        self.load(["addEvent", "Friday mixer", "2026-12-04"])
        page = self.load(["addEvent", "Case comp", ""])  # a refresh halfway through keeps the step open
        self.assertIn("Friday mixer Fri, Dec 4", page["view"])
        page = self.load(["click", "setup-done"])
        self.assertTrue(page["panelOpen"])
        self.assertIn("AI provider that doesn't keep data", page["sheet"])
        self.assertIn("Events", self.load(["click", "nav", "events"])["view"])  # and it doesn't come back
        self.assertEqual([(e["name"], e["date"]) for e in self.board()["events"]],
                         [("Friday mixer", "2026-12-04"), ("Case comp", None)])

    def test_first_run_can_be_skipped(self):
        self.storage = {}
        self.assertTrue(self.load(["click", "setup-done"])["panelOpen"])
        self.assertTrue(self.load(["click", "paste"])["panelOpen"])

    def test_new_event_arrives_with_its_tasks_and_statuses(self):
        self.storage = {}

        def sort(request):
            messages = app.parse_chat(json.loads(request)["text"])
            tasks = [app.make_update(app.NEW, None, name, status, "", [messages[n - 1]])
                     for name, status, n in (("Venue", "Confirmed", 2), ("Flyer", "Asked", 5))]
            return app.make_response(messages, [], [app.make_new_event("Friday mixer", tasks, [messages[1], messages[4]])], "ai")
        page = self.load(["click", "setup-done"], *paste(DAY_1)[1:], sort=sort)
        self.assertIn("Venue New task → Confirmed", page["sheet"])
        self.assertIn("Flyer New task → Asked", page["sheet"])
        self.load(*paste(DAY_1), ["click", "apply"], sort=sort)
        (event,) = self.board()["events"]
        self.assertEqual([(t["task"], t["status"]) for t in event["tasks"]], [("Venue", "confirmed"), ("Flyer", "asked")])

    @unittest.skipUnless(HAS_KEY, "no OPENROUTER_API_KEY")
    def test_live_first_run(self):
        self.storage = {}
        self.load(["addEvent", "Friday mixer", "2026-12-04"], ["addEvent", "Case comp", "2026-12-05"], ["click", "setup-done"])
        self.load(*paste(DAY_1), ["click", "apply"], sort=real_server)
        mixer = self.board()["events"][0]
        self.assertIn("405", " ".join(t["detail"] for t in mixer["tasks"] if t["status"] == "confirmed"))
        self.load(*paste(DAY_2), ["click", "apply"], sort=real_server)
        mixer, case = self.board()["events"][:2]
        self.assertIn("done", [t["status"] for t in mixer["tasks"] if "flyer" in t["task"].lower()])
        self.assertTrue(case["tasks"])

    @unittest.skipUnless(HAS_KEY, "no OPENROUTER_API_KEY")
    def test_live_day_1_refresh_day_2(self):
        self.load(*paste(DAY_1), ["click", "apply"], sort=real_server)
        self.load()
        first = self.tasks()
        self.assertEqual((first["mixer-venue"]["status"], first["mixer-flyer"]["status"]), ("confirmed", "asked"))
        self.load(*paste(DAY_2), ["click", "apply"], sort=real_server)
        self.load()
        second = self.tasks()
        self.assertEqual(second["mixer-flyer"]["status"], "done")
        self.assertNotEqual(second["case-judges"]["status"], "confirmed")
        self.assertEqual(second["mixer-venue"]["status"], "confirmed")
        self.assertIn("405", second["mixer-venue"]["detail"])
        print("\nChanged on day 2:", sorted(t for t in second if second[t] != first.get(t)))


if __name__ == "__main__":
    unittest.main()
