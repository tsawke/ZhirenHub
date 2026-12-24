import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const React = require(resolve(root, "apps/admin/node_modules/react"));
const { renderToStaticMarkup } = require(resolve(root, "apps/admin/node_modules/react-dom/server"));
const { Building2, House, SearchCheck, UserRound, UsersRound } = require(
  resolve(root, "apps/admin/node_modules/lucide-react")
);

const output = resolve(root, "apps/miniapp/src/assets/tabbar");
const icons = {
  home: House,
  matching: SearchCheck,
  organizations: Building2,
  profile: UserRound,
  me: UsersRound
};

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 81, height: 81 }, deviceScaleFactor: 1 });

for (const [name, Icon] of Object.entries(icons)) {
  for (const [suffix, color] of [
    ["", "#65716C"],
    ["-active", "#1F6F5F"]
  ]) {
    const svg = renderToStaticMarkup(
      React.createElement(Icon, { width: 52, height: 52, color, strokeWidth: 2 })
    );
    await page.setContent(
      `<style>html,body{margin:0;width:81px;height:81px;background:transparent}body{display:flex;align-items:center;justify-content:center}</style>${svg}`
    );
    await page.screenshot({
      path: resolve(output, `${name}${suffix}.png`),
      clip: { x: 0, y: 0, width: 81, height: 81 },
      omitBackground: true
    });
  }
}

await browser.close();
console.log(`Generated ${Object.keys(icons).length * 2} Lucide tab bar icons.`);
