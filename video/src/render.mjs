import puppeteer from "puppeteer-core";
import fs from "node:fs";
const [,, fromT = "0", toT = "33", step = "1"] = process.argv; // seconds; step = frame stride
const FPS = 30;
fs.mkdirSync("frames", { recursive: true });
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", userDataDir: "./prof", args: ["--no-sandbox"] });
const p = (await b.pages())[0];
await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await p.goto("file://" + process.cwd() + "/scene.html");
const f0 = Math.round(Number(fromT) * FPS), f1 = Math.round(Number(toT) * FPS);
for (let f = f0; f < f1; f += Number(step)) {
  await p.evaluate((t) => window.render(t), f / FPS);
  await p.screenshot({ path: `frames/${String(f).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
}
await b.close();
console.log("rendered", f0, "to", f1);
