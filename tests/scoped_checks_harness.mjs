// Drives pi/validate-tool-use.ts through the events Pi sends, over real files, Git checkouts and the published pi-layers source.
// Plain Node refuses TypeScript under node_modules, so the library's src is copied to the temporary folder and handed to the extension.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "scoped-checks-")));
process.on("exit", () => fs.rmSync(base, { recursive: true, force: true }));

function layersSource() {
	const wanted = "0.1.4";
	const places = [process.env.PI_LAYERS_DIR, join(repo, "node_modules", "pi-layers"), join(homedir(), ".pi", "agent", "npm", "node_modules", "pi-layers")];
	for (const place of places) {
		if (place && fs.existsSync(join(place, "package.json")) && JSON.parse(fs.readFileSync(join(place, "package.json"), "utf8")).version === wanted) return join(place, "src");
	}
	const dir = join(base, "npm-pack");
	fs.mkdirSync(dir);
	const file = execFileSync("npm", ["pack", `pi-layers@${wanted}`, "--silent", "--ignore-scripts"], { cwd: dir, encoding: "utf8" }).trim();
	execFileSync("tar", ["-xzf", file], { cwd: dir });
	return join(dir, "package", "src");
}
const copied = join(base, "pi-layers-src");
fs.cpSync(layersSource(), copied, { recursive: true });
export const layers = () => import(pathToFileURL(join(copied, "api.ts")).href);

export const home = join(base, "home");
export const agentDir = join(home, ".pi", "agent");
fs.mkdirSync(agentDir, { recursive: true });
Object.assign(process.env, { HOME: home, USERPROFILE: home, PI_CODING_AGENT_DIR: agentDir, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });

export function put(path, content) {
	fs.mkdirSync(dirname(path), { recursive: true });
	fs.writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
	return path;
}
export const trust = (...trusted) => put(join(agentDir, "pi-layers.json"), { trusted });
export const approve = (...runners) => put(join(agentDir, "anchorloop-runners.json"), { runners });
export const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, stdio: "pipe", encoding: "utf8" });
export function checkout(path) {
	fs.mkdirSync(path, { recursive: true });
	git(path, "init", "-q");
	git(path, "commit", "-q", "--allow-empty", "-m", "start");
	return path;
}
export const worktree = (main, path) => (git(main, "worktree", "add", "-q", "--detach", path), path);

let serial = 0;
/** A folder of its own under the home folder, so tests share no trust and no checks. */
export const area = () => { const dir = join(home, `area-${++serial}`); fs.mkdirSync(dir); return dir; };

/** Writes a check by hand, as a person editing the data files does. */
export function check(root, id, route, body, name = id) {
	const dir = join(root, ".pi", "checks");
	put(join(dir, `${name}.route.json`), { id, path: "**/*.ts", trigger: "BAD", ...route });
	if (body !== null) put(join(dir, `${id}.body.json`), { fix: `fix ${id}`, ...body });
}

/** Paths opened for reading while `run` runs, by any code in the process. */
export async function opened(run) {
	const seen = [], original = fs.openSync;
	fs.openSync = (path, ...rest) => (seen.push(String(path)), original(path, ...rest));
	syncBuiltinESMExports();
	try { return { result: await run(), bodies: seen.filter((path) => path.endsWith(".body.json")), seen }; }
	finally { fs.openSync = original; syncBuiltinESMExports(); }
}

/** A unified patch with four lines of context, as Pi's edit tool reports one. */
export function patchOf(before, after) {
	const a = before.split("\n"), b = after.split("\n");
	let lead = 0, tail = 0;
	while (lead < Math.min(a.length, b.length) && a[lead] === b[lead]) lead++;
	while (tail < Math.min(a.length, b.length) - lead && a.at(-1 - tail) === b.at(-1 - tail)) tail++;
	const from = Math.max(0, lead - 4), after4 = a.slice(a.length - tail, a.length - tail + 4);
	const body = [...a.slice(from, lead).map((l) => ` ${l}`), ...a.slice(lead, a.length - tail).map((l) => `-${l}`), ...b.slice(lead, b.length - tail).map((l) => `+${l}`), ...after4.map((l) => ` ${l}`)];
	const count = (sign) => body.filter((l) => l[0] === " " || l[0] === sign).length;
	return `--- f\n+++ f\n@@ -${from + 1},${count("-")} +${from + 1},${count("+")} @@\n${body.join("\n")}\n`;
}

/** One loaded extension in a session at `cwd`. */
export async function session(cwd, { trusted = true, loadLayers = layers } = {}) {
	const { default: register } = await import(pathToFileURL(join(repo, "pi", "validate-tool-use.ts")).href);
	const handlers = {}, tools = new Map(), commands = new Map(), notices = [];
	const pi = {
		on: (event, fn) => (handlers[event] ??= []).push(fn),
		registerTool: (tool) => tools.set(tool.name, tool),
		registerCommand: (name, command) => commands.set(name, command),
	};
	register(pi, { loadLayers });
	const ctx = { cwd, hasUI: true, isProjectTrusted: () => trusted, signal: undefined, ui: { notify: (text, kind) => notices.push({ text, kind }) } };
	const fire = async (event, payload) => { let last; for (const fn of handlers[event] ?? []) last = (await fn(payload, ctx)) ?? last; return last; };
	const original = { type: "text", text: "ok" };
	let calls = 0;
	const at = (path) => resolve(cwd, path);
	const finish = async (call, details, isError) => {
		const result = await fire("tool_result", { type: "tool_result", ...call, content: [original], details, isError });
		await fire("tool_execution_end", { type: "tool_execution_end", toolCallId: call.toolCallId, toolName: call.toolName, isError });
		if (!result) return "";
		if (result.content[0] !== original || "isError" in result) throw new Error("the original result was not kept");
		return result.content.slice(1).map((part) => part.text).join("\n");
	};
	const begin = async (toolName, input) => { const call = { toolCallId: `c${++calls}`, toolName, input }; await fire("tool_call", { type: "tool_call", ...call }); return call; };
	return {
		handlers, tools, commands, notices, begin, finish, fire,
		/** An edit that turns the file's text into `after`; returns the text added to the result. */
		async edit(path, after, { patch, isError = false } = {}) {
			const before = fs.existsSync(at(path)) ? fs.readFileSync(at(path), "utf8") : "";
			const call = await begin("edit", { path, edits: [] });
			if (!isError) put(at(path), after);
			return finish(call, patch === null ? undefined : { diff: "", patch: patch ?? patchOf(before, after) }, isError);
		},
		async write(path, content, { isError = false } = {}) {
			const call = await begin("write", { path, content });
			if (!isError) put(at(path), content);
			return finish(call, undefined, isError);
		},
		/** The agent's surface: the text a `scoped_check` call returns, or its error. */
		async tool(params) {
			const tool = tools.get("scoped_check");
			if (!tool) return "no scoped_check tool";
			try { return (await tool.execute("t", params, undefined, undefined, ctx)).content.map((part) => part.text).join("\n"); } catch (error) { return `error: ${error.message}`; }
		},
		/** The person's surface: what `/scoped-check` shows. */
		async command(args) {
			const from = notices.length;
			await commands.get("scoped-check")?.handler(args, ctx);
			return notices.slice(from).map((notice) => notice.text).join("\n");
		},
	};
}
