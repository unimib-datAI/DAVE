import {
  Autocomplete as HeroUIAutocomplete,
  type AutocompleteProps as HeroUIAutocompleteProps,
} from '@heroui/react';
import { cn } from '@/lib/utils';

export type AutocompleteProps<T extends object = object> =
  HeroUIAutocompleteProps<T>;

export function Autocomplete<T extends object = object>({
  variant = 'flat',
  size = 'lg',
  isVirtualized = false,
  popoverProps,
  scrollShadowProps,
  classNames,
  inputProps,
  ...props
}: AutocompleteProps<T>) {
  const isFlat = variant === 'flat';

  return (
    <HeroUIAutocomplete
      variant={variant}
      size={size}
      isVirtualized={isVirtualized}
      popoverProps={{
        placement: 'bottom',
        shouldFlip: false,
        ...popoverProps,
      }}
      scrollShadowProps={{
        hideScrollBar: false,
        ...scrollShadowProps,
      }}
      classNames={{
        ...classNames,
        base: cn('w-full', classNames?.base),
        popoverContent: cn(
          'bg-popover text-popover-foreground',
          classNames?.popoverContent
        ),
      }}
      inputProps={{
        ...inputProps,
        classNames: {
          ...inputProps?.classNames,
          inputWrapper: cn(
            isFlat &&
              'bg-secondary shadow-none data-[hover=true]:bg-secondary group-data-[focus=true]:bg-secondary group-data-[focus-visible=true]:ring-ring group-data-[focus-visible=true]:ring-offset-0',
            inputProps?.classNames?.inputWrapper
          ),
          input: cn(
            'text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none',
            inputProps?.classNames?.input
          ),
        },
      }}
      {...props}
    />
  );
}

export { AutocompleteItem, AutocompleteSection } from '@heroui/react';
export type {
  AutocompleteItemProps,
  AutocompleteSectionProps,
} from '@heroui/react';
