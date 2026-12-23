import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ChevronDown, ChevronUp, GitBranch } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { errorMessage } from '@/lib/api';
import { fetchLineageGraph } from '@/features/lineage/api';
import {
  lineageKeys,
  useLineageDirectoryQuery,
} from '@/features/lineage/queries';
import {
  type CensusTaskDto,
  type CensusTaskQrDto,
  createCensusTask,
  updateCensusTask,
} from '../api';
import { invalidateCensusTasks } from '../queries';

interface CreateCensusTaskModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  editingTask?: CensusTaskDto | null;
  onCreated?: (result: {
    task: CensusTaskDto;
    qr: CensusTaskQrDto;
    passcodePlain: string | null;
  }) => void;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toEndOfDayIso(dateStr: string): string | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const parsed = new Date(`${trimmed}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export const CreateCensusTaskModal: React.FC<CreateCensusTaskModalProps> = ({
  open,
  onOpenChange,
  projectId,
  editingTask,
  onCreated,
}) => {
  const isEdit = Boolean(editingTask);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const directoryQuery = useLineageDirectoryQuery(projectId);
  const lineages = useMemo(
    () => directoryQuery.data?.lineages ?? [],
    [directoryQuery.data],
  );

  const [lineageId, setLineageId] = useState('');
  const [anchorPersonId, setAnchorPersonId] = useState('');
  const [anchorSearch, setAnchorSearch] = useState('');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [expiresDate, setExpiresDate] = useState('');
  const [passcode, setPasscode] = useState('');
  const [clearPasscode, setClearPasscode] = useState(false);
  const [collectIdCard, setCollectIdCard] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setAnchorSearch('');
    setClearPasscode(false);
    setPasscode('');

    if (editingTask) {
      setLineageId(editingTask.lineageId);
      setAnchorPersonId(editingTask.anchorPersonId ?? '');
      setTitle(editingTask.title);
      setTitleTouched(true);
      setExpiresDate(toDateInputValue(editingTask.expiresAt));
      setCollectIdCard(Boolean(editingTask.fieldConfig.collectIdCard));
      setShowAdvanced(
        Boolean(
          editingTask.expiresAt ||
            editingTask.hasPasscode ||
            editingTask.fieldConfig.collectIdCard,
        ),
      );
    } else {
      const defaultLineage = lineages[0];
      setLineageId(defaultLineage?.id ?? '');
      setAnchorPersonId('');
      setTitle(defaultLineage ? `${defaultLineage.name} 采丁收集` : '');
      setTitleTouched(false);
      setExpiresDate('');
      setCollectIdCard(false);
      setShowAdvanced(false);
    }
  }, [open, editingTask, lineages]);

  const graphQuery = useQuery({
    queryKey: lineageKeys.graph(projectId, lineageId),
    queryFn: () => fetchLineageGraph(projectId, lineageId),
    enabled: open && !isEdit && showAdvanced && Boolean(projectId && lineageId),
  });

  const persons = useMemo(
    () => graphQuery.data?.persons ?? [],
    [graphQuery.data],
  );

  const filteredPersons = useMemo(() => {
    const keyword = anchorSearch.trim().toLowerCase();
    if (!keyword) return persons.slice(0, 100);
    return persons
      .filter((p) => {
        const name = (p.displayName || '').toLowerCase();
        const gen = p.generationWord ? `${p.generationWord}字辈` : '';
        return name.includes(keyword) || gen.includes(keyword);
      })
      .slice(0, 100);
  }, [persons, anchorSearch]);

  const handleLineageChange = (nextLineageId: string) => {
    setLineageId(nextLineageId);
    setAnchorPersonId('');
    setAnchorSearch('');
    if (!titleTouched) {
      const found = lineages.find((item) => item.id === nextLineageId);
      setTitle(found ? `${found.name} 采丁收集` : '');
    }
  };

  const handleAnchorChange = (nextPersonId: string) => {
    setAnchorPersonId(nextPersonId);
    if (!titleTouched) {
      const foundPerson = persons.find((p) => p.id === nextPersonId);
      if (foundPerson) {
        setTitle(`${foundPerson.displayName}支下采丁`);
      } else {
        const foundLineage = lineages.find((item) => item.id === lineageId);
        setTitle(foundLineage ? `${foundLineage.name} 采丁收集` : '');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('请填写采丁任务名称');
      return;
    }

    const trimmedPasscode = passcode.trim();
    if (
      trimmedPasscode &&
      (trimmedPasscode.length < 4 || trimmedPasscode.length > 16)
    ) {
      setFormError('填报口令长度需在 4 到 16 位之间');
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit && editingTask) {
        await updateCensusTask(projectId, editingTask.id, {
          title: trimmedTitle,
          expiresAt: toEndOfDayIso(expiresDate),
          ...(clearPasscode
            ? { passcode: null }
            : trimmedPasscode
              ? { passcode: trimmedPasscode }
              : {}),
          fieldConfig: { collectIdCard },
        });
        await invalidateCensusTasks(queryClient, projectId);
        toast.success('采丁任务已更新');
        onOpenChange(false);
      } else {
        if (!lineageId) {
          setFormError('请先在「谱系」页创建谱系图');
          setSubmitting(false);
          return;
        }
        const result = await createCensusTask(projectId, {
          lineageId,
          anchorPersonId: anchorPersonId || null,
          title: trimmedTitle,
          expiresAt: toEndOfDayIso(expiresDate),
          passcode: trimmedPasscode || null,
          fieldConfig: { collectIdCard },
        });
        await invalidateCensusTasks(queryClient, projectId);
        toast.success('采丁任务已创建，可直接下载采丁海报');
        onOpenChange(false);
        onCreated?.({
          task: result.task,
          qr: result.qr,
          passcodePlain: trimmedPasscode || null,
        });
      }
    } catch (err) {
      setFormError(
        errorMessage(err) || (isEdit ? '更新采丁任务失败' : '创建采丁任务失败'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-[520px]'>
        <DialogHeader>
          <DialogTitle>{isEdit ? '编辑采丁任务' : '新建采丁任务'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? '修改任务名称、有效期、口令保护或采集字段配置。归属谱系图与锚点人物创建后不可变更。'
              : '生成专属微信小程序码海报，发至家族微信群，族人无需注册即可扫码登记整户信息。'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className='space-y-4'>
          {!isEdit ? (
            lineages.length === 0 ? (
              <div
                className='rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center space-y-2.5'
                data-testid='census-no-lineage-callout'
              >
                <p className='text-sm text-foreground font-medium'>
                  当前家族还没有谱系图
                </p>
                <p className='text-xs text-muted-foreground'>
                  采丁申报需要挂接到谱系图上。先去「谱系」页一键创建始祖，再回来发微信采丁码。
                </p>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  className='gap-1.5'
                  onClick={() => {
                    onOpenChange(false);
                    void navigate({
                      to: '/projects/$projectId/lineage',
                      params: { projectId },
                    });
                  }}
                >
                  <GitBranch className='h-3.5 w-3.5' />
                  去谱系页一键建图
                </Button>
              </div>
            ) : (
              <div className='space-y-1.5'>
                <Label htmlFor='census-lineage-select'>
                  归属谱系图 <span className='text-destructive'>*</span>
                </Label>
                <select
                  id='census-lineage-select'
                  value={lineageId}
                  onChange={(e) => handleLineageChange(e.target.value)}
                  disabled={submitting}
                  className='flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50'
                >
                  {lineages.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            editingTask && (
              <div className='rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground space-y-1'>
                <div>
                  归属谱系图：
                  <span className='font-medium text-foreground'>
                    {editingTask.lineageName}
                  </span>
                </div>
                <div>
                  采集范围：
                  <span className='font-medium text-foreground'>
                    {editingTask.anchorPersonName
                      ? `锚点人物：${editingTask.anchorPersonName}`
                      : '谱系图级（不限支脉）'}
                  </span>
                </div>
              </div>
            )
          )}

          {(isEdit || lineages.length > 0) && (
            <>
              <div className='space-y-1.5'>
                <Label htmlFor='census-task-title'>
                  任务名称 <span className='text-destructive'>*</span>
                </Label>
                <Input
                  id='census-task-title'
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleTouched(true);
                  }}
                  maxLength={80}
                  placeholder='例如：2026年清明大房支下采丁'
                  disabled={submitting}
                />
              </div>

              <div className='border-t border-border pt-3 space-y-3'>
                <button
                  type='button'
                  data-testid='census-advanced-toggle'
                  onClick={() => setShowAdvanced((prev) => !prev)}
                  className='inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer'
                >
                  {showAdvanced ? (
                    <ChevronUp className='h-3.5 w-3.5' />
                  ) : (
                    <ChevronDown className='h-3.5 w-3.5' />
                  )}
                  {showAdvanced
                    ? '收起高级设置'
                    : '高级设置（支脉限定、截止日期、口令与身份证采集）'}
                </button>

                {showAdvanced && (
                  <div className='space-y-4 pt-1'>
                    {!isEdit && (
                      <div className='space-y-1.5'>
                        <Label htmlFor='census-anchor-select'>
                          支脉锚点人物（可选）
                        </Label>
                        {persons.length > 12 && (
                          <Input
                            value={anchorSearch}
                            onChange={(e) => setAnchorSearch(e.target.value)}
                            placeholder='按姓名或世代筛选谱系人物…'
                            disabled={submitting}
                            className='h-8 text-xs'
                          />
                        )}
                        <select
                          id='census-anchor-select'
                          value={anchorPersonId}
                          onChange={(e) => handleAnchorChange(e.target.value)}
                          disabled={!lineageId || graphQuery.isPending || submitting}
                          className='flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50'
                        >
                          <option value=''>
                            不指定锚点（全谱系通用 · 审核入谱时再挂接）
                          </option>
                          {filteredPersons.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.displayName}
                              {p.generationWord ? `（${p.generationWord}字辈）` : ''}
                            </option>
                          ))}
                        </select>
                        <p className='text-xs text-muted-foreground'>
                          指定某位房头或长辈后，族人扫码时会看到该支脉提示，审核入谱默认挂接在其支下。
                        </p>
                      </div>
                    )}

                    <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
                      <div className='space-y-1.5'>
                        <Label htmlFor='census-task-expires'>
                          截止日期（可选）
                        </Label>
                        <Input
                          id='census-task-expires'
                          type='date'
                          value={expiresDate}
                          onChange={(e) => setExpiresDate(e.target.value)}
                          disabled={submitting}
                        />
                        <p className='text-xs text-muted-foreground'>
                          留空表示长期有效
                        </p>
                      </div>

                      <div className='space-y-1.5'>
                        <Label htmlFor='census-task-passcode'>
                          填报口令（可选，4-16位）
                        </Label>
                        <Input
                          id='census-task-passcode'
                          value={passcode}
                          onChange={(e) => {
                            setPasscode(e.target.value);
                            if (e.target.value.trim()) setClearPasscode(false);
                          }}
                          maxLength={16}
                          placeholder={
                            isEdit && editingTask?.hasPasscode
                              ? '已设口令，留空保持不变'
                              : '如：清河堂2026'
                          }
                          disabled={submitting || clearPasscode}
                        />
                        {isEdit && editingTask?.hasPasscode && (
                          <label className='flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer'>
                            <input
                              type='checkbox'
                              checked={clearPasscode}
                              onChange={(e) => {
                                setClearPasscode(e.target.checked);
                                if (e.target.checked) setPasscode('');
                              }}
                            />
                            清除已有口令（改为免口令扫码）
                          </label>
                        )}
                      </div>
                    </div>

                    <div className='flex items-center justify-between rounded-lg border border-border px-3.5 py-3'>
                      <div className='space-y-0.5 pr-4'>
                        <Label
                          htmlFor='census-collect-idcard'
                          className='text-sm font-medium'
                        >
                          采集身份证号（敏感字段）
                        </Label>
                        <p className='text-xs text-muted-foreground'>
                          默认关闭。仅在族谱登记确需核验身份证号时开启，提交后由服务端加密存储。
                        </p>
                      </div>
                      <Switch
                        id='census-collect-idcard'
                        checked={collectIdCard}
                        onCheckedChange={setCollectIdCard}
                        disabled={submitting}
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {formError && (
            <p className='rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive'>
              {formError}
            </p>
          )}

          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              取消
            </Button>
            <Button
              type='submit'
              disabled={submitting || (!isEdit && lineages.length === 0)}
            >
              {submitting
                ? isEdit
                  ? '保存中…'
                  : '生成任务与海报…'
                : isEdit
                  ? '保存修改'
                  : '创建并生成海报'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
