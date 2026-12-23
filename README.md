<p align="center"><img src="build/icon.png" width="128" alt="LearnLock"></p>

<h1 align="center">LearnLock</h1>

<p align="center"><b>English</b> · <a href="README.ar.md">العربية</a></p>

A daily, focused learning session with an AI tutor, for macOS, Windows and Linux.

Each day you get one topic from your roadmap: a short **lesson**, an optional hands-on **practice** exercise, a quick **quiz**, and a tutor you can ask questions at any time. While the session runs, LearnLock takes over the screen so you actually focus. You choose how strict that is.

- **Start whenever it suits you.** Each learning day has a window, for example 09:00–18:00. Start today's session any time inside it. If you haven't started by the deadline, it starts automatically.
- **Pause and extend.** Pause the session, which releases the screen, up to a per-session budget. Add time (+10 min) when you need it.
- **Time's up? You choose.** When the timer ends, a popup asks you to either **extend** or **save your answers and continue tomorrow**. If you don't answer, your answers are saved automatically. Answers, practice code and chat are also saved as you go.
- **Configurable everything.** Session length, lesson length, number and type of quiz questions (multiple choice, true/false, short answer, code), pass mark, extension and pause limits, learning days, and lock strength.
- **Your AI, your choice.** Claude Code CLI (Claude subscription), Anthropic API, OpenAI API, Google Gemini, or any OpenAI-compatible server (OpenRouter, Groq, Together, DeepSeek, Mistral, Ollama, LM Studio…).
- **Your roadmap.** Use the built-in *Senior Backend / Team Lead* track, let the AI **build a roadmap from your goals**, or **upload your own** roadmap (Markdown/text is split into daily sessions by the AI; JSON is used as-is). You can review and edit it before saving.

## Install

Download the latest build for your OS from **[Releases](../../releases)**:

| OS | File | Notes |
|---|---|---|
| macOS (Apple Silicon / Intel) | `LearnLock-x.y.z-arm64.dmg` / `LearnLock-x.y.z.dmg` | The app is not code-signed yet. On first launch, **right-click the app → Open → Open**. If macOS still says it's damaged, run `xattr -cr /Applications/LearnLock.app`. |
| Windows 10/11 | `LearnLock-Setup-x.y.z.exe` | SmartScreen may warn about an unknown publisher: **More info → Run anyway**. |
| Ubuntu / Debian | `learnlock_x.y.z_amd64.deb` | `sudo apt install ./learnlock_x.y.z_amd64.deb` |
| Other Linux | `LearnLock-x.y.z.AppImage` | `chmod +x LearnLock-*.AppImage && ./LearnLock-*.AppImage` |

On first launch, a short setup wizard walks you through 5 steps. Every setting has an ⓘ hint, and anything optional is folded away:

1. **About you**: your goal (the only required field), plus role and the lesson language: English, Arabic with English terms, Arabic, or your own instruction.
2. **AI**: pick a provider. **Test & continue** checks the connection before moving on.
3. **Roadmap**: pick the built-in track, generate one from your goals, or upload your own. The button at the bottom says what it will use, for example *Use my AI roadmap (42 sessions)*, and asks you to confirm.
4. **Your routine**: learning days, the start window and deadline, session length, and a quiz style (Quick, Balanced or Thorough). Exact limits are under *Advanced*.
5. **Finish**: set the master code, the emergency way out of a session without passing the quiz. Every use is logged.

**Language:** the app works in **English** and **Arabic**, with a right-to-left layout in Arabic. Switch with **English | العربية** in the top corner or under Settings. It starts in Arabic if you choose an Arabic lesson language.

**Mixed Arabic/English lessons:** each paragraph gets its direction from its content, so an Arabic sentence that starts with an English term still reads right to left, and code stays left to right. If a paragraph still looks wrong, the **⇄** button on the session screen switches between automatic, right-to-left and left-to-right.

**Learn at your own pace:** on the dashboard's **Roadmap** tab every session has a **Start** button, so you can learn ahead or jump to a specific topic. A session you pass is marked done and skipped on its scheduled day.

**Lessons and quizzes:** lessons start from the basics in simple words and build up level by level. Pick the quiz difficulty (**Easy**, **Medium** or **Hard**) in Settings. Written answers only need one or two lines. The weekly practice day is optional: choose *No practice day* to follow the roadmap in order.

