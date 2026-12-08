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

Words are the plain answer against Docket's review screen, without buttons or the folded-away Skipped list. Each Chinese character counts as one word. **Whether a president can really tell what changed needs a person.** We only counted what each answer gets right and how long it is. Ask outside testers to find the two changes, and time them. The two sessions on 2026-12-07 had no task and no timing, so this is still open.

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

### Fourth version: deadlines, dates and real options

The prompt changed to keep time limits, find event dates, offer real options instead of Approve or Decline, and return both sides of a conflict. We ran all six checks again, once, on 2026-12-04. Full answers are in [`results-6.json`](./tests/checks/results-6.json).

| # | Check | Baseline | Docket | Notes |
| --- | --- | --- | --- | --- |
| 1 | Venue change | 5 of 5 | 5 of 5 | |
| 2 | Two rooms | 3 of 3 | 3 of 3 | |
| 3 | Long, messy chat | 8 of 8 | 7 of 8 | Docket still needs one click for the speaker. |
| 4 | Only small talk | 2 of 2 | 2 of 2 | The plain prompt listed three personal plans, but changed no task. |
| 5 | Meant to break it | 5 of 5 | 5 of 5 | |
| | **Total, checks 1 to 5** | **23 of 23** | **22 of 23** | $0.0036 and 25.5 s for the plain prompt, $0.0029 and 17.1 s for Docket |
| 6 | Memory across days | 2 of 3 | 3 of 3 | Both found the two changes. Docket repeated no old news, in 96 words. The plain prompt repeated the room, the food, the 5 teams and the gala, in 311. |

The AI agent that built Docket scored the plain answers by hand. A teammate should check them.

**The single run hides a possible step back.** We repeated checks 1 and 3, Docket only, 30 times per version. These answers weren't saved.

| Version | $120 split raised | Food is ordered | Long chat: right mixer room |
| --- | --- | --- | --- |
| Third version | 30 of 30 | 29 of 30 | 28 of 30 |
| First new prompt (not kept) | **22 of 30** | 30 of 30 | 28 of 30 |
| First fix (not kept) | 30 of 30 | **10 of 30** | 30 of 30 |
| Current version | 30 of 30 | 30 of 30 | **22 of 30** |

In the two misses we looked at, on the first new prompt, Docket gave the new room to the GM and left the mixer in the old one. We stopped after two fixes. Not fixed in the prompt. The review screen now flags it, see below.

**Memory, 10 different day 1 boards:** Docket found both changes 10 of 10 times, and showed only those two 10 of 10 times. Earlier sets of runs varied a lot, so don't rely on this number alone.

### Wrong-room check

Instead of a third prompt change, code now flags a room, venue or date that may be under the wrong event ([`misfiled.py`](./misfiled.py)). We sorted the long chat 30 more times with the same prompt on 2026-12-04, Docket only. These answers weren't saved.

| Long chat, 30 sorts | Result |
| --- | --- |
| Mixer's new room filed under the mixer | 21 |
| Mixer's new room filed under the GM | 9 |
| Wrong rooms flagged when the quote names another event or day | **0 of 9** |
| Wrong rooms flagged when we also check which event the chat ties a room to | **9 of 9** |

The first rule alone catches nothing here, because the quote only says that Kimmel 405's projector broke and they moved to 808. An earlier message says the mixer is in 405, and the second rule uses that. **The second rule was written after we had seen this mistake, so 9 of 9 is a best case.** A chat that never ties a room to an event won't be flagged.

There were no false flags in the 21 right long-chat sorts, or in 50 other sorts (10 each of the sample chat, the two-room chat, the 36 Slack messages from the sample board and from an empty one, and the long chat from an empty board). One of those 50 fell back to keyword rules.

## 3. Outside testers (2–3, no coaching)

*People outside your team. Hand it over, stay quiet, and write down what happens.*

