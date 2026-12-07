import base from "./playwright.config";
export default { ...base, outputDir: "/tmp/claude-0/pw-out", use: { ...base.use, launchOptions: { executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" } } };
