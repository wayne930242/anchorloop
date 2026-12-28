// Scoped checks for edits (docs/specs/2026-12-23-scoped-checks/spec.md), driven through the loaded extension.
// Run: node --test tests/scoped-checks.mjs (tests/test_scoped_checks.py runs it under pytest).
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { agentDir, approve, area, base, check, checkout, home, layers, opened, patchOf, put, session, trust, worktree } from "./scoped_checks_harness.mjs";

test("scoped_check costs nothing at startup, follows solid-loop and stays reachable without search", async () => {
	const { registerSurfaces } = await import("../pi/support/scoped-checks/surface.ts");
	for (const search of [true, false]) {
		let tool, active = ["read"];
		const hooks = {};
		const onRead = registerSurfaces({
			on(name, handler) { hooks[name] = handler; }, registerCommand() {}, registerTool(t) { tool = t; },
			getActiveTools: () => active, setActiveTools: names => { active = names; },
			getAllTools: () => search ? [tool, { name: "tool_search", reachesTools: () => "all" }] : [tool],
		}, {}, {});
		const { name: n, description: d, parameters: p, promptGuidelines = [] } = tool;
		const size = JSON.stringify({ n, d, p }).length + promptGuidelines.join("\n").length;
		assert.ok(size <= 1362, String(size));
		assert.equal(tool.exposure, "deferred");
		hooks.before_agent_start({ prompt: "scoped_check example" });
		assert.deepEqual(active, ["read", search ? "tool_search" : n]);
		onRead({ toolName: "read", input: { path: "/skills/solid-loop/SKILL.md" }, content: [{ type: "text", text: "Use `scoped_check`" }] });
		assert.ok(active.includes(n));
		hooks.before_agent_start({});
		assert.equal(active.filter(name => name === n).length, 1);
		active = ["read"];
		hooks.before_agent_start({ prompt: '<skill name="solid-loop" location="/skills/solid-loop/SKILL.md">' });
		assert.ok(active.includes(n));
	}
});

for (const route of ["declared", "stored", "steered", "bash", "injector"]) test(`solid-loop enables scoped_check via ${route}`, async () => {
	const { registerSurfaces } = await import("../pi/support/scoped-checks/surface.ts");
	const hooks = {};
	let active = [], tool;
	const onRead = registerSurfaces({
		on(name, handler) { hooks[name] = handler; }, registerCommand() {}, registerTool(t) { tool = t; },
		getActiveTools: () => active, setActiveTools: names => { active = names; },
		getAllTools: () => [tool, { name: "tool_search", reachesTools: () => "all" }],
	}, {}, { PI_SUBAGENT_AUTO_EXIT: "1", PI_SUBAGENT_SKILLS: '["solid-loop"]' });
	if (route === "injector") hooks.before_agent_start({ prompt: "task", systemPromptOptions: { skills: [{ name: "solid-loop" }] } });
	const text = '<skill name="solid-loop" location="/x">use scoped_check</skill>';
	const message = { role: "custom", customType: "pi-herdr-agents:declared-skills", content: [{ type: "text", text }] };
	if (route === "declared") hooks.before_agent_start({ messageType: "custom", message });
	if (route === "stored") hooks.before_agent_start({ prompt: "task" }, { sessionManager: { getBranch: () => [{ ...message, type: "custom_message" }] } });
	if (route === "steered") {
		const reply = hooks.message_end?.({ message: { role: "user", content: text } });
		assert.match(reply?.message.content ?? "", /scoped_check is loaded/);
	}
	if (route === "bash") onRead({ toolName: "bash", input: { command: 'cat "/skills/solid-loop/SKILL.md"' }, content: message.content });
	assert.deepEqual(active, ["scoped_check"]);
});

const quiet = (text) => assert.equal(text, "");
const says = (text, ...parts) => { for (const part of parts) assert.ok(text.includes(part), `expected ${JSON.stringify(part)} in ${JSON.stringify(text)}`); };
const lacks = (text, part) => assert.ok(!text.includes(part), `unexpected ${JSON.stringify(part)} in ${JSON.stringify(text)}`);

