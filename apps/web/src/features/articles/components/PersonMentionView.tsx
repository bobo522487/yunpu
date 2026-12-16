import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { resolvePersonMentionLabel } from '../domain/personMention';

export interface PersonMentionViewProps extends NodeViewProps {
  people?: Array<{ id: string; name: string }>;
}

export function PersonMentionView({
  node,
  people = [],
}: PersonMentionViewProps) {
  const { personId, chartId, fallbackName, generation } = node.attrs;
  const { text, missing } = resolvePersonMentionLabel(
    { personId, fallbackName },
    people,
  );

  return (
    <NodeViewWrapper
      as="span"
      className={`puwen-person-mention${missing ? ' is-missing' : ''}`}
      title={missing ? '原谱系节点已移除' : undefined}
      data-type="personMention"
      data-person-id={personId}
      data-chart-id={chartId}
      data-fallback-name={fallbackName}
      data-generation={generation ?? ''}
    >
      {text}
    </NodeViewWrapper>
  );
}
