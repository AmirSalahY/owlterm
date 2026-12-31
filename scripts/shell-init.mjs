#!/usr/bin/env node
// Install the auto-start hook at the TOP of your shell rc files, safely.
//
// Does what `is init zsh >> ~/.zshrc` does, plus the parts that matter:
//   - installs for every supported shell you have (zsh and bash) by default
//   - replaces an existing block in place, wherever it is, never adds a second
//   - backs each file up first
//   - SYNTAX-CHECKS the result and restores the backup if it broke
//
// Why the top and not the bottom, which is what upstream tells you to do: the
// hook execs the wrapper and never returns, so everything below it is dead code
// for an interactive shell either way. Put it last and the OUTER shell first
// evaluates the whole rc file — plugin manager, compinit, nvm, the lot — and the
// wrapped shell then evaluates it a second time. Put it first and that cost is
// paid once. On a p10k + nvm + rvm profile the difference measured 3.3s -> 1.9s
// to a usable prompt.
//
// Why the block is self-contained rather than sourcing the generated
// ~/.inshellisense/init script: running first means none of the rc file's PATH
// setup has happened yet, so anything found by bare name (`owlterm`, `node`)
// may not be found at all — on Ubuntu/WSL with nvm that is the normal case. So
// the launcher is called by absolute path, and it runs on the node setup pinned.
//
// Usage: node scripts/shell-init.mjs [zsh|bash ...] [--dry-run] [--remove|--refresh]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MARKER = "owlterm (inshellisense)";
// termauto was renamed to owlterm. An rc file from before the rename still
// carries the old marker; its block is ours and gets replaced like any other.
const LEGACY_MARKER = "termauto (inshellisense)";
const END = "# <<< owlterm <<<";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const LAUNCHER = path.join(ROOT, "bin", "owlterm");
const home = os.homedir();

/** Quote for a POSIX shell, so a checkout path with spaces still works. */
const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

// What the guards are for, shared by both shells:
//
//   interactive, not -c, both ends a TTY, TERM not dumb
//       tooling runs `zsh -i -c ...` and `bash -ic ...` to read the
//       environment, and would hang waiting on the PTY. zsh does NOT put `c`
//       in $- for `zsh -i -c`, so ZSH_EXECUTION_STRING is the reliable test.
//   ISTERM=1 and ISTERM_PID matches the shell's parent
//       this shell IS the owlterm session (the engine sets ISTERM_PID for the
//       shell it spawns). Record its tty and carry on with the rc file.
//   ISTERM_TTY equal to this shell's tty
//       a subshell typed inside the session — already wrapped.
//   anything else, including ISTERM inherited with a different tty
//       a NEW terminal. VS Code or an IDE started from a wrapped shell, a tmux
//       or screen pane, a new tab that copies its environment: all of them
//       inherit ISTERM=1, and testing only "-z $ISTERM" (as upstream does)
//       left every one of them unwrapped. Drop the inherited markers and wrap.
//
// `&& exit` closes the outer shell only when owlterm exits cleanly — the engine
// exits 0 whenever the session shell ends. Non-zero means owlterm itself failed,
// and then you get a plain shell and a one-line reason instead of nothing.
// OWLTERM_OFF=1 in the environment skips the hook for one terminal.
const BLOCKS = {
  zsh: (launcher, binDir) => `# >>> ${MARKER} >>> keep this FIRST in this file
# Managed by owlterm: \`npm run shell-init\` rewrites it, \`--remove\` deletes it.
# It execs the wrapper and never returns, so the rest of this file runs once,
# inside the wrapped shell. OWLTERM_OFF=1 skips it for one terminal.
if [[ -o interactive && -z "$ZSH_EXECUTION_STRING" && -t 0 && -t 1 && "$TERM" != dumb && -z "$VSCODE_RESOLVING_ENVIRONMENT" && -z "$OWLTERM_OFF" ]]; then
  if [[ "$ISTERM" == 1 && "$ISTERM_PID" == "$PPID" ]]; then
    export ISTERM_TTY="$TTY"
  elif [[ "$ISTERM" != 1 || "$ISTERM_TTY" != "$TTY" ]] && [[ -x ${q(launcher)} ]]; then
    unset ISTERM ISTERM_PID ISTERM_TTY
    export PATH=${q(binDir)}:"$PATH"
    if [[ -o login ]]; then ${q(launcher)} -s zsh --login && exit; else ${q(launcher)} -s zsh && exit; fi
    print -u2 "owlterm did not start; this is a plain shell. Run: owlterm doctor"
  fi
fi
${END}
`,
  // Bash's block also lands in ~/.profile on some systems, which /bin/sh (dash)
  // reads at graphical login. The BASH_VERSION test keeps dash from running it,
  // and everything inside still has to *parse* as POSIX sh, which it does.
  bash: (launcher, binDir) => `# >>> ${MARKER} >>> keep this FIRST in this file
# Managed by owlterm: \`npm run shell-init\` rewrites it, \`--remove\` deletes it.
# It execs the wrapper and never returns, so the rest of this file runs once,
# inside the wrapped shell. OWLTERM_OFF=1 skips it for one terminal.
if [ -n "\${BASH_VERSION:-}" ]; then
  case $- in *c*) ;; *i*)
    if [[ -t 0 && -t 1 && "$TERM" != dumb && -z "\${VSCODE_RESOLVING_ENVIRONMENT:-}" && -z "\${OWLTERM_OFF:-}" ]]; then
      if [[ "\${ISTERM:-}" == 1 && "\${ISTERM_PID:-}" == "$PPID" ]]; then
        export ISTERM_TTY="$(tty 2>/dev/null)"
      elif [[ "\${ISTERM:-}" != 1 || "\${ISTERM_TTY:-}" != "$(tty 2>/dev/null)" ]] && [[ -x ${q(launcher)} ]]; then
        unset ISTERM ISTERM_PID ISTERM_TTY
        export PATH=${q(binDir)}:"$PATH"
        if shopt -q login_shell; then ${q(launcher)} -s bash --login && exit; else ${q(launcher)} -s bash && exit; fi
        echo "owlterm did not start; this is a plain shell. Run: owlterm doctor" >&2
      fi
    fi
  ;; esac
fi
${END}
`,
};

