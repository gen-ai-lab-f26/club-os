# TEST_LOG.md: baseline, checks, testers, fixes

Log as you go. A check you ran beats a check you planned. Never invent a result, a tester or a quote, and label anything simulated or synthetic.

## 1. Baseline

*The easy option your product has to beat: doing it by hand, or pasting it into a plain AI chat.*

- **Baseline we used:** one plain prompt with the same events and the same chat, asking what changed, what's confirmed and what needs the president's decision, with drafted replies. The exact prompt is in [`tests/checks/run.py`](./tests/checks/run.py).
- **Model or tool:** `deepseek/deepseek-v4.1-flash` through OpenRouter for both sides, with the same settings. The only differences are Docket's instructions, required format and code checks.

## 2. Checks (at least five, one meant to break it)

### Before: first run

Every chat is made up. We ran each check once on 2026-12-03 with `.venv/bin/python tests/checks/run.py`. The pass criteria were written before the run and are in that file. Both sides' full answers are in [`results-1.json`](./tests/checks/results-1.json).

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

**How far to trust it:** one run per check, and the same AI agent wrote the chats, the criteria and Docket. Code scored Docket. The agent read the plain answers and scored them by hand, so a teammate should check those in `results-1.json`. These checks don't measure how long a president takes to read and act on each answer.

### After: second version, and a sixth check

Two changes came out of the first run: a button for decisions the chat may have settled (section 4), and skipping old news. Then we ran everything again, once, on 2026-12-03. Full answers are in [`results-4.json`](./tests/checks/results-4.json).

| # | Check | Baseline, before | Baseline, after | Docket, before | Docket, after | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Venue change | 5 of 5 | 5 of 5 | 5 of 5 | **4 of 5** | Docket folded the food order into the $120 decision, so Food shows Needs you instead of ordered. |
| 2 | Two rooms | 3 of 3 | 3 of 3 | 3 of 3 | 3 of 3 | |
| 3 | Long, messy chat | 8 of 8 | 8 of 8 | 7 of 8 | 7 of 8 | The page now offers "Mark confirmed" for the speaker. It still counts as a miss, because our rule says the speaker must be off the president's list without a click. |
| 4 | Only small talk | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | |
| 5 | Meant to break it | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | |
| | **Total, checks 1 to 5** | **23 of 23** | **23 of 23** | **22 of 23** | **21 of 23** | |
| 6 | Memory across days | not run | 2 of 3 | not run | 2 of 3 | See below. |

**Check 6, memory across days.** We paste [day 1](./tests/checks/6-day-1.txt), then [day 2](./tests/checks/6-day-2.txt). Day 2 changes two things (the flyer is done, a judge dropped out) and repeats old news (the room, the food, 5 teams, the gala). Docket keeps its board from day 1. The plain prompt gets only the day 2 chat and no list of events, like a fresh AI chat. That is a harder job for it, on purpose.

| | Plain prompt | Docket |
| --- | --- | --- |
| Finds both changes | Yes | Yes |
| Old news shown as new | 3 items: room and food, 5 teams, gala | 1 item: gala, suggested as a new event |
| Words to read | 329 | 122 |

Words are the plain answer against Docket's review screen, without buttons or the folded-away Skipped list. Each Chinese character counts as one word. **Whether a president can really tell what changed needs a person.** We only counted what each answer gets right and how long it is. Ask outside testers to find the two changes, and time them.

**One run isn't enough, so we repeated the sorting.** Docket only, with a one-off script. These answers weren't saved.

| Docket version | Runs per check | Long chat: right mixer room | Sample chat: food is ordered | Memory: only the two real changes |
| --- | --- | --- | --- | --- |
| First version | 10 | 10 of 10 | 8 of 10 | 0 of 10 |
| First try at skipping old news (not kept) | 10 | **6 of 10** | 10 of 10 | 10 of 10 |
| Current version | 20 | 20 of 20 | 15 of 20 | 10 of 20 |

The first try looked perfect on memory, but in 4 of 10 runs it left the mixer in the old room and gave the new room to the wrong event. A wrong room is worse than a repeated note, so we dropped it. Its single run is in [`results-3.json`](./tests/checks/results-3.json), where Docket got 21 of 23, plus 3 of 3 on memory. [`results-2.json`](./tests/checks/results-2.json) is the run before any old-news change: 22 of 23, plus 2 of 3 on memory.

**What this shows:** Docket is still not more accurate than a plain prompt on a single chat. On day 2 it was shorter and repeated less old news, but it skips all the old news only about half the time.

### Third version: new events keep their tasks

A president starting with an empty board got poor results (section 6), because a new event could only hold one task, always Not started. Now it can hold several, each with its own status and quote. The AI also only goes to providers that promise to keep no data. We ran all six checks again, once, on 2026-12-03. Full answers are in [`results-5.json`](./tests/checks/results-5.json).

