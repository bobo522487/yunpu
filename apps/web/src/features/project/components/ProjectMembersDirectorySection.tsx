import React, { useMemo, useState } from 'react';
import { Link2, Search, Shield, Users } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { MemberRole, ProjectMemberRecord } from '../../dashboard/api';
import { useProjectMembersQuery } from '../../dashboard/queries';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: '所有者',
  admin: '管理者',
  editor: '编辑者',
  viewer: '查看者',
};

const ROLE_BADGE_STYLES: Record<MemberRole, string> = {
  owner: 'bg-primary/12 text-primary border-primary/25',
  admin: 'bg-amber-500/12 text-amber-800 border-amber-500/30',
  editor: 'bg-accent text-accent-foreground border-border',
  viewer: 'bg-muted text-muted-foreground border-border',
};

function formatJoinDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export interface ProjectMembersDirectorySectionProps {
  projectId: string;
}

/**
 * 家族成员名录（ADR-0143 §2）：
 * 展示全体已入族账号（头像/姓名、角色徽章、已绑定谱系节点、加入时间），支持关键词搜索与角色/绑定状态筛选。
 */
export const ProjectMembersDirectorySection: React.FC<
  ProjectMembersDirectorySectionProps
> = ({ projectId }) => {
  const membersQuery = useProjectMembersQuery(projectId);
  const [keyword, setKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | MemberRole>('all');
  const [bindFilter, setBindFilter] = useState<'all' | 'bound' | 'unbound'>(
    'all',
  );

  const members = membersQuery.data?.items ?? [];

  const summary = useMemo(() => {
    const total = members.length;
    const bound = members.filter((m) => Boolean(m.boundPerson)).length;
    const admins = members.filter(
      (m) => m.role === 'owner' || m.role === 'admin' || m.role === 'editor',
    ).length;
    return { total, bound, admins };
  }, [members]);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return members.filter((m: ProjectMemberRecord) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      const hasBinding = Boolean(m.boundPerson);
      if (bindFilter === 'bound' && !hasBinding) return false;
      if (bindFilter === 'unbound' && hasBinding) return false;
      if (!q) return true;
      return (
        (m.name ?? '').toLowerCase().includes(q) ||
        (m.email ?? '').toLowerCase().includes(q) ||
        (m.boundPerson?.displayName ?? '').toLowerCase().includes(q)
      );
    });
  }, [members, keyword, roleFilter, bindFilter]);

  if (membersQuery.isPending) {
    return <PageSkeleton variant="rows" />;
  }

  if (membersQuery.error) {
    return <PageError onRetry={() => void membersQuery.refetch()} />;
  }

  return (
    <div className="space-y-5">
      {/* 顶部紧凑统计摘要 */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-border bg-card px-4 py-3.5">
          <div className="text-xs text-muted-foreground">已入族账号</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {summary.total}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3.5">
          <div className="text-xs text-muted-foreground">已绑定谱系本人</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {summary.bound}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3.5">
          <div className="text-xs text-muted-foreground">编委（族长/编修）</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {summary.admins}
          </div>
        </div>
      </div>

      {/* 搜索与筛选工具栏 */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索成员"
            className="h-9 pl-9 text-sm"
          />
        </div>

        <div
          role="group"
          aria-label="按角色筛选"
          className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
        >
          {(
            [
              { key: 'all', label: '全部角色' },
              { key: 'owner', label: '族长' },
              { key: 'editor', label: '编修' },
              { key: 'viewer', label: '族员' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setRoleFilter(item.key)}
              className={cn(
                'rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer',
                roleFilter === item.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="按绑定状态筛选"
          className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
        >
          {(
            [
              { key: 'all', label: '全部' },
              { key: 'bound', label: '已绑定' },
              { key: 'unbound', label: '未绑定' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setBindFilter(item.key)}
              className={cn(
                'rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer',
                bindFilter === item.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* 成员名录表 */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 py-14 text-center">
          <Users className="h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-foreground">
            没有匹配的家族成员
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            调整搜索词或筛选条件后重试
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">成员</th>
                  <th className="px-4 py-3 font-medium">角色</th>
                  <th className="px-4 py-3 font-medium">绑定谱系节点</th>
                  <th className="px-4 py-3 text-right font-medium">加入时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((member) => {
                  const initial = (
                    member.name?.trim().slice(0, 1) ||
                    member.email?.slice(0, 1) ||
                    '族'
                  ).toUpperCase();
                  return (
                    <tr
                      key={member.userId}
                      className="transition-colors hover:bg-accent/30"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-medium text-foreground">
                              {member.name || '未命名成员'}
                            </div>
                            {member.email && (
                              <div className="truncate text-xs text-muted-foreground">
                                {member.email}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                            ROLE_BADGE_STYLES[member.role],
                          )}
                        >
                          {member.role !== 'viewer' && (
                            <Shield className="h-3 w-3" aria-hidden="true" />
                          )}
                          {ROLE_LABELS[member.role]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {member.boundPerson ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                            <Link2
                              className="h-3.5 w-3.5 text-primary"
                              aria-hidden="true"
                            />
                            {member.boundPerson.displayName}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            暂未绑定
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums text-muted-foreground">
                        {formatJoinDate(member.joinedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