/**
 * Which files each shell's hook goes in. zsh reads ~/.zshrc for every
 * interactive shell, login or not. bash is the awkward one: an interactive
 * non-login shell (most Linux terminal emulators) reads ~/.bashrc, but a login
 * shell — every macOS Terminal/iTerm window, WSL, ssh — reads only the FIRST of
 * ~/.bash_profile, ~/.bash_login, ~/.profile. Ubuntu's ~/.profile sources
 * ~/.bashrc, so there it is covered; macOS's usually doesn't, which is why the
 * bash hook used to do nothing there at all.
 */
const bashLoginFiles = [".bash_profile", ".bash_login", ".profile"].map((file) => path.join(home, file));
const targets = (shell, refresh) => {
  if (shell === "zsh") return [path.join(home, ".zshrc")];
  const files = [path.join(home, ".bashrc")];
  if (refresh) return files.concat(bashLoginFiles);
  const login = bashLoginFiles.find((file) => fs.existsSync(file));
  if (login == null) {
    // Creating ~/.bash_profile on Linux would shadow the ~/.profile a login
    // shell is meant to read; on macOS there is nothing to shadow.
    if (process.platform === "darwin") files.push(path.join(home, ".bash_profile"));
  } else if (!/\.bashrc\b/.test(withoutBlock(fs.readFileSync(login, "utf-8")).text)) {
    files.push(login);
  }
  return files;
};

const checker = (shell, file) => (f) => {
  execFileSync(shell, ["-n", f], { stdio: "pipe" });
  // ~/.profile is read by /bin/sh too; on Linux that is dash, not bash.
  if (path.basename(file) === ".profile" && fs.existsSync("/bin/sh")) execFileSync("/bin/sh", ["-n", f], { stdio: "pipe" });
};

/**
 * The file with every owlterm block removed. A current block runs from its
 * marker to END. Blocks from earlier versions had no end marker; they ran from
 * the marker to the first line that closed the hook (`fi` in zsh, `;; esac` in
 * bash), so stop there. Comment lines directly above a marker are kept — those
 * are someone's own.
 */