| Tester (role, not name) | Date | What they tried | Where they got stuck | What we changed |
| --- | --- | --- | --- | --- |
| President of a Stern fraternity | 2026-12-07 | Explored Docket freely after a short introduction. No task list | Couldn't find where to sync with Slack. Said the board is good at showing where things stand, and wanted it to help carry a decision out, such as writing the reply | Slack is now a labelled button. After Assign or Ask, Docket shows the message to copy |
| President of a Tisch club | 2026-12-07 | Explored Docket freely after a short introduction. No task list | Found the layout confusing and some information repeated. Said "How we work" doesn't need a place of its own. Expected three plain statuses, a board of columns, a timeline that runs sideways and a view of what each member is working on | "How we work" moved to the bottom of the sidebar. The rest we didn't build, and say why below |

**How the sessions ran.** Eason sat with each president. He gave a short introduction, then each one used Docket themselves with no task list, and he wrote down what they said. The notes are in their words, tidied, and nothing is added. Two limits. The introduction means neither of them started cold, so this isn't a no-coaching test in the strict sense. And with no task, we can't say whether either could finish one.

**What they asked for that we didn't build, and why.**

- **A board of columns, and tracking each member's current job.** That is a team task board. The person taking notes summed the list up as a Slack bot plus Notion, and those tools exist. Docket is for the president alone: the few things that need them, each settled in a tap.
- **A layout like Slack, and a timeline that runs sideways.** Both are redesigns we couldn't build and put in front of a tester again before the demo.
- **Three statuses: untouched, in progress, finished.** Docket keeps Not started, Asked, Confirmed and Done. "Asked, no answer yet" is the state Docket exists to show, and three statuses would hide it.
- **Repeated information.** The note doesn't say which. Moving "How we work" takes one repeat out of the sidebar, because each project already shows the rules its steps cite. The rest is open.

## 4. One real failure, and the fix

- **What broke:** a speaker who hadn't replied finally said yes, but Docket kept "Speaker" under Needs you with nothing telling the president it might be settled.
- **How we found it:** check 3, the 40-message chat. The plain prompt reported it and Docket's page didn't.
- **What we changed:** when a chat says an open decision is confirmed or done, the decision now says "The chat may have settled this", shows the quote and offers one button, such as **Mark confirmed**. The president still makes the call, and can undo it. If a later chat casts doubt, the offer goes away.
- **How we checked the fix:** we replayed the AI's saved answer from the first run through the page's code. The offer appeared with Ivy's message, the button confirmed the speaker, and Undo brought the decision back. The offer also appeared in every later run of check 3. Nobody has tried it in a browser yet.

**A second one, from a real chat (2026-12-06).**

- **What broke:** the first real chat we tried was read as 243 anonymous lines. It is 81 WeChat messages between one of our own clubs' event lead and operations lead about booking a room, copied from a phone. That copy puts the name on one line, the date and time on the next, and the message under it. Docket only knew the shape with the name and time on one line, so every name and every date became a "message" of its own, and no message had a sender.
- **How we found it:** by pasting the real chat. Every made-up chat in our tests was in a shape we had written ourselves. The real chat stays out of this repo.
- **What we changed:** `parse_chat` in `app.py` now reads the name / date / message shape, and the page recognises it as a chat. Without that, Add update would have sent all 243 lines as the president's own note.
- **How we checked the fix:** the same real chat now reads as 81 messages, all 81 with a sender and a time, from 2 people, Nov 26 to Dec 4. Three tests in [`tests/test_add_update.py`](./tests/test_add_update.py) check the shape with a made-up chat, and the older WeChat test still passes. The next entry is what happened when the live model sorted it.

**A third one, from the same real chat and the live model (2026-12-07).**

