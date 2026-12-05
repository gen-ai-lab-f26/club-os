"""Checks the New project modal through the page's real code: the form, Break it down, editing the
steps and Add project. The server's answers here are made up. test_breakdown.py checks the server."""
import json
import unittest

import test_saving
from test_saving import JSC, KEY

DRAFTED = {"type": "event", "source": "ai", "notice": None, "steps": [
    {"title": "Submit Engage", "due": "2026-12-07", "why": "Food is only reimbursed with 10 business days' notice.",
     "source": "r-engage", "source_label": "How we work", "source_name": "Theo, #events"},
    {"title": "Book a room", "due": "2026-12-11", "why": "The first-choice room was full last time.",
     "source": "p-fallgm", "source_label": "Past events", "source_name": "Fall GM Sep"},
    {"title": "Post the building early", "due": "2026-12-14", "why": "Rooms often aren't confirmed until the day of.",
     "source": "r-room-early", "source_label": "How we work", "source_name": "Fall kickoff, Nov"},
]}
TEMPLATE = {"type": "event", "source": "template", "notice": "I couldn't plan this with your rules just now, so these are the usual steps. Check the dates.",
            "steps": [{"title": "Book a room", "due": "2026-12-11", "why": "A usual step for an event.", "source": None,
                       "source_label": None, "source_name": None}]}


def form(name="Holiday social", note="End-of-semester social, about 60 people", day="2026-12-21"):
    steps = [["click", "new-project"], ["type", "np-name", name], ["type", "np-note", note]]
    return steps + ([["type", "np-d1", day]] if day else [])


