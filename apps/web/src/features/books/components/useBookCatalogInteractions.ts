import type React from 'react';
import { toast } from 'sonner';
import {
  findArticleNodeById,
  SECTION_META,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogSectionCode,
} from '../types';
import type {
  AssetPickerSelectionMode,
  AssetPickerTab,
  BookAssetPickerPanelProps,
} from './BookAssetPickerPanel';

export interface UseBookCatalogInteractionsArgs {
  activeBook: BookRecord | null;
  activeSection: CatalogSectionCode;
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
 * 目录编排交互处理器（ADR-0099 W14）：把选人/选谱文/替换引用等命令式回调
 * 从 BookWorkspace 抽出；仍通过同一 dispatchCatalogCommand 与 selectionMode
 * 写入，保持单一状态流与命令流。
 */
export function useBookCatalogInteractions({
  activeBook,
  activeSection,
  selectionMode,
  setSelectionMode,
  setPickerTab,
  dispatchCatalogCommand,
}: UseBookCatalogInteractionsArgs) {
  const handleCatalogCommand = (command: BookCatalogCommand) => {
    if (!activeBook) return;
    const res = dispatchCatalogCommand(activeBook.id, command);
    if (res.blockedReason) {
      toast.error(res.blockedReason);
      return;
    }
    if (command.type === 'add_chapter') {
      toast.success('已新建编章，点击标题即可修改名称');
    } else if (
      command.type === 'remove_node' &&
      selectionMode?.nodeId === command.nodeId
    ) {
      setSelectionMode(null);
    }
  };

  const handlePickLineageMember: BookAssetPickerPanelProps['onPickLineageMember'] =
    ({ chartId, chartName, person, generation }) => {
      if (!activeBook) return;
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

      const targetSection: CatalogSectionCode = activeSection;
      handleCatalogCommand({
        type: 'add_lineage_ref',
        sectionCode: targetSection,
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
      toast.success(
        `已将「${memberName}」加入${SECTION_META[targetSection].title}`,
      );
    };

  const handlePickArticle: BookAssetPickerPanelProps['onPickArticle'] = ({
    sourceArticleId,
    sourceTitle,
  }) => {
    if (!activeBook) return;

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

    const targetSection: CatalogSectionCode = activeSection;
    handleCatalogCommand({
      type: 'add_articles',
      sectionCode: targetSection,
      articles: [{ sourceArticleId, sourceTitle }],
    });
    toast.success(
      `已将「${sourceTitle}」加入${SECTION_META[targetSection].title}`,
    );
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
    if (!activeBook) return;
    const targetSection: CatalogSectionCode = activeSection;
    handleCatalogCommand({
      type: 'add_article_folder',
      sectionCode: targetSection,
      folderName,
      articles,
    });
    toast.success(
      `已将文件夹「${folderName}」作为编章加入${SECTION_META[targetSection].title}（共 ${articles.length} 篇）`,
    );
  };

  const handleRequestPickLineageStart = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_start',
      nodeId: node.id,
      label: `重新选择「${node.totalTitle}」的起始族人`,
    });
  };

  const handleRequestPickLineageEnd = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_end',
      nodeId: node.id,
      label: `选择「${node.totalTitle}」的结束族人`,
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
