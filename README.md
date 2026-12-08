# Docket

> **One line:** For club presidents: Docket shows the few things across your club's projects that need you, and settles each in one tap.

- **Team:** Zhizhe (Sophie) Jin, Eason (Yi) Wang
- **Product Page:** https://gen-ai-lab-f26.github.io/club-os/
- **Live app or demo:** [Link, if you have one]

## Start here

1. **Turn on your Product Page:** Settings → Pages → Deploy from a branch → main → /docs → Save. About a minute later it's live at the address above.
2. **Add your teammates:** Settings → Collaborators and teams → Add people, with the Write role.
3. **Start [`INTENT.md`](./INTENT.md) during Week 5 (November 24):** who it's for, their workflow today, and your riskiest assumption.
4. **Build the smallest version that runs on a real case,** and start testing it early.
5. **Log your checks and testers in [`TEST_LOG.md`](./TEST_LOG.md) as you go,** not the night before.
6. **Keep your Product Page current** in [`docs/index.md`](./docs/index.md). It's plain text: replace everything in [brackets].

## Make your commits count

Everyone on the team commits to this repo on at least two different days every week. It's part of your own grade. Git only knows a commit is yours if it knows who you are, so run this once in your cube or on your laptop, with your own name and the email on your GitHub account:

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

If GitHub keeps your email private, use the noreply address it shows under Settings → Emails. Commits you make on GitHub's website count automatically.

## The easiest way to edit

You don't need to install anything. On GitHub, open a file, press the pencil to edit it, then press **Commit changes**. Your Product Page updates about a minute later.

To add your screenshot, open the `docs` folder, choose **Add file → Upload files**, and upload a picture named `demo.png`. It replaces the placeholder.

## Let your agent help

Clone this repo into your cube or onto your laptop, start your agent (Pi, Claude Code or Codex) inside the folder, and try:

- "Read INTENT.md and TEST_LOG.md, then fill in docs/index.md. Don't make anything up: leave a [bracket] wherever we don't have the answer yet."
- "Show me what changed, write a short commit message that says why, then commit and push."

## What's in this repo

| File | What it's for | Hand in? |
| --- | --- | --- |
| [`docs/index.md`](./docs/index.md) | Your public Product Page: pitch, demo, evidence | Its link |
| [`INTENT.md`](./INTENT.md) | Your one-page product brief | Yes |
| [`TEST_LOG.md`](./TEST_LOG.md) | Baseline, five checks, testers, fixes | Yes |
| [`AGENTS.md`](./AGENTS.md) | The rules your agent reads first | |
| [`.env.example`](./.env.example) | Where API keys go. Your real `.env` stays off GitHub. | |

The [Final Project brief](https://www.icerynk.com/c/fa26-tech-ub-41-7w2-001/content/final-project-ai-product-and-demo) in Icerynk has the rubric and the submission box.

## Working from your cube or laptop

```bash
git clone https://github.com/gen-ai-lab-f26/<your-repo>.git
cd <your-repo>
```

Pull before you start (`git pull`), commit when something works, and push when you're done (`git push`). Pushing from your cube asks for your GitHub username and a password: use a personal access token (GitHub → Settings → Developer settings → Personal access tokens), never your GitHub password. Treat the token like a password and keep it out of the repo.

## Running it

**Set up once.** You need Python 3.9 or newer.

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Then open `.env` and fill in `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (for example `deepseek/deepseek-v4-flash`).

**Run the app:**

```bash
.venv/bin/python app.py
```

Open http://127.0.0.1:8000. Press Ctrl+C to stop. Only your own computer can reach it.

**Put it online (Render):** build with `pip install -r requirements.txt` and start with `python app.py`. Set `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` and `ACCESS_CODE` (12 characters or more) in Render's Environment page, never in the repo. The app won't start online without an access code. Testers type it the first time they sort a chat.

**Slack (optional, read-only):** put a Slack bot token in `.env` as `SLACK_BOT_TOKEN` and refresh the page. When the page opens, Docket reads the last 24 hours (or `SLACK_WINDOW_HOURS` in `.env`, up to 168) from the public channels the bot was invited to, if it hasn't in the last hour. New messages wait behind **Review N new** in the top bar, and nothing changes until you review and apply them. Tap **Sync Slack** there to read again at any time. The time of the last read is next to it. Without a token, the button says **Connect Slack** and explains these steps. Messages you have reviewed don't come back. Each sort costs a fraction of a cent. The review screen says which public channels it can't read. Type `/invite @Docket` in a channel to add it. It needs only `channels:read`, `channels:history` and `users:read`, so it can't post. It misses new replies to threads that started before that window, and it's switched off on Render. For a test workspace, run `.venv/bin/python tests/slack_sample/make_csv.py` and import the file it writes.

**Run the tests:** `.venv/bin/python -m unittest discover tests -v`. The live tests only run if there's a key, and cost a little.

Good to know:

- **No key, an error or a timeout:** Docket uses simple keyword rules instead, and the review screen says so. They only understand chats like the sample.
- **Privacy:** pasted chats go to OpenRouter, which is told to use only providers that promise to keep no data and not train on it. Testers may paste real chats only if their group is okay with it. Never commit a real chat, because this repo is public.
- **Cost:** every run adds a line to `logs/runs.jsonl` with the model, tokens and the cost OpenRouter reports. It never holds chat text and stays off GitHub.
- **Wrong rooms:** the AI sometimes files a room under the wrong event. `misfiled.py` flags a room, venue or date that may belong to another event, so look for "Check:" on the review screen. It never moves anything itself.
- **Questions:** after a sort, Docket may ask up to three questions, when an answer would change the board. Fixed rules in `app/static/js/questions.js` pick them. Your answers, and anything you add as a **Quick note**, show as the source, like "You, Fri 9:02".
- **Saving:** the board and the pasted chats are saved in the browser you use, on that computer only. **Start over** in the sidebar deletes them. `127.0.0.1:8000` and `localhost:8000` count as two different boards, so always use the same one.
- **Sample data:** `app/static/data.json`. A new browser starts with an empty board and asks for this week's events. **Try the sample club** on that screen loads the sample.
