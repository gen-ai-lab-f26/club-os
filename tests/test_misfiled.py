"""Checks the wrong-room flag, the event names and what the cards and the review show. No AI."""
import json
import unittest
from datetime import date

import test_saving
from test_saving import JSC, KEY


def paste(text):
    """The v1 paste panel. Slice 4 replaces it with Add update."""
    return [["click", "paste"], ["type", "source", "Board chat"], ["type", "chat", text], ["click", "sort"]]


def tasks(self):
    return {t["id"]: t for e in self.board()["events"] for t in e["tasks"]}
from test_sort import app

NOW = date(2026, 12, 2)
CHAT = """[Wed 18:11] Lin: 周五 mixer 的场地 confirmed 了，Kimmel 405
[Wed 20:02] Lin: 啊刚收到 email，Kimmel 405 的 projector 坏了，他们给我们换到 Kimmel 808 了
[Wed 20:03] Lin: 808 is confirmed, 时间不变
[Wed 20:10] Ivy: GM is in Silver 206 now
[Wed 20:11] Ivy: we're in the big room on Friday
[Wed 20:12] Kevin: the printer quote is $808"""


def board():
    def event(event_id, name, day, task):
        return app.Event(id=event_id, name=name, date=day, tasks=[app.Task(id=event_id + "-room", name=task, status="Not started")])
    return [event("gm", "Thursday GM", "2026-12-03", "Room"), event("mixer", "Friday mixer", "2026-12-04", "Venue")]


def check(event_id, numbers, name=None, detail="", use_rooms=True):
    events, messages = board(), app.parse_chat(CHAT)
    event = next(e for e in events if e.id == event_id)
    task = None if name else event.tasks[0]
    update = app.make_update(event, task, name, "Confirmed", detail, [messages[n - 1] for n in numbers])
    result = app.misfiled.mark(app.make_response(messages, [update], [], "ai"), messages, events, NOW, use_rooms)
    return result["updates"][0]["check"]


class Misfiled(unittest.TestCase):
    MIXER = {"name": "Friday mixer", "event_id": "mixer"}

    def test_a_quote_that_names_another_event_or_its_day(self):
        self.assertEqual(check("gm", [1]), self.MIXER)
        self.assertEqual(check("mixer", [4]), {"name": "Thursday GM", "event_id": "gm"})
        self.assertEqual(check("gm", [5]), self.MIXER)

    def test_a_room_the_chat_ties_to_another_event(self):
        self.assertEqual(check("gm", [2, 3]), self.MIXER)
        self.assertEqual(check("gm", [3]), self.MIXER)  # 808 follows from 405, one message earlier
        self.assertIsNone(check("gm", [2, 3], use_rooms=False))  # the quote itself names no event or day

    def test_right_places_and_other_tasks_are_left_alone(self):
        for event_id, numbers, name in (("mixer", [2, 3], None), ("mixer", [1], None), ("gm", [4], None), ("gm", [6], "Poster")):
            self.assertIsNone(check(event_id, numbers, name), (event_id, numbers))


class Names(unittest.TestCase):
    def test_new_events_are_written_the_way_the_chat_does(self):
        messages = app.parse_chat("[Mon 9:00] Lin: friday mixer, winter formal, gm, Karpo night and the lunar new year gala. CSSA is in")
        for said, name in (("Friday Mixer", "Friday mixer"), ("Winter Formal", "Winter formal"), ("Thursday GM", "Thursday GM"),
                           ("Karpo Night", "Karpo night"), ("Cssa Social", "CSSA social"), ("Lunar New Year Gala", "Lunar New Year gala")):
            self.assertEqual(app.event_name(said, messages), name)

    def test_decisions_use_the_same_name(self):
        events, messages = board(), app.parse_chat("[Mon 9:00] Lin: ok")
        option = {"label": "Book it", "consequence": "x", "draft": "x"}
        made = app.make_update(events[1], None, "DJ", "Needs you", "", messages,
                               decision={"title": "Pay for the Friday Mixer DJ", "why": "x", "options": [option, option]})
        result = app.same_names(app.make_response(messages, [made], [], "ai"), events)
        self.assertEqual(result["updates"][0]["decision"]["title"], "Pay for the Friday mixer DJ")


