"""Checks Add update through the page's real code: the one box, the review and what Apply changes.

The server here is the real /api/sort with a made-up answer in place of the model's, so the quote
check, the deadline and the wrong-project flag are the real ones. Every chat is made up.
"""
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import test_saving
import test_sort
from test_saving import JSC, KEY, act, real_server
from test_sort import FAKE_KEY, WECHAT, app, sort

CHAT = """[Fri 09:12] Dana: KMC 2-60 is confirmed for Meet the E-board, got the email this morning
[Fri 09:14] Theo: nice!! finally
[Fri 09:20] Priya: great, I'll put the room on the apps reminder post tonight
[Fri 09:31] Jordan: third judge update: Professor Lang said yes for the case comp kickoff, so we have all three
[Fri 09:40] Mira: the caterer for the case comp kickoff wants $240 instead of $180 because we're at 6 teams now. Can a president ok that? They need to know by Monday noon
[Fri 09:52] Kai: lunch anyone? dumplings?
[Fri 10:05] Mira: which room are the e-board interviews in? The calendar says Tisch 201
[Fri 10:07] Theo: my confirmation email says Tisch 210 for the interviews
[Fri 10:15] Jordan: should we start planning the winter formal? Venue deposits are due Dec 15
[Fri 10:16] Dana: good call, last year we almost missed it"""


def update(event, task, status, detail, *quotes, **extra):
    """One update the way the model writes it. Each quote is (message number, words)."""
    return dict({"event_id": event, "task_id": task, "task_name": None, "status": status, "conflict": False, "detail": detail,
                 "quotes": [{"n": n, "text": text} for n, text in quotes], "decision": None, "deadline": None,
                 "choices": [], "is_news": True}, **extra)


FOOD = {"title": "Pay $240 for the case comp food?", "why": "Six teams signed up, so the caterer raised the quote by $60.",
        "options": [{"label": "Pay the $240", "consequence": "$60 over the food budget.", "draft": "Go ahead with the $240, thanks Mira."},
                    {"label": "Keep $180, order less", "consequence": "Food may run short for 6 teams.", "draft": "Let's stay at $180 and trim the order."},
                    {"label": "Get another quote", "consequence": "Might miss Monday noon.", "draft": "Can you get one more quote before Monday?"}]}
ANSWER = {"updates": [
    update("gm", "gm-room", "Confirmed", "KMC 2-60 is confirmed.", (1, "KMC 2-60 is confirmed for Meet the E-board")),
    update("gm", "gm-apps", "Asked", "Priya adds the room to the post tonight.", (3, "I'll put the room on the apps reminder post tonight")),
    update("kickoff", "kick-judges", "Confirmed", "All three judges confirmed.", (4, "so we have all three")),
    update("kickoff", "new", "Needs you", "Caterer wants $240, not $180.", (5, "wants $240 instead of $180"), task_name="Catering quote",
           decision=FOOD, deadline={"n": 5, "text": "by Monday noon"}),
    update("hiring", "hire-interviews", "Asked", "Two rooms named for the interviews.", (7, "The calendar says Tisch 201"),
           (8, "my confirmation email says Tisch 210"), conflict=True, choices=["Tisch 201", "Tisch 210"]),
], "new_events": [{"name": "Winter formal", "tasks": [
    {"task_name": "Venue deposit", "status": "Not started", "conflict": False, "detail": "Venue deposits are due Dec 15.",
     "quotes": [{"n": 9, "text": "Venue deposits are due Dec 15"}], "decision": None, "deadline": {"n": 9, "text": "due Dec 15"}, "choices": []}]}],
    "dates": []}

# A chat about something that isn't on the board. Nothing in it names any project.
NO_NAME = "[Fri 09:00] Lena: Hall B is confirmed, got the email\n[Fri 09:05] Omar: we need 5 mics and a projector for the panel"
GUESSED = {"updates": [update("gm", "gm-room", "Confirmed", "Hall B is confirmed.", (1, "Hall B is confirmed")),
                       update("gm", "new", "Asked", "5 mics and a projector.", (2, "we need 5 mics and a projector"), task_name="AV equipment")],
           "new_events": [], "dates": []}
