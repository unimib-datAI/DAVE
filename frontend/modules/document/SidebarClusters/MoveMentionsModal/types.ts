import { ProcessedCluster } from '../../DocumentProvider/types';

export type MoveMentionsModalProps = {
  clusterGroups: Record<string, ProcessedCluster[]>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

export type MentionItem = {
  id: string;
  content: string;
  fullText: string;
};
