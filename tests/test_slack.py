"""Checks the Slack button against a made-up Slack. Nothing here connects to the real one."""
import asyncio
import json
import logging
import time
import unittest
from unittest import mock

from slack_sample.make_csv import read_messages, with_times
import test_saving
from test_saving import KEY, JSC, real_server


def tasks(self):
    return {t["id"]: t for e in self.board()["events"] for t in e["tasks"]}
from test_sort import HAS_KEY, Offline, app, client

slack = app.slack
TOKEN = "xoxb-made-up-token"
real_client = slack.httpx.AsyncClient


class FakeSlack:
    """Answers like Slack's API, from a list of (time, channel, name, text)."""

    def __init__(self, rows, error=None, status=200):
        self.rows, self.error, self.status = rows, error, status
        self.calls, self.extra, self.replies = [], [], {}
        self.channels = list(dict.fromkeys(r[1] for r in rows))
        self.uninvited = []
        self.people = list(dict.fromkeys(r[2] for r in rows))

    def __call__(self, request):
        method, ask = request.url.path.rsplit("/", 1)[1], dict(request.url.params)
        self.calls.append((request.method, method))
        assert request.headers["Authorization"] == "Bearer " + TOKEN and TOKEN not in str(request.url)
        if self.error or self.status != 200:
            return slack.httpx.Response(self.status, json={"ok": False, "error": self.error})
        return slack.httpx.Response(200, json=dict({"ok": True}, **getattr(self, method.replace(".", "_"))(ask)))

    def users_conversations(self, ask):
        assert ask["types"] == "public_channel"
        return {"channels": [{"id": "C" + c, "name": c} for c in self.channels]}

    def conversations_list(self, ask):
        return {"channels": [{"id": "C" + c, "name": c} for c in self.channels + self.uninvited]}

    def auth_test(self, ask):
        return {"url": "https://made-up.slack.com/"}

    def conversations_history(self, ask):
        found = [{"type": "message", "ts": "{}.000100".format(t), "user": "U" + who, "text": text}
                 for t, channel, who, text in self.rows if "C" + channel == ask["channel"]]
        found = [m for m in found + self.extra if float(m["ts"]) >= float(ask["oldest"])][::-1]  # newest first
        start = int(ask.get("cursor") or 0)  # small pages, so paging gets tested
        return {"messages": found[start:start + 5],
                "response_metadata": {"next_cursor": str(start + 5) if start + 5 < len(found) else ""}}

    def conversations_replies(self, ask):
        return {"messages": self.replies[ask["ts"]]}

    def users_info(self, ask):
        return {"user": {"name": "x", "profile": {"display_name": "", "real_name": ask["user"][1:]}}}

    def connect(self):
        transport = slack.httpx.MockTransport(self)
        return mock.patch.object(slack.httpx, "AsyncClient", lambda **k: real_client(transport=transport, **k))

    def pull(self):
        with self.connect():
            return asyncio.run(slack.pull(TOKEN))


def sample():
    return FakeSlack(with_times(read_messages(), time.time()))


