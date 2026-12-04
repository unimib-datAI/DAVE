// "Create graph" button of the collection page: starts the HippoRAG graph
// build, shows its progress (overall %, per-stage stepper, elapsed time,
// ETA for the LLM stage, live counters) and links to the graph view once it
// exists.

import { useText } from '@/components';
import { useMutation, useQuery } from '@/utils/trpc';
import { Button, Progress } from '@heroui/react';
import { message } from 'antd';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';

// `ner` only runs when the collection has no entity annotations (the LLM finds
// the entities, lib/hippoRag/ner.ts); it is hidden from the stepper otherwise.
const STAGES = ['loading', 'ner', 'openie', 'cleanup', 'embedding', 'linking', 'saving'] as const;
type Stage = (typeof STAGES)[number];

const STAGE_KEYS: Record<Stage, string> = {
  loading: 'graphStageLoading',
  ner: 'graphStageNer',
  openie: 'graphStageOpenie',
  cleanup: 'graphStageCleanup',
  embedding: 'graphStageEmbedding',
  linking: 'graphStageLinking',
  saving: 'graphStageSaving',
};
// Rough share of the total time each stage takes (the LLM dominates).
const WEIGHTS: Record<Stage, number> = {
  loading: 12,
  ner: 20, // counted only when the stage runs
  openie: 48,
  cleanup: 14,
  embedding: 13,
  linking: 8,
  saving: 5,
};

function overallPercent(
  stages: readonly Stage[],
  stage: Stage | undefined,
  done: number,
  total: number
) {
  if (!stage) return 0;
  const sum = stages.reduce((acc, s) => acc + WEIGHTS[s], 0);
  let pct = 0;
  for (const s of stages) {
    if (s === stage) {
      pct += WEIGHTS[s] * (total > 0 ? Math.min(done / total, 1) : 0);
      break;
    }
    pct += WEIGHTS[s];
  }
  return Math.min(99, Math.round((pct / sum) * 100));
}

