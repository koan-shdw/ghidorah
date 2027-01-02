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
  OpenRouter and more, side by side or picked per message. Each chat answers with its own model, the one lit in its
  model row, until you press another, and a message never waits for a model to be picked. A picker (Jev and others)
  can choose for you: it is off until you switch it on, with its chip at the start of the model row or in Settings ›
  Connections › Decision engine.
- **What it costs.** Settings › Subscriptions lists every connection with what it costs a month, what is left, and
  where the month's tokens went by day, model and app.
- **Real work.** A Workspace panel beside the chat, opened by the switch at the right of its title bar. Its first
  page shows as cards what the chat has used (a ring for each account limit and each model's context), its folder,
  branch and permission mode, the agents at work, the changed files, the plan, saved outputs and background work. A
  rail down its edge opens Agents, Changes, Files, Terminal and Preview by name. Approvals and permission modes
  (Bypass still asks before Ghidorah's own data and your saved keys); checkpoints. The chat's controls sit in one row
  inside the message box. Under a reply, each step a model took is a row in plain words; a step that read a picture
  shows it small, and a click opens it.
- **Agents.** Click an agent and it opens in the Workspace panel: its model, how long it has worked, its brief, each
  step it took (a step opens to what it returned), the files it wrote and its result. One that needs a permission
  asks in a strip at the top of the panel and in its own foot, where See it shows what it wants to do. The Agents
  page puts every agent of the chat on one time line. An agent can also have its own window.
- **Panes.** Chats, models working at once and Workspace tools sit side by side. Each pane has one bar: drag it to
  split or stack panes, or use Move this pane in its menu. Panes stacked in one place show as tabs.
- **Apps.** Your projects sit as app tiles above the chat list, and each chat in the list shows its app's icon. Click
  a tile to open its last chat and see only its chats, double-click it for the app's page (Settings › General ›
  Behavior can make a click open the page), or group the list by app. A chat's header shows its app's icon before
  its name. Right-click a tile and choose Open in › New window for the app in a window of its own: its chats listed
  beside the one you are in, and at the top its icon with what is working, what needs you, its to-dos and its updates.
  Open in also opens the app's folder in Explorer or a terminal. Right-click menus in the sidebar name what you
  clicked, keep its switches in one row of buttons at the top, and end with Delete, in red.
- **Memory.** Each app has one memory that all its chats read and write, and a second memory holds what is known
  about you and goes to every chat. Setup asks three questions about you, and each answer becomes one line of it.
  Settings › Memory lists every line, yours and each app's, to add, change or remove.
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
  sends it, and a Send now switch in the chat's Options menu makes that what Enter does. While you type during a
  reply, small text in the corner of the message box says what Enter does. Nothing the box shows moves the chat:
  notes sit in that corner, and files, errors and side answers sit above the box. When the newest link or the newest
  picture or page of the last few replies has scrolled out of view, it sits above the box too, the link on the left
  and the picture or page on the right: a click opens it, and its cross puts it away.
- **Side chats.** Side chat (Ctrl+;) opens a new chat with this one's thread as its context. Send to main chat puts a
  summary in the main chat's message box, Keep as chat keeps it, and Discard asks first.
- **Long jobs.** Background work, goals and routines that keep running while you do something else. Agents at work
  show as pills at the top right of the chat, each with its model, its step and a stop square, and one that asks for a
  permission takes Allow once or Deny right there; while the Workspace panel is open they fold to one line. A message that Claude's usage limit stops waits and is sent again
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
  rail. Every chat at work or stopped on you is there, then the ones something last happened in, eight in all, each a
  card on one wall, and an older chat with a reply waiting gets a card too. The wall sorts itself: chats stopped on you
  first, then the one speaking, hands up, those at work and the rest. A card has its app and its chat's title top left and one sentence
  of what it last said, set large in the middle when it is short. A chat puts its hand up when its reply is done,
  whichever window shows it: blue
  for news, amber with a question mark when it is stopped until you answer, and then its card holds the answers (Allow once or Deny,
  Approve plan or Keep planning, a question's choices). Hands speak by themselves in turn, those stopped on you
  first, with a short pause between speakers. A working card shows its newest update line, its agents and what you
  asked it. An old card is dimmed and comes back to full strength under the pointer, and every web address in the
  Room is a link you can click. The pictures and pages of a chat's last reply float as a tilted stack off its card's
  corner, with a count when there is more than one: click it to see one large and live, with Approve, Ask for
  changes, Talk about it, Next and Open in browser under it. Approve tells the chat, and the approved one leaves the
  stack. Click a card to turn to it: it reads what it has, or the line is held so you can talk to it. Double-click
  to open the chat beside the wall, with its reply drawn as its chat draws it (points, headings, code) and lit as it
  is read; its pictures and pages float as one stack at the lower right, the other chats carry theirs small on
  their cards, and a link opens with Preview in browser. A long reply scrolls and follows the part being read,
  and a box under the chat's name shows the model it answers with and lets you pick another. Table or Esc goes back
  to the wall. Pressing another chat stops whoever is speaking; a reply left half heard picks up where you left it.
  The chat that is lit is the one you talk to, and the Talk bar says only that: Talk to it, tap or hold. Tap to talk
  and tap again to send, or hold, talk and let go to send; Space and Ctrl+D do the same, and Esc throws your words
  away. Stop keeps them on the bar unsent: talk again to add to them, press another chat and they are for that one,
  then Send or Discard. The bar draws your voice while it listens, and a right-click on it picks the
  microphone and the language. Drag a card between two
  others to move its seat, which it then holds while the others sort round it, or onto another card so that chat reads
  the dragged one with what you say next. Right-click
  a card to keep it in its seat, mute it, move it, swap it for another chat or remove it from the Room; a chat swapped
  out or removed is back the moment a message is sent in it, from any window, or from Bring back in the menu at the
  top right. Closing a handover takes the old chat out the same way. Hold the line and one Skip or Play button sit at the
  foot, with a speed button for Kokoro; Hands speak by themselves, Working chats say their updates and Keep on top
  are in the menu at the top right.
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
