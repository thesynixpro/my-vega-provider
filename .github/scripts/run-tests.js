/**
 * Runs the node:test suite and re-emits failures as GitHub check-run annotations.
 *
 * The Actions log endpoints require authentication, so a plain failing step only
 * reports "Process completed with exit code 1". Parsing the TAP stream here lets a
 * maintainer see which assertion failed straight from the run summary.
 */
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const testsDir = path.join(root, "tests");

const files = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith(".test.js"))
  .sort()
  .map((name) => path.join("tests", name));

const result = spawnSync(process.execPath, ["--test", ...files], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

const stdout = result.stdout || "";
const stderr = result.stderr || "";
process.stdout.write(stdout);
process.stderr.write(stderr);

function escapeCommandValue(value) {
  return String(value).replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, " ");
}

// TAP failure blocks look like:
//   not ok 2 - some test name
//     ---
//     duration_ms: 1.2
//     error: |-
//       Expected values to be strictly equal:
//       ...
//     ...
const lines = stdout.split("\n");
const failures = [];
let current = null;

for (const line of lines) {
  const notOk = /^\s*not ok \d+ - (.*)$/.exec(line);
  if (notOk) {
    if (current) failures.push(current);
    current = { name: notOk[1].trim(), message: [] };
    continue;
  }
  if (!current) continue;
  const ok = /^\s*ok \d+ - /.test(line);
  if (ok) {
    failures.push(current);
    current = null;
    continue;
  }
  const messageLine = /^\s{4,}(\S.*)$/.exec(line);
  if (messageLine) current.message.push(messageLine[1].trim());
}
if (current) failures.push(current);

const filtered = failures
  .map((failure) => {
    const noise = /^(duration_ms|type|location|failureType|code|expected|actual|operator|stack):?/;
    const message = failure.message.filter((part) => part.length > 0 && !noise.test(part)).slice(0, 6);
    return { name: failure.name, message: message.join(" | ") };
  })
  .filter((failure) => failure.message.length > 0);

if (filtered.length === 0 && result.status !== 0) {
  const tail = (stderr || stdout).trim().split("\n").slice(-12).join(" | ");
  console.log("::error title=unit-tests::" + escapeCommandValue(tail));
}

for (const failure of filtered.slice(0, 20)) {
  console.log(
    "::error title=" + escapeCommandValue(failure.name) + "::" + escapeCommandValue(failure.message),
  );
}

process.exit(result.status === null ? 1 : result.status);
