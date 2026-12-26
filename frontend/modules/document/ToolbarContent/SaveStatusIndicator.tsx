import { useText } from '@/components';

type SaveStatusIndicatorProps = {
  hasUnsavedChanges?: boolean;
};

const SaveStatusIndicator = ({
  hasUnsavedChanges = false,
}: SaveStatusIndicatorProps) => {
  const t = useText('document');

  if (!hasUnsavedChanges) {
    return null;
  }

  return (
    <span
      title={t('toolbar.unsavedChanges')}
      className="whitespace-nowrap text-sm font-semibold text-destructive"
    >
      *{t('toolbar.unsavedChanges')}
    </span>
  );
};

export default SaveStatusIndicator;