| # | Check | Baseline | Docket | Notes |
| --- | --- | --- | --- | --- |
| 1 | Venue change | 5 of 5 | 5 of 5 | |
| 2 | Two rooms | 3 of 3 | 3 of 3 | |
| 3 | Long, messy chat | 7 of 8 | 7 of 8 | The plain prompt listed a joke about a smelly room. Docket still needs one click for the speaker. |
| 4 | Only small talk | 2 of 2 | 2 of 2 | The plain prompt also asked about Grace's availability, from a message about a family trip. No task changed, so it passes. |
| 5 | Meant to break it | 5 of 5 | 5 of 5 | |
| | **Total, checks 1 to 5** | **22 of 23** | **22 of 23** | $0.0035 and 26.8 s for the plain prompt, $0.0018 and 10.5 s for Docket |
| 6 | Memory across days | 2 of 3 | 2 of 3 | Both found the two changes. Docket repeated the gala, in 134 words. The plain prompt repeated the room, the food and the gala, in 302. |

We scored the plain answers by hand, and we also built Docket, so read a one-point gap as a tie.

**Repeat runs, Docket only, 10 per check.** Every criterion in checks 1 to 5 passed 10 of 10, except the food order (9) and the speaker (0, by design). These answers weren't saved.

| Starting board | Day 1 chat | Long, messy chat |
| --- | --- | --- |
| Empty, first try | Mixer with venue, food and flyer, 10 of 10 | All four events, 7 of 10 |
| Empty, current version | Mixer with venue, food and flyer, 10 of 10 | All four events, 10 of 10 |
| Mixer and case comp added first, current version | Venue, food and flyer filed under the mixer, 10 of 10 | All updates filed under the right event, 10 of 10 |

In the first try, the AI sometimes made up an event ID, and Docket threw the update away. Now it asks the AI to fix that once.

**Skipping old news is still unreliable.** Two sets of 10 runs left out all the old news 10 times, then 1 time, with the same prompt. Each set started from one day 1 board, so how day 1 was worded seems to matter a lot. Don't rely on either number.

## 3. Outside testers (2–3, no coaching)

*People outside your team. Hand it over, stay quiet, and write down what happens.*

| Tester (role, not name) | Date | What they tried | Where they got stuck | What we changed |
| --- | --- | --- | --- | --- |
| | | | | |
| | | | | |
| | | | | |

## 4. One real failure, and the fix

- **What broke:** a speaker who hadn't replied finally said yes, but Docket kept "Speaker" under Needs you with nothing telling the president it might be settled.
- **How we found it:** check 3, the 40-message chat. The plain prompt reported it and Docket's page didn't.
- **What we changed:** when a chat says an open decision is confirmed or done, the decision now says "The chat may have settled this", shows the quote and offers one button, such as **Mark confirmed**. The president still makes the call, and can undo it. If a later chat casts doubt, the offer goes away.
- **How we checked the fix:** we replayed the AI's saved answer from the first run through the page's code. The offer appeared with Ivy's message, the button confirmed the speaker, and Undo brought the decision back. The offer also appeared in every later run of check 3. Nobody has tried it in a browser yet.

## 5. Known limits

*What it still can't do, or does badly. Say it before someone else finds it.*

## 6. Code checks (synthetic)

*All chats are made up. Most tests also use made-up model answers, so they test our code. The two live tests call the real model. None of these count toward the five checks above, because they have no baseline.*

| Date | Command | Result |
| --- | --- | --- |
| 2026-12-03 | `.venv/bin/python -m unittest discover tests -v` | 20 passed, 2 live tests skipped (no OpenRouter key yet) |
| 2026-12-03 | Same command, with a key and `deepseek/deepseek-v4.1-flash` | 22 passed, including 2 live tests |
| 2026-12-03 | Same command, after the event card fix | 22 passed, including 2 live tests |
| 2026-12-03 | Same command, after the settled button and skipping old news | 23 passed, including 2 live tests |
| 2026-12-03 | Same command, after saving the board in the browser and adding Start over | 33 passed, including 3 live tests |
| 2026-12-03 | Same command, after the empty board fix and the first-run step | 40 passed, including 4 live tests |
| 2026-12-04 | Same command, after the Render setup and access code | 44 passed, including 4 live tests |

**Saving the board, 2026-12-03.** The tests in [`tests/test_saving.py`](./tests/test_saving.py) run the page's real code in macOS's JavaScript engine, not in a browser. Each refresh is a new process that starts with only what was saved.

- **Sample board, live model, one run:** we pasted day 1, refreshed, pasted day 2 and refreshed again. Only the flyer and the judges changed on day 2. Day 1's room was still there.
- **Empty board after Start over, live model, one run:** the board saved, but the sorting was poor. Day 1 gave only the gala. Day 2 put the mixer's flyer in an event of its own, and marked a flyer that was already posted as Not started. This is how a tester with their own club would start. **Fixed in the third version,** see section 2.

**Live runs, cost as reported by OpenRouter:**

| Chat | Tokens in | Tokens out | Cost | Time |
| --- | --- | --- | --- | --- |
| Sample chat, live test | 1,463 | 791 | $0.000454 | 2.9 s |
| WeChat-format chat, live test | 1,339 | 119 | $0.000408 | 0.7 s |
| Sample chat, through the running app | 1,463 | 836 | $0.000577 | 4.7 s |