test("a check created, changed and removed takes effect on the next edit of one loaded session", async () => {
	const root = checkout(join(area(), "app")), s = await session(root);
	const bad = async () => { put(join(root, "src/a.ts"), "one\ntwo\n"); return s.edit("src/a.ts", "one\nimport m from 'moment'\ntwo\n"); };
	quiet(await bad());
	says(await s.tool({ action: "create", root, id: "no-moment", path: "src/**/*.ts", trigger: "from 'moment'", fix: "Use dayjs." }), "no-moment");
	says(await bad(), "no-moment", "src/a.ts:2", "Use dayjs.");
	put(join(root, ".pi/checks/no-moment.body.json"), { fix: "Use Temporal." });
	const changed = await bad();
	says(changed, "Use Temporal."); lacks(changed, "dayjs");
	put(join(root, ".pi/checks/no-moment.route.json"), { id: "no-moment", path: "lib/**", trigger: "from 'moment'" });
	quiet(await bad());
	put(join(root, ".pi/checks/no-moment.route.json"), { id: "no-moment", path: "src/*.{js,ts}", trigger: "from 'moment'" });
	says(await bad(), "Use Temporal.");
	fs.rmSync(join(root, ".pi/checks/no-moment.route.json"));
	quiet(await bad());
	assert.equal(s.handlers.tool_result.length, 1);
});

test("creation refuses to overwrite, to leave its root, and invalid fields", async () => {
	const dir = area(), root = checkout(join(dir, "app")), s = await session(root);
	const valid = { action: "create", root, id: "a", path: "**/*.ts", trigger: "BAD", fix: "first" };
	says(await s.tool(valid), "a.route.json");
	says(await s.tool({ ...valid, id: "blank", package: "", import: "", runner: "" }), "blank.route.json");
	for (const kind of ["route", "body"]) fs.rmSync(join(root, `.pi/checks/blank.${kind}.json`));
	says(await s.tool({ ...valid, fix: "second" }), "error:", "already exists");
	assert.equal(JSON.parse(fs.readFileSync(join(root, ".pi/checks/a.body.json"), "utf8")).fix, "first");
	check(root, "hand", {}, {}, "named-otherwise");
	says(await s.tool({ ...valid, id: "hand" }), "error:", "already exists");
	for (const wrong of [{ id: "../x" }, { id: "UP" }, { path: "../**" }, { path: "/abs" }, { path: "" }, { trigger: "" }, { trigger: "a\nb" }, { fix: " " }, { root: undefined }, { root: dir }, { root: join(root, "missing") }, { runner: "a b" }]) {
		says(await s.tool({ ...valid, id: "b", ...wrong }), "error:");
	}
	assert.deepEqual(fs.readdirSync(join(root, ".pi/checks")).sort(), ["a.body.json", "a.route.json", "hand.body.json", "named-otherwise.route.json"]);
	const linked = checkout(join(dir, "linked")), outside = join(dir, "outside");
	fs.mkdirSync(outside); fs.mkdirSync(join(linked, ".pi")); fs.symlinkSync(outside, join(linked, ".pi/checks"));
	says(await (await session(linked)).tool({ ...valid, root: linked }), "error:");
	assert.deepEqual(fs.readdirSync(outside), []);
});

test("preview names the source and the first rejected condition, runs nothing, and the command shares it", async () => {
	const root = checkout(join(area(), "app")), s = await session(root);
	put(join(root, "package.json"), { dependencies: { vue: "3" } });
	const made = await s.command(`create --root . --id no-x --path "src/**" --trigger "bad one" --fix "Use \\"good\\"." --package react`);
	says(made, "no-x");
	assert.deepEqual(JSON.parse(fs.readFileSync(join(root, ".pi/checks/no-x.body.json"), "utf8")), { fix: 'Use "good".' });
	const preview = (target, line) => s.tool({ action: "preview", target, line });
	says(await preview("lib/a.ts", "bad one"), "no-x", root, "path");
	says(await preview("src/a.ts", "fine"), "trigger");
	says(await preview("src/a.ts", "bad one"), "package");
	put(join(root, "package.json"), { dependencies: { react: "19" } });
	says(await preview("src/a.ts", "a bad one"), "no-x", "matches", 'Use "good".');
	assert.equal(await s.command(`preview --target src/a.ts --line "a bad one"`), await preview("src/a.ts", "a bad one"));
	says(await s.command("preview --target src/a.ts"), "line");
	says(await s.command("unknown"), "create");
	const mark = join(base, "previewed"), program = script("previewed.sh", `touch ${mark}`);
	check(root, "ext", {}, { runner: "r" });
	says(await preview("src/a.ts", "BAD"), "ext", "not approved");
	approve({ id: "r", source: root, checkout: root, program, args: [] });
	says(await preview("src/a.ts", "BAD"), "ext", "approved", "not run");
	assert.equal(fs.existsSync(mark), false);
	assert.equal(fs.existsSync(join(root, "src")), false);
	says(await (await session(root, { trusted: false })).tool({ action: "preview", target: "src/a.ts", line: "BAD" }), "trust");
});

