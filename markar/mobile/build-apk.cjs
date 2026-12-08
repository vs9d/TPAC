// Builds the two Android apps (customer + captain) as installable APKs into mobile/dist/.
//   MRCAR_URL=https://app.example.com npm run apk     (optional: bakes the server address in; the app never asks for it)
// Needs Node 24+, JDK 21 and an Android SDK (ANDROID_HOME) whose licenses you have accepted.
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = __dirname;
const url = (process.env.MRCAR_URL || "").trim().replace(/\/+$/, "");
const write = (file, app, p, title) =>
  fs.writeFileSync(file, `window.MRCAR = { app: "${app}", path: "${p}", title: "${title}", url: ${JSON.stringify(url)}, locked: ${!!url} };\n`);
write(path.join(root, "www", "flavor.js"), "customer", "/", "مركار");
write(path.join(root, "android", "app", "src", "captain", "assets", "public", "flavor.js"), "captain", "/captain/", "مركار كابتن");

const run = (cmd, cwd = root) => { console.log(`> ${cmd}`); execSync(cmd, { cwd, stdio: "inherit" }); };
run("npx cap sync android");
const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
run(`${gradlew} --no-daemon assembleCustomerDebug assembleCaptainDebug`, path.join(root, "android"));

const out = path.join(root, "dist");
fs.mkdirSync(out, { recursive: true });
for (const [flavor, name] of [["customer", "mrcar.apk"], ["captain", "mrcar-captain.apk"]]) {
  const src = path.join(root, "android", "app", "build", "outputs", "apk", flavor, "debug", `app-${flavor}-debug.apk`);
  fs.copyFileSync(src, path.join(out, name));
  console.log(`✓ ${path.join("mobile", "dist", name)}`);
}
