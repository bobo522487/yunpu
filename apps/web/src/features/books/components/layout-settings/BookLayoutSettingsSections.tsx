import React from 'react';
import {
  BOOK_STYLE_PRESETS,
  CHART_MEMBER_SCOPE_OPTIONS,
  CHILDREN_ORDER_POLICY_OPTIONS,
  EULER_CHART_MODE_OPTIONS,
  GENERATION_TITLE_BORDER_STYLE_OPTIONS,
  INDEX_COLUMN_OPTIONS,
  LINEAGE_ENTRY_ORDER_OPTIONS,
  LINEAGE_LINE_COLOR_OPTIONS,
  LINEAGE_PERSON_PAGE_REF_OPTIONS,
  PAGE_BORDER_STYLE_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  PUNCTUATION_OPTIONS,
  SCRIPT_CONVERSION_OPTIONS,
} from '../../domain/bookLayoutPresets';
import {
  SettingsGroupCard,
  SettingsSwitchRow,
  SettingsValueRow,
} from '../SettingsFieldDialog';
import { StylePresetCardGrid } from '../StylePresetCardGrid';
import { useBookLayoutSettings } from './BookLayoutSettingsContext';
import {
  BINDING_STYLE_OPTIONS,
  formatProseLevelSummary,
  GEN_NUM_LABELS,
  HEADER_STYLE_OPTIONS,
  lookupLabel,
  PAPER_SIZE_OPTIONS,
  PROSE_LEVEL_ROWS,
} from './layoutSettingsOptions';

const IndexTableRows: React.FC<{ idSuffix: string }> = ({ idSuffix }) => {
  const {
    resolved,
    styleCaps,
    currentIndexCols,
    disabled,
    onIndexInteract,
    onLayoutPatch,
    openField,
  } = useBookLayoutSettings();

  return (
    <>
      <SettingsSwitchRow
        id={`layout-show-index-table${idSuffix}`}
        label="显示检索表"
        testId="show-index-table-group"
        disabled={disabled || styleCaps.forceIndexTable}
        checked={resolved.showIndexTable}
        onCheckedChange={(checked) => {
          onIndexInteract?.();
          onLayoutPatch({ showIndexTable: checked });
        }}
      />
      <SettingsValueRow
        label="显示列数"
        valueText={lookupLabel(
          INDEX_COLUMN_OPTIONS.map((o) => ({
            value: String(o.value),
            label: o.label,
          })),
          String(currentIndexCols),
        )}
        disabled={disabled || !resolved.showIndexTable}
        testId="index-table-columns-group"
        onClick={() => {
          onIndexInteract?.();
          openField({ kind: 'indexTableColumns' });
        }}
      />
    </>
  );
};

export const BookPresetStyleSection: React.FC = () => {
  const {
    sharedOnly,
    onSelectPreset,
    currentPreset,
    isPresetCustomized,
    disabled,
  } = useBookLayoutSettings();

  if (sharedOnly || !onSelectPreset) return null;

  return (
    <div data-testid="layout-preset-row-card" className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-[12px] font-medium text-muted-foreground">
          体例预设
        </span>
        {isPresetCustomized && !disabled ? (
          <button
            type="button"
            data-testid="layout-preset-reset"
            onClick={() => onSelectPreset(currentPreset)}
            className="text-[12px] text-primary hover:underline cursor-pointer"
          >
            已自定义 · 恢复体例默认
          </button>
        ) : (
          <span
            data-testid="layout-preset-row"
            className="text-[12px] text-muted-foreground"
          >
            当前：{currentPreset.name}
          </span>
        )}
      </div>
      <StylePresetCardGrid
        presets={BOOK_STYLE_PRESETS}
        selectedId={currentPreset.id}
        disabled={disabled}
        testIdPrefix="layout-preset"
        onSelect={onSelectPreset}
      />
    </div>
  );
};