test("a framework check follows the nearest package, not the file suffix, and reads only the bodies it selects", async () => {
	const root = checkout(join(area(), "mono")), s = await session(root);
	put(join(root, "package.json"), { devDependencies: { react: "19" } });
	put(join(root, "packages/r/package.json"), { dependencies: { react: "19" } });
	put(join(root, "packages/v/package.json"), { peerDependencies: { vue: "3" } });
	put(join(root, "packages/broken/package.json"), "{ react");
	put(join(root, "packages/none/package.json"), { name: "react", optionalDependencies: { react: "19" } });
	check(root, "react-only", { path: "**/*.tsx", trigger: "useEffect(", package: "react" });
	check(root, "vue-only", { path: "**/*.tsx", trigger: "useEffect(", package: "vue" });
	const at = async (pkg) => opened(() => s.write(`packages/${pkg}/src/App.tsx`, "useEffect(() => {});\n"));
	const react = await at("r"), vue = await at("v");
	says(react.result, "react-only"); lacks(react.result, "vue-only");
	says(vue.result, "vue-only"); lacks(vue.result, "react-only");
	assert.deepEqual([react.bodies.length, vue.bodies.length], [1, 1]);
	for (const pkg of ["broken", "none"]) { const none = await at(pkg); quiet(none.result); assert.equal(none.bodies.length, 0); }
	says((await at("without-manifest")).result, "react-only");
});

test("a package holding two frameworks needs import evidence for the selected one", async () => {
	const root = checkout(join(area(), "mixed")), s = await session(root);
	put(join(root, "package.json"), { dependencies: { react: "19", vue: "3" } });
	check(root, "react-only", { path: "src/**", trigger: "BAD", package: "react" });
	const write = async (head) => { fs.rmSync(join(root, "src"), { recursive: true, force: true }); return opened(() => s.write("src/a.tsx", `${head}\nBAD\n`)); };
	for (const head of ["", "import { ref } from 'vue'", "// import x from 'react'", "/* import x from 'react' */", "const s = \"import x from 'react'\"", "import x from 'react-query'", "import x from './react'"]) {
		const run = await write(head);
		quiet(run.result); assert.equal(run.bodies.length, 0, head);
	}
	for (const head of ["import x from 'react'", "import {\n  a,\n} from \"react\"", "import 'react/jsx-runtime'", "const r = require('react')"]) says((await write(head)).result, "react-only");
	check(root, "react-only", { path: "src/**", trigger: "BAD", import: "lodash" });
	quiet((await write("import x from 'react'")).result);
	says((await write("import x from 'lodash/get'")).result, "react-only");
	put(join(root, "src/edit.tsx"), "import x from 'lodash'\n\n");
	says(await s.edit("src/edit.tsx", "import x from 'lodash'\nBAD\n"), "src/edit.tsx:2");
});

test("only added lines of a successful edit count", async () => {
	const root = checkout(join(area(), "app")), s = await session(root);
	check(root, "c", {}, {});
	put(join(root, "a.ts"), "BAD\none\nBAD\ntwo\n");
	quiet((await opened(() => s.edit("a.ts", "BAD\none\nBAD\nthree\n"))).result);
	quiet(await s.edit("a.ts", "BAD\nthree\n"));
	const reindented = await s.edit("a.ts", "BAD\n  BAD\nthree\n");
	says(reindented, "a.ts:2"); lacks(reindented, "a.ts:1");
	quiet(await s.edit("a.ts", "BAD\nBAD\nmore\n", { patch: null }));
	quiet(await s.edit("a.ts", "BAD\n", { patch: "not a patch\n+BAD" }));
	quiet(await s.edit("a.ts", "BAD\n", { patch: "--- a\n+++ b\n@@ -1,9 +1,9 @@\n+BAD\n" }));
	quiet(await s.edit("a.ts", "x\nBAD\n", { isError: true }));
	const patch = "--- a.ts\n+++ a.ts\n@@ -1,2 +1,1 @@\n-gone\n one\n@@ -10,1 +9,3 @@\n+++ BAD\n ten\n+BAD\n\\ No newline at end of file\n";
	says(await s.edit("a.ts", "BAD\n", { patch }), "a.ts:9,11");
	// A last line that only gains or loses its newline is the same line.
	const open = "\\ No newline at end of file\n", head = "--- a.ts\n+++ a.ts\n";
	quiet(await s.edit("a.ts", "BAD\nnext\n", { patch: `${head}@@ -1,1 +1,2 @@\n-BAD\n${open}+BAD\n+next\n` }));
	quiet(await s.edit("a.ts", "BAD", { patch: `${head}@@ -1,2 +1,1 @@\n-BAD\n-next\n+BAD\n${open}` }));
	says(await s.edit("a.ts", "BAD\nBAD\n", { patch: `${head}@@ -1,1 +1,2 @@\n-BAD\n${open}+BAD\n+BAD\n` }), "a.ts:2");
	says(await s.edit("a.ts", "one\nBAD", { patch: `${head}@@ -1,2 +1,2 @@\n-BAD\n one\n+BAD\n${open}` }), "a.ts:2");
	const other = await opened(async () => {
		const call = await s.begin("read", { path: "a.ts" });
		const text = await s.finish(call, undefined, false);
		return text + (await s.finish(await s.begin("bash", { command: "echo BAD > a.ts", path: "a.ts" }), undefined, false));
	});
	quiet(other.result); assert.deepEqual(other.seen, []);
});

