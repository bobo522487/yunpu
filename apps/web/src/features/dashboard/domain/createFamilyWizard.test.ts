import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CreateProjectSchema } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import { toCreateProjectPayload } from '../projectPayload';
import {
  buildWizardInitialLayoutConfig,
  buildWizardPreviewModel,
  buildWizardRecapSummary,
  createInitialWizardState,
  defaultPreviewTabForStep,
  selectWizardBindingStyle,
  selectWizardCoverStyle,
  selectWizardLineageStyle,
  toCreateFamilySubmitValues,
  validateWizardNameStep,
} from './createFamilyWizard';

describe('createFamilyWizard domain model (ADR-0183)', () => {
  it('auto-links default cover color when switching binding before user picks a color, and preserves manual choice after', () => {
    const initial = createInitialWizardState();
    expect(initial.bindingStyle).toBe('thread');
    expect(initial.coverStyle).toBe('pine_gold');

    const hardcover = selectWizardBindingStyle(initial, 'hardcover');
    expect(hardcover.bindingStyle).toBe('hardcover');
    expect(hardcover.coverStyle).toBe('cinnabar_gold');

    const manualColor = selectWizardCoverStyle(hardcover, 'indigo_gold');
    expect(manualColor.coverStyleTouched).toBe(true);

    const backToThread = selectWizardBindingStyle(manualColor, 'thread');
    expect(backToThread.bindingStyle).toBe('thread');
    expect(backToThread.coverStyle).toBe('indigo_gold');
  });

  it('keeps lineageStyle orthogonal to cover binding, color, pattern, and title slip', () => {
    let state = createInitialWizardState();
    state = selectWizardBindingStyle(state, 'hardcover');
    state = selectWizardCoverStyle(state, 'ochre_ivory');
    state = { ...state, coverPattern: 'pattern_3', coverTitleSlipStyle: 'gold' };
    state = selectWizardLineageStyle(state, 'modern_double');

    const layout = buildWizardInitialLayoutConfig(state);
    expect(layout.bindingStyle).toBe('hardcover');
    expect(layout.paperSize).toBe('d16_210x285');
    expect(layout.openDirection).toBe('left');
    expect(layout.lineageStyle).toBe('modern_double');
    expect(layout.coverPattern).toBe('pattern_3');
    expect(layout.coverTitleSlipStyle).toBe('gold');
    expect(layout.pageTemplates?.cover).toBe('ochre_ivory');

    const backToEuler = selectWizardLineageStyle(state, 'euler');
    const eulerLayout = buildWizardInitialLayoutConfig(backToEuler);
    expect(eulerLayout.bindingStyle).toBe('hardcover');
    expect(eulerLayout.lineageStyle).toBe('euler');
  });

  it('produces payloads accepted by CreateProjectSchema and validates only name + surname as required', () => {
    const emptyErrors = validateWizardNameStep({ name: '  ', surname: '' });
    expect(emptyErrors.name).toBeTruthy();
    expect(emptyErrors.surname).toBeTruthy();

    const minimalErrors = validateWizardNameStep({
      name: '清河张氏',
      surname: '张',
    });
    expect(Object.keys(minimalErrors)).toHaveLength(0);

    const state = {
      ...selectWizardLineageStyle(
        selectWizardBindingStyle(createInitialWizardState(), 'hardcover'),
        'su',
      ),
      coverPattern: 'pattern_1' as const,
      coverTitleSlipStyle: 'gold' as const,
      name: '清河张氏',
      surname: '张',
      ancestor: '张挥',
      junwang: '清河郡',
      hallName: '百忍堂',
      description: '清河望族支系',
    };

    const payload = toCreateProjectPayload(toCreateFamilySubmitValues(state));
    const parsed = CreateProjectSchema.parse(payload);
    expect(parsed.name).toBe('清河张氏');
    expect(parsed.surname).toBe('张');
    expect(parsed.initialLayoutConfig?.bindingStyle).toBe('hardcover');
    expect(parsed.initialLayoutConfig?.lineageStyle).toBe('su');
    expect(parsed.initialLayoutConfig?.coverPattern).toBe('pattern_1');
    expect(parsed.initialLayoutConfig?.coverTitleSlipStyle).toBe('gold');
  });

  it('maps preview tab per step, builds recap summary, and falls back to demo identity before typing', () => {
    expect(defaultPreviewTabForStep('cover')).toBe('cover');
    expect(defaultPreviewTabForStep('layout')).toBe('interior');
    expect(defaultPreviewTabForStep('name')).toBe('cover');

    const initial = createInitialWizardState();
    const demoPreview = buildWizardPreviewModel(initial);
    expect(demoPreview.previewBook.bookName).toBe('清河张氏宗谱');
    expect(demoPreview.resolvedHall).toBe('百忍堂');

    const typedPreview = buildWizardPreviewModel({
      ...initial,
      name: '桐梓毛台陈氏',
      junwang: '颍川郡',
      hallName: '德星堂',
    });
    expect(typedPreview.previewBook.bookName).toBe('桐梓毛台陈氏');
    expect(typedPreview.resolvedHall).toBe('德星堂');
    expect(typedPreview.previewLayout.publishingMeta?.junwang).toBe('颍川郡');

    const recap = buildWizardRecapSummary({
      ...initial,
      coverPattern: 'pattern_2',
      lineageStyle: 'su',
    });
    expect(recap.bindingLabel).toBe('古籍线装');
    expect(recap.colorLabel).toBe('墨绿');
    expect(recap.patternLabel).toBe('菱纹');
    expect(recap.layoutLabel).toBe('苏式');
  });

  it('adheres to ADR-0105 (no placeholder attributes in CreateFamilyWizardModal)', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/CreateFamilyWizardModal.tsx'),
      'utf-8',
    );
    expect(src).not.toContain('placeholder=');
    expect(src).toContain('CreateFamilyWizardModal');
  });
});
