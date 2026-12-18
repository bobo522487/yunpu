import React from 'react';
import type { PersonDto } from '../api';
import {
  formatVitalGenderText,
  getPersonDateDisplay,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
} from '../utils/personDisplay';
import {
  PersonEditableItem,
  PersonInlineAddButton,
} from './PersonEditableItem';
import { PersonSectionCard } from './PersonSectionCard';

interface PersonVitalsSectionProps {
  person: PersonDto;
  displayName: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onEditName: () => void;
  onEditGender: () => void;
  onEditBirth: () => void;
  onEditDeath: () => void;
  onEditBurial: () => void;
  readOnly?: boolean;
}

function formatGenerationWordSubline(word?: string | null): string {
  const trimmed = word?.trim();
  if (!trimmed) return '';
  return trimmed.endsWith('字辈') ? trimmed : `${trimmed}字辈`;
}

/**
 * `[重要资料]` 分区卡片（ADR-0089 第 ① 卡）：
 * - 第 1 行 2 列：姓名（含可选字辈次行）+ 性别；
 * - 下方时间/地点类事实统一通栏跨 2 列：
 *   - 在世人物：出生 + 状态（在世），隐藏埋葬；
 *   - 已故人物：出生 + 死亡 + 埋葬，编辑态空项提供行内 + 添加按钮。
 */
