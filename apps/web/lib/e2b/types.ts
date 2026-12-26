import type { NotebookCellOutput } from '@agiworkforce/types';

export interface ExecutionResult {
  ok: boolean;
  output: string;
  error?: string;
  pngResults?: string[];
  outputs?: NotebookCellOutput[];
  /** The call never ran because the capability was not available for the turn. */
  unavailable?: boolean;
  overflow?: { kept: string; totalChars: number };
  /** Page images for the model to look at; never shown to the person or saved as charts. */
  pageImages?: RenderedPageImage[];
}

export interface RenderedPageImage {
  page: number;
  mimeType: 'image/png';
  base64: string;
}

export interface SandboxFileEntry {
  path: string;
  name: string;
  isDir: boolean;
  byteSize: number;
  modifiedAt?: string;
}

export interface CommandExecutionResult extends ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface E2BGitExecutor {
  clone(input: {
    url: string;
    path: string;
    branch?: string;
    depth?: number;
    username?: string;
    password?: string;
    timeoutMs?: number;
  }): Promise<CommandExecutionResult>;
  /** Creates the branch and checks it out, so later commits land on it. */
  createBranch(input: { path: string; branch: string }): Promise<CommandExecutionResult>;
  add(input: { path: string; all?: boolean; files?: string[] }): Promise<CommandExecutionResult>;
  restore(input: { path: string; files: string[] }): Promise<CommandExecutionResult>;
  remove(input: { path: string; files: string[] }): Promise<CommandExecutionResult>;
  clean(input: { path: string; files: string[] }): Promise<CommandExecutionResult>;
  /** The branch currently checked out, which after a clone is what it cloned. */
  currentBranch(input: { path: string }): Promise<CommandExecutionResult>;
  /** Porcelain status of the working tree, including untracked files. */
  status(input: { path: string }): Promise<CommandExecutionResult>;
  /**
   * Unified diff of the working tree against `baseRef`, or against the last
   * commit when no base is given. Reads only: it stages nothing and commits
   * nothing, so untracked files are absent here and appear in `status`.
   */
  diff(input: { path: string; baseRef?: string }): Promise<CommandExecutionResult>;
  /** With `only`, commits just those paths as they are in the working tree and leaves the rest of the index alone. */
  commit(input: {
    path: string;
    message: string;
    authorName?: string;
    authorEmail?: string;
    only?: readonly string[];
  }): Promise<CommandExecutionResult>;
  push(input: {
    path: string;
    remote?: string;
    branch?: string;
    username?: string;
    password?: string;
    timeoutMs?: number;
  }): Promise<CommandExecutionResult>;
}

export interface StagedStorageFile {
  path: string;
  byteSize: number;
}

export type StagedStorageRecord = Readonly<Record<string, StagedStorageFile>>;

export interface StagedStorageMemory {
  load(): Promise<StagedStorageRecord>;
  /** `forget` names entries another executor may have saved that this save must not bring back. */
  save(record: StagedStorageRecord, forget?: readonly string[]): Promise<void>;
}

/** A read that never takes more than its cap, a non-regular file or past its signal. */
export type BoundedFileRead =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: 'missing' | 'not_regular' | 'too_large' | 'stopped' };

/**
 * One workspace read, carried in its own return value so concurrent reads on
 * one sandbox cannot see each other's failure. `failed` holds the fixed step
 * sentence for the cause (unreachable, timed out, ended), never the SDK text.
 */
export type SandboxReadOutcome<T> =
  | { readonly status: 'found'; readonly value: T }
  | { readonly status: 'missing' }
  | { readonly status: 'failed'; readonly failure: ExecutionResult };

export interface E2BExecutor {
  runCode(input: {
    language: string;
    code: string;
    signal?: AbortSignal;
  }): Promise<ExecutionResult>;
  writeFile(input: {
    path: string;
    content: string;
    encoding?: 'utf8' | 'base64';
  }): Promise<ExecutionResult>;
  writeFileStream?(input: {
    path: string;
    content: ReadableStream<Uint8Array>;
    signal: AbortSignal;
  }): Promise<ExecutionResult>;
  removeFile?(path: string, options?: { requestTimeoutMs?: number }): Promise<ExecutionResult>;
  storageStaging?: StagedStorageMemory;
  createFolder(input: { path: string }): Promise<ExecutionResult>;
  runCommand?(input: {
    command: string;
    cwd?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<CommandExecutionResult>;
  git?: E2BGitExecutor;
  listFiles?(path: string): Promise<SandboxFileEntry[] | null>;
  readFileBytes?(path: string): Promise<Uint8Array | null>;
  readFileBounded?(
    path: string,
    options: { maxBytes: number; signal: AbortSignal },
  ): Promise<BoundedFileRead>;
  /** listFiles, telling a folder that is not there apart from a listing that failed. */
  listFilesOutcome?(path: string): Promise<SandboxReadOutcome<SandboxFileEntry[]>>;
  /** readFileBytes, telling a file that is not there apart from a read that failed. */
  readFileOutcome?(path: string): Promise<SandboxReadOutcome<Uint8Array>>;
  pause?(): Promise<void>;
  dispose(): Promise<void>;
}

export const MAX_EXECUTION_OUTPUT_BYTES = 100_000;
/** How many files made in the sandbox one reply carries; the rest are named, not attached. */
export const MAX_ATTACHED_SANDBOX_FILES = 8;
export const CODE_RUN_STOPPED_MESSAGE =
  'The run was stopped. Stopping restarts the code session, so values that earlier code in this chat defined are gone.';
export const MAX_KEPT_TOOL_OUTPUT_CHARS = 900_000;
