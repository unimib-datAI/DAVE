import type { NextPage, GetServerSideProps } from 'next';
import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import styled from '@emotion/styled';
import {
  Card,
  CardBody,
  Button,
  Input,
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Spinner,
} from '@heroui/react';
import { Popconfirm, message } from 'antd';
import { FiPlus } from '@react-icons/all-files/fi/FiPlus';
import { FiEdit2 as EditIcon } from '@react-icons/all-files/fi/FiEdit2';
import { FiTrash2 as TrashIcon } from '@react-icons/all-files/fi/FiTrash2';
import { FiUsers as UsersIcon } from '@react-icons/all-files/fi/FiUsers';
import { FiDownload } from '@react-icons/all-files/fi/FiDownload';
import { useAtom } from 'jotai';
import {
  collectionsAtom,
  activeCollectionAtom,
  Collection,
} from '@/atoms/collection';
import { ToolbarLayout } from '@/components/ToolbarLayout';
import { useQuery, useMutation } from '@/utils/trpc';
import { useText } from '@/components/TranslationProvider';
import { useCollectionPermissions } from '@/hooks';
import { loadLocale } from '@/translation';

const Container = styled.div`
  max-width: 1200px;
  margin: 0 auto;
  padding: 40px 20px;
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 32px;
`;

const CollectionCard = styled(Card)`
  margin-bottom: 16px;
  transition: all 150ms ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  }
`;

const CardHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
`;

const CardContent = styled.div`
  padding: 0 20px 16px 20px;
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
`;

const IconBtn = styled.button`
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 8px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 150ms ease;

  &:hover {
    background: rgba(0, 0, 0, 0.05);
  }
`;

const UserBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  background: #f3f4f6;
  border-radius: 12px;
  font-size: 13px;
  color: #6b7280;
`;

interface User {
  id: string;
  email: string;
  name?: string;
}

