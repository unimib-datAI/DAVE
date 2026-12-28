import { cn } from '@/lib/utils';
import { HierarchicalType } from './hierarchy';

type TypeHierarchyConnectorsProps = {
  type: HierarchicalType;
};

const TypeHierarchyConnectors = ({ type }: TypeHierarchyConnectorsProps) => {
  if (type.depth === 0) return null;

  return (
    <>
      {Array.from({ length: type.depth }, (_, columnIndex) => {
        const isOwnConnector = columnIndex === type.depth - 1;
        const hasAncestorContinuation =
          !isOwnConnector && type.ancestorContinuations[columnIndex];
        return (
          <span
            key={columnIndex}
            aria-hidden="true"
            className="relative block w-8 shrink-0 self-stretch"
          >
            {isOwnConnector ? (
              <>
                <span
                  className={cn(
                    'absolute left-2 w-0.5 bg-border',
                    type.isLastSibling
                      ? '-top-1 h-[calc(50%+4px)]'
                      : '-top-1 -bottom-3'
                  )}
                />
                <span className="absolute left-2 top-1/2 h-0.5 w-5 bg-border" />
              </>
            ) : hasAncestorContinuation ? (
              <span className="absolute -top-1 -bottom-3 left-2 w-0.5 bg-border" />
            ) : null}
          </span>
        );
      })}
    </>
  );
};

export default TypeHierarchyConnectors;