export const BookGeneralLayoutSection: React.FC<{
  showStartPageNo?: boolean;
}> = ({ showStartPageNo = true }) => {
  const {
    layout,
    sharedOnly,
    effectiveStartPageNo,
    currentHeaderChoice,
    currentGenBorderStyle,
    disabled,
    onSectionInteract,
    onLayoutPatch,
    openField,
  } = useBookLayoutSettings();

  return (
    <SettingsGroupCard
      title="样式设置"
      testId="layout-panel-general"
      onInteract={() => onSectionInteract?.('general')}
    >
      {!sharedOnly && (
        <>
          <SettingsValueRow
            label="装订方式"
            valueText={lookupLabel(
              BINDING_STYLE_OPTIONS,
              layout.bindingStyle,
              '线装',
            )}
            disabled={disabled}
            testId="binding-style-group"
            onClick={() => openField({ kind: 'bindingStyle' })}
          />
          <SettingsValueRow
            label="纸张尺寸"
            valueText={lookupLabel(
              PAPER_SIZE_OPTIONS,
              layout.paperSize,
              '标准线装',
            )}
            disabled={disabled}
            testId="paper-size-group"
            onClick={() => openField({ kind: 'paperSize' })}
          />
        </>
      )}
      {showStartPageNo && (
        <SettingsValueRow
          label="起始页码"
          valueText={String(effectiveStartPageNo)}
          disabled={disabled}
          testId="layout-start-page-no-row"
          onClick={() => openField({ kind: 'startPageNo' })}
        />
      )}
      {!sharedOnly && (
        <SettingsValueRow
          label="页眉样式"
          valueText={lookupLabel(HEADER_STYLE_OPTIONS, currentHeaderChoice)}
          disabled={disabled}
          testId="header-style-group"
          onClick={() => openField({ kind: 'headerStyle' })}
        />
      )}
      <SettingsSwitchRow
        id="layout-show-hall-name"
        label="显示堂号"
        testId="header-show-hall-switch"
        disabled={disabled}
        checked={Boolean(layout.showHallName)}
        onCheckedChange={(checked) => onLayoutPatch({ showHallName: checked })}
      />
      {!sharedOnly && (
        <>
          <SettingsValueRow
            label="世数边框"
            valueText={lookupLabel(
              GENERATION_TITLE_BORDER_STYLE_OPTIONS,
              currentGenBorderStyle,
            )}
            disabled={disabled}
            testId="generation-title-border-picker"
            onClick={() => openField({ kind: 'genBorder' })}
          />
          <SettingsValueRow
            label="页面边框"
            valueText={lookupLabel(
              PAGE_BORDER_STYLE_OPTIONS,
              layout.borderStyle,
            )}
            disabled={disabled}
            testId="page-border-style-group"
            onClick={() => openField({ kind: 'pageBorder' })}
          />
          <SettingsValueRow
            label="页码样式"
            valueText={lookupLabel(PAGE_NUMBER_OPTIONS, layout.pageNumberStyle)}
            disabled={disabled}
            testId="page-number-style-group"
            onClick={() => openField({ kind: 'pageNumber' })}
          />
        </>
      )}
    </SettingsGroupCard>
  );
};

export const BookTypographySection: React.FC = () => {
  const {
    resolved,
    proseTypo,
    currentLineHeightLabel,
    disabled,
    onSectionInteract,
    openField,
  } = useBookLayoutSettings();

  return (
    <SettingsGroupCard
      title="字体设置"
      testId="layout-panel-style"
      onInteract={() => onSectionInteract?.('style')}
    >
      {PROSE_LEVEL_ROWS.map((row) => {
        const spec = proseTypo[row.key];
        return (
          <SettingsValueRow
            key={row.key}
            label={row.label}
            valueText={formatProseLevelSummary(
              spec.fontFamily,
              spec.fontSizePt,
            )}
            disabled={disabled}
            testId={`prose-typo-${row.key}`}
            onClick={() =>
              openField({
                kind: 'proseLevel',
                level: row.key,
                label: row.label,
              })
            }
          />
        );
      })}
      <SettingsValueRow
        label="行距"
        valueText={currentLineHeightLabel}
        disabled={disabled}
        testId="prose-line-height-group"
        onClick={() => openField({ kind: 'lineHeight' })}
      />
      <SettingsValueRow
        label="简繁转换"
        valueText={lookupLabel(
          SCRIPT_CONVERSION_OPTIONS,
          resolved.scriptConversion,
          '不转换',
        )}
        disabled={disabled}
        testId="script-conversion-group"
        onClick={() => openField({ kind: 'scriptConversion' })}
      />
    </SettingsGroupCard>
  );
};

