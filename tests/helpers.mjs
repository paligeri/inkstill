// Loads the plain browser scripts from app/ in Node: a fresh sandbox with a small stand-in for window.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadScripts(...files) {
  const sandbox = {
    atob, console, setTimeout,
    location: { href: "file:///index.html" },
    document: { currentScript: null, createElement: () => ({ getContext: () => null }) },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of files) vm.runInContext(readFileSync(path.join(ROOT, "app", file), "utf8"), sandbox, { filename: file });
  return sandbox;
}

// The first installed Chrome-like browser, or undefined.
export function findBrowser() {
  const { env } = process;
  const list = [env.CHROME_PATH];
  if (process.platform === "darwin") {
    for (const app of ["Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser"]) list.push(`/Applications/${app}.app/Contents/MacOS/${app}`);
  } else if (process.platform === "win32") {
    for (const base of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean)) {
      list.push(path.join(base, "Google/Chrome/Application/chrome.exe"), path.join(base, "Microsoft/Edge/Application/msedge.exe"));
    }
  } else {
    for (const dir of (env.PATH || "").split(":")) {
      for (const bin of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]) list.push(path.join(dir, bin));
    }
  }
  return list.find((p) => p && existsSync(p));
}
