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
    if (typeof window === 'undefined') {
      router.push(
        router.pathname.startsWith('/settings') &&
          router.pathname !== '/settings'
          ? '/settings'
          : fallbackHref
      );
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

    const isSettingsSubpage =
      router.pathname.startsWith('/settings') &&
      router.pathname !== '/settings';

    if (isSettingsSubpage) {
      // A settings sub-page opened from a normal page (e.g. the chat's
      // settings cog) returns to that page; otherwise it goes to Settings.
      if (canGoBack) {
        router.back();
      } else {
        router.push('/settings');
      }
      return;
    }

    if (router.pathname === '/settings') {
      if (canGoBack) {
        router.back();
      } else {
        router.push(fallbackHref);
      }
      return;
    }

    router.push('/settings');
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