function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec.toString().padStart(2, '0')}s`;
  return `${sec}s`;
}

type Props = { collectionId?: string; token?: string; canBuild: boolean };

export function HippoGraphPanel({ collectionId, token, canBuild }: Props) {
  const t = useText('collections');
  const tu = useText('ui');
  const router = useRouter();
  const id = collectionId ?? '';

  const { data: status, refetch } = useQuery(['hippo.status', { id, token }], {
    enabled: Boolean(collectionId),
    // Poll while a build is running.
    refetchInterval: (data: any) => (data?.state === 'running' ? 1500 : false),
  });

  const cancel = useMutation(['hippo.cancel'], {
    onSuccess: () => refetch(),
    onError: (err: any) => {
      message.error(`${t('graphStopFailed')}: ${err?.message ?? ''}`);
    },
  });

  const build = useMutation(['hippo.build'], {
    onSuccess: () => {
      message.info(t('graphStarted'));
      refetch();
    },
    onError: (err: any) => {
      message.error(`${t('graphBuildFailed')}: ${err?.message ?? ''}`);
    },
  });

  const running = status?.state === 'running';
  const done = status?.state === 'done';
  const stage = status?.stage as Stage | undefined;

  // Elapsed time ticks every second; the ETA comes from how fast the
  // current stage has been advancing on this client.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const stageStart = useRef<{ stage?: Stage; at: number }>({ at: Date.now() });
  if (stageStart.current.stage !== stage) stageStart.current = { stage, at: Date.now() };

  const total = status?.total ?? 0;
  const doneCount = status?.done ?? 0;
  const withNer = stage === 'ner' || Boolean(status?.counts?.llmNer);
  const stages = STAGES.filter((s) => s !== 'ner' || withNer);
  const percent = overallPercent(stages, stage, doneCount, total);
  const elapsedMs = status?.startedAt ? now - new Date(status.startedAt).getTime() : 0;
  const stageElapsed = now - stageStart.current.at;
  // Passages reused from a previous build finish instantly: leave them out
  // of the speed estimate.
  const reused = (stage === 'ner' ? status?.counts?.nerReused : status?.counts?.reused) ?? 0;
  const worked = doneCount - reused;
  const etaMs =
    (stage === 'openie' || stage === 'ner') && worked > 0 && total > doneCount
      ? (stageElapsed / worked) * (total - doneCount)
      : null;
  const stageIndex = stage ? stages.indexOf(stage) : -1;

  return (
    <div style={{ marginTop: 15, display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 460 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button
          id="createGraphButton"
          color="secondary"
          isLoading={running || build.isLoading}
          isDisabled={!canBuild || running}
          onPress={() => build.mutate({ id, token })}
        >
          {done ? t('rebuildGraph') : t('createGraph')}
        </Button>
        {running && (
          <Button
            id="stopGraphButton"
            color="danger"
            variant="flat"
            isLoading={cancel.isLoading}
            isDisabled={!canBuild}
            onPress={() => cancel.mutate({ id, token })}
          >
            {cancel.isLoading ? t('graphStopping') : t('graphStop')}
          </Button>
        )}
        {done && (
          <Button
            id="viewGraphButton"
            variant="flat"
            onPress={() => router.push(`/collections/${id}/graph`)}
          >
            {t('viewGraph')}
          </Button>
        )}
      </div>

      {running && (
        <div
          id="graphBuildProgress"
          style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <Progress
            aria-label={tu('graphProgress')}
            color="secondary"
            size="md"
            showValueLabel
            label={stage ? t(STAGE_KEYS[stage] as any) : ''}
            value={percent}
            isIndeterminate={!stage}
          />

          <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 3, fontSize: 13 }}>
            {stages.map((s, i) => {
              const state = i < stageIndex ? 'done' : i === stageIndex ? 'active' : 'todo';
              return (
                <li
                  key={s}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    opacity: state === 'todo' ? 0.45 : 1,
                    fontWeight: state === 'active' ? 600 : 400,
                  }}
                >
                  <span>
                    {state === 'done' ? '✓' : state === 'active' ? '▸' : '○'}{' '}
                    {t(STAGE_KEYS[s] as any)}
                  </span>
                  {state === 'active' && total > 0 && (
                    <span>
                      {doneCount}/{total}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>

          <div style={{ fontSize: 12, opacity: 0.75, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>
              {t('graphElapsed', { time: formatDuration(elapsedMs) })}
              {etaMs !== null ? ` · ${t('graphEta', { time: formatDuration(etaMs) })}` : ''}
            </span>
            {status?.counts && (status.counts.entities > 0 || status.counts.facts > 0) && (
              <span>
                {t('graphLiveCounts', {
                  entities: status.counts.entities,
                  facts: status.counts.facts,
                })}
              </span>
            )}
            {status?.counts && (status.counts.calls ?? 0) > 0 && (
              <span>
                {t('graphAvgCall', {
                  calls: status.counts.calls ?? 0,
                  sec: ((status.counts.llmMs ?? 0) / (status.counts.calls ?? 1) / 1000).toFixed(1),
                  tok: Math.round((status.counts.tokens ?? 0) / (status.counts.calls ?? 1)),
                })}
              </span>
            )}
            {status?.counts && (status.counts.cleaned ?? 0) > 0 && (
              <span>{t('graphCleaned', { n: status.counts.cleaned ?? 0 })}</span>
            )}
            {status?.counts && (status.counts.nerStored ?? 0) > 0 && (
              <span>{t('graphNerStored', { n: status.counts.nerStored ?? 0 })}</span>
            )}
            {status?.counts && (status.counts.reused ?? 0) > 0 && (
              <span>{t('graphReused', { n: status.counts.reused ?? 0 })}</span>
            )}
            {status?.counts && status.counts.failures > 0 && (
              <span style={{ color: '#b45309' }}>
                {t('graphFailures', { n: status.counts.failures })}
              </span>
            )}
          </div>
        </div>
      )}

      {status?.state === 'cancelled' && (
        <div style={{ fontSize: 13, opacity: 0.8 }}>{t('graphCancelled')}</div>
      )}
      {status?.state === 'error' && (
        <div style={{ fontSize: 13, color: '#c00' }}>
          {t('graphError', { error: status.error ?? '' })}
        </div>
      )}
      {done && status?.stats && (
        <div style={{ fontSize: 13, opacity: 0.7 }}>
          {t('graphStats', {
            entities: status.stats.entities,
            facts: status.stats.facts,
            passages: status.stats.passages,
          })}
        </div>
      )}
    </div>
  );
}