export const BookLineageTreeLayoutSection: React.FC = () => {
  const {
    resolved,
    styleCaps,
    effectiveShowDiaoxian,
    currentDirection,
    currentVariant,
    variantList,
    effectiveGenerations,
    effectiveLineColor,
    effectivePersonPageRef,
    sharedOnly,
    hideLineageOutputToggles,
    disabled,
    onSectionInteract,
    onLayoutPatch,
    openField,
  } = useBookLayoutSettings();

  return (
    <SettingsGroupCard
      title="世系设置"
      testId="layout-panel-lineage"
      onInteract={() => onSectionInteract?.('lineage')}
    >
      {!hideLineageOutputToggles && (
        <SettingsSwitchRow
          id="layout-show-diaoxian"
          label="显示世系图"
          testId="show-diaoxian-group"
          disabled={disabled || !styleCaps.hasChart}
          checked={resolved.showDiaoxian}
          onCheckedChange={(checked) =>
            onLayoutPatch({ showDiaoxian: checked })
          }
        />
      )}
      {!sharedOnly && (
        <>
          <SettingsValueRow
            label="排布方向"
            valueText={currentDirection === 'vertical' ? '竖排' : '横排'}
            disabled={disabled || !effectiveShowDiaoxian}
            testId="lineage-tree-direction-group"
            onClick={() => openField({ kind: 'lineageDirection' })}
          />
          <SettingsValueRow
            label="图谱样式"
            valueText={lookupLabel(variantList, currentVariant)}
            disabled={disabled || !effectiveShowDiaoxian}
            testId="lineage-tree-variant-select"
            onClick={() => openField({ kind: 'lineageVariant' })}
          />
          <SettingsValueRow
            label="每页世数"
            valueText={
              GEN_NUM_LABELS[effectiveGenerations] ??
              `${effectiveGenerations}世`
            }
            disabled={disabled || !effectiveShowDiaoxian}
            testId="lineage-tree-generations-group"
            onClick={() => openField({ kind: 'lineageGenerations' })}
          />
        </>
      )}
      <SettingsValueRow
        label="收录范围"
        valueText={lookupLabel(
          CHART_MEMBER_SCOPE_OPTIONS,
          resolved.chartMemberScope,
        )}
        disabled={disabled || !effectiveShowDiaoxian}
        testId="chart-member-scope-group"
        onClick={() => openField({ kind: 'chartMemberScope' })}
      />
      {!sharedOnly && (
        <>
          <SettingsValueRow
            label="垂丝线颜色"
            valueText={lookupLabel(
              LINEAGE_LINE_COLOR_OPTIONS,
              effectiveLineColor,
            )}
            disabled={disabled || !effectiveShowDiaoxian}
            testId="lineage-line-color-group"
            onClick={() => openField({ kind: 'lineageLineColor' })}
          />
          <SettingsValueRow
            label="显示人物页码"
            valueText={lookupLabel(
              LINEAGE_PERSON_PAGE_REF_OPTIONS,
              effectivePersonPageRef,
            )}
            disabled={disabled || !effectiveShowDiaoxian}
            testId="lineage-person-page-ref-group"
            onClick={() => openField({ kind: 'lineagePersonPageRef' })}
          />
        </>
      )}
      {!sharedOnly && resolved.chartGeometry === 'euler_grid' && (
        <SettingsValueRow
          label="图录形态"
          valueText={lookupLabel(
            EULER_CHART_MODE_OPTIONS,
            resolved.eulerChartMode,
          )}
          disabled={disabled || !effectiveShowDiaoxian}
          testId="euler-chart-mode-group"
          onClick={() => openField({ kind: 'eulerChartMode' })}
        />
      )}
      <SettingsSwitchRow
        id="layout-show-tree-spouse"
        label="显示配偶"
        disabled={disabled || !effectiveShowDiaoxian}
        checked={resolved.showTreeSpouse}
        onCheckedChange={(checked) =>
          onLayoutPatch({ showTreeSpouse: checked })
        }
      />
    </SettingsGroupCard>
  );
};

