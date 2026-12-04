"""Docket's tests. Run from the repo folder:

.venv/bin/python -m unittest discover tests -v

Every chat here is made up. The live tests only run when OPENROUTER_API_KEY is set, and cost
a little. They check the task, status and quote, not the model's exact wording.
"""
import asyncio
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import app  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

DATA = json.loads((ROOT / "app/static/data.json").read_text(encoding="utf-8"))
SAMPLE = DATA["sample"]["text"]
WECHAT = (ROOT / "tests/wechat_chat.txt").read_text(encoding="utf-8")
LIN = "btw Kimmel 405 confirmed for Friday, not Silver anymore"
FAKE_KEY = "sk-fake-key-for-tests"
HAS_KEY = bool(app.setting("OPENROUTER_API_KEY"))

client = TestClient(app.app, base_url="http://127.0.0.1:8000")


def events():
    """The sample events, the way the page sends them."""
    return [{"id": e["id"], "name": e["name"], "date": e["date"], "keywords": e["keywords"],
             "tasks": [{"id": t["id"], "name": t["task"], "status": app.LABELS[t["status"]],
                        "detail": t["detail"]} for t in e["tasks"]]} for e in DATA["events"]]


def sort(text):
    response = client.post("/api/sort", json={"text": text, "events": events()})
    assert response.status_code == 200, response.text
    return response.json()


def find(result, task_id):
    return next((u for u in result["updates"] if u["task_id"] == task_id), None)


def skipped(result):
    return {q["message_id"] for q in result["skipped"]}


class Base(unittest.TestCase):
    def check_sample_venue(self, result):
        before = next(t for e in events() for t in e["tasks"] if t["id"] == "mixer-venue")
        self.assertIn("Silver", before["detail"])
        venue = find(result, "mixer-venue")
        self.assertIsNotNone(venue, "no Venue update")
        self.assertEqual((venue["event_id"], venue["old_status"], venue["new_status"]),
                         ("mixer", "Not started", "Confirmed"))
        self.assertIn("Kimmel 405", venue["detail"])
        self.assertIn((LIN, "Lin"), [(q["quote"], q["sender"]) for q in venue["quotes"]])

    def check_wechat(self, result):
        self.assertEqual(len(result["messages"]), 6)
        venue = find(result, "mixer-venue")
        self.assertIsNotNone(venue, "no Venue update")
        self.assertEqual(venue["new_status"], "Confirmed")
        self.assertIn("Kimmel 914", venue["detail"])
        self.assertIn("Nina", [q["sender"] for q in venue["quotes"]])
        self.assertTrue({1, 2, 5, 6} <= skipped(result), "small talk wasn't skipped")


