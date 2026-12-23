import { Button } from '@heroui/react';
import { FiX } from '@react-icons/all-files/fi/FiX';

type SelectedFilesListProps = {
  files: File[];
  title: string;
  onRemove: (index: number) => void;
};

const SelectedFilesList = ({
  files,
  title,
  onRemove,
}: SelectedFilesListProps) => (
  <div className="flex flex-col gap-2">
    <strong className="text-sm font-semibold text-foreground">{title}</strong>
    {files.map((file, index) => (
      <div
        data-testid="upload-file-item"
        key={index}
        className="flex items-center justify-between gap-3 rounded-md border border-border bg-secondary px-3 py-2"
      >
        <span className="min-w-0 truncate text-sm text-foreground">
          {file.name}
        </span>
        <Button
          isIconOnly
          size="sm"
          variant="light"
          radius="sm"
          aria-label={`Remove ${file.name}`}
          title={`Remove ${file.name}`}
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onPress={() => onRemove(index)}
        >
          <FiX />
        </Button>
      </div>
    ))}
  </div>
);

export default SelectedFilesList;
