import type React from 'react';
import { toast } from 'sonner';
import {
  findArticleNodeById,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogLineageNode,
} from '../types';
import type {
  AssetPickerSelectionMode,
  AssetPickerTab,
  BookAssetPickerPanelProps,
} from './BookAssetPickerPanel';

export interface UseBookCatalogInteractionsArgs {
  activeBook: BookRecord;
  activeVolumeId: string;
  activeVolumeTitle: string;
  selectionMode: AssetPickerSelectionMode | null;
  setSelectionMode: React.Dispatch<
    React.SetStateAction<AssetPickerSelectionMode | null>
  >;
  setPickerTab: React.Dispatch<React.SetStateAction<AssetPickerTab>>;
  dispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
}

/**
 * 目录编排交互处理器（ADR-0099 W14 / ADR-0106）：把选人/选谱文/替换引用等命令式回调
 * 由 BookCatalogStep 统一调用；通过同一 dispatchCatalogCommand 与 selectionMode
 * 写入，保持单一状态流与命令流。
 */
export function useBookCatalogInteractions({
  activeBook,
  activeVolumeId,
  activeVolumeTitle,
  selectionMode,
  setSelectionMode,
  setPickerTab,
  dispatchCatalogCommand,
}: UseBookCatalogInteractionsArgs) {
  const handleCatalogCommand = (command: BookCatalogCommand) => {
    const res = dispatchCatalogCommand(activeBook.id, command);
    if (res.blockedReason) {
      toast.error(res.blockedReason);
      return;
    }
    if (command.type === 'add_chapter') {
      toast.success('已新建编章');
    } else if (command.type === 'add_volume') {
      toast.success('已新增分卷');
    } else if (command.type === 'apply_volume_preset') {
      toast.success('已套用分卷模板');
    } else if (
      command.type === 'remove_node' &&
      selectionMode?.nodeId === command.nodeId
    ) {
      setSelectionMode(null);
    }
  };

  const handlePickLineageMember: BookAssetPickerPanelProps['onPickLineageMember'] =
    ({ chartId, chartName, person, generation }) => {
      const memberName = person.displayName || '未命名族人';

      if (selectionMode?.kind === 'replace_lineage_start') {
        handleCatalogCommand({
          type: 'update_lineage_ref',
          nodeId: selectionMode.nodeId,
          updates: {
            chartId,
            chartName,
            startMemberId: person.id,
            startMemberName: memberName,
          },
        });
        setSelectionMode(null);
        toast.success(`已将起始族人更新为 [${generation}世] ${memberName}`);
        return;
      }

      if (selectionMode?.kind === 'replace_lineage_end') {
        handleCatalogCommand({
          type: 'update_lineage_ref',
          nodeId: selectionMode.nodeId,
          updates: {
            endMemberId: person.id,
            endMemberName: memberName,
          },
        });
        setSelectionMode(null);
        toast.success(`已将结束族人更新为 [${generation}世] ${memberName}`);
        return;
      }

      handleCatalogCommand({
        type: 'add_lineage_ref',
        volumeId: activeVolumeId,
        payload: {
          chartId,
          chartName,
          startMemberId: person.id,
          startMemberName: memberName,
          descendantScope: 'all',
          totalTitle: `${memberName}支系`,
          eyebrowTitle: `${chartName} · ${memberName}支`,
          indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
          diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
          shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
        },
      });
      toast.success(`已将「${memberName}」加入${activeVolumeTitle}`);
    };

  const handlePickArticle: BookAssetPickerPanelProps['onPickArticle'] = ({
    sourceArticleId,
    sourceTitle,
  }) => {
    if (selectionMode?.kind === 'replace_article') {
      const targetNode = findArticleNodeById(
        activeBook.sections,
        selectionMode.nodeId,
      );
      handleCatalogCommand({
        type: 'update_article_ref',
        nodeId: selectionMode.nodeId,
        updates: {
          displayTitle: targetNode?.displayTitle || sourceTitle,
          sourceArticleId,
          sourceTitle,
        },
      });
      setSelectionMode(null);
      toast.success(`已替换引用谱文为「${sourceTitle}」`);
      return;
    }

    handleCatalogCommand({
      type: 'add_articles',
      volumeId: activeVolumeId,
      articles: [{ sourceArticleId, sourceTitle }],
    });
    toast.success(`已将「${sourceTitle}」加入${activeVolumeTitle}`);
  };

  const handleRequestReplaceArticle = (node: CatalogArticleNode) => {
    setPickerTab('article');
    setSelectionMode({
      kind: 'replace_article',
      nodeId: node.id,
      label: `替换「${node.displayTitle}」的引用谱文`,
    });
  };

  const handlePickArticleFolder: NonNullable<
    BookAssetPickerPanelProps['onPickArticleFolder']
  > = ({ folderName, articles }) => {
    handleCatalogCommand({
      type: 'add_article_folder',
      volumeId: activeVolumeId,
      folderName,
      articles,
    });
    toast.success(
      `已将「${folderName}」加入${activeVolumeTitle}（${articles.length} 篇）`,
    );
  };

  const handleRequestPickLineageStart = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_start',
      nodeId: node.id,
      label: `选择「${node.totalTitle}」起始族人`,
    });
  };

  const handleRequestPickLineageEnd = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_end',
      nodeId: node.id,
      label: `选择「${node.totalTitle}」结束族人`,
    });
  };

  return {
    handleCatalogCommand,
    handlePickLineageMember,
    handlePickArticle,
    handleRequestReplaceArticle,
    handlePickArticleFolder,
    handleRequestPickLineageStart,
    handleRequestPickLineageEnd,
  };
}
