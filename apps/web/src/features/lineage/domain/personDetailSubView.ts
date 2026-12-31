import type { PersonAttributeDto } from '../api';
import type { PersonAliasRecord } from '../types';
import { resolveAttributeDisplayLabel } from '../utils/personAttributes';
import {
  type EventEditContext,
  resolveEventDisplayTitle,
} from '../utils/personEvents';

export type AttributeModalContext =
  | { mode: 'create' }
  | { mode: 'edit_attribute'; attribute: PersonAttributeDto }
  | { mode: 'create_alias' }
  | { mode: 'edit_alias'; index: number; alias: PersonAliasRecord };

export type PersonDetailSubView =
  | { kind: 'none' }
  | { kind: 'family' }
  | { kind: 'event'; context: EventEditContext }
  | { kind: 'attribute'; context: AttributeModalContext };

export type PersonDetailSubViewAction =
  | { type: 'OPEN_FAMILY' }
  | { type: 'OPEN_EVENT'; context: EventEditContext }
  | { type: 'OPEN_ATTRIBUTE'; context: AttributeModalContext }
  | { type: 'CLOSE' }
  | { type: 'RESET_FOR_PERSON' };

export const INITIAL_PERSON_DETAIL_SUB_VIEW: PersonDetailSubView = {
  kind: 'none',
};

export function personDetailSubViewReducer(
  state: PersonDetailSubView,
  action: PersonDetailSubViewAction,
): PersonDetailSubView {
  switch (action.type) {
    case 'OPEN_FAMILY':
      return state.kind === 'family' ? state : { kind: 'family' };
    case 'OPEN_EVENT':
      return { kind: 'event', context: action.context };
    case 'OPEN_ATTRIBUTE':
      return { kind: 'attribute', context: action.context };
    case 'CLOSE':
    case 'RESET_FOR_PERSON':
      return state.kind === 'none' ? state : INITIAL_PERSON_DETAIL_SUB_VIEW;
  }
}

export function resolveEventSubViewTitle(context: EventEditContext): string {
  const initType = context.initialEvent.type;
  if (initType === 'birth') return '出生信息';
  if (initType === 'death') return '去世信息';
  if (initType === 'burial') return '安葬信息';
  if (context.mode === 'create') return '新增生平事件';
  return initType
    ? `编辑${resolveEventDisplayTitle(initType, context.initialEvent.subType)}`
    : '编辑生平事件';
}

export function resolveAttributeSubViewTitle(
  context: AttributeModalContext,
): string {
  if (context.mode === 'create' || context.mode === 'create_alias') {
    return '新增详细资料';
  }
  if (context.mode === 'edit_alias') {
    return '编辑称谓';
  }
  return `编辑${resolveAttributeDisplayLabel(
    context.attribute.kind,
    context.attribute.label,
  )}`;
}

export function resolvePersonDetailSubViewTitle(
  subView: PersonDetailSubView,
): string | null {
  switch (subView.kind) {
    case 'none':
      return null;
    case 'family':
      return '家庭成员';
    case 'event':
      return resolveEventSubViewTitle(subView.context);
    case 'attribute':
      return resolveAttributeSubViewTitle(subView.context);
  }
}
