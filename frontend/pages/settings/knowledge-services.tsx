import { GetServerSideProps } from 'next';
import { getSession, useSession } from 'next-auth/react';
import { useContext, useMutation, useQuery } from '@/utils/trpc';
import {
  SettingsToolbarHeading,
  ToolbarLayout,
} from '@/components/ToolbarLayout';
import styled from '@emotion/styled';
import { useState } from 'react';
import { Button, Input, Switch } from '@heroui/react';
import Link from 'next/link';
import { useIsAdmin } from '@/hooks';
import { loadLocale } from '@/translation';

// Register external knowledge services by URI, use them in chat, and import
// their knowledge base into a collection. Protocol: docs "Knowledge services".
// Note: strings are English-only for now (not yet in translation/).

const Container = styled.div({
  maxWidth: '900px',
  margin: '0 auto',
  padding: '40px 24px',
});
const Title = styled.h1({ fontSize: '32px', fontWeight: 700, color: '#000' });
const Sub = styled.p({ fontSize: '15px', color: '#666', margin: '8px 0 24px' });
const Crumb = styled.div({
  fontSize: '14px',
  marginBottom: '16px',
  '& a': { color: '#0070f3' },
});
const Section = styled.h2({
  fontSize: '20px',
  fontWeight: 600,
  margin: '32px 0 12px',
});
const Card = styled.div({
  border: '1px solid #E5E7EB',
  borderRadius: '12px',
  padding: '16px 20px',
  marginBottom: '12px',
  background: '#FFF',
});
const Row = styled.div({
  display: 'flex',
  gap: '12px',
  alignItems: 'center',
  flexWrap: 'wrap',
});
const Badge = styled.span({
  fontSize: '12px',
  padding: '2px 8px',
  borderRadius: '999px',
  background: '#EEF2FF',
  color: '#4F46E5',
});
const Muted = styled.span({ fontSize: '13px', color: '#666' });
const ErrorText = styled.div({ color: '#B91C1C', fontSize: '13px', marginTop: 6 });
const Select = styled.select({
  padding: '8px 10px',
  border: '1px solid #D1D5DB',
  borderRadius: '8px',
  background: '#FFF',
});