@unittest.skipUnless(JSC.exists(), "needs macOS")
class NewProject(unittest.TestCase):
    setUp, load, board, step = test_saving.Saving.setUp, test_saving.Saving.load, test_saving.Saving.board, test_saving.Saving.step

    def drafted(self, *steps, answer=DRAFTED):
        """Fill the form, break it down, let the thinking finish, then do the steps."""
        return self.load(*form(), ["click", "break-down"], ["wait"], *steps, sort=lambda request: answer)

    def project(self, name):
        return next(p for p in self.board()["projects"] if p["name"] == name)

    def test_plus_opens_the_form_from_the_mock(self):
        page = self.load(["click", "new-project"])
        self.assertTrue(page["modalOpen"])
        for text in ("New project", "An event, a post, a hire, anything the club is working on.", "Name",
                     "What is it about (optional)", "Deadline", "Date range", "ASAP", "I'll add steps myself",
                     "Break it down for me"):
            self.assertIn(text, page["dlg"])
        page = self.load(["click", "new-project"], ["click", "when", "asap"])
        self.assertIn("No fixed date. I'll plan for this week and keep it near the top.", page["dlg"])

    def test_thinking_then_steps_with_their_reason_and_source(self):
        page = self.load(*form(), ["click", "break-down"], sort=lambda request: DRAFTED)
        self.assertIn('Reading what "Holiday social" is about', page["dlg"])
        self.assertIn("Looking at how Northside Product Club ran 3 past projects", page["dlg"])
        (sent,) = self.requests
        self.assertEqual(sent["when"], {"kind": "deadline", "date": "2026-12-21"})
        self.assertEqual((sent["now"], len(sent["rules"]), len(sent["past"])), ("2026-12-04", 5, 3))
        self.assertIn("The first-choice room was full", json.dumps(sent["past"]))
        page = self.drafted()
        self.assertIn("✦ Drafted from how Northside Product Club works", page["dlg"])
        self.assertIn("3 steps", page["dlg"])
        self.assertIn("✦ How we work Food is only reimbursed with 10 business days' notice.", page["dlg"])
        self.assertIn("✦ Past events The first-choice room was full last time.", page["dlg"])
        self.assertIn("Mon, Dec 7", page["dlg"])
        self.assertEqual(self.storage, {})  # nothing is saved until Add project

    def test_add_project_puts_it_in_the_sidebar_and_on_the_overview(self):
        page = self.drafted(["click", "np-add"])
        self.assertFalse(page["modalOpen"])
        self.assertIn("Holiday social added.", page["toast"])
        self.assertLess(page["side"].index("Holiday social"), page["side"].index("Other work"))  # an event
        project = self.project("Holiday social")
        self.assertEqual((project["type"], project["when"]), ("event", {"kind": "deadline", "date": "2026-12-21"}))
        self.assertEqual([(s["title"], s["source"], s["status"]) for s in project["steps"]],
                         [("Submit Engage", "r-engage", "not_started"), ("Book a room", "p-fallgm", "not_started"),
                          ("Post the building early", "r-room-early", "not_started")])
        page = self.load()
        self.assertIn("4 things need you.", page["view"])  # Submit Engage is due Monday and nobody owns it
        self.assertIn("Mon, Dec 21 · Next: Submit Engage", page["view"])

    def test_steps_can_be_renamed_removed_added_and_owned(self):
        self.drafted(["edit", "step-title", "0", "Submit the Engage form"], ["click", "del-step", "1"],
                     ["submit", "add-step", "", "Buy decorations"], ["choose", "step-owner", "0", "Mira"],
                     ["click", "np-add"])
        steps = self.project("Holiday social")["steps"]
        self.assertEqual([(s["title"], s["owner"], s["due"]) for s in steps],
                         [("Submit the Engage form", "Mira", "2026-12-07"), ("Post the building early", "", "2026-12-14"),
                          ("Buy decorations", "", None)])

    def test_the_project_page_shows_each_steps_reason(self):
        page = self.drafted(["click", "np-add"], ["click", "go", "project:p1"])
        self.assertIn("Food is only reimbursed with 10 business days' notice.", page["view"])
        self.assertIn("Engage needs 10 business days", page["view"])  # the rule it cites, in How we work

    def test_ill_add_steps_myself(self):
        page = self.load(*form(name="Budget sheet", note="", day=""), ["click", "manual-steps"])
        self.assertIn("No steps yet. Add the first one below.", page["dlg"])
        self.assertNotIn("Drafted", page["dlg"])
        self.assertEqual(self.requests, [])  # no model, no cost
        self.load(*form(name="Budget sheet", note="", day=""), ["click", "manual-steps"],
                  ["submit", "add-step", "", "List this term's costs"], ["click", "np-add"])
        project = self.project("Budget sheet")
        self.assertEqual((project["type"], project["when"], project["steps"][0]["title"]), ("other", {"kind": "asap"}, "List this term's costs"))

    def test_a_name_comes_first(self):
        page = self.load(["click", "new-project"], ["click", "break-down"])
        self.assertIn("Give it a name first.", page["dlg"])
        self.assertEqual(self.requests, [])

    def test_the_usual_steps_say_so(self):
        page = self.drafted(answer=TEMPLATE)
        self.assertIn("these are the usual steps", page["dlg"])
        self.assertNotIn("Drafted from", page["dlg"])
        self.assertNotIn("✦ How we work", page["dlg"])

    def test_a_server_problem_leaves_a_way_forward(self):
        page = self.drafted(answer={"status": 401, "detail": "Enter your access code."})
        self.assertIn("Enter your access code. Add it in Settings.", page["dlg"])
        self.assertIn("Try again", page["dlg"])
        self.assertIn("I'll add steps myself", page["dlg"])
        self.assertEqual(self.storage, {})

    def test_cancel_saves_nothing_and_undo_takes_it_back(self):
        page = self.drafted(["click", "close"])
        self.assertFalse(page["modalOpen"])
        self.assertEqual(self.storage, {})
        self.drafted(["click", "np-add"], ["click", "undo"])
        self.assertNotIn("Holiday social", self.storage[KEY])

    def test_asap_and_date_range(self):
        self.load(*form(day=""), ["click", "when", "asap"], ["click", "break-down"], sort=lambda r: DRAFTED)
        self.assertEqual(self.requests[0]["when"], {"kind": "asap"})
        self.load(*form(), ["click", "when", "range"], ["type", "np-d2", "2026-12-22"], ["click", "break-down"],
                  sort=lambda r: DRAFTED)
        self.assertEqual(self.requests[0]["when"], {"kind": "range", "date": "2026-12-21", "end": "2026-12-22"})


if __name__ == "__main__":
    unittest.main()
