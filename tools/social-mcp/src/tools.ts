import { redact, type Credentials } from './credentials.ts';

export interface ToolResult {
  [x: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError: boolean;
}

/** Runs a tool body; any error message is scrubbed of known secrets before it leaves. */
export async function toolResult(creds: Credentials, fn: () => Promise<unknown> | unknown): Promise<ToolResult> {
  try {
    const v = await fn();
    return { content: [{ type: 'text', text: redact(typeof v === 'string' ? v : JSON.stringify(v, null, 2), creds) }], isError: false };
  } catch (e) {
    return { content: [{ type: 'text', text: redact((e as Error).message, creds) }], isError: true };
  }
}