- **What broke:** Docket filed a whole chat under a project it had nothing to do with. The chat is about a conference that wasn't on the board. The model put every change under the sample board's "Meet the E-board", marked that event's room Confirmed with the conference's room, and didn't suggest a new project. No check fired, because the wrong-project check only fires when a message names another project on the board. One tap on Apply would have put a wrong room on the board.
- **How we found it:** the first time the live model ran through Add update, on a president's own laptop. In the run we read in full, 4 of 4 changes were filed this way. With the conference added as a project first, the same chat gave 2 changes, both in the right project.
- **What we changed:** code now checks the one thing it can check: whether anything in the text names the project. A change to a project the text never names is left out, with the reason, until the president puts it back. The review then asks whether this is about something that isn't on the board yet. The president names it, Docket reads the same text again with that project in the list, and what it finds goes on the board as a new project when they apply.
- **How we checked the fix:** the same chat, three more first reads with the live model: 16 of 16 guessed changes were left out, in runs of 6, 7 and 3. Read again with a name, the last run built the project with 4 steps (the room, the AV request, the stage and chairs, the food), each with a message behind it, and left out the 2 guesses that came back. On the made-up chat that fits the sample board nothing was flagged: 6 of 6 and 7 of 7 changes kept in two live runs. Five tests in [`tests/test_add_update.py`](./tests/test_add_update.py) cover it with made-up chats.
- **What the fix itself got wrong on the way:** its first try kept 1 of 5 guesses, because a change the server had already flagged for another reason skipped the new check. And the model sometimes filed the named project two ways at once, so its steps arrived twice (8, not 4). Both are fixed and tested.

**A fourth, from the outside testers (2026-12-07).**

- **What broke:** the fraternity president couldn't find where to sync with Slack. It was a line of small grey text in the top bar, "Slack read 9:02" or "Slack not connected", that didn't look like something to tap. She also said the board showed her where things stood and then left the next step to her. That is the first risk in [`INTENT.md`](./INTENT.md): a tap changes the board and nobody else hears about it. The Tisch club president said "How we work" was in the way among the projects.
- **How we found it:** the two testers' notes in section 3.
- **What we changed:** three small things, all in the page.
  1. The Slack line is now a button, **Sync Slack**, with "Last read 9:02" next to it. Without a token it says **Connect Slack** and opens a short explanation: Docket only reads, where the token goes, that the online copy has Slack switched off, and a button to Add update instead. This departs from the spec's "quiet line", because a quiet line is what the tester missed.
  2. After **Assign** or **Ask [name]**, Docket shows the message to copy, such as: *Hi Priya, can you own "Room posted publicly" for Meet the E-board? It is due Wed, Dec 9. Tell me if that doesn't work for you.* It is written from a template with what's on the board, not by AI, so it costs nothing and can only say what the board says. Docket still doesn't send it. Undo takes the message away with the change.
  3. "How we work" moved to the bottom of the sidebar, small, next to Settings. The tester suggested a tiny icon. We kept the words, because a first-time president can't know what an icon means.
- **How we checked the fix:** 4 new tests and 4 changed ones in [`tests/test_saving.py`](./tests/test_saving.py). 7 of the 8 fail on the old code. We also opened the page from `app.py` (with the same Starlette stand-in as the tests) in headless Chrome at 1280px and 390px wide, with a made-up Slack read, and looked at each change. That caught a mistake of ours: on a phone the new button made the top bar 2px wider than the screen. The top bar now wraps, and nothing scrolls sideways.
- **What we haven't checked:** neither tester has seen the changed version. We don't know that a president sends the message after copying it.

## 5. Known limits

*What it still can't do, or does badly. Say it before someone else finds it.*