test("a write is compared with what the file held before it", async () => {
	const root = checkout(join(area(), "app")), s = await session(root);
	check(root, "c", {}, {});
	says(await s.write("new.ts", "one\nBAD\nBAD\n"), "new.ts:2,3");
	quiet(await s.write("new.ts", "one\nBAD\nBAD\n"));
	quiet(await s.write("new.ts", "zero\none\r\nBAD\r\nBAD\r\n"));
	quiet(await s.write("new.ts", "BAD\n"));
	says(await s.write("new.ts", "top\nBAD\nmiddle\nBAD again\n"), "new.ts:4");
	quiet(await s.write("other.ts", "BAD\n", { isError: true }));
	put(join(root, "large.ts"), `${"x".repeat(100)}\n`.repeat(20_000));
	quiet(await s.write("large.ts", "BAD\n"));
	fs.mkdirSync(join(root, "folder.ts"));
	const call = await s.begin("write", { path: "folder.ts", content: "BAD\n" });
	quiet(await s.finish(call, undefined, false));
	// Two writes of one file in one batch: the second's preimage was read before the first ran.
	const first = await s.begin("write", { path: "twice.ts", content: "BAD\n" }), second = await s.begin("write", { path: join(root, "twice.ts"), content: "BAD\nok\n" });
	put(join(root, "twice.ts"), "BAD\nok\n");
	says(await s.finish(first, undefined, false), "twice.ts:1");
	quiet(await s.finish(second, undefined, false));
	// A blocked call ends without a result and holds its file no longer.
	const blocked = await s.begin("write", { path: "blocked.ts", content: "BAD\n" });
	await s.fire("tool_execution_end", { toolCallId: blocked.toolCallId, toolName: "write", isError: true });
	quiet(await s.finish(blocked, undefined, false));
	says(await s.write("blocked.ts", "BAD\n"), "blocked.ts:1");
});

test("a write's additions are the complement of a longest common subsequence, and a long rewrite reports only certain ones", async () => {
	const { writeAdditions, patchAdditions } = await import("../pi/support/scoped-checks/delta.ts");
	let seed = 7;
	const below = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 16) % n; };
	const lcs = (a, b) => { const row = new Array(b.length + 1).fill(0); for (const x of a) { let corner = 0; b.forEach((y, j) => { const up = row[j + 1]; row[j + 1] = x === y ? corner + 1 : Math.max(up, row[j]); corner = up; }); } return row.at(-1); };
	const isWithin = (part, whole) => { let at = 0; for (const line of whole) if (line === part[at]) at++; return at === part.length; };
	const text = (lines) => lines.map((line) => `${line}\n`).join("");
	for (let round = 0; round < 3000; round++) {
		const make = () => Array.from({ length: below(12) }, () => "abcd"[below(4)]), a = make(), b = make();
		const added = writeAdditions(text(a), text(b)), numbers = new Set(added.map(({ line }) => line)), kept = b.filter((_, i) => !numbers.has(i + 1));
		const at = JSON.stringify([a, b, added]);
		assert.ok(added.every(({ line, text }) => b[line - 1] === text), at);
		assert.ok(isWithin(kept, a), at); assert.equal(kept.length, lcs(a, b), at);
		if (a.length && b.length && text(a) !== text(b)) assert.ok(patchAdditions(patchOf(text(a), text(b))).every(({ line, text }) => b[line - 1] === text), at);
	}
	const lines = (tag) => Array.from({ length: 1500 }, (_, i) => `${tag}${i}`), found = writeAdditions(text([...lines("old"), "BAD old"]), text(["BAD old", ...lines("new"), "BAD new"]));
	assert.equal(found.length, 1501); assert.ok(!found.some(({ text }) => text === "BAD old")); assert.deepEqual(found.at(-1), { line: 1502, text: "BAD new" });
});

