import { Tooltip } from '@heroui/react';
import { Fragment, ReactNode } from 'react';
import { useText } from '@/components';
import { useDocumentPermissions } from '@/hooks';
import { FiPlus } from '@react-icons/all-files/fi/FiPlus';
import { FiServer } from '@react-icons/all-files/fi/FiServer';
import { FiSettings } from '@react-icons/all-files/fi/FiSettings';
import {
  selectDocumentAction,
  selectDocumentLeftSidebarOpen,
  useDocumentDispatch,
  useSelector,
} from '../../DocumentProvider/selectors';
import { UIAction } from '../../DocumentProvider/types';
import { Leaves } from '@/components/TranslationProvider/types';
import { Translation } from '@/translation/type';
import { cn } from '@/lib/utils';

type ActionItem = {
  Icon: ReactNode;
  action: UIAction;
  label: Leaves<Translation['document']>;
  position?: 'bottom';
};

const actionItems: ActionItem[] = [
  {
    Icon: <FiPlus size={20} strokeWidth={1.75} aria-hidden="true" />,
    action: 'add',
    label: 'leftSidebar.actionsTooltips.add',
  },
  {
    Icon: <FiServer size={20} strokeWidth={1.75} aria-hidden="true" />,
    action: 'clusters',
    label: 'leftSidebar.actionsTooltips.clusters',
  },
  {
    Icon: <FiSettings size={20} strokeWidth={1.75} aria-hidden="true" />,
    action: 'settings',
    label: 'leftSidebar.actionsTooltips.settings',
    position: 'bottom',
  },
];

const buttonClasses =
  'relative z-10 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-primary-200 text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const ButtonGroup = () => {
  const t = useText('document');
  const action = useSelector(selectDocumentAction);
  const isSidebarOpen = useSelector(selectDocumentLeftSidebarOpen);
  const dispatch = useDocumentDispatch();
  const { canUpdate } = useDocumentPermissions();

  const handleButtonClick = (nextAction: UIAction) => {
    dispatch({
      type: 'changeAction',
      payload: {
        action: nextAction,
      },
    });
  };

  const renderAction = (item: ActionItem) => {
    const label = t(item.label);
    const isActive = isSidebarOpen && action.value === item.action;
    const isDisabled = !canUpdate && item.action === 'add';

    const button = (
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={isActive}
        data-action={item.action}
        disabled={isDisabled}
        onClick={() => handleButtonClick(item.action)}
        className={cn(
          buttonClasses,
          isActive ? 'bg-secondary' : 'bg-background',
          isDisabled && 'pointer-events-none opacity-40'
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 rounded-full ring-2 ring-muted-foreground ring-offset-[3px] ring-offset-background transition-[opacity,transform] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
            isActive ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
          )}
        />
        {item.Icon}
      </button>
    );

    if (isDisabled) {
      return (
        <Tooltip
          key={item.action}
          content={t('noUpdatePermission')}
          placement="right"
          color="foreground"
        >
          <span className="cursor-not-allowed">{button}</span>
        </Tooltip>
      );
    }

    return <Fragment key={item.action}>{button}</Fragment>;
  };

  const topItems = actionItems.filter((item) => item.position !== 'bottom');
  const bottomItems = actionItems.filter((item) => item.position === 'bottom');

  return (
    <div className="relative z-10 flex w-full flex-1 flex-col items-center justify-between gap-4">
      <div className="flex flex-col items-center gap-4">
        {topItems.map(renderAction)}
      </div>
      <div className="flex flex-col items-center gap-4">
        {bottomItems.map(renderAction)}
      </div>
    </div>
  );
};

export default ButtonGroup;
