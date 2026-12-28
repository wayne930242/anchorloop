/**
 * pi extension: validates the file after each write and edit tool result and
 * appends the suggestions to the model-visible result content. The checks run
 * in-process (pi/support/validators.ts), so no Python is needed on any platform.
 * Scoped checks (pi/support/scoped-checks/) follow for the lines the call added.
 */

import type { ExtensionAPI, ToolResultEvent } from "@earendil-works/pi-coding-agent";
import { type Addition, patchAdditions, writeAdditions } from "./support/scoped-checks/delta.ts";
import { physical, toolTarget } from "./support/scoped-checks/files.ts";
import { preimages } from "./support/scoped-checks/preimages.ts";
import { scopedChecks } from "./support/scoped-checks/service.ts";
import type { Layers } from "./support/scoped-checks/sources.ts";
import { registerSurfaces, sessionOf } from "./support/scoped-checks/surface.ts";
import { validateFile } from "./support/validators.ts";

function validate(filePath: string, cwd: string): string | undefined {
	try {
		return validateFile(filePath, cwd);
	} catch (error) {
		return `validator did not run: ${error instanceof Error ? error.message : String(error)}`;
	}
}

const mutates = (name: string): name is "edit" | "write" => name === "edit" || name === "write";

export interface Options {
	/** Loads pi-layers' library; only then can a missing or broken one leave the built-in validators running. */
	loadLayers?: () => Promise<Layers>;
}

export default function (pi: ExtensionAPI, { loadLayers = () => import("pi-layers") }: Options = {}) {
	const checks = scopedChecks(loadLayers), writes = preimages();
	const onSkillRead = registerSurfaces(pi, checks);

	/** The physical path a call names and the lines it added, or undefined when they cannot be told. */
	function changed(event: ToolResultEvent, cwd: string): { path: string; additions: Addition[]; text?: string } | undefined {
		try {
			const path = physical(toolTarget(String(event.input.path), cwd));
			if (event.toolName === "edit") {
				const additions = patchAdditions((event.details as { patch?: unknown } | undefined)?.patch);
				return additions && { path, additions };
			}
			const before = writes.take(event.toolCallId, path), text = event.input.content;
			return before && typeof text === "string" ? { path, text, additions: writeAdditions(before.text, text) } : undefined;
		} catch {
			return undefined;
		}
	}

	pi.on("tool_call", (event, ctx) => {
		const { path } = event.input as Record<string, unknown>;
		if (!mutates(event.toolName) || typeof path !== "string") return;
		// An error here would block the call; a path that cannot be read as one leaves no preimage.
		try { writes.begin(event.toolCallId, event.toolName, physical(toolTarget(path, ctx.cwd))); } catch { /* No scoped checks for this call. */ }
	});
	pi.on("tool_execution_end", (event) => writes.end(event.toolCallId));
	pi.on("session_shutdown", () => writes.clear());

	pi.on("tool_result", async (event, ctx) => {
		if (event.toolName === "read" || event.toolName === "bash") return onSkillRead(event);
		if (event.isError || !mutates(event.toolName)) return;
		const filePath = event.input.path;
		if (typeof filePath !== "string") return;
		const change = changed(event, ctx.cwd);
		writes.end(event.toolCallId);
		const advice = [validate(filePath, ctx.cwd), change && await checks.check(sessionOf(ctx), { ...change, signal: ctx.signal })].filter((text) => text !== undefined);
		if (!advice.length) return;
		return { content: [...event.content, ...advice.map((text) => ({ type: "text" as const, text }))] };
	});
}
