import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import jsonc from "jsonc-parser";

const FONT_FAMILY = "Symbols Nerd Font Mono";
const FONT_FILE = "Owlterm-SymbolsNerdFontMono-Regular.ttf";
const FONT_URL = "https://raw.githubusercontent.com/ryanoasis/nerd-fonts/v3.4.0/patched-fonts/NerdFontsSymbolsOnly/";
const ASSETS = [
  {
    source: "LICENSE",
    name: "Owlterm-SymbolsNerdFontMono-LICENSE.txt",
    digest: "84a7a98c82140fb12c37fe42b93805baa16024cb3e5acc599b7ffe612c55d847",
    bytes: 1082,
  },
  {
    source: "SymbolsNerdFontMono-Regular.ttf",
    name: FONT_FILE,
    digest: "f0f624d9b474bea1662cf7e862d44aebe1ae1f6c7f9cb7a0ca5d0e5ac9561c60",
    bytes: 2507556,
  },
];
const EDITORS = ["Cursor", "Code", "Code - Insiders", "VSCodium", "Windsurf"];
const FONT_SETTING = "terminal.integrated.fontFamily";
const JSONC_OPTIONS = { allowTrailingComma: true, allowEmptyContent: true };
const WINDOWS_FONTS = "HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file) : null);

function writeAtomic(file, data, original, mode = 0o644) {
  const staging = fs.mkdtempSync(path.join(path.dirname(file), ".owlterm-"));
  const temp = path.join(staging, path.basename(file));
  try {
    fs.writeFileSync(temp, data, { mode });
    fs.chmodSync(temp, mode);
    if (original == null) {
      // Create without overwriting a file that appeared after we read it.
      fs.linkSync(temp, file);
    } else {
      if (!read(file)?.equals(original)) throw new Error("file changed during setup");
      fs.renameSync(temp, file);
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function locations(home, platform, env) {
  if (platform === "darwin") {
    return { fonts: path.join(home, "Library", "Fonts"), editors: path.join(home, "Library", "Application Support") };
  }
  if (platform === "linux") {
    const data = path.isAbsolute(env.XDG_DATA_HOME || "") ? env.XDG_DATA_HOME : path.join(home, ".local", "share");
    const editors = path.isAbsolute(env.XDG_CONFIG_HOME || "") ? env.XDG_CONFIG_HOME : path.join(home, ".config");
    const cache = path.join(data, "fonts");
    return { fonts: path.join(cache, "Owlterm"), editors, cache };
  }
  if (platform === "win32") {
    const local = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    const editors = env.APPDATA || path.join(home, "AppData", "Roaming");
    return { fonts: path.join(local, "Microsoft", "Windows", "Fonts"), editors };
  }
}

async function installFont(directory, download) {
  const files = await Promise.all(ASSETS.map(async ({ source, name, digest: expected, bytes }) => {
    const file = path.join(directory, name);
    const original = read(file);
    if (original && digest(original) === expected) return null;
    const response = await download(FONT_URL + source, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`could not download ${source} (HTTP ${response.status})`);
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > bytes) break;
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    if (size !== bytes || digest(data) !== expected) throw new Error(`${source} did not match the pinned checksum`);
    return { file, original, data };
  }));
  // Verify both assets before installing either. Write the license before the font.
  const pending = files.filter(Boolean);
  if (!pending.length) return false;
  fs.mkdirSync(directory, { recursive: true });
  for (const { file, original, data } of pending) writeAtomic(file, data, original);
  return true;
}

function addFallback(file) {
  const target = fs.lstatSync(file, { throwIfNoEntry: false }) ? fs.realpathSync(file) : file;
  const original = read(target);
  const mode = original ? fs.statSync(target).mode & 0o777 : 0o600;
  if (!(mode & 0o200)) throw new Error("settings are read-only");
  const text = original ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(original) : "";
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const body = text.slice(bom.length);
  const errors = [];
  const parsed = jsonc.parse(body, errors, JSONC_OPTIONS);
  const settings = parsed === undefined ? {} : parsed;
  if (errors.length || !settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("settings are not a JSONC object");

  const current = settings[FONT_SETTING];
  if (current != null && typeof current !== "string") throw new Error(`${FONT_SETTING} is not a string`);
  const editorFont = settings["editor.fontFamily"];
  const stack = current?.trim() || (typeof editorFont === "string" && editorFont.trim()) || "monospace";
  if (/(^|,)\s*['"]?Symbols Nerd Font Mono['"]?\s*(,|$)/i.test(stack)) return false;

  const next = `${stack.replace(/,\s*$/, "")}, '${FONT_FAMILY}'`;
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const indent = /^([ \t]+)"/m.exec(body)?.[1] ?? "  ";
  const edits = jsonc.modify(body || "{}", [FONT_SETTING], next, {
    formattingOptions: { insertSpaces: !indent.includes("\t"), tabSize: indent.length, eol },
  });
  const updated = jsonc.applyEdits(body || "{}", edits);
  // A duplicate key can make the first edited occurrence ineffective.
  if (jsonc.parse(updated, [], JSONC_OPTIONS)?.[FONT_SETTING] !== next) throw new Error(`could not update ${FONT_SETTING}`);
  writeAtomic(target, bom + updated, original, mode);
  return true;
}

export async function setupCodicons({
  home = os.homedir(),
  platform = process.platform,
  env = process.env,
  ok = console.log,
  warn = console.warn,
  download = fetch,
} = {}) {
  if (env.OWLTERM_INSTALL_CODICONS === "0") {
    ok("Skipping terminal icon setup (OWLTERM_INSTALL_CODICONS=0)");
    return;
  }
  const layout = locations(home, platform, env);
  if (!layout) return;

  const installed = await installFont(layout.fonts, download);
  const font = path.join(layout.fonts, FONT_FILE);
  if (platform === "win32") {
    execFileSync("reg.exe", ["add", WINDOWS_FONTS, "/v", "Owlterm Symbols Nerd Font Mono (TrueType)", "/t", "REG_SZ", "/d", font, "/f"], {
      timeout: 10_000,
      windowsHide: true,
    });
  }
  if (installed && layout.cache) {
    try {
      execFileSync("fc-cache", ["-f", layout.cache], { timeout: 10_000, stdio: "ignore" });
    } catch (error) {
      if (error.code !== "ENOENT") warn("Could not refresh the font cache. The font may appear after restarting the editor.");
    }
  }

  ok(`Symbols Nerd Font Mono ${installed ? "installed" : "already installed"} at ${font}`);
  let configured = false;
  for (const editor of EDITORS) {
    const user = path.join(layout.editors, editor, "User");
    try {
      if (!fs.statSync(user, { throwIfNoEntry: false })?.isDirectory()) continue;
      if (addFallback(path.join(user, "settings.json"))) {
        configured = true;
        ok(`Added ${FONT_FAMILY} as a terminal font fallback in ${editor}`);
      }
    } catch (error) {
      warn(`${editor}: could not add the terminal font fallback (${error.message})`);
    }
  }
  if (installed || configured) ok("Restart any open editors to load the new font.");
}