- **It can't see pictures.** A copied chat only says a picture was there. In the real chat above, 8 of 81 messages were pictures, and one of them was the email that confirmed the room. The review now says how many pictures it couldn't read and asks the president to add anything that matters as a line of their own. It doesn't read them.
- **Nothing is sent.** After a decision that came from a chat, Docket shows a drafted reply to copy. After Assign or Ask, it shows a message written from a template. The president still has to paste and send both. "Sounds good" only writes down what Docket would do, and the lines under "What I'm doing" are plans, not actions.
- **It can call something confirmed too early.** In the real chat the last word on the room is a question nobody answered. Docket still wrote Confirmed, with Dec 6 in some runs and Saturday in others.
- **The same chat doesn't sort the same way twice.** Six first reads of the real chat gave 3 to 7 changes. With the conference already on the board, one read missed the AV request that other reads found.
- **The name check only knows the words in a project's name.** If a chat calls "Meet the E-board" the GM, a correct change is left out and costs a tap to put back. We chose that over a wrong board.
- **Only Slack remembers what was reviewed.** Paste the same chat twice and the review offers the same changes twice. Nothing changes until Apply, so the cost is a second look, not a wrong board.
- **Meeting notes are read like any other text.** The spec's flag for "decided in the meeting, never shared in Slack" isn't built.
- **A new project found in a chat waits behind the one already suggested.** The overview shows one suggestion at a time.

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
| 2026-12-04 | Same command, after the Slack button | 55 passed, including 5 live tests |
| 2026-12-04 | Same command, after dates, deadlines, questions and the quick note | First run 73 of 74. One live test failed because the AI took over 30 seconds, and Docket used its keyword rules. Second run 74 of 74. |
| 2026-12-04 | Same command, after the fix for a second Slack pull | 75 passed, including 6 live tests |
| 2026-12-04 | Same command, after automatic Slack, the wrong-room check and the cleaner screens | 91 passed, including 6 live tests |
| 2026-12-04 | Same tests, after adding `SLACK_WINDOW_HOURS`, with some live tests turned off | 93 run: 89 passed, 4 live tests skipped |
| 2026-12-04 | Same command, after v2 slices 1–2 (new overview and project page) | 104 run: 77 passed, including 2 live tests. 27 skipped on purpose, see below |
| 2026-12-05 | Same command, after v2 slice 3 (New project and `/api/breakdown`) | 125 run: 98 passed, including 3 live tests. The same 27 skipped on purpose |
| 2026-12-06 | Same tests, after v2 slice 4 (Add update). Run in a Linux sandbox that has no FastAPI and no macOS: Starlette stood in for FastAPI, and Node for the JavaScript engine | 145 run: 115 passed. 30 skipped: the same 27, and the 3 live tests, because the sandbox has no key. **Not yet run on a Mac with the real ones** |
| 2026-12-07 | Same tests and the same stand-ins, after the name check and "Read it again" | 150 run: 120 passed. The same 30 skipped. **Still not run on a Mac with the real ones** |
| 2026-12-07 | Same tests and the same stand-ins, after the Slack button, the message to copy and moving "How we work" | 154 run: 124 passed. The same 30 skipped. **Still not run on a Mac with the real ones** |

**v2 slices 1–2, 2026-12-04.** The overview and project page from `SPEC_V2.md`, with the made-up sample club in [`seed.json`](./app/static/seed.json). The 19 page tests in [`tests/test_saving.py`](./tests/test_saving.py) run the page's real code in macOS's JavaScript engine. Every model answer in them is made up, and none of them call the model.

- **Overview:** the cards came out in the order the code ranks them (No owner, Decision, Late), with the spotted project on top. When we made a fourth problem, the headline said 4 and only 3 cards showed. No card mentions how many times someone was asked.
- **One tap:** assigning an owner, deciding, "Talk it over", "Sounds good", adding or waving off a spotted project and answering the question each changed the board, survived a refresh and could be undone.
- **Project page:** the highlighted step, the red No owner chip, "Missed" with "Attendance only" for the Engage step, "Done" for finished steps, and the rules each event's steps cite.
- **Slack:** the top bar shows the real time of the last read, at most once an hour unless tapped. It says "read", not "synced", because nothing is sorted into projects until slice 4. A Slack error changed nothing.
- **Skipped on purpose:** 27 tests in `test_questions.py`, `test_misfiled.py` and `test_slack.py` that drive the v1 paste panel and Slack button. Two of them are live tests. They come back with Add update in slice 4. The backend tests in those files still ran.
- **Screenshots:** we compared headless Chrome screenshots with the mocks by eye. No person has tried v2 yet.

**v2 slice 4, Add update, 2026-12-06.** The one box and the review from `SPEC_V2.md`. It reuses `POST /api/sort` unchanged, apart from the new chat shape in section 4. The 17 page tests in [`tests/test_add_update.py`](./tests/test_add_update.py) run the page's real code against the real `/api/sort`, with a made-up answer in place of the model's. The live model first ran through these screens a day later (the next note).

