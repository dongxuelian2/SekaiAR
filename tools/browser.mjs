import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

export function launchBrowser(args = []) {
  const executablePath = process.env.CHROMIUM_PATH ?? [
    chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync);
  if (!executablePath) throw new Error('Install Chromium or set CHROMIUM_PATH to its executable.');
  return chromium.launch({ executablePath, args: [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...args,
  ] });
}
