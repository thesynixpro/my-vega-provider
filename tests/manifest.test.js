const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

const REMOVED_YOUTUBE = ["museasia", "museindia", "anioneasia", "anioneindia", "tmsanime", "gundaminfo", "toeianimation"];
const REMOVED_V301 = ["cinefreak", "toonstream", "anilist", "animeplanet"];

test("manifest is a non-empty JSON array with a resolvable shape", () => {
  assert.ok(Array.isArray(manifest));
  assert.ok(manifest.length > 0);
});

test("every manifest entry has a unique path-safe id and a valid version", () => {
  const seen = new Set();
  for (const entry of manifest) {
    assert.match(entry.value, /^[A-Za-z0-9_.-]+$/, `bad value: ${entry.value}`);
    assert.match(entry.version, /^[A-Za-z0-9_.+-]+$/, `bad version for ${entry.value}`);
    assert.ok(!seen.has(entry.value), `duplicate value: ${entry.value}`);
    seen.add(entry.value);
    assert.equal(typeof entry.disabled, "boolean", `${entry.value} must declare disabled`);
  }
});

test("every icon is an absolute URL and never a Google favicon stand-in", () => {
  for (const entry of manifest) {
    assert.match(entry.icon, /^https:\/\//i, `${entry.value} icon must be absolute`);
    assert.doesNotMatch(entry.icon, /google\.[a-z.]+\/s2\/favicons/i, `${entry.value} uses a Google favicon URL`);
  }
});

test("every provider directory has exactly one manifest entry", () => {
  const dirs = fs
    .readdirSync(path.join(root, "providers"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name);
  for (const dir of dirs) {
    assert.ok(manifest.some((entry) => entry.value === dir), `providers/${dir} has no manifest entry`);
  }
  for (const entry of manifest) {
    assert.ok(fs.existsSync(path.join(root, "providers", entry.value)), `manifest ${entry.value} has no provider directory`);
  }
});

test("all seven YouTube providers are gone and cannot reappear", () => {
  for (const id of REMOVED_YOUTUBE) {
    assert.ok(!manifest.some((entry) => entry.value === id), `${id} is still in the manifest`);
    assert.ok(!fs.existsSync(path.join(root, "providers", id)), `providers/${id} still exists`);
  }
  assert.ok(!fs.existsSync(path.join(root, "providers", "youtubeOfficial.ts")), "youtubeOfficial.ts still exists");
});

test("the reviewed catalogue is enabled and free of broken duplicates", () => {
  const byValue = new Map(manifest.map((entry) => [entry.value, entry]));

  // Vega filters disabled entries out of its provider list. Every implemented
  // adapter must remain discoverable, including the seven existing adult ones.
  for (const id of ["anikoto", "hindianime", "hindidubanime", "animixstream", "animahd", "hindi-anime",
    "xnxx", "xvideos", "eporner", "pornhub", "hanime", "hentaiheaven", "cosxplay"]) {
    assert.ok(byValue.has(id), `${id} is missing`);
    assert.equal(byValue.get(id).disabled, false, `${id} must be visible in Vega's provider list`);
  }

  // The four providers removed in v3.0.1 must not reappear in the manifest or on disk.
  for (const id of REMOVED_V301) {
    assert.ok(!byValue.has(id), `${id} was removed in v3.0.1 and must not return`);
    assert.ok(!fs.existsSync(path.join(root, "providers", id)), `providers/${id} still exists`);
  }

  const icons = manifest.map((entry) => entry.icon);
  assert.equal(new Set(icons).size, icons.length, "two providers share the same icon URL");
});

test("only unimplemented placeholders are hidden, each with a reason", () => {
  const disabled = manifest.filter((entry) => entry.disabled);
  assert.deepEqual(disabled.map((entry) => entry.value).sort(), [
    "crunchyroll", "hentaicinema", "theogpiratebot",
  ]);
  for (const entry of disabled) {
    assert.equal(typeof entry.note, "string");
    assert.ok(entry.note.trim(), `${entry.value} must explain why it is disabled`);
  }
});