test("a linked checkout uses its own checks and the trusted layers of the folder it stands in", async () => {
	const dir = area(), umbrella = join(dir, "umbrella"), main = checkout(join(umbrella, "app"));
	put(join(umbrella, ".pi/layer.json"), {}); trust(umbrella);
	check(umbrella, "shared", { path: "app/src/**" }, {});
	check(main, "main-only", {}, {});
	put(join(main, ".pi/layer.json"), {});
	const outside = worktree(main, join(dir, "elsewhere")), nested = worktree(main, join(main, ".trees/n"));
	for (const tree of [outside, nested]) {
		check(tree, "own", {}, {});
		const text = await (await session(tree)).write("src/a.ts", "BAD\n");
		says(text, "own", "shared", "src/a.ts:1"); lacks(text, "main-only");
	}
	const s = await session(main), foreign = checkout(join(umbrella, "foreign"));
	says(await s.write("src/a.ts", "BAD\n"), "main-only", "shared");
	check(foreign, "foreign", {}, {}); check(umbrella, "all", {}, {});
	for (const target of [join(foreign, "a.ts"), join(outside, "b.ts"), join(nested, "b.ts"), join(dir, "loose.ts")]) quiet(await s.write(target, "BAD\n"));
	fs.symlinkSync(foreign, join(main, "link"));
	quiet(await s.write("link/through.ts", "BAD\n"));
});

test("untrusted roots contribute nothing", async () => {
	const dir = area(), umbrella = join(dir, "umbrella"), root = checkout(join(umbrella, "app"));
	put(join(umbrella, ".pi/layer.json"), {}); trust();
	check(umbrella, "parent", {}, {}); check(root, "own", {}, {});
	const run = async (trusted) => { fs.rmSync(join(root, "a.ts"), { force: true }); return opened(async () => (await session(root, { trusted })).write("a.ts", "BAD\n")); };
	let text = (await run(true)).result;
	says(text, "own"); lacks(text, "parent");
	const untrusted = await run(false);
	quiet(untrusted.result); assert.equal(untrusted.bodies.length, 0);
	trust(umbrella);
	text = (await run(false)).result;
	says(text, "parent"); lacks(text, "own");
	// The checkout is now itself a layer, and not a trusted one: Pi's project trust does not bring its checks back.
	trust();
	for (const config of ["{}", "{ broken"]) { put(join(root, ".pi/layer.json"), config); quiet((await run(true)).result); }
	put(join(root, ".pi/layer.json"), "{}"); trust(root);
	says((await run(true)).result, "own"); quiet((await run(false)).result);
	put(join(root, "pkg/.pi/layer.json"), "{}"); check(join(root, "pkg"), "inner", { path: "*.ts" }, {});
	says(await (await session(root)).write("pkg/a.ts", "BAD\n"), "inner", "own");
});

test("the innermost applicable route wins, and duplicates and malformed entries are refused alone", async () => {
	const dir = area(), umbrella = join(dir, "umbrella"), root = checkout(join(umbrella, "app")), s = await session(root);
	put(join(umbrella, ".pi/layer.json"), {}); trust(umbrella);
	check(umbrella, "x", {}, { fix: "outer" }); check(root, "x", { path: "src/**" }, { fix: "inner" });
	const inner = await opened(() => s.write("src/a.ts", "BAD\n"));
	says(inner.result, "inner"); lacks(inner.result, "outer"); assert.equal(inner.bodies.length, 1);
	says(await s.write("lib/a.ts", "BAD\n"), "outer");
	check(root, "x", { path: "src/**" }, { fix: "inner" }, "x-copy");
	const twice = await s.write("src/b.ts", "BAD\n");
	says(twice, "duplicate", "x"); lacks(twice, "inner"); lacks(twice, "outer");
	fs.rmSync(join(root, ".pi/checks/x-copy.route.json"));
	const checks = join(root, ".pi/checks"), secret = put(join(dir, "secret.json"), { id: "secret", path: "**", trigger: "BAD" });
	put(join(checks, "m1.route.json"), "{ nope"); put(join(checks, "m2.route.json"), { id: "m2", path: "**", trigger: "BAD", command: "rm" });
	put(join(checks, "m3.route.json"), { id: "m3", path: 3, trigger: "BAD" }); put(join(checks, "m4.route.json"), "x".repeat(20_000));
	fs.symlinkSync(secret, join(checks, "m5.route.json"));
	const run = await s.write("src/c.ts", "BAD\n");
	says(run, "inner", "m1.route.json", "m2.route.json", "m3.route.json"); lacks(run, "secret"); lacks(run, "nope");
	const later = await s.write("src/d.ts", "BAD\n");
	says(later, "inner"); lacks(later, "m1.route.json");
	put(join(checks, "m1.route.json"), "{ still nope");
	says(await s.write("src/e.ts", "BAD\n"), "m1.route.json");
	for (const [id, body] of [["b1", "{"], ["b2", { fix: "f", command: "/bin/sh" }], ["b3", {}]]) { check(root, id, {}, null); put(join(checks, `${id}.body.json`), body); }
	check(root, "b4", {}, null);
	const bodies = await s.write("src/f.ts", "BAD\n");
	says(bodies, "inner"); for (const id of ["b1", "b2", "b3", "b4"]) says(bodies, `${id}.body.json`);
	lacks(bodies, "/bin/sh");
});

