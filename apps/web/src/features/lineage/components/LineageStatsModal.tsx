import React, { useMemo, useState } from 'react'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { ModalShell } from '@/components/ui/modal'
import { findItemDeep } from '../../../components/common/Tree/utilities'
import { cn } from '../../../lib/utils'
import {
  findFirstChartId,
  useLineageStore,
} from '../../../store/useLineageStore'
import { useProjectQuery } from '../../dashboard/queries'
import { buildLineageGraphIndex } from '../domain/lineageGraphIndex'
import { useProjectLineageSnapshot } from '../queries'
import { buildLineageGraphView } from '../utils/lineageGraphView'
import {
  computeLineageStats,
  flattenChartsInTree,
  formatStatPct,
} from '../utils/lineageStats'

export type StatsScope = 'chart' | 'project'

interface LineageStatsModalProps {
  open: boolean
  projectId: string
  onClose: () => void
}

export const LineageStatsModal: React.FC<LineageStatsModalProps> = ({
  open,
  projectId,
  onClose,
}) => {
  const [scope, setScope] = useState<StatsScope>('chart')
  const [isFullscreen, setIsFullscreen] = useState(false)

  const { data: activeProject } = useProjectQuery(projectId)
  const { lineageTree, graphPayloads } = useProjectLineageSnapshot(projectId)
  const selectedNodeIdByProject = useLineageStore(
    (s) => s.selectedNodeIdByProject
  )

  const allCharts = useMemo(
    () => flattenChartsInTree(lineageTree),
    [lineageTree]
  )

  const defaultChartId = useMemo(
    () => findFirstChartId(lineageTree) || String(allCharts[0]?.chartId || ''),
    [lineageTree, allCharts]
  )

  const selectedNodeId = selectedNodeIdByProject[projectId] ?? defaultChartId
  const selectedNode = useMemo(
    () => findItemDeep(lineageTree, selectedNodeId),
    [lineageTree, selectedNodeId]
  )

  const activeChart = useMemo(() => {
    if (selectedNode?.type === 'chart') {
      return (
        allCharts.find((c) => c.chartId === String(selectedNode.id)) || {
          chartId: String(selectedNode.id),
          chartName: selectedNode.data?.name || '谱系图谱',
          index: 1,
        }
      )
    }
    return (
      allCharts.find((c) => c.chartId === defaultChartId) ||
      allCharts[0] || {
        chartId: defaultChartId,
        chartName: '谱系图谱',
        index: 1,
      }
    )
  }, [selectedNode, allCharts, defaultChartId])

  const stats = useMemo(() => {
    const chartIndices = new Map(
      graphPayloads
        .filter((payload) => Boolean(payload))
        .map((payload) => [
          payload!.lineage.id,
          buildLineageGraphView(payload!).index,
        ])
    )

    if (scope === 'chart') {
      const index = activeChart.chartId
        ? chartIndices.get(activeChart.chartId)
        : undefined
      return computeLineageStats(
        index ?? buildLineageGraphIndex({ persons: [], relations: [] }),
        activeChart.chartId ? 1 : 0
      )
    }

    const allPersons = graphPayloads.flatMap(
      (payload) => payload?.persons ?? []
    )
    const allRelations = graphPayloads.flatMap(
      (payload) => payload?.relations ?? []
    )
    const allProjections = graphPayloads.flatMap(
      (payload) => payload?.projections ?? []
    )
    return computeLineageStats(
      buildLineageGraphIndex({
        persons: allPersons,
        relations: allRelations,
        projections: allProjections,
      }),
      allCharts.length
    )
  }, [scope, graphPayloads, activeChart, allCharts])

  if (!open) return null

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      zIndexClass='z-[110]'
      ariaLabel='深度统计图表'
      className={cn(
        'bg-background transition-all duration-150',
        isFullscreen
          ? 'h-[96vh] max-h-[96vh] w-full max-w-none'
          : 'max-h-[92vh] w-full max-w-[1160px]'
      )}
    >
      {/* Modal Header */}
      <div className='flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-3.5'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <span className='inline-flex shrink-0 items-center rounded-md border border-primary/25 bg-[var(--surface-active)] px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-primary'>
            {scope === 'chart' ? '谱系' : '宗谱'}
          </span>
          <span className='shrink-0 font-mono text-[14px] font-semibold whitespace-nowrap text-foreground tabular-nums'>
            {scope === 'chart'
              ? `第 ${activeChart.index} 卷`
              : `${stats.chartCount} 卷`}
          </span>
          <span className='text-border select-none' aria-hidden='true'>
            |
          </span>
          <h2 className='truncate text-[15px] font-semibold text-foreground'>
            深度统计图表 · 男丁女丁与婚嫁分析
            {scope === 'chart' && activeChart.chartName
              ? `（${activeChart.chartName}）`
              : activeProject?.name
                ? `（${activeProject.name}）`
                : ''}
          </h2>
        </div>

        <div className='flex shrink-0 items-center gap-2'>
          {/* Scope Toggle: Current Chart vs Whole Project */}
          <div
            role='tablist'
            aria-label='统计范围'
            className='flex items-center gap-0.5 rounded-md border border-border bg-[var(--surface-subtle)] p-0.5'
          >
            <button
              type='button'
              role='tab'
              aria-selected={scope === 'chart'}
              onClick={() => setScope('chart')}
              className={cn(
                'h-7 shrink-0 cursor-pointer rounded px-2.5 text-[12px] whitespace-nowrap transition-colors',
                scope === 'chart'
                  ? 'border border-border/60 bg-card font-semibold text-foreground shadow-xs'
                  : 'font-medium text-muted-foreground hover:text-foreground'
              )}
            >
              当前谱系图
            </button>
            <button
              type='button'
              role='tab'
              aria-selected={scope === 'project'}
              onClick={() => setScope('project')}
              className={cn(
                'h-7 shrink-0 cursor-pointer rounded px-2.5 text-[12px] whitespace-nowrap transition-colors',
                scope === 'project'
                  ? 'border border-border/60 bg-card font-semibold text-foreground shadow-xs'
                  : 'font-medium text-muted-foreground hover:text-foreground'
              )}
            >
              整本宗谱
            </button>
          </div>

          <button
            type='button'
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? '还原窗口' : '全屏查看'}
            aria-label={isFullscreen ? '还原窗口' : '全屏查看'}
            className='flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>

          <button
            type='button'
            onClick={onClose}
            title='关闭'
            aria-label='关闭统计弹窗'
            className='flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Content Area */}
      <div className='flex-1 space-y-4 overflow-y-auto bg-[var(--surface-subtle)]/50 p-4 sm:p-5'>
        {/* Row 1: 5 KPI Summary Cards */}
        <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5'>
          {/* Card 1: Total Entered Persons */}
          <div className='col-span-2 flex min-h-[124px] flex-col justify-between rounded-xl border border-primary/25 bg-primary/[0.08] p-4 sm:col-span-1'>
            <div className='text-[13px] font-semibold text-primary'>
              录入总人数
            </div>
            <div className='mt-3 font-mono text-[28px] leading-none font-bold text-primary tabular-nums'>
              {stats.totalPersons}
            </div>
          </div>

          {/* Card 2: Male Count */}
          <div className='flex min-h-[124px] flex-col justify-between rounded-xl border border-t-2 border-border border-t-lineage-male bg-card p-3.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='truncate text-[13px] font-semibold text-foreground'>
                男性人数（人）
              </span>
              <span className='shrink-0 rounded bg-lineage-male/12 px-1.5 py-0.5 font-mono text-[12px] font-medium text-lineage-male-fg tabular-nums'>
                {formatStatPct(stats.allMaleCount, stats.totalPersons, 2)}
              </span>
            </div>
            <div className='my-2 font-mono text-[24px] leading-tight font-bold text-foreground tabular-nums'>
              {stats.allMaleCount}
            </div>
            <div className='flex items-center justify-between gap-2 rounded-md bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[12px] text-muted-foreground tabular-nums'>
              <span>
                健在{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allMaleLiving}
                </strong>
              </span>
              <span>
                已故{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allMaleDeceased}
                </strong>
              </span>
            </div>
          </div>

          {/* Card 3: Female Count */}
          <div className='flex min-h-[124px] flex-col justify-between rounded-xl border border-t-2 border-border border-t-lineage-female bg-card p-3.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='truncate text-[13px] font-semibold text-foreground'>
                女性人数（人）
              </span>
              <span className='shrink-0 rounded bg-lineage-female/12 px-1.5 py-0.5 font-mono text-[12px] font-medium text-lineage-female-fg tabular-nums'>
                {formatStatPct(stats.allFemaleCount, stats.totalPersons, 2)}
              </span>
            </div>
            <div className='my-2 font-mono text-[24px] leading-tight font-bold text-foreground tabular-nums'>
              {stats.allFemaleCount}
            </div>
            <div className='flex items-center justify-between gap-2 rounded-md bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[12px] text-muted-foreground tabular-nums'>
              <span>
                健在{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allFemaleLiving}
                </strong>
              </span>
              <span>
                已故{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allFemaleDeceased}
                </strong>
              </span>
            </div>
          </div>

          {/* Card 4: Living Count */}
          <div className='flex min-h-[124px] flex-col justify-between rounded-xl border border-t-2 border-border border-t-lineage-living bg-card p-3.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='truncate text-[13px] font-semibold text-foreground'>
                健在人数（人）
              </span>
              <span className='shrink-0 rounded bg-lineage-living/12 px-1.5 py-0.5 font-mono text-[12px] font-medium text-lineage-living-fg tabular-nums'>
                {formatStatPct(stats.livingCount, stats.totalPersons, 2)}
              </span>
            </div>
            <div className='my-2 font-mono text-[24px] leading-tight font-bold text-foreground tabular-nums'>
              {stats.livingCount}
            </div>
            <div className='flex items-center justify-between gap-2 rounded-md bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[12px] text-muted-foreground tabular-nums'>
              <span>
                男性{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allMaleLiving}
                </strong>
              </span>
              <span>
                女性{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allFemaleLiving}
                </strong>
              </span>
            </div>
          </div>

          {/* Card 5: Deceased Count */}
          <div className='flex min-h-[124px] flex-col justify-between rounded-xl border border-t-2 border-border border-t-lineage-unknown bg-card p-3.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='truncate text-[13px] font-semibold text-foreground'>
                已故人数（人）
              </span>
              <span className='shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] font-medium text-muted-foreground tabular-nums'>
                {formatStatPct(stats.deceasedCount, stats.totalPersons, 2)}
              </span>
            </div>
            <div className='my-2 font-mono text-[24px] leading-tight font-bold text-foreground tabular-nums'>
              {stats.deceasedCount}
            </div>
            <div className='flex items-center justify-between gap-2 rounded-md bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[12px] text-muted-foreground tabular-nums'>
              <span>
                男性{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allMaleDeceased}
                </strong>
              </span>
              <span>
                女性{' '}
                <strong className='font-mono text-foreground'>
                  {stats.allFemaleDeceased}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Row 2: Male & Female Lineage Member Breakdown */}
        <div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
          {/* Male Lineage Analysis */}
          <section className='space-y-3.5 rounded-xl border border-border bg-card p-4'>
            <div className='flex items-center gap-2'>
              <span className='h-3.5 w-1 shrink-0 rounded-full bg-lineage-male' />
              <h3 className='text-[14px] font-semibold text-foreground'>
                男丁分析（非配偶节点男性）
              </h3>
            </div>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]'>
              <div className='flex min-h-[132px] flex-col justify-between rounded-lg border border-lineage-male/22 bg-lineage-male/[0.08] p-4 dark:bg-lineage-male/[0.12]'>
                <div className='text-[12px] font-semibold text-lineage-male-fg'>
                  男丁总数（人）
                </div>
                <div className='font-mono text-[24px] font-bold text-lineage-male-fg tabular-nums'>
                  {stats.maleCount}
                </div>
              </div>

              <div className='grid grid-cols-2 gap-2.5'>
                <SubMetricTile
                  label='健在男丁'
                  value={stats.maleLiving}
                  pct={formatStatPct(stats.maleLiving, stats.maleCount, 2)}
                />
                <SubMetricTile
                  label='已故男丁'
                  value={stats.maleDeceased}
                  pct={formatStatPct(stats.maleDeceased, stats.maleCount, 2)}
                />
                <SubMetricTile
                  label='健在已婚'
                  value={stats.maleLivingMarried}
                  pct={formatStatPct(
                    stats.maleLivingMarried,
                    stats.maleCount,
                    2
                  )}
                />
                <SubMetricTile
                  label='健在未婚'
                  value={stats.maleLivingUnmarried}
                  pct={formatStatPct(
                    stats.maleLivingUnmarried,
                    stats.maleCount,
                    2
                  )}
                />
              </div>
            </div>
          </section>

          {/* Female Lineage Analysis */}
          <section className='space-y-3.5 rounded-xl border border-border bg-card p-4'>
            <div className='flex items-center gap-2'>
              <span className='h-3.5 w-1 shrink-0 rounded-full bg-lineage-female' />
              <h3 className='text-[14px] font-semibold text-foreground'>
                女丁分析（非配偶节点女性）
              </h3>
            </div>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]'>
              <div className='flex min-h-[132px] flex-col justify-between rounded-lg border border-lineage-female/22 bg-lineage-female/[0.08] p-4 dark:bg-lineage-female/[0.12]'>
                <div className='text-[12px] font-semibold text-lineage-female-fg'>
                  女丁总数（人）
                </div>
                <div className='font-mono text-[24px] font-bold text-lineage-female-fg tabular-nums'>
                  {stats.femaleCount}
                </div>
              </div>

              <div className='grid grid-cols-2 gap-2.5'>
                <SubMetricTile
                  label='健在女丁'
                  value={stats.femaleLiving}
                  pct={formatStatPct(stats.femaleLiving, stats.femaleCount, 0)}
                />
                <SubMetricTile
                  label='已故女丁'
                  value={stats.femaleDeceased}
                  pct={formatStatPct(
                    stats.femaleDeceased,
                    stats.femaleCount,
                    0
                  )}
                />
                <SubMetricTile
                  label='健在已出嫁'
                  value={stats.femaleLivingMarried}
                  pct={formatStatPct(
                    stats.femaleLivingMarried,
                    stats.femaleCount,
                    0
                  )}
                />
                <SubMetricTile
                  label='健在未出嫁'
                  value={stats.femaleLivingUnmarried}
                  pct={formatStatPct(
                    stats.femaleLivingUnmarried,
                    stats.femaleCount,
                    0
                  )}
                />
              </div>
            </div>
          </section>
        </div>

        {/* Row 3: Daughter-in-law & Son-in-law Spouse Analysis */}
        <div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
          {/* Daughter-in-law Analysis */}
          <section className='space-y-3.5 rounded-xl border border-border bg-card p-4'>
            <div className='flex items-center gap-2'>
              <span className='h-3.5 w-1 shrink-0 rounded-full bg-lineage-female' />
              <h3 className='text-[14px] font-semibold text-foreground'>
                儿媳分析（男丁配偶）
              </h3>
            </div>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]'>
              <div className='flex min-h-[132px] flex-col justify-between rounded-lg border border-lineage-female/22 bg-lineage-female/[0.08] p-4 dark:bg-lineage-female/[0.12]'>
                <div className='text-[12px] font-semibold text-lineage-female-fg'>
                  儿媳总数（人）
                </div>
                <div className='font-mono text-[24px] font-bold text-lineage-female-fg tabular-nums'>
                  {stats.daughterInLawCount}
                </div>
              </div>

              <div className='flex flex-col justify-between gap-2.5'>
                <SubMetricTile
                  label='健在儿媳'
                  value={stats.daughterInLawLiving}
                  pct={formatStatPct(
                    stats.daughterInLawLiving,
                    stats.daughterInLawCount,
                    0
                  )}
                />
                <SubMetricTile
                  label='已故儿媳'
                  value={stats.daughterInLawDeceased}
                  pct={formatStatPct(
                    stats.daughterInLawDeceased,
                    stats.daughterInLawCount,
                    0
                  )}
                />
              </div>
            </div>
          </section>

          {/* Son-in-law Analysis */}
          <section className='space-y-3.5 rounded-xl border border-border bg-card p-4'>
            <div className='flex items-center gap-2'>
              <span className='h-3.5 w-1 shrink-0 rounded-full bg-lineage-male' />
              <h3 className='text-[14px] font-semibold text-foreground'>
                女婿分析（女丁配偶）
              </h3>
            </div>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]'>
              <div className='flex min-h-[132px] flex-col justify-between rounded-lg border border-lineage-male/22 bg-lineage-male/[0.08] p-4 dark:bg-lineage-male/[0.12]'>
                <div className='text-[12px] font-semibold text-lineage-male-fg'>
                  女婿总数（人）
                </div>
                <div className='font-mono text-[24px] font-bold text-lineage-male-fg tabular-nums'>
                  {stats.sonInLawCount}
                </div>
              </div>

              <div className='flex flex-col justify-between gap-2.5'>
                <SubMetricTile
                  label='健在女婿'
                  value={stats.sonInLawLiving}
                  pct={formatStatPct(
                    stats.sonInLawLiving,
                    stats.sonInLawCount,
                    0
                  )}
                />
                <SubMetricTile
                  label='已故女婿'
                  value={stats.sonInLawDeceased}
                  pct={formatStatPct(
                    stats.sonInLawDeceased,
                    stats.sonInLawCount,
                    0
                  )}
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </ModalShell>
  )
}

interface SubMetricTileProps {
  label: string
  value: number
  pct: string
}

const SubMetricTile: React.FC<SubMetricTileProps> = ({ label, value, pct }) => (
  <div className='flex min-h-[64px] flex-col justify-between rounded-lg border border-border/60 bg-[var(--surface-subtle)] px-3.5 py-2.5'>
    <div className='flex items-center justify-between gap-2'>
      <span className='truncate text-[12px] text-muted-foreground'>
        {label}
      </span>
      <span className='shrink-0 rounded border border-border/60 bg-card px-1.5 py-0.5 font-mono text-[12px] font-medium text-muted-foreground tabular-nums'>
        {pct}
      </span>
    </div>
    <div className='mt-1 font-mono text-[18px] leading-tight font-bold text-foreground tabular-nums'>
      {value}
    </div>
  </div>
)
