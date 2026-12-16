// One task snapshot in, one advisory report out. Evidence references stay opaque.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

function requireThat(ok, reason) {
  if (!ok) throw new TypeError(reason);
}

function fields(row, allowed) {
  requireThat(row && typeof row === "object" && !Array.isArray(row), "expected an object");
  for (const name of Object.keys(row)) requireThat(allowed.includes(name), `unexpected field: ${name}`);
}

function text(value, name) {
  requireThat(typeof value === "string" && value && value === value.trim(), `invalid ${name}`);
  return value;
}

function amount(value, name) {
  const valid = name === "usd" ? Number.isFinite(value) : Number.isSafeInteger(value);
  requireThat(valid && value >= 0, `invalid ${name}`);
  return value;
}

const metrics = ["workMs", "waitMs", "usd"];
const common = ["id", "by", "revision", "status", "evidence", ...metrics];
const incomplete = ["running", "failed", "cancelled", "unknown"];
const decisive = ["confirmed", "refuted"];

function uniqueAttempts(rows, revision) {
  requireThat(Array.isArray(rows), "expected attempts array");
  const runs = new Map();
  for (const row of rows) {
    const scan = row?.source !== undefined;
    const done = scan && row.status === "done";
    fields(row, [...common, ...(scan ? ["source"] : ["check"]), ...(done ? ["findings"] : [])]);
    const { id, by, status, evidence } = row;
    text(id, "attempt id");
    text(by, `${id}: by`);
    requireThat(row.revision === revision, `${id}: revision mismatch`);
    requireThat(done || incomplete.includes(status) || (!scan && decisive.includes(status)), `${id}: invalid status`);
    if (status !== "running" || evidence !== undefined) text(evidence, `${id}: evidence`);
    requireThat(!runs.has(id) || isDeepStrictEqual(runs.get(id), row), `${id}: attempt collision`);
    runs.set(id, row);
  }
  return [...runs.values()];
}

function subtotal(runs, name) {
  const missing = [];
  let known = 0;
  for (const run of runs) {
    if (run[name] === undefined) missing.push(run.id);
    else known += amount(run[name], name);
  }
  return { known: amount(known, name), missing };
}

function record(history, { id, by, status, evidence }) {
  requireThat(history.at(-1)?.status !== "running", `${id}: previous attempt still running`);
  history.push({ id, by, status, evidence });
}

function verdict(checks) {
  const results = new Set(checks.map(c => c.status).filter(s => decisive.includes(s)));
  const last = checks.at(-1)?.status;
  if (results.size > 1 || last === "unknown") return "unknown";
  return decisive.includes(last) ? last : "unverified";
}

function report(input) {
  fields(input, ["revision", "sources", "attempts", "elapsedMs"]);
  const revision = text(input.revision, "revision");
  requireThat(Array.isArray(input.sources) && input.sources.length, "inventory required");
  const inventory = new Map();
  for (const source of input.sources) {
    text(source, "source");
    requireThat(!inventory.has(source), `duplicate source: ${source}`);
    inventory.set(source, { source, status: "pending", attempts: [] });
  }

  const runs = uniqueAttempts(input.attempts, revision);
  const finders = new Set(runs.filter(r => r.source !== undefined).map(r => r.by));
  const claims = new Map();
  const aliases = new Map();
  for (const run of runs) {
    const { id, source, check, status } = run;
    if (source === undefined) {
      const finding = aliases.get(check);
      requireThat(finding, `${id}: unknown finding`);
      requireThat(!finders.has(run.by), `${id}: checker is a finder`);
      record(finding.checks, run);
      continue;
    }
    const scan = inventory.get(source);
    requireThat(scan, `${id}: unplanned source`);
    record(scan.attempts, run);
    scan.status = status;
    if (status !== "done") continue;
    requireThat(Array.isArray(run.findings), `${id}: done requires findings`);
    for (const row of run.findings) {
      fields(row, ["key", "scope", "claim"]);
      const { key, scope, claim } = row;
      text(key, `${id}: key`);
      const identity = JSON.stringify([text(scope, "scope"), text(claim, "claim")]);
      const finding = claims.get(identity) ?? { keys: [], scope, claim, reports: [], checks: [] };
      requireThat(!aliases.has(key) || aliases.get(key) === finding, `${key}: finding collision`);
      if (!aliases.has(key)) finding.keys.push(key);
      if (finding.reports.at(-1) !== id) finding.reports.push(id);
      aliases.set(key, finding);
      claims.set(identity, finding);
    }
  }

  const sources = [...inventory.values()];
  const findings = [...claims.values()].map(f => ({ ...f, verdict: verdict(f.checks) }));
  const ready = findings.filter(f => !f.checks.length).map(f => f.keys[0]);
  const gaps = {
    sources: sources.filter(s => s.status !== "done").map(s => s.source),
    findings: findings.filter(f => !decisive.includes(f.verdict)).map(f => f.keys[0]),
  };
  const totals = { elapsedMs: input.elapsedMs === undefined ? null : amount(input.elapsedMs, "elapsedMs") };
  for (const name of metrics) totals[name] = subtotal(runs, name);
  return { revision, ready, gaps, sources, findings, totals };
}

try {
  const snapshot = JSON.parse(readFileSync(0, "utf8"));
  console.log(JSON.stringify(report(snapshot), null, 2));
} catch (error) {
  console.error(`verify: ${error.message}`);
  process.exitCode = 2;
}
