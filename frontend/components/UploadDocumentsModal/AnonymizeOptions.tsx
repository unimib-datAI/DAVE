import { Input, Select, SelectItem } from '@heroui/react';
import { Checkbox } from '@/components/Checkbox';
import { useText } from '@/components/TranslationProvider';
import { UploadFileType } from './types';

type AnonymizeOptionsProps = {
  toAnonymize: boolean;
  onToAnonymizeChange: (value: boolean) => void;
  activeTab: UploadFileType;
  anonymizeTypes: string[];
  onAnonymizeTypesChange: (types: string[]) => void;
  anonymizeTypesInput: string;
  onAnonymizeTypesInputChange: (value: string) => void;
  jsonEntityTypes: string[];
  loadingJsonEntityTypes: boolean;
};

const AnonymizeOptions = ({
  toAnonymize,
  onToAnonymizeChange,
  activeTab,
  anonymizeTypes,
  onAnonymizeTypesChange,
  anonymizeTypesInput,
  onAnonymizeTypesInputChange,
  jsonEntityTypes,
  loadingJsonEntityTypes,
}: AnonymizeOptionsProps) => {
  const t = useText('uploadModal');

  return (
    <div className="mb-4">
      <Checkbox
        checked={toAnonymize}
        onChange={(e: any) =>
          onToAnonymizeChange(Boolean(e?.target?.checked ?? e))
        }
        classNames={{ label: 'text-sm text-foreground' }}
      >
        {t('anonymize')}
      </Checkbox>
      {toAnonymize && (
        <div className="mt-3 ml-6">
          <span className="mb-1 block text-sm text-foreground">
            {t('anonymizeTypesLabel')}
          </span>

          {activeTab === 'json' ? (
            <Select
              aria-label={t('anonymizeTypesLabel')}
              selectionMode="multiple"
              placeholder={t('anonymizeTypesPlaceholder')}
              selectedKeys={new Set(anonymizeTypes)}
              onSelectionChange={(keys) => {
                const vals =
                  keys === 'all'
                    ? jsonEntityTypes
                    : Array.from(keys).map(String);
                onAnonymizeTypesChange(vals);
              }}
              isLoading={loadingJsonEntityTypes}
              isClearable
              radius="sm"
              className="w-full"
            >
              {jsonEntityTypes.map((type) => (
                <SelectItem key={type}>{type}</SelectItem>
              ))}
            </Select>
          ) : (
            <>
              <Input
                placeholder={t('anonymizeTypesPlaceholder')}
                value={anonymizeTypesInput}
                onChange={(e) => onAnonymizeTypesInputChange(e.target.value)}
                onBlur={() => {
                  const types = anonymizeTypesInput
                    .split(',')
                    .map((type) => type.trim())
                    .filter((type) => type.length > 0);
                  onAnonymizeTypesChange(types);
                }}
                radius="sm"
                classNames={{
                  inputWrapper: 'bg-secondary',
                  input: 'text-foreground placeholder:text-muted-foreground',
                }}
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                {t('anonymizeTypesHelp')}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default AnonymizeOptions;
