/**
 * Packages the installable Vega provider distribution.
 *
 * The archive layout is the shape ExtensionManager expects from a provider
 * source: manifest.json at the root (fetched as <base>/manifest.json) and one
 * dist/<value>/<module>.js directory per provider (fetched as
 * <base>/dist/<value>/<module>.js), plus the shared util modules.
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..", "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = pkg.version;
const zipName = `MY-VEGA-PROVIDER-v${version}.zip`;
const zipPath = path.join(root, zipName);

const REQUIRED_PATHS = ["manifest.json", "dist/headers.js"];
for (const required of REQUIRED_PATHS) {
  if (!fs.existsSync(path.join(root, required))) {
    console.error(`refusing to package: ${required} is missing (run the build first)`);
    process.exit(1);
  }
}

if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });

const entries = ["manifest.json", "dist", "assets", "README.md", "LICENSE"];
const present = entries.filter((entry) => fs.existsSync(path.join(root, entry)));

// -X drops platform extra attributes so the archive is reproducible in CI.
execFileSync("zip", ["-r", "-X", "-q", zipName, ...present], { cwd: root, stdio: "inherit" });

const stat = fs.statSync(zipPath);
if (stat.size < 4096) {
  console.error(`refusing to publish: ${zipName} is only ${stat.size} bytes`);
  process.exit(1);
}

// A release must never ship an archive that omits the manifest.
const listing = execFileSync("unzip", ["-Z1", zipName], { cwd: root, encoding: "utf8" });
if (!listing.split("\n").includes("manifest.json")) {
  console.error("refusing to publish: the archive does not contain manifest.json at its root");
  process.exit(1);
}
const distFiles = listing.split("\n").filter((line) => line.startsWith("dist/") && line.endsWith(".js"));
if (distFiles.length < 4) {
  console.error(`refusing to publish: only ${distFiles.length} dist modules were packaged`);
  process.exit(1);
}

console.log(`packaged ${zipName} (${(stat.size / 1024).toFixed(1)} KB, ${distFiles.length} dist modules)`);
[exit code: 0]