import { formatGenealogyDate } from '../../date-input';
import { formatGenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import {
  getParents,
  isAttachedSpouseNode,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import {
  createTopologyLookups,
  type ReadModelTopologyLookups,
} from '../domain/lineageTopology';
import type { BiographyPreviewPreferences, PersonEventType } from '../types';
import { extractGregorianYear } from './dateRange';
import { formatGivenName } from './nameUtils';
import { formatPersonAliases } from './personAliases';
import {
  calculateAgeDisplay,
  getPersonDateDisplay,
  getPersonDeathCause,
  getPersonGeneration,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
  normalizeEventType,
} from './personDisplay';
import { resolveEventDisplayTitle } from './personEvents';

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
  draft: PersonDto,
  allPersons: PersonDto[],
  prefs: BiographyPreviewPreferences,
  clanSurname: string = '',
  graphIndex: LineageGraphIndex,
  lookups?: ReadModelTopologyLookups,
): LiveBiographySummary {
  const topology = lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((person) => [person.id, person]));
  const isSpouseDraft = isAttachedSpouseNode(graphIndex, draft.id);
  const effectiveSurname = isSpouseDraft
    ? draft.surname?.trim() || ''
    : draft.surname?.trim() || clanSurname;
  const rawGiven = getPersonGivenName(draft);
  const givenName = isSpouseDraft
    ? draft.displayName.trim()
    : formatGivenName(rawGiven, effectiveSurname);
  const fullNameBase =
    isSpouseDraft &&
    effectiveSurname &&
    givenName &&
    !givenName.startsWith(effectiveSurname)
      ? `${effectiveSurname}${givenName}`
      : givenName;
  const displayName = fullNameBase || '未命名';
  const statusBadge = draft.isLiving ? '存' : '歿';

  const parentEdges = getParents(graphIndex, draft.id);
  const parentEdge =
    parentEdges.find(
      (edge) =>
        edge.roleLabel?.includes('父') ||
        personById.get(edge.parentId)?.sex === 'male',
    ) ?? parentEdges[0];
  const parent = parentEdge ? personById.get(parentEdge.parentId) ?? null : null;
  const parentLabel = parent
    ? formatGivenName(getPersonGivenName(parent), effectiveSurname)
    : '';

  const kinshipParts: string[] = [];
  const resolvedRank = topology.getRankLabel(draft.id);
  const draftGeneration = getPersonGeneration(draft.id, graphIndex);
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
      (draft.sex === 'female' ? '女' : '子');
    kinshipParts.push(
      displayRank.startsWith('之')
        ? `${parentLabel}${displayRank}`
        : `${parentLabel}之${displayRank}`,
    );
  } else if (
    draftGeneration <= Math.max(1, graphIndex.startGeneration || 1) &&
    !isSpouseDraft
  ) {
    kinshipParts.push('开基始祖');
  }

  const aliasText = formatPersonAliases(draft);
  if (aliasText) kinshipParts.push(`别名 ${aliasText}`);

  const spouseNodes = isSpouseDraft ? [] : topology.getSpouses(draft.id);
  const spouseLine =
    spouseNodes.length > 0
      ? spouseNodes
          .map((sp) => {
            const rel = topology.getRankLabel(sp.id) || '配';
            const sSurname = sp.surname?.trim() || '';
            const sRaw = sp.displayName.trim();
            const sName =
              sSurname && sRaw && !sRaw.startsWith(sSurname)
                ? `${sSurname}${sRaw}`
                : sRaw || '配偶';
            const origin = sp.notes?.trim() ? `（${sp.notes.trim()}）` : '';
            const burialText = getPersonPlaceDisplay(sp, 'burial').trim();
            const burial = burialText ? `，${burialText}` : '';
            return `${rel} ${sName}${origin}${burial}`;
          })
          .join('；')
      : '';

  const birthEv = getPersonVitalEvent(draft, 'birth');
  const birthParts: string[] = [];
  const birthDisplay = getPersonDateDisplay(draft, 'birth');
  if (prefs.showBirth && birthDisplay) {
    birthParts.push(`生于 ${birthDisplay}`);
  }
  const birthPlaceText = getPersonPlaceDisplay(draft, 'birth').trim();
  if (prefs.showBirthDetail) {
    if (birthPlaceText) {
      birthParts.push(
        `${birthParts.length ? '生地 ' : '生于 '}${birthPlaceText}`,
      );
    }
    if (birthEv?.description?.trim()) birthParts.push(birthEv.description.trim());
  }

  const lifeParts = prefs.showLife
    ? (draft.events || [])
        .filter((ev) => ev.type !== 'birth' && ev.type !== 'death' && ev.type !== 'burial')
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
          const typeLabel =
            customLabel ||
            EVENT_TYPE_TEXT_MAP[evType] ||
            resolveEventDisplayTitle(evType, ev.subType);
          const body = [dText, pText, descText].filter(Boolean).join(' ');
          return typeLabel && !descText ? `${typeLabel} ${body}`.trim() : body;
        })
        .filter(Boolean)
    : [];

  const deathEv = getPersonVitalEvent(draft, 'death');
  const deathParts: string[] = [];
  if (!draft.isLiving) {
    const deathDisplay = getPersonDateDisplay(draft, 'death');
    if (prefs.showDeath && deathDisplay) {
      deathParts.push(`卒于 ${deathDisplay}`);
    }
    const deathPlaceText = getPersonPlaceDisplay(draft, 'death').trim();
    if (prefs.showDeathDetail && deathPlaceText) {
      deathParts.push(`卒地 ${deathPlaceText}`);
    }
    const deathCause = getPersonDeathCause(draft);
    if (prefs.showDeathDetail && deathCause) {
      deathParts.push(`死因 ${deathCause}`);
    }
    const ageVal = calculateAgeDisplay(draft);
    if (prefs.showDeath && ageVal !== null && ageVal !== undefined) {
      deathParts.push(`享寿 ${ageVal} 龄`);
    } else {
      const bYr = extractGregorianYear(birthEv?.structuredDate) ?? draft.birthYear ?? null;
      const dYr = extractGregorianYear(deathEv?.structuredDate) ?? draft.deathYear ?? null;
      if (prefs.showDeath && bYr !== null && dYr !== null && dYr >= bYr) {
        deathParts.push(`享寿 ${dYr - bYr} 龄`);
      }
    }
    const burialDateDisplay = getPersonDateDisplay(draft, 'burial');
    const burialPlaceText = getPersonPlaceDisplay(draft, 'burial').trim();
    if (prefs.showDeathDetail && (burialDateDisplay || burialPlaceText)) {
      const burialJoin = [burialDateDisplay, burialPlaceText]
        .filter(Boolean)
        .join(' ');
      deathParts.push(`葬 ${burialJoin}`);
    }
    if (prefs.showDeathDetail && deathEv?.description?.trim()) {
      deathParts.push(deathEv.description.trim());
    }
  }

  const derivedChildren = topology.getChildren(draft.id);
  const sons = derivedChildren.filter((c) => c.sex !== 'female');
  const daughters = derivedChildren.filter((c) => c.sex === 'female');
  const childSegments: string[] = [];
  if (sons.length > 0) {
    childSegments.push(
      `子 ${sons.length}：${sons
        .map((s) => formatGivenName(getPersonGivenName(s), effectiveSurname))
        .join('、')}`,
    );
  }
  if (daughters.length > 0) {
    childSegments.push(
      `女 ${daughters.length}：${daughters
        .map((d) => formatGivenName(getPersonGivenName(d), effectiveSurname))
        .join('、')}`,
    );
  }

  const privateRows: { label: string; value: string }[] = [];
  void prefs.showPrivateInfo;

  return {
    displayName,
    legalNameText: '',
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
