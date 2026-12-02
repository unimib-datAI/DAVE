// One file of an upload job, sent as the raw request body:
//   POST /api/upload/file?jobId=<id>&index=<i>&name=<file name>
//
// The job is created first with `document.createUploadJob` (names only), then
// the browser posts each file here, in order. Raw bytes instead of a tRPC JSON
// body: the browser streams the File from disk and never builds a JavaScript
// string of it, which fails for large files ("allocation size overflow" in
// Firefox at ~100-200 MB). See hooks/upload/useUploadJobs.ts.
//
// Responds { accepted: true }, or { accepted: false } when the job no longer
// takes files (cancelled, finished or timed out) so the browser stops sending.

import type { NextApiRequest, NextApiResponse } from 'next';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '../auth/[...nextauth]';
import { getRequestUser } from '@/lib/documentsBackend/keycloakAuth';
import { uploadFeeds, cancelledUploadJobIds } from '@/lib/upload/feeds';

export const config = {
  api: {
    bodyParser: false, // the body is read as a raw stream below
    responseLimit: false,
  },
};

/**
 * Largest file accepted. The server turns it into one string (and a JSON
 * document is then parsed whole), so it must stay well under V8's string
 * limit (~512 M characters).
 */
const MAX_FILE_BYTES = 450 * 1024 * 1024;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const jobId = String(req.query.jobId ?? '');
  const index = Number(req.query.index);
  const fileName = String(req.query.name ?? '');
  if (!jobId || !Number.isInteger(index) || index < 0 || !fileName) {
    return res.status(400).json({ error: 'jobId, index and name are required' });
  }

  try {
    // Same identity as createUploadJob: the session's token (none when auth
    // is disabled, which getRequestUser maps to the anonymous user).
    let token: string | undefined;
    if (process.env.NEXT_PUBLIC_USE_AUTH !== 'false') {
      const session = (await getServerSession(req, res, authOptions)) as any;
      token = session?.accessToken;
      if (!token) return res.status(401).json({ error: 'Unauthorized' });
    }
    const user = await getRequestUser(token);

    const feed = uploadFeeds.get(jobId);
    if (!feed || cancelledUploadJobIds.has(jobId)) {
      req.resume(); // discard the body
      return res.status(200).json({ accepted: false });
    }
    if (feed.userId !== user.sub) {
      req.resume();
      return res.status(403).json({ error: 'Access denied' });
    }
    if (index !== feed.received) {
      req.resume();
      return res
        .status(409)
        .json({ error: `Expected file ${feed.received}, got ${index}` });
    }

    // Read the body, refusing anything over the limit.
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      if (size > MAX_FILE_BYTES) {
        return res.status(413).json({
          error: `File too large (max ${MAX_FILE_BYTES / 1024 / 1024} MB)`,
        });
      }
      parts.push(part as Buffer);
    }
    const content = Buffer.concat(parts).toString('utf-8');

    // The job may have been cancelled while the file was arriving.
    if (cancelledUploadJobIds.has(jobId) || uploadFeeds.get(jobId) !== feed) {
      return res.status(200).json({ accepted: false });
    }
    feed.push([{ fileName, content }]);
    return res.status(200).json({ accepted: true });
  } catch (error: any) {
    console.error(`[upload ${jobId}] receiving file ${index} failed:`, error);
    return res.status(500).json({ error: error?.message ?? 'Upload failed' });
  }
}
