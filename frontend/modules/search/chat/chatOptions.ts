import type { FormEvent } from 'react';
import type { GenerateOptions } from '@/hooks/use-chat';
import type { ChatMode } from '@/lib/chatMode';
import type { LLMSettings, ThinkingEffort } from '@/atoms/llmSettings';
import { DEFAULT_SYSTEM_PROMPT } from '@/atoms/llmSettings';

export type ContextMode = 'automatic' | 'currentDocument' | 'filteredDocuments';

export type Form = GenerateOptions & {
  message: string;
  retrievalMethod: string;
  useDocumentContext: boolean;
  contextMode: ContextMode;
  force_rag: boolean;
  mode: ChatMode;
};

export type RegisteredField<T> = {
  value: T;
  onChange: (event: any) => void;
};

export type ChatFormApi = {
  value: Form;
  isDirty: boolean;
  setValue: (props: Partial<Form>) => void;
  register: <K extends keyof Form>(key: K) => RegisteredField<Form[K]>;
  onSubmit: (handle: (value: Form) => void) => (event: FormEvent) => void;
};

export type ContextOption = {
  id: ContextMode;
  label: string;
  description: string;
  disabled: boolean;
};

export function getContextOptions(isDocumentPage: boolean): ContextOption[] {
  return [
    {
      id: 'automatic',
      label: 'Automatic',
      description:
        'DAVE will autonomously search for documents relevant to your question and use them to answer.',
      disabled: false,
    },
    {
      id: 'currentDocument',
      label: 'Current document',
      description:
        'DAVE will answer based on the document that you are currently reading. Use this for more accurate answers.',
      disabled: !isDocumentPage,
    },
    {
      id: 'filteredDocuments',
      label: 'Filtered Documents',
      description:
        'DAVE will answer based on the documents that have been manually filtered.',
      disabled: isDocumentPage,
    },
  ];
}

export const MODE_LABELS: Record<ChatMode, string> = {
  standard: 'Standard',
  agent: 'Agentic',
  deep: 'Deep research',
  tools: 'Tool agent',
  auto: 'Automatic',
};

export type ModeOption = {
  id: ChatMode;
  label: string;
  description: string;
};

export const MODE_OPTIONS: ModeOption[] = [
  {
    id: 'standard',
    label: 'Standard',
    description:
      'One retrieval step, then a single answer. The fastest option.',
  },
  {
    id: 'deep',
    label: 'Deep Research',
    description:
      'Splits the question into sub-questions, searches the documents over several rounds and writes a long, cited report.',
  },
  {
    id: 'agent',
    label: 'Agentic',
    description:
      'Several AI agents rewrite the question, retrieve documents, check the context and verify citations. Slower but more thorough.',
  },
];

export const THINKING_LABELS: Record<ThinkingEffort, string> = {
  off: 'Off',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export type ThinkingOption = {
  id: ThinkingEffort;
  label: string;
};

export const THINKING_OPTIONS: ThinkingOption[] = [
  { id: 'off', label: 'Off' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export function createDefaultForm(
  llmSettings: LLMSettings,
  isDocumentPage: boolean
): Form {
  return {
    temperature: llmSettings.defaultTemperature ?? 0.7,
    max_new_tokens: llmSettings.defaultMaxTokens ?? 8192,
    top_p: llmSettings.defaultTopP ?? 0.95,
    token_repetition_penalty_max: llmSettings.defaultFrequencyPenalty ?? 1.15,
    system:
      llmSettings.defaultSystemPrompt ||
      process.env.NEXT_PUBLIC_SYSTEM_PROMPT ||
      DEFAULT_SYSTEM_PROMPT,
    message: '',
    useDocumentContext: true,
    retrievalMethod: 'full',
    contextMode: isDocumentPage ? 'currentDocument' : 'automatic',
    top_k: llmSettings.defaultTopK ?? 40,
    thinking_effort: llmSettings.defaultThinkingEffort ?? 'medium',
    force_rag: false,
    mode: 'agent',
    thinking: 'off',
  };
}

export function resolveFilterIds(
  contextMode: ContextMode,
  currentUrl: string,
  filteredDocumentIds: string[]
): string[] {
  if (currentUrl.includes('search') && contextMode === 'filteredDocuments') {
    // Scope to whatever the /search page currently shows, already reduced
    // to the applied facet filters (or every loaded document when none
    // are applied) - kept in sync via filteredDocumentIdsAtom.
    return filteredDocumentIds;
  }
  if (currentUrl.includes('documents') && contextMode === 'currentDocument') {
    const urlObj = new URL(currentUrl);
    const documentId = urlObj.pathname.split('/').pop();
    if (documentId) return [documentId];
  }
  return [];
}