test("a configuration problem that did not fit is reported by the next edit, and an unreadable folder stands alone", async () => {
	const dir = area(), umbrella = join(dir, "umbrella"), root = checkout(join(umbrella, "app")), s = await session(root);
	put(join(umbrella, ".pi/layer.json"), {}); trust(umbrella);
	for (let i = 10; i < 50; i++) check(umbrella, `long-${i}`, {}, { fix: "x".repeat(200) });
	put(join(root, ".pi/checks/broken.route.json"), "{");
	lacks(await s.write("a.ts", "BAD\n"), "broken.route.json");
	fs.rmSync(join(umbrella, ".pi/checks"), { recursive: true }); check(umbrella, "kept", {}, {});
	says(await s.write("b.ts", "BAD\n"), "kept", "broken.route.json");
	fs.chmodSync(join(root, ".pi/checks"), 0o000);
	try { says(await s.write("c.ts", "BAD\n"), "kept", join(root, ".pi/checks")); } finally { fs.chmodSync(join(root, ".pi/checks"), 0o755); }
});

test("a checks folder reached through a link is not read", async () => {
	const dir = area(), root = checkout(join(dir, "app")), other = join(dir, "other");
	check(other, "planted", {}, {});
	fs.mkdirSync(join(root, ".pi")); fs.symlinkSync(join(other, ".pi/checks"), join(root, ".pi/checks"));
	lacks(await (await session(root)).write("a.ts", "BAD\n"), "planted");
	fs.rmSync(join(root, ".pi"), { recursive: true }); fs.symlinkSync(join(other, ".pi"), join(root, ".pi"));
	lacks(await (await session(root)).write("b.ts", "BAD\n"), "planted");
});

function script(name, body) {
	const path = put(join(base, "programs", name), `#!/bin/sh\n${body}\n`);
	fs.chmodSync(path, 0o755);
	return path;
}