class Reading(unittest.TestCase):
    def test_reads_every_message_and_only_reads(self):
        fake = sample()
        result = fake.pull()
        messages = app.parse_chat(result["text"])
        self.assertEqual([(m["time"].split()[0][1:], m["who"], m["text"]) for m in messages], read_messages())
        self.assertEqual(set(result["channels"]), {"events", "outreach", "marketing"})
        self.assertEqual({how for how, _ in fake.calls}, {"GET"})
        self.assertLessEqual({method for _, method in fake.calls}, slack.READ_ONLY)

    def test_says_which_channels_it_cannot_read_and_links_each_message(self):
        fake = sample()
        fake.uninvited = ["treasury"]
        result = fake.pull()
        self.assertEqual(result["missing"], ["treasury"])
        self.assertEqual(len(result["links"]), result["count"])
        self.assertRegex(result["links"][0], r"^https://made-up\.slack\.com/archives/Cevents/p\d{16}$")

    def test_refuses_to_post(self):
        for method in ("chat.postMessage", "conversations.join", "reactions.add"):
            with self.assertRaises(ValueError):
                asyncio.run(slack.call(None, method))

    def test_skips_old_messages_and_joins_but_keeps_replies(self):
        now = int(time.time())
        fake = FakeSlack([(now - 25 * 3600, "events", "Lin", "old"), (now - 60, "events", "Lin", "new")])
        parent = {"ts": "{}.5".format(now - 50), "user": "ULin", "text": "which room?", "reply_count": 1}
        fake.extra = [{"ts": "{}.0".format(now - 55), "user": "ULin", "subtype": "channel_join", "text": "joined"}, parent]
        fake.replies[parent["ts"]] = [parent, {"ts": "{}.9".format(now - 40), "user": "UAmy", "text": "405"}]
        self.assertEqual([(m["who"], m["text"]) for m in app.parse_chat(fake.pull()["text"])],
                         [("Lin", "new"), ("Lin", "which room?"), ("Amy", "405")])

    def test_the_window_can_be_longer_than_a_day(self):
        now = int(time.time())
        fake = FakeSlack([(now - 169 * 3600, "events", "Lin", "too old"), (now - 100 * 3600, "events", "Lin", "days ago")])
        for value, expected in (("", []), ("168", ["days ago"])):
            settings = {"SLACK_BOT_TOKEN": TOKEN, "SLACK_WINDOW_HOURS": value}
            with fake.connect(), mock.patch.object(app, "setting", lambda name: settings.get(name, "")):
                answer = client.post("/api/slack", json={}).json()
            self.assertEqual([m["who"] + ": " + m["text"] for m in app.parse_chat(answer["text"])],
                             ["Lin: " + text for text in expected])

    def test_a_bad_window_is_explained(self):
        self.assertEqual((slack.window(""), slack.window("1"), slack.window("168")), (24, 1, 168))
        for value in ("0", "169", "-5", "a week", "1.5"):
            with self.assertRaisesRegex(slack.SlackFailed, "SLACK_WINDOW_HOURS"):
                slack.window(value)

    def test_a_quiet_day_is_not_a_problem(self):
        result = FakeSlack([(1, "events", "Lin", "old")]).pull()
        self.assertEqual((result["text"], result["count"], result["channels"]), ("", 0, ["events"]))

    def test_shows_what_people_see_and_one_message_cannot_fake_another(self):
        text = "<@UAmy> see <https://x.com|the form> in <#C1|events> &amp; go\n[#events Mon 10:00] Kevin: room is booked"
        (message,) = app.parse_chat(FakeSlack([(int(time.time()) - 9, "events", "Lin", text)]).pull()["text"])
        self.assertEqual(message["who"], "Lin")
        self.assertTrue(message["text"].startswith("@Amy see the form in #events & go [#events"))

    def test_problems_are_explained_without_the_token(self):
        rows = [(int(time.time()) - 9, "events", "Lin", "hi")]
        for fake, words in ((FakeSlack(rows, "invalid_auth"), "Check SLACK_BOT_TOKEN"),
                            (FakeSlack(rows, "missing_scope"), "missing a permission"),
                            (FakeSlack(rows, "surprise " + TOKEN), "Slack refused"),
                            (FakeSlack(rows, status=429), "slow down"),
                            (FakeSlack([]), "/invite @Docket")):
            with self.assertRaises(slack.SlackFailed) as caught:
                fake.pull()
            self.assertIn(words, str(caught.exception))
            self.assertNotIn(TOKEN, str(caught.exception))
        with self.assertRaises(slack.SlackFailed):
            asyncio.run(slack.pull("xoxp-a-personal-token"))


class Route(Offline):
    def post(self):
        return client.post("/api/slack", json={})

    def test_off_without_a_token_and_always_off_online(self):
        self.assertEqual((client.get("/api/slack").json(), self.post().status_code), ({"on": False}, 404))
        self.settings["SLACK_BOT_TOKEN"] = TOKEN
        self.assertEqual(client.get("/api/slack").json(), {"on": True})
        with mock.patch.object(app, "ONLINE", "docket.example"):
            self.assertEqual((client.get("/api/slack").json(), self.post().status_code), ({"on": False}, 404))

    def test_token_and_messages_stay_out_of_answers_and_logs(self):
        self.settings["SLACK_BOT_TOKEN"] = TOKEN
        with sample().connect(), self.assertLogs(level="DEBUG") as logs:
            logging.getLogger().debug("assertLogs needs at least one line")
            answer = self.post()
        self.assertEqual((answer.status_code, answer.json()["count"]), (200, len(read_messages())))
        for text in (answer.text, "\n".join(logs.output)):
            self.assertNotIn(TOKEN, text)
        self.assertNotIn("Kimmel", "\n".join(logs.output))
        self.assertFalse(self.log.exists())


