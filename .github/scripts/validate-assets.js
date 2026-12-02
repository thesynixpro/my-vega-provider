/**
 * Validates every manifest icon and the local asset it should resolve to.
 *
 * Two failure modes are rejected because they are what made logos invisible in
 * the Provider Manager:
 *   1. a relative path such as "assets/providers/x.svg" (not a resolvable URI),
 *   2. a Google favicon URL pretending to be brand artwork.
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const assetsDir = path.join(root, "assets", "providers");
const errors = [];
const warnings = [];

const CDN_PREFIX = "https://cdn.jsdelivr.net/gh/thesynixpro/my-vega-provider@main/assets/providers/";

for (const entry of manifest) {
  const icon = String(entry.icon || "");

  if (!/^https:\/\//i.test(icon)) {
    errors.push(`${entry.value}: icon must be an absolute https URL`);
    continue;
  }
  if (/google\.[a-z.]+\/s2\/favicons/i.test(icon)) {
    errors.push(`${entry.value}: icon is a Google favicon URL, not provider artwork`);
    continue;
  }

  let localName = "";
  if (icon.startsWith(CDN_PREFIX)) {
    localName = icon.slice(CDN_PREFIX.length);
  } else {
    warnings.push(`${entry.value}: icon is hosted outside this repository (${icon}); it cannot be validated offline`);
    continue;
  }

  if (!/^[A-Za-z0-9_.-]+\.svg$/.test(localName)) {
    errors.push(`${entry.value}: unexpected asset filename ${localName}`);
    continue;
  }
  const file = path.join(assetsDir, localName);
  if (!fs.existsSync(file)) {
    errors.push(`${entry.value}: icon points to ${localName} but assets/providers/${localName} does not exist`);
    continue;
  }
  const body = fs.readFileSync(file, "utf8");
  if (!/^<svg[\s>]/i.test(body.trim())) {
    errors.push(`${entry.value}: assets/providers/${localName} is not an SVG document`);
  }
  if (!/viewBox=/.test(body)) {
    warnings.push(`${entry.value}: assets/providers/${localName} has no viewBox`);
  }
}

// Detect two different providers sharing one logo blob: that indicates a
// generated placeholder was reused instead of distinct provider artwork.
const byHash = new Map();
for (const name of fs.readdirSync(assetsDir)) {
  if (!name.endsWith(".svg")) continue;
  const body = fs.readFileSync(path.join(assetsDir, name), "utf8");
  const letter = (body.match(/<text[^>]*>([^<]*)<\/text>/) || [, ""])[1];
  if (!byHash.has(body)) byHash.set(body, []);
  byHash.get(body).push(`${name}${letter ? ` (${letter})` : ""}`);
}
for (const [, files] of byHash) {
  if (files.length > 1) errors.push(`identical logo artwork shared by: ${files.join(", ")}`);
}

if (errors.length) {
  errors.forEach((error) => console.error("error: " + error));
  process.exit(1);
}
warnings.forEach((warning) => console.log("warning: " + warning));
console.log(`asset validation passed for ${manifest.length} icons`);
[exit code: 0]