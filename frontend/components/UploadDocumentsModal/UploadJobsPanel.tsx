import { Progress } from '@heroui/react';
import { FiX } from '@react-icons/all-files/fi/FiX';

type UploadJob = {
  jobId: string;
  uploadType: string;
  status: string;
  error?: string;
  statistics: {
    total: number;
    completed: number;
    failed: number;
  };
};

type UploadJobsPanelProps = {
  jobs: UploadJob[];
  onCancelJob: (jobId: string) => void;
  onDismissJob: (jobId: string) => void;
};

const UploadJobsPanel = ({
  jobs,
  onCancelJob,
  onDismissJob,
}: UploadJobsPanelProps) => {
  if (jobs.length === 0) return null;

  return (
    <div className="mt-4">
      <strong className="text-sm font-semibold text-foreground">Uploads</strong>
      <div
        data-testid="upload-jobs-panel"
        className="mt-3 flex max-h-[260px] flex-col gap-3 overflow-y-auto"
      >
        {jobs.map((job) => {
          const pct =
            job.statistics.total > 0
              ? ((job.statistics.completed + job.statistics.failed) /
                  job.statistics.total) *
                100
              : 0;
          const isActive =
            job.status === 'pending' || job.status === 'processing';
          const isFailed =
            job.status === 'failed' || (job.statistics.failed > 0 && !isActive);
          return (
            <div
              key={job.jobId}
              data-testid="upload-job-item"
              className="rounded-lg border border-border bg-secondary p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-foreground">
                    {job.uploadType.toUpperCase()} · {job.statistics.total} file
                    {job.statistics.total !== 1 ? 's' : ''}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {isActive
                      ? `Uploading… ${job.statistics.completed}/${job.statistics.total} done`
                      : job.status === 'failed'
                      ? `Failed: ${job.error || 'unknown error'}`
                      : job.status === 'cancelled'
                      ? `Cancelled — ${job.statistics.completed}/${job.statistics.total} done`
                      : `${job.statistics.completed} succeeded${
                          job.statistics.failed > 0
                            ? `, ${job.statistics.failed} failed`
                            : ''
                        }`}
                  </span>
                </div>
                {isActive ? (
                  <button
                    type="button"
                    onClick={() => onCancelJob(job.jobId)}
                    aria-label="Cancel upload"
                    title="Cancel upload"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  >
                    <FiX />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onDismissJob(job.jobId)}
                    aria-label="Dismiss"
                    title="Dismiss"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  >
                    <FiX />
                  </button>
                )}
              </div>
              <Progress
                aria-label="Upload progress"
                value={Math.round(pct)}
                size="sm"
                color={
                  isFailed
                    ? 'danger'
                    : job.status === 'cancelled'
                    ? 'warning'
                    : isActive
                    ? 'primary'
                    : 'success'
                }
                className="w-full"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default UploadJobsPanel;
