import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { CatalogNode, CatalogSectionCode } from '../types';

export interface SortableWrapperProps {
  id: string;
  data: {
    sectionCode: CatalogSectionCode;
    parentChapterId?: string;
    nodeType: CatalogNode['nodeType'];
    index: number;
  };
  children: (
    handleProps: React.HTMLAttributes<HTMLButtonElement>,
  ) => React.ReactNode;
}

export const SortableRow: React.FC<SortableWrapperProps> = ({
  id,
  data,
  children,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, data });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({
        ...attributes,
        ...listeners,
      })}
    </div>
  );
};

export interface DroppableContainerProps {
  id: string;
  data: {
    kind: 'section' | 'chapter';
    sectionCode: CatalogSectionCode;
    chapterId?: string;
  };
  className?: string;
  children: React.ReactNode;
}

export const DroppableContainer: React.FC<DroppableContainerProps> = ({
  id,
  data,
  className = '',
  children,
}) => {
  const { setNodeRef, isOver } = useDroppable({ id, data });
  return (
    <div
      ref={setNodeRef}
      className={`${className} ${
        isOver
          ? 'ring-1 ring-primary/50 bg-[var(--surface-active)]/35 rounded-lg'
          : ''
      }`}
    >
      {children}
    </div>
  );
};

export { SortableContext, verticalListSortingStrategy };
