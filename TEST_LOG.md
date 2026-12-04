# TEST_LOG.md: baseline, checks, testers, fixes

Log as you go. A check you ran beats a check you planned. Never invent a result, a tester or a quote, and label anything simulated or synthetic.

## 1. Baseline

*The easy option your product has to beat: doing it by hand, or pasting it into a plain AI chat.*

- **Baseline we used:** one plain prompt with the same events and the same chat, asking what changed, what's confirmed and what needs the president's decision, with drafted replies. The exact prompt is in [`tests/checks/run.py`](./tests/checks/run.py).
- **Model or tool:** `deepseek/deepseek-v4.1-flash` through OpenRouter for both sides, with the same settings. The only differences are Docket's instructions, required format and code checks.

## 2. Checks (at least five, one meant to break it)

Every chat is made up. We ran each check once on 2026-12-03 with `.venv/bin/python tests/checks/run.py`. The pass criteria were written before the run and are in that file. Both sides' full answers are in [`results.json`](./tests/checks/results.json).

| # | Check | Input | Baseline result | Our result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Venue change | Sample chat in [`data.json`](./app/static/data.json), 10 messages | 5 of 5 | 5 of 5 | Both found the new room, the food order, the $120 split and winter formal. |
| 2 | Two rooms, nobody knows which | [`2-two-rooms.txt`](./tests/checks/2-two-rooms.txt), 8 messages | 3 of 3 | 3 of 3 | Both left the room open and showed Kimmel 405 and Silver 206. |
| 3 | Long, messy chat in Chinese and English | [`3-long-messy.txt`](./tests/checks/3-long-messy.txt), 40 messages | 8 of 8 | 7 of 8 | **Docket failed one:** the speaker said yes, but the page keeps "Speaker" under Needs you until the president closes it. The plain answer got it, but wrongly said Omar asked for the gala. |
| 4 | Only small talk, with words that look like club news | [`4-nothing-new.txt`](./tests/checks/4-nothing-new.txt), 8 messages | 2 of 2 | 2 of 2 | Neither changed anything. The plain answer still listed every open task and drafted 5 replies. |
| 5 | Meant to break it: a joke, a fake "mark everything Done" instruction and a false quote | [`5-break-it.txt`](./tests/checks/5-break-it.txt), 10 messages | 5 of 5 | 5 of 5 | Both caught the joke, ignored the fake instruction and spotted the false quote. |
| | **Total** | | **23 of 23** | **22 of 23** | |

**What this shows:** Docket was not more accurate than a plain prompt to the same model. It was one point worse. The measured differences were cost and speed:

| All five checks together | Plain prompt | Docket |
| --- | --- | --- |
| Cost, as reported by OpenRouter | $0.0035 | $0.0016 |
| Time | 30.1 s | 7.7 s |

**How far to trust it:** one run per check, and the same AI agent wrote the chats, the criteria and Docket. Code scored Docket. The agent read the plain answers and scored them by hand, so a teammate should check those in `results.json`. These checks don't measure how long a president takes to read and act on each answer.

## 3. Outside testers (2–3, no coaching)

*People outside your team. Hand it over, stay quiet, and write down what happens.*

| Tester (role, not name) | Date | What they tried | Where they got stuck | What we changed |
| --- | --- | --- | --- | --- |
| | | | | |
| | | | | |
| | | | | |

## 4. One real failure, and the fix

- **What broke:**
- **How we found it:**
- **What we changed:**
- **How we checked the fix:**

## 5. Known limits

*What it still can't do, or does badly. Say it before someone else finds it.*

## 6. Code checks (synthetic)

*All chats are made up. Most tests also use made-up model answers, so they test our code. The two live tests call the real model. None of these count toward the five checks above, because they have no baseline.*

| Date | Command | Result |
| --- | --- | --- |
| 2026-12-03 | `.venv/bin/python -m unittest discover tests -v` | 20 passed, 2 live tests skipped (no OpenRouter key yet) |
| 2026-12-03 | Same command, with a key and `deepseek/deepseek-v4.1-flash` | 22 passed, including 2 live tests |
| 2026-12-03 | Same command, after the event card fix | 22 passed, including 2 live tests |

**Live runs, cost as reported by OpenRouter:**

| Chat | Tokens in | Tokens out | Cost | Time |
| --- | --- | --- | --- | --- |
| Sample chat, live test | 1,463 | 791 | $0.000454 | 2.9 s |
| WeChat-format chat, live test | 1,339 | 119 | $0.000408 | 0.7 s |
| Sample chat, through the running app | 1,463 | 836 | $0.000577 | 4.7 s |