@unittest.skip("drives the v1 page; ported to the v2 add-update flow in slice 4")
class Page(unittest.TestCase):
    setUp, load = test_saving.Saving.setUp, test_saving.Saving.load
    board = test_saving.Saving.board
    tasks = tasks

    def wrong_room(self, request):
        """The sorter files the mixer's new room under the GM."""
        body = json.loads(request)
        messages, events = app.parse_chat(body["text"]), [app.Event(**e) for e in body["events"]]
        gm, mixer = events[:2]
        made = [app.make_update(gm, None, "Room change", "Confirmed", "Kimmel 808.", messages[1:3]),
                app.make_update(mixer, mixer.tasks[0], None, "Confirmed", "Kimmel 405.", messages[:1])]
        return app.misfiled.mark(app.make_response(messages, made, [], "ai"), messages, events, NOW)

    def test_the_flag_shows_and_moving_the_change_fixes_the_room(self):
        page = self.load(*paste(CHAT), sort=self.wrong_room)
        self.assertIn("Check: this may belong to Friday mixer with CSSA", page["sheet"])
        page = self.load(*paste(CHAT), ["move", 1, "mixer"], sort=self.wrong_room)
        self.assertNotIn("Check:", page["sheet"])
        self.load(*paste(CHAT), ["move", 1, "mixer"], ["click", "apply"], sort=self.wrong_room)
        venue = self.tasks()["mixer-venue"]
        self.assertEqual((venue["status"], venue["detail"]), ("confirmed", "Kimmel 808."))  # later message wins
        self.assertEqual(len(self.board()["events"][1]["tasks"]), 3)  # no second room task

    def test_cards_sort_tasks_and_events_and_drop_old_labels(self):
        self.load(*paste(CHAT), ["click", "apply"], sort=self.wrong_room)
        page = self.load(["click", "nav", "events"])
        for label in ("from chat", ">New<", "Out of date", "Ready", "You made this"):
            self.assertNotIn(label, page["html"])
        case = page["view"].split("Case comp")[1].split("Remove")[0]
        places = [case.index(task) for task in ("Sponsor ask", "Recap video", "Teams", "Judges")]
        self.assertEqual(places, sorted(places))
        page = self.load(["click", "nav", "events"], ["submit", "add-event", "", "Someday"], ["submit", "add-event", "", "Gala"])
        self.assertLess(page["view"].index("E-board recruiting"), page["view"].index("Someday"))
        self.assertIn("Someday Add date", page["view"])

    def test_updated_shows_until_the_next_visit(self):
        page = self.load(*paste(CHAT), ["click", "apply"], ["click", "nav", "events"], sort=self.wrong_room)
        self.assertEqual(page["view"].count("Updated "), 2 + 2)  # two tasks, and two cards' footers
        page = self.load(["click", "nav", "events"])
        self.assertIn('class="chg"', page["html"])  # a refresh isn't a new visit
        seen = json.loads(self.storage["docket-visit"])["seen"]
        self.storage["docket-visit"] = json.dumps({"from": 1, "seen": seen - 2 * 3600 * 1000})
        self.storage[KEY] = self.storage[KEY].replace('"changedAt":', '"changedAt":0.001,"was":')
        self.assertNotIn('class="chg"', self.load(["click", "nav", "events"])["html"])

    def test_removing_an_event_asks_first(self):
        page = self.load(["click", "nav", "events"], ["click", "ask-remove", "mixer"])
        self.assertIn("Remove Friday mixer with CSSA?", page["view"])
        self.assertEqual(len(self.board()["events"]), 4)
        self.load(["click", "nav", "events"], ["click", "ask-remove", "mixer"], ["click", "remove-event", "mixer"])
        self.assertEqual(len(self.board()["events"]), 3)

    def test_the_menu_has_the_full_text_and_a_removed_task_can_come_back(self):
        page = self.load(["click", "nav", "events"], ["click", "menu", "gm:0"])
        self.assertIn("About this decision.", page["view"])
        before = self.board()
        self.load(["click", "nav", "events"], ["click", "menu", "mixer:0"], ["click", "remove-task", "mixer:0"], ["click", "undo"])
        self.assertEqual(self.board(), before)


if __name__ == "__main__":
    unittest.main()
