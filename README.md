<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/banner-dark.svg">
  <img src="docs/img/banner-light.svg" width="100%" alt="owlterm: autocomplete for your terminal. A paper owl sits on a prompt where someone is typing git ch.">
</picture>

owlterm shows a dropdown of suggestions while you type a command, the way an editor does. It knows the options for hundreds of tools, and for JavaScript, React Native, iOS and Android work it also looks things up in your project: your branches, your `package.json` scripts, your Xcode schemes, your connected devices.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/demo-still.png">
  <img src="docs/img/demo.gif" width="100%" alt="Recording of owlterm. git checkout lists the repo's branches, yarn lists the package.json scripts, and xcodebuild -scheme lists the project's schemes. Each one is picked with the arrow keys and Tab.">
</picture>

## Install

You need git and Node 18 to 22, on macOS, Linux or WSL.

```sh
curl -fsSL https://raw.githubusercontent.com/AmirSalahY/owlterm/main/install.sh | bash
```

Start a session, then type `git ch`:

```sh
owlterm
```

<details>
<summary>Start it in every new terminal</summary>

From the owlterm folder (`~/.owlterm` if you used the installer):

```sh
npm run shell-init          # every shell you have
npm run shell-init zsh      # or just one
```

This adds a hook to the top of `~/.zshrc` and `~/.bashrc`, and to your bash login file if that doesn't already read `~/.bashrc`. It works in VS Code and tmux too.

If owlterm ever fails to start, you get a normal shell and a one-line reason. To open one terminal without it, set `OWLTERM_OFF=1`.

</details>

<details>
<summary>Install from a clone</summary>

```sh
git clone https://github.com/AmirSalahY/owlterm.git && cd owlterm
npm install
npm run setup
```

</details>

<details>
<summary>Update or uninstall</summary>

```sh
owlterm update
```

owlterm tells you when a new release is out. To remove it, run this from the owlterm folder:

```sh
npm run shell-init -- --remove   # take the hook out of your shell files
rm -rf ~/.inshellisense ~/.config/inshellisense ~/.local/bin/owlterm
rm -rf ~/.owlterm                # only if you used the installer
```

</details>

## What it looks up

| You type | You get |
| --- | --- |
| `git checkout` | your branches, including fetched remote ones |
| `yarn` | the scripts in your `package.json` |
| `xcodebuild -scheme` | the schemes in your Xcode project |
| `xcodebuild -destination` | your simulators by name, booted ones first |
| `adb -s` | the Android devices connected right now |
| `php artisan` | your Laravel app's own commands |

Your shell's own aliases and functions are completed too. If one is missing, `owlterm reinit` shows what each shell exposed.

Suggestions are ordered by how often and how recently you ran them, and what you ran in the current folder counts four times as much.

Xcode can take a few seconds to list schemes the first time. owlterm remembers the answer for two minutes.

## Keys

| Key | Action |
| --- | --- |
| <kbd>Tab</kbd> or <kbd>→</kbd> | accept the suggestion (<kbd>→</kbd> only at the end of the line) |
| <kbd>↑</kbd> <kbd>↓</kbd> | move through the list |
| <kbd>Enter</kbd> | run what you typed, ignoring the list |
| <kbd>Alt</kbd>+<kbd>Enter</kbd> | accept and run |
| <kbd>Esc</kbd> | hide the list for this line; <kbd>Tab</kbd> brings it back |

<details>
<summary>More keys</summary>

| Key | Action |
| --- | --- |
| <kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>9</kbd> | accept that row |
| <kbd>Alt</kbd>+<kbd>i</kbd> | insert the part every suggestion shares |
| <kbd>Alt</kbd>+<kbd>d</kbd> | show or hide the description |
| <kbd>Alt</kbd>+<kbd>l</kbd> / <kbd>Alt</kbd>+<kbd>s</kbd> | show more or fewer rows |

`owlterm --help` prints these in the terminal.

</details>

## Managed aliases

Save a long command and mark the parts that change. Here the fourth word becomes a parameter called `url`:

```sh
owlterm alias set go-live -p 4=url -- vercel alias set my-app.vercel.app shop.example.com
eval "$(owlterm alias init)"

go-live my-app-2.vercel.app
# runs: vercel alias set my-app-2.vercel.app shop.example.com
```

Run `owlterm alias set go-live` on its own to pick from your recent commands instead.

<details>
<summary>Keep them in every shell</summary>

`alias init` starts Node, which adds about 110 ms to every new terminal. Put this in your rc file instead of the `eval`, and it only runs again when an alias changes. For bash, change `zsh` to `bash`.

```sh
if [[ -f ~/.inshellisense/managed-aliases.json ]]; then
  _owlterm_aliases=~/.inshellisense/init/aliases.sh
  [[ -s $_owlterm_aliases && $_owlterm_aliases -nt ~/.inshellisense/managed-aliases.json ]] ||
    owlterm alias init zsh > $_owlterm_aliases
  source $_owlterm_aliases
  unset _owlterm_aliases
fi
```

</details>

## Make it yours

<img src="docs/img/folders.png" width="640" alt="cd p lists five folders in pale blue. The letter p is underlined in each one, and the selected row is highlighted.">

Rows are coloured by type, and the letters you typed are underlined. Settings live in `~/.config/inshellisense/rc.toml`. Keep `sortMethod` above the first `[section]`.

```toml
sortMethod = "frecency"   # frecency | recency | lastUsed | alphabetical | none

[theme]
icons = "auto"            # auto | fontawesome | codicon | unicode | emoji | none
colorByType = true
surface = "clear"         # or a hex colour, to fill the background
```

<details>
<summary>If the icons show up as boxes</summary>

Your terminal needs a Nerd Font. Setup installs [Symbols Nerd Font Mono](https://github.com/ryanoasis/nerd-fonts/tree/v3.4.0/patched-fonts/NerdFontsSymbolsOnly) and adds it to VS Code, Cursor, VSCodium and Windsurf. Restart the editor if it was open. In other terminals, choose a Nerd Font in the font settings, or set `icons = "unicode"`.

`owlterm doctor` prints a sample row, so you can see what your terminal shows.

To skip the font and the editor changes, set `OWLTERM_INSTALL_CODICONS=0` when you install or update.

</details>

## How it's built

owlterm is a fork of [microsoft/inshellisense](https://github.com/microsoft/inshellisense). This repo holds the completions I wrote and my engine changes, saved as patches. [docs/INTERNALS.md](docs/INTERNALS.md) covers how it works, how to add your own completions and how releases are made.

[MIT license](LICENSE)
