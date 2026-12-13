import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";

const { outputFiles } = await build({
  entryPoints: ["demo/app.mjs"], bundle: true, write: false, platform: "browser",
  target: "es2022", format: "iife", minify: true, charset: "utf8"
});
const read = path => readFile(path, "utf8");
const licenses = await Promise.all(["LICENSE", "licenses/Harbor.txt", "licenses/Harbor-repair.txt"].map(read));
const page = (await read("demo/index.html"))
  .replace("/* APP */", () => outputFiles[0].text)
  .replace("<!-- LICENSES -->", () => licenses.join("\n\n"));
await writeFile("ArabicSubKit.html", page);
