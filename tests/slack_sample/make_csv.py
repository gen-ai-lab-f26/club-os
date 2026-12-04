"""Turn messages.txt into a CSV that Slack can import, for a test workspace.

.venv/bin/python tests/slack_sample/make_csv.py     writes out/slack-import.csv

Every message is made up. The times run from 16 hours ago to 1 hour ago, so import the file and
pull from Slack on the same day. Run it again for a fresh file.
"""
import csv
import re
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "out" / "slack-import.csv"


def read_messages():
    """Return (channel, name, text) for each line."""
    lines = (HERE / "messages.txt").read_text(encoding="utf-8").splitlines()
    return [re.match(r"#(\S+) (\w+): (.+)", line).groups() for line in lines]


def with_times(messages, now):
    """Spread the messages evenly from 16 hours ago to 1 hour ago."""
    step = 15 * 3600 / (len(messages) - 1)
    return [(int(now - 16 * 3600 + i * step),) + message for i, message in enumerate(messages)]


if __name__ == "__main__":
    OUT.parent.mkdir(exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="") as file:
        rows = with_times(read_messages(), time.time())
        csv.writer(file, quoting=csv.QUOTE_ALL, lineterminator="\n").writerows(rows)
    print("Wrote {} messages to {}".format(len(rows), OUT))
