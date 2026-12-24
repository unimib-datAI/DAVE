import { useQuery } from '@/utils/trpc';
import styled from '@emotion/styled';
import {
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem,
  Avatar,
  Spinner,
} from '@heroui/react';
import { FiSliders } from '@react-icons/all-files/fi/FiSliders';
import { FiSettings } from '@react-icons/all-files/fi/FiSettings';
import { signOut, useSession } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Skeleton from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';
import { useText } from '../TranslationProvider';
import { isAuthEnabled } from '@/utils/auth';

const LinkButton = styled.div({
  border: 'none',
  outline: 'none',
  padding: '8px 10px',
  borderRadius: '6px',
  color: 'rgb(75 85 99)',
  transition: 'background 250ms ease-out',

  '&:hover': {
    backgroundColor: 'rgb(0 0 0/0.03)',
  },
});

const LoginAvatar = () => {
  const t = useText('common');
  const router = useRouter();
  const { data, status } = useSession();

  const handleAction = (key: string | number) => {
    if (key === 'settings') {
      router.push('/settings');
      return;
    }
    if (key === 'logout' && isAuthEnabled()) {
      signOut({
        callbackUrl: '/',
      });
    }
  };

  if (status === 'loading' && !data) {
    return (
      <Skeleton
        width={40}
        height={40}
        borderRadius="50%"
        style={{ lineHeight: 'unset' }}
      />
    );
  }

  if (status === 'unauthenticated' && isAuthEnabled()) {
    return (
      <Link href="/login" passHref>
        <LinkButton>{t('toolbar.login')}</LinkButton>
      </Link>
    );
  }

  // When USE_AUTH=false or authenticated, show avatar
  const displayName = data?.user?.name || 'Anonymous';
  const avatarText = displayName.slice(0, 1).toUpperCase();
  const authEnabled = isAuthEnabled();
  const menuItems = [
    <DropdownItem
      key="settings"
      startContent={<FiSettings />}
      classNames={{
        base: 'text-foreground data-[hover=true]:bg-accent data-[focus=true]:bg-accent',
        title: 'font-semibold text-foreground',
      }}
    >
      {t('toolbar.settings')}
    </DropdownItem>,
    ...(authEnabled
      ? [
          <DropdownItem
            key="logout"
            color="danger"
            classNames={{
              base: 'text-danger data-[hover=true]:bg-danger/10 data-[focus=true]:bg-danger/10',
              title: 'font-semibold text-danger',
            }}
          >
            {t('toolbar.logout')}
          </DropdownItem>,
        ]
      : []),
  ];

  return (
    <Dropdown
      placement="bottom-end"
      classNames={{
        content:
          'overflow-hidden rounded-lg border border-border bg-background p-0 text-foreground shadow-md',
      }}
    >
      <DropdownTrigger>
        <Avatar name={avatarText} size="sm" style={{ cursor: 'pointer' }} />
      </DropdownTrigger>
      <DropdownMenu
        aria-label="User actions"
        classNames={{
          base: 'rounded-lg bg-background p-0 text-foreground',
          list: 'gap-0.5 p-1',
        }}
        onAction={(key) => handleAction(key as string)}
      >
        {menuItems}
      </DropdownMenu>
    </Dropdown>
  );
};

export default LoginAvatar;
