/**
 * Hook for submitting background upload jobs and reading tracked job state.
 *
 * Submission just hands file contents to the server and gets a jobId back —
 * all the actual processing (annotation pipeline, document creation) runs
 * server-side, independent of this browser tab. See
 * server/routers/document.ts `createUploadJob` for the background loop, and
 * `useUploadJobStream` for how progress is read back.
 */

import { useCallback, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useMutation } from '@/utils/trpc';
import {
  uploadJobIdsAtom,
  uploadJobsMapAtom,
  trackUploadJobAtom,
  untrackUploadJobAtom,
} from '@/atoms/uploadJobs';
import { UploadJob } from '@/lib/upload/types';

export interface SubmitUploadJobInput {
  collectionId: string;
  uploadType: 'json' | 'txt';
  files: Array<{ fileName: string; content: string }>;
  token: string;
  refreshToken?: string;
  configurationId?: string;
  toAnonymize?: boolean;
  anonymizeTypes?: string[];
}

/**
 * Largest file accepted, checked before anything is sent. Must match
 * MAX_FILE_BYTES in pages/api/upload/file.ts: the server holds a file as one
 * string, which must stay well under V8's string limit.
 */
const MAX_FILE_BYTES = 450 * 1024 * 1024;

export function useUploadJobs() {
  const jobIds = useAtomValue(uploadJobIdsAtom);
  const jobsMap = useAtomValue(uploadJobsMapAtom);
  const trackJob = useSetAtom(trackUploadJobAtom);
  const untrackJob = useSetAtom(untrackUploadJobAtom);

  const createUploadJobMutation = useMutation(['document.createUploadJob']);
  const dismissUploadJobMutation = useMutation(['document.dismissUploadJob']);
  const cancelUploadJobMutation = useMutation(['document.cancelUploadJob']);

  const submitUploadJob = useCallback(
    async (input: SubmitUploadJobInput): Promise<string> => {
      const result = await createUploadJobMutation.mutateAsync({
        collectionId: input.collectionId,
        uploadType: input.uploadType,
        files: input.files,
        token: input.token,
        refreshToken: input.refreshToken,
        configurationId: input.configurationId,
        toAnonymize: input.toAnonymize,
        anonymizeTypes: input.anonymizeTypes,
      });
      trackJob(result.jobId);
      return result.jobId as string;
    },
    [createUploadJobMutation, trackJob]
  );

  // Submits browser File objects as ONE upload job. The job is created with
  // the file names only; then each file is posted to /api/upload/file as the
  // raw request body (pages/api/upload/file.ts), one at a time, in order.
  // The browser streams the bytes from disk and never builds a JavaScript
  // string of them: putting file contents in a tRPC JSON body fails for large
  // files ("allocation size overflow" in Firefox, already at ~200 MB). The
  // server processes each file as soon as it arrives.
  const [isSending, setIsSending] = useState(false);
  const submitUploadFiles = useCallback(
    async (
      input: Omit<SubmitUploadJobInput, 'files'> & { files: File[] }
    ): Promise<string> => {
      const tooBig = input.files.filter((f) => f.size > MAX_FILE_BYTES);
      if (tooBig.length > 0) {
        throw new Error(
          `File too large to upload (max ${MAX_FILE_BYTES / 1024 / 1024} MB): ` +
            tooBig.map((f) => `${f.name} (${Math.round(f.size / 1024 / 1024)} MB)`).join(', ')
        );
      }

      setIsSending(true);
      let jobId: string | undefined;
      try {
        const result = await createUploadJobMutation.mutateAsync({
          collectionId: input.collectionId,
          uploadType: input.uploadType,
          files: [],
          fileNames: input.files.map((f) => f.name),
          token: input.token,
          refreshToken: input.refreshToken,
          configurationId: input.configurationId,
          toAnonymize: input.toAnonymize,
          anonymizeTypes: input.anonymizeTypes,
        });
        jobId = result.jobId as string;
        trackJob(jobId);

        const basePath =
          process.env.NEXT_PUBLIC_BASE_PATH === '/'
            ? ''
            : process.env.NEXT_PUBLIC_BASE_PATH || '';
        for (let i = 0; i < input.files.length; i++) {
          const file = input.files[i];
          const params = new URLSearchParams({ jobId, index: String(i), name: file.name });
          const res = await fetch(`${basePath}/api/upload/file?${params}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: file, // streamed from disk by the browser
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(`Uploading "${file.name}" failed: ${body.error ?? res.status}`);
          }
          if (!body.accepted) break; // cancelled meanwhile: stop sending
        }
        return jobId;
      } catch (error) {
        // Part of the files never reached the job: cancel it rather than
        // leave it waiting for them.
        if (jobId) {
          cancelUploadJobMutation.mutateAsync({ jobId, token: input.token }).catch(() => undefined);
        }
        throw error;
      } finally {
        setIsSending(false);
      }
    },
    [createUploadJobMutation, cancelUploadJobMutation, trackJob]
  );

  const dismissJob = useCallback(
    async (jobId: string, token: string) => {
      untrackJob(jobId);
      try {
        await dismissUploadJobMutation.mutateAsync({ jobId, token });
      } catch {
        // best-effort — the job is already untracked client-side
      }
    },
    [dismissUploadJobMutation, untrackJob]
  );

  // Cancels a still-running job. Unlike `dismissJob`, this keeps the job
  // tracked so its (now 'cancelled') terminal state stays visible — the
  // live stream (see useUploadJobStream) picks up the status change and
  // the user can dismiss it afterwards like any other finished job.
  const cancelJob = useCallback(
    async (jobId: string, token: string) => {
      await cancelUploadJobMutation.mutateAsync({ jobId, token });
    },
    [cancelUploadJobMutation]
  );

  const jobs: UploadJob[] = jobIds
    .map((id) => jobsMap[id])
    .filter((job): job is UploadJob => Boolean(job));

  return {
    jobIds,
    jobs,
    submitUploadJob,
    submitUploadFiles,
    dismissJob,
    cancelJob,
    // True until every batch of the last submitted upload is sent.
    isSubmitting: createUploadJobMutation.isLoading || isSending,
  };
}
