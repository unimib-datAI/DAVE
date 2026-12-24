import { useRouter } from 'next/router';
import { useText } from '../TranslationProvider';
import ToolbarHeading from './ToolbarHeading';

type SettingsToolbarHeadingProps = {
  fallbackHref?: string;
};

const SettingsToolbarHeading = ({
  fallbackHref = '/settings',
}: SettingsToolbarHeadingProps) => {
  const router = useRouter();
  const t = useText('settings');
  const commonT = useText('common');

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  };

  return (
    <ToolbarHeading
      title={t('title')}
      onBack={handleBack}
      backLabel={commonT('toolbar.back')}
    />
  );
};

export default SettingsToolbarHeading;
