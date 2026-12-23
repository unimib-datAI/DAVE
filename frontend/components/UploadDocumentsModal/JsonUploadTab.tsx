import { useText } from '@/components/TranslationProvider';
import { UploadFileType } from './types';
import UploadDropZone from './UploadDropZone';
import SelectedFilesList from './SelectedFilesList';

type JsonUploadTabProps = {
  selectedFiles: File[];
  onFiles: (files: File[], fileType: UploadFileType) => void;
  onRemoveFile: (index: number) => void;
};

const JsonUploadTab = ({
  selectedFiles,
  onFiles,
  onRemoveFile,
}: JsonUploadTabProps) => {
  const t = useText('uploadModal');

  return (
    <div className="flex flex-col gap-4 py-4">
      {selectedFiles.length === 0 && (
        <UploadDropZone
          id="upload-file-input"
          dataTestId="upload-file-input"
          accept=".json"
          fileType="json"
          onFiles={onFiles}
          dropLabel={t('jsonTab.dropFiles')}
          clickLabel={t('jsonTab.clickSelect')}
          description={t('jsonTab.description')}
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

export default JsonUploadTab;