RENAMED = {"updates": [update("new-project", "new", "Confirmed", "Hall B is confirmed.", (1, "Hall B is confirmed"), task_name="Room"),
                       update("new-project", "new", "Asked", "5 mics and a projector.", (2, "we need 5 mics and a projector"), task_name="AV equipment")],
           "new_events": [], "dates": []}

WRONG_ROOM = "[Fri 09:00] Jordan: Hall C is confirmed for the case comp kickoff"
FILED_WRONG = {"updates": [update("gm", "gm-room", "Confirmed", "Hall C is confirmed.", (1, "Hall C is confirmed"))], "new_events": [], "dates": []}
SLACK = {"text": CHAT.replace("[Fri", "[#events Fri"), "links": ["https://example.slack.com/p%d" % n for n in range(10)],
         "channels": ["events"], "missing": ["finance"], "count": 10}


def server(answer=ANSWER, slack=SLACK):
    """Answers the page's requests: a Slack read with `slack`, a sort with the real server and a made-up model answer.

    `answer` can be a function of the request, for a page that sorts twice."""
    def reply(request):
        sent = json.loads(request)
        if sent == {}:
            return slack
        content = json.dumps(answer(sent) if callable(answer) else answer)
        made_up = {"choices": [{"message": {"content": content}}], "usage": {"prompt_tokens": 1, "completion_tokens": 1, "cost": 0}}
        with tempfile.TemporaryDirectory() as folder, \
                mock.patch.object(app, "RUN_LOG", Path(folder) / "runs.jsonl"), \
                mock.patch.object(app, "setting", lambda name: FAKE_KEY if name == "OPENROUTER_API_KEY" else ""), \
                mock.patch.object(app, "call_openrouter", mock.AsyncMock(return_value=made_up)):
            return real_server(request)
    return reply


def read(text=CHAT):
    """Open Add update, give it the text and let the reading finish."""
    return [["click", "add-update"], ["type", "up-text", text], ["click", "up-read"], ["wait"]]


APPLY = ["click", "up-apply"]


