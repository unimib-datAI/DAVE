import { GetServerSideProps } from 'next';
import { getSession } from 'next-auth/react';
import {
  SettingsToolbarHeading,
  ToolbarLayout,
} from '@/components/ToolbarLayout';
import styled from '@emotion/styled';
import Link from 'next/link';
import { FiCpu } from '@react-icons/all-files/fi/FiCpu';
import { FiSettings } from '@react-icons/all-files/fi/FiSettings';
import { FiGlobe } from '@react-icons/all-files/fi/FiGlobe';
import { FiSliders } from '@react-icons/all-files/fi/FiSliders';
import { FiShield } from '@react-icons/all-files/fi/FiShield';
import { FiDatabase } from '@react-icons/all-files/fi/FiDatabase';
import { Card, Spacer } from '@heroui/react';
import Text from '@/components/HtmlText';
import { BaseSelect, Option } from '@/components/BaseSelect';
import { useText } from '@/components/TranslationProvider';
import { useIsAdmin } from '@/hooks';
import { useEffect, useState } from 'react';
import { loadLocale } from '@/translation';

const Container = styled.div({
  maxWidth: '1200px',
  margin: '0 auto',
  padding: '40px 24px',
});

const Title = styled.h1({
  fontSize: '32px',
  fontWeight: 700,
  marginBottom: '8px',
  color: 'var(--foreground)',
});

const Subtitle = styled.p({
  fontSize: '16px',
  color: 'var(--muted-foreground)',
  marginBottom: '40px',
});

const SettingsGrid = styled.div({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
  gap: '24px',
  marginTop: '24px',
});

const SettingCard = styled.div({
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  padding: '24px',
  borderRadius: '12px',
  border: '1px solid var(--border)',
  backgroundColor: 'var(--card)',
  transition: 'all 0.2s ease',
  cursor: 'pointer',
  textDecoration: 'none',
  color: 'inherit',

  '&:hover': {
    borderColor: 'var(--primary)',
    boxShadow:
      '0 4px 12px color-mix(in srgb, var(--foreground) 10%, transparent)',
    transform: 'translateY(-2px)',
  },
});

const IconWrapper = styled.div({
  width: '48px',
  height: '48px',
  borderRadius: '12px',
  backgroundColor: 'var(--secondary)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  marginBottom: '16px',
  fontSize: '24px',
  color: 'var(--primary)',
});

const CardTitle = styled.h3({
  fontSize: '18px',
  fontWeight: 600,
  marginBottom: '8px',
  color: 'var(--foreground)',
});

const CardDescription = styled.p({
  fontSize: '14px',
  color: 'var(--muted-foreground)',
  lineHeight: '1.5',
});

const LanguageCard = styled.div({
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  padding: '24px',
  borderRadius: '12px',
  border: '1px solid var(--border)',
  backgroundColor: 'var(--card)',
});

