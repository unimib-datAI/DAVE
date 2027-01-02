import { useRouter } from 'next/router';
import { useText } from '../TranslationProvider';
import ToolbarHeading from './ToolbarHeading';

type SettingsToolbarHeadingProps = {
  fallbackHref?: string;
};

const SettingsToolbarHeading = ({
  fallbackHref = '/',
}: SettingsToolbarHeadingProps) => {
  const router = useRouter();
  const t = useText('settings');
  const commonT = useText('common');

  const handleBack = () => {
    // From settings sub-pages always go back to the main settings page.
    if (router.pathname !== '/settings') {
      router.push('/settings');
      return;
    }

    if (typeof window === 'undefined') {
      router.push(fallbackHref);
      return;
    }

    let previousPathname: string | null = null;
    try {
      previousPathname = window.sessionStorage.getItem(
        'dave_previous_pathname'
      );
    } catch {
      // ignore storage errors
    }

    // Return to the previous page only when it was a normal app page,
    // not another settings page.
    const canGoBack =
      Boolean(previousPathname) &&
      !previousPathname!.startsWith('/settings') &&
      window.history.length > 1;

    if (canGoBack) {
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
