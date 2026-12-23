import { useState } from 'react';
import { FiUpload } from '@react-icons/all-files/fi/FiUpload';
import { UploadFileType } from './types';

type UploadDropZoneProps = {
  id: string;
  accept: string;
  fileType: UploadFileType;
  onFiles: (files: File[], fileType: UploadFileType) => void;
  dropLabel: string;
  clickLabel: string;
  description: string;
  dataTestId?: string;
};

const UploadDropZone = ({
  id,
  accept,
  fileType,
  onFiles,
  dropLabel,
  clickLabel,
  description,
  dataTestId,
}: UploadDropZoneProps) => {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setIsDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
    onFiles(Array.from(event.dataTransfer.files), fileType);
  };

  return (
    <>
      <label
        htmlFor={id}
        className={`flex min-h-[200px] w-full cursor-pointer select-none flex-col items-center justify-center rounded-lg border-2 border-dashed px-8 py-10 text-center transition-colors ${
          isDragOver
            ? 'border-primary bg-secondary'
            : 'border-border bg-secondary hover:border-primary'
        }`}
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <FiUpload
          size={32}
          className="pointer-events-none text-primary"
          aria-hidden="true"
        />
        <span className="pointer-events-none mt-2 text-base font-medium text-foreground">
          {isDragOver ? dropLabel : clickLabel}
        </span>
        <span className="pointer-events-none mt-1 text-sm text-muted-foreground">
          {description}
        </span>
      </label>
      <input
        id={id}
        data-testid={dataTestId}
        type="file"
        accept={accept}
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files) {
            onFiles(Array.from(event.target.files), fileType);
          }
        }}
      />
    </>
  );
};

export default UploadDropZone;
