import { formatGenealogyDate, getPersonDateDisplay } from '../../date-input';
import { formatGenealogyPlace, getPersonPlaceDisplay } from '../../place-input';
import { getParents, isAttachedSpouseNode, type LineageGraphIndex } from '../domain/lineageGraphIndex';
import {
  createTopologyLookups,
  type ReadModelTopologyLookups,
} from '../domain/lineageTopology';
import type {
  BiographyPreviewPreferences,
  PersonEventType,
  PersonRecord,
} from '../types';
import { extractGregorianYear } from './dateRange';
import { formatGivenName } from './nameUtils';
import { formatPersonAliases } from './personAliases';
import { resolveEventDisplayTitle } from './personEvents';
import { normalizeEventType } from './personNormalization';

const EVENT_TYPE_TEXT_MAP: Record<PersonEventType, string> = {
  birth: '出生',
  death: '去世',
  burial: '埋葬',
  cremation: '火葬',
  adoption: '收养',
  baptism: '洗礼',
  education: '求学',
  graduation: '毕业',
  degree: '学位',
  career: '职业',
  military_service: '兵役',
  retirement: '退休',
  residence: '迁居',
  emigration: '迁出',
  immigration: '迁入',
  census: '普查',
  will: '遗嘱',
  engagement: '订婚',
  marriage: '结婚',
  divorce: '离婚',
  annulment: '无效',
  other: '其他',
};

export interface LiveBiographySummary {
  displayName: string;
  legalNameText: string;
  statusBadge: string;
  kinshipLine: string;
  spouseLine: string;
  birthLine: string;
  lifeLine: string;
  deathLine: string;
  biographyLine: string;
  childrenLine: string;
  remarksLine: string;
  privateRows: { label: string; value: string }[];
}

