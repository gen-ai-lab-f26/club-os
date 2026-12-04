"""Flags a room, venue or date that may be filed under the wrong event. It never moves anything.

A quote is suspicious if it names another event, names another day, or mentions a room that the
chat or the board ties to another event ("405's projector broke, we're in 808 now", after someone
said the mixer is in 405).
"""
import re
import unicodedata
from datetime import date

import when

PLACE_OR_DATE = re.compile(r"\b(?:rooms?|venue|location|place|space|date|day|time)\b|场地|地点|教室|房间|日期|时间", re.I)
# A building's room number: 3 or 4 digits that aren't money, a time, a date, a year or a headcount.
ROOM = re.compile(r"(?<![\d$¥:/.,-])(?!20\d\d)\d{3,4}(?![\d:%]|[/.,-]\d|\s*(?:people|ppl|人|块|刀|dollars|am|pm))", re.I)
# Event words that people also say about other things, so one alone proves nothing.
EVERYDAY = {"case", "night", "fall", "spring", "winter", "summer", "open", "game", "social", "study", "talk", "trip",
            "lunch", "dinner", "food", "form", "interview", "party", "show"}


def clean(text):
    return unicodedata.normalize("NFKC", text).lower()


def names(text, event_name):
    """Does the text mention this event?"""
    text, words = clean(text), when.name_words(event_name)
    telling = [w for w in words if w not in EVERYDAY]

    def said(word):
        return re.search(r"(?<![a-z])" + re.escape(word) + r"s?(?![a-z])", text)
    return any(said(w) for w in telling) if telling else bool(words) and all(said(w) for w in words)


def rooms(text):
    return set(ROOM.findall(clean(text)))


def rooms_of(event, messages):
    """Rooms tied to an event by the board, or by a message that names it."""
    found = rooms(event["board"])
    for m in messages:
        if names(m["text"], event["name"]):
            found |= rooms(m["text"])
    return found


def other_event(event, quotes, events, messages, now, use_rooms=True):
    """Return {"name", "event_id"} of the event it may belong to, {"day"} if only the day is off, or None."""
    others = [e for e in events if e is not event]

    def point_to(other):
        return {"name": other["name"], "event_id": other["id"]}

    texts = [q["text"] for q in quotes]
    if any(names(t, event["name"]) for t in texts):
        return None
    for other in others:
        if any(names(t, other["name"]) for t in texts):
            return point_to(other)

    for q in quotes:
        text = clean(q["text"])
        for match in re.finditer(when.A_DAY, text):
            if when.is_about_something_else(text, match.group(0)) or when.has_time_limit(text) or not event["date"]:
                continue
            day = when.resolve(match.group(0), when.message_day(q["time"], now))[0]
            if day and day.isoformat() != event["date"]:
                same_day = next((e for e in others if e["date"] == day.isoformat()), None)
                return point_to(same_day) if same_day else {"day": day.isoformat()}

    if use_rooms:
        said = set().union(*(rooms(t) for t in texts))
        # "808 is confirmed" may follow "405 is broken, they moved us to 808".
        near = said.union(*(rooms(m["text"]) for m in messages if rooms(m["text"]) & said))
        if near and not near & rooms_of(event, messages):
            for other in others:
                if near & rooms_of(other, messages):
                    return point_to(other)
    return None


def mark(result, messages, board, now=None, use_rooms=True):
    """Add "check" to each room, venue or date change in a sorted chat."""
    now = now or date.today()
    found_dates = {d["event_id"]: d["date"] for d in result["dates"]}
    events = [{"id": e.id, "name": e.name, "date": e.date or found_dates.get(e.id),
               "board": " ".join(t.detail for t in e.tasks)} for e in board]
    new = [{"id": None, "name": e["name"], "date": e["date"], "board": ""} for e in result["new_events"]]
    by_id, by_number = {e["id"]: e for e in events}, {m["id"]: m for m in messages}

    def check(event, quotes):
        return other_event(event, [by_number[q["message_id"]] for q in quotes], events + new, messages, now, use_rooms)

    changes = [(by_id[u["event_id"]], u) for u in result["updates"]]
    changes += [(event, task) for event, made in zip(new, result["new_events"]) for task in made["tasks"]]
    for event, change in changes:
        if PLACE_OR_DATE.search(change["task_name"]) or rooms(change["detail"]):
            change["check"] = check(event, change["quotes"])
    for found in result["dates"]:
        found["check"] = check(by_id[found["event_id"]], [found["date_quote"]])
    return result
