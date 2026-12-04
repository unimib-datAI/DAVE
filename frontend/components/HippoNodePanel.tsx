// Side panel of the graph view: details of the clicked node and an expandable
// list of everything connected to it, with the relationship(s) to each.
//
// Data comes from the `hippo.node` query (not from the displayed subgraph), so
// the list is complete even for neighbours that are not drawn.

import { useText } from '@/components';
import { useQuery } from '@/utils/trpc';
import { Accordion, AccordionItem, Button, Chip, Spinner } from '@heroui/react';
import { colorForType } from './graphColors';
import type { HippoConnection, HippoGraphNode } from '@/server/routers/hippo';

type Props = {
  collectionId: string;
  token?: string;
  node: HippoGraphNode;
  enabled: boolean;
  /** Select another node (a neighbour) from the list. */
  onSelectNode: (node: HippoGraphNode) => void;
  onClose: () => void;
};

// How many entries of a section are listed before "N more not shown".
const SHOWN = 60;

export function HippoNodePanel({ collectionId, token, node, enabled, onSelectNode, onClose }: Props) {
  const t = useText('collections');
  const { data, isLoading, error } = useQuery(
    ['hippo.node', { id: collectionId, token, nodeId: node.id }],
    { enabled, refetchOnWindowFocus: false }
  );

  const self = data?.node;
  const isPassage = (self?.kind ?? node.kind) === 'passage';
  const entities = (data?.connections ?? []).filter((c) => c.kind === 'entity');
  const passages = (data?.connections ?? []).filter((c) => c.kind === 'passage');

  // "A — predicate → B" with the arrow pointing from subject to object.
  const relationText = (c: HippoConnection, r: HippoConnection['relations'][number]) => {
    const me = self?.label ?? node.label;
    if (r.type === 'fact') {
      if (r.direction === 'out') return `${me} — ${r.predicate} → ${c.label}`;
      if (r.direction === 'in') return `${c.label} — ${r.predicate} → ${me}`;
      return `${me} — ${r.predicate} — ${c.label}`;
    }
    if (r.type === 'synonym') return t('graphSimilarName', { pct: Math.round(r.weight * 100) });
    return t('graphMentions');
  };

  const toNode = (c: HippoConnection): HippoGraphNode => ({
    id: c.id,
    label: c.label,
    kind: c.kind,
    entityType: c.entityType,
    degree: 0,
    docName: c.docName,
    text: c.text,
  });

  const section = (title: string, list: HippoConnection[]) =>
    list.length === 0 ? null : (
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', opacity: 0.6, marginBottom: 4 }}>
          {title}
        </div>
        <Accordion selectionMode="multiple" isCompact variant="light" itemClasses={{ title: 'text-sm', content: 'pb-3' }}>
          {list.slice(0, SHOWN).map((c) => (
            <AccordionItem
              key={c.id}
              aria-label={c.label}
              title={c.kind === 'passage' ? c.docName ?? c.label : c.label}
              subtitle={
                c.kind === 'passage'
                  ? undefined
                  : `${c.relations.length} ${c.relations.length === 1 ? 'relation' : 'relations'}`
              }
              startContent={
                c.kind === 'entity' ? (
                  <span style={{ width: 10, height: 10, borderRadius: 5, background: colorForType(c.entityType), display: 'inline-block' }} />
                ) : undefined
              }
            >
              {c.kind === 'passage' ? (
                <p style={{ fontSize: 13, whiteSpace: 'pre-wrap', opacity: 0.85 }}>{c.text}</p>
              ) : (
                <ul style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4, margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                  {c.relations.slice(0, 20).map((r, i) => (
                    <li key={i}>{relationText(c, r)}</li>
                  ))}
                  {c.relations.length > 20 && (
                    <li style={{ opacity: 0.6 }}>{t('graphMoreConnections', { n: c.relations.length - 20 })}</li>
                  )}
                </ul>
              )}
              <Button size="sm" variant="flat" style={{ marginTop: 8 }} onPress={() => onSelectNode(toNode(c))}>
                {t('graphShowInGraph')}
              </Button>
            </AccordionItem>
          ))}
        </Accordion>
        {list.length > SHOWN && (
          <div style={{ fontSize: 12, opacity: 0.6 }}>{t('graphMoreConnections', { n: list.length - SHOWN })}</div>
        )}
      </div>
    );

  return (
    <aside style={{ width: 340, border: '1px solid #ddd', borderRadius: 8, padding: 12, overflow: 'auto', fontSize: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start' }}>
        <h3 style={{ fontWeight: 600, wordBreak: 'break-word' }}>
          {isPassage ? self?.docName ?? node.docName : self?.label ?? node.label}
        </h3>
        <Button size="sm" isIconOnly variant="light" aria-label={t('graphClose')} onPress={onClose}>
          ✕
        </Button>
      </div>

      {!isPassage && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
          {(self?.entityType ?? node.entityType) && (
            <Chip size="sm" variant="flat" style={{ background: colorForType(self?.entityType ?? node.entityType) + '55' }}>
              {self?.entityType ?? node.entityType}
            </Chip>
          )}
          {self && (
            <Chip size="sm" variant="flat">
              {self.linked ? t('graphLinked') : t('graphNotLinked')}
            </Chip>
          )}
          {self && (
            <Chip size="sm" variant="flat">
              {t('graphDocuments')}: {self.documents}
            </Chip>
          )}
        </div>
      )}
      {isPassage && self?.text && (
        <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0', fontSize: 13 }}>{self.text}</p>
      )}

      {isLoading && (
        <div style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
          <Spinner size="sm" />
        </div>
      )}
      {error && <p style={{ color: '#c00', fontSize: 13 }}>{error.message}</p>}
      {data && data.connections.length === 0 && (
        <p style={{ opacity: 0.6 }}>{t('graphNoConnections')}</p>
      )}

      {isPassage
        ? section(t('graphMentionedEntities', { n: entities.length }), entities)
        : (
          <>
            {section(t('graphRelatedEntities', { n: entities.length }), entities)}
            {section(t('graphRelatedPassages', { n: passages.length }), passages)}
          </>
        )}
    </aside>
  );
}
