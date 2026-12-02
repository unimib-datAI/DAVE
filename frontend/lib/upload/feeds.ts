// In-memory state shared by the upload job loop (server/routers/document.ts,
// `createUploadJob`) and the raw file upload route (pages/api/upload/file.ts).
//
// Kept on globalThis: Next may load an API route and the tRPC router as
// separate module instances, and both must see the same feeds.

/**
 * A job's files arrive one HTTP request per file, as raw bytes (the browser
 * cannot turn a large file into a JSON request body - "allocation size
 * overflow" in Firefox for files of ~100-200 MB). The job's loop takes them
 * from this feed in order, waiting for the next one when it has not arrived
 * yet; a file's content is dropped as soon as it is taken. If the browser
 * stops sending (tab closed, network lost) the loop gives up after
 * UPLOAD_FEED_TIMEOUT_MS and marks the missing files as failed.
 */
export const UPLOAD_FEED_TIMEOUT_MS = 10 * 60 * 1000;

export type FeedFile = { fileName: string; content: string };

export class UploadFileFeed {
  private files: FeedFile[] = [];
  private ended = false;
  private wake: (() => void) | null = null;
  /** Files pushed so far: the index the next file must have. */
  received = 0;

  /**
   * @param userId  owner of the job, checked when files are added
   * @param total   number of files the job expects
   */
  constructor(readonly userId: string, readonly total: number) {}

  push(files: FeedFile[]) {
    this.files.push(...files);
    this.received += files.length;
    if (this.received >= this.total) this.ended = true;
    this.wake?.();
  }

  /** Stops waiting (job cancelled). */
  close() {
    this.ended = true;
    this.wake?.();
  }

  /** The next file, or null if no more will come (ended or timed out). */
  async next(): Promise<FeedFile | null> {
    while (this.files.length === 0) {
      if (this.ended) return null;
      const arrived = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), UPLOAD_FEED_TIMEOUT_MS);
        this.wake = () => {
          clearTimeout(timer);
          resolve(true);
        };
      });
      this.wake = null;
      if (!arrived) return null;
    }
    return this.files.shift()!;
  }
}

const g = globalThis as any;
/** Feeds of the jobs whose files are still arriving or being processed. */
export const uploadFeeds: Map<string, UploadFileFeed> = (g.__daveUploadFeeds ??= new Map());
/**
 * Jobs the user cancelled: the loop stops before its next file. See
 * `cancelUploadJob` in server/routers/document.ts.
 */
export const cancelledUploadJobIds: Set<string> = (g.__daveCancelledUploadJobs ??= new Set());
