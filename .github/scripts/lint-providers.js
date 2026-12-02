/**
 * Lightweight lint pass for provider sources.
 *
 * The repository has no ESLint dependency, so this enforces the rules that
 * actually break the Vega sandbox, which no generic linter would catch:
 *   - no Node built-ins or third-party imports inside providers
 *   - no global fetch/axios/cheerio (they must come from providerContext)
 *   - no `require()` in provider sources
 *   - every provider keeps the required module files
 *   - no leftover references to removed YouTube providers
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const providersDir = path.join(root, "providers");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const values = new Set(manifest.map((entry) => entry.value));

const FORBIDDEN_IMPORTS = /from\s+["'](node:|fs|path|child_process|http|https|os|crypto|url|zlib|stream|util|events|buffer|worker_threads)["']/;
const FORBIDDEN_REQUIRE = /\brequire\s*\(/;
const FORBIDDEN_GLOBALS = /\b(?:globalThis\.)?fetch\s*\(/;
const FORBIDDEN_YOUTUBE = /\byoutubeOfficial\b|youtube\.com\/feeds\/videos\.xml/;

const errors = [];

// Scans must not run against raw file text: a plain string such as
//   throw new Error(BRAND + " could not read a title from " + pageUrl);
// contains the literal characters `from "` and would otherwise be reported as
// a bare package import. Blank out comments and string/template contents first
// so every rule only ever sees real code.
function stripStringsAndComments(source) {
  let out = "";
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source.charAt(i);
    const next = source.charAt(i + 1);
    if (ch === "/" && next === "/") {
      while (i < n && source.charAt(i) !== "\n") { out += " "; i++; }
      continue;
    }
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n && !(source.charAt(i) === "*" && source.charAt(i + 1) === "/")) {
        out += source.charAt(i) === "\n" ? "\n" : " ";
        i++;
      }
      if (i < n) { out += "  "; i += 2; }
      continue;
    }
    if (ch === "\"" || ch === "\u0027" || ch === "`") {
      const quote = ch;
      out += quote;
      i++;
      while (i < n) {
        const c = source.charAt(i);
        if (c === "\\") { out += "  "; i += 2; continue; }
        if (c === quote) { out += quote; i++; break; }
        out += c === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

const files = walk(providersDir);

for (const file of files) {
  const rel = path.relative(root, file);
  const code = fs.readFileSync(file, "utf8");
  const scan = stripStringsAndComments(code);

  // Files directly in providers/ (types.ts, providerContext.ts, ...) are the
  // framework/dev layer and legitimately import axios/cheerio. Only files inside
  // a provider directory are bundled into the sandbox runtime.
  const insideProvider = path.dirname(path.relative(providersDir, file)) !== ".";

  // Import specifiers and the legacy feed URL live *inside* string literals, so
  // these two rules intentionally read the raw source. Their patterns pin the
  // quoted specifier itself, which keeps prose from matching them.
  if (FORBIDDEN_IMPORTS.test(code)) errors.push(rel + ": imports a Node built-in, which the sandbox blocks");
  if (FORBIDDEN_YOUTUBE.test(code)) errors.push(rel + ": still references the removed YouTube helper");

  // Call detection runs on the sanitized text so a comment or a message string
  // mentioning `fetch(` / `require(` is not mistaken for a real call.
  if (FORBIDDEN_REQUIRE.test(scan)) errors.push(rel + ": uses require(), which the sandbox blocks");

  if (!insideProvider) continue;

  if (FORBIDDEN_GLOBALS.test(scan)) errors.push(rel + ": calls global fetch(); use providerContext.axios");

  // Only real `import ... from "x"` / `export ... from "x"` declarations count.
  // Matching on `from "` alone also fires inside ordinary prose strings.
  const importRe = /(?:^|[\s;}])(?:import|export)\s[^;]*?\bfrom\s*([\u0027"])([^\u0027"\n]+)\1/g;
  let match;
  while ((match = importRe.exec(code)) !== null) {
    const target = match[2];
    // "../types" and "../sitePlayback" are type/helper imports erased at build time.
    if (target.charAt(0) === ".") continue;
    errors.push(rel + ": bare package import \"" + target + "\" is not allowed inside a provider");
  }
}

for (const value of values) {
  const dir = path.join(providersDir, value);
  for (const module of ["catalog", "posts", "meta", "stream"]) {
    if (!fs.existsSync(path.join(dir, `${module}.ts`))) {
      errors.push(`providers/${value}/${module}.ts is required`);
    }
  }
}

if (errors.length) {
  errors.forEach((error) => {
    console.error("error: " + error);
    // Surface as a check-run annotation so failures are readable without log access.
    const flat = String(error).replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, " ");
    console.log(`::error title=provider-lint::${flat}`);
  });
  process.exit(1);
}
console.log(`lint passed for ${files.length} provider source files`);