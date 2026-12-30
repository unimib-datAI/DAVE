import {
  AnnotationSet,
  Candidate,
  Cluster,
  Document,
  EntityAnnotation,
} from '@/server/routers/document';
import { FlatTreeNode, TreeItem } from '../../../components/Tree';
import { FlatTreeObj } from '../../../components/Tree';

export type Action =
  | { type: 'setData'; payload: { data: Document } }
  // Dispatched once a save request to the server has succeeded - the single
  // source of truth for "does this document have unsaved changes" is the
  // `dirty` flag below, set to true by every action that actually edits
  // document content and cleared only here (or by a fresh `setData` load).
  | { type: 'markSaved' }
  | {
      type: 'setCurrentEntityId';
      payload: { viewIndex: number; annotationId: number };
    }
  | { type: 'nextCurrentEntity' }
  | { type: 'createAnnotationSet'; payload: { name: string; preset: string } }
  | { type: 'deleteAnnotationSet'; payload: { name: string } }
  | {
      type: 'udpateAnnotationSets';
      payload: { annotationSets: AnnotationSet<EntityAnnotation>[] };
    }
  | { type: 'previousCurrentEntity' }
  | { type: 'highlightAnnotation'; payload: { annotationId: number | null } }
  | { type: 'changeAction'; payload: { action: UIAction } }
  | {
      type: 'addAnnotation';
      payload: {
        viewIndex: number;
        text: string;
        start: number;
        end: number;
        type: string;
      };
    }
  | {
      type: 'editAnnotation';
      payload: {
        annotationId: number;
        types: string[];
        topCandidate:
          | {
              url: string;
              title: string;
            }
          | undefined;
        additional_candidates?: Candidate[];
      };
    }
  | {
      type: 'editAnnotationTypes';
      payload: {
        annotationId: number;
        types: string[];
      };
    }
  | { type: 'deleteAnnotation'; payload: { viewIndex: number; id: number } }
  | {
      type: 'moveEntities';
      payload: {
        entities: number[];
        sourceCluster: number;
        destinationCluster: number;
        annotationSet: string;
      };
    }
  | { type: 'deleteTaxonomyType'; payload: { key: string } }
  | { type: 'addTaxonomyType'; payload: { type: FlatTreeNode } }
  | {
      type: 'changeAnnotationSet';
      payload: { viewIndex: number; annotationSet: string };
    }
  | { type: 'setView'; payload: { viewIndex: number; view: Partial<View> } }
  | { type: 'setTypeColors'; payload: { typeColors?: Record<string, string> } }
  | { type: 'setUI'; payload: Partial<State['ui']> };

export type ActionType = Action['type'];

export type Dispatch = (action: Action) => void;

export type AnnotationType = {
  label: string;
  color: string;
  children?: Record<string, Omit<AnnotationType, 'color'>>;
};
export type AnnotationTypeMap = Record<string, AnnotationType>;

export type UIAction = 'clusters' | 'annotationDetails' | 'settings';

export type Taxonomy = TreeItem[];
export type FlattenedTaxonomy = FlatTreeObj;

export type ProcessedCluster = Cluster & {
  mentions: {
    id: number;
    mention: string;
    mentionText: string;
  }[];
};

export type View = {
  typeFilter: string[];
  activeAnnotationSet: string;
  activeSection: string | undefined;
};

export type UIState = {
  /**
   * Taxonomy in tree structure
   */
  taxonomy: FlattenedTaxonomy;

  ui: {
    action: {
      value: UIAction;
    };
    leftActionBarOpen: boolean;
    newAnnotationModalOpen: boolean;
    annotationMode: boolean;
    eraserMode: boolean;
    showTypeLabels: boolean;
    selectedEntity: {
      viewIndex: number;
      entityIndex: number;
    } | null;
    highlightAnnotation: {
      entityId: number | null;
    };
    views: View[];
  };
};

export type State = UIState & {
  /**
   * Document data
   */
  data: Document;
  /**
   * True whenever the document has been edited since the last successful
   * save (or since it was loaded, if never saved). Set directly by every
   * edit action - see documentReducer's DIRTYING_ACTIONS - rather than
   * inferred after the fact by diffing snapshots, which is fragile (two
   * independently-serialized snapshots of "the same" state are easy to get
   * subtly out of sync, e.g. one round-tripping through a server response
   * with extra fields).
   */
  dirty: boolean;
};
/** Free-form document metadata: whatever keys the document carries. */
export type DocumentMetadataFeatures = Record<string, unknown>;
