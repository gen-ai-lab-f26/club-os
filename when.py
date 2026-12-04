"""Turns words like "until noon Wednesday" into a real day, using the time of the message.

The AI only points at the words. This does the arithmetic, because models get dates wrong.
"""
import re
import unicodedata
from datetime import date, timedelta

DAYS = re.compile(r"\b(mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?\b")
CHINESE_DAYS = re.compile(r"(?:周|星期|礼拜)([一二三四五六日天])")
MONTHS = re.compile(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b")
FULL = re.compile(r"(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})")
SHORT = re.compile(r"(?<![\d/])(\d{1,2})\s*[/月]\s*(\d{1,2})(?![\d/])")
CLOCK = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(\d{1,2}):(\d{2})\b")
CHINESE_CLOCK = re.compile(r"(上午|早上|中午|下午|晚上)?\s*(\d{1,2})\s*点(半)?")

# Words that mean someone is running out of time. A message with one is never skipped as old news.
DAY_OR_TIME = (r"(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow|noon|midnight|eod|end of"
               r"|\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d|next week|this week)")
TIME_LIMIT = re.compile(
    r"\b(?:deadline|due|expires?|holding|on hold|last day|last chance|no later than|asap)\b"
    r"|\bholds?\s+(?:it|the|our|that|this|until|till)\b"
    r"|\b(?:answer|reply|know|decide|confirm)\b.*\b(?:this week|today|tonight|tomorrow)\b"
    r"|\b(?:until|till|by|before)\s+(?:\w+\s+)?" + DAY_OR_TIME + r"|截止|最晚|为止|到期|保留|之前", re.I)


def has_time_limit(text):
    return bool(TIME_LIMIT.search(unicodedata.normalize("NFKC", text)))


def weekday(text):
    """0 for Monday to 6 for Sunday, or None."""
    match = DAYS.search(text)
    if match:
        return ("mon", "tue", "wed", "thu", "fri", "sat", "sun").index(match.group(1)[:3])
    match = CHINESE_DAYS.search(text)
    return min("一二三四五六日天".index(match.group(1)), 6) if match else None


def make_date(year, month, day):
    try:
        return date(int(year), int(month), int(day))
    except ValueError:
        return None


def written_date(text, near, past=False):
    """A date with a number in it, such as Dec 15 or 12/15. Without a year, pick the sensible one."""
    match = FULL.search(text)
    if match:
        return make_date(*match.groups())
    match = MONTHS.search(text)
    if match:
        month, day = ("jan feb mar apr may jun jul aug sep oct nov dec".split().index(match.group(1)) + 1, match.group(2))
    else:
        match = SHORT.search(text)
        if not match:
            return None
        month, day = match.groups()
    found = make_date(near.year, month, day)
    if found and past and found > near:
        return make_date(near.year - 1, month, day)
    if found and not past and found < near - timedelta(days=60):
        return make_date(near.year + 1, month, day)
    return found


def message_day(stamp, now):
    """The day a message was sent, from what the chat shows, such as "Thu 14:02" or "2026/12/2 19:01"."""
    stamp = unicodedata.normalize("NFKC", stamp).lower()
    stamp = re.sub(r"^#\S+\s*", "", stamp)  # a Slack channel called #monday isn't a day
    found = written_date(stamp, now, past=True)
    if found:
        return found
    if "昨天" in stamp or "yesterday" in stamp:
        return now - timedelta(days=1)
    day = weekday(stamp)
    return now if day is None else now - timedelta(days=(now.weekday() - day) % 7)


def clock(text):
    if re.search(r"\bnoon\b", text):
        return "12:00"
    if re.search(r"\bmidnight\b", text):
        return "23:59"
    match = CLOCK.search(text)
    if match:
        hour, minute, half, hour24, minute24 = match.groups()
        hour, minute = int(hour or hour24), int(minute or minute24 or 0)
        if half:
            hour = hour % 12 + (12 if half == "pm" else 0)
    else:
        match = CHINESE_CLOCK.search(text)
        if not match:
            return "12:00" if "中午" in text else None
        part, hour, half = match.groups()
        hour, minute = int(hour), 30 if half else 0
        if part in ("下午", "晚上") and hour < 12:
            hour += 12
    return "{:02d}:{:02d}".format(hour, minute) if hour < 24 and minute < 60 else None


def resolve(text, sent):
    """Return (day, "HH:MM" or None) for words in a message sent on `sent`, or (None, None).

    "Thursday" means the next one. Said on a Thursday, it means a week later: people say "today".
    """
    text = unicodedata.normalize("NFKC", text).lower()
    time = clock(text)
    found, day = written_date(text, sent), weekday(text)
    if found:
        return found, time
    if day is not None:
        if re.search(r"\bnext\s+(?:mon|tue|wed|thu|fri|sat|sun)|下(?:个)?(?:周|星期|礼拜)", text):
            return sent + timedelta(days=7 - sent.weekday() + day), time
        return sent + timedelta(days=(day - sent.weekday()) % 7 or 7), time
    for words, days in ((r"day after tomorrow|后天", 2), (r"\btomorrow\b|\btmr\b|明天|明晚", 1), (r"\btoday\b|\btonight\b|今天|今晚", 0)):
        if re.search(words, text):
            return sent + timedelta(days=days), time
    return (sent, time) if time else (None, None)


# ---------- the day an event happens ----------

A_DAY = (r"(?:next\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|下?(?:个)?(?:周|星期|礼拜)[一二三四五六日天]"
         r"|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}|\d{1,2}月\d{1,2}[日号]?")
COMMON = {"with", "the", "and", "for", "of", "our", "event", "new", "board", "club", "meeting"}


def name_words(name):
    """The words that make an event recognizable: "Friday mixer with CSSA" gives mixer and cssa."""
    words = re.findall(r"[a-z]{2,}|[一-鿿]{2,}", name.lower())
    return [w[:-1] if len(w) > 4 and w.endswith("s") else w for w in words
            if w not in COMMON and weekday(w) is None]


def is_about_something_else(text, day):
    """True for "by Thursday", "due Dec 15" or "the Tuesday after": a day, but not the event's."""
    at = text.find(day)
    return bool(re.search(r"\b(?:by|until|till|before|due|after|since|last)\s+(?:the\s+)?(?:\w+\s+)?$", text[:at])
                or re.match(r"\s*(?:after|before|之前|截止)", text[at + len(day):]))


def event_day(name, messages, now, hint=None):
    """Return (day, message) for an event, or (None, None). `hint` is (words, message) from the AI."""
    words = name_words(name)
    for message in messages:
        text = unicodedata.normalize("NFKC", message["text"]).lower().replace("’", "'")
        for word in words:
            # "Thursday's GM", "Friday's big mixer", "周五的mixer"
            found = re.search("(" + A_DAY + r")(?:'s|的)?\s*(?:[a-z]+\s+)?" + re.escape(word), text)
            if found and not is_about_something_else(text, found.group(1)):
                return resolve(found.group(1), message_day(message["time"], now))[0], message
    if hint:
        words_said, message = hint
        text = unicodedata.normalize("NFKC", message["text"]).lower()
        said = unicodedata.normalize("NFKC", words_said).lower()
        day = resolve(said, message_day(message["time"], now))[0]
        if day and said in text and not is_about_something_else(text, said) and " after" not in said \
                and any(word in text for word in words):
            return day, message
    return None, None
