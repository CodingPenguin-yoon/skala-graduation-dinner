import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

const source = new URL("./src/", import.meta.url);
const output = new URL("./dist/", import.meta.url);
const [template, css, js] = await Promise.all(
  ["index.html", "style.css", "main.js"].map(name => readFile(new URL(name, source), "utf8"))
);

let html = template;
for (const [reference, inline] of [
  ['<link rel="stylesheet" href="./style.css" />', `<style>\n${css}</style>`],
  ['<script src="./main.js"></script>', `<script>\n${js}</script>`],
]) {
  if (html.split(reference).length !== 2) {
    throw new Error(`src/index.html must contain exactly one ${reference}`);
  }
  html = html.replace(reference, () => inline);
}

await mkdir(output, { recursive: true });
await writeFile(new URL("index.html", output), html);
await cp(new URL("assets/", source), new URL("assets/", output), { recursive: true });
console.log("Built dist/index.html and dist/assets/");
