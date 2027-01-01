# whatamievendoing

A board of your own GitHub PRs and Linear tickets, shown as linked cards in a page on your computer.

It runs on your machine with your own logins. It reads only from GitHub and Linear, and the page is served only to this computer. There is no server to set up and no shared data: each person runs their own copy, and sees only what their own accounts can see.

![The board, with made-up data](docs/board.png)

## Before you start

- **Node 22 or newer.** Check with `node --version`.
- **git**, installed and on your PATH.
- **Linux or macOS.** On Windows, use WSL (Windows Subsystem for Linux) and run everything inside it. On Windows itself the board cannot open the browser, so it prints the address for you to open.
- **A GitHub login** that can read the cellbauhaus organisation's pull requests. Either run `gh auth login` once, or put a token in the `GITHUB_TOKEN` variable. If the organisation uses single sign-on, authorise the login for it in GitHub.
- **Linear** is optional. You need a read-only personal API key from Linear's account settings. Without one, the board shows GitHub only.

## Install and start

```sh
npm install -g github:oxinabox/whatamievendoing
whatamievendoing
```

The first start checks your GitHub login, asks for one thing, saves the answer, and opens the board at `http://127.0.0.1:8787`:

```mermaid
flowchart TD
  accTitle: Install and start: the first start and later starts
  accDescr: The start checks git, then the GitHub login. On a first start in a terminal (no .env saved yet), it checks that the login is a member of the organisation, asks for the Linear key, and saves the answers. Then the board opens. Otherwise, including a first start with no terminal, it goes straight to the board.
  st(["whatamievendoing, no command"]) --> g{"git on your PATH?"}
  g -->|no| s_git(["stops: install git"])
  g -->|yes| t{"GitHub login found?<br/>(GITHUB_TOKEN, or gh auth token)"}
  t -->|no| s_tok(["stops: no GitHub token"])
  t -->|yes| f{"First start, in a terminal?<br/>(no .env saved yet)"}
  f -->|no| board(["board opens at 127.0.0.1:8787"])
  f -->|yes| org{"Is this login a member of cellbauhaus?"}
  org -->|no| s_org(["stops: says how to fix the login"])
  org -->|yes| key{"Linear key"}
  key -->|wrong| key_again["says why, asks again"]
  key_again --> key
  key -->|"Enter: skip, or keep the saved key"| saved(["settings saved"])
  key -->|"right key: checked, kept"| saved
  saved --> board
```

- **Linear key** (optional). Paste the read-only key. It is checked once, and is not shown as you type. Press Enter to skip. The board then shows GitHub only.

The board reads the Linear tickets of every active cycle your key can see, so there is no team to choose.

Later starts ask nothing. To change the key, run `whatamievendoing setup`, which asks the same questions again. Without a terminal, setup stops with an error. A first start with no terminal to ask in asks nothing and saves nothing, so the next start in a terminal asks.

The board refreshes itself every five minutes. The Refresh button at the top left refreshes it now. Press Ctrl+C in the terminal to stop it.

The page is served only to this computer, but there is no password. Anyone else logged in to the same computer can open it while the board runs, and see your tickets and PRs. On a computer you share, stop the board when you step away.

### Options

- `--port <number>` uses another port than 8787.
- `--no-open` leaves the browser alone.
- `-h` or `--help` shows the options. `-v` or `--version` shows the version.

## Where things are saved

Nothing personal is kept in the installed package, which is replaced at each update.

- **Settings** go in `$WHATAMIEVENDOING_HOME`, or `$XDG_CONFIG_HOME/whatamievendoing`, or `~/.config/whatamievendoing`. The folder holds:
  - `config.json`: the label lists below. Optional.
  - `.env`: your Linear key. Only your login can read it: the file is mode 600 and its folder is mode 700.
- **Data** (the git clones the conflict checks use, and saved answers) goes in `$WHATAMIEVENDOING_HOME/data`, or `$XDG_DATA_HOME/whatamievendoing`, or `~/.local/share/whatamievendoing`.

The environment wins over every file.

## Config

`config.json` in your settings folder can hold these keys. You can edit them, then restart the board.

- `hiddenLabels`: Linear labels to leave off every ticket. Names match whole, ignoring capitals and the spaces at the ends.
- `hiddenLabelGroups`: Linear label groups to leave off. Every label in such a group is hidden. If you leave this list out, the Triage group is hidden.

An unknown key, or a value of the wrong type, stops the start with a message that names the file and the key. Pull request labels are not affected.

## Two views

The board has two views, built from the same tickets and PRs.

