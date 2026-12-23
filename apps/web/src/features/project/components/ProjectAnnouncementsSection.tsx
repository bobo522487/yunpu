import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import {
  CreateFamilyAnnouncementSchema,
  UpdateFamilyAnnouncementSchema,
  type FamilyAnnouncement,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { dashboardKeys } from '@/features/dashboard/queries';
import { errorMessage } from '@/lib/api';
import { contractRequest } from '@/lib/contract-client';

interface ProjectAnnouncementsSectionProps {
  projectId: string;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const ProjectAnnouncementsSection: React.FC<
  ProjectAnnouncementsSectionProps
> = ({ projectId }) => {
  const queryClient = useQueryClient();
  const queryKey = ['project-announcements', projectId] as const;
  const invalidateAnnouncements = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({
      queryKey: dashboardKeys.familyReminders(projectId),
    });
  };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [notifyWechat, setNotifyWechat] = useState(true);

  const listQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const data = await contractRequest(
        'GET',
        '/api/v1/projects/{projectId}/announcements',
        { params: { projectId } },
      );
      return data.items;
    },
  });

  const resetForm = () => {
    setEditingId(null);
    setFormOpen(false);
    setTitle('');
    setContent('');
    setIsPinned(false);
    setNotifyWechat(true);
  };

  const openCreate = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setIsPinned(false);
    setNotifyWechat(true);
    setFormOpen(true);
  };

  const openEdit = (item: FamilyAnnouncement) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setIsPinned(item.isPinned);
    setNotifyWechat(false);
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingId) {
        const parsed = UpdateFamilyAnnouncementSchema.safeParse({
          title,
          content,
          isPinned,
        });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message || '请检查公告内容');
        }
        return contractRequest(
          'PATCH',
          '/api/v1/projects/{projectId}/announcements/{announcementId}',
          {
            params: { projectId, announcementId: editingId },
            body: parsed.data,
          },
        );
      }

      const parsed = CreateFamilyAnnouncementSchema.safeParse({
        title,
        content,
        isPinned,
        notifyWechat,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || '请检查公告内容');
      }
      return contractRequest(
        'POST',
        '/api/v1/projects/{projectId}/announcements',
        {
          params: { projectId },
          body: parsed.data,
        },
      );
    },
    onSuccess: () => {
      toast.success(editingId ? '公告已更新' : '家族公告已发布');
      resetForm();
      invalidateAnnouncements();
    },
    onError: (err) => {
      toast.error(errorMessage(err));
    },
  });

  const togglePinMutation = useMutation({
    mutationFn: async (item: FamilyAnnouncement) =>
      contractRequest(
        'PATCH',
        '/api/v1/projects/{projectId}/announcements/{announcementId}',
        {
          params: { projectId, announcementId: item.id },
          body: { isPinned: !item.isPinned },
        },
      ),
    onSuccess: (_data, item) => {
      toast.success(item.isPinned ? '已取消置顶' : '已置顶公告');
      invalidateAnnouncements();
    },
    onError: (err) => {
      toast.error(errorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (announcementId: string) =>
      contractRequest(
        'DELETE',
        '/api/v1/projects/{projectId}/announcements/{announcementId}',
        { params: { projectId, announcementId } },
      ),
    onSuccess: () => {
      toast.success('公告已删除');
      invalidateAnnouncements();
    },
    onError: (err) => {
      toast.error(errorMessage(err));
    },
  });

  const items = listQuery.data ?? [];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">家族公告</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            仅家族所有者可发布与管理；已发布公告将自动呈现在小程序家族首页「最新动态」中，置顶公告固定在最上方。
          </p>
        </div>
        {!formOpen && (
          <Button
            type="button"
            size="sm"
            onClick={openCreate}
            className="gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            发布公告
          </Button>
        )}
      </div>

      {formOpen && (
        <div className="space-y-4 rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-foreground">
              {editingId ? '编辑家族公告' : '发布家族公告'}
            </h3>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-foreground">
              公告标题（最多 40 字）
            </label>
            <input
              type="text"
              maxLength={40}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：清明祭祖安排通知"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
            />
            <div className="text-right text-[11px] text-muted-foreground">
              {title.trim().length}/40
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-foreground">
              公告正文（最多 1000 字，支持换行）
            </label>
            <textarea
              rows={5}
              maxLength={1000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="请填写祭祖时间地点、修谱进展或家族聚会说明…"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
            />
            <div className="text-right text-[11px] text-muted-foreground">
              {content.trim().length}/1000
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-foreground">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              <span>置顶显示在「最新动态」最上方</span>
            </label>

            {!editingId && (
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={notifyWechat}
                  onChange={(e) => setNotifyWechat(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <span>同步推送微信提醒给已授权族人</span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={resetForm}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending
                ? '提交中…'
                : editingId
                  ? '保存修改'
                  : '确认发布'}
            </Button>
          </div>
        </div>
      )}

      {listQuery.isPending ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
          正在加载家族公告…
        </div>
      ) : listQuery.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive">
          {errorMessage(listQuery.error)}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-8 text-center">
          <Megaphone className="mx-auto h-7 w-7 text-muted-foreground/60" />
          <p className="mt-2 text-sm font-medium text-foreground">暂无家族公告</p>
          <p className="mt-1 text-xs text-muted-foreground">
            发布清明祭祖、修谱通知或家族聚会公告，让族人打开小程序即可第一时间看到。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {item.isPinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        <Pin className="h-3 w-3" />
                        置顶
                      </span>
                    )}
                    <h3 className="truncate text-sm font-semibold text-foreground">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                    {item.content}
                  </p>
                  <p className="mt-2.5 text-[11px] text-muted-foreground/80">
                    发布于 {formatDateTime(item.createdAt)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={togglePinMutation.isPending}
                    onClick={() => togglePinMutation.mutate(item)}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <Pin className="h-3 w-3" />
                    {item.isPinned ? '取消置顶' : '置顶'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(item)}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <Pencil className="h-3 w-3" />
                    编辑
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={deleteMutation.isPending}
                    onClick={() => {
                      if (window.confirm(`确认删除公告「${item.title}」吗？`)) {
                        deleteMutation.mutate(item.id);
                      }
                    }}
                    className="h-7 gap-1 px-2 text-xs text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
