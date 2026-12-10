import puppeteer from "puppeteer-core";
import fs from "node:fs";
const [,, fromT = "0", toT = "9", step = "1"] = process.argv;
const FPS = 30;
fs.mkdirSync("frames-throne", { recursive: true });
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const b = await puppeteer.launch({ executablePath: chrome, headless: "new", args: ["--no-sandbox"] });
const p = (await b.pages())[0];
await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await p.goto(process.env.THRONE_URL || "file://" + process.cwd() + "/throne.html");
await new Promise((r) => setTimeout(r, 500));
const f0 = Math.round(Number(fromT) * FPS), f1 = Math.round(Number(toT) * FPS);
for (let f = f0; f < f1; f += Number(step)) {
  await p.evaluate((t) => window.render(t), f / FPS);
  await p.screenshot({ path: `frames-throne/${String(f).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
}
await b.close();
console.log("rendered", f0, "to", f1);