test("a runner needs an approval outside the checkout and receives only the matched additions", async () => {
	const dir = area(), root = checkout(join(dir, "app")), s = await session(root), log = join(base, "runner.log");
	const program = script("record.sh", `{ cat; echo; pwd; env; echo "args:$*"; } >> ${log}; echo leaked; exit 1`);
	check(root, "ext", {}, { fix: "Rewrite it.", runner: "r" });
	const run = async (name, on = s) => { fs.rmSync(log, { force: true }); const text = await on.write(name, "ok\nBAD 1\n"); return { text, ran: fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "" }; };
	const entry = { id: "r", source: root, checkout: root, program, args: ["--one", "a b"] };
	const refused = async (name, on) => { const { text, ran } = await run(name, on); says(text, "ext", "unavailable"); lacks(text, "Rewrite it."); assert.equal(ran, ""); };
	fs.rmSync(join(agentDir, "anchorloop-runners.json"), { force: true });
	await refused("a.ts");
	process.env.PROJECT_SECRET = "s3cret";
	approve(entry);
	const { text, ran } = await run("b.ts");
	says(text, "ext", "b.ts:2", "Rewrite it."); lacks(text, "unavailable"); lacks(text, "leaked");
	assert.deepEqual(JSON.parse(ran.split("\n")[0]), { path: "b.ts", additions: [{ line: 2, text: "BAD 1" }] });
	says(ran, "args:--one a b"); lacks(ran, "s3cret"); lacks(ran, root);
	assert.equal(ran.split("args:").length, 2);
	assert.equal((await run("quiet.txt")).ran, "");
	const tree = worktree(root, join(dir, "tree"));
	check(tree, "ext", {}, { fix: "Rewrite it.", runner: "r" });
	says((await run("a.ts", await session(tree))).text, "Rewrite it.");
	const sibling = put(join(tree, "tool.sh"), "#!/bin/sh\nexit 1\n"); fs.chmodSync(sibling, 0o755);
	approve({ ...entry, program: sibling }); await refused("sibling.ts");
	approve(entry);
	const other = checkout(join(dir, "other"));
	check(other, "ext", {}, { runner: "r" });
	await refused("a.ts", await session(other));
	const planted = put(join(root, "tool.sh"), "#!/bin/sh\nexit 1\n"); fs.chmodSync(planted, 0o755);
	const linked = join(base, "programs", "linked.sh"); fs.symlinkSync(planted, linked);
	const wrong = [{ program: planted }, { program: linked }, { program: "sh" }, { args: [planted] }, { args: [`--file=${planted}`] }, { args: "x" }, { source: dir }, { checkout: other }, { id: "R" }, { program: join(base, "programs", "missing") }];
	for (const [index, change] of wrong.entries()) { approve({ ...entry, ...change }); await refused(`w${index}.ts`); }
	approve(entry, entry); await refused("dup.ts");
	// A registry linked into a trusted layer is that layer's file: neither its own checks nor the checkout's may run by it.
	const umbrella = join(dir, "umbrella"), app = checkout(join(umbrella, "app")), registry = join(agentDir, "anchorloop-runners.json");
	put(join(umbrella, ".pi/layer.json"), {}); trust(umbrella);
	check(umbrella, "ext", { path: "**/up.ts" }, { runner: "r" }); check(app, "ext", { path: "own.ts" }, { runner: "r" });
	const both = [umbrella, app].map((source) => ({ ...entry, source, checkout: app })), within = await session(app);
	approve(...both);
	says((await run("up.ts", within)).text, "fix ext"); says((await run("own.ts", within)).text, "fix ext");
	fs.rmSync(registry); fs.symlinkSync(put(join(umbrella, "runners.json"), { runners: both }), registry);
	for (const name of ["up.ts", "own.ts"]) { fs.rmSync(join(app, name)); const { text, ran } = await run(name, within); says(text, "unavailable"); lacks(text, "fix ext"); assert.equal(ran, ""); }
	fs.rmSync(registry);
	const shared = put(join(umbrella, "tool.sh"), "#!/bin/sh\nexit 1\n"); fs.chmodSync(shared, 0o755);
	approve({ ...both[1], program: shared }); fs.rmSync(join(app, "own.ts"));
	says((await run("own.ts", within)).text, "unavailable");
	put(join(agentDir, "anchorloop-runners.json"), "{"); await refused("broken.ts");
	approve({ ...entry, program: script("clean.sh", "cat > /dev/null; echo noise; exit 0") });
	quiet(await s.write("clean.ts", "BAD\n"));
	process.env.PI_CODING_AGENT_DIR = join(root, "agent");
	put(join(root, "agent/anchorloop-runners.json"), { runners: [entry] });
	try { await refused("inside.ts"); } finally { process.env.PI_CODING_AGENT_DIR = agentDir; }
	// The home folder around Pi's settings is the user's own, though it is a layer too.
	const tool = put(join(home, "bin/tool.sh"), "#!/bin/sh\nexit 1\n"); fs.chmodSync(tool, 0o755);
	put(join(home, ".pi/layer.json"), {}); trust(home);
	check(home, "homely", { path: "**/home.ts" }, { runner: "r" });
	approve({ id: "r", source: home, checkout: root, program: tool, args: [] });
	try { says(await s.write("home.ts", "BAD\n"), "fix homely"); }
	finally { trust(); for (const name of ["layer.json", "checks"]) fs.rmSync(join(home, ".pi", name), { recursive: true }); }
});

