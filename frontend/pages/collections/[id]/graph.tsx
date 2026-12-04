import { ToolbarLayout, useText } from '@/components';
import { GRAPH_ENABLED } from '@/lib/chatMode';
import { HippoGraphCanvas, colorForType } from '@/components/HippoGraphCanvas';
import { HippoNodePanel } from '@/components/HippoNodePanel';
import { useQuery } from '@/utils/trpc';
import { Button, Chip, Select, SelectItem, Slider, Spinner, Switch } from '@heroui/react';
import { NextPage, GetServerSideProps } from 'next';
import { useSession, getSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import { useMemo, useState } from 'react';
import { FiArrowLeft } from '@react-icons/all-files/fi/FiArrowLeft';
import { loadLocale } from '@/translation';
import type { HippoGraphLink, HippoGraphNode } from '@/server/routers/hippo';

const SIZES = [50, 100, 150, 300, 600];

const CollectionGraph: NextPage = () => {
  const t = useText('collections');
  const router = useRouter();
  const { data: session } = useSession();
  const id = router.query.id as string | undefined;
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';
  const token = authDisabled ? undefined : ((session as any)?.accessToken as string | undefined);
  const enabled = authDisabled ? Boolean(id) : Boolean(id && token);

  // What is fetched from the server...
  const [includePassages, setIncludePassages] = useState(false);
  const [maxEntities, setMaxEntities] = useState(100);
  // ...and filters applied on top of it in the browser, to declutter.
  const [showSimilar, setShowSimilar] = useState(false);
  const [minConnections, setMinConnections] = useState(1);
  const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<HippoGraphNode | null>(null);

  const { data, isLoading, error } = useQuery(
    ['hippo.graph', { id: id ?? '', token, maxEntities, includePassages }],
    { enabled, refetchOnWindowFocus: false, keepPreviousData: true }
  );

  // Entity types present (for the legend / type filter).
  const types = useMemo(
    () =>
      Array.from(
        new Set((data?.nodes ?? []).filter((n) => n.kind === 'entity').map((n) => n.entityType ?? ''))
      ).filter(Boolean),
    [data]
  );

  // The graph actually drawn: the fetched one minus whatever the filters hide.
  const view = useMemo(() => {
    if (!data) return { nodes: [] as HippoGraphNode[], links: [] as HippoGraphLink[] };
    // 1. hidden types and (unless asked for) similar-name links
    let nodes = data.nodes.filter(
      (n) => n.kind === 'passage' || !hiddenTypes.has(n.entityType ?? '')
    );
    const keep = new Set(nodes.map((n) => n.id));
    let links = data.links.filter(
      (l) => keep.has(l.source) && keep.has(l.target) && (showSimilar || l.kind !== 'synonym')
    );
    // 2. drop entities with fewer than `minConnections` links to other entities
    const degree = new Map<string, number>();
    for (const l of links) {
      if (l.kind === 'contains') continue;
      degree.set(l.source, (degree.get(l.source) ?? 0) + 1);
      degree.set(l.target, (degree.get(l.target) ?? 0) + 1);
    }
    nodes = nodes.filter((n) => n.kind === 'passage' || (degree.get(n.id) ?? 0) >= minConnections);
    const keep2 = new Set(nodes.map((n) => n.id));
    links = links.filter((l) => keep2.has(l.source) && keep2.has(l.target));
    // 3. passages stay only while attached to a remaining entity
    const attached = new Set(links.filter((l) => l.kind === 'contains').map((l) => l.source));
    nodes = nodes.filter((n) => n.kind !== 'passage' || attached.has(n.id));
    return { nodes, links };
  }, [data, hiddenTypes, showSimilar, minConnections]);

  const toggleType = (type: string) =>
    setHiddenTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });

  const empty = !isLoading && data && data.nodes.length === 0;
  const entityCount = view.nodes.filter((n) => n.kind === 'entity').length;

  return (
    <ToolbarLayout>
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', height: 'calc(100vh - 80px)' }}>
        <div style={{ display: 'flex', gap: 20, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <Button
            color="primary"
            startContent={<FiArrowLeft />}
            onPress={() => router.push(`/collections/${id}`)}
          >
            {t('backToCollection')}
          </Button>
          <Select
            aria-label={t('graphMaxEntities')}
            label={t('graphMaxEntities')}
            size="sm"
            style={{ width: 130 }}
            selectedKeys={[String(maxEntities)]}
            disallowEmptySelection
            onChange={(e) => e.target.value && setMaxEntities(Number(e.target.value))}
          >
            {SIZES.map((s) => (
              <SelectItem key={String(s)}>{String(s)}</SelectItem>
            ))}
          </Select>
          <Slider
            aria-label={t('graphMinConnections', { n: minConnections })}
            label={t('graphMinConnections', { n: minConnections })}
            size="sm"
            step={1}
            minValue={0}
            maxValue={10}
            value={minConnections}
            onChange={(v) => setMinConnections(Array.isArray(v) ? v[0] : v)}
            className="max-w-[220px]"
          />
          <Switch isSelected={showSimilar} onValueChange={setShowSimilar} size="sm">
            {t('graphShowSimilar')}
          </Switch>
          <Switch isSelected={includePassages} onValueChange={setIncludePassages} size="sm">
            {t('graphShowPassages')}
          </Switch>
          {data && data.nodes.length > 0 && (
            <span style={{ fontSize: 13, opacity: 0.7 }}>
              {t('graphShown', { shown: entityCount, total: data.totalEntities })}
            </span>
          )}
        </div>

        <div style={{ flex: 1, display: 'flex', gap: 12, minHeight: 0 }}>
          <div style={{ flex: 1, border: '1px solid #ddd', borderRadius: 8, overflow: 'hidden', position: 'relative' }}>
            {isLoading && (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', zIndex: 2 }}>
                <Spinner size="lg" />
              </div>
            )}
            {error && <p style={{ padding: 16, color: '#c00' }}>{error.message}</p>}
            {empty && <p style={{ padding: 16 }}>{t('graphEmpty')}</p>}
            {view.nodes.length > 0 && (
              <HippoGraphCanvas
                nodes={view.nodes}
                links={view.links}
                selectedId={selected?.id}
                onSelect={setSelected}
              />
            )}
            {/* Legend doubling as a type filter: click a type to hide/show it. */}
            {types.length > 0 && (
              <div style={{ position: 'absolute', left: 8, bottom: 8, right: 48, display: 'flex', gap: 6, flexWrap: 'wrap', zIndex: 2 }}>
                {types.map((ty) => (
                  <Chip
                    key={ty}
                    size="sm"
                    variant="flat"
                    onClick={() => toggleType(ty)}
                    startContent={
                      <span style={{ width: 8, height: 8, borderRadius: 4, background: colorForType(ty), marginLeft: 4 }} />
                    }
                    style={{
                      cursor: 'pointer',
                      opacity: hiddenTypes.has(ty) ? 0.4 : 1,
                      textDecoration: hiddenTypes.has(ty) ? 'line-through' : 'none',
                      background: 'rgba(255,255,255,0.9)',
                    }}
                  >
                    {ty}
                  </Chip>
                ))}
              </div>
            )}
          </div>

          {selected && id && (
            <HippoNodePanel
              collectionId={id}
              token={token}
              enabled={enabled}
              node={selected}
              onSelectNode={setSelected}
              onClose={() => setSelected(null)}
            />
          )}
        </div>
      </div>
    </ToolbarLayout>
  );
};

export const getServerSideProps: GetServerSideProps = async (context) => {
  if (!GRAPH_ENABLED) return { notFound: true };
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);
    if (!session) {
      return { redirect: { destination: '/sign-in', permanent: false } };
    }
  }
  const localeObj = await loadLocale(process.env.LOCALE, 'eng');
  return { props: { locale: localeObj } };
};

export default CollectionGraph;
