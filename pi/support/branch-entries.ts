/** The shapes of the session branch entries the close guard reads (pi/close-guard.ts), and the text of a message. */
import type { LedgerTask } from "./close-guard-rules.ts";

export type Part = { type?: string; text?: string; id?: string; name?: string; arguments?: Record<string, unknown> };
export type Message = { role?: string; content?: unknown; toolCallId?: string; isError?: boolean; structuredContent?: { exit_code?: unknown } };
type Outcome = { monitorId?: unknown; exitCode?: unknown };
export type Entry = { type?: string; id?: string; customType?: string; details?: { change?: unknown; scopes?: unknown; evidenceKey?: string; monitorOutcome?: Outcome; notifications?: { monitorOutcome?: Outcome }[] };
	data?: { v?: number; tasks?: LedgerTask[] }; message?: Message };

export const partsOf = (message: Message): Part[] => (Array.isArray(message.content) ? (message.content as Part[]) : []);
export const textOf = (message: Message) => typeof message.content === "string" ? message.content : partsOf(message).map(p => p.type === "text" ? p.text ?? "" : "").join("\n");
