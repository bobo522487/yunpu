import { createElement, useEffect, useState, type ComponentType } from 'react';
import type { ReactNodeViewProps } from '@tiptap/react';
import { PersonMentionView } from './PersonMentionView';

const mentionViewListeners = new Set<() => void>();

export function notifyPersonMentionViews(): void {
  mentionViewListeners.forEach((listener) => listener());
}

export function createPersonMentionView(
  getPeople: () => Array<{ id: string; name: string }>,
): ComponentType<ReactNodeViewProps> {
  return function PersonMentionViewWithPeople(props: ReactNodeViewProps) {
    const [, setRefreshTick] = useState(0);
    useEffect(() => {
      const bump = () => setRefreshTick((t) => t + 1);
      mentionViewListeners.add(bump);
      return () => {
        mentionViewListeners.delete(bump);
      };
    }, []);

    return createElement(PersonMentionView, { ...props, people: getPeople() });
  };
}