@unittest.skipUnless(JSC.exists(), "needs macOS")
class AddUpdate(unittest.TestCase):
    setUp, load, board, step = test_saving.Saving.setUp, test_saving.Saving.load, test_saving.Saving.board, test_saving.Saving.step

    def project(self, project_id):
        return next(p for p in self.board()["projects"] if p["id"] == project_id)

    # ---------- the box ----------

    def test_one_box_with_the_hint_from_the_spec(self):
        page = self.load(["click", "add-update"])
        self.assertTrue(page["modalOpen"])
        for text in ("Add update", "Paste a chat, paste meeting notes, or just type.", "I'll figure out which projects it touches.",
                     "Nothing changes until you review it.", "Read it"):
            self.assertIn(text, page["dlg"])
        self.assertNotIn("Coming in the next build", page["toast"])

    def test_an_empty_box_asks_for_something_and_sends_nothing(self):
        page = self.load(["click", "add-update"], ["click", "up-read"])
        self.assertIn("Paste or type something first.", page["dlg"])
        self.assertEqual((self.requests, self.storage), ([], {}))

    def test_the_board_is_sent_as_projects_and_steps(self):
        self.load(*read(), sort=server())
        (sent,) = self.requests
        self.assertEqual((sent["text"], sent["now"]), (CHAT, "2026-12-04"))
        self.assertEqual([e["id"] for e in sent["events"]], ["gm", "kickoff", "recap", "merch", "hiring"])
        tasks = {t["id"]: t for e in sent["events"] for t in e["tasks"]}
        self.assertEqual(tasks["gm-room"]["status"], "Asked")  # the sorter has no "tentative", so the detail says it
        self.assertTrue(tasks["gm-room"]["detail"].startswith("Tentative."))
        self.assertEqual(tasks["merch-decide"]["status"], "Needs you")
        self.assertNotIn("gm-engage", tasks)  # a deadline that already passed isn't something a chat updates

    def test_a_typed_note_is_sent_as_the_presidents_own_words(self):
        self.load(*read("Dana confirmed the room\nfood is ordered"), sort=server({"updates": [], "new_events": [], "dates": []}))
        self.assertRegex(self.requests[0]["text"], r"^\[\w{3} \d{1,2}:\d{2}\] You: Dana confirmed the room\n\[\w{3} \d{1,2}:\d{2}\] You: food is ordered$")

    def test_a_pasted_chat_is_sent_as_it_is(self):
        phone = "Mia\n2026年12月1日 21:58\n场地订好了\nLeo\n2026年12月1日 22:03\n[图片]"
        for chat in (CHAT, WECHAT.strip(), phone):
            self.setUp()
            page = self.load(*read(chat), sort=server({"updates": [], "new_events": [], "dates": []}))
            self.assertEqual(self.requests[0]["text"], chat)
        self.assertIn("1 picture in this chat can't be read.", page["dlg"])  # a copied chat only says a picture was there
        self.assertIn("Nothing here changes your projects", page["dlg"])

    # ---------- the review ----------

    def test_the_review_shows_before_and_after_and_changes_nothing(self):
        page = self.load(*read(), sort=server())
        for text in ("I found 6 updates", "Nothing changes until you apply.", "3 messages skipped", "6 of 6 kept",
                     "Meet the E-board", "Room booked", "Tentative → Confirmed", "KMC 2-60 is confirmed.",
                     "“KMC 2-60 is confirmed for Meet the E-board, got the email this morning” Dana",
                     "Still Asked", "Catering quote", "New step → Needs you", "Answer needed by Mon 12pm.",
                     "Confirmed → Two answers", "Which is right?", "Tisch 201", "Tisch 210", "Not sure yet",
                     "New project → 1 step found", "Winter formal", "Apply 6 changes"):
            self.assertIn(text, page["dlg"])
        self.assertEqual(self.storage, {})
        page = self.load(*read(), ["click", "close"], sort=server())
        self.assertFalse(page["modalOpen"])
        self.assertEqual(self.storage, {})

    def test_apply_updates_the_steps_keeps_the_words_and_can_be_undone(self):
        page = self.load(*read(), APPLY, sort=server())
        self.assertIn("Updated 6 things.", page["toast"])
        room = self.step("gm-room")
        self.assertEqual((room["status"], room["note"], room["changedOn"]), ("confirmed", "KMC 2-60 is confirmed.", "2026-12-04"))
        self.assertEqual((room["proof"]["who"], room["proof"]["from"]), ("Dana", "Your update"))
        self.assertIn("KMC 2-60 is confirmed", room["proof"]["text"])
        self.assertEqual(self.step("kick-judges")["status"], "confirmed")
        self.assertIsNone(self.board()["question"])  # it asked about the third judge, and the chat answered
        self.assertIn("Your update: Room booked is confirmed.", [entry["text"] for entry in self.board()["log"]])
        page = self.load(["click", "go", "project:gm"])
        self.assertIn("“KMC 2-60 is confirmed for Meet the E-board, got the email this morning” Dana, Your update", page["view"])
        self.load(*read(), APPLY, ["click", "undo"], sort=server())
        self.assertEqual((self.step("gm-room")["status"], self.step("kick-judges")["status"]), ("confirmed", "confirmed"))
        self.setUp()
        self.load(*read(), APPLY, ["click", "undo"], sort=server())
        self.assertEqual((self.step("gm-room")["status"], self.step("kick-judges")["status"]), ("tentative", "asked"))

    def test_a_change_can_be_left_out(self):
        page = self.load(*read(), ["click", "up-toggle", "0"], sort=server())
        self.assertIn("5 of 6 kept", page["dlg"])
        self.assertIn("Put back", page["dlg"])
        page = self.load(*read(), ["click", "up-toggle", "0"], APPLY, sort=server())
        self.assertIn("Updated 5 things.", page["toast"])
        self.assertEqual((self.step("gm-room")["status"], self.step("kick-judges")["status"]), ("tentative", "confirmed"))

    def test_two_answers_are_asked_about_and_never_guessed(self):
        self.load(*read(), APPLY, sort=server())
        room = self.step("hire-interviews")
        self.assertEqual((room["status"], room["note"]), ("asked", "Two answers in the chat: Tisch 201 or Tisch 210."))
        self.setUp()
        self.load(*read(), ["click", "up-pick", "4|Tisch 210"], APPLY, sort=server())
        room = self.step("hire-interviews")
        self.assertEqual((room["status"], room["note"]), ("confirmed", "Tisch 210. You picked it."))

    def test_a_decision_from_the_chat_becomes_a_card_with_its_deadline(self):
        page = self.load(*read(), APPLY, sort=server())
        food = next(s for s in self.project("kickoff")["steps"] if s["title"] == "Catering quote")
        self.assertEqual((food["owner"], food["due"], food["decision"]["asker"]), ("You", "2026-12-07", "Mira"))
        self.assertIn("Decision · Case comp kickoff · By Mon", test_saving.Saving.labels(self, page))
        for text in ("Pay $240 for the case comp food?", "Pay the $240", "$60 over the food budget.", "Keep $180, order less", "Get another quote"):
            self.assertIn(text, page["view"])

    def test_deciding_offers_the_drafted_reply_and_nothing_is_sent(self):
        self.load(*read(), APPLY, sort=server())
        food = next(s for s in self.project("kickoff")["steps"] if s["title"] == "Catering quote")
        page = self.load(act("decide", "kickoff", food["id"], "1"))
        self.assertTrue(page["modalOpen"])
        for text in ("Reply to Mira", "I don't send anything", "Let's stay at $180 and trim the order.", "Copy reply", "Not now"):
            self.assertIn(text, page["dlg"])
        self.assertEqual(self.requests, [])  # no request left the page: the reply is only shown
        self.assertEqual(self.step(food["id"])["decision"]["chosen"], 1)
        self.assertIn('Reply to Mira drafted: "Let\'s stay at $180 and trim the order."', [a["action"] for a in self.board()["agentPlan"]])

    def test_a_seed_decision_has_no_reply_to_offer(self):
        page = self.load(act("decide", "merch", "merch-decide", "0"))
        self.assertFalse(page["modalOpen"])

    def test_a_new_project_waits_as_a_suggestion_with_its_steps(self):
        self.load(*read(), APPLY, sort=server())
        formal = self.board()["spotted"][-1]
        self.assertEqual((formal["name"], formal["channel"], [s["title"] for s in formal["steps"]]), ("Winter formal", "Your update", ["Venue deposit"]))
        self.assertNotIn("Winter formal", [p["name"] for p in self.board()["projects"]])
        page = self.load(["click", "skip-spot", "spot-panel"], ["click", "add-spot", formal["id"]])
        added = next(p for p in self.board()["projects"] if p["name"] == "Winter formal")
        self.assertEqual([(s["title"], s["due"]) for s in added["steps"]], [("Venue deposit", "2026-12-15")])

    def test_the_wrong_project_flag_shows_and_the_change_can_be_moved(self):
        page = self.load(*read(WRONG_ROOM), sort=server(FILED_WRONG))
        self.assertIn("Check: this may belong to Case comp kickoff. Move it there", page["dlg"])
        self.assertIn("0 of 1 kept", page["dlg"])  # nothing in the chat names the GM either, so it starts left out
        page = self.load(*read(WRONG_ROOM), ["click", "up-move", "0"], sort=server(FILED_WRONG))
        self.assertNotIn("Check:", page["dlg"])
        self.load(*read(WRONG_ROOM), ["click", "up-move", "0"], APPLY, sort=server(FILED_WRONG))
        self.assertEqual((self.step("gm-room")["status"], self.step("kick-room")["note"]), ("tentative", "Hall C is confirmed."))

    # ---------- a chat about something that isn't on the board ----------

    def test_changes_to_a_project_nothing_names_are_left_out(self):
        page = self.load(*read(NO_NAME), sort=server(GUESSED))
        for text in ("I found 2 updates", "0 of 2 kept", "Check: nothing you gave me names Meet the E-board.", "Put back",
                     "Is this about something that isn't on your board yet?", "I left 2 changes out", "Read it again", "Done"):
            self.assertIn(text, page["dlg"])
        page = self.load(*read(NO_NAME), APPLY, sort=server(GUESSED))
        self.assertIn("Nothing changed.", page["toast"])
        self.assertEqual(self.storage, {})  # the model's guess never reached the board
        self.load(*read(NO_NAME), ["click", "up-toggle", "0"], APPLY, sort=server(GUESSED))
        self.assertEqual(self.step("gm-room")["status"], "confirmed")  # only because the president put it back

    def test_a_chat_that_names_its_projects_is_not_flagged(self):
        page = self.load(*read(), sort=server())
        self.assertNotIn("nothing you gave me names", page["dlg"])
        self.assertNotIn("isn't on your board yet", page["dlg"])

    def test_naming_a_new_project_reads_again_and_adds_it_on_apply(self):
        answers = server(lambda sent: RENAMED if sent["events"][-1]["id"] == "new-project" else GUESSED)
        again = [*read(NO_NAME), ["type", "up-name", "Spring panel"], ["click", "up-again"], ["wait"]]
        page = self.load(*again, sort=answers)
        self.assertEqual(self.requests[1]["events"][-1], {"id": "new-project", "name": "Spring panel", "date": None, "keywords": [], "tasks": []})
        self.assertEqual(self.requests[1]["text"], NO_NAME)
        for text in ("I found 1 update", "New project", "Spring panel", "2 steps found", "Room · Confirmed", "AV equipment · Asked",
                     "“Hall B is confirmed, got the email” Lena", "It goes on your board when you apply.", "Apply 1 change"):
            self.assertIn(text, page["dlg"])
        self.assertNotIn("Meet the E-board", page["dlg"])
        self.assertEqual(self.storage, {})
        page = self.load(*again, APPLY, sort=answers)
        self.assertIn("Updated 1 thing.", page["toast"])
        added = self.board()["projects"][-1]
        self.assertEqual((added["name"], [(s["title"], s["status"]) for s in added["steps"]]), ("Spring panel", [("Room", "confirmed"), ("AV equipment", "asked")]))
        self.assertEqual((added["steps"][0]["proof"]["who"], self.step("gm-room")["status"]), ("Lena", "tentative"))
        self.assertIn("Spring panel", page["side"])
        self.setUp()
        self.load(*again, APPLY, ["click", "undo"], sort=answers)
        self.assertNotIn("Spring panel", [p["name"] for p in self.board()["projects"]])

    def test_a_new_project_the_sorter_offers_back_under_the_same_name_is_the_one_asked_for(self):
        room = update("new-project", "new", "Confirmed", "Hall B is confirmed.", (1, "Hall B is confirmed"), task_name="Room")
        offered = {"updates": [room], "dates": [], "new_events": [{"name": "spring panel", "tasks": [  # the same step, both ways
            {"task_name": "Room", "status": "Confirmed", "conflict": False, "detail": "Hall B is confirmed.",
             "quotes": [{"n": 1, "text": "Hall B is confirmed"}], "decision": None, "deadline": None, "choices": []}]}]}
        answers = server(lambda sent: offered if sent["events"][-1]["id"] == "new-project" else GUESSED)
        again = [*read(NO_NAME), ["type", "up-name", "Spring panel"], ["click", "up-again"], ["wait"]]
        page = self.load(*again, sort=answers)
        self.assertIn("It goes on your board when you apply.", page["dlg"])
        self.assertIn("1 step found", page["dlg"])
        self.assertNotIn("as a suggestion", page["dlg"])
        self.load(*again, APPLY, sort=answers)
        self.assertEqual([(p["name"], len(p["steps"])) for p in self.board()["projects"]][-1], ("Spring panel", 1))
        self.assertNotIn("spring panel", [s["name"].lower() for s in self.board()["spotted"]])

    def test_reading_again_and_finding_nothing_says_so(self):
        answers = server(lambda sent: {"updates": [], "new_events": [], "dates": []})
        page = self.load(*read(NO_NAME), ["type", "up-name", "Spring panel"], ["click", "up-again"], ["wait"], sort=answers)
        self.assertIn("I read it again with Spring panel in mind and found nothing for it.", page["dlg"])

    def test_a_server_problem_keeps_the_text_and_changes_nothing(self):
        page = self.load(*read(), sort=lambda request: {"status": 413, "detail": "That chat is too long."})
        self.assertIn("That chat is too long.", page["dlg"])
        self.assertIn(CHAT.split("\n")[0], page["dlg"])  # the text is still in the box
        self.assertEqual(self.storage, {})

    # ---------- Slack goes through the same review ----------

    def test_slack_waits_for_a_review_and_changes_nothing_on_its_own(self):
        page = self.load(slack=True, sort=server())
        self.assertEqual(self.requests, [{}])  # it read, and only read
        self.assertFalse(page["modalOpen"])
        self.assertIn("Review 10 new", page["top"])
        self.assertEqual(self.step("gm-room")["status"], "tentative")

    def test_reviewing_slack_applies_it_and_only_new_messages_come_back(self):
        page = self.load(["click", "up-slack"], ["wait"], slack=True, sort=server())
        for text in ("I found 6 updates", "From Slack.", "I can't read #finance. Type /invite @Docket there to add it."):
            self.assertIn(text, page["dlg"])
        self.assertNotIn("data-up-back", page["html"])
        page = self.load(["click", "up-slack"], ["wait"], APPLY, slack=True, sort=server())
        self.assertNotIn("Review", page["top"])
        self.assertEqual((self.step("gm-room")["proof"]["from"], self.board()["slackInbox"], len(self.board()["slackSeen"])), ("Slack", None, 10))
        # An hour later Slack has the same ten messages and one more. Only the new one is offered.
        more = dict(SLACK, text=SLACK["text"] + "\n[#events Fri 11:00] Kai: posted the recap", links=SLACK["links"] + ["https://example.slack.com/p10"], count=11)
        page = self.load(["click", "sync"], slack=True, sort=server(slack=more))
        self.assertIn("Review 1 new", page["top"])
        self.assertEqual(self.board()["slackInbox"]["text"], "[#events Fri 11:00] Kai: posted the recap")
        self.setUp()
        self.load(["click", "up-slack"], ["wait"], APPLY, slack=True, sort=server())
        page = self.load(["click", "sync"], slack=True, sort=server())
        self.assertIn("Nothing new in Slack.", page["toast"])


