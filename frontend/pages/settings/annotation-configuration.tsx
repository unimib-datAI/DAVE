import { GetServerSideProps } from 'next';
import { getSession } from 'next-auth/react';
import styled from '@emotion/styled';
import Link from 'next/link';
import {
  SettingsToolbarHeading,
  ToolbarLayout,
} from '@/components/ToolbarLayout';
import { useText } from '@/components/TranslationProvider';
import AnnotationConfigurationPage from '../annotation-configuration';
import { loadLocale } from '@/translation';

const Container = styled.div({
  maxWidth: '900px',
  margin: '0 auto',
  padding: '40px 24px',
});

const Title = styled.h1({
  fontSize: '32px',
  fontWeight: 700,
  marginBottom: '8px',
  color: 'var(--foreground)',
});

const Breadcrumb = styled.div({
  fontSize: '14px',
  color: 'var(--muted-foreground)',
  marginBottom: '16px',

  '& a': {
    color: 'var(--primary)',
    textDecoration: 'none',
    '&:hover': {
      textDecoration: 'underline',
    },
  },
});

const Subtitle = styled.p({
  fontSize: '16px',
  color: 'var(--muted-foreground)',
  marginBottom: '32px',
  lineHeight: '1.6',
});

type Props = {
  locale: any;
};

export default function SettingsAnnotationConfigurationPage(_: Props) {
  const t = useText('settings');

  return (
    <ToolbarLayout toolbarLeft={<SettingsToolbarHeading />}>
      <Container>
        <Breadcrumb>
          <Link href="/settings">Settings</Link> /{' '}
          {t('annotationConfig.header')}
        </Breadcrumb>
        <Title>{t('annotationConfig.header')}</Title>
        <Subtitle>{t('annotationConfig.description')}</Subtitle>
        <AnnotationConfigurationPage embedded />
      </Container>
    </ToolbarLayout>
  );
}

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