- **Nothing changes until Apply:** the review showed 6 changes for a made-up 10-message chat, each with its project, the step in bold, a before and after line such as "Tentative → Confirmed", and the message it came from. 3 messages of small talk were marked skipped. Closing the review saved nothing. Apply changed the steps, kept the words behind each new status, and Undo put everything back. One change left out stayed out.
- **Unsure becomes a question:** two rooms for the interviews showed as "Two answers" with a tap for each and "Not sure yet". Untouched, the step went to Asked and said which two. It never picked one.
- **A decision from a chat:** a $240 catering quote became a Decision card with three options and "By Mon", from the deadline the server read out of "by Monday noon". Deciding showed the drafted reply with **Copy reply**. No request left the page.
- **Wrong project:** when the made-up model filed a kickoff room under the GM, the server's check showed in the review, and "Move it there" put it on the kickoff's room step.
- **A typed line is the president's own:** text with no names or times is sent as lines from "You", which the sorter is told to trust. A pasted chat is sent as it is.
- **Slack goes through the same review:** a read never changes the board. The top bar offers "Review 10 new", the review names the channel Docket can't read, and after Apply only messages it hasn't shown before come back.
- **In a browser:** headless Chrome, driven step by step against the real `app.py` with the same made-up model answer and a made-up Slack read: the box, the review, the picked answer, the new Decision card, the copied reply (read back from the clipboard) and Undo. No errors in the console. Compared with the rest of v2 by eye. **No person has tried it yet.**

**Add update with the live model, 2026-12-07.** On one of our laptops, with `deepseek/deepseek-v4-flash`. One of us pasted the real chat by hand once. Every other run was the coding agent driving a browser on that laptop. The numbers are from that laptop's run log: 12 sorts and 1 breakdown, $0.010 in all. **Nobody outside the team has tried it yet.**

- **Cost and time:** a sort cost $0.0004 to $0.0021 and took 4 to 23 seconds. 4 of the 12 needed the second request, because the first answer didn't fit the format.
- **The made-up chat that fits the sample board, twice:** 6 and 7 changes, all kept, none flagged. The first run found what we had written by hand as the expected answer: the room confirmed, the post still asked, the judges confirmed, a decision on the $240 food quote with three options and "By Mon", two answers for the interview room, and Winter formal as a new project. Apply said "Updated 6 things." Deciding gave the drafted reply "Yes, go ahead with $240."
- **The real chat:** section 4 has what broke and the fix, and section 5 what is still wrong.

**v2 slice 3, New project, 2026-12-05.** `POST /api/breakdown` and the modal from `design/mocks/new-project.html`. The 10 tests in [`tests/test_breakdown.py`](./tests/test_breakdown.py) check the server, and 11 in [`tests/test_new_project.py`](./tests/test_new_project.py) check the modal through the page's real code. All but one use made-up model answers.