LearnLock then lives in the menu bar (macOS, the padlock icon) or the system tray (Windows/Linux). Click it to start today's session, open the dashboard, or change settings.

## AI providers

| Provider | What you need |
|---|---|
| Claude Code CLI | Install [Claude Code](https://claude.com/claude-code) and run `claude` once to log in. It uses your Claude subscription. Model: leave empty, or `sonnet` / `opus`. |
| Anthropic API | An API key from console.anthropic.com. Default model: `claude-opus-5-5`; any Claude model ID works. |
| OpenAI API | An API key from platform.openai.com. Set the model you want to use. |
| Google Gemini | An API key from aistudio.google.com. Default model: `gemini-2.5-pro`. |
| OpenAI-compatible | A base URL plus a model, and a key if the server needs one. Examples: `https://openrouter.ai/api/v1`, `https://api.groq.com/openai/v1`, Ollama `http://localhost:11434/v1`. |

API keys are encrypted with your OS keychain (Electron `safeStorage`) and never stored in plain text. On Linux, this needs a keyring: GNOME Keyring or KWallet. You can also provide keys with the `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY` environment variables.

## Roadmap format (JSON upload)

```json
{
  "title": "Frontend senior track",
  "context": "React + TypeScript. Prefer examples from an e-commerce app.",
  "phases": [{ "phase": 1, "name": "React internals" }],
  "sessions": [
    { "id": "S001", "phase": 1, "title": "Reconciliation & keys", "objectives": ["how diffing works", "why keys matter"], "type": "learn" },
    { "id": "S002", "phase": 1, "title": "Practice: memoization", "objectives": ["fix a slow list"], "type": "practice", "practiceKind": "js" }
  ]
}
```

- `type` is one of `learn | practice | mock | review`.
- `practiceKind` is one of `php | sql | js | python | design | verbal`.
- **Export JSON** (Roadmap tab) saves your current roadmap, so you can share it with your team.

Practice code runs locally:

- **SQL** runs on a bundled SQLite.
- **JavaScript** runs on the app's built-in Node.
- **PHP** and **Python** use the interpreters installed on your machine.
- **Design** and **verbal** exercises are reviewed by the tutor.

## Lock strength and OS notes

- **Strict** (default on macOS and Windows): a full-screen kiosk window on every display. Common app-switching shortcuts are blocked and focus is pulled back.
- **Soft** (default on Linux): a full-screen, always-on-top window only.
- Nothing is truly unescapable without device management: power button, another user account, Task Manager or a TTY all still work. The goal is a strong nudge, not a jail.
- **macOS Focus (optional):** create the Shortcuts **LearnLock Focus On** / **LearnLock Focus Off** (*Set Focus → Learning On / Off*) to silence notifications on all your Apple devices during a session.
- **Start at login** is set from Settings → System. It works in the installed app.

## Data

Settings, progress, saved answers and generated lessons are stored per user:

| OS | Location |
|---|---|
| macOS | `~/Library/Application Support/LearnLock` |
| Windows | `%APPDATA%\LearnLock` |
| Linux | `~/.config/LearnLock` |

**Upgrading from v1 (the `~/LearnLock` checkout with a LaunchAgent):**

1. Run `scripts/remove-legacy-agent.sh` to stop the old agent.
2. Install v2. Your progress, settings, master code, profile and cached lessons are imported automatically on first start.

## Development

```bash
npm install
npm run dev          # windowed (no kiosk), opens the dashboard
npm run test-now     # 3-minute test session (not recorded)
npm test             # unit tests (timer, scheduler, roadmap format, runners, AI JSON parsing)
npm run validate     # checks the bundled roadmap
npm run dist         # build installers for the current OS into dist/
```

Useful environment variables:

- `LEARNLOCK_DATA=<dir>`: a separate data folder.
- `LEARNLOCK_NOKIOSK=1`: windowed lock.
- `LEARNLOCK_FAKE_AI=1`: canned AI responses, no network.

To rebuild the bundled roadmap after editing `curriculum/build.js`, run `node curriculum/build.js && npm run validate`.

## Releasing

Push a version tag and GitHub Actions builds macOS, Windows and Linux installers, then attaches them to a GitHub Release:

```bash
npm version 2.0.1          # bumps package.json and creates the tag
git push --follow-tags
```

The workflow is `.github/workflows/release.yml`. `ci.yml` runs the tests on all three OSes for pull requests.