const Collections: NextPage = () => {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [collections, setCollections] = useAtom(collectionsAtom);
  const [activeCollection, setActiveCollection] = useAtom(activeCollectionAtom);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [nameMissing, setNameMissing] = useState(false);
  const [editingCollection, setEditingCollection] = useState<Collection | null>(
    null
  );
  const [formData, setFormData] = useState({
    name: '',
    allowedUserIds: [] as string[],
  });

  const t = useText('collections');
  const {
    canCreate,
    canUpdate,
    canDelete,
    isLoading: permsLoading,
  } = useCollectionPermissions();

  useEffect(() => {
    if (
      status === 'unauthenticated' &&
      process.env.NEXT_PUBLIC_USE_AUTH !== 'false'
    ) {
      router.push('/sign-in');
    }
  }, [status, router]);

  const token = (session as any)?.accessToken as string | undefined;
  const tokenAvailable =
    !!token && typeof token === 'string' && token.trim().length > 0;
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';

  const {
    data: collectionsData,
    isLoading: collectionsLoading,
    refetch: refetchCollections,
  } = useQuery(['collection.getAll', { token }], {
    enabled: tokenAvailable || authDisabled,
    onSuccess: (data) => {
      if (data) {
        setCollections(data);
      }
    },
  });

  const ownsAny = collections.some(
    (c) => c.ownerId === (session as any)?.user?.userId
  );

  // Ids that need a name/email resolved to render "shared with" badges on
  // the collections the current user owns - a bounded set, unlike the full
  // user directory.
  const sharedUserIds = Array.from(
    new Set(
      collections
        .filter((c) => c.ownerId === (session as any)?.user?.userId)
        .flatMap((c) => c.allowedUserIds || [])
    )
  );

  const mergeUsers = (data: any) => {
    if (!data) return;
    setUsers((prev) => {
      const byId = new Map(prev.map((u) => [u.id, u]));
      data.forEach((u: any) => byId.set(u.id, u));
      return Array.from(byId.values());
    });
  };

  // Scoped, non-admin-only lookup - resolves badge names for owners without
  // requiring the Keycloak `admin` realm role (see user.getUsersByIds).
  useQuery(
    ['user.getUsersByIds', { ids: sharedUserIds, token }],
    {
      enabled:
        (tokenAvailable || authDisabled) && !permsLoading && sharedUserIds.length > 0,
      onSuccess: mergeUsers,
    }
  );

  // Full user directory - only needed to populate the "add user" picker in
  // the share modal, which genuinely requires admin (Keycloak realm role).
  useQuery(['user.getAllUsers', { token }], {
    enabled:
      (tokenAvailable || authDisabled) &&
      !permsLoading &&
      modalOpen &&
      (canCreate || canUpdate),
    onSuccess: mergeUsers,
  });

  // Ensure users state is cleared when:
  //  - permissions indicate the user cannot manage collections,
  //  - permissions are still loading, AND
  //  - the collection modal is closed and the user doesn't own any collections.
  // This avoids stale user lists for viewers but keeps the list available for owners
  // so getUserName can resolve emails in the collection list view.
  useEffect(() => {
    if (
      !(
        (tokenAvailable || authDisabled) &&
        !permsLoading &&
        (((canCreate || canUpdate) && modalOpen) || ownsAny)
      )
    ) {
      setUsers([]);
    }
  }, [
    tokenAvailable,
    authDisabled,
    canCreate,
    canUpdate,
    permsLoading,
    modalOpen,
    collections,
    session,
  ]);

  const createMutation = useMutation(['collection.create'], {
    onMutate: (variables) => {
    },
    onSuccess: () => {
      refetchCollections();
      setModalOpen(false);
      setFormData({ name: '', allowedUserIds: [] });
    },
    onError: (err: any) => {
      console.warn('[collection.create] error', err);
      message.error(t('saveFailed', { error: err?.message ?? String(err) }));
    },
  });

  const updateMutation = useMutation(['collection.update'], {
    onMutate: (variables) => {
    },
    onSuccess: () => {
      refetchCollections();
      setModalOpen(false);
      setFormData({ name: '', allowedUserIds: [] });
    },
    onError: (err: any) => {
      console.warn('[collection.update] error', err);
      message.error(t('saveFailed', { error: err?.message ?? String(err) }));
    },
  });

  const deleteMutation = useMutation(['collection.delete'], {
    onMutate: (variables) => {
    },
    onSuccess: (result) => {
      refetchCollections();
      if (activeCollection?.id === result.collection.id) {
        setActiveCollection(null);
      }
    },
    onError: (err: any) => {
      console.warn('[collection.delete] error', err);
    },
  });

  const [exportingCollectionId, setExportingCollectionId] = useState<
    string | null
  >(null);
  const [exportJobId, setExportJobId] = useState<string | null>(null);
  const [exportLogs, setExportLogs] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);

  // Download state: track which collection is currently downloading
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const pollRef = useRef<number | null>(null);

  const cleanupPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const startExport = async (collectionId: string) => {
    setExportLogs('');
    setExportingCollectionId(collectionId);
    setIsExporting(true);

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_DOCS_BASE_URL || ''}/api/export/start`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token && !authDisabled
              ? { Authorization: `Bearer ${token}` }
              : {}),
          },
          body: JSON.stringify({ collectionId }),
        }
      );
      if (!res.ok) throw new Error('Failed to start export');
      const data = await res.json();
      const jobId = data.jobId;
      setExportJobId(jobId);

      // start polling for status and logs
      pollRef.current = window.setInterval(async () => {
        try {
          const sRes = await fetch(`/api/export/${jobId}/status`, {
            headers: { Authorization: token ? `Bearer ${token}` : '' },
          });
          if (!sRes.ok) throw new Error('Status fetch failed');
          const sJson = await sRes.json();

          // fetch logs for progress
          const lRes = await fetch(`/api/export/${jobId}/logs?tail=4096`, {
            headers: { Authorization: token ? `Bearer ${token}` : '' },
          });
          if (lRes.ok) {
            const lJson = await lRes.json();
            setExportLogs(lJson.logs || '');
          }

          if (sJson && sJson.status) {
            if (sJson.status === 'completed') {
              // final logs
              try {
                const lFinal = await fetch(
                  `/api/export/${jobId}/logs?tail=8192`,
                  {
                    headers: { Authorization: token ? `Bearer ${token}` : '' },
                  }
                );
                if (lFinal.ok) {
                  const lj = await lFinal.json();
                  setExportLogs(lj.logs || '');
                }
              } catch (e) {
                console.warn('Failed to fetch final logs', e);
              }

              // download file
              const dlRes = await fetch(`/api/export/${jobId}/download`, {
                headers: { Authorization: token ? `Bearer ${token}` : '' },
              });
              if (!dlRes.ok) {
                throw new Error('Download failed');
              }
              const blob = await dlRes.blob();
              const url = window.URL.createObjectURL(blob);
              const a = document.createElement('a');
              // attempt to parse filename from headers
              const cd = dlRes.headers.get('Content-Disposition');
              const filenameMatch = cd
                ? cd.match(/filename=\"?([^\";]+)\"?/)
                : null;
              const filename = filenameMatch
                ? filenameMatch[1]
                : `collection_${collectionId}.zip`;
              a.href = url;
              a.download = filename;
              a.click();
              window.URL.revokeObjectURL(url);

              cleanupPolling();
              setExportingCollectionId(null);
              setExportJobId(null);
              setIsExporting(false);
            } else if (sJson.status === 'failed') {
              // final logs on failure
              try {
                const lFinal = await fetch(
                  `/api/export/${jobId}/logs?tail=8192`,
                  {
                    headers: { Authorization: token ? `Bearer ${token}` : '' },
                  }
                );
                if (lFinal.ok) {
                  const lj = await lFinal.json();
                  setExportLogs(lj.logs || '');
                }
              } catch (e) {
                console.warn('Failed to fetch logs after failure', e);
              }

              cleanupPolling();
              setIsExporting(false);
              setExportingCollectionId(null);
              setExportJobId(null);
            }
          }
        } catch (err) {
          console.error('Export polling error', err);
          cleanupPolling();
          setIsExporting(false);
          setExportingCollectionId(null);
          setExportJobId(null);
        }
      }, 2000);
    } catch (err) {
      console.error('Failed to start export', err);
      setIsExporting(false);
      setExportingCollectionId(null);
    }
  };

  const handleDownload = (collection: Collection) => {
    setDownloadingId(collection.id);
    // Prefix with router.basePath so the URL works under any basePath (e.g. /holmes24)
    const a = document.createElement('a');
    a.href = `${router.basePath}/api/collection/${encodeURIComponent(
      collection.id
    )}/download`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setDownloadingId(null);
  };
  useEffect(() => {
    setLoading(collectionsLoading);
  }, [collectionsLoading]);

  const handleCreate = () => {
    setEditingCollection(null);
    setFormData({ name: '', allowedUserIds: [] });
    setNameMissing(false);
    setModalOpen(true);
  };

  const handleEdit = (collection: Collection) => {
    setEditingCollection(collection);
    setFormData({
      name: collection.name,
      allowedUserIds: collection.allowedUserIds || [],
    });
    setNameMissing(false);
    setModalOpen(true);
  };

  const handleDelete = async (collectionId: string) => {
    const payload = {
      id: collectionId,
      token: authDisabled ? undefined : token,
    };
    console.info('[collections] delete payload', payload);
    deleteMutation.mutate(payload);
  };

  const handleSubmit = async () => {
    // Require a name always
    if (!formData.name.trim()) {
      setNameMissing(true);
      return;
    }
    // Allow creating collections when auth is disabled. Otherwise require a token.
    if (!authDisabled && !token) {
      message.error(t('signInRequired'));
      return;
    }

    if (editingCollection) {
      const payload = {
        id: editingCollection.id,
        name: formData.name,
        allowedUserIds: formData.allowedUserIds,
        token: authDisabled ? undefined : token,
      };
      console.info('[collections] update payload', payload);
      updateMutation.mutate(payload);
    } else {
      const payload = {
        name: formData.name,
        allowedUserIds: formData.allowedUserIds,
        token: authDisabled ? undefined : token,
      };
      console.info('[collections] create payload', payload);
      createMutation.mutate(payload);
    }
  };

  const toggleUser = (userId: string) => {
    setFormData((prev) => ({
      ...prev,
      allowedUserIds: prev.allowedUserIds.includes(userId)
        ? prev.allowedUserIds.filter((id) => id !== userId)
        : [...prev.allowedUserIds, userId],
    }));
  };

  const getUserName = (userId: string) => {
    const user = users.find((u) => u.id === userId);
    // Show a friendly fallback instead of exposing raw user IDs when we
    // don't have the user's details in state.
    return user?.name || user?.email || 'Unknown user';
  };

  if ((status === 'loading' && !session) || loading) {
    return (
      <ToolbarLayout>
        <Container>
          <Spinner size="lg" />
        </Container>
      </ToolbarLayout>
    );
  }

  return (
    <ToolbarLayout>
      <Container>
        <Header>
          <h2 className="text-2xl font-bold">{t('title')}</h2>
          <Button
            id="new-collection-btn"
            color="primary"
            startContent={<FiPlus />}
            onPress={handleCreate}
            isDisabled={!canCreate}
          >
            {t('newCollection')}
          </Button>
        </Header>

        {collections.length === 0 ? (
          <Card>
            <CardBody style={{ textAlign: 'center', padding: '40px' }}>
              <span style={{ color: '#9CA3AF' }}>{t('emptyState')}</span>
            </CardBody>
          </Card>
        ) : (
          collections.map((collection) => (
            <div
              id={`collection-${collection.id}`}
              key={collection.id}
              onClick={() => {
                router.push(`/collections/${collection.id}`);
              }}
            >
              <CollectionCard style={{ cursor: 'pointer' }}>
                <CardHeader>
                  <div>
                    <h4
                      id={`collection-name-${collection.id}`}
                      style={{ margin: 0, fontSize: 16, fontWeight: 600 }}
                    >
                      {collection.name}
                    </h4>
                    {collection.ownerId === (session?.user as any)?.userId && (
                      <span
                        style={{
                          fontSize: 12,
                          color: '#9CA3AF',
                          marginTop: 4,
                          display: 'block',
                        }}
                      >
                        {t('owner')}
                      </span>
                    )}
                  </div>
                  <Actions>
                    <IconBtn
                      id={`download-${collection.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload(collection);
                      }}
                      title={t('download')}
                      disabled={
                        (isExporting &&
                          exportingCollectionId === collection.id) ||
                        downloadingId === collection.id
                      }
                    >
                      {(isExporting &&
                        exportingCollectionId === collection.id) ||
                      downloadingId === collection.id ? (
                        <Spinner size="sm" />
                      ) : (
                        <FiDownload size={18} />
                      )}
                    </IconBtn>
                    <IconBtn
                      id={`edit-${collection.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!canUpdate) return;
                        handleEdit(collection);
                      }}
                      title={t('edit')}
                      style={{ color: !canDelete ? '#9CA3AF' : 'black' }}
                      disabled={!canUpdate}
                    >
                      <EditIcon size={18} />
                    </IconBtn>
                    {collection.ownerId === (session?.user as any)?.userId && (
                      <Popconfirm
                        title={t('deleteTitle')}
                        description={t('deleteDescription')}
                        onConfirm={(e) => {
                          e?.stopPropagation();
                          handleDelete(collection.id);
                        }}
                        onCancel={(e) => e?.stopPropagation()}
                        okText={t('yes')}
                        cancelText={t('no')}
                        disabled={!canDelete}
                      >
                        <IconBtn
                          id={`delete-${collection.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                          title={t('delete')}
                          style={{ color: !canDelete ? '#9CA3AF' : '#ef4444' }}
                          disabled={!canDelete}
                        >
                          <TrashIcon size={18} />
                        </IconBtn>
                      </Popconfirm>
                    )}
                  </Actions>
                </CardHeader>
                <CardContent>
                  {collection.ownerId === (session?.user as any)?.userId &&
                    collection.allowedUserIds &&
                    collection.allowedUserIds.length > 0 && (
                      <div>
                        <span
                          style={{
                            fontSize: 13,
                            color: '#9CA3AF',
                            marginBottom: 8,
                            display: 'block',
                          }}
                        >
                          {t('sharedWith')}
                        </span>
                        <div
                          style={{
                            display: 'flex',
                            gap: '6px',
                            flexWrap: 'wrap',
                          }}
                        >
                          {collection.allowedUserIds.map((userId) => (
                            <UserBadge key={userId}>
                              <UsersIcon size={12} />
                              {getUserName(userId)}
                            </UserBadge>
                          ))}
                        </div>
                      </div>
                    )}
                </CardContent>
              </CollectionCard>
            </div>
          ))
        )}

        <Modal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          size="2xl"
        >
          <ModalContent>
            <ModalHeader>
              <h3 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>
                {editingCollection ? t('editModalTitle') : t('newModalTitle')}
              </h3>
            </ModalHeader>
            <ModalBody>
              <Input
                id="collection-name-input"
                label={t('collectionNameLabel')}
                placeholder={t('collectionNamePlaceholder')}
                value={formData.name}
                isRequired
                isInvalid={nameMissing}
                errorMessage={t('nameRequired')}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, name: e.target.value }));
                  setNameMissing(false);
                }}
              />
              <div style={{ height: 16 }} />
              <span style={{ fontSize: 14, fontWeight: 500 }}>
                {t('shareWithUsers')}
              </span>
              <div style={{ height: 8 }} />
              <div
                style={{
                  maxHeight: '300px',
                  overflowY: 'auto',
                  border: '1px solid #e5e7eb',
                  borderRadius: '8px',
                  padding: '8px',
                }}
              >
                {users
                  .filter((user) => user.id !== (session as any)?.user?.userId)
                  .map((user) => (
                    <label
                      key={user.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        padding: '8px',
                        cursor: 'pointer',
                        borderRadius: '6px',
                        transition: 'background 150ms ease',
                      }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.background = '#f9fafb')
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.background = 'transparent')
                      }
                    >
                      <input
                        id={`collection-user-${user.id}`}
                        type="checkbox"
                        checked={formData.allowedUserIds.includes(user.id)}
                        onChange={() => toggleUser(user.id)}
                        style={{ marginRight: '12px' }}
                      />
                      <div>
                        <span style={{ fontSize: 14 }}>
                          {user.name || user.email}
                        </span>
                        {user.name && (
                          <span
                            style={{
                              fontSize: 12,
                              color: '#9CA3AF',
                              display: 'block',
                            }}
                          >
                            {user.email}
                          </span>
                        )}
                      </div>
                    </label>
                  ))}
              </div>
            </ModalBody>
            <ModalFooter>
              <Button
                id="collection-modal-cancel"
                variant="flat"
                onPress={() => setModalOpen(false)}
              >
                {t('cancel')}
              </Button>
              <Button
                id="collection-modal-submit"
                color="primary"
                onPress={handleSubmit}
                isDisabled={
                  createMutation.isLoading || updateMutation.isLoading
                }
              >
                {editingCollection ? t('update') : t('create')}
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
      </Container>
    </ToolbarLayout>
  );
};

export const getServerSideProps: GetServerSideProps = async () => {
  const localeObj = await loadLocale(process.env.LOCALE);

  return {
    props: {
      locale: localeObj,
    },
  };
};

export default Collections;
