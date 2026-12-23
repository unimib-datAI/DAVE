import { Select, SelectItem } from '@heroui/react';
import { useText } from '@/components/TranslationProvider';
import { UploadFileType } from './types';
import UploadDropZone from './UploadDropZone';
import SelectedFilesList from './SelectedFilesList';

type UploadConfiguration = {
  _id: string;
  name: string;
};

type TxtUploadTabProps = {
  selectedFiles: File[];
  onFiles: (files: File[], fileType: UploadFileType) => void;
  onRemoveFile: (index: number) => void;
  configurations: UploadConfiguration[];
  activeConfig?: UploadConfiguration | null;
  selectedConfigId: string | null;
  onConfigChange: (configId: string | null) => void;
};

const TxtUploadTab = ({
  selectedFiles,
  onFiles,
  onRemoveFile,
  configurations,
  activeConfig,
  selectedConfigId,
  onConfigChange,
}: TxtUploadTabProps) => {
  const t = useText('uploadModal');
  const configOptions = [
    ...(activeConfig
      ? [
          {
            id: activeConfig._id,
            label: `${activeConfig.name} (Active)`,
          },
        ]
      : []),
    ...configurations
      .filter((config) => config._id !== activeConfig?._id)
      .map((config) => ({
        id: config._id,
        label: config.name,
      })),
  ];

  return (
    <div className="flex flex-col gap-4 py-4">
      <div className="mb-4">
        <strong className="mb-2 block text-sm font-semibold text-foreground">
          {t('txtTab.configLabel')}
        </strong>
        <Select
          aria-label={t('txtTab.configLabel')}
          placeholder={t('txtTab.configPlaceholder')}
          selectedKeys={
            selectedConfigId ? new Set([selectedConfigId]) : new Set()
          }
          onSelectionChange={(keys) => {
            if (keys === 'all') return;
            const next = Array.from(keys)[0];
            onConfigChange(next ? String(next) : null);
          }}
          isClearable
          radius="sm"
          className="w-full"
        >
          {configOptions.map((option) => (
            <SelectItem key={option.id}>{option.label}</SelectItem>
          ))}
        </Select>
        <span className="mt-1 block text-xs text-muted-foreground">
          {selectedConfigId
            ? t('txtTab.configText', {
                name:
                  configurations.find((c) => c._id === selectedConfigId)
                    ?.name || 'Selected',
              })
            : activeConfig
            ? t('txtTab.configActive', {
                name: activeConfig.name,
              })
            : t('txtTab.configDefault')}
        </span>
      </div>

      {selectedFiles.length === 0 && (
        <UploadDropZone
          id="txt-file-upload"
          accept=".txt"
          fileType="txt"
          onFiles={onFiles}
          dropLabel={t('txtTab.dropFiles')}
          clickLabel={t('txtTab.clickSelect')}
          description={t('txtTab.description')}
        />
      )}
      {selectedFiles.length > 0 && (
        <SelectedFilesList
          files={selectedFiles}
          onRemove={onRemoveFile}
          title={t('selectedFiles', { n: selectedFiles.length })}
        />
      )}
    </div>
  );
};

export default TxtUploadTab;