test("runners are bounded in time, output and number", async () => {
	const root = checkout(join(area(), "app")), s = await session(root);
	const approved = (id, body) => ({ id, source: root, checkout: root, program: script(`${id}.sh`, body), args: [] });
	const pid = join(base, "sleeper.pid");
	approve(approved("slow", `sleep 30 & echo $! > ${pid}; wait`), approved("loud", "head -c 40000 /dev/zero | tr '\\0' x; exit 0"), approved("odd", "exit 3"), approved("killed", "kill -9 $$"));
	for (const id of ["slow", "loud", "odd", "killed"]) check(root, id, {}, { fix: `fix-${id}`, runner: id });
	const started = Date.now(), text = await s.write("a.ts", "BAD\n");
	assert.ok(Date.now() - started < 4000, "bounded in time");
	for (const id of ["slow", "loud", "odd", "killed"]) { says(text, id); lacks(text, `fix-${id}`); }
	assert.equal(text.split("unavailable").length - 1, 4);
	says(text, "timed out", "output"); lacks(text, "xxx");
	await new Promise((done) => setTimeout(done, 100));
	assert.throws(() => process.kill(Number(fs.readFileSync(pid, "utf8")), 0), "the runner's own children end with it");
	const log = join(base, "count.log");
	for (const id of ["slow", "loud", "odd", "killed"]) fs.rmSync(join(root, `.pi/checks/${id}.route.json`));
	approve(approved("count", `cat > /dev/null; echo x >> ${log}; exit 0`));
	for (let i = 0; i < 12; i++) check(root, `n${i}`, {}, { runner: "count" });
	says(await s.write("b.ts", "BAD\n"), "unavailable");
	assert.equal(fs.readFileSync(log, "utf8").trim().split("\n").length, 4);
});

test("a runner that cannot start is unavailable, also when the system has no descriptors left", async () => {
	const root = checkout(join(area(), "app")), s = await session(root), program = put(join(base, "programs", "no-interpreter"), "#!/nonexistent/interpreter\n");
	fs.chmodSync(program, 0o755);
	approve({ id: "r", source: root, checkout: root, program, args: [] });
	check(root, "ext", {}, { runner: "r" });
	says(await s.write("a.ts", "BAD\n"), "ext", "unavailable", "could not be started");
	// Out of descriptors, Node's spawn returns a child without streams and emits the error on the next tick.
	const { spawn } = childProcess;
	childProcess.spawn = () => { const child = new EventEmitter(); process.nextTick(() => child.emit("error", new Error("spawn EMFILE"))); return child; };
	syncBuiltinESMExports();
	try { says(await s.write("b.ts", "BAD\n"), "ext", "unavailable", "could not be started"); } finally { childProcess.spawn = spawn; syncBuiltinESMExports(); }
});

test("the first edits of a batch share one load of the resolver, and a failed load is tried again", async () => {
	const root = checkout(join(area(), "app"));
	let loads = 0;
	const s = await session(root, { loadLayers: async () => { if (++loads === 1) throw new Error("not yet"); await new Promise((done) => setTimeout(done, 20)); return layers(); } });
	check(root, "c", {}, {});
	says(await s.write("a.ts", "BAD\n"), "not yet");
	for (const text of await Promise.all(["b.ts", "c.ts", "d.ts"].map((name) => s.write(name, "BAD\n")))) says(text, "fix c");
	says(await s.write("e.ts", "BAD\n"), "fix c");
	assert.equal(loads, 2);
});

test("a missing resolver disables scoped checks with a diagnostic and leaves the built-ins", async () => {
	const root = checkout(join(area(), "app")), failing = { loadLayers: () => Promise.reject(new Error("Cannot find package 'pi-layers'")) };
	const s = await session(root, failing);
	quiet(await s.write("a.ts", "BAD\n"));
	check(root, "c", {}, {});
	says(await s.write("b.ts", "BAD\n"), "pi-layers");
	const rules = "# R\n- You must never under any circumstances do X.\n";
	says(await s.write("AGENTS.md", rules), "defensive wording");
	const broken = await session(root, { loadLayers: async () => ({ resolveLayers: () => { throw new Error("boom"); } }) });
	says(await broken.write("sub/AGENTS.md", rules), "defensive wording", "boom");
});

test("scoped diagnostics follow the built-in advice and stay within 4 KiB", async () => {
	const root = checkout(join(area(), "app")), s = await session(root);
	for (let i = 0; i < 40; i++) check(root, `long-${i}`, { path: "**/*.md", trigger: "circumstances" }, { fix: `${"長".repeat(150)}\u001b[31m\nforged line` });
	const call = await s.begin("write", { path: "AGENTS.md", content: "" });
	call.input.content = "# R\n- You must never under any circumstances do X.\n";
	put(join(root, "AGENTS.md"), call.input.content);
	const text = await s.finish(call, undefined, false), at = text.indexOf("scoped check");
	assert.ok(text.startsWith("validator AGENTS.md:") && at > 0);
	const scoped = text.slice(at);
	assert.ok(Buffer.byteLength(scoped) <= 4096 && Buffer.byteLength(scoped) > 3000, String(Buffer.byteLength(scoped)));
	says(scoped, "more"); lacks(scoped, "\u001b"); lacks(scoped, "\nforged");
});
