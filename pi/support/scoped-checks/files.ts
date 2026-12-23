import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** A small file's text, or why it was not read; `stamp` changes with the file. */
export type FileText = { text: string; stamp: string } | { error: string; stamp: string };

/** Reads a regular file of at most `limit` bytes without following a link at `path`; undefined when nothing is there. */
export function readRegular(path: string, limit: number): FileText | undefined {
	let descriptor: number | undefined, stamp = "";
	try {
		if (!lstatSync(path).isFile()) return { error: "not a regular file", stamp };
		descriptor = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
		const stat = fstatSync(descriptor);
		stamp = `${stat.mtimeMs}:${stat.size}`;
		if (!stat.isFile()) return { error: "not a regular file", stamp };
		if (stat.size > limit) return { error: `larger than ${limit} bytes`, stamp };
		const buffer = Buffer.alloc(stat.size + 1);
		let length = 0;
		for (let read = -1; read !== 0 && length < buffer.length; length += read) read = readSync(descriptor, buffer, length, buffer.length - length, null);
		return length > stat.size ? { error: "changed while it was read", stamp } : { text: buffer.toString("utf8", 0, length), stamp };
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		return code === "ENOENT" || code === "ENOTDIR" ? undefined : { error: `unreadable (${code ?? "error"})`, stamp };
	} finally {
		if (descriptor !== undefined) closeSync(descriptor);
	}
}

/** `path` with links resolved; the part that does not exist yet is kept as written. */
export function physical(path: string): string {
	const tail: string[] = [], full = resolve(path);
	for (let dir = full; ; dir = dirname(dir)) {
		try { return join(realpathSync.native(dir), ...tail); } catch { if (dirname(dir) === dir) return full; }
		tail.unshift(basename(dir));
	}
}

/** `path` relative to `root` with forward slashes, or undefined when it is not at or below it. */
export function inside(path: string, root: string): string | undefined {
	const rel = relative(root, path);
	return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? undefined : rel.split(sep).join("/");
}

/** The absolute path a tool's `path` argument names, read as Pi's edit and write read it. */
export function toolTarget(path: string, cwd: string): string {
	if (path.startsWith("file://")) return fileURLToPath(path);
	return resolve(cwd, path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path);
}

/** What is at `path` itself: a link is a link. */
export function kindOf(path: string): "missing" | "folder" | "other" {
	try { return lstatSync(path).isDirectory() ? "folder" : "other"; } catch (error) { return ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "") ? "missing" : "other"; }
}

/** `text` on one line, without control or invisible formatting characters. */
export const oneLine = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
export const messageOf = (error: unknown) => oneLine(error instanceof Error ? error.message : String(error)).slice(0, 300);
