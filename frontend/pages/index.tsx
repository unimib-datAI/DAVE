import { useState } from 'react';
import { GetServerSideProps } from 'next';
import { getSession, useSession } from 'next-auth/react';
import { Button, Spinner } from '@heroui/react';
import { Plus, Search } from 'lucide-react';
import { useQuery } from '@/utils/trpc';
import { Collection } from '@/atoms/collection';
import { CollectionList } from '@/components/CollectionList';
import type { CollectionUser } from '@/components/CollectionList';
import { DeleteCollectionModal } from '@/components/DeleteCollectionModal';
import { NewCollectionPanel } from '@/components/NewCollectionPanel';
import { ToolbarLayout } from '@/components/ToolbarLayout';
import { useText } from '@/components/TranslationProvider';
import { useCollectionPermissions } from '@/hooks';
import { isAuthEnabled } from '@/utils/auth';
import { cn } from '@/lib/utils';
import { loadLocale } from '@/translation';

const Homepage = () => {
  const t = useText('collections');
  const authEnabled = isAuthEnabled();
  const { data: session, status } = useSession();
  const { canCreate, canUpdate, canDelete } = useCollectionPermissions();
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [collectionToEdit, setCollectionToEdit] = useState<Collection | null>(
    null
  );
  const [collectionToDelete, setCollectionToDelete] =
    useState<Collection | null>(null);
  const token = (session as any)?.accessToken as string | undefined;
  const currentUserId = (session as any)?.user?.userId as string | undefined;
  const queryEnabled = !authEnabled || (status === 'authenticated' && !!token);

  const {
    data: collectionsData,
    isLoading,
    isError,
    refetch,
  } = useQuery(['collection.getAll', { token }], {
    enabled: queryEnabled,
  });

  const collections = (collectionsData ?? []) as Collection[];
  const sharedUserIds = currentUserId
    ? Array.from(
        new Set(
          collections.flatMap((collection) =>
            (collection.allowedUserIds ?? []).filter(
              (id) => id !== currentUserId
            )
          )
        )
      )
    : [];
  const { data: sharedUsersData } = useQuery(
    ['user.getUsersByIds', { ids: sharedUserIds, token }],
    {
      enabled: queryEnabled && sharedUserIds.length > 0,
      retry: false,
    }
  );
  const usersById = new Map(
    ((sharedUsersData ?? []) as CollectionUser[]).map((user) => [
      user.id,
      user,
    ])
  );
  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredCollections = trimmedQuery
    ? collections.filter((collection) =>
        collection.name.toLowerCase().includes(trimmedQuery)
      )
    : collections;
  const isLoadingView =
    (authEnabled && status === 'loading') || (queryEnabled && isLoading);

  return (
    <ToolbarLayout>
      <div className="relative h-[calc(100vh-var(--toolbar-height))] overflow-hidden">
        <div
          className={cn(
            'h-full transition-[margin-right] duration-300 ease-out',
            isPanelOpen && 'lg:mr-[600px]'
          )}
        >
          <main className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden px-6 py-10">
            <h1 className="shrink-0 text-2xl font-semibold text-foreground">
              {t('title')}
            </h1>

            <div className="mt-4 flex shrink-0 items-center gap-3">
              <div className="flex h-10 flex-1 items-center gap-2 rounded-md bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary">
                <Search
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  aria-label={t('searchPlaceholder')}
                  placeholder={t('searchPlaceholder')}
                  className="h-full w-full appearance-none bg-transparent p-0 text-sm leading-10 text-foreground outline-none placeholder:text-muted-foreground"
                />
              </div>
              <Button
                color="primary"
                radius="sm"
                className="h-10 min-w-0 px-4 text-sm font-medium"
                startContent={<Plus size={16} aria-hidden="true" />}
                isDisabled={!canCreate}
                onPress={() => {
                  setCollectionToEdit(null);
                  setIsPanelOpen(true);
                }}
              >
                {t('addCollection')}
              </Button>
            </div>

            <div className="mt-10 min-h-0 flex-1 overflow-y-auto">
              {isLoadingView ? (
                <div className="flex justify-center py-10">
                  <Spinner size="lg" />
                </div>
              ) : isError ? (
                <p className="py-10 text-center text-sm text-destructive">
                  {t('loadError')}
                </p>
              ) : collections.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {t('emptyState')}
                </p>
              ) : filteredCollections.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {t('noSearchResults')}
                </p>
              ) : (
                <CollectionList
                  collections={filteredCollections}
                  usersById={usersById}
                  currentUserId={currentUserId}
                  canDelete={canDelete}
                  canEdit={canUpdate}
                  onDelete={setCollectionToDelete}
                  onEdit={(collection) => {
                    setCollectionToEdit(collection);
                    setIsPanelOpen(true);
                  }}
                />
              )}
            </div>
          </main>
        </div>

        <div
          aria-hidden="true"
          onClick={() => setIsPanelOpen(false)}
          className={cn(
            'fixed bottom-0 left-0 right-0 top-[var(--toolbar-height)] z-20 bg-secondary transition-opacity duration-300',
            isPanelOpen
              ? 'pointer-events-auto opacity-80'
              : 'pointer-events-none opacity-0'
          )}
        />

        <NewCollectionPanel
          isOpen={isPanelOpen}
          collection={collectionToEdit}
          token={token}
          currentUserId={currentUserId}
          onClose={() => setIsPanelOpen(false)}
          onSaved={refetch}
        />

        <DeleteCollectionModal
          collection={collectionToDelete}
          token={token}
          onClose={() => setCollectionToDelete(null)}
          onDeleted={refetch}
        />
      </div>
    </ToolbarLayout>
  );
};

// Protect this page - require authentication unless USE_AUTH is false
export const getServerSideProps: GetServerSideProps = async (context) => {
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);

    if (!session) {
      return {
        redirect: {
          destination: '/sign-in',
          permanent: false,
        },
      };
    }
  }

  const localeObj = await loadLocale(process.env.LOCALE, 'eng');

  return {
    props: {
      locale: localeObj,
    },
  };
};

export default Homepage;
