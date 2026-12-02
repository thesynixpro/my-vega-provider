/**
 * Validates manifest.json against the protocol the Vega Provider Manager uses.
 *
 * Mirrors src/lib/services/ExtensionManager.ts: the manifest must be a JSON
 * array, `value` must be unique and path-safe, `version` must match the stamp
 * regex, and every provider that gets downloaded must have buildable sources in
 * `providers/<value>/`.
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const manifestPath = path.join(root, "manifest.json");
const providersDir = path.join(root, "providers");
const REQUIRED = ["catalog", "posts", "meta", "stream"];

const errors = [];
const warnings = [];

function fail(message) {
  errors.push(message);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} catch (error) {
  console.error("manifest.json is not valid JSON: " + error.message);
  process.exit(1);
}

if (!Array.isArray(manifest)) {
  console.error("manifest.json must be a top-level JSON array");
  process.exit(1);
}

const seenValues = new Set();
const providerDirs = fs
  .readdirSync(providersDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
  .map((entry) => entry.name);

for (const [index, entry] of manifest.entries()) {
  const label = `entry[${index}] (${entry && entry.value})`;

  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    fail(`${label}: must be an object`);
    continue;
  }
  if (typeof entry.display_name !== "string" || !entry.display_name.trim()) {
    fail(`${label}: display_name is required`);
  }
  if (typeof entry.value !== "string" || !/^[A-Za-z0-9_.-]+$/.test(entry.value)) {
    fail(`${label}: value must match ${/^[A-Za-z0-9_.-]+$/}`);
    continue;
  }
  if (seenValues.has(entry.value)) fail(`${label}: duplicate value`);
  seenValues.add(entry.value);

  if (typeof entry.version !== "string" || !/^[A-Za-z0-9_.+-]+$/.test(entry.version)) {
    fail(`${label}: version must match /^[A-Za-z0-9_.+-]+$/`);
  }

  // The Provider Manager passes icon straight into <Image uri> / <SvgUri uri>.
  // A bare relative path is not a resolvable URI, so it renders nothing.
  if (typeof entry.icon !== "string" || !/^https?:\/\//i.test(entry.icon)) {
    fail(`${label}: icon must be an absolute http(s) URL (found ${JSON.stringify(entry.icon)})`);
  } else if (/google\.[a-z.]+\/s2\/favicons/i.test(entry.icon)) {
    fail(`${label}: icon uses a Google favicon URL, which is not an authentic provider logo`);
  }
  if ("disabled" in entry && typeof entry.disabled !== "boolean") {
    fail(`${label}: disabled must be a boolean when present`);
  }
  if ("hasSettings" in entry && typeof entry.hasSettings !== "boolean") {
    fail(`${label}: hasSettings must be a boolean when present`);
  }

  const dir = path.join(providersDir, entry.value);
  if (!fs.existsSync(dir)) {
    fail(`${label}: providers/${entry.value}/ does not exist (the build would fail)`);
    continue;
  }
  for (const module of REQUIRED) {
    if (!fs.existsSync(path.join(dir, `${module}.ts`))) {
      fail(`${label}: missing required module providers/${entry.value}/${module}.ts`);
    }
  }
  const hasSettingsModule = fs.existsSync(path.join(dir, "settings.ts"));
  if (entry.hasSettings && !hasSettingsModule) {
    fail(`${label}: hasSettings is true but providers/${entry.value}/settings.ts is missing`);
  }
  if (!entry.hasSettings && hasSettingsModule) {
    warnings.push(`${label}: settings.ts exists but hasSettings is not true`);
  }
}

for (const name of providerDirs) {
  if (!seenValues.has(name)) {
    fail(`providers/${name}/ has no manifest entry; build-bundled.js would throw`);
  }
}

const enabled = manifest.filter((entry) => entry && entry.disabled !== true);
if (!enabled.length) {
  fail("no enabled provider: the Vega Provider Manager would show an empty list");
}

const removed = ["museasia", "museindia", "anioneasia", "anioneindia", "tmsanime", "gundaminfo", "toeianimation"];
for (const id of removed) {
  if (seenValues.has(id)) fail(`${id} is a removed YouTube provider and must not be in the manifest`);
  if (providerDirs.includes(id)) fail(`providers/${id}/ is a removed YouTube provider and must be deleted`);
}

console.log(`manifest.json: ${manifest.length} entries, ${enabled.length} enabled`);
if (warnings.length) warnings.forEach((warning) => console.log("warning: " + warning));

if (errors.length) {
  errors.forEach((error) => console.error("error: " + error));
  process.exit(1);
}
console.log("manifest validation passed");
[exit code: 0]