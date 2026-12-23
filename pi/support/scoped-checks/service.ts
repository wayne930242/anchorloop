import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import type { Addition } from "./delta.ts";
import { kindOf, messageOf, oneLine, physical, readRegular, toolTarget } from "./files.ts";
import { type Body, BODY_SUFFIX, parseBody, parseRoute, type Route, ROUTE_SUFFIX } from "./format.ts";
import { place, report } from "./report.ts";
import { checksDir, judgeRoutes, loadBody, loadRoutes, type Problem, type Subject, subjectOf, type Verdict } from "./routes.ts";
import { approvalOf, runApproved } from "./runner.ts";
import { type Checkout, hasChecks, type Layers, type Session, situate, type Source } from "./sources.ts";

// One service behind the edit result, the agent's tool and the person's command, so a preview answers with the matcher edits use.

const SOURCE_BYTES = 256 * 1024, RUNNERS_PER_EDIT = 4;

export interface Edit { path: string; additions: readonly Addition[]; /** The new text when the call holds it. */ text?: string; signal?: AbortSignal }
export interface Creation { root?: string; id?: string; path?: string; trigger?: string; fix?: string; package?: string; import?: string; runner?: string }
export interface Preview { target?: string; line?: string }
/** What an edit's checks found, and the problems of their configuration. */
interface Diagnosis { lines: string[]; problems: Problem[] }

const readSource = (path: string) => { const file = readRegular(path, SOURCE_BYTES); return file && "text" in file ? file.text : undefined; };
/** An optional field; models send an empty one for "none". */
const given = (value: string | undefined | null) => value || undefined;