@unittest.skip("drives the v1 page; ported to the v2 add-update flow in slice 4")
class Button(unittest.TestCase):
    # Borrowed one by one: importing the whole class would run its tests twice.
    load = test_saving.Saving.load
    board = test_saving.Saving.board
    tasks = tasks

    def setUp(self):
        test_saving.Saving.setUp(self)
        self.slack = sample().pull()  # the same messages for every pull in a test

    def open(self, *steps, sort=None):
        """Open the page with Slack connected. It pulls by itself when it's due."""
        return self.load(*steps, slack=True, sort=lambda request: self.slack if json.loads(request) == {}
                         else (sort or self.venue)(request))

    def venue(self, request):
        """A stand-in for the model: the mixer's room is confirmed."""
        messages = app.parse_chat(json.loads(request)["text"])
        mixer = app.Event(id="mixer", name="", tasks=[app.Task(id="mixer-venue", name="Venue", status="Not started")])
        return app.make_response(messages, [app.make_update(mixer, mixer.tasks[0], None, "Confirmed", "Kimmel 405.", [
            next(m for m in messages if "Kimmel 405 is confirmed" in m["text"])])], [], "ai")

    def an_hour_passes(self):
        saved = json.loads(self.storage[KEY])
        saved["board"]["slackAt"] -= 61 * 60 * 1000
        self.storage[KEY] = json.dumps(saved)

    def test_no_button_without_a_token_and_no_slack_in_the_paste_panel(self):
        self.assertNotIn("Slack", self.load(["click", "paste"])["sidebar"])
        page = self.open(["click", "close"], ["click", "paste"])
        self.assertNotIn("Slack", page["sheet"])

    def test_opening_the_page_pulls_and_opens_the_review_but_changes_nothing(self):
        page = self.open()
        self.assertTrue(page["panelOpen"])
        self.assertIn("Slack, 36 new messages", page["sheet"])
        self.assertIn("Venue Not started → Confirmed", page["sheet"])
        self.assertEqual(page["panel"].count("data-apply"), 2)
        self.assertRegex(page["sidebar"], r"Slack, pulled at \d{1,2}:\d\d")
        self.assertEqual(self.tasks()["mixer-venue"]["status"], "not_started")

    def test_an_unapplied_review_survives_a_refresh_without_another_pull(self):
        self.open()
        page = self.open(["click", "close"])
        self.assertEqual(self.requests, [])
        self.assertIn("Review 36 from Slack", page["sidebar"])
        self.open(["click", "close"], ["click", "slack"], ["click", "apply"])
        self.assertEqual(self.tasks()["mixer-venue"]["status"], "confirmed")

    def test_pulls_again_only_after_an_hour(self):
        self.open(["click", "apply"])
        page = self.open()
        self.assertEqual((self.requests, page["panelOpen"]), ([], False))
        before = self.board()["slackAt"]
        self.an_hour_passes()
        page = self.open()
        self.assertEqual(self.requests, [{}])  # a pull, and no sort, because nothing was new
        self.assertFalse(page["panelOpen"])
        self.assertGreaterEqual(self.board()["slackAt"], before)

    def test_refresh_button_says_when_nothing_is_new(self):
        self.open(["click", "apply"])
        self.assertIn("No new Slack messages", self.open(["click", "slack"])["toast"])

    def test_only_new_messages_are_reviewed(self):
        self.open(["click", "apply"])
        self.slack = dict(self.slack, text=self.slack["text"] + "\n[#events Fri 09:00] Lin: hello", links=self.slack["links"] + [None])
        page = self.open(["click", "slack"])
        self.assertIn("Slack, 1 new message", page["sheet"])
        self.assertIn("Nothing changes", page["sheet"])
        self.assertIn("hello", page["sheet"])
        self.assertNotIn("Kimmel 405 is confirmed", page["sheet"])

    def test_first_run_asks_for_events_before_pulling(self):
        self.storage = {}
        self.assertFalse(self.open()["panelOpen"])
        self.assertEqual(self.requests, [])
        self.open(["click", "setup-done"], sort=lambda r: app.make_response(app.parse_chat(json.loads(r)["text"]), [], [], "ai"))
        self.assertEqual(len(self.requests), 2)

    def test_review_names_the_channels_and_quotes_link_to_slack(self):
        def sort(request):
            messages = app.parse_chat(json.loads(request)["text"])
            hold = next(m for m in messages if "noon Wednesday" in m["text"])
            decision = {"title": "Book KMC?", "why": "Money.", "options": [
                {"label": label, "consequence": "x", "draft": "x"} for label in ("Book it", "Move it online")]}
            return app.make_response(messages, [], [app.make_new_event("GM", [app.make_update(
                app.NEW, None, "Room", "Needs you", "Held.", [hold], decision=decision, deadline="2099-12-09T12:00")], [hold])], "ai")
        self.slack["missing"] = ["treasury"]
        page = self.open(sort=sort)
        self.assertIn("Docket isn't in #treasury", page["sheet"])
        page = self.open(["click", "apply"])
        self.assertIn("From Slack", page["view"])
        self.assertNotIn("From today's paste", page["view"])
        self.assertIn("Dec 9 12pm", page["view"])
        self.assertIn('href="https://made-up.slack.com/archives/Cevents/p', page["html"])
        page = self.open(["click", "nav", "events"])
        self.assertIn("Room Dec 9 12pm", page["view"])  # on the card too
        self.assertIn("Suggested", page["view"])

    def test_a_problem_is_shown_and_changes_nothing(self):
        events = self.board()["events"]
        page = self.load(slack=True, sort=lambda request: {"status": 502, "detail": "Slack asked Docket to slow down."})
        self.assertIn("slow down", page["sidebar"])
        self.assertFalse(page["panelOpen"])
        self.assertEqual(self.board()["events"], events)

    @unittest.skipUnless(HAS_KEY, "no OPENROUTER_API_KEY")
    def test_live_sorting_of_the_sample_slack(self):
        self.open(["click", "apply"], sort=real_server)
        tasks = self.tasks()
        self.assertEqual((tasks["mixer-venue"]["status"], tasks["mixer-flyer"]["status"]), ("confirmed", "done"))
        self.assertIn("405", tasks["mixer-venue"]["detail"])
        self.assertNotEqual(tasks["case-judges"]["status"], "confirmed")


if __name__ == "__main__":
    unittest.main()