class Offline(Base):
    """No network: either no key, or a made-up answer in place of the model's."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.log = Path(folder.name) / "logs" / "runs.jsonl"
        self.settings = {}
        for patch in (mock.patch.object(app, "RUN_LOG", self.log),
                      mock.patch.object(app, "setting", lambda name: self.settings.get(name, ""))):
            patch.start()
            self.addCleanup(patch.stop)

    def runs(self):
        return [json.loads(line) for line in self.log.read_text(encoding="utf-8").splitlines()]

    def sort_with(self, *answers, text=SAMPLE):
        """Sort with made-up model answers. Each one is a dict, a raw string or an error."""
        self.settings["OPENROUTER_API_KEY"] = FAKE_KEY
        replies = [a if isinstance(a, Exception) else {
            "choices": [{"message": {"content": a if isinstance(a, str) else json.dumps(a)}}],
            "usage": {"prompt_tokens": 100, "completion_tokens": 10, "cost": 0.25}} for a in answers]
        with mock.patch.object(app, "call_openrouter", mock.AsyncMock(side_effect=replies)) as call:
            result = sort(text)
        self.assertEqual(call.await_count, len(answers))
        return result


def venue(**changes):
    return dict({"event_id": "mixer", "task_id": "mixer-venue", "task_name": None, "status": "Confirmed",
                 "conflict": False, "detail": "Kimmel 405, not Silver.", "decision": None,
                 "quotes": [{"n": 7, "text": LIN}]}, **changes)


def new_task(**changes):
    return dict({"task_name": "Venue deposit", "status": "Not started", "detail": "Due Dec 15",
                 "quotes": [{"n": 8, "text": "winter formal"}]}, **changes)


def answer(*updates, new_events=()):
    return {"updates": list(updates), "new_events": list(new_events)}


DECISION = {"title": "Split the food?", "why": "It's money.", "options": [
    {"label": "Yes", "consequence": "$120", "draft": "Works for us."},
    {"label": "No", "consequence": "Free", "draft": "We can't this time."}]}


class Fallback(Offline):
    def test_sample_venue_with_no_key(self):
        result = sort(SAMPLE)
        self.assertEqual(result["source"], "keywords")
        self.assertIn("no OpenRouter key", result["notice"])
        self.check_sample_venue(result)
        self.assertEqual([e["name"] for e in result["new_events"]], ["Winter formal"])
        self.assertEqual(skipped(result), {1, 4, 6, 10})
        run = self.runs()[0]
        self.assertEqual((run["source"], run["cost_usd"], run["updates"]), ("keywords", 0, len(result["updates"])))

    def test_wechat_copy_with_no_key(self):
        self.check_wechat(sort(WECHAT))

    def test_two_rooms_are_asked_with_both_quotes(self):
        result = sort("[Mon 1:00] Lin: mixer is at Kimmel 405, confirmed\n[Mon 1:05] Amy: mixer is at Silver 206, confirmed")
        update = find(result, "mixer-venue")
        self.assertEqual((update["new_status"], update["conflict"], update["decision"]), ("Asked", True, None))
        self.assertEqual([q["sender"] for q in update["quotes"]], ["Lin", "Amy"])

    def test_failed_call_falls_back_and_says_so(self):
        result = self.sort_with(app.ModelFailed("The AI took longer than 30 seconds"))
        self.assertEqual(result["source"], "keywords")
        self.assertIn("30 seconds", result["notice"])
        self.check_sample_venue(result)
        self.assertIsNone(self.runs()[0]["cost_usd"])  # unknown, so not logged as free


class ModelChecks(Offline):
    def test_good_answer(self):
        result = self.sort_with(answer(venue()))
        self.assertEqual((result["source"], result["notice"]), ("ai", None))
        self.check_sample_venue(result)
        run = self.runs()[0]
        self.assertEqual((run["input_tokens"], run["output_tokens"], run["cost_usd"], run["updates"]), (100, 10, 0.25, 1))
        logged = self.log.read_text(encoding="utf-8")
        self.assertNotIn(FAKE_KEY, logged)
        self.assertNotIn("Kimmel", logged)

    def test_bad_json_is_retried_once(self):
        self.check_sample_venue(self.sort_with("Sure! Here you go", answer(venue())))
        self.assertEqual((self.runs()[0]["requests"], self.runs()[0]["cost_usd"]), (2, 0.5))

    def test_bad_json_twice_falls_back(self):
        self.assertEqual(self.sort_with("nope", "still nope")["source"], "keywords")

    def test_invented_quote_is_dropped(self):
        result = self.sort_with(answer(venue(quotes=[{"n": 7, "text": "Kimmel 406 is booked"}])))
        self.assertEqual(result["updates"], [])
        self.assertIn("1 AI suggestion", result["notice"])
        self.assertIn(7, skipped(result))

    def test_quote_matching_ignores_punctuation_and_width(self):
        text = "[Mon 1:00] Lin: 周五mixer的food我订好了，Joe's Pizza “6 large”！"
        quote = {"n": 1, "text": "周五mixer的food我订好了, Joe’s  Pizza \"６ large\"!"}
        result = self.sort_with(answer(venue(task_id="mixer-food", quotes=[quote])), text=text)
        self.assertEqual(find(result, "mixer-food")["quote"], text.split(": ", 1)[1])  # the original, not the model's copy

    def test_wrong_message_number_is_corrected(self):
        self.check_sample_venue(self.sort_with(answer(venue(quotes=[{"n": 2, "text": LIN}]))))

    def test_unknown_ids_are_dropped(self):
        self.assertEqual(self.sort_with(answer(venue(task_id="mixer-dj")))["updates"], [])

    def test_made_up_event_is_retried_once(self):
        gala = answer(venue(event_id="gala"))
        fixed = answer(new_events=[{"name": "Gala", "tasks": [new_task()]}])
        self.assertEqual(self.sort_with(gala, fixed)["new_events"][0]["name"], "Gala")
        result = self.sort_with(gala, gala)
        self.assertEqual(result["updates"], [])
        self.assertIn("1 AI suggestion", result["notice"])

    def test_repeated_updates_become_one(self):
        result = self.sort_with(answer(venue(), venue(), venue(task_id="new", task_name="venue")))
        self.assertEqual(len(result["updates"]), 1)

    def test_old_news_is_skipped_but_a_changed_status_is_kept(self):
        teams = venue(event_id="case", task_id="case-teams", is_news=False, detail="Still 5 teams.")
        result = self.sort_with(answer(teams))
        self.assertEqual((result["updates"], result["notice"]), ([], None))
        self.assertIn(7, skipped(result))
        self.assertEqual(len(self.sort_with(answer(dict(teams, status="Asked")))["updates"]), 1)

    def test_needs_you_must_have_a_decision(self):
        bare = venue(task_id="new", task_name="Cost split", status="Needs you")
        result = self.sort_with(answer(bare), answer(dict(bare, decision=DECISION)))
        self.assertEqual(len(result["updates"][0]["decision"]["options"]), 2)
        one_option = dict(DECISION, options=DECISION["options"][:1])
        result = self.sort_with(*[answer(dict(bare, decision=one_option))] * 2)
        self.assertEqual(result["updates"], [])

    def test_conflict_is_asked_not_needs_you(self):
        quotes = [{"n": 7, "text": "Kimmel 405 confirmed"}, {"n": 3, "text": "Thursday GM room"}]
        update = find(self.sort_with(answer(venue(
            conflict=True, status="Needs you", decision=DECISION, quotes=quotes))), "mixer-venue")
        self.assertEqual((update["new_status"], update["decision"], len(update["quotes"])), ("Asked", None, 2))

    def test_every_message_is_used_or_skipped(self):
        formal = {"name": "Winter formal", "tasks": [new_task()]}
        result = self.sort_with(answer(venue(), new_events=[formal]))
        self.assertEqual(result["new_events"][0]["messages"][0]["sender"], "Rui")
        self.assertEqual(skipped(result), set(range(1, 11)) - {7, 8})

    def test_new_event_keeps_each_task_and_its_status(self):
        bad_quote = new_task(task_name="DJ", quotes=[{"n": 8, "text": "the DJ is booked"}])
        mixer = {"name": "Friday mixer", "tasks": [
            new_task(task_name="Venue", status="Confirmed", quotes=[{"n": 7, "text": LIN}]), bad_quote]}
        again = {"name": "friday mixer", "tasks": [new_task(task_name="Split", status="Needs you", decision=DECISION)]}
        result = self.sort_with(answer(new_events=[mixer, again]))
        self.assertEqual([(t["task_name"], t["new_status"]) for e in result["new_events"] for t in e["tasks"]],
                         [("Venue", "Confirmed"), ("Split", "Needs you")])
        self.assertEqual(len(result["new_events"]), 1)
        self.assertIn("1 AI suggestion", result["notice"])
        self.assertEqual(skipped(result), set(range(1, 11)) - {7, 8})

    def test_new_event_task_that_needs_you_must_have_a_decision(self):
        bare = {"name": "Winter formal", "tasks": [new_task(status="Needs you")]}
        fixed = {"name": "Winter formal", "tasks": [new_task(status="Needs you", decision=DECISION)]}
        result = self.sort_with(answer(new_events=[bare]), answer(new_events=[fixed]))
        self.assertEqual(len(result["new_events"][0]["tasks"][0]["decision"]["options"]), 2)


class OpenRouterRequest(Offline):
    def call(self, post):
        with mock.patch.object(app.httpx.AsyncClient, "post", post):
            return asyncio.run(app.call_openrouter([], FAKE_KEY, "some/model"))

    def test_blocks_data_collection(self):
        sent = {}

        async def post(client, url, json, headers):
            sent.update(json)
            return app.httpx.Response(200, json={"choices": []})
        self.call(post)
        self.assertEqual((sent["model"], sent["provider"]), ("some/model", {"data_collection": "deny", "zdr": True}))

    def test_slow_call_is_stopped(self):
        async def post(client, url, json, headers):
            await asyncio.sleep(5)
        with mock.patch.object(app, "TIMEOUT", 0.05), self.assertRaises(app.ModelFailed):
            self.call(post)
        self.assertEqual(app.TIMEOUT, 30)

    def test_errors_never_show_the_key(self):
        async def post(client, url, json, headers):
            raise app.httpx.LocalProtocolError("Illegal header value " + headers["Authorization"])
        with self.assertRaises(app.ModelFailed) as caught:
            self.call(post)
        self.assertNotIn(FAKE_KEY, str(caught.exception))


class Server(Offline):
    def test_serves_the_page_but_not_the_repo(self):
        self.assertIn("Docket", client.get("/").text)
        for path in ("/.env", "/../.env", "/%2e%2e/%2e%2e/.env.example", "/app.py"):
            self.assertEqual(client.get(path).status_code, 404, path)

    def test_refuses_other_sites_and_long_chats(self):
        body = {"text": SAMPLE, "events": events()}
        self.assertEqual(client.post("/api/sort", json=body, headers={"Host": "evil.example"}).status_code, 400)
        plain = client.post("/api/sort", content=json.dumps(body), headers={"Content-Type": "text/plain"})
        self.assertIn(plain.status_code, (415, 422))
        body["text"] = "x" * (app.MAX_CHAT + 1)
        self.assertEqual(client.post("/api/sort", json=body).status_code, 413)


class AccessCode(Offline):
    def post(self, code=None):
        headers = {} if code is None else {"X-Access-Code": quote(code)}
        return client.post("/api/sort", json={"text": SAMPLE, "events": events()}, headers=headers)

    def test_sorting_needs_the_code_but_the_page_does_not(self):
        self.settings["ACCESS_CODE"] = "春晚-made-up-code"
        self.assertEqual(self.post().status_code, 401)
        self.assertEqual(self.post("wrong").status_code, 401)
        self.assertFalse(self.log.exists())  # refused before anything ran
        self.assertEqual(self.post("春晚-made-up-code").status_code, 200)
        self.assertEqual(client.get("/").status_code, 200)

    def test_no_code_is_needed_on_your_own_computer(self):
        self.assertEqual(self.post().status_code, 200)

    def test_will_not_start_online_without_a_code(self):
        env = dict(os.environ, RENDER_EXTERNAL_HOSTNAME="docket.example", ACCESS_CODE="short")
        done = subprocess.run([sys.executable, str(ROOT / "app.py")], env=env, capture_output=True, text=True, timeout=20)
        self.assertEqual(done.returncode, 1)
        self.assertIn("Set ACCESS_CODE", done.stderr)


@unittest.skipUnless(HAS_KEY, "no OPENROUTER_API_KEY")
class Live(Base):
    def live(self, text):
        result = sort(text)
        self.assertEqual(result["source"], "ai", result["notice"])
        print("\n" + app.RUN_LOG.read_text(encoding="utf-8").splitlines()[-1])
        return result

    def test_sample_venue(self):
        self.check_sample_venue(self.live(SAMPLE))

    def test_wechat_copy(self):
        self.check_wechat(self.live(WECHAT))


if __name__ == "__main__":
    unittest.main()