const withoutBlock = (body) => {
  const lines = body.split("\n");
  let found = false;
  for (;;) {
    const start = lines.findIndex((l) => l.includes(MARKER) || l.includes(LEGACY_MARKER));
    if (start === -1) break;
    found = true;
    let end = lines.findIndex((l, i) => i > start && l.trim() === END);
    if (end === -1) {
      // The old bash hook was a `case` containing an `if`, so its first `fi`
      // closes only the inner guard. Stopping there strands `;; esac` in the
      // rc file and makes the migrated result invalid. Identify the legacy
      // hook by its first control-flow opener and remove through the matching
      // shape-specific terminator instead.
      const opener = lines.findIndex((l, i) => i > start && (/^\s*case\b/.test(l) || /^\s*if\b/.test(l)));
      const terminator = opener !== -1 && /^\s*case\b/.test(lines[opener]) ? ";; esac" : "fi";
      end = lines.findIndex((l, i) => i > start && l.trim() === terminator);
    }
    if (end === -1) {
      console.error(`✗ found an owlterm block with no end — fix it by hand, then re-run.`);
      process.exit(1);
    }
    // An old bash block was `case ... ;; esac` with nothing after; an old zsh
    // one was `if ... fi`. Swallow one blank line after either, as they wrote one.
    if (lines[end + 1]?.trim() === "") end += 1;
    lines.splice(start, end - start + 1);
  }
  return { found, text: lines.join("\n") };
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const remove = args.includes("--remove");
const refresh = args.includes("--refresh");
const has = (cmd) => {
  try {
    execFileSync("sh", ["-c", `command -v ${cmd}`], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
};

const asked = args.filter((a) => !a.startsWith("--"));
for (const a of asked) {
  if (!BLOCKS[a]) {
    console.error(`unsupported shell '${a}' — supported: ${Object.keys(BLOCKS).join(", ")}`);
    console.error(`For fish/pwsh/nu, use: owlterm init <shell>  (and place it FIRST in the rc file)`);
    process.exit(1);
  }
}
const shells = asked.length > 0 ? asked : Object.keys(BLOCKS).filter(has);

if (!remove && !fs.existsSync(LAUNCHER)) {
  console.error(`✗ ${LAUNCHER} is missing. Run \`npm run setup\` first.`);
  process.exit(1);
}
// The directory setup linked `owlterm` into, so the name works inside sessions
// even before the rc file's own PATH lines have run. Fall back to bin/.
let binDir = path.dirname(LAUNCHER);
try {
  binDir = path.dirname(execFileSync("sh", ["-c", "command -v owlterm"], { encoding: "utf-8" }).trim());
} catch {
  // not linked onto PATH; bin/ works just as well
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
let failed = false;

for (const shell of shells) {
  for (const rc of targets(shell, refresh)) {
    const original = fs.existsSync(rc) ? fs.readFileSync(rc, "utf-8") : "";
    const { found, text } = withoutBlock(original);
    if (refresh && (!found || !original.includes(q(LAUNCHER)))) continue;
    // Everything that isn't ours stays byte for byte, trailing blank lines included.
    const rest = text.replace(/^\n+/, "");
    const block = BLOCKS[shell](LAUNCHER, binDir);
    const updated = remove ? rest : rest.trim() === "" ? block : `${block}\n${rest}`;
    const short = rc.replace(home, "~");

    if (updated === original) {
      console.log(`✓ ${short}: ${remove ? "no owlterm block" : "already up to date"}`);
      continue;
    }
    if (remove && !found) {
      console.log(`✓ ${short}: no owlterm block`);
      continue;
    }
    if (dryRun) {
      console.log(`would ${remove ? "remove the block from" : found ? "replace the block in" : "prepend to"} ${short}${remove ? "" : `:\n${block}`}`);
      continue;
    }

    const backup = `${rc}.pre-owlterm-${stamp}`;
    if (original) fs.writeFileSync(backup, original);
    fs.writeFileSync(rc, updated);
    try {
      checker(shell, rc)(rc);
    } catch (e) {
      // A broken rc file breaks every new shell — put it back immediately.
      if (original) fs.writeFileSync(rc, original);
      else fs.rmSync(rc, { force: true });
      console.error(`✗ ${short}: the result failed a syntax check, so it was restored unchanged.`);
      console.error(String(e.stderr ?? e.message));
      failed = true;
      continue;
    }
    console.log(`✓ ${short}: ${remove ? "removed the block" : found ? "replaced the block" : "prepended the block"}${original ? `  (backup: ${backup.replace(home, "~")})` : ""}`);
  }
}

if (failed) process.exit(1);
if (!remove && !dryRun && !refresh) {
  console.log(`\nOpen a NEW terminal, then type \`git ch\` — the dropdown should appear.`);
  console.log(`Skip it for one terminal: OWLTERM_OFF=1.  Remove it: npm run shell-init -- --remove`);
}
