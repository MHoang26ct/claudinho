# Claudinho for macOS

Your Claude Code, now with more life. A desktop app that talks to the real **Claude Code** (through the official agent SDK) and draws the conversation over living ASCII wallpapers, with Clawd by your side: 15 animated themes with music and sounds, 278 animations from the ASCII Magic library, and your own videos, images and GIFs.

This is a macOS port, in English, of [Claudinho](https://github.com/Lu1sR0/claudinho) by [Luis Roberto](https://luisrobertoportifolio.com), who designed and wrote the original app. Original site (in Portuguese): [meuclaudinho.com.br](https://meuclaudinho.com.br).

## Install

There is no published release of this port yet, so you build it from source. You need [Node.js](https://nodejs.org) and git.

1. Install [Claude Code](https://code.claude.com/docs/en/setup) and sign in with your account. Claudinho does not carry its own copy: it uses the one on your Mac, found in the usual folders, on the PATH, or through your login shell.
2. Build the app:

   ```bash
   git clone -b mac https://github.com/MHoang26ct/claudinho.git
   cd claudinho
   npm install
   npm run dist
   ```

3. Open the `.dmg` for your Mac in `dist/` (`arm64` for Apple silicon, `x64` for Intel) and drag Claudinho to Applications.

**If macOS blocks the app**: it is not signed with an Apple Developer ID, so a copy that was downloaded or sent to you is blocked the first time. Try to open it once, then go to **System Settings > Privacy & Security** and click **Open Anyway**.

**Signing in**: by default Claudinho uses Claude Code's own login (your plan). In Customize > General > Account you can use an **Anthropic API key** instead (billed by usage); the key is stored encrypted by the system.

## Develop

```bash
npm install
npm start          # opens the app
npm run dist       # builds the .dmg and .zip for arm64 and x64 in dist/
```

## How to use

### Conversations

- **Project folder** (sidebar): the folder Claude Code works in (`~/Projects` at first).
- **List**: "All" shows the Claude Code conversations of every project (from the terminal, the Code tab of the Claude app and other windows), each with its project name; "This folder" shows only the current one. The list syncs by itself, and ⟳ forces it. Opening a conversation from another project takes the window to its folder. Conversations from claude.ai chat do not appear: they live on Anthropic's servers, with no official access.
- **Organize**: pin, duplicate, export as Markdown, rename, delete, colour, or drag into groups (⋯ menu). Search (⌘ K) also looks inside the messages.
- **Open in Claude** (⋯ menu, or `/desktop`): the Claude app only lists conversations it knows, so one started here shows up there after this. It needs Claude Code signed in with a Claude account.
- **Several windows**: open a conversation in another window (⋯ menu) or a new window with ⇧ ⌘ N; each one has its own conversation. Closing every window keeps the app running in the Dock.
- **Message navigator**: a column of dots on the left of a conversation, one per message you sent. Hover to preview, click to jump, arrow keys to move. It hides itself when the window is too narrow for it.

### Messages

- **Model, permissions and effort**: each menu explains its options. With permissions on "Ask", every tool that needs approval appears as a card with Allow, Always this session and Deny. Models come from your own Claude Code, so new ones show up by themselves; older ones are under More models. Effort sets how much Claude thinks, from Default to Max, and Ultracode lets it split a big task among many agents, for that conversation only.
- **Attachments**: use the paperclip, drag files into the window or paste images (⌘ V). Images go to Claude; it opens other files by their path. Large pasted texts become an attachment you can open and edit.
- **Commands**: type `/` for the app's commands and Claude Code's (skills, `/compact`, `/review`…). Arrows choose, Tab completes, Enter runs. `/new` starts a conversation; `/resume`, `/diff`, `/rewind`, `/branch`, `/export`, `/plan` and `/copy` do here what they do in the terminal. `!command` asks Claude to run something in the terminal.
- **Side chat**: `/btw` (or ⌘ ;) opens a tab to ask about the conversation, even while Claude works. Claude can't use tools there, and nothing is added to the conversation.
- **Answers**: copy, read aloud, or **branch from here** (a new conversation from that answer; the original stays as it was). Long answers come folded, with an index of their headings.
- **Claude's questions** become a form with the options. New conversations get an automatic title.

### While Claude works

- **Queue**: what you send waits and goes out when Claude finishes. Its task list stays above the message field, and the meter next to the button shows how much of the context is used.
- **Activity**: reasoning appears in a collapsible block, edits appear as a diff, and the wallpaper reacts.
- **Undo**: hover over one of your messages and click the arrow to return the files Claude changed from there on to what they were, with a preview first.
- **Details** (⇧ ⌘ J): the column on the right. It shows where Claude is working, how full the context is, the connectors, the files this conversation changed and what differs from the last commit. Background tasks and Claude's last plan appear when there are any. **Memory** opens the instruction files Claude Code loads, to edit them. `/memory` and `/status` open it too.
- **Side panel** (⌥ ⌘ B): tabs on the right, like a browser's, in the place of the details. The + button opens them, and closing the panel keeps them as they are. Drag its left edge to resize it, or expand it over the conversation; it steps back when Claude asks for something. The next time the app opens, the same tabs come back.
- **Changes** (⇧ ⌘ D, `/diff`): what differs from the last commit, with the branch's pull request and its checks if you use the GitHub CLI (`gh`), or what Claude edited in this conversation. Click a file to see its diff, click a line to comment, and send the comments to Claude.
- **Background tasks** (`/tasks`): the agents and commands still running, what each one was asked and its output, with Stop.
- **Files** (⇧ ⌘ F): browse the project or find a file by name, and open each one in a tab of its own. Text can be edited; Markdown, CSV and SVG switch between Preview and Edit. Word, Excel, PowerPoint, PDF, pictures (HEIC and TIFF too), sound and video can be viewed. It keeps your draft, shows the new version when Claude changes the file, and never leaves the project folder.
  - Office files are shown in a simplified view made by macOS, without charts, and up to 4,096 rows for each sheet. **Open** opens the real thing in its own app.
- **Terminal** (⌘ J or ⌃ `): your own shells in the project folder. Closing the tab keeps them running; closing the app's window ends them. ⌘ W ends the shell in use. **Add to message** puts the selection, or what is on screen, in your message.
- **Browser** (⇧ ⌘ P): a page beside the conversation, for the app you are building or any site. Attach a picture of the page or the errors in its console. It has a profile of its own, apart from your browser, and pages can't use the camera, microphone, location or notifications.
- **Claude in the Browser**: Claude can open a page there, read it, click, type, take a picture and check the console, to try what it builds. Your mouse and cursor stay yours, so you can keep typing meanwhile. Pages on this Mac (`localhost`) are free to use; any other site asks you first, once until you close the app. In Plan mode it only looks. It can't hover, drag, choose or download files, or see inside embedded pages.
- **Music player**: a small window over the wallpaper. Drag it by the title, resize it by the corner, pin it to keep it in the same place.
- **Notifications**: with the window in the background, you are told when Claude finishes or needs approval. When the plan limit is hit, the app can continue by itself once it resets.
- **Usage** (button at the top): Clawd works out at the gym, gets tired as the 5-hour session fills up and sleeps at the limit, with the time it resets. Also shows the week and the usage per model.

### Wallpapers

- **Themes**: ask Claude (*"put Honu Lagoon on the chat"*), type `/theme`, `/theme fireplace` or `/theme default`, or use the Themes button.
- **Library**: 278 animations from [ASCII Magic](https://www.ascii-magic.com/ascii) (MIT) in 9 categories, with search. `/background cat` opens the search; Claude can also find and apply one (*"put on a rain background"*).
- **Mine**: make an animation in [ASCII Motion](https://www.ascii-motion.com), export it as JSON and import it (the button, `/import`, or drag the file onto the tab). `.asciimtn` sessions without layers work too.
- **Radial menu**: right-click the wallpaper.
- **Sound**: the button at the top (off at first).

### Customize

In the sidebar, or `/customize`:

- **General**: send with Enter or ⌘ Enter, performance (Automatic, Maximum or Light), reasoning, automatic title, Clawd, cursor, reactive wallpaper, notifications and the account.
- **Background**: your images, GIFs and videos as wallpaper, with fit, darken, blur and video sound.
- **Colours**: ready-made palettes, accent, text and glass colours, glass opacity and blur, light or dark glass. **Liquid Glass** bends the wallpaper at the edges of the window's parts; the message box, the messages, the sidebar and the others each have their own style, refraction and tint.
- **Fonts**: interface and code fonts (from the internet or your own files), text size and conversation width.
- **Sounds**: your own sound for sending, finishing, approval requests, errors, clicks on the wallpaper and opening the app.
- **Music**: your songs, in order or shuffled, instead of the theme music or along with it.
- **Icon and name**: the icon and name the app shows.

"Restore everything" goes back to the defaults. Settings and the files you add are kept in `~/Library/Application Support/Claudinho`.

### Clawd

Claude Code's mascot follows what Claude is doing from beside the message field: it thinks, types, calls you and jumps at the end. On the home screen it follows the mouse with its eyes, waves, and sleeps if you stay still. Click it and it jumps and talks; **pick it up** and it swings from the mouse, falls when you let go and walks back to its place. From time to time it comments on the project, shares trivia and app tips, and brings news (one quick web search a day). You can turn this off in Customize > General.

### Keys

| Keys | Action |
| --- | --- |
| ⌘ N | New conversation |
| ⇧ ⌘ N | New window |
| ⌘ K | Search |
| ⌘ B | Show or hide the sidebar |
| ⌥ ⌘ B | Show or hide the side panel |
| ⇧ ⌘ J | Show or hide the details |
| ⌘ J or ⌃ ` | Terminal, and back to the conversation |
| ⇧ ⌘ F | Files |
| ⇧ ⌘ D | Changes |
| ⇧ ⌘ P | Browser |
| ⌘ ; | Side chat |
| ⌘ W | Close the shell or tab in use, or else the window |
| ⌥ ↑ / ↓ | Move between your messages |
| ⌘ / | All the shortcuts |
| ⇧ ⌘ Space | Bring Claudinho up from anywhere; press again to hide it |

## Structure

- `src/main.js`: the window and the bridge to Claude Code (`query()` from `@anthropic-ai/claude-agent-sdk`), permissions and the theme tools Claude can call.
- `src/preload.cjs`: the calls the window can make.
- `src/claude-web.js`: the Browser as tools Claude can call, and which sites it may use; `pagina-claude.js` is what runs inside the page.
- `src/arquivos.js` and `src/ver-arquivo.js`: the project's files, and turning Office documents and rare pictures into something the window can show, with what macOS brings.
- `src/renderer/`: the interface (`index.html`, `app.css`, `app.js`) and the wallpaper engine (`wallpapers/`).
- `src/renderer/wallpapers/arte.mjs`: plays the ASCII Magic pieces and imported animations; `magia-indice.js` is generated by `node tools/indice-magia.mjs`.
- `src/renderer/personalizar.js`: the Customize panel; `vidro.js` draws the glass of each part of the window.
- `src/renderer/extras.js`, `clawd-arte.js`, `clawd.js`, `interface.js`, `os.js`: reasoning, diffs, undo, questions, limits, Clawd, the music player and the radial menu. `guias.js` is the side panel; `mudancas.js`, `arquivos.js` (with `ver.js`, how each kind of file looks), `terminal.js`, `web.js`, `btw.js`, `tarefas.js` and `uso.js` are its tabs, and `painel.js` the details.
- `src/renderer/simulador.js`: opens the interface in an ordinary browser with made-up answers, to work on the visuals without Claude Code.
- `docs/pesquisa-melhorias.md`: the original author's research on what users ask for (in Portuguese).

The code keeps the original's Portuguese names, so changes are easy to compare with it.

## Tests

- `node tools/teste-sdk.mjs`: one short question through the SDK, to check the login and streaming (uses a little of your plan).
- `VIVO_LOG=1 VIVO_TESTE="message" npm start`: sends the message on start and logs the events in the terminal (`VIVO_ANEXO=file` attaches a file).
- `VIVO_JS="expression" VIVO_FOTO=screen.png npm start`: runs code in the window, prints the result and saves a picture of it. `VIVO_TAMANHO=1280x820` sets the window size and `VIVO_METRICAS=1` prints the CPU use.
- `VIVO_MOTION=file.json`: imports an ASCII Motion animation on start.
- `VIVO_PASTA=folder`: the project folder for the run. With `VIVO_PASTA` or `VIVO_JS` the app uses a profile of its own (`~/Library/Application Support/Claudinho-teste`, or the name in `VIVO_PERFIL`), so tests leave your settings alone and run with the app open.

## Licence and credits

MIT (see `LICENSE`). Claudinho was created by [Luis Roberto](https://luisrobertoportifolio.com) ([original repository](https://github.com/Lu1sR0/claudinho)); this repository is a macOS port of his work. The library animations come from the [ascii-magic-art](https://www.ascii-magic.com/ascii) package (MIT). The Claude Agent SDK belongs to Anthropic and follows its terms.

Claudinho is an independent fan project. It is not affiliated with or endorsed by Anthropic. Claude, Claude Code and Clawd are trademarks of Anthropic.
