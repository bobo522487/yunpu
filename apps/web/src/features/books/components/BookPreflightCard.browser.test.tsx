import '@/styles/index.css';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type {
  BookPreflightAction,
  BookPreflightReport,
} from '../domain/bookPreflightAudit';
import { BookPreflightCard } from './BookPreflightCard';

const SAMPLE_REPORT: BookPreflightReport = {
  errorCount: 1,
  warningCount: 1,
  totalCount: 2,
  passed: false,
  scannedPersonCount: 12,
  issues: [
    {
      id: 'lineage:parent_child_birth_inversion:c1:p1->p2',
      severity: 'error',
      category: 'lineage',
      code: 'parent_child_birth_inversion',
      title: '父子生年倒挂：陈大 → 陈明',
      detail: '父母「陈大（1960）」出生不早于子女「陈明（1955）」。',
      action: {
        kind: 'open_person',
        chartId: 'chart-1',
        personId: 'p-2',
        label: '去修复',
      },
    },
    {
      id: 'completeness:missing_portrait',
      severity: 'warning',
      category: 'completeness',
      code: 'missing_portrait',
      title: '缺少一寸肖像（2 人）',
      detail: '采用现代横表等含肖像体例时，未上传照片将留白或显示默认占位。',
      totalAffectedCount: 2,
      items: [
        {
          id: 'chart-1:p-3:portrait',
          label: '陈伯温',
          action: {
            kind: 'open_person',
            chartId: 'chart-1',
            personId: 'p-3',
            label: '传肖像',
          },
        },
        {
          id: 'chart-1:p-4:portrait',
          label: '陈仲温',
          action: {
            kind: 'open_person',
            chartId: 'chart-1',
            personId: 'p-4',
            label: '传肖像',
          },
        },
      ],
    },
  ],
};

function Harness({
  report,
  initialExpanded,
  onAction,
}: {
  report: BookPreflightReport;
  initialExpanded: boolean;
  onAction: (action: BookPreflightAction) => void;
}) {
  const [expanded, setExpanded] = useState(initialExpanded);
  return (
    <div className="max-w-[820px] p-4">
      <BookPreflightCard
        report={report}
        expanded={expanded}
        onExpandedChange={setExpanded}
        onAction={onAction}
      />
    </div>
  );
}

describe('BookPreflightCard', () => {
  it('展示严重问题/建议完善计数、支持筛选、展开聚合名单并触发修复跳转', async () => {
    const onAction = vi.fn();
    const screen = await render(
      <Harness report={SAMPLE_REPORT} initialExpanded onAction={onAction} />,
    );

    await expect
      .element(screen.getByTestId('preflight-error-badge'))
      .toHaveTextContent('1 项严重问题');
    await expect
      .element(screen.getByTestId('preflight-warning-badge'))
      .toHaveTextContent('1 项建议完善');

    // 点击严重问题直达按钮
    await userEvent.click(
      screen.getByTestId('preflight-action-parent_child_birth_inversion'),
    );
    expect(onAction).toHaveBeenCalledWith({
      kind: 'open_person',
      chartId: 'chart-1',
      personId: 'p-2',
      label: '去修复',
    });

    // 存在问题时应展示「导出清单」按钮
    await expect
      .element(screen.getByTestId('preflight-export-btn'))
      .toBeVisible();

    // 切换到「建议完善」筛选，只保留缺肖像项
    await userEvent.click(screen.getByTestId('preflight-filter-warning'));
    await expect
      .element(
        screen.getByTestId('preflight-issue-parent_child_birth_inversion'),
      )
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByTestId('preflight-issue-missing_portrait'))
      .toBeVisible();

    // 展开聚合名单并点击人物按钮
    await userEvent.click(
      screen.getByTestId('preflight-toggle-missing_portrait'),
    );
    await userEvent.click(screen.getByRole('button', { name: '陈伯温' }));
    expect(onAction).toHaveBeenLastCalledWith({
      kind: 'open_person',
      chartId: 'chart-1',
      personId: 'p-3',
      label: '传肖像',
    });
  });

  it('全部通过时展示绿色通过状态且不渲染展开按钮', async () => {
    const screen = await render(
      <Harness
        report={{
          errorCount: 0,
          warningCount: 0,
          totalCount: 0,
          passed: true,
          scannedPersonCount: 28,
          issues: [],
        }}
        initialExpanded={false}
        onAction={vi.fn()}
      />,
    );

    await expect
      .element(screen.getByTestId('preflight-status-passed'))
      .toHaveTextContent('全部通过 · 已核验 28 位入谱人物，可放心生成印刷版');
    await expect
      .element(screen.getByTestId('preflight-expand-toggle'))
      .not.toBeInTheDocument();
  });
});