export function buildBiographyPreviewData(
  draft: PersonRecord,
  allPersons: PersonRecord[],
  prefs: BiographyPreviewPreferences,
  clanSurname: string = '',
  graphIndex: LineageGraphIndex,
  lookups?: ReadModelTopologyLookups
): LiveBiographySummary {
  const topology = lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((person) => [person.id, person]));
  const isSpouseDraft = isAttachedSpouseNode(graphIndex, draft.id);
  const effectiveSurname = isSpouseDraft
    ? draft.surname?.trim() || ''
    : draft.surname?.trim() || clanSurname;
  const givenName = isSpouseDraft
    ? draft.name.trim()
    : formatGivenName(draft.name, effectiveSurname);
  const fullNameBase =
    isSpouseDraft &&
    effectiveSurname &&
    givenName &&
    !givenName.startsWith(effectiveSurname)
      ? `${effectiveSurname}${givenName}`
      : givenName;
  const nameWithSuffix = [fullNameBase, draft.nameSuffix?.trim() || ''].join('');
  const displayName = [draft.relationPrefix, nameWithSuffix]
    .filter(Boolean)
    .join(' ');
  const legalNameText = draft.legalName ? `（${draft.legalName}）` : '';
  const statusBadge = draft.status === 'living' ? '存' : '歿';

  const parentEdges = getParents(graphIndex, draft.id);
  const parentEdge =
    parentEdges.find(
      (edge) =>
        edge.roleLabel?.includes('父') ||
        personById.get(edge.parentId)?.gender === 'male'
    ) ?? parentEdges[0];
  const parent = parentEdge ? personById.get(parentEdge.parentId) ?? null : null;
  const parentLabel = parent ? formatGivenName(parent.name, effectiveSurname) : '';

  const kinshipParts: string[] = [];
  const resolvedRank = topology.getRankLabel(draft.id);
  if (draft.relationTitle) {
    kinshipParts.push(draft.relationTitle);
  } else if (parentLabel) {
    const relationLabel = parentEdge?.roleLabel?.trim();
    const customRelation =
      relationLabel && relationLabel !== '生子' && relationLabel !== '生女'
        ? relationLabel
        : '';
    const displayRank =
      customRelation ||
      resolvedRank ||
      (draft.gender === 'female' ? '女' : '子');
    kinshipParts.push(
      displayRank.startsWith('之')
        ? `${parentLabel}${displayRank}`
        : `${parentLabel}之${displayRank}`
    );
  } else if (draft.generation === 1 && !isSpouseDraft) {
    kinshipParts.push('开基始祖');
  }

  const aliasText = formatPersonAliases(draft);
  if (aliasText) kinshipParts.push(`别名 ${aliasText}`);
  if (draft.hangOrder) kinshipParts.push(draft.hangOrder);
  if (draft.lineageRemarks) kinshipParts.push(draft.lineageRemarks);
  if (draft.branchLabel) kinshipParts.push(`分房：${draft.branchLabel}`);
  if (draft.headingLine) kinshipParts.push(`题行：${draft.headingLine}`);

  const spouseNodes = isSpouseDraft
    ? []
    : topology.getSpouses(draft.id);
  const spouseLine =
    spouseNodes.length > 0
      ? spouseNodes
          .map((sp) => {
            const rel = topology.getRankLabel(sp.id) || '配';
            const pre = sp.relationPrefix ? `${sp.relationPrefix} ` : '';
            const sSurname = sp.surname?.trim() || '';
            const sName =
              sSurname && sp.name && !sp.name.startsWith(sSurname)
                ? `${sSurname}${sp.name}`
                : sp.name || '配偶';
            const origin = sp.notes?.trim() ? `（${sp.notes.trim()}）` : '';
            const burialText = getPersonPlaceDisplay(sp, 'burial').trim();
            const burial = burialText ? `，${burialText}` : '';
            const rem = sp.lineageRemarks?.trim()
              ? `，${sp.lineageRemarks.trim()}`
              : '';
            return `${rel} ${pre}${sName}${origin}${burial}${rem}`;
          })
          .join('；')
      : '';

  const birthParts: string[] = [];
  const birthDisplay = getPersonDateDisplay(draft, 'birth');
  if (prefs.showBirth && birthDisplay) {
    birthParts.push(`生于 ${birthDisplay}`);
  }
  const birthPlaceText = getPersonPlaceDisplay(draft, 'birth').trim();
  if (prefs.showBirthDetail) {
    if (birthPlaceText) {
      birthParts.push(
        `${birthParts.length ? '生地 ' : '生于 '}${birthPlaceText}`
      );
    }
    if (draft.birth?.summary) birthParts.push(draft.birth.summary);
  }

  const lifeParts = prefs.showLife
    ? (draft.events || [])
        .map((ev) => {
          const dText = ev.structuredDate
            ? formatGenealogyDate(ev.structuredDate).trim()
            : '';
          const pText = ev.structuredPlace
            ? formatGenealogyPlace(ev.structuredPlace).trim()
            : '';
          const descText = ev.description?.trim() || '';
          const evType = normalizeEventType(ev.type);
          const customLabel = evType === 'other' ? ev.subType?.trim() || '' : '';
          if (!dText && !pText && !descText && !customLabel) return '';
          const typeLabel = customLabel || EVENT_TYPE_TEXT_MAP[evType] || resolveEventDisplayTitle(evType, ev.subType);
          const body = [dText, pText, descText].filter(Boolean).join(' ');
          return typeLabel && !descText ? `${typeLabel} ${body}`.trim() : body;
        })
        .filter(Boolean)
    : [];

  const deathParts: string[] = [];
  if (draft.status === 'deceased') {
    const deathDisplay = getPersonDateDisplay(draft, 'death');
    if (prefs.showDeath && deathDisplay) {
      deathParts.push(`卒于 ${deathDisplay}`);
    }
    const deathPlaceText = getPersonPlaceDisplay(draft, 'death').trim();
    if (prefs.showDeathDetail && deathPlaceText) {
      deathParts.push(`卒地 ${deathPlaceText}`);
    }
    if (prefs.showDeathDetail && draft.death?.cause?.trim()) {
      deathParts.push(`死因 ${draft.death.cause.trim()}`);
    }
    const birthYear = extractGregorianYear(draft.birth?.structuredDate);
    const deathYear = extractGregorianYear(draft.death?.structuredDate);
    const computedAge =
      birthYear !== null && deathYear !== null && deathYear >= birthYear
        ? deathYear - birthYear
        : null;
    const ageVal = draft.death?.manualAge ?? computedAge;
    if (prefs.showDeath && ageVal !== null && ageVal !== undefined) {
      deathParts.push(`享寿 ${ageVal} 龄`);
    }
    const burialDateDisplay = getPersonDateDisplay(draft, 'burial');
    const burialPlaceText = getPersonPlaceDisplay(draft, 'burial').trim();
    if (prefs.showDeathDetail && (burialDateDisplay || burialPlaceText)) {
      const burialJoin = [burialDateDisplay, burialPlaceText]
        .filter(Boolean)
        .join(' ');
      deathParts.push(`葬 ${burialJoin}`);
    }
    if (prefs.showDeathDetail && draft.death?.summary) {
      deathParts.push(draft.death.summary);
    }
  }

  const derivedChildren = topology.getChildren(draft.id);
  const sons = derivedChildren.filter((c) => c.gender !== 'female');
  const daughters = derivedChildren.filter((c) => c.gender === 'female');
  const childSegments: string[] = [];
  if (sons.length > 0) {
    childSegments.push(
      `子 ${sons.length}：${sons
        .map((s) => formatGivenName(s.name, effectiveSurname))
        .join('、')}`
    );
  }
  if (daughters.length > 0) {
    childSegments.push(
      `女 ${daughters.length}：${daughters
        .map((d) => formatGivenName(d.name, effectiveSurname))
        .join('、')}`
    );
  }

  const privateRows: { label: string; value: string }[] = [];
  void prefs.showPrivateInfo;

  return {
    displayName: displayName || '未命名',
    legalNameText,
    statusBadge,
    kinshipLine: kinshipParts.join(' · '),
    spouseLine,
    birthLine: birthParts.join('，'),
    lifeLine: lifeParts.join('；'),
    deathLine: deathParts.join('，'),
    biographyLine: prefs.showBiography ? draft.biography?.trim() || '' : '',
    childrenLine: prefs.showChildren ? childSegments.join('；') : '',
    remarksLine: prefs.showRemarks ? draft.notes?.trim() || '' : '',
    privateRows,
  };
}