const SettingsPage = () => {
  const t = useText('settings');
  const isAdmin = useIsAdmin();
  const [selectedLanguage, setSelectedLanguage] = useState<string>('');

  useEffect(() => {
    // Prefer a stored locale in localStorage (client-side). Fall back to cookie or 'eng'.
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('locale');
      if (stored) {
        setSelectedLanguage(stored);
        return;
      }
    }

    // Get current language from cookie or default to 'eng'
    const cookies = document.cookie.split(';').reduce((acc, cookie) => {
      const [key, value] = cookie.trim().split('=');
      acc[key] = value;
      return acc;
    }, {} as Record<string, string>);
    const currentLocale = cookies.locale || 'eng';
    setSelectedLanguage(currentLocale);
  }, []);

  const handleLanguageChange = (value: string) => {
    // Persist selected locale to cookie (so SSR requests still have a fallback)
    try {
      const expires = new Date();
      expires.setFullYear(expires.getFullYear() + 1);
      document.cookie = `locale=${value}; expires=${expires.toUTCString()}; path=/`;
    } catch (e) {
      // ignore cookie write errors
    }

    // Persist the chosen locale to localStorage so the client-side TranslationProvider can pick it up.
    try {
      localStorage.setItem('locale', value);
    } catch (e) {
      // Ignore localStorage write errors
    }

    // Dispatch a custom event so same-tab listeners can react immediately.
    try {
      window.dispatchEvent(new CustomEvent('localeChange', { detail: value }));
    } catch (e) {
      // ignore
    }

    // Keep local UI state in sync
    setSelectedLanguage(value);

    // Simplest, most reliable approach: perform a full reload so server and client are both in the new locale.
    // This ensures pages that only read the locale on first render (SSR or mounted code) show the new language.
    try {
      window.location.reload();
    } catch (e) {
      // If reload somehow fails, there's not much else to do; components may still update via the event.
    }
  };

  return (
    <ToolbarLayout toolbarLeft={<SettingsToolbarHeading fallbackHref="/" />}>
      <Container>
        <Title>{t('title')}</Title>
        <Subtitle>{t('subtitle')}</Subtitle>

        <SettingsGrid>
          <LanguageCard>
            <IconWrapper>
              <FiGlobe />
            </IconWrapper>
            <CardTitle>{t('language.label')}</CardTitle>
            <CardDescription>{t('language.description')}</CardDescription>
            <Spacer y={1} />
            <BaseSelect
              value={selectedLanguage}
              onChange={(e, val) => handleLanguageChange(val as string)}
              inputProps={{ placeholder: t('language.selectPlaceholder') }}
              isSearchable={false}
            >
              <Option value="eng" label={t('language.english')}>
                {t('language.english')}
              </Option>
              <Option value="ita" label={t('language.italian')}>
                {t('language.italian')}
              </Option>
            </BaseSelect>
          </LanguageCard>

          <Link
            href="/settings/llm"
            style={{ display: 'block', height: '100%' }}
          >
            <SettingCard>
              <IconWrapper>
                <FiCpu />
              </IconWrapper>
              <CardTitle>{t('llmConfig.title')}</CardTitle>
              <CardDescription>{t('llmConfig.description')}</CardDescription>
            </SettingCard>
          </Link>

          <Link
            href="/settings/annotation-configuration"
            style={{ display: 'block', height: '100%' }}
          >
            <SettingCard>
              <IconWrapper>
                <FiSliders />
              </IconWrapper>
              <CardTitle>{t('annotationConfig.title')}</CardTitle>
              <CardDescription>
                {t('annotationConfig.description')}
              </CardDescription>
            </SettingCard>
          </Link>

          <Link
            href="/settings/knowledge-services"
            style={{ display: 'block', height: '100%' }}
          >
            <SettingCard>
              <IconWrapper>
                <FiDatabase />
              </IconWrapper>
              <CardTitle>Knowledge services</CardTitle>
              <CardDescription>
                Connect external knowledge bases by URI, use them in chat and
                import them into a collection.
              </CardDescription>
            </SettingCard>
          </Link>

          {isAdmin && (
            <Link href="/admin" style={{ display: 'block', height: '100%' }}>
              <SettingCard>
                <IconWrapper>
                  <FiShield />
                </IconWrapper>
                <CardTitle>{t('adminPanel.title')}</CardTitle>
                <CardDescription>{t('adminPanel.description')}</CardDescription>
              </SettingCard>
            </Link>
          )}

          {/* Placeholder for future settings */}
          <SettingCard
            style={{
              opacity: 0.6,
              cursor: 'not-allowed',
              pointerEvents: 'none',
            }}
          >
            <IconWrapper>
              <FiSettings />
            </IconWrapper>
            <CardTitle>{t('generalSettings.title')}</CardTitle>
            <CardDescription>
              {t('generalSettings.description')}
            </CardDescription>
          </SettingCard>
        </SettingsGrid>
      </Container>
    </ToolbarLayout>
  );
};

// Protect this page - require authentication unless USE_AUTH is false
export const getServerSideProps: GetServerSideProps = async (context) => {
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);

    if (!session) {
      return {
        redirect: {
          destination: '/sign-in',
          permanent: false,
        },
      };
    }
  }

  // Check for locale in cookies, fallback to env
  const localeObj = await loadLocale(
    context.req.cookies.locale,
    process.env.LOCALE
  );

  return {
    props: {
      locale: localeObj,
    },
  };
};

export default SettingsPage;
