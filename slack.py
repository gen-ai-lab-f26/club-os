"""Reads recent messages from Slack, the last 24 hours unless SLACK_WINDOW_HOURS says otherwise. It can't post: call() refuses anything but READ_ONLY.

It only sees public channels the bot was invited to. The token is sent to Slack in a header and
never appears in an error, a log or an answer to the page.
"""
import asyncio
import html
import re
import time
from datetime import datetime

import httpx

API = "https://slack.com/api/"
READ_ONLY = {"auth.test", "conversations.list", "users.conversations", "conversations.history", "conversations.replies", "users.info"}
HOURS = 24
MAX_HOURS = 168  # a week. Lines only show a weekday, so older messages would get the wrong date
TIMEOUT = 30  # seconds, for the whole pull
# Messages people write. Slack also lists joins, renamed channels and so on as messages.
WRITTEN = {None, "bot_message", "file_share", "me_message", "thread_broadcast"}

ERRORS = {
    "missing_scope": "The Slack app is missing a permission. It needs channels:read, channels:history and users:read.",
    **dict.fromkeys(("invalid_auth", "not_authed", "account_inactive", "token_revoked", "token_expired"),
                    "Slack didn't accept the token. Check SLACK_BOT_TOKEN in .env."),
}


class SlackFailed(Exception):
    """The message is safe to show the president."""


async def call(client, method, **params):
    if method not in READ_ONLY:
        raise ValueError("Docket only reads from Slack")
    # Never include the original error in these messages: it could contain the token.
    try:
        response = await client.get(API + method, params=params)
        answer = response.json() if response.status_code == 200 else {}
    except (httpx.HTTPError, ValueError):
        raise SlackFailed("Slack couldn't be reached. Try again.") from None
    if response.status_code == 429:
        raise SlackFailed("Slack asked Docket to slow down. Try again in a minute.")
    if not answer.get("ok"):
        raise SlackFailed(ERRORS.get(answer.get("error"), "Slack refused the request. Try again."))
    return answer


async def call_all(client, method, key, **params):
    """Follow Slack's pages until there are no more."""
    items, cursor = [], ""
    while True:
        answer = await call(client, method, limit=200, **dict(params, **({"cursor": cursor} if cursor else {})))
        items += answer.get(key) or []
        cursor = (answer.get("response_metadata") or {}).get("next_cursor")
        if not cursor:
            return items


async def read_channel(client, channel, oldest):
    """Every message since `oldest`, with replies. Misses new replies to threads older than that."""
    found = await call_all(client, "conversations.history", "messages", channel=channel["id"], oldest=oldest)
    for parent in [m for m in found if m.get("reply_count")]:
        found += await call_all(client, "conversations.replies", "messages",
                                channel=channel["id"], ts=parent["ts"], oldest=oldest)
    # Slack repeats the first message of a thread with its replies, so keep one of each.
    return list({m["ts"]: dict(m, channel=channel["name"], channel_id=channel["id"]) for m in found
                 if m.get("subtype") in WRITTEN and m.get("text") and float(m["ts"]) >= float(oldest)}.values())


def plain(text, names):
    """Slack writes <@U123>, <#C123|events> and <https://x.com|a link>. Show what a person sees."""
    def show(match):
        target, _, label = match.group(1).partition("|")
        if target.startswith("@"):
            return "@" + names.get(target[1:], label or "someone")
        if target.startswith("#"):
            return "#" + (label or "channel")
        if target.startswith("!"):
            return label or "@" + target[1:].split("^")[0]
        return label or target
    text = html.unescape(re.sub(r"<([^<>]+)>", show, text))
    return " ".join(text.split())  # one line each, so nobody can fake a message from someone else


def link_to(home, m):
    """Where a message lives in Slack. `home` looks like https://team.slack.com/."""
    if not re.match(r"https://[\w.-]+\.slack\.com/$", home):
        return None
    link = "{}archives/{}/p{}".format(home, m["channel_id"], m["ts"].replace(".", ""))
    if m.get("thread_ts") and m["thread_ts"] != m["ts"]:
        link += "?thread_ts={}&cid={}".format(m["thread_ts"], m["channel_id"])
    return link


def window(value):
    """SLACK_WINDOW_HOURS as a number. Empty means 24."""
    if not value:
        return HOURS
    if not re.fullmatch(r"[0-9]{1,3}", value) or not 1 <= int(value) <= MAX_HOURS:
        raise SlackFailed("SLACK_WINDOW_HOURS in .env should be a whole number from 1 to {}.".format(MAX_HOURS))
    return int(value)


async def pull(token, hours=HOURS):
    """Return the messages as text that looks like a pasted chat, with a link to each one.

    "missing" lists the public channels Docket can't read because nobody invited it.
    """
    if not token.startswith("xoxb-"):
        raise SlackFailed("SLACK_BOT_TOKEN should be the Bot User OAuth Token, which starts with xoxb-.")
    try:
        return await asyncio.wait_for(read_everything(token, hours), TIMEOUT)
    except asyncio.TimeoutError:
        raise SlackFailed("Slack took longer than {} seconds. Try again.".format(TIMEOUT)) from None


async def read_everything(token, hours):
    oldest = "{:.6f}".format(time.time() - hours * 3600)
    async with httpx.AsyncClient(timeout=TIMEOUT, headers={"Authorization": "Bearer " + token}) as client:
        channels = [c for c in await call_all(client, "users.conversations", "channels",
                                              types="public_channel", exclude_archived="true")
                    if not c.get("is_private")]
        if not channels:
            raise SlackFailed("Docket isn't in any Slack channel yet. Type /invite @Docket in one.")
        messages = []
        for channel in channels:
            messages += await read_channel(client, channel, oldest)
        home = (await call(client, "auth.test")).get("url") or ""
        mine = {c["id"] for c in channels}
        everywhere = await call_all(client, "conversations.list", "channels", types="public_channel", exclude_archived="true")
        missing = sorted(c["name"] for c in everywhere if c["id"] not in mine)

        people = {m["user"] for m in messages if m.get("user")}
        people |= {p for m in messages for p in re.findall(r"<@(\w+)", m["text"])}
        names = {}
        for person in sorted(people):
            user = (await call(client, "users.info", user=person))["user"]
            profile = user.get("profile") or {}
            names[person] = profile.get("display_name") or profile.get("real_name") or user.get("name") or "Someone"

    messages.sort(key=lambda m: float(m["ts"]))
    lines = []
    for m in messages:
        who = names.get(m.get("user")) or m.get("username") or "Someone"
        who = " ".join(re.sub(r"[:：]", " ", who).split()) or "Someone"  # a colon would end the name early
        when = datetime.fromtimestamp(float(m["ts"])).strftime("%a %H:%M")
        lines.append("[#{} {}] {}: {}".format(m["channel"], when, who, plain(m["text"], names)))
    return {"text": "\n".join(lines), "links": [link_to(home, m) for m in messages],
            "channels": [c["name"] for c in channels], "missing": missing, "count": len(lines)}