export function scopedChecks(loadLayers: () => Promise<Layers>) {
	let loading: Promise<Layers> | undefined;
	/** The library, loaded once: Pi's module loader hands a second import of a module still loading its unfinished exports. A failed load is tried again. */
	const library = () => loading ??= loadLayers().catch((error: unknown) => { loading = undefined; throw error; });

	/** Configuration problems already reported by this session, each version of a file once: they match no particular edit. */
	const told = new Set<string>();
	const keyOf = ({ file, message, stamp }: Problem) => [file, stamp, message].join("\n");
	/** The findings, then the configuration problems not reported yet; one that did not fit stays for the next edit. */
	const tell = ({ lines, problems }: Diagnosis): string | undefined => {
		const fresh = problems.filter((problem) => !told.has(keyOf(problem)));
		if (!lines.length && !fresh.length) return undefined;
		const { text, kept } = report([...lines, ...fresh.map(({ file, message }) => `scoped checks: ${file} ${message}`)]);
		for (const problem of fresh.slice(0, Math.max(0, kept - lines.length))) told.add(keyOf(problem));
		return text;
	};

	/** Whether a check's approved runner decides it, and what it said. */
	async function decide(layers: Layers, body: Body, verdict: Verdict & { outcome: "selected" }, checkout: Checkout, sources: readonly Source[], signal?: AbortSignal) {
		if (body.runner === undefined) return "finding" as const;
		const approval = approvalOf(layers, body.runner, verdict.source, checkout, sources);
		return "unavailable" in approval ? approval : runApproved(approval, verdict.match, signal);
	}

	async function diagnose(session: Session, edit: Edit, path: string): Promise<Diagnosis> {
		const layers = await library(), { checkout, sources } = situate(layers, session, path);
		if (!checkout || !sources.length) return { lines: [], problems: [] };
		const subject = subjectOf(path, layers.logicalPath(path), checkout.root, edit.additions, () => edit.text ?? readSource(path));
		const { verdicts, problems } = judgeRoutes(sources, subject), shown = shownPath(path, session.cwd);
		let runners = 0;
		const lines = await Promise.all(verdicts.map(async (verdict) => {
			if (verdict.outcome === "duplicate") return `scoped checks: duplicate routes for ${verdict.route.id} are skipped: ${verdict.files.join(", ")}`;
			if (verdict.outcome !== "selected") return [];
			const body = loadBody(verdict.source, verdict.route.id), head = `scoped check ${verdict.route.id} ${place(shown, verdict.match.additions)}`;
			if ("message" in body) return `${head} unavailable: ${body.file} ${body.message}`;
			const outcome = body.runner !== undefined && ++runners > RUNNERS_PER_EDIT ? { unavailable: `an edit runs at most ${RUNNERS_PER_EDIT} runners` } : await decide(layers, body, verdict, checkout, sources, edit.signal);
			return outcome === "clean" ? [] : outcome === "finding" ? `${head}: ${body.fix}` : `${head} unavailable: ${outcome.unavailable}`;
		}));
		return { lines: [...new Set(lines.flat())], problems };
	}

	return {
		/** What the scoped checks say about a successful edit, or undefined. It never throws. */
		async check(session: Session, edit: Edit): Promise<string | undefined> {
			if (!edit.additions.length) return undefined;
			const path = physical(edit.path);
			try { return tell(await diagnose(session, edit, path)); } catch (error) {
				return hasChecks([dirname(path), session.cwd]) ? tell({ lines: [], problems: [{ file: "", message: `did not run: ${messageOf(error)}`, stamp: "" }] }) : undefined;
			}
		},

		/** Writes a check's two data files at a trusted root, never over an existing check, and returns what was made. */
		async create(session: Session, input: Creation): Promise<string> {
			const route: Route = parseRoute(defined({ id: input.id, path: input.path, trigger: input.trigger, package: given(input.package), import: given(input.import) }));
			const body: Body = parseBody(defined({ fix: input.fix === undefined ? undefined : oneLine(input.fix), runner: given(input.runner) }));
			if (!input.root) throw new Error('"root" must name the folder the check belongs to');
			const root = physical(toolTarget(input.root, session.cwd)), layers = await library(), here = situate(layers, session, physical(session.cwd)), there = situate(layers, session, root);
			const source = [...there.sources, ...here.sources].find((candidate) => candidate.root === root);
			if (!source || !here.checkout) throw new Error(`${root} is neither the session's trusted checkout nor a trusted layer that applies to it${[...new Set([...here.notes, ...there.notes])].map((note) => `; ${note}`).join("")}`);
			const dir = checksDir(source), files = { route: join(dir, route.id + ROUTE_SUFFIX), body: join(dir, route.id + BODY_SUFFIX) };
			for (const folder of [dirname(dir), dir]) {
				if (kindOf(folder) === "missing") mkdirSync(folder);
				if (kindOf(folder) !== "folder") throw new Error(`${folder} is a link or no folder`);
			}
			const existing = loadRoutes(source).routes.find((entry) => entry.route.id === route.id)?.file ?? Object.values(files).find((file) => kindOf(file) !== "missing");
			if (existing) throw new Error(`check "${route.id}" already exists: ${existing}`);
			writeFileSync(files.body, `${JSON.stringify(body, null, 2)}\n`, { flag: "wx" });
			try { writeFileSync(files.route, `${JSON.stringify(route, null, 2)}\n`, { flag: "wx" }); } catch (error) { rmSync(files.body); throw error; }
			const approval = body.runner === undefined ? undefined : approvalOf(layers, body.runner, source, here.checkout, [...there.sources, ...here.sources]);
			return [`Created check ${route.id}, which applies from the next edit:`, `- ${files.route}`, `- ${files.body}`, ...(approval && "unavailable" in approval ? [`Unavailable until the user approves it: ${approval.unavailable}`] : [])].join("\n");
		},

		/** Explains each check for one added line at a target, without running anything. */
		async preview(session: Session, input: Preview): Promise<string> {
			const { target, line } = input;
			if (!target) throw new Error('"target" must name a file');
			if (!line || /[\r\n]/.test(line)) throw new Error('"line" must be one sample added line');
			const path = physical(toolTarget(target, session.cwd)), layers = await library(), { checkout, sources, notes } = situate(layers, session, path);
			const subject: Subject = subjectOf(path, layers.logicalPath(path), checkout?.root ?? dirname(path), [{ line: 1, text: line }], () => `${kindOf(path) === "missing" ? "" : readSource(path) ?? ""}\n${line}`);
			const { verdicts, problems } = judgeRoutes(sources, subject);
			const explain = (verdict: Verdict): string => {
				if (verdict.outcome === "rejected") return `rejected by ${verdict.reason}`;
				if (verdict.outcome === "shadowed") return `replaced by the inner check of ${verdict.by}`;
				if (verdict.outcome === "duplicate") return `skipped as a duplicate: ${verdict.files.join(", ")}`;
				const body = loadBody(verdict.source, verdict.route.id);
				if ("message" in body) return `matches, but ${body.file} ${body.message}`;
				if (body.runner === undefined || !checkout) return `matches: ${body.fix}`;
				const approval = approvalOf(layers, body.runner, verdict.source, checkout, sources);
				return "unavailable" in approval ? `matches, but is unavailable: ${approval.unavailable}` : `matches; runner "${body.runner}" is approved and was not run: ${body.fix}`;
			};
			const lines = [...verdicts.map((verdict) => `- ${verdict.route.id} (${verdict.source.root}): ${explain(verdict)}`), ...problems.map(({ file, message }) => `- ${file} ${message}`), ...notes.map((note) => `- ${note}`)];
			return [`Checks for ${shownPath(path, session.cwd)}:`, ...(lines.length ? lines.map(oneLine) : ["- none"])].join("\n");
		},
	};
}

const defined = (fields: Record<string, string | undefined>) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
/** The path as the built-in validators show it: relative to the session's folder when it is inside. */
const shownPath = (path: string, cwd: string) => { const rel = relative(physical(cwd), path); return rel.startsWith("..") || isAbsolute(rel) ? path : rel; };
export type ScopedChecks = ReturnType<typeof scopedChecks>;
