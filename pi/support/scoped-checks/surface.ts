import type { ExtensionAPI, ExtensionContext, ToolResultEvent } from "@earendil-works/pi-coding-agent";
import { messageOf } from "./files.ts";
import type { Creation, Preview, ScopedChecks } from "./service.ts";
import type { Session } from "./sources.ts";

// The agent's tool and the person's command. Both hand the same fields to the same service.

const FIELDS = {
	root: "create: folder the check belongs to, the session's checkout or a trusted layer",
	id: "create: stable lowercase ID",
	path: "create: glob relative to root, such as src/**/*.{ts,tsx}",
	trigger: "create: literal text from the bad example that an added line holds",
	fix: "create: how to repair a match",
	package: "create, optional: dependency the nearest package.json must name, such as react",
	import: "create, optional: module the file must import",
	runner: "create, optional: ID of a runner the user approved outside the project",
	target: "preview: file to check, which need not exist",
	line: "preview: sample added line",
};
const parameters = {
	type: "object",
	properties: {
		action: { type: "string", enum: ["create", "preview"], description: "create writes a check; preview explains which checks an added line would match, and runs nothing" },
		...Object.fromEntries(Object.entries(FIELDS).map(([name, description]) => [name, { type: "string", description }])),
	},
	required: ["action"],
	additionalProperties: false,
};
const USAGE = 'Usage: /scoped-check create --root <folder> --id <id> --path <glob> --trigger <text> --fix <text> [--package <name>] [--import <module>] [--runner <id>]\n       /scoped-check preview --target <file> --line <text>';

export const sessionOf = (ctx: ExtensionContext): Session => ({ cwd: ctx.cwd, projectTrusted: ctx.isProjectTrusted() });

function run(checks: ScopedChecks, action: string, fields: Creation & Preview, ctx: ExtensionContext): Promise<string> {
	if (action === "create") return checks.create(sessionOf(ctx), fields);
	if (action === "preview") return checks.preview(sessionOf(ctx), fields);
	throw new Error(USAGE);
}

/** `create --id x --fix "Use \"y\"."` as an action and its fields. */
export function parseCommand(args: string): { action: string; fields: Record<string, string> } {
	const words = [...args.matchAll(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'])+/g)].map(([word]) => word.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (_, double?: string, single?: string) => single ?? double!.replace(/\\(["\\])/g, "$1")));
	const [action = "", ...rest] = words, fields: Record<string, string> = {};
	for (let i = 0; i < rest.length; i += 2) {
		const name = rest[i].replace(/^--/, "");
		if (!rest[i].startsWith("--") || !Object.hasOwn(FIELDS, name) || rest[i + 1] === undefined) throw new Error(`cannot read ${rest[i]}\n${USAGE}`);
		fields[name] = rest[i + 1];
	}
	return { action, fields };
}

export function registerSurfaces(pi: ExtensionAPI, checks: ScopedChecks, env: NodeJS.ProcessEnv = process.env) {
	const name = "scoped_check";
	function enable(needed: boolean) {
		const all = pi.getAllTools?.() ?? [];
		if (!all.some(t => t.name === name && t.exposure === "deferred")) return;
		// A closing child normally carries neither this tool nor the loader.
		if (!needed && env.PI_SUBAGENT_AUTO_EXIT === "1") return;
		const search = all.some(t => t.name === "tool_search" && t.reachesTools && t.exposure !== "hidden");
		const active = pi.getActiveTools(), add = search && !needed ? "tool_search" : name;
		if (!active.includes(add)) pi.setActiveTools([...active, add]);
	}
	pi.on("before_agent_start", event => enable("prompt" in event && event.prompt.startsWith('<skill name="solid-loop"')));
	pi.registerTool({
		name,
		exposure: "deferred",
		label: "Scoped check",
		description: "Create a check that comments on later edits adding a given text in given files, or preview which checks one added line would match.",
		parameters,
		async execute(_id, params: unknown, _signal, _onUpdate, ctx) {
			const { action, ...fields } = params as { action: string } & Creation & Preview;
			return { content: [{ type: "text", text: await run(checks, action, fields, ctx) }], details: undefined };
		},
	});
	pi.registerCommand("scoped-check", {
		description: "Create or preview a scoped check for edits",
		handler: async (args, ctx) => {
			try {
				const { action, fields } = parseCommand(args);
				ctx.ui.notify(await run(checks, action, fields, ctx), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error && error.message.includes(USAGE) ? error.message : messageOf(error), "error");
			}
		},
	});
	return (event: ToolResultEvent) => {
		if (event.toolName === "read" && !event.isError && /(?:^|[\\/])solid-loop[\\/](?:SKILL|playbooks[\\/]write-guard)\.md$/.test(String(event.input?.path))
			&& event.content.some(c => c.type === "text" && c.text.includes(name))) enable(true);
	};
}