export const PersonVitalsSection: React.FC<PersonVitalsSectionProps> = ({
  person,
  displayName,
  collapsed,
  onToggleCollapse,
  onEditName,
  onEditGender,
  onEditBirth,
  onEditDeath,
  onEditBurial,
  readOnly = false,
}) => {
  const generationWordText = formatGenerationWordSubline(person.generationWord);

  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthDate = getPersonDateDisplay(person, 'birth').trim();
  const birthPlace = getPersonPlaceDisplay(person, 'birth').trim();
  const birthDesc = birthEv?.description?.trim() || '';
  const hasBirth = Boolean(birthDate || birthPlace || birthDesc);

  const deathEv = getPersonVitalEvent(person, 'death');
  const deathDate = getPersonDateDisplay(person, 'death').trim();
  const deathPlace = getPersonPlaceDisplay(person, 'death').trim();
  const deathDesc = deathEv?.description?.trim() || '';
  const hasDeath = Boolean(deathDate || deathPlace || deathDesc);

  const burialEv = getPersonVitalEvent(person, 'burial');
  const burialDate = getPersonDateDisplay(person, 'burial').trim();
  const burialPlace = getPersonPlaceDisplay(person, 'burial').trim();
  const burialDesc = burialEv?.description?.trim() || '';
  const hasBurial = Boolean(burialDate || burialPlace || burialDesc);

  const renderEventBody = (
    dateText: string,
    placeText: string,
    descText: string,
  ) => (
    <div className="mt-0.5 space-y-0.5">
      {dateText && (
        <div className="text-[14px] font-medium text-foreground tabular-nums break-words">
          {dateText}
        </div>
      )}
      {placeText && (
        <div
          className={
            dateText
              ? 'text-[13px] text-muted-foreground break-words'
              : 'text-[14px] font-medium text-foreground break-words'
          }
        >
          {placeText}
        </div>
      )}
      {descText && (
        <div
          className={
            dateText || placeText
              ? 'text-[13px] text-muted-foreground break-words'
              : 'text-[14px] font-medium text-foreground break-words'
          }
        >
          {descText}
        </div>
      )}
    </div>
  );

  return (
    <PersonSectionCard
      testId="section-card-vitals"
      title="重要资料"
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse}
    >
      <div className="grid grid-cols-2 gap-1">
        {/* 1. 姓名（含可选字辈次行） */}
        <PersonEditableItem
          testId="vital-cell-name"
          readOnly={readOnly}
          onClick={onEditName}
          ariaLabel="编辑姓名与基本资料"
        >
          <div className="text-[12px] text-muted-foreground">姓名</div>
          <div className="mt-0.5 text-[14px] font-medium text-foreground truncate">
            {displayName || '—'}
          </div>
          {generationWordText && (
            <div className="mt-0.5 text-[12px] text-muted-foreground truncate">
              {generationWordText}
            </div>
          )}
        </PersonEditableItem>

        {/* 2. 性别 */}
        <PersonEditableItem
          testId="vital-cell-gender"
          readOnly={readOnly}
          onClick={onEditGender}
          ariaLabel="编辑性别"
        >
          <div className="text-[12px] text-muted-foreground">性别</div>
          <div className="mt-0.5 text-[14px] font-medium text-foreground">
            {formatVitalGenderText(person.sex)}
          </div>
        </PersonEditableItem>

        {/* 3. 出生（通栏跨 2 列） */}
        <div className="col-span-2">
          {hasBirth ? (
            <PersonEditableItem
              testId="vital-cell-birth"
              readOnly={readOnly}
              onClick={onEditBirth}
              ariaLabel="编辑出生信息"
            >
              <div className="text-[12px] text-muted-foreground">出生</div>
              {renderEventBody(birthDate, birthPlace, birthDesc)}
            </PersonEditableItem>
          ) : (
            <div data-testid="vital-cell-birth" className="px-2 py-1.5">
              <div className="text-[12px] text-muted-foreground">出生</div>
              {readOnly ? (
                <div className="mt-0.5 text-[14px] text-muted-foreground">—</div>
              ) : (
                <div className="mt-0.5">
                  <PersonInlineAddButton
                    testId="vital-add-birth"
                    ariaLabel="添加出生信息"
                    onClick={onEditBirth}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 4. 状态（在世）/ 死亡（已故），通栏跨 2 列 */}
        <div className="col-span-2">
          {person.isLiving ? (
            <PersonEditableItem
              testId="vital-cell-death"
              readOnly={readOnly}
              onClick={onEditDeath}
              ariaLabel="编辑在世状态或录入去世信息"
            >
              <div className="text-[12px] text-muted-foreground">状态</div>
              <div className="mt-0.5 text-[14px] font-medium text-foreground">
                在世
              </div>
            </PersonEditableItem>
          ) : hasDeath ? (
            <PersonEditableItem
              testId="vital-cell-death"
              readOnly={readOnly}
              onClick={onEditDeath}
              ariaLabel="编辑死亡信息"
            >
              <div className="text-[12px] text-muted-foreground">死亡</div>
              {renderEventBody(deathDate, deathPlace, deathDesc)}
            </PersonEditableItem>
          ) : (
            <div data-testid="vital-cell-death" className="px-2 py-1.5">
              <div className="text-[12px] text-muted-foreground">死亡</div>
              {readOnly ? (
                <div className="mt-0.5 text-[14px] text-muted-foreground">—</div>
              ) : (
                <div className="mt-0.5">
                  <PersonInlineAddButton
                    testId="vital-add-death"
                    ariaLabel="添加死亡信息"
                    onClick={onEditDeath}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. 埋葬（仅已故人物展示，通栏跨 2 列） */}
        {!person.isLiving && (
          <div className="col-span-2">
            {hasBurial ? (
              <PersonEditableItem
                testId="vital-cell-burial"
                readOnly={readOnly}
                onClick={onEditBurial}
                ariaLabel="编辑埋葬信息"
              >
                <div className="text-[12px] text-muted-foreground">埋葬</div>
                {renderEventBody(burialDate, burialPlace, burialDesc)}
              </PersonEditableItem>
            ) : (
              <div data-testid="vital-cell-burial" className="px-2 py-1.5">
                <div className="text-[12px] text-muted-foreground">埋葬</div>
                {readOnly ? (
                  <div className="mt-0.5 text-[14px] text-muted-foreground">
                    —
                  </div>
                ) : (
                  <div className="mt-0.5">
                    <PersonInlineAddButton
                      testId="vital-add-burial"
                      ariaLabel="添加埋葬信息"
                      onClick={onEditBurial}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </PersonSectionCard>
  );
};
