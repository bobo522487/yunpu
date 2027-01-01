import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Loader2 } from 'lucide-react';
import type { ProjectRecord } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  InspectorPropertyRow,
  InspectorReadOnlyField,
} from '@/components/ui/inspector-primitives';
import { ApiError, errorMessage } from '../../../lib/api';
import {
  formatGenealogyPlace,
  parsePlaceText,
  PlaceInput,
} from '../../place-input';
import { updateProject } from '../../dashboard/api';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
} from '../../dashboard/queries';
import {
  MiniInputRow,
  MiniTextareaRow,
} from '../../books/workbench';
import {
  validateFamilyProfile,
  type FamilyFieldErrors,
  type FamilyProfileFormValues,
} from './FamilyProfileFields';
import { ProjectCollaboratorsSection } from './ProjectCollaboratorsSection';
import { useAutoSaveQueue } from '../hooks/useAutoSaveQueue';

const TEXT_DEBOUNCE_MS = 600;
const DISCRETE_DEBOUNCE_MS = 220;

export interface FamilyInfoSettingsSectionProps {
  project: ProjectRecord;
  canEdit: boolean;
  canManageMembers?: boolean;
  readonlyReason?: string | null;
  onRefreshProject: () => void;
}

type ProfileSaveError = {
  message: string;
  canRefresh: boolean;
};

/**
 * 家族信息设置页（独立单栏：基本信息 + 管理员 + 参与者）：
 * 从原巨型 ProjectUnifiedSettingsSection 拆出，与谱书版式工作台解耦。
 */
export const FamilyInfoSettingsSection: React.FC<
  FamilyInfoSettingsSectionProps
