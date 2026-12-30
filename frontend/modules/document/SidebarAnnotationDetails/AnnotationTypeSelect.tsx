import { MultiSelectAutocomplete } from '@/components/Autocomplete';
import { useText } from '@/components';
import { getAllNodeData } from '@/components/Tree';
import { useMemo } from 'react';
import {
  selectDocumentTaxonomy,
  useSelector,
} from '../DocumentProvider/selectors';

type AnnotationTypeSelectProps = {
  selectedTypes: string[];
  onChange: (types: string[]) => void;
  isDisabled?: boolean;
};

const AnnotationTypeSelect = ({
  selectedTypes,
  onChange,
  isDisabled = false,
}: AnnotationTypeSelectProps) => {
  const t = useText('document');
  const taxonomy = useSelector(selectDocumentTaxonomy);

  const options = useMemo(
    () =>
      Object.keys(taxonomy)
        .map((key) => {
          const node = getAllNodeData(taxonomy, key);
          return { key, label: node.label, color: node.color };
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [taxonomy]
  );

  const handleChange = (types: string[]) => {
    if (types.length === 0) return;
    onChange(types);
  };

  return (
    <MultiSelectAutocomplete
      options={options}
      selectedKeys={selectedTypes}
      onChange={handleChange}
      ariaLabel={t('leftSidebar.annotationDetailsContent.type')}
      placeholder={t('typePlaceholder')}
      searchPlaceholder={t('leftSidebar.annotationDetailsContent.searchType')}
      emptyMessage={t('leftSidebar.annotationDetailsContent.noTypes')}
      isDisabled={isDisabled}
      disabledTitle={t('noUpdatePermission')}
      minSelected={1}
    />
  );
};

export default AnnotationTypeSelect;
