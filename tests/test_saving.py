"""Checks the v2 page through its real JavaScript, without a browser: the overview, the one-tap
answers and that the board survives a refresh.

Every "page load" is a new process that starts with nothing but what the last one saved. It uses
the JavaScript engine built into macOS, so these tests are skipped on other computers.
"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from test_sort import ROOT, app, client

JSC = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc")
KEY = "docket-board"
SEED = json.loads((app.STATIC / "seed.json").read_text(encoding="utf-8"))


def real_server(request):
    response = client.post("/api/sort", content=request.encode("utf-8"), headers={"Content-Type": "application/json"})
    assert response.status_code == 200 and response.json()["source"] == "ai", response.text
    return response.json()


def act(action, project, step, extra=""):
    return ["click", "act", "|".join([action, project, step, extra])]


@unittest.skipUnless(JSC.exists(), "needs macOS")
class Saving(unittest.TestCase):
    def setUp(self):
        self.storage = {}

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

    def step(self, step_id):
        return next(s for p in self.board()["projects"] for s in p["steps"] if s["id"] == step_id)

    def save_board(self, change):
        """Change the sample board as if it had been saved that way."""
        board = json.loads(json.dumps(SEED))
        board.pop("_about")
        board.update(agentPlan=board["agentPlan"], log=[], nextId=1)
        change(board)
        self.storage = {KEY: json.dumps({"version": 2, "board": board})}

    def labels(self, page):
        """The small label on each card, in order."""
        return [part.split(">", 1)[1].split("<", 1)[0] for part in page["html"].split('class="klbl"')[1:]]

    # ---------- the overview ----------

    def test_sample_overview_matches_the_mock(self):
        page = self.load()
        self.assertIn("Mostly on track. 3 things need you.", page["view"])
        self.assertEqual(self.labels(page), ["New project? · Spotted in #outreach", "No owner · Meet the E-board · Thu",
                                             "Decision · Merch order · By Dec 11", "Late · Case comp recap video"])
        self.assertIn("Make Priya the owner? I'll remind her the moment the room is set.", page["view"])
        self.assertIn("One question, when you have a sec", page["view"])
        self.assertIn("Friday, December 4", page["top"])
        self.assertIn("Connect Slack", page["top"])  # no fixed time: only a real read sets it
        side = page["side"]
        self.assertLess(side.index("Events"), side.index("Meet the E-board"))
        self.assertLess(side.index("Other work"), side.index("Recap video"))
        self.assertLess(side.index("Recap video"), side.index("How we work"))
        self.assertTrue(side.rstrip().endswith("How we work Settings"))  # the rules sit at the bottom, out of the projects' way
        for old in ("Paste a chat", "Quick note", "Start over"):
            self.assertNotIn(old, side)

    def test_never_shows_chase_counts(self):
        view = self.load()["view"].lower()
        for word in ("asked 5 times", "times", "chasing", "follow-ups"):
            self.assertNotIn(word, view)

    def test_ranking_is_in_code_and_shows_at_most_three(self):
        def change(board):
            food = next(s for p in board["projects"] for s in p["steps"] if s["id"] == "kick-food")
            food["due"] = "2026-12-02"  # past its date with nothing new: stuck
            board["spotted"] = []
        self.save_board(change)
        page = self.load()
        self.assertIn("4 things need you.", page["view"])
        self.assertEqual([label.split(" · ")[0] for label in self.labels(page)], ["No owner", "Decision", "Stuck"])
        self.assertIn("Check in with Mira? I'll write the message asking for a new date.", page["view"])  # it writes, it doesn't send

    def test_nothing_is_saved_until_something_changes(self):
        self.load(["click", "go", "project:gm"], ["click", "go", "settings"])
        self.assertEqual(self.storage, {})

    # ---------- one-tap answers ----------

    def test_assign_survives_a_refresh(self):
        self.load(act("assign", "gm", "gm-post", "Priya"))
        page = self.load()
        self.assertEqual(self.step("gm-post")["owner"], "Priya")
        self.assertIn("2 things need you.", page["view"])
        self.assertNotIn("Nobody owns posting the room.", page["view"])
        self.assertIn("Reminding Priya to post the moment the room is set.", [a["action"] for a in self.board()["agentPlan"]])

    def test_pick_someone_offers_the_eboard(self):
        page = self.load(act("pick", "gm", "gm-post"))
        self.assertTrue(page["modalOpen"])
        self.assertIn("Who owns this?", page["dlg"])
        self.assertIn("Theo Events", page["dlg"])
        page = self.load(act("pick", "gm", "gm-post"), act("assign", "gm", "gm-post", "Theo"))
        self.assertNotIn("Who owns this?", page["dlg"])  # the picker closed: what's open now is the message for Theo
        self.assertIn("Message to Theo", page["dlg"])
        self.assertEqual(self.step("gm-post")["owner"], "Theo")

    def test_assigning_drafts_the_message_and_sends_nothing(self):
        page = self.load(act("assign", "gm", "gm-post", "Priya"))
        self.assertTrue(page["modalOpen"])
        for text in ("Message to Priya", "not by AI", "I don't send anything", "Copy message", "Not now",
                     'Hi Priya, can you own "Room posted publicly" for Meet the E-board? It is due Wed, Dec 9. '
                     "Tell me if that doesn't work for you."):
            self.assertIn(text, page["dlg"])
        self.assertEqual(self.requests, [])  # no request left the page: no AI wrote it, and nothing was sent
        self.assertIn("Priya owns it now.", page["toast"])

    def test_copying_the_message_closes_it(self):
        page = self.load(act("assign", "gm", "gm-post", "Priya"), ["click", "copy-reply"])
        self.assertFalse(page["modalOpen"])
        self.assertIn("Copied. Paste it wherever you talk to Priya.", page["toast"])
        self.assertEqual(self.step("gm-post")["owner"], "Priya")

    def test_asking_for_a_new_date_drafts_the_message(self):
        def change(board):
            food = next(s for p in board["projects"] for s in p["steps"] if s["id"] == "kick-food")
            food["due"] = "2026-12-02"  # past its date with nothing new: stuck
        self.save_board(change)
        page = self.load(act("nudge", "kickoff", "kick-food"))
        self.assertEqual(self.step("kick-food")["status"], "asked")
        for text in ("Message to Mira", "I don't send anything", "Copy message",
                     'Hi Mira, "Food ordered" for Case comp kickoff was due Wed, Dec 2 and I haven\'t seen an update. '
                     "What new date works for you? If something is in the way, tell me."):
            self.assertIn(text, page["dlg"])
        self.assertIn("Marked as asked. The message for Mira is ready.", page["toast"])
        self.assertEqual(self.requests, [])

    def test_decision_closes_with_one_tap(self):
        page = self.load(act("decide", "merch", "merch-decide", "0"))
        step = self.step("merch-decide")
        self.assertEqual((step["status"], step["decision"]["chosen"]), ("done", 0))
        self.assertNotIn("Order now, or wait", page["view"])
        self.assertIn("Telling Mira to place the order this week.", [a["action"] for a in self.board()["agentPlan"]])

    def test_talk_it_over_moves_it_to_the_meeting(self):
        page = self.load(act("later", "merch", "merch-decide"))
        self.assertTrue(self.step("merch-decide")["decision"]["deferred"])
        self.assertNotIn("Order now, or wait", page["view"])
        self.assertIn("next e-board meeting", " ".join(a["action"] for a in self.board()["agentPlan"]))

    def test_sounds_good_hands_the_follow_up_to_docket(self):
        page = self.load(act("ack", "recap", "recap-video"))
        self.assertNotIn("Running late, posting Monday.", page["view"])
        self.assertIn("Checking in with Priya Monday at 10am.", [a["action"] for a in self.board()["agentPlan"]])
        self.assertIn("Late", page["view"])  # the row still says so

    def test_undo(self):
        page = self.load(act("assign", "gm", "gm-post", "Priya"), ["click", "undo"])
        self.assertEqual(self.step("gm-post")["owner"], "")
        self.assertIn("3 things need you.", page["view"])
        self.assertFalse(page["modalOpen"])  # the drafted message goes away with the change it was about

    def test_spotted_project_can_be_added_or_waved_off(self):
        page = self.load(["click", "add-spot", "spot-panel"])
        self.assertIn("Women in Tech panel", page["side"])
        self.assertEqual(self.board()["spotted"], [])
        self.storage = {}
        page = self.load(["click", "skip-spot", "spot-panel"])
        self.assertNotIn("Women in Tech", page["side"] + page["view"])

    def test_question_is_one_tap(self):
        page = self.load(["click", "answer", "0"])
        self.assertEqual(self.step("kick-judges")["status"], "confirmed")
        self.assertIsNone(self.board()["question"])
        self.assertNotIn("One question", page["view"])

    # ---------- pages ----------

    def step_html(self, page, title):
        """The <li> for one step on the project page."""
        return next(li for li in page["html"].split("<li ")[1:] if title in li)

    def test_project_page_matches_the_event_mock(self):
        page = self.load(["click", "go", "project:gm"])
        self.assertIn("Thu, Dec 10 · GM · speakers are the e-board", page["top"])
        self.assertIn("Dana and Theo run it. Priya does marketing.", page["view"])
        self.assertIn('class="two"', page["html"])  # steps left, panel right
        post = self.step_html(page, "Room posted publicly")
        self.assertIn("hl red", post)
        self.assertIn('<span class="chip red">No owner</span>', post)
        self.assertIn('<span class="chip blue">Tentative</span>', self.step_html(page, "Room booked"))
        engage = self.step_html(page, "Engage for food")
        self.assertIn(">Missed<", engage)
        self.assertIn('<span class="chip amber">Attendance only</span>', engage)
        self.assertNotIn("Not started", engage)
        speakers = self.step_html(page, "Speakers")
        self.assertIn(">Done<", speakers)
        self.assertNotIn("Dec 1", speakers)
        self.assertIn('<span class="chip green">Confirmed</span>', speakers)
        self.assertEqual(page["html"].count("hl "), 1)  # only one step is highlighted

    def test_event_shows_the_rules_its_steps_cite(self):
        view = self.load(["click", "go", "project:gm"])["view"]
        self.assertIn("Marketing needs at least a building before they can post. Priya, #events", view)
        self.assertIn("Engage needs 10 business days", view)
        self.assertNotIn("Merch can be reimbursed", view)  # a rule for another project
        self.assertIn("Wrong or missing? Edit it. Your edits always win.", view)

    def test_other_work_shows_what_docket_is_doing(self):
        page = self.load(["click", "go", "project:recap"])
        self.assertIn("Other work · for the case comp", page["top"])
        self.assertIn("hl amber", self.step_html(page, "Video edited and posted"))
        self.assertIn('<span class="chip amber">Late</span>', page["html"])
        self.assertIn("If it isn't up by Tuesday night, I'll tell you. Nothing for you to do until then.", page["view"])
        self.assertIn('Latest from Priya, Dec 3: "will post first thing back"', page["view"])
        self.assertNotIn("Checking in with Priya", page["view"])  # only once the president says Sounds good
        page = self.load(act("ack", "recap", "recap-video"), ["click", "go", "project:recap"])
        self.assertIn("Checking in with Priya Monday at 10am. You approved reminders to the e-board.", page["view"])

    def test_the_panel_can_be_switched(self):
        page = self.load(["click", "go", "project:gm"], ["click", "panel", "doing"])
        self.assertIn("Reminding Dana to confirm the room Monday morning.", page["view"])
        self.assertNotIn("Wrong or missing?", page["view"])
        page = self.load(["click", "go", "project:recap"], ["click", "panel", "rules"])
        self.assertIn("Judges and participants get photos and the recap within a week.", page["view"])

    def test_assigning_from_the_overview_clears_the_red_chip(self):
        page = self.load(act("assign", "gm", "gm-post", "Priya"), ["click", "go", "project:gm"])
        post = self.step_html(page, "Room posted publicly")
        self.assertNotIn("No owner", post)
        self.assertIn('<span class="chip soft">Priya</span>', post)

    # ---------- Slack ----------

    def slack_read(self, *steps, answer=None):
        answer = answer or {"text": "[Fri 09:00] Dana: room is KMC", "links": [""], "channels": ["events"], "missing": []}
        return self.load(*steps, slack=True, sort=lambda request: answer)

    def test_slack_shows_the_real_time_of_the_last_read(self):
        page = self.load()
        self.assertIn("Connect Slack", page["top"])
        self.assertNotIn("Sync Slack", page["top"])  # nothing to sync until it's connected
        page = self.slack_read()
        self.assertEqual(self.requests, [{}])  # it read, and only read
        self.assertRegex(page["top"], r"Sync Slack Last read \d{1,2}:\d{2}")
        self.assertNotIn("9:02", page["top"])
        self.assertNotIn("synced", page["top"])  # nothing is sorted until slice 4
        self.assertEqual(self.board()["slackInbox"]["text"], "[Fri 09:00] Dana: room is KMC")
        self.assertIsInstance(self.board()["slackAt"], int)

    def test_connect_slack_says_how_and_offers_add_update(self):
        page = self.load(["click", "slack-help"])
        self.assertTrue(page["modalOpen"])
        for text in ("Connect Slack", "Slack isn't connected on this copy of Docket", "It only reads. It can't post.",
                     "SLACK_BOT_TOKEN", "The online copy has Slack switched off.", "+ Add update"):
            self.assertIn(text, page["dlg"])
        self.assertEqual(self.requests, [])  # explaining it reads nothing
        page = self.load(["click", "slack-help"], ["click", "add-update"])
        self.assertIn("Paste a chat, paste meeting notes, or just type.", page["dlg"])

    def test_slack_is_read_at_most_once_an_hour_unless_asked(self):
        self.slack_read()
        page = self.slack_read()
        self.assertEqual(self.requests, [])
        self.slack_read(["click", "sync"])
        self.assertEqual(self.requests, [{}])

    def test_a_slack_problem_is_shown_and_changes_nothing(self):
        page = self.slack_read(answer={"status": 502, "detail": "Slack asked Docket to slow down."})
        self.assertIn("Slack couldn't be read", page["top"])
        self.assertEqual(self.storage, {})

    # ---------- saving ----------

    def test_start_over_asks_first(self):
        self.load(act("assign", "gm", "gm-post", "Priya"))
        before = self.storage[KEY]
        page = self.load(["click", "go", "settings"], ["click", "start-over"])
        self.assertIn("Clear your board?", page["view"])
        self.load(["click", "go", "settings"], ["click", "start-over"], ["click", "keep"])
        self.assertEqual(self.storage[KEY], before)

    def test_start_over_clears_everything_and_stays_clear(self):
        self.load(act("assign", "gm", "gm-post", "Priya"))
        self.load(["click", "go", "settings"], ["click", "start-over"], ["click", "clear", "empty"])
        page = self.load()
        self.assertEqual((self.board()["projects"], self.board()["rules"]), ([], []))
        self.assertNotIn("Priya", self.storage[KEY])
        self.assertIn("No projects yet", page["side"])
        self.assertIsNone(self.board()["slackAt"])
        self.load(["click", "go", "settings"], ["click", "start-over"], ["click", "clear", "sample"])
        self.assertEqual(len(self.board()["projects"]), 5)

    def test_says_so_when_it_cannot_save(self):
        page = self.load(act("assign", "gm", "gm-post", "Priya"), full=True)
        self.assertIn("Not saved", page["side"])

    def test_unreadable_or_old_board_does_not_break_the_page(self):
        old = json.dumps({"version": 1, "board": {"events": [], "decisions": []}})
        for broken in ("{oops", "null", '{"version": 99, "board": {}}', old, '{"version": 2, "board": {}}'):
            self.storage = {KEY: broken}
            self.assertIn("3 things need you.", self.load()["view"])

    def test_two_tabs_do_not_overwrite_each_other(self):
        self.load(act("assign", "gm", "gm-post", "Priya"))
        other = self.storage[KEY]
        self.storage = {}
        page = self.load(["otherTab", other])
        self.assertIn("2 things need you.", page["view"])
        self.assertEqual(self.storage[KEY], other)

    def test_access_code_is_kept_through_start_over(self):
        self.load(["click", "go", "settings"], ["type", "code", " made-up-code "])
        self.load(["click", "go", "settings"], ["click", "start-over"], ["click", "clear", "empty"])
        self.assertEqual(self.storage["docket-code"], "made-up-code")


if __name__ == "__main__":
    unittest.main()
