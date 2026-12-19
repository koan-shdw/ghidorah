# Ghidorah

<p align="center"><b>Claude Code, Codex, GPT and DeepSeek in one window.</b> For Windows.</p>
<p align="center">
  <a href="https://github.com/koan-shdw/ghidorah/releases/latest/download/Ghidorah-Windows-Setup.exe">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/buttons/download-windows-dark.svg">
      <img src=".github/buttons/download-windows-light.svg" alt="Download for Windows" height="64">
    </picture>
  </a>
</p>
<p align="center"><a href="https://github.com/koan-shdw/ghidorah/releases">every version</a></p>

## Install

Run the installer and pick a folder. The installer is not signed, so Windows asks once on the first install: More info,
then Run anyway.

After that Ghidorah updates itself: a chip in its title bar says restart to update, and after each update a window says
which version is installed and what's new. Settings › Updates holds app updates, Hermes releases and the check for new
models. Chats, keys and settings stay where they are across updates.

## What it does

- **Every model in one chat.** Claude Code with your own sign-in, Codex and GPT, DeepSeek, Gemini, Grok, Kimi, GLM,
  OpenRouter and more, side by side or picked per message.
- **What it costs.** Settings › Subscriptions lists every connection with what it costs a month, what is left, and
  where the month's tokens went by day, model and app.
- **Real work.** A Workspace panel beside the chat, opened by the switch at the right of its title bar, shows its
  folder and branch, context, plan, changed files, saved outputs, agents and background work, and opens Files,
  Changes, Terminal and Preview; approvals and permission modes (Bypass still asks before Ghidorah's own data and
  your saved keys); checkpoints. The chat's controls sit in one row inside the message box. Under a reply, each step
  a model took is a row in plain words; a step that read a picture shows it small, and a click opens it.
- **Apps.** Your projects sit as app tiles above the chat list, and each chat in the list shows its app's icon. Click
  a tile to open its last chat and see only its chats, double-click it for the app's page (Settings › General ›
  Behavior can make a click open the page), or group the list by app. Right-click menus in the sidebar name what you
  clicked, keep its switches in one row of buttons at the top, and end with Delete, in red.
- **Tools.** MCP servers, Claude Code plugins and skills, repository maps.
- **Look.** Fourteen themes in Settings › General › Appearance: Dark, Light, Black, High contrast and Warm paper, the
  green Terminal and Amber screens (monospace throughout), the all-red Darkroom, Neuromancer, Outrun, Tannhäuser,
  Arctic, Vampire and Ember. Gradient outlines and a gradient background, each its own switch, take the theme's
  colours. Text size and font.
- **Screen control.** A model can work in your apps and Chrome. It asks before each new app and before the whole
  screen, a bar shows while it works, and Esc stops it.
- **Pages.** Ask a model for a page and it opens as a card under the reply, private until you share it. Share pages
  with clients at a private link; their notes come back to the chat.
- **Ask while it works.** Start a message with ?? and a side model answers from the live work, while the main model
  keeps going. A plain message sent meanwhile waits its turn; Send now on it, or Ctrl+Enter, stops the reply and
  sends it, and a Send now switch in the chat's Options menu makes that what Enter does.
- **Side chats.** Side chat (Ctrl+;) opens a new chat with this one's thread as its context. Send to main chat puts a
  summary in the main chat's message box, Keep as chat keeps it, and Discard asks first.
- **Long jobs.** Background work, goals and routines that keep running while you do something else. Agents at work
  show as pills at the top right of the chat, each with its step and a stop square, and one that asks for a
  permission takes Allow once or Deny right there. A message that Claude's usage limit stops waits and is sent again
  by itself when the limit resets, and work the limit stopped, agents included, carries on by itself a minute after
  the reset. A button on a waiting message opens the account's own usage page for limit resets and usage credits,
  and the message goes once either is used. Gemini's limits lift by themselves too: a per-minute limit waits inside
  the reply, and a daily one lifts at Google's refill at midnight Pacific time.
- **Voice and remote.** Dictation and live voice. Dictation is heard by Whisper on this PC, or by Deepgram or
  ElevenLabs on your own key, and bars or a line move in the message box while you talk; Enter or the send arrow
  sends what you said. Replies are read aloud by Kokoro on this PC, or by Zonos 3 Mini on your own Zyphra key. Every
  window shares one line of voices, so replies are read one at a time and none is dropped; the voice gives way while
  you dictate and carries on after. Kokoro says Japanese lines in Japanese, in the voice you picked. A mark in each chat's title bar shows who is speaking and how many are waiting.
