// Builds office/app/index.html from the brain, the role files and roles.json.
// Run from the repository root: node office/app/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const office = join(here, "..");
const roles = JSON.parse(readFileSync(join(here, "roles.json"), "utf8")).map((r) => ({ ...r, md: readFileSync(join(office, "roles", r.file), "utf8").trim() }));
const brain = readFileSync(join(office, "00-company-brain.md"), "utf8").trim();
const data = JSON.stringify({ roles, brain }).replace(/</g, "\\u003c");
const html = readFileSync(join(here, "template.html"), "utf8").replace("/*DATA*/", () => data);
writeFileSync(join(here, "index.html"), html);
console.log("office/app/index.html", (html.length / 1024).toFixed(0) + " KB,", roles.length, "roles");
