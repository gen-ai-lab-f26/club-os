"""Checks the date arithmetic: no AI, no network."""
import unittest
from datetime import date

from test_sort import app, answer, new_task, Offline

when = app.when
THU = date(2026, 12, 3)
NOW = date(2026, 12, 4)


def message(text, time="Thu 09:00"):
    return {"id": 1, "time": time, "who": "Lin", "text": text}


class When(unittest.TestCase):
    def test_words_become_days(self):
        for words, day, clock in (("until noon Wednesday", "2026-12-09", "12:00"), ("Thursday's GM", "2026-12-10", None),
                                  ("周五", "2026-12-04", None), ("下周五", "2026-12-11", None), ("Dec 15", "2026-12-15", None),
                                  ("Jan 8", "2027-01-08", None), ("tomorrow 3:30pm", "2026-12-04", "15:30")):
            found, time = when.resolve(words, THU)
            self.assertEqual((found.isoformat(), time), (day, clock), words)
        self.assertEqual(when.resolve("this week", THU), (None, None))

    def test_a_message_is_dated_from_its_own_time(self):
        for stamp, day in (("#events Thu 08:11", "2026-12-03"), ("#monday Fri 00:10", "2026-12-04"),
                           ("2026/12/2 19:01", "2026-12-02"), ("昨天 21:00", "2026-12-03"), ("21:40", "2026-12-04")):
            self.assertEqual(when.message_day(stamp, NOW).isoformat(), day, stamp)

    def test_an_event_gets_its_own_day_and_not_a_tasks(self):
        self.assertEqual(when.event_day("GM", [message("sign-up for Thursday's GM is live")], NOW)[0], date(2026, 12, 10))
        self.assertEqual(when.event_day("Mixer", [message("周五 mixer 的 food 订好了")], NOW)[0], date(2026, 12, 4))
        for name, text, words in (("Case comp", "marketing can film the case comp. Recap video will be up the Tuesday after", "Tuesday"),
                                  ("Winter formal", "winter formal? Venue deposits are due Dec 15", "Dec 15"),
                                  ("E-board interviews", "see everyone Thursday", "Thursday")):
            said = message(text)
            self.assertEqual(when.event_day(name, [said], NOW, (words, said)), (None, None), text)

    def test_time_limits(self):
        for text in ("KMC is only holding the $180 room until noon Wednesday", "she needs to know by Thursday",
                     "deposits are due Dec 15", "he'd like an answer this week", "周五之前告诉我"):
            self.assertTrue(when.has_time_limit(text), text)
        for text in ("hold on lol", "stop by my room", "nice, 405 is way better"):
            self.assertFalse(when.has_time_limit(text), text)


class OldNews(Offline):
    def sorted_task(self, text, detail):
        raw = {"event_id": "case", "task_id": "case-teams", "task_name": None, "status": "Confirmed", "is_news": False,
               "detail": detail, "quotes": [{"n": 1, "text": text}]}
        return self.sort_with(answer(raw), text="[Thu 10:00] Kevin: " + text)["updates"]

    def test_a_time_limit_or_a_new_number_is_never_old_news(self):
        self.assertEqual(self.sorted_task("still 5 teams", "5 teams."), [])
        self.assertEqual(len(self.sorted_task("we're at 6 teams", "6 teams.")), 1)
        self.assertEqual(len(self.sorted_task("5 teams, list is due Friday", "5 teams.")), 1)

    def test_deadline_and_choices_must_come_from_the_chat(self):
        text = "[Thu 10:00] Priya: calendar says Tisch 201, hold ends noon Friday\n[Thu 10:05] Kevin: email says Tisch 210"
        quotes = [{"n": 1, "text": "calendar says Tisch 201"}, {"n": 2, "text": "email says Tisch 210"}]
        event = {"name": "Interviews", "tasks": [new_task(
            task_name="Room", status="Asked", conflict=True, quotes=quotes, choices=["Tisch 201", "Tisch 210", "Tisch 999"],
            deadline={"n": 1, "text": "noon Friday"})]}
        (task,) = self.sort_with(answer(new_events=[event]), text=text)["new_events"][0]["tasks"]
        self.assertEqual(task["choices"], ["Tisch 201", "Tisch 210"])
        self.assertTrue(task["deadline"].endswith("T12:00"))
        event["tasks"][0]["deadline"] = {"n": 1, "text": "noon Monday"}
        (task,) = self.sort_with(answer(new_events=[event]), text=text)["new_events"][0]["tasks"]
        self.assertIsNone(task["deadline"])


if __name__ == "__main__":
    unittest.main()
