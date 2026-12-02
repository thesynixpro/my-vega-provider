/**
 * Validates the built dist/ tree against the module contract the app expects.
 *
 * ExtensionManager downloads four required modules (posts, meta, stream,
 * catalog) and two optional ones (episodes, settings), and verifyProviderFiles
 * rejects any module whose compatibility header does not match the manifest
 * entry exactly.
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const distDir = path.join(root, "dist");
const REQUIRED = ["catalog", "posts", "meta", "stream"];
const OPTIONAL = ["episodes", "settings"];

const errors = [];

if (!fs.existsSync(distDir)) {
  console.error("dist/ does not exist; run `npm run build` first");
  process.exit(1);
}

for (const entry of manifest) {
  const dir = path.join(distDir, entry.value);
  if (!fs.existsSync(dir)) {
    errors.push(`${entry.value}: dist/${entry.value}/ is missing`);
    continue;
  }

  for (const module of REQUIRED.concat(OPTIONAL)) {
    const file = path.join(dir, `${module}.js`);
    const required = REQUIRED.includes(module);
    if (!fs.existsSync(file)) {
      if (required) errors.push(`${entry.value}: missing dist/${entry.value}/${module}.js`);
      continue;
    }
    const code = fs.readFileSync(file, "utf8");
    const lines = code.split("\n", 2);
    if (lines[0] !== `// @vega-provider ${entry.value}`) {
      errors.push(`${entry.value}/${module}.js: first line must be "// @vega-provider ${entry.value}" (found ${JSON.stringify(lines[0])})`);
    }
    if (lines[1] !== `// @vega-version ${entry.version}`) {
      errors.push(`${entry.value}/${module}.js: second line must be "// @vega-version ${entry.version}" (found ${JSON.stringify(lines[1])})`);
    }
    if (!/exports\./.test(code)) {
      errors.push(`${entry.value}/${module}.js: no CommonJS exports were emitted`);
    }
  }

  const posts = path.join(dir, "posts.js");
  if (fs.existsSync(posts)) {
    const code = fs.readFileSync(posts, "utf8");
    if (!/exports\.getPosts\s*=/.test(code) || !/exports\.getSearchPosts\s*=/.test(code)) {
      errors.push(`${entry.value}: posts.js must export getPosts and getSearchPosts`);
    }
  }
  const meta = path.join(dir, "meta.js");
  if (fs.existsSync(meta) && !/exports\.getMeta\s*=/.test(fs.readFileSync(meta, "utf8"))) {
    errors.push(`${entry.value}: meta.js must export getMeta`);
  }
  const stream = path.join(dir, "stream.js");
  if (fs.existsSync(stream) && !/exports\.getStream\s*=/.test(fs.readFileSync(stream, "utf8"))) {
    errors.push(`${entry.value}: stream.js must export getStream`);
  }
}

const allowed = new Set(manifest.map((entry) => entry.value).concat(["headers.js", "providerContext.js"]));
for (const name of fs.readdirSync(distDir)) {
  if (!allowed.has(name)) errors.push(`dist/${name} has no manifest entry and should not be shipped`);
}

if (!fs.existsSync(path.join(distDir, "headers.js"))) {
  errors.push("dist/headers.js is missing");
}

if (errors.length) {
  errors.forEach((error) => console.error("error: " + error));
  process.exit(1);
}
console.log(`dist validation passed for ${manifest.length} providers`);
[exit code: 0]