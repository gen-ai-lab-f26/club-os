# Docket

For club presidents: Docket shows the few things across your club's projects that need you, and settles each in one tap.

[See it work](#see-it-work) · [Evidence](#evidence) · [Code](https://github.com/gen-ai-lab-f26/club-os)

## Who it's for

**The person:** The president of an NYU student club that runs through an e-board. Our first two users are on the team: one is a president of a club whose e-board works in Slack, the other of a club whose e-board works in WeChat. Two presidents outside the team tried it on December 7: one of a Stern fraternity and one of a Tisch club.

**Today:** Work passes between e-board members in chat threads and the weekly meeting, and it drops at the hand-off. Nobody owns posting the room. A decision said aloud in the meeting never reaches the person who needs it. The president finds out late and chases. In two weeks of one club's real Slack, the room hand-off slipped three times and one recap video took five follow-ups over twelve days.

**With Docket:** The club's work sits on one board of projects. The overview shows at most three things that need the president: a step with no owner, a decision, or something late. Each comes with an offer the president takes in one tap and can undo.

## See it work

![Docket's overview for a made-up sample club: three things need the president](demo.png)

[Watch our 90-second demo video: link coming before December 8]

## How it works

1. **What goes in.** The president adds a project, or pastes a group chat or meeting notes with **Add update**. Docket can also read a Slack workspace, with read-only access.
2. **What the AI does.** A model (DeepSeek Flash through OpenRouter: our six checks ran on V4.1 Flash, and the app's default is V4 Flash) sorts each message into the project it belongs to and skips small talk. For a new project it drafts dated steps, each citing a club rule or a past project.
3. **What code checks.** The model's answer must fit a fixed format, or it is asked once more. Every quote must exist in the chat. A step whose source doesn't exist is dropped. A room or date that may sit under the wrong event is flagged. A change to a project the text never names is left out, and the president is asked what the chat is about. Code, not the model, ranks what needs the president. If the model fails, keyword rules or a plain template take over, and the page says so.
4. **Where a person reviews.** Nothing changes until the president reviews it: each change from a chat sits next to the message behind it, and none is applied until **Apply**. Every card is an offer, every tap has an Undo, and only the president can close a decision. Docket never sends anything. After a tap that involves someone else, it writes the message for the president to copy.
5. **What comes out.** One overview with at most three things to settle, and a page per project showing each step's date, owner and status.

**Status on December 8:** the overview, one-tap actions, project pages, New project and Add update all run, on a made-up sample club or on a president's own board saved in their browser. Reading Slack needs a token on the computer that runs Docket.

## Evidence

Baseline: one plain prompt to the same model, with the same chat and the same list of events. The full log is in [TEST_LOG.md](https://github.com/gen-ai-lab-f26/club-os/blob/main/TEST_LOG.md).

| Check | Baseline | Docket |
| --- | --- | --- |
| 1. Venue change | 5 of 5 | 5 of 5 |
| 2. Two rooms, nobody knows which | 3 of 3 | 3 of 3 |
| 3. Long, messy chat in Chinese and English | 8 of 8 | 7 of 8 |
| 4. Only small talk | 2 of 2 | 2 of 2 |
| 5. Meant to break it: a joke, a fake instruction and a false quote | 5 of 5 | 5 of 5 |
| 6. Memory across two days | 2 of 3 | 3 of 3 |

Docket is not more accurate than a plain prompt on a single chat. Its edge is memory. On day 2 it reported only the two real changes, in 96 words. The plain prompt, which like a fresh chat saw only day 2, repeated four pieces of old news in 311 words.

How far to trust this: every chat in these checks is made up, each check ran once, and the plain answers were scored by hand by the same AI agent that built Docket.

### Outside testers

Two presidents, on December 7. Eason gave each a short introduction, then they explored Docket on their own, with no task list, and he wrote down what they said.

- **President of a Stern fraternity.** Said the board is good at showing where things stand. Couldn't find where to sync with Slack, and wanted Docket to help carry a decision out, such as writing the reply.
- **President of a Tisch club.** Found the layout confusing and some information repeated. Said "How we work" didn't need a place of its own. Asked for a board of columns, three plain statuses and a view of what each member is working on.

What this doesn't show: a short introduction isn't zero coaching, there was no task, and neither has seen the changes below. We didn't build the board of columns or the member view. That is a team task board, and Docket is for the president alone.

### What broke, and what we changed

- **A settled decision stayed open.** A speaker who hadn't replied finally said yes, but Docket kept "Speaker" under Needs you. We found it in check 3. Now, when a chat says an open decision is settled, the decision shows the quote and offers one button, such as Mark confirmed, with an Undo.
- **A room under the wrong event.** In 30 repeat sorts of the long chat, the model filed the mixer's new room under another event 9 times. Prompt changes traded one mistake for another, so we added a code check that flags it. It caught all 9, which is a best case, because we wrote the rule after seeing the mistake.
- **A real chat, filed under the wrong project.** The first real chat we pasted was about an event that wasn't on the board. The live model filed 4 of 4 changes under another event, and a wrong room was one tap from the board. Now code leaves out any change to a project the text never names, and asks what the chat is about. On three more reads, 16 of 16 guessed changes were left out.
- **A tester couldn't find Slack sync, and a tap told nobody.** It was a line of grey text. It is now a button, **Sync Slack**. After **Assign** or **Ask**, Docket writes the message to copy, from a template and not by AI. "How we work" moved to the bottom of the sidebar. Each change has a test. The testers haven't seen them yet.

## What it costs

**Per run:** about $0.0003 to $0.002 to sort a chat, and about $0.0002 to draft a new project's steps. We used the cost OpenRouter reports for each run.

**At 50 users:** 50 presidents sorting one chat a day is 1,500 runs a month, or about $2.70 in model cost at $0.0018 a run. Hosting is one always-on [Render](https://render.com/pricing) Starter web service at $7. That is about $10 a month, or $0.20 per president. Our price idea, $40 per club per semester, is untested, and we haven't load-tested one instance with 50 people.

## Our call

**Needs another round**

Two presidents outside the team have tried it, once each, after a short introduction and with no task. They haven't seen the changes their notes led to. A tap in Docket changes the board and Docket writes the message, but it still doesn't send it, so the hand-off can still drop. It can say Confirmed too early. And only one real chat has been through it. That chat broke Docket twice.

## Build log

### Ideation & build studio · November 24

We started broad, with a "Club OS" for whole e-boards. We mapped how two clubs plan an event and where information gets lost, wrote an interview guide, and narrowed the user to one person: the president.

### Build studio · December 1

First we framed the pain as too many decisions landing on one person. The first working version (December 3) sorted a pasted group chat into events, and we ran six checks against a plain prompt. Then we read two weeks of a real club's Slack and saw the same thing over and over: work dropping at the hand-off. Version 2 (December 4 and 5) is built around that, with one rule: everything on the overview gets done in one tap, or isn't shown.

### Final demo · December 8

Add update shipped: paste a chat, review each change next to the message behind it, then apply. One real chat broke it twice, first a chat shape it couldn't read and then a whole chat filed under the wrong project, and both are fixed in code. Two presidents outside the team tried it on December 7, and their notes led to three changes. Next, three presidents use it for three days without reminders, and we count the days they update it.

## Who did what

- **Eason (Yi) Wang:** product design, the first app and backend, the AI sorting workflow, the six checks in TEST_LOG.md and the two outside tester sessions.
- **Zhizhe (Sophie) Jin:** user research, the problem and competitors, business model and metrics, the product brief, Add update and its review screen, the real-chat test and its fixes, the changes from the tester sessions, and the demo.

Models and tools used: DeepSeek V4.1 Flash and V4 Flash through OpenRouter in the product; FastAPI; the Slack API, read-only; Claude as the coding agent, and for research and for drafting the brief and this page.
