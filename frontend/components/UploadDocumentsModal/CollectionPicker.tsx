import { useState } from 'react';
import { Button, Input } from '@heroui/react';
import { message, Select } from 'antd';
import { FiPlus } from '@react-icons/all-files/fi/FiPlus';
import { useContext, useMutation } from '@/utils/trpc';
import { useCollectionPermissions } from '@/hooks';
import { useText } from '@/components/TranslationProvider';

interface Props {
  collections: { id: string; name: string }[];
  isLoading: boolean;
  value?: string;
  onChange: (collectionId: string | null) => void;
  token?: string;
}

/** Destination collection of an upload, with inline creation of a new one. */
const CollectionPicker = ({
  collections,
  isLoading,
  value,
  onChange,
  token,
}: Props) => {
  const t = useText('uploadModal');
  const trpcContext = useContext();
  const { canCreate } = useCollectionPermissions();
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [nameMissing, setNameMissing] = useState(false);
  const createCollection = useMutation(['collection.create']);

  const closeForm = () => {
    setIsCreating(false);
    setName('');
    setNameMissing(false);
  };

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (createCollection.isLoading) return;
    if (!trimmed) {
      setNameMissing(true);
      return;
    }
    try {
      const created: any = await createCollection.mutateAsync({
        name: trimmed,
        token,
      });
      // Refetch first, so the new collection is in the list when selected.
      await trpcContext.invalidateQueries(['collection.getAll']);
      onChange(created.id);
      closeForm();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : t('collection.createFailed')
      );
    }
  };

  return (
    <div data-testid="upload-collection-picker">
      <strong
        style={{ fontSize: 14, marginBottom: '0.5rem', display: 'block' }}
      >
        {t('collection.label')}
      </strong>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <Select
          id="upload-collection-select"
          style={{ flex: 1, minWidth: 0 }}
          placeholder={t('collection.placeholder')}
          value={value}
          onChange={(id: string) => onChange(id)}
          loading={isLoading}
          status={!isLoading && !value ? 'warning' : undefined}
          showSearch
          optionFilterProp="label"
          options={collections.map((c) => ({ label: c.name, value: c.id }))}
          getPopupContainer={(trigger) =>
            trigger.parentElement || document.body
          }
          dropdownStyle={{ zIndex: 10000 }}
        />
        {canCreate && !isCreating && (
          <Button
            id="upload-new-collection-btn"
            size="sm"
            variant="flat"
            startContent={<FiPlus />}
            onPress={() => setIsCreating(true)}
          >
            {t('collection.new')}
          </Button>
        )}
      </div>

      {isCreating && (
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            alignItems: 'center',
            marginTop: '0.5rem',
          }}
        >
          <Input
            id="upload-new-collection-name"
            size="sm"
            autoFocus
            aria-label={t('collection.namePlaceholder')}
            placeholder={t('collection.namePlaceholder')}
            value={name}
            isInvalid={nameMissing}
            errorMessage={t('collection.nameRequired')}
            onChange={(e) => {
              setName(e.target.value);
              setNameMissing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
          />
          <Button
            id="upload-create-collection-btn"
            size="sm"
            color="primary"
            isLoading={createCollection.isLoading}
            onPress={handleCreate}
          >
            {t('collection.create')}
          </Button>
          <Button size="sm" variant="light" onPress={closeForm}>
            {t('collection.cancel')}
          </Button>
        </div>
      )}

      {!isLoading && !value && (
        <span
          data-testid="upload-collection-required"
          role="alert"
          style={{
            fontSize: 12,
            color: '#b45309',
            marginTop: '0.25rem',
            display: 'block',
          }}
        >
          {collections.length > 0
            ? t('collection.required')
            : canCreate
            ? t('collection.emptyCanCreate')
            : t('collection.emptyNoPermission')}
        </span>
      )}
    </div>
  );
};

export default CollectionPicker;