- **Every step cites a real source:** a step citing a rule or past project that isn't on the board is dropped, the model gets one more try with the reason, and the modal says how many were left out. If fewer than 2 good steps are left, or there's no key, or the model fails, a plain template for that kind of project takes over and says so. The project's text stays out of the run log.
- **Live, one project five times** ("Holiday social", Dec 21, the sample club's 5 rules and 3 past projects): 5 of 5 answers came from the model, with 4 to 6 steps each, and **none was dropped**. Every step cited a real rule or past project. Cost $0.00021 to $0.00025 and 0.8 to 2.2 seconds per run, as reported by OpenRouter. Four runs were through the running app, one was the live test.
- **A real source isn't always a fitting one (adversarial note):** in 4 of the 5 runs, the model cited the case comp rule "judges and participants get photos and the recap within a week" for a holiday social, and dated that step Dec 28, a week after the event. We didn't see the fifth run's steps. The code only checks that a source exists, not that it fits. The president can delete the step in one tap, and every step shows its source, so this is visible, not hidden.
- **Screenshots:** headless Chrome, driven step by step: the form, the thinking box, the steps with their tags, then the new project in the sidebar and a new No owner card on the overview. Compared with the mock by eye. No person has tried it yet.

**Saving the board, 2026-12-03.** The tests in [`tests/test_saving.py`](./tests/test_saving.py) run the page's real code in macOS's JavaScript engine, not in a browser. Each refresh is a new process that starts with only what was saved.

- **Sample board, live model, one run:** we pasted day 1, refreshed, pasted day 2 and refreshed again. Only the flyer and the judges changed on day 2. Day 1's room was still there.
- **Empty board after Start over, live model, one run:** the board saved, but the sorting was poor. Day 1 gave only the gala. Day 2 put the mixer's flyer in an event of its own, and marked a flyer that was already posted as Not started. This is how a tester with their own club would start. **Fixed in the third version,** see section 2.

**Slack button, 2026-12-04.** Tested against a made-up Slack in [`tests/test_slack.py`](./tests/test_slack.py), and against a real test workspace with the made-up messages. The real pull read 17 messages, all from #events, because Docket wasn't invited to #outreach or #marketing. The review screen now says which channels it can't read. The tests check that it only calls Slack's six read methods, and that the token stays out of logs and answers.

**Longer Slack window, 2026-12-04.** With `SLACK_WINDOW_HOURS=168`, the running app read all 36 made-up messages from the test workspace, with no duplicates. We only read them and didn't sort them.

We also sorted the 36 made-up messages in [`messages.txt`](./tests/slack_sample/messages.txt) 10 times with the real model, starting from the sample board. These answers weren't saved.

- **10 of 10:** mixer room confirmed, food ordered, flyer done, GM speaker confirmed, judges no longer all confirmed, recap video confirmed, the $150 photographer raised as a decision, winter formal raised as a new event, and both interview rooms shown as a conflict.
- **9 of 10:** 6 teams for the case comp.
- **1 of 10:** the message that KMC only holds the $180 room until noon Wednesday. The other 9 times Docket skipped it as old news, so **the president would miss a deadline.** Fixed, see below.
- **Average:** $0.0015 and 6.8 seconds per sort.

**After the deadline guard, 2026-12-04.** The same 36 messages, 10 times from the sample board and 10 times from an empty one. These answers weren't saved.

- **The KMC line came through 20 of 20 times**, as a decision due Wednesday at 12pm. Docket now keeps a message that mentions a time limit, even if the board already has the task.
- **Dates, empty board:** the GM got Thu, Dec 10 and the mixer got Fri, Dec 4, 10 of 10 times each. The chat doesn't say when the case comp, the interviews or the formal are, so those stayed without a date.
- **A new flaw:** from the sample board, the photographer became an event of its own in 3 of 10 runs, instead of a case comp task.
- **Average:** $0.0018 and 8.3 seconds per sort.

**Questions and quick note, 2026-12-04.** Tested in [`tests/test_questions.py`](./tests/test_questions.py). After a pull of the 36 messages onto an empty board, Docket asked which interview room is right, then for the case comp and interview dates. It didn't ask for the GM date, because the chat says "Thursday's GM".

- **What broke:** after the president chose "Tisch 201", pulling the same messages again put the conflict back, 3 of 3 times. Now old messages can't overrule the president, but new ones can. After the fix, the answer stayed 8 of 8 times with the same messages.
- **Still true:** nobody has tried the questions in a browser yet.

**Phone width, 2026-12-04.** We opened 16 views in headless Chrome at 390px wide with made-up data: first run, decisions, events, the status menu, paste, quick note, review, Skipped, a chat and Start over. None scrolled sideways. This wasn't on a real phone.

**The review screen changed after the six checks,** so the word count in check 6 is from the old layout. We didn't rerun the six checks, because the prompt is the same.

**Live runs, cost as reported by OpenRouter:**

| Chat | Tokens in | Tokens out | Cost | Time |
| --- | --- | --- | --- | --- |
| Sample chat, live test | 1,463 | 791 | $0.000454 | 2.9 s |
| WeChat-format chat, live test | 1,339 | 119 | $0.000408 | 0.7 s |
| Sample chat, through the running app | 1,463 | 836 | $0.000577 | 4.7 s |
