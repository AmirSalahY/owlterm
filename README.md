# owlterm

![node](https://img.shields.io/badge/node-%3E%3D18%20%3C23-brightgreen)
![license](https://img.shields.io/badge/license-MIT-blue)

IDE-style dropdown autocomplete in the terminal — the Amazon Q autocomplete
experience, self-hosted — tuned for JS / React Native / iOS / Android tooling.

Type `xcodebuild -scheme` and get your project's **real** schemes. Type `adb -s`
and get your **actually connected** devices. Suggestions are ranked by what you
actually run, in the directory you're in.

![Dropdown with icons and a description panel](docs/img/dropdown-git.png)

Built on a fork of [`microsoft/inshellisense`](https://github.com/microsoft/inshellisense)
(MIT).

---

## Install

**Requirements:** Node `>=18 <23`, git, macOS/Linux/Windows.

```sh
curl -fsSL https://raw.githubusercontent.com/AmirSalahY/owlterm/main/install.sh | bash
```

Then start a session:

```sh
owlterm
```

Type `git ch`, `yarn`, or `xcodebuild -scheme` and the dropdown appears.

To start it automatically in every new terminal — macOS, Linux, WSL; zsh and
bash, including terminals inside VS Code, tmux and other apps:

```sh
npm run shell-init          # every shell you have — or: npm run shell-init zsh
```

The hook goes at the top of `~/.zshrc`, `~/.bashrc`, and the bash login file
when that doesn't already read `~/.bashrc` (macOS's `~/.bash_profile`). It
calls owlterm by absolute path on the Node it was built with, so it starts
before your rc file has set up PATH, nvm or n. If owlterm ever fails to start
you get a normal shell and a one-line reason, never a dead terminal. Run a
single terminal without it with `OWLTERM_OFF=1`.

<details>
<summary>Clone it yourself instead</summary>

```sh
git clone https://github.com/AmirSalahY/owlterm.git && cd owlterm
npm install
npm run setup
```

</details>

**Uninstall:**

```sh
npm run shell-init -- --remove   # take the hook out of your rc files
rm -rf ~/.inshellisense ~/.config/inshellisense ~/.local/bin/owlterm
rm -rf ~/.owlterm        # only if you installed via install.sh
```

---

## 🎹 Keys

| Key | Action |
| --- | --- |
| <kbd>Tab</kbd> | accept the highlighted suggestion |
| <kbd>Enter</kbd> | run the command, ignoring the suggestion menu |
| <kbd>→</kbd> | accept, only with the cursor at end of line |
| <kbd>↑</kbd> / <kbd>↓</kbd> | move the selection |
| <kbd>Esc</kbd> | dismiss for the rest of the line; <kbd>Tab</kbd> reopens |
| <kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>9</kbd> | accept the Nth visible suggestion |
| <kbd>Alt</kbd>+<kbd>i</kbd> | insert the prefix common to every suggestion |
| <kbd>Alt</kbd>+<kbd>Enter</kbd> | accept **and run**, in one keystroke |
| <kbd>Alt</kbd>+<kbd>d</kbd> | show/hide the description panel |
| <kbd>Alt</kbd>+<kbd>l</kbd> / <kbd>Alt</kbd>+<kbd>s</kbd> | show more / fewer suggestions |

Run `owlterm --help` for this table in the terminal.

---

## 🎨 Theming

Rows are tinted by kind — folders, files, subcommands, options and args each
get their own color — and icons come from Codicons, plain Unicode, or emoji,
picked automatically for what your terminal can render. When you type part of
a suggestion, the dropdown underlines the matching text. Set `icons = "codicon"`
if your terminal uses a Nerd Font and you want to choose Codicons explicitly.

Install and update both install [Symbols Nerd Font Mono](https://github.com/ryanoasis/nerd-fonts/tree/v3.4.0/patched-fonts/NerdFontsSymbolsOnly)
for your user account. Setup adds it as a terminal font fallback in existing
VS Code, VS Code Insiders, Cursor, VSCodium, and Windsurf user settings. If your
editor was open during setup, restart it to load the font. In other terminals,
choose a Nerd Font in the terminal's font settings for Codicons. Auto mode uses
Unicode icons when it can't detect Codicon support.

Set `OWLTERM_INSTALL_CODICONS=0` when running the installer, `npm run setup`, or
`owlterm update` to skip font installation and editor configuration.

The dropdown adapts to split panes. Narrow panes show the description inside
the dropdown when space allows, and short panes show fewer suggestions per
page. Arrow keys move through the full list, and Alt+number targets the current
page.

![Folder rows tinted by type](docs/img/dropdown-types.png)

```toml
# ~/.config/inshellisense/rc.toml
[theme]
icons = "auto"        # "auto" | "codicon" | "unicode" | "emoji" | "none"
colorByType = true     # tint each row by what it is
surface = "clear"      # "clear" (glass, shows your terminal's blur) or a hex fill
```

`owlterm doctor` prints the resolved icon/color style with a sample row.

---

## 🧠 Frecency-ranked suggestions

Suggestions are sorted by how often **and** how recently you've run them, with
a 4x boost for hits in your current directory. Configurable:

```toml
sortMethod = "frecency"   # frecency | recency | alphabetical | lastUsed | none
```

---

## 🔗 Parameterized command aliases

Save a whole command line, mark specific words as parameters, and get prompted
for just those values on reuse.

```sh
owlterm alias set change-alias
```

With no command after the alias name, it shows your last 5 commands to pick
from, then walks you through naming parameters:

![Alias-set prompt showing the 5 most recent commands](docs/img/alias-prompt.png)

```sh
# non-interactive form
owlterm alias set change-alias -p 5=first-url -- vercel alias set https://****.vercel.app test.com --scope myteam
eval "$(owlterm alias init)"     # enable the generated shell functions
change-alias https://new.example.app
```

To keep them enabled in every shell, put this in your rc file rather than the
bare `eval` above. `alias init` starts a node process, which costs ~110ms on
every new terminal to print a few lines that only change when you add or remove
an alias — so cache it and rebuild only when the store is newer:

```sh
if [[ -f ~/.inshellisense/managed-aliases.json ]]; then
  _owlterm_aliases=~/.inshellisense/init/aliases.sh
  [[ -s $_owlterm_aliases && $_owlterm_aliases -nt ~/.inshellisense/managed-aliases.json ]] ||
    owlterm alias init zsh > $_owlterm_aliases
  source $_owlterm_aliases
  unset _owlterm_aliases
fi
```

---

## ⌨️ Your shell's own aliases

Aliases and functions you already have are read at session start and completed
like any other command — no config needed. If one doesn't show up, run
`owlterm reinit` to see what each shell actually exposed.

---

## Updates

```sh
owlterm update
```

Interactive sessions print a notice when a newer release is available.

---

For engine internals, spec authoring, and the release process, see
[docs/INTERNALS.md](docs/INTERNALS.md).
