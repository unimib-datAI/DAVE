import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, ChevronRight, Loader2, Zap } from 'lucide-react';
import type { AgentStep } from '@/hooks/use-chat';

type Props = {
  steps: AgentStep[];
  /** True while the pipeline is still running / streaming. */
  isStreaming?: boolean;
};

// Map agent names to friendlier display labels
const AGENT_LABELS: Record<string, string> = {
  QueryAnalyzer: 'Query Analysis',
  DocumentScope: 'Single-document Check',
  QueryRewriter: 'Query Expansion',
  Orchestrator: 'Retrieval Planning',
  DenseRetriever: 'Dense Retrieval',
  FulltextRetriever: 'Full-text Retrieval',
  HybridRetriever: 'Hybrid Retrieval',
  SummaryRetriever: 'Document Fetch',
  ResultFusion: 'Result Fusion (RRF)',
  RelevanceCoverage: 'Coverage Check',
  ContextSelector: 'Context Selection',
  AnswerGenerator: 'Answer Generation',
  AnswerEvaluator: 'Answer Evaluation',
  EarlyRetrieval: 'Early Retrieval',
  EntityRetriever: 'Entity Retrieval',
  CitationAgent: 'Citation Annotation',
  CitationVerifier: 'Citation Check',
  // Deep research
  Planner: 'Research Planning',
  Researcher: 'Research',
  Reflector: 'Gap Analysis',
  SectionWriter: 'Section Writing',
  Synthesizer: 'Report Synthesis',
  // Auto mode, quick answer and tool agent
  Router: 'Routing',
  Retriever: 'Retrieval',
  ToolAgent: 'Agent Decision',
  Search: 'Search',
  FindDocument: 'Document Lookup',
  Grep: 'Exact-text Search',
  ReadDocument: 'Document Reading',
  LLAC: 'Compliance Advisor (LLAC)',
  RegulationPlanner: 'Legal Issue Spotting',
};

function formatMs(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/** The details arrive as compact JSON: pretty-print it when it still parses. */
function formatDetails(details: string): string {
  try {
    return JSON.stringify(JSON.parse(details), null, 2);
  } catch {
    return details; // truncated for length: show as is
  }
}

export function AgentStepProgress({ steps, isStreaming = false }: Props) {
  // Open while the pipeline runs; folds into its header line once the answer
  // is complete. Clicking the header opens or closes it at any time.
  const [open, setOpen] = useState(isStreaming);
  const wasStreaming = useRef(isStreaming);
  useEffect(() => {
    if (isStreaming && !wasStreaming.current) setOpen(true);
    if (!isStreaming && wasStreaming.current) setOpen(false);
    wasStreaming.current = isStreaming;
  }, [isStreaming]);

  if (steps.length === 0) return null;

  // Compute total elapsed time from all completed steps
  const totalMs = steps.reduce((sum, s) => sum + (s.durationMs ?? 0), 0);
  const allDone = steps.every((s) => s.status === 'done');
  const showSummary = allDone && !isStreaming && totalMs > 0;
  const running = [...steps].reverse().find((s) => s.status !== 'done');

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-0.5 mt-1 pl-10"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2 mb-1 self-start rounded px-1 -ml-1 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
      >
        <ChevronRight
          size={12}
          strokeWidth={2.5}
          className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}
        />
        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
          Agent pipeline
        </p>
        <span className="text-[10px] text-slate-400">
          {steps.length} {steps.length === 1 ? 'step' : 'steps'}
        </span>
        {!open && running && (
          <span className="flex items-center gap-1 text-[11px] text-blue-600">
            <Loader2 size={11} className="animate-spin" strokeWidth={2.2} />
            {AGENT_LABELS[running.agent] ?? running.agent}
          </span>
        )}
        {showSummary && (
          <motion.span
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.2, delay: 0.1 }}
            className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5"
          >
            <Zap size={9} strokeWidth={2.5} />
            Done in {formatMs(totalMs)}
          </motion.span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && steps.map((step, i) => {
          const label = AGENT_LABELS[step.agent] ?? step.agent;
          const isDone = step.status === 'done';

          return (
            <motion.div
              key={`${step.agent}-${i}`}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col text-xs"
            >
              <div className="flex items-start gap-2">
              {/* Status icon */}
              <span className="mt-0.5 flex-shrink-0 w-3.5">
                {isDone ? (
                  <CheckCircle2
                    size={13}
                    className="text-emerald-500"
                    strokeWidth={2.2}
                  />
                ) : (
                  <Loader2
                    size={13}
                    className="animate-spin text-blue-500"
                    strokeWidth={2.2}
                  />
                )}
              </span>

              {/* Agent label + step description */}
              <span
                className={
                  isDone ? 'text-slate-400' : 'text-slate-700 font-medium'
                }
              >
                <span
                  className={
                    isDone ? 'text-slate-400' : 'text-blue-600 font-semibold'
                  }
                >
                  {label}
                </span>
                <span className="text-slate-400 mx-1">—</span>
                <span className="text-slate-500">{step.step}</span>
              </span>

              {/* Duration badge (completed steps only) */}
              {isDone && step.durationMs !== undefined && (
                <span className="ml-auto flex-shrink-0 text-[10px] text-slate-300 tabular-nums">
                  {formatMs(step.durationMs)}
                </span>
              )}
              </div>

              {/* What the step produced, for checking how the answer was built */}
              {isDone && step.details && (
                <details className="ml-[22px] mt-0.5">
                  <summary className="cursor-pointer select-none text-[10px] text-slate-400 hover:text-slate-600">
                    Details
                  </summary>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-2 text-[10px] text-slate-500">
                    {formatDetails(step.details)}
                  </pre>
                </details>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </motion.div>
  );
}
