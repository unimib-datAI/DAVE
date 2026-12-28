import TypePill from '@/components/TypePill';
import { useText } from '@/components';
import { ascend, ParentNode } from '@/components/Tree';
import { cn } from '@/lib/utils';
import { Autocomplete, AutocompleteItem, Button } from '@heroui/react';
import { FormEvent, useId, useMemo, useState } from 'react';
import {
  selectDocumentTaxonomy,
  useSelector,
} from '../DocumentProvider/selectors';
import { getTypeOptions } from './hierarchy';

export type NewAnnotationType = {
  key: string;
  label: string;
  color: string;
  parent: string | null;
};

type AddAnnotationTypeFormProps = {
  onSubmit: (type: NewAnnotationType) => void;
  onCancel: () => void;
};

const DEFAULT_COLOR = '#AA9CFC';

const AddAnnotationTypeForm = ({
  onSubmit,
  onCancel,
}: AddAnnotationTypeFormProps) => {
  const t = useText('document');
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const nameInputId = useId();
  const parentLabelId = useId();

  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);

  const key = name.trim();
  const exists =
    key !== '' &&
    Object.keys(taxonomy).some(
      (typeKey) => typeKey.toLowerCase() === key.toLowerCase()
    );
  const canCreateType = key !== '' && !exists;
  const shownColor = parent
    ? (ascend(taxonomy, parent) as ParentNode).color
    : color;

  const typeOptions = useMemo(() => getTypeOptions(taxonomy), [taxonomy]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canCreateType) return;
    onSubmit({
      key,
      label: key,
      color: shownColor,
      parent: parent || null,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={nameInputId}
          className="text-sm font-medium text-foreground"
        >
          {t('modals.addType.typeNameInput')}
        </label>
        <input
          id={nameInputId}
          type="text"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('modals.addType.typeNamePlaceholder')}
          aria-invalid={exists}
          spellCheck="false"
          className={cn(
            'h-12 w-full rounded-lg bg-secondary px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary',
            exists && 'ring-2 ring-danger'
          )}
        />
        {exists && (
          <p role="alert" className="text-xs text-danger">
            {t('modals.addType.alreadyExists')}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label
          id={parentLabelId}
          className="text-sm font-medium text-foreground"
        >
          {t('modals.addType.subClassOf')}
        </label>
        <Autocomplete
          aria-labelledby={parentLabelId}
          defaultItems={typeOptions}
          selectedKey={parent || null}
          onSelectionChange={(selectedKey) =>
            setParent(selectedKey == null ? '' : String(selectedKey))
          }
          onClear={() => setParent('')}
          isClearable
          variant="flat"
          size="lg"
          placeholder={t('modals.addType.subtypePlaceholder')}
          popoverProps={{ placement: 'bottom', shouldFlip: false }}
          maxListboxHeight={192}
          scrollShadowProps={{ hideScrollBar: false }}
          classNames={{
            base: 'w-full',
            popoverContent: 'bg-popover text-popover-foreground',
          }}
          inputProps={{
            classNames: {
              inputWrapper:
                'bg-secondary shadow-none data-[hover=true]:bg-secondary group-data-[focus=true]:bg-secondary group-data-[focus-visible=true]:ring-primary group-data-[focus-visible=true]:ring-offset-0',
              input:
                'text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none',
            },
          }}
        >
          {(item) => (
            <AutocompleteItem
              key={item.key}
              textValue={item.label}
              className="px-2 py-1 data-[hover=true]:bg-secondary data-[selectable=true]:focus:bg-secondary data-[focus-visible=true]:outline-0"
            >
              <TypePill color={item.color}>{item.label}</TypePill>
            </AutocompleteItem>
          )}
        </Autocomplete>
      </div>
      <label className="flex items-center gap-3 text-sm font-medium text-foreground">
        {t('modals.addType.colorInput')}:
        <input
          type="color"
          value={shownColor}
          disabled={!!parent}
          onChange={(event) => setColor(event.target.value)}
          aria-label={t('modals.addType.colorInput')}
          className="h-7 w-12 cursor-pointer rounded-md border border-border bg-secondary p-0.5 disabled:cursor-not-allowed disabled:opacity-60"
        />
      </label>
      <div className="mt-1 flex justify-end gap-2">
        <Button
          type="button"
          variant="flat"
          className="bg-secondary text-primary"
          onPress={onCancel}
        >
          {t('modals.addType.btnCancel')}
        </Button>
        <Button type="submit" color="primary" isDisabled={!canCreateType}>
          {t('modals.addType.btnConfirm')}
        </Button>
      </div>
    </form>
  );
};

export default AddAnnotationTypeForm;
