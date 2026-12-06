import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { loadCredentials, type Credentials } from './credentials.ts';
import { checkLimits, countText, LIMITS, type Target } from './limits.ts';
import { saveDraft, textFor } from './drafts.ts';
import { publishDraft, deletePost } from './publish.ts';
import { toolResult } from './tools.ts';
import { recentBluesky, repliesBluesky } from './bluesky.ts';
import { recentMastodon, repliesMastodon } from './mastodon.ts';

let creds: Credentials;
try {
  creds = loadCredentials();
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const TARGETS = ['bluesky', 'mastodon'] as const;
const target = z.enum(TARGETS);
const safe = (fn: (a: any) => Promise<unknown> | unknown) => (a: any) => toolResult(creds, () => fn(a));

const server = new McpServer({ name: 'social', version: '0.1.0' });

server.registerTool(
  'draft_post',
  {
    description: 'Create a draft and return an exact per-target preview. Posts nothing. Show the preview to the owner and publish only after they approve it in chat.',
    inputSchema: {
      text: z.string(),
      textByTarget: z.partialRecord(target, z.string()).optional(),
      targets: z.array(target).min(1).default(['bluesky', 'mastodon']),
      images: z.array(z.object({ path: z.string().describe('absolute path'), alt: z.string() })).max(10).default([]),
    },
  },
  safe((a) => {
    const unavailable: string[] = [];
    const targets = [...new Set(a.targets as Target[])];
    const usable = targets.filter((t) => (creds[t] ? true : (unavailable.push(`${t}: ${creds.reasons[t] ?? 'not configured'}`), false)));
    if (!usable.length) throw new Error(`No requested target is configured: ${unavailable.join(', ')} unavailable.`);
    const errors = usable.flatMap((t) => checkLimits(a.textByTarget?.[t] ?? a.text, a.images, t));
    if (errors.length) throw new Error('Draft refused: ' + errors.join('; '));
    const draftInput = { text: a.text, textByTarget: a.textByTarget, targets: usable, images: a.images };
    const { id, hash } = saveDraft(draftInput);
    const preview = Object.fromEntries(
      usable.map((t) => {
        const text = textFor(draftInput, t);
        return [t, { text, count: `${countText(text, t)}/${LIMITS[t].text} ${t === 'bluesky' ? 'graphemes' : 'characters'}`, images: a.images.map((i: any) => ({ file: basename(i.path), bytes: statSync(i.path).size, alt: i.alt })) }];
      }),
    );
    return { id, hash, unavailable, preview };
  }),
);

server.registerTool(
  'publish_post',
  { description: 'Publish the stored draft with this id and hash. Only after the owner approved this exact draft in chat.', inputSchema: { id: z.string(), hash: z.string() } },
  safe(async (a) => publishDraft(a.id, a.hash, creds)),
);

const pick = <T>(t: Target, bsky: () => T, masto: () => T): T => {
  if (!creds[t]) throw new Error(`${t} is not configured.`);
  return t === 'bluesky' ? bsky() : masto();
};

server.registerTool(
  'recent_posts',
  { description: "List the account's recent posts.", inputSchema: { target } },
  safe((a) => pick(a.target, () => recentBluesky(creds.bluesky!), () => recentMastodon(creds.mastodon!))),
);

server.registerTool(
  'delete_post',
  { description: "Delete one of the configured account's own posts by URL. Ask the owner first.", inputSchema: { url: z.string().url() } },
  safe((a) => deletePost(a.url, creds)),
);

server.registerTool(
  'read_replies',
  { description: 'Read replies and mentions (read-only).', inputSchema: { target, since: z.string().optional().describe('ISO date') } },
  safe((a) => pick(a.target, () => repliesBluesky(creds.bluesky!, a.since), () => repliesMastodon(creds.mastodon!, a.since))),
);

await server.connect(new StdioServerTransport());