export const BookLineageTableLayoutSection: React.FC<{
  includeInlineIndex?: boolean;
}> = ({ includeInlineIndex = false }) => {
  const {
    resolved,
    effectiveShowDiaoxian,
    effectiveShowShixi,
    enabledMemberCount,
    totalMemberCount,
    sharedOnly,
    hideLineageOutputToggles,
    disabled,
    onSectionInteract,
    onIndexInteract,
    onLayoutPatch,
    openField,
    openBiographyModal,
  } = useBookLayoutSettings();

  return (
    <SettingsGroupCard
      title="行传设置"
      testId="layout-panel-biography"
      onInteract={() => onSectionInteract?.('biography')}
    >
      {!hideLineageOutputToggles && (
        <SettingsSwitchRow
          id="layout-show-shixi"
          label="显示世系表"
          testId="show-shixi-group"
          disabled={disabled}
          checked={resolved.showShixi}
          onCheckedChange={(checked) => onLayoutPatch({ showShixi: checked })}
        />
      )}

      {(effectiveShowShixi ||
        resolved.showIndexTable ||
        effectiveShowDiaoxian) && (
        <>
          <SettingsValueRow
            label="行传排序"
            valueText={lookupLabel(
              LINEAGE_ENTRY_ORDER_OPTIONS,
              resolved.lineageEntryOrder,
            )}
            disabled={disabled}
            testId="lineage-entry-order-group"
            onClick={() => openField({ kind: 'lineageEntryOrder' })}
          />
          <SettingsValueRow
            label="同父排行"
            valueText={lookupLabel(
              CHILDREN_ORDER_POLICY_OPTIONS,
              resolved.childrenOrderPolicy,
            )}
            disabled={disabled}
            testId="children-order-policy-group"
            onClick={() => openField({ kind: 'childrenOrderPolicy' })}
          />
        </>
      )}

      {effectiveShowShixi && (
        <>
          {!sharedOnly && (
            <SettingsValueRow
              label="显示照片"
              valueText={lookupLabel(
                PHOTO_DISPLAY_OPTIONS,
                resolved.photoDisplayMode,
              )}
              disabled={disabled}
              onClick={() => openField({ kind: 'photoDisplayMode' })}
            />
          )}
          <SettingsValueRow
            label="手工传记"
            valueText={
              resolved.biographyTemplate.overrideManualBiography
                ? '统一模板'
                : '保留手工'
            }
            disabled={disabled}
            onClick={() => openField({ kind: 'manualBiography' })}
          />
          <SettingsValueRow
            label="行传自定义"
            valueText={`已启用 ${enabledMemberCount}/${totalMemberCount} 项${
              resolved.biographyTemplate.customized ? ' · 已定制' : ''
            }`}
            disabled={disabled}
            testId="open-biography-template-modal"
            onClick={openBiographyModal}
          />
          <SettingsValueRow
            label="行传断句符号"
            valueText={lookupLabel(
              PUNCTUATION_OPTIONS,
              resolved.biographyPunctuation,
              '标点',
            )}
            disabled={disabled}
            testId="biography-punctuation-group"
            onClick={() => openField({ kind: 'biographyPunctuation' })}
          />
          <SettingsValueRow
            label="生子断句符号"
            valueText={lookupLabel(
              PUNCTUATION_OPTIONS,
              resolved.childrenPunctuation,
              '标点',
            )}
            disabled={disabled}
            testId="children-punctuation-group"
            onClick={() => openField({ kind: 'childrenPunctuation' })}
          />
        </>
      )}

      {includeInlineIndex && (
        <div
          data-testid="layout-panel-index"
          onPointerDown={onIndexInteract}
          className="pt-2 flex flex-col gap-2"
        >
          <div className="text-[12px] font-medium text-[#6A7184] dark:text-muted-foreground">
            检索表
          </div>
          <IndexTableRows idSuffix="" />
        </div>
      )}
    </SettingsGroupCard>
  );
};

export const BookIndexTableLayoutSection: React.FC = () => {
  const { onIndexInteract } = useBookLayoutSettings();

  return (
    <SettingsGroupCard
      title="检索表设置"
      testId="layout-panel-index-standalone"
      onInteract={() => onIndexInteract?.()}
    >
      <IndexTableRows idSuffix="-standalone" />
    </SettingsGroupCard>
  );
};