- **The Room.** One window for every chat's voice, opened from that mark or from its button under Chats on the left
  rail, and kept above your other windows if you pin it. The chat that has the floor is large, with its reply drawn as
  its chat draws it (points, headings, code) and lit as it is read; its pictures and pages sit under the words and
  grow under the pointer, a page opens large and live with Open in browser, and a link opens with Preview in browser. A long reply scrolls and follows the part being read. A
  chat's last reply stays there, greyed, when nothing is being read, and while a chat works a Thinking pill names the
  step it is on and its newest update line shows under its name, said aloud when nothing else is being read (Read
  updates, beside Read in turn, turns that off). The others are tiles in the order they will be read, each with its app and its chat's title.
  Pressing another chat stops whoever is speaking; a reply left half heard picks up where you left it when you press
  its chat again. One button beside Hold the line skips the reply being read, and plays the chat's last reply when
  none is; talking to a chat skips its reply too. Right-click a chat to keep it in its seat, mute it, move it to
  another seat, swap it for another chat or remove it from the Room. A box under the chat's name shows the model it
  answers with and lets you pick another. Hold the line, Read in turn, a speed button for Kokoro, and hold Talk (or
  Space) to say something to any chat without opening it.
- **From your phone.** Over Telegram every chat has its own thread with a short name. A text typed there goes to that
  chat, the reply shows while it is written with Stop, and approvals are answered there with a code. A thread's icon
  shows its chat working, needing you or held by the limit, and a pinned Home message lists them all. Voice notes,
  photos and files go into the chat, and a message sounds only when work ends or needs you.

## Build from source

Needs Windows 10 or 11 (x64), [Node.js 24](https://nodejs.org), [Git for Windows](https://git-scm.com) and
[uv](https://docs.astral.sh/uv/).

```bash
npm ci
powershell -ExecutionPolicy Bypass -File scripts/prepare-runtime.ps1
npm start
```

`prepare-runtime.ps1` installs Ghidorah's own Python 3.12 with Hermes's locked dependencies into `runtime/` (no system
Python is touched) and stages Hermes from `hermes/`.

`scripts\dev.cmd` runs the source as **Ghidorah Dev**: its own data folder (`%LOCALAPPDATA%\Ghidorah Dev`), keys,
taskbar entry and a DEV tag in the title bar, so it runs beside an installed Ghidorah without touching its chats.

### Checks

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
npm test
```

Desktop tests live in `tests/*.e2e.ts` and run with `node --import tsx tests/<name>.e2e.ts`.

### Release

```bash
npm run release -- "What changed"
npm run release -- --publish
```

The first command bumps the version, writes the notes into `app/whats-new.json`, builds and hardens the installer and
commits it with a tag. Run the release checks on `updates/build/win-unpacked/Ghidorah.exe`, then publish: it pushes
`main` and the tag here and puts the installer on Releases, where installed copies find it. It then puts the version on
the download service behind the shdw.work download button (`www.shdw.work/dl/ghidorah/latest`: GitHub when it's up,
Cloudflare when it isn't) with `shdw-work/scripts/dl-publish.mjs`, and prints the command to rerun if that fails.

## Layout

| Folder | What is in it |
| --- | --- |
| `app/` | Electron main process (`main.ts` and `main/`) and the interface (TypeScript, React) |
| `backend/` | Python host: Hermes, keys in Windows Credential Manager, documents, images |
| `hermes/` | Our fork of Hermes Agent, the engine for every non-Claude model |
| `plugins/` | Hermes plugins Ghidorah installs: permissions and the remote gate |
| `share/` | Cloudflare Worker for shared and preview pages and client notes |
| `scripts/` | Build, runtime staging, installer and release |
| `tests/` | Unit and desktop tests |
| `third-party/` | Bundled third-party files and their licences |

## Licence

MIT, see [LICENSE](LICENSE).

`hermes/` is a fork of [Hermes Agent](https://github.com/NousResearch/hermes-agent) by Nous Research (MIT, see
`hermes/LICENSE`), based on release v2026.9.24 (`f97608f`). It holds only the parts Ghidorah runs, with their tests.
Licences for other bundled work are in `third-party/`. The installer also carries
[agent-browser](https://www.npmjs.com/package/agent-browser) (Apache 2.0) and
[cua-driver](https://github.com/trycua/cua) (MIT) for screen control, each with its licence beside it.