const KnowledgeServicesPage = () => {
  const { data: session } = useSession();
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';
  const token = authDisabled
    ? undefined
    : ((session as any)?.accessToken as string | undefined);
  const enabled = authDisabled || Boolean(token);
  const isAdmin = useIsAdmin();
  const utils = useContext();

  const services = useQuery(['knowledge.list', { token }], {
    enabled,
    refetchOnWindowFocus: false,
  });
  const collections = useQuery(['collection.getAll', { token }], {
    enabled,
    refetchOnWindowFocus: false,
  });

  const [name, setName] = useState('');
  const [uri, setUri] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState('');

  const reload = () => utils.invalidateQueries(['knowledge.list']);

  const register = useMutation(['knowledge.register']);
  const test = useMutation(['knowledge.test']);
  const update = useMutation(['knowledge.update']);
  const remove = useMutation(['knowledge.remove']);
  const startImport = useMutation(['knowledge.startImport']);
  const cancelImport = useMutation(['knowledge.cancelImport']);

  // Import state for the chosen collection; polls while something is running.
  const status = useQuery(
    ['knowledge.importStatus', { token, collectionId }],
    {
      enabled: enabled && Boolean(collectionId),
      refetchOnWindowFocus: false,
      refetchInterval: (data: any) =>
        Array.isArray(data) && data.some((l: any) => l.running) ? 2000 : false,
    } as any
  );

  const onRegister = async () => {
    setFormError(null);
    try {
      await register.mutateAsync({
        token,
        name: name.trim(),
        uri: uri.trim(),
        apiKey: apiKey.trim() || undefined,
      });
      setName('');
      setUri('');
      setApiKey('');
      reload();
    } catch (e: any) {
      setFormError(e?.message ?? 'Registration failed');
    }
  };

  const importFor = (serviceId: string) =>
    (status.data as any[] | undefined)?.find((l) => l.serviceId === serviceId);

  const doImport = async (serviceId: string, full = false) => {
    try {
      await startImport.mutateAsync({ token, serviceId, collectionId, full });
    } catch (e: any) {
      alert(e?.message ?? 'Could not start the import');
    }
    status.refetch();
  };

  return (
    <ToolbarLayout toolbarLeft={<SettingsToolbarHeading />}>
      <Container>
        <Crumb>
          <Link href="/settings">Settings</Link> / Knowledge services
        </Crumb>
        <Title>Knowledge services</Title>
        <Sub>
          Connect external knowledge bases by URI. They are searched in chat,
          and can be imported into a collection.
        </Sub>

        {isAdmin && (
          <>
            <Section>Add a service</Section>
            <Card>
              <Row>
                <Input
                  label="Name"
                  value={name}
                  onValueChange={setName}
                  style={{ minWidth: 160 }}
                />
                <Input
                  label="Base URI"
                  placeholder="http://legal-assistant:8080"
                  value={uri}
                  onValueChange={setUri}
                  style={{ minWidth: 280 }}
                />
                <Input
                  label="API key (optional)"
                  type="password"
                  value={apiKey}
                  onValueChange={setApiKey}
                />
                <Button
                  color="primary"
                  isLoading={register.isLoading}
                  isDisabled={!name.trim() || !uri.trim()}
                  onPress={onRegister}
                >
                  Add
                </Button>
              </Row>
              <Muted>
                DAVE reads {'{uri}'}/.well-known/dave-knowledge.json to learn
                what the service offers.
              </Muted>
              {formError && <ErrorText>{formError}</ErrorText>}
            </Card>
          </>
        )}

        <Section>Registered services</Section>
        {(services.data as any[] | undefined)?.length === 0 && (
          <Muted>No services registered yet.</Muted>
        )}
        {(services.data as any[] | undefined)?.map((s) => {
          const caps = Object.keys(s.manifest?.capabilities ?? {});
          return (
            <Card key={s._id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>{s.name}</strong> <Muted>{s.uri}</Muted>
                  <Row style={{ marginTop: 6 }}>
                    {caps.map((c) => (
                      <Badge key={c}>{c}</Badge>
                    ))}
                    {s.description && <Muted>{s.description}</Muted>}
                  </Row>
                </div>
                {isAdmin && (
                  <Row>
                    <Switch
                      size="sm"
                      isSelected={s.useInChat && !s.disabled}
                      isDisabled={!caps.includes('search')}
                      onValueChange={async (v) => {
                        await update.mutateAsync({
                          token,
                          id: s._id,
                          useInChat: v,
                          disabled: false,
                        });
                        reload();
                      }}
                    >
                      Use in chat
                    </Switch>
                    <Button
                      size="sm"
                      variant="flat"
                      onPress={async () => {
                        await test.mutateAsync({ token, id: s._id });
                        reload();
                      }}
                    >
                      Test
                    </Button>
                    <Button
                      size="sm"
                      color="danger"
                      variant="flat"
                      onPress={async () => {
                        if (!confirm(`Remove "${s.name}"? Imported documents are kept.`))
                          return;
                        await remove.mutateAsync({ token, id: s._id });
                        reload();
                      }}
                    >
                      Remove
                    </Button>
                  </Row>
                )}
              </Row>
              {s.lastError && <ErrorText>{s.lastError}</ErrorText>}
            </Card>
          );
        })}

        <Section>Import into a collection</Section>
        <Row style={{ marginBottom: 12 }}>
          <Select
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
          >
            <option value="">Choose a collection…</option>
            {(collections.data as any[] | undefined)?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Row>
        {collectionId &&
          (services.data as any[] | undefined)
            ?.filter((s) => s.manifest?.capabilities?.export)
            .map((s) => {
              const link = importFor(s._id);
              return (
                <Card key={s._id}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <div>
                      <strong>{s.name}</strong>{' '}
                      <Muted>
                        {link
                          ? `${link.running ? 'importing…' : link.status} · ${
                              link.counts.created
                            } new, ${link.counts.updated} updated, ${
                              link.counts.deleted
                            } removed, ${link.counts.failed} failed`
                          : 'not imported yet'}
                      </Muted>
                      {link?.error && <ErrorText>{link.error}</ErrorText>}
                    </div>
                    <Row>
                      {link?.running ? (
                        <Button
                          size="sm"
                          variant="flat"
                          onPress={async () => {
                            await cancelImport.mutateAsync({
                              token,
                              serviceId: s._id,
                              collectionId,
                            });
                            status.refetch();
                          }}
                        >
                          Cancel
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            color="primary"
                            onPress={() => doImport(s._id)}
                          >
                            {link ? 'Sync changes' : 'Import'}
                          </Button>
                          {link && (
                            <Button
                              size="sm"
                              variant="flat"
                              onPress={() => doImport(s._id, true)}
                            >
                              Re-import all
                            </Button>
                          )}
                        </>
                      )}
                    </Row>
                  </Row>
                </Card>
              );
            })}
      </Container>
    </ToolbarLayout>
  );
};

export default KnowledgeServicesPage;

export const getServerSideProps: GetServerSideProps = async (context) => {
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);
    if (!session) {
      return { redirect: { destination: '/sign-in', permanent: false } };
    }
  }
  const localeObj = await loadLocale(process.env.LOCALE);
  return { props: { locale: localeObj } };
};
