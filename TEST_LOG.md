# TEST_LOG.md: baseline, checks, testers, fixes

Log as you go. A check you ran beats a check you planned. Never invent a result, a tester or a quote, and label anything simulated or synthetic.

## 1. Baseline

*The easy option your product has to beat: doing it by hand, or pasting it into a plain AI chat.*

- **Baseline we used:**
- **Model or tool:**

## 2. Checks (at least five, one meant to break it)

| # | Check | Input | Baseline result | Our result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | Meant to break it: | | | | |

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

**Live runs, cost as reported by OpenRouter:**

| Chat | Tokens in | Tokens out | Cost | Time |
| --- | --- | --- | --- | --- |
| Sample chat, live test | 1,463 | 791 | $0.000454 | 2.9 s |
| WeChat-format chat, live test | 1,339 | 119 | $0.000408 | 0.7 s |
| Sample chat, through the running app | 1,463 | 836 | $0.000577 | 4.7 s |
