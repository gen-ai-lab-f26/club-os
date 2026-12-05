"""Checks the questions, the quick note and the president as a source, through the page's real code."""
import json
import re
import unittest
from datetime import date, timedelta

import test_saving
from test_saving import JSC, KEY, real_server
from test_slack import HAS_KEY, app, sample


def new_event(name, *tasks, day=None):
    """An event from the sorter. Each task is (name, status, message number, extra)."""
    def make(messages):
        made = [app.make_update(app.NEW, None, task, status, "", [messages[n - 1] for n in numbers], **extra)
                for task, status, numbers, extra in tasks]
        used = [m for m in messages if any(m["id"] in numbers for _, _, numbers, _ in tasks)]
        return dict(app.make_new_event(name, made, used), date=day, date_quote=app.as_quote(messages[0]))
    return make


ROOMS = ("Room", "Asked", [1, 2], {"conflict": True, "choices": ["Tisch 201", "Tisch 210"]})
CHAT = "[Thu 10:00] Priya: interviews are in Tisch 201\n[Thu 10:05] Kevin: my email says Tisch 210\n[Thu 10:09] Lin: asked the caterer"


@unittest.skip("drives the v1 page; ported to the v2 add-update flow in slice 4")
class Questions(unittest.TestCase):
    setUp, load = test_saving.Saving.setUp, test_saving.Saving.load
    board = test_saving.Saving.board

    def tasks(self):
        return {t["id"]: t for e in self.board()["events"] for t in e["tasks"]}

    def start(self, *events):
        """An empty board that has just sorted CHAT into these events."""
        self.storage = {}

        def sort(request):
            messages = app.parse_chat(json.loads(request)["text"])
            return app.make_response(messages, [], [make(messages) for make in events], "ai")
        self.load(["click", "setup-done"])
        return self.load(["click", "paste"], ["type", "chat", CHAT], ["click", "sort"], ["click", "apply"], sort=sort)

    def asked(self, page):
        return re.findall(r"<li><b>(.*?)</b>", page["html"].split('class="decs"')[0])

    def age(self, days):
        """Pretend the board was last touched `days` ago."""
        today = date.today()
        self.storage[KEY] = self.storage[KEY].replace(today.isoformat(), (today - timedelta(days=days)).isoformat())

    def test_conflict_first_then_dates_and_never_more_than_three(self):
        page = self.start(new_event("Gala", ("Food", "Asked", [3], {})), new_event("Trip", ("Bus", "Asked", [3], {})),
                          new_event("Picnic", ("Food", "Asked", [3], {})), new_event("Interviews", ROOMS, day="2099-12-04"))
        self.assertEqual(self.asked(page), ["Room for Interviews. Which is right?", "When is Gala?", "When is Trip?"])

    def test_one_tap_confirms_with_you_as_the_source_and_can_be_undone(self):
        self.start(new_event("Interviews", ROOMS, day="2099-12-04"))
        before = self.board()
        page = self.load(["click", "answer", "0:0"])
        (task,) = self.tasks().values()
        self.assertEqual((task["status"], task["detail"]), ("confirmed", "Tisch 201"))
        self.assertEqual(self.asked(page), [])
        event = self.board()["events"][0]["id"]
        page = self.load(["click", "nav", "events"], ["click", "menu", event + ":0"])
        self.assertRegex(page["view"], r"Confirmed\. You told Docket\. You, \w{3} \d{1,2}:\d\d ?Tisch 201")
        self.storage[KEY] = json.dumps({"version": 1, "board": before})
        self.load(["click", "answer", "0:0"], ["click", "undo"])
        self.assertEqual(self.board(), before)

    def test_old_messages_cannot_undo_an_answer_but_new_ones_can(self):
        self.start(new_event("Interviews", ROOMS, day="2099-12-04"))
        self.load(["click", "answer", "0:0"])

        def again(request):
            # The same chat plus one line. The sorter quotes a message it didn't quote the first time.
            body = json.loads(request)
            messages = app.parse_chat(body["text"])
            event = app.Event(**body["events"][0])
            quoted = messages[:3] if len(messages) == 3 else messages[3:]
            return app.make_response(messages, [app.make_update(event, event.tasks[0], None, "Asked", "Unclear.", quoted)], [], "ai")
        for text, status in ((CHAT, "confirmed"), (CHAT + "\n[Thu 18:00] Priya: 201 fell through", "asked")):
            self.load(["click", "paste"], ["type", "chat", text], ["click", "sort"], ["click", "apply"], sort=again)
            self.assertEqual([t["status"] for t in self.tasks().values()], [status])

    def test_ill_ask_them_drafts_a_message_and_leaves_the_task_asked(self):
        self.start(new_event("Interviews", ROOMS, day="2099-12-04"))
        page = self.load(["click", "answer", "0:2"])
        self.assertIn("Hi Priya and Kevin, which is right for Interviews, Tisch 201 or Tisch 210?", page["view"])
        page = self.load(["click", "copy-ask", "0"])
        self.assertIn("Message copied", page["toast"])
        self.assertEqual([t["status"] for t in self.tasks().values()], ["asked"])
        self.assertEqual(self.asked(self.load()), [])

    def test_a_missing_date_can_be_filled_in(self):
        self.start(new_event("Gala", ("Food", "Confirmed", [3], {})))
        self.load(["submit", "say", "0", "2099-02-06"])
        event = self.board()["events"][0]
        self.assertEqual(event["date"], "2099-02-06")
        self.assertIn("Date from You", self.load(["click", "nav", "events"])["html"])

    def test_unanswered_questions_are_gone_the_next_day(self):
        self.start(new_event("Gala", ("Food", "Asked", [3], {})))
        self.assertEqual(len(self.asked(self.load())), 1)
        self.age(1)
        self.assertEqual(self.asked(self.load()), [])

    def test_skip_is_remembered(self):
        self.start(new_event("Gala", ("Food", "Confirmed", [3], {})))
        self.assertEqual(self.asked(self.load(["click", "skip-questions"])), [])
        nothing = lambda request: app.make_response(app.parse_chat(json.loads(request)["text"]), [], [], "ai")
        page = self.load(["click", "paste"], ["type", "chat", "hi"], ["click", "sort"], ["click", "apply"], sort=nothing)
        self.assertEqual(self.asked(self.load()), [])

    def test_quiet_tasks_are_asked_about_after_two_days(self):
        nothing = lambda request: app.make_response(app.parse_chat(json.loads(request)["text"]), [], [], "ai")
        again = [["click", "paste"], ["type", "chat", "hi"], ["click", "sort"], ["click", "apply"], ["click", "nav", "decisions"]]
        for days, questions in ((1, []), (2, ["Any news on Food for Gala?"])):
            self.start(new_event("Gala", ("Food", "Asked", [3], {}), day="2099-12-04"))
            self.age(days)
            self.assertEqual(self.asked(self.load(*again, sort=nothing)), questions)

    def test_an_answer_never_closes_a_decision(self):
        nothing = lambda request: app.make_response(app.parse_chat(json.loads(request)["text"]), [], [], "ai")
        page = self.load(["click", "paste"], ["type", "chat", "hi"], ["click", "sort"], ["click", "apply"], sort=nothing)
        self.assertEqual(self.asked(page), ["Any news on Speaker for Thursday GM?"])  # the sample: no reply in 3 days
        page = self.load(["click", "answer", "0:0"])
        self.assertEqual(self.tasks()["gm-speaker"]["status"], "needs_you")
        self.assertIn("You said this may be settled", page["view"])
        self.load(["click", "toggle", "speaker"], ["click", "accept", "speaker"])
        self.assertEqual(self.tasks()["gm-speaker"]["status"], "confirmed")

    def test_quick_note_is_sorted_like_one_line_from_you(self):
        sent = []

        def sort(request):
            body = json.loads(request)
            sent.append(body["text"])
            messages = app.parse_chat(body["text"])
            gm = next(app.Event(**e) for e in body["events"] if e["id"] == "gm")
            return app.make_response(messages, [app.make_update(gm, gm.tasks[0], None, "Confirmed", "KMC booked.", messages)], [], "ai")
        page = self.load(["click", "note"], ["submit", "note", "", "Called KMC, room booked"], ["click", "apply"], sort=sort)
        self.assertRegex(sent[0], r"^\[\w{3} \d{1,2}:\d\d\] You: Called KMC, room booked$")
        self.assertEqual(self.tasks()["gm-room"]["status"], "needs_you")
        self.assertIn("You said this may be settled", page["view"])
        self.assertNotIn("pasted today", page["sidebar"])  # a note isn't a paste

    def after_slack(self, **options):
        self.storage = {}
        server = lambda request: sample().pull() if json.loads(request) == {} else real_server(request)
        return self.load(["click", "setup-done"], ["click", "apply"], ["click", "nav", "decisions"], sort=server, slack=True)

    @unittest.skipUnless(HAS_KEY, "no OPENROUTER_API_KEY")
    def test_live_questions_after_the_slack_pull(self):
        page = self.after_slack()
        asked = self.asked(page)
        print("\nAsked after the Slack pull:", asked)
        self.assertLessEqual(len(asked), 3)
        self.assertRegex(asked[0], r"(?i)(room|interview).*which is right")
        self.assertIn("Tisch 201", page["view"])
        # The chat says "Thursday's GM" and "Friday mixer", and settles these, so they aren't questions.
        for answered in ("GM", "mixer", "speaker", "flyer", "food"):
            self.assertNotIn(answered.lower(), " ".join(asked).lower())
        dates = {e["name"].lower(): e["date"] for e in self.board()["events"]}
        self.assertTrue(all(day for name, day in dates.items() if "gm" in name.split() or "mixer" in name), dates)

    def test_the_gm_date_is_asked_for_only_when_the_chat_does_not_give_it(self):
        for day, questions in ((None, ["When is GM?"]), ("2099-12-10", [])):
            self.assertEqual(self.asked(self.start(new_event("GM", ("Speaker", "Confirmed", [3], {}), day=day))), questions)


if __name__ == "__main__":
    unittest.main()