- **Me** (`http://127.0.0.1:8787/`) groups the board around you: your own tickets and PRs first, then what you could review or pick up.
- **Team** (`http://127.0.0.1:8787/?view=team`) is the same board for anyone, so it does not depend on who is looking. It shows every ticket in the active cycles and every open PR, in five groups: In Progress/TODO, In Review, Sprint backlog, Other CBH PRs and Done. Your own tickets look like anyone's.

Switch with the Me and Team links beside the status pill at the top left. The current view is in bold and underlined. Each view keeps its own card positions, zoom and pan, so switching back finds the board where you left it.

## Ages on the cards

A PR card has a bolt for how long it has been open and how long it has waited for its next turn. A ticket card has one for how long it has been in a cycle and how long it has had its status. The bolt grows with the days and is full at about 12 weeks for the first age and 6 weeks for the second. Hover a card, or use a screen reader, to read both ages in words. The bolts are off until you tick **Age Lightning** beside the Me and Team links. Your choice is remembered in this browser and is the same for both views. The words and tooltips are there either way. A card with no ages has no bolt. A draft PR, a branch, and a ticket that is only a blocker outside the cycle have none. The rules are in [Ages](docs/data-shapes.md#ages).

## Move around

- Drag a card to move it. Drag a cloud (a group, or a subgroup inside one) to move all its cards together.
- Drag the background to pan. Hold Space and drag anywhere to pan, or drag with the middle button.
- The mouse wheel pans. Ctrl and the wheel zoom.
- Arrow keys pan. `+` and `=` zoom in, `-` zooms out, `0` shows everything, and `b` goes back to the last view.
- The `−`, `+`, `All` and `Back` buttons at the top right do the same. Click the minimap to move there.
- The labels at the screen edges name a group that is off screen. Cards alone get no label. Click one to go there.
- Click a link line, or a card's link button (Tab reaches it after the card), to frame both ends of the link at a zoom where the titles are readable. If both ends don't fit at that zoom, the page centres on one end instead, at that zoom. A line click goes to the end that is not fully on screen (to the source, if both are on screen). A card's link button goes to the other card. `b` or the Back button returns to where you were.
- Panning with a trackpad does not work yet (issue #9).

## Status

The pill at the top left says how old the board is. Hover it to see GitHub's and Linear's own ages. Click it (or press Enter or Space on it) to keep them open. Escape, or a second click, closes them, and hovering does not open them again until the pointer has left the status box and come back. When a source fails, the pill turns orange and says which one, and the details show the source's own message. If the server has stopped, the pill says so: start it again in your terminal, and the page catches up by itself. On a window 480 px wide or narrower, the pill moves to the bottom left.

```mermaid
stateDiagram-v2
  direction TB
  accTitle: The status pill's details: closed, open by hover, kept open by a click
  accDescr: The details start closed. Entering the status box opens them, and leaving closes them, unless a click has kept them open. A click or Escape closes them by hand. While the pointer is still on the status box, entering it again does nothing. Once the pointer has left, the next enter opens them again.
  state "Closed" as Closed
  state "Open while hovering" as OpenByHover
  state "Kept open by a click" as KeptOpen
  state "Closed, pointer still on the status box" as ClosedOnBox
  [*] --> Closed
  Closed --> OpenByHover: pointer enters the status box
  OpenByHover --> Closed: pointer leaves the status box
  Closed --> KeptOpen: click
  OpenByHover --> KeptOpen: click
  OpenByHover --> ClosedOnBox: Escape
  KeptOpen --> ClosedOnBox: click or Escape, pointer on the status box
  KeptOpen --> Closed: click or Escape, pointer elsewhere
  ClosedOnBox --> Closed: pointer leaves the status box
  ClosedOnBox --> KeptOpen: click
```

If Linear is not set up, the pill says so, and the board shows GitHub only.

## Update

Run the same install command again:

```sh
npm install -g github:oxinabox/whatamievendoing
```

Your settings and data are kept.

## Remove

```sh
npm uninstall -g whatamievendoing
```

Then delete your settings and data folders, which hold your Linear key and the clones. By default they are `~/.config/whatamievendoing` and `~/.local/share/whatamievendoing`. If you set `WHATAMIEVENDOING_HOME` or the XDG variables, delete those folders instead.

## Working on it

This section is for changing the code. Check out the repository, and use Node 22 or newer:

```sh
npm ci
npm start
```

`npm start` runs the same program as the installed command. Options go after `--`, as in `npm start -- --port 9000`.

In a checkout, a `.env` file in the repository root works as before, and so do `config.json` and `data/` there. They are used when your settings and data folders have none of their own. A `.env` holds `LINEAR_API_KEY=your-read-only-key`. `.env` is in `.gitignore`. Never commit the key, and never paste it into an issue.

Test and lint:

```sh
npm test
npm run lint
```
