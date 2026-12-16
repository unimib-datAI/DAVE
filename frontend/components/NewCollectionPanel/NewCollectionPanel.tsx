import { FormEvent, useEffect, useState } from 'react';
import { Button, Spinner } from '@heroui/react';
import { cn } from '@/lib/utils';
import { useMutation, useQuery } from '@/utils/trpc';
import { isAuthDisabled } from '@/utils/auth';
import { useText } from '@/components/TranslationProvider';

type ShareableUser = {
  id: string;
  email?: string;
  username?: string;
  name?: string;
};

type NewCollectionPanelProps = {
  isOpen: boolean;
  token?: string;
  currentUserId?: string;
  onClose: () => void;
  onCreated: () => void;
};

const NewCollectionPanel = ({
  isOpen,
  token,
  currentUserId,
  onClose,
  onCreated,
}: NewCollectionPanelProps) => {
  const t = useText('collections');
  const authDisabled = isAuthDisabled();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>([]);

  const {
    data: usersData,
    isLoading: usersLoading,
    isError: usersError,
  } = useQuery(['user.getAllUsers', { token }], {
    enabled: isOpen && (authDisabled || !!token),
  });

  const createMutation = useMutation(['collection.create'], {
    onSuccess: () => {
      onCreated();
      onClose();
    },
    onError: (err: any) => {
      console.warn('[collection.create] error', err);
    },
  });

  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setAllowedUserIds([]);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const shareableUsers = ((usersData ?? []) as ShareableUser[]).filter(
    (user) => user.id !== currentUserId
  );

  const toggleUser = (userId: string) => {
    setAllowedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  };

  const submit = () => {
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();
    if (!trimmedName || createMutation.isLoading) return;
    createMutation.mutate({
      name: trimmedName,
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      allowedUserIds,
      token: authDisabled ? undefined : token,
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit();
  };

  return (
    <aside
      aria-hidden={!isOpen}
      inert={!isOpen}
      aria-label={t('newModalTitle')}
      className={cn(
        'fixed bottom-0 right-0 top-[var(--toolbar-height)] z-30 flex w-full max-w-[600px] flex-col border-l border-border bg-background transition-transform duration-300 ease-out',
        isOpen ? 'translate-x-0' : 'pointer-events-none translate-x-full'
      )}
    >
      <form
        onSubmit={handleSubmit}
        className="flex h-full flex-col overflow-y-auto px-10 py-10"
      >
        <h2 className="text-2xl font-semibold text-foreground">
          {t('newModalTitle')}
        </h2>

        <div className="mt-8 space-y-5">
          <div>
            <label
              htmlFor="new-collection-name"
              className="block text-sm font-medium text-foreground"
            >
              {t('nameLabel')}
            </label>
            <input
              id="new-collection-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('nameInputPlaceholder')}
              className="mt-2 h-10 w-full rounded-md bg-secondary px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label
              htmlFor="new-collection-description"
              className="block text-sm font-medium text-foreground"
            >
              {t('descriptionLabel')}
            </label>
            <textarea
              id="new-collection-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('descriptionInputPlaceholder')}
              className="mt-2 w-full resize-none rounded-md bg-secondary px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <p className="text-sm font-medium text-foreground">
              {t('shareWithLabel')}
            </p>
            <div className="mt-2 max-h-[320px] overflow-y-auto rounded-md bg-secondary p-2">
              {usersLoading ? (
                <div className="flex justify-center py-6">
                  <Spinner size="sm" />
                </div>
              ) : usersError || shareableUsers.length === 0 ? (
                <p className="px-2 py-3 text-sm text-muted-foreground">
                  {t('noUsersAvailable')}
                </p>
              ) : (
                shareableUsers.map((user) => {
                  const displayName =
                    user.name || user.username || user.email || '';
                  return (
                    <label
                      key={user.id}
                      className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 transition-colors hover:bg-accent"
                    >
                      <input
                        type="checkbox"
                        checked={allowedUserIds.includes(user.id)}
                        onChange={() => toggleUser(user.id)}
                        className="mt-0.5 h-4 w-4 cursor-pointer rounded border-border accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {displayName}
                        </span>
                        {user.email && displayName !== user.email && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {user.email}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="mt-auto pt-10">
          {createMutation.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t('createError')}
            </p>
          )}
          <div className="mt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="flat"
              radius="sm"
              className="h-9 bg-secondary px-4 text-sm font-medium text-primary"
              onPress={onClose}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              color="primary"
              radius="sm"
              className="h-9 px-4 text-sm font-medium"
              isDisabled={!name.trim() || createMutation.isLoading}
              onPress={submit}
            >
              {t('confirm')}
            </Button>
          </div>
        </div>
      </form>
    </aside>
  );
};

export default NewCollectionPanel;