> = ({
  project,
  canEdit,
  canManageMembers,
  readonlyReason,
  onRefreshProject,
}) => {
  const effectiveCanManageMembers = canManageMembers ?? canEdit;
  const projectId = project.id;
  const queryClient = useQueryClient();

  const baseProfile = useMemo<FamilyProfileFormValues>(
    () => ({
      familyName: project.name || '',
      familySurname: project.surname || '',
      ancestor: project.ancestor || '',
      junwang: project.junwang || '',
      hallName: project.hallName || '',
      regionPlace: parsePlaceText(project.originText ?? undefined),
      description: project.description || '',
    }),
    [project],
  );

  const [profileDraft, setProfileDraft] = useState<{
    projectId: string;
    values: FamilyProfileFormValues;
  } | null>(null);
  const profileValues =
    profileDraft && profileDraft.projectId === projectId
      ? profileDraft.values
      : baseProfile;
  const [profileErrors, setProfileErrors] = useState<FamilyFieldErrors>({});
  const [saveError, setSaveError] = useState<ProfileSaveError | null>(null);

  const projectVersionRef = useRef<number>(project.version ?? 1);
  useEffect(() => {
    projectVersionRef.current = project.version ?? 1;
  }, [project.version]);

  const regionWrapperRef = useRef<HTMLDivElement | null>(null);
  const [editingRegion, setEditingRegion] = useState(false);

  useEffect(() => {
    if (!editingRegion) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        regionWrapperRef.current &&
        !regionWrapperRef.current.contains(e.target as Node)
      ) {
        setEditingRegion(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingRegion(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [editingRegion]);

  const persistProfile = useCallback(
    async (values: FamilyProfileFormValues): Promise<boolean> => {
      if (!canEdit) return true;
      const nextErrors = validateFamilyProfile(values);
      if (Object.keys(nextErrors).length > 0) {
        setProfileErrors(nextErrors);
        return true;
      }
      setSaveError(null);
      try {
        const updated = await updateProject(projectId, {
          name: values.familyName.trim(),
          surname: values.familySurname.trim() || null,
          ancestor: values.ancestor.trim() || null,
          junwang: values.junwang.trim() || null,
          hallName: values.hallName.trim() || null,
          originText: formatGenealogyPlace(values.regionPlace).trim() || null,
          description: values.description.trim() || null,
          version: projectVersionRef.current,
        });
        projectVersionRef.current = updated.version;
        queryClient.setQueryData(dashboardKeys.project(projectId), updated);
        void invalidateVisibleProjects(queryClient);
        return true;
      } catch (err) {
        const classified = classifyFamilyMutationError(
          err instanceof ApiError ? err.code : undefined,
          '家族信息已被他人修改，请刷新后重试',
        );
        setSaveError({
          message:
            classified.kind === 'version_conflict'
              ? classified.message
              : errorMessage(err),
          canRefresh: classified.kind === 'version_conflict',
        });
        return false;
      }
    },
    [canEdit, projectId, queryClient],
  );

  const profileAutoSave = useAutoSaveQueue(persistProfile);

  const prevProjectIdRef = useRef(projectId);
  useEffect(() => {
    if (prevProjectIdRef.current !== projectId) {
      prevProjectIdRef.current = projectId;
      profileAutoSave.cancel();
      setProfileDraft(null);
      setProfileErrors({});
      setSaveError(null);
    }
  }, [projectId, profileAutoSave]);

  const handleProfileChange = (
    patch: Partial<FamilyProfileFormValues>,
    delayMs = TEXT_DEBOUNCE_MS,
  ) => {
    if (!canEdit) return;
    const next: FamilyProfileFormValues = { ...profileValues, ...patch };
    setProfileDraft({ projectId, values: next });
    if (patch.familyName !== undefined && profileErrors.familyName) {
      setProfileErrors((prev) => ({ ...prev, familyName: undefined }));
    }
    if (patch.familySurname !== undefined && profileErrors.familySurname) {
      setProfileErrors((prev) => ({ ...prev, familySurname: undefined }));
    }
    if (patch.ancestor !== undefined && profileErrors.ancestor) {
      setProfileErrors((prev) => ({ ...prev, ancestor: undefined }));
    }
    profileAutoSave.schedule(next, delayMs);
  };

  const handleRefreshLatest = () => {
    profileAutoSave.cancel();
    setProfileDraft(null);
    setProfileErrors({});
    setSaveError(null);
    onRefreshProject();
  };

  const liveProjectName =
    profileValues.familyName.trim() || project.name || '家族';

  return (
    <div
      data-testid="project-unified-settings-section"
      className="flex flex-col lg:h-full min-h-[600px]"
    >
      <div className="w-full max-w-4xl mx-auto px-1 space-y-6 pb-8">
        {!canEdit && readonlyReason && (
          <p
            role="status"
            data-testid="unified-settings-readonly-banner"
            className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground"
          >
            {readonlyReason}
          </p>
        )}

        {saveError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
          >
            <span>{saveError.message}</span>
            {saveError.canRefresh && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRefreshLatest}
                className="h-7 px-2 text-[12px]"
              >
                刷新最新数据
              </Button>
            )}
          </div>
        )}

        <div className="flex items-center justify-end pb-1">
          <div
            role="status"
            aria-live="polite"
            data-testid="unified-autosave-status"
            className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground"
          >
            {!canEdit ? (
              <span>只读预览</span>
            ) : profileAutoSave.status === 'saving' ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>保存中…</span>
              </>
            ) : profileAutoSave.status === 'saved' && !saveError ? (
              <>
                <Check className="h-3.5 w-3.5 text-primary" />
                <span>已保存</span>
              </>
            ) : null}
          </div>
        </div>

        <section
          role="tabpanel"
          aria-label="家族信息"
          data-testid="unified-section-profile"
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <div className="px-1 text-[12px] font-medium text-muted-foreground">
              基本信息
            </div>
            <div className="rounded-lg border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
              <MiniInputRow
                id="settings-family-nameinput"
                label="家族名称"
                required
                readOnly={!canEdit}
                value={profileValues.familyName}
                error={profileErrors.familyName}
                onChange={(v) => handleProfileChange({ familyName: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniInputRow
                id="settings-family-surnameinput"
                label="家族姓氏"
                required
                readOnly={!canEdit}
                value={profileValues.familySurname}
                error={profileErrors.familySurname}
                onChange={(v) => handleProfileChange({ familySurname: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniInputRow
                id="settings-family-ancestorinput"
                label="始迁祖"
                required
                readOnly={!canEdit}
                value={profileValues.ancestor}
                error={profileErrors.ancestor}
                onChange={(v) => handleProfileChange({ ancestor: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <div
                ref={regionWrapperRef}
                className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3"
              >
                {!canEdit ? (
                  <InspectorPropertyRow label="所在地区" className="w-full">
                    <InspectorReadOnlyField
                      id="settings-family-locationinput"
                      testId="family-region-display"
                      ariaLabel="所在地区"
                      value={formatGenealogyPlace(profileValues.regionPlace)}
                    />
                  </InspectorPropertyRow>
                ) : (
                  <>
                    <label
                      htmlFor="settings-family-locationinput"
                      className="w-[76px] shrink-0 text-[13px] text-foreground select-none"
                    >
                      所在地区
                    </label>
                    <div className="flex-1 min-w-0">
                      {editingRegion ? (
                        <PlaceInput
                          id="settings-family-locationinput"
                          label="所在地区"
                          value={profileValues.regionPlace}
                          onChange={(regionPlace) =>
                            handleProfileChange(
                              { regionPlace },
                              DISCRETE_DEBOUNCE_MS,
                            )
                          }
                          className="bg-transparent"
                        />
                      ) : (
                        <button
                          id="settings-family-locationinput"
                          type="button"
                          data-testid="family-region-display"
                          onClick={() => setEditingRegion(true)}
                          onFocus={() => setEditingRegion(true)}
                          className={`w-full text-right text-[13px] truncate py-0.5 transition-colors cursor-pointer ${
                            formatGenealogyPlace(profileValues.regionPlace)
                              ? 'text-foreground hover:text-primary'
                              : 'text-muted-foreground/65 hover:text-muted-foreground'
                          }`}
                        >
                          {formatGenealogyPlace(profileValues.regionPlace) ||
                            '点击选择所在地区'}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
              <MiniInputRow
                id="settings-family-junwanginput"
                label="郡望"
                readOnly={!canEdit}
                value={profileValues.junwang}
                onChange={(v) => handleProfileChange({ junwang: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniInputRow
                id="settings-family-hallnameinput"
                label="堂号"
                readOnly={!canEdit}
                value={profileValues.hallName}
                onChange={(v) => handleProfileChange({ hallName: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniTextareaRow
                id="settings-family-descriptioninput"
                label="家族简介"
                readOnly={!canEdit}
                value={profileValues.description}
                rows={2}
                onChange={(v) => handleProfileChange({ description: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
            </div>
          </div>

          <ProjectCollaboratorsSection
            projectId={projectId}
            projectName={liveProjectName}
            canManageMembers={effectiveCanManageMembers}
            embeddedSplitCards
          />
        </section>
      </div>
    </div>
  );
};
