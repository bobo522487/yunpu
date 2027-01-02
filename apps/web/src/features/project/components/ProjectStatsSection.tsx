import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  BookOpen,
  CheckCircle2,
  Download,
  GitBranch,
  Loader2,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import {
  downloadProjectHeritageArchive,
  importProjectHeritageArchive,
} from '../../dashboard/api';
import {
  verifyHeritageArchiveFile,
  type HeritageArchiveVerificationReport,
} from '../domain/heritageArchiveVerifier';
import {
  invalidateVisibleProjects,
  useProjectStatsQuery,
} from '../../dashboard/queries';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export interface ProjectStatsSectionProps {
  projectId: string;
  canExportArchive?: boolean;
}

/**
 * 全家族数据统计看板（ADR-0143 §3、ADR-0085 语义令牌）：
 * 顶部 4 格 KPI + 支系分布 + 世代分布 + 性别结构与关键资料完整度。
 */
export const ProjectStatsSection: React.FC<ProjectStatsSectionProps> = ({
  projectId,
  canExportArchive = false,
}) => {
  const statsQuery = useProjectStatsQuery(projectId);
  const [exportingArchive, setExportingArchive] = useState(false);
  const [verifyingArchive, setVerifyingArchive] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [verifyReport, setVerifyReport] =
    useState<HeritageArchiveVerificationReport | null>(null);
  const [verifiedFile, setVerifiedFile] = useState<File | null>(null);
  const [restoringFromVerified, setRestoringFromVerified] = useState(false);
  const verifyInputRef = useRef<HTMLInputElement | null>(null);

  const handleVerifyArchiveFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || verifyingArchive) return;
    setVerifyingArchive(true);
    try {
      const report = await verifyHeritageArchiveFile(file);
      setVerifyReport(report);
      setVerifiedFile(report.ok ? file : null);
      if (report.ok) {
        toast.success(`归档包核验通过：${report.fileName}`);
      } else {
        toast.error(`归档包存在完整性异常，请查看明细`);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setVerifyingArchive(false);
    }
  };

  const handleRestoreFromVerified = async () => {
    if (!verifiedFile || restoringFromVerified) return;
    setRestoringFromVerified(true);
    try {
      const result = await importProjectHeritageArchive(verifiedFile);
      await invalidateVisibleProjects(queryClient);
      toast.success(
        `已从归档包还原为新家族「${result.project.name}」（${result.stats.personCount} 位族人）`,
      );
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId: result.project.id },
      });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRestoringFromVerified(false);
    }
  };

  const handleExportArchive = async () => {
    if (exportingArchive) return;
    setExportingArchive(true);
    try {
      const result = await downloadProjectHeritageArchive(projectId);
      toast.success(`已导出传世归档包：${result.fileName}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExportingArchive(false);
    }
  };

  if (statsQuery.isPending) {
    return <PageSkeleton variant="cards" />;
  }

  if (statsQuery.error || !statsQuery.data) {
    return <PageError onRetry={() => void statsQuery.refetch()} />;
  }

  const stats = statsQuery.data;
  const maxLineageCount = Math.max(
    1,
    ...stats.lineageDistribution.map((item) => item.count),
  );
  const maxGenCount = Math.max(
    1,
    ...stats.generationDistribution.map((item) => item.count),
  );

  const sexTotal =
    stats.sexDistribution.male +
    stats.sexDistribution.female +
    stats.sexDistribution.unknown;

  const completenessItems = [
    {
      label: '生年记录',
      count: stats.completeness.withBirthYear,
      percent: pct(stats.completeness.withBirthYear, stats.totalPersons),
    },
    {
      label: '生平传记',
      count: stats.completeness.withBiography,
      percent: pct(stats.completeness.withBiography, stats.totalPersons),
    },
    {
      label: '人物头像',
      count: stats.completeness.withAvatar,
      percent: pct(stats.completeness.withAvatar, stats.totalPersons),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. 顶部 4 格 KPI 概览 */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>收录族人</span>
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-foreground">
            {stats.totalPersons}
          </div>
          <div className="mt-1 text-xs tabular-nums text-muted-foreground">
            在世 {stats.livingCount} · 已故 {stats.deceasedCount}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>支系世系</span>
            <GitBranch className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-foreground">
            {stats.lineageCount}
          </div>
          <div className="mt-1 text-xs tabular-nums text-muted-foreground">
            覆盖 {stats.generationDistribution.length} 个世代
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>入族账号</span>
            <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-foreground">
            {stats.memberCount}
          </div>
          <div className="mt-1 text-xs tabular-nums text-muted-foreground">
            已绑定本人 {stats.boundMemberCount} · 待审 {stats.pendingJoinRequestCount}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>谱文与谱书</span>
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-foreground">
            {stats.articleCount + stats.bookCount}
          </div>
          <div className="mt-1 text-xs tabular-nums text-muted-foreground">
            谱文 {stats.articleCount} · 谱书 {stats.bookCount}
          </div>
        </div>
      </div>

      {/* 2. 支系人数分布 & 世代分布 */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold text-foreground">
            各支系人数分布
          </h3>
          {stats.lineageDistribution.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              暂无支系数据
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {stats.lineageDistribution.map((item) => {
                const widthPct = Math.max(
                  item.count > 0 ? 4 : 0,
                  Math.round((item.count / maxLineageCount) * 100),
                );
                return (
                  <div key={item.lineageId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">
                        {item.name}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {item.count} 人（{pct(item.count, stats.totalPersons)}%）
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold text-foreground">
            世代人数分布
          </h3>
          {stats.generationDistribution.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              暂无世代分布数据
            </p>
          ) : (
            <div className="mt-4 space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
              {stats.generationDistribution.map((item) => {
                const widthPct = Math.max(
                  4,
                  Math.round((item.count / maxGenCount) * 100),
                );
                return (
                  <div
                    key={item.generation}
                    className="grid grid-cols-[56px_1fr_44px] items-center gap-3 text-xs"
                  >
                    <span className="tabular-nums text-muted-foreground">
                      第 {item.generation} 世
                    </span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/85 transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <span className="text-right font-medium tabular-nums text-foreground">
                      {item.count}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. 人口性别结构 & 资料完整度 */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-foreground">性别结构</h3>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
            {sexTotal > 0 && (
              <>
                <div
                  className="h-full bg-primary"
                  style={{
                    width: `${(stats.sexDistribution.male / sexTotal) * 100}%`,
                  }}
                />
                <div
                  className="h-full bg-destructive/75"
                  style={{
                    width: `${(stats.sexDistribution.female / sexTotal) * 100}%`,
                  }}
                />
                <div
                  className="h-full bg-muted-foreground/40"
                  style={{
                    width: `${(stats.sexDistribution.unknown / sexTotal) * 100}%`,
                  }}
                />
              </>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg bg-muted/40 px-3 py-2">
              <div className="text-muted-foreground">男性</div>
              <div className="mt-0.5 font-semibold tabular-nums text-foreground">
                {stats.sexDistribution.male}（
                {pct(stats.sexDistribution.male, sexTotal)}%）
              </div>
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2">
              <div className="text-muted-foreground">女性</div>
              <div className="mt-0.5 font-semibold tabular-nums text-foreground">
                {stats.sexDistribution.female}（
                {pct(stats.sexDistribution.female, sexTotal)}%）
              </div>
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2">
              <div className="text-muted-foreground">未注明</div>
              <div className="mt-0.5 font-semibold tabular-nums text-foreground">
                {stats.sexDistribution.unknown}（
                {pct(stats.sexDistribution.unknown, sexTotal)}%）
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-foreground">
            关键资料完整度
          </h3>
          <div className="space-y-3">
            {completenessItems.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">
                    {item.label}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {item.count} / {stats.totalPersons}（{item.percent}%）
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {canExportArchive && (
        <div
          data-testid="project-heritage-archive-card"
          className="rounded-xl border border-border bg-card p-5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2">
                <Archive
                  className="h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-foreground">
                  家族传世归档包（ZIP）
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                一键打包全部国际标准 GEDCOM 7.0 世系、谱文 Markdown、人物一寸肖像与相册原图，脱离平台亦可世代保存。
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
                <span className="rounded-md bg-muted/60 px-2 py-0.5">
                  GEDCOM 7.0 世系
                </span>
                <span className="rounded-md bg-muted/60 px-2 py-0.5">
                  谱文 Markdown
                </span>
                <span className="rounded-md bg-muted/60 px-2 py-0.5">
                  肖像与相册原图
                </span>
                <span className="rounded-md bg-muted/60 px-2 py-0.5">
                  manifest.json 索引
                </span>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <input
                ref={verifyInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                aria-label="选择本地传世归档包进行离线核验"
                onChange={(e) => void handleVerifyArchiveFile(e)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="project-heritage-archive-verify-btn"
                disabled={verifyingArchive}
                onClick={() => verifyInputRef.current?.click()}
                className="gap-1.5"
                title="在本地浏览器中离线核验 .zip 归档包完整性与 SHA-256，不上传服务器"
              >
                {verifyingArchive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{verifyingArchive ? '核验中…' : '核验归档包'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="project-heritage-archive-export-btn"
                disabled={exportingArchive}
                onClick={() => void handleExportArchive()}
                className="gap-1.5"
              >
                {exportingArchive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{exportingArchive ? '正在打包下载…' : '导出传世归档包'}</span>
              </Button>
            </div>
          </div>

          {verifyReport && (
            <div
              data-testid="project-heritage-archive-verify-result"
              className={
                verifyReport.ok
                  ? 'mt-4 rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3.5 text-xs'
                  : 'mt-4 rounded-lg border border-destructive/35 bg-destructive/5 p-3.5 text-xs'
              }
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  {verifyReport.ok ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="font-semibold text-foreground">
                      {verifyReport.ok
                        ? verifyReport.hasSha256Manifest
                          ? `离线核验通过 · 已校验 ${verifyReport.verifiedFileCount} 个文件 SHA-256`
                          : `ZIP 结构核验通过 · 共 ${verifyReport.entryCount} 个条目`
                        : `归档包完整性核验未通过（${verifyReport.fileName}）`}
                    </div>
                    {verifyReport.manifest && (
                      <div className="text-muted-foreground tabular-nums">
                        《{verifyReport.manifest.projectName}》
                        {verifyReport.manifest.exportedAt
                          ? ` · 导出于 ${verifyReport.manifest.exportedAt.slice(0, 10)}`
                          : ''}
                        {' · '}
                        {verifyReport.manifest.lineageCount} 支系 /{' '}
                        {verifyReport.manifest.personCount} 位族人 /{' '}
                        {verifyReport.manifest.articleCount} 篇谱文 /{' '}
                        {verifyReport.manifest.includedMediaCount} 张影像
                      </div>
                    )}
                    {verifyReport.ok && verifiedFile && (
                      <div className="pt-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="project-heritage-archive-quick-restore-btn"
                          disabled={restoringFromVerified}
                          onClick={() => void handleRestoreFromVerified()}
                          className="h-7 gap-1.5 text-xs"
                        >
                          {restoringFromVerified ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <ArchiveRestore
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {restoringFromVerified
                              ? '正在还原为新家族…'
                              : '以此归档包恢复为新家族'}
                          </span>
                        </Button>
                      </div>
                    )}
                    {verifyReport.issues.length > 0 && (
                      <ul className="mt-1.5 space-y-1 pt-1">
                        {verifyReport.issues.map((issue, idx) => (
                          <li
                            key={`${issue.code}-${issue.path ?? idx}`}
                            className="flex items-start gap-1.5 text-muted-foreground"
                          >
                            {issue.severity === 'error' ? (
                              <AlertCircle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertTriangle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                                aria-hidden="true"
                              />
                            )}
                            <span>{issue.message}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="关闭核验结果"
                  onClick={() => setVerifyReport(null)}
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
