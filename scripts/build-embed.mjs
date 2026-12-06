import { build } from "esbuild";
import { mkdirSync } from "node:fs";

mkdirSync("public/embed", { recursive: true });

await build({
  entryPoints: ["src/embed/runtime.ts"],
  bundle: true,
  format: "iife",
  target: ["es2020"],
  outfile: "public/embed/v1.js",
  minify: true,
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
});

console.log("Built public/embed/v1.js");
