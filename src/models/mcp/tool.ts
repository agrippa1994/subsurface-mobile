// AI-generated (Claude)
import type {
  CsvExportOptions,
  Dive,
  DivePatch,
  DiveSite,
  DiveSummary,
  GradientFactors,
  StatsFilter,
  StatsSummary,
} from '../index';
import type { AttachmentKind } from '@/models/attachments';
import type { Equipment, Configuration } from '@/models/inventory';
import type { Packing } from '@/models/packing';
import type { Json } from './format';
import { inputSchema, parseArgs, ToolArgumentError, type Args, type Params } from './args';

type Awaitable<T> = T | Promise<T>;

export type UploadResult =
  { uploadId: string; nextOffset: number } | { equipmentId: string; path: string; size: number };
export type AttachmentRead = {
  path: string;
  size: number;
  offset: number;
  data: string;
  nextOffset: number | null;
};
export type AttachmentUpload = {
  equipmentId: string;
  kind: AttachmentKind;
  data: string;
  uploadId?: string;
  offset: number;
  more: boolean;
};

/** What the tools read from. In the app, the ssrf-core module. */
export type McpLogbook = {
  assertSession(): void;
  canWrite(): boolean;
  uploadAttachment(args: AttachmentUpload): Promise<UploadResult>;
  readAttachment(id: string, path: string, offset: number, length: number): AttachmentRead;
  removeAttachment(
    id: string,
    path: string,
  ): Promise<{ equipmentId: string; path: string; deleted: boolean }>;
  packing: {
    read(): {
      revision: string;
      packing: Packing[];
      items: Equipment[];
      configurations: Configuration[];
    };
    newId(): string;
    save(revision: string, packing: Packing[]): Promise<void>;
  };
  equipment(): { items: Equipment[]; configurations: Configuration[] };
  saveItem(fields: Partial<Equipment>, id?: string): Promise<Equipment>;
  editDives(changes: { id: number; patch: DivePatch }[]): Promise<Dive[]>;
  /** Every dive, or those the filter matches. */
  listDives(filter?: StatsFilter): Awaitable<DiveSummary[]>;
  getDive(id: number): Awaitable<Dive>;
  listDiveSites(): Awaitable<DiveSite[]>;
  getStatistics(filter?: StatsFilter): Awaitable<StatsSummary>;
  /** The file `exportDiveCSV` writes, as text. */
  exportDiveCsv(id: number, options: CsvExportOptions): Awaitable<string>;
  /** The gradient factors the app plots with, the default for the computed profile. */
  gradientFactors(): GradientFactors;
};

/** Structured data (sent as JSON and `structuredContent`), or plain text (the CSV exports). */
export type ToolOutput = Json | string;

export type McpTool = {
  name: string;
  title: string;
  description: string;
  write?: boolean;
  inputSchema: Record<string, unknown>;
  /** Checks `args` against the tool's parameters and runs it. */
  call(args: Record<string, unknown>, logbook: McpLogbook): Promise<ToolOutput>;
};

/** Default annotations for queries. */
export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

function requireKeys<P extends Params, K extends keyof P>(
  args: Args<P>,
  keys: readonly K[],
): asserts args is Args<P> & Required<Pick<Args<P>, K>> {
  for (const key of keys)
    if (args[key] === undefined) throw new ToolArgumentError('Missing ' + String(key));
}

export function defineTool<const P extends Params, K extends keyof P = never>(spec: {
  name: string;
  title: string;
  description: string;
  params: P;
  write?: boolean;
  required?: readonly K[];
  run(args: Args<P> & Required<Pick<Args<P>, K>>, logbook: McpLogbook): Awaitable<ToolOutput>;
}): McpTool {
  return {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    write: spec.write,
    inputSchema: { ...inputSchema(spec.params), required: spec.required ?? [] },
    call: async (args, logbook) => {
      const parsed = parseArgs(spec.params, args);
      requireKeys<P, K>(parsed, spec.required ?? []);
      return spec.run(parsed, logbook);
    },
  };
}

export const field = (description: string) => ({ type: 'string', description }) as const;
export const integer = (description: string, minimum = 0, maximum = 2147483647) =>
  ({ type: 'integer', description, minimum, maximum }) as const;