class PhoneCopy(test_sort.Base):
    """WeChat copied from a phone puts the name, the date and the message on separate lines."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for patch in (mock.patch.object(app, "RUN_LOG", Path(folder.name) / "runs.jsonl"), mock.patch.object(app, "setting", lambda name: "")):
            patch.start()
            self.addCleanup(patch.stop)
        self.phone = re.sub(r"(?m)^(\S+) (\d{4})/(\d{1,2})/(\d{1,2}) (\d{1,2}:\d{2})$", r"\1\n\2年\3月\4日 \5", WECHAT)

    def test_every_message_keeps_its_sender_and_time(self):
        self.assertIn("Nina\n2026年12月1日 22:10\n", self.phone)
        messages = app.parse_chat(self.phone)
        self.assertEqual([(m["who"], m["time"]) for m in messages], [(m["who"], m["time"].replace("2026/12/1", "2026年12月1日")) for m in app.parse_chat(WECHAT)])
        self.assertEqual([m["text"] for m in messages], [m["text"] for m in app.parse_chat(WECHAT)])

    def test_it_sorts_like_the_other_wechat_copy(self):
        self.check_wechat(sort(self.phone))

    def test_a_bracket_chat_with_a_date_line_keeps_its_shape(self):
        messages = app.parse_chat("[Mon 10:00] Lin: moved to\n2026年12月5日 19:00\n[Mon 10:02] Omar: ok")
        self.assertEqual([(m["who"], m["text"]) for m in messages], [("Lin", "moved to\n2026年12月5日 19:00"), ("Omar", "ok")])


if __name__ == "__main__":
    unittest.main()
