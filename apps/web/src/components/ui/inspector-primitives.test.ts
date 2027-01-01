import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FormSelect } from './form-select';
import {
  InspectorDrillButton,
  InspectorReadOnlyField,
  InspectorSegmentedControl,
  InspectorSwitchRow,
} from './inspector-primitives';

describe('inspector-primitives readOnly contract', () => {
  it('InspectorReadOnlyField renders single-line and multiline values and stays empty when blank', () => {
    const filled = renderToStaticMarkup(
      React.createElement(InspectorReadOnlyField, {
        testId: 'ro-filled',
        value: '男',
      }),
    );
    expect(filled).toContain('data-testid="ro-filled"');
    expect(filled).toContain('data-readonly="true"');
    expect(filled).toContain('男');

    const empty = renderToStaticMarkup(
      React.createElement(InspectorReadOnlyField, {
        testId: 'ro-empty',
        value: '   ',
      }),
    );
    expect(empty).toContain('data-readonly="true"');
    expect(empty).not.toContain('未填写');
    expect(empty).not.toContain('未设置');

    const multi = renderToStaticMarkup(
      React.createElement(InspectorReadOnlyField, {
        testId: 'ro-multi',
        value: '',
        multiline: true,
      }),
    );
    expect(multi).toContain('data-testid="ro-multi"');
    expect(multi).toContain('data-readonly="true"');
    expect(multi).not.toContain('暂无');
  });

  it('InspectorSegmentedControl collapses to a single read-only value and hides unselected options', () => {
    const maleHtml = renderToStaticMarkup(
      React.createElement(InspectorSegmentedControl, {
        testId: 'gender-ro',
        ariaLabel: '性别',
        value: 'male',
        readOnly: true,
        options: [
          { value: 'male', label: '男' },
          { value: 'female', label: '女' },
        ],
        onChange: vi.fn(),
      }),
    );
    expect(maleHtml).toContain('data-testid="gender-ro"');
    expect(maleHtml).toContain('data-readonly="true"');
    expect(maleHtml).toContain('男');
    expect(maleHtml).not.toContain('女');
    expect(maleHtml).not.toContain('role="radiogroup"');
    expect(maleHtml).not.toContain('<button');

    const unknownHtml = renderToStaticMarkup(
      React.createElement(InspectorSegmentedControl, {
        testId: 'gender-unknown',
        ariaLabel: '性别',
        value: 'unknown' as 'male' | 'female',
        readOnly: true,
        options: [
          { value: 'male', label: '男' },
          { value: 'female', label: '女' },
        ],
        onChange: vi.fn(),
      }),
    );
    expect(unknownHtml).toContain('data-readonly="true"');
    expect(unknownHtml).not.toContain('男');
    expect(unknownHtml).not.toContain('女');
    expect(unknownHtml).not.toContain('未设置');
  });

  it('InspectorSwitchRow renders 开启/关闭 inside a read-only box without a toggle switch', () => {
    const onHtml = renderToStaticMarkup(
      React.createElement(InspectorSwitchRow, {
        label: '显示页码',
        checked: true,
        readOnly: true,
        onCheckedChange: vi.fn(),
      }),
    );
    expect(onHtml).toContain('data-readonly="true"');
    expect(onHtml).toContain('开启');
    expect(onHtml).not.toContain('role="switch"');

    const offHtml = renderToStaticMarkup(
      React.createElement(InspectorSwitchRow, {
        label: '显示页码',
        checked: false,
        readOnly: true,
        onCheckedChange: vi.fn(),
      }),
    );
    expect(offHtml).toContain('关闭');
    expect(offHtml).not.toContain('role="switch"');
  });

  it('InspectorDrillButton and FormSelect render clean read-only boxes without placeholder or arrows', () => {
    const drillEmpty = renderToStaticMarkup(
      React.createElement(InspectorDrillButton, {
        testId: 'drill-empty',
        value: '',
        placeholder: '未填写',
        readOnly: true,
        onClick: vi.fn(),
      }),
    );
    expect(drillEmpty).toContain('data-readonly="true"');
    expect(drillEmpty).not.toContain('未填写');
    expect(drillEmpty).not.toContain('<button');

    const selectRo = renderToStaticMarkup(
      React.createElement(FormSelect, {
        'aria-label': '纸张尺寸',
        value: 'a4',
        readOnly: true,
        placeholder: '请选择',
        options: [
          { value: 'a4', label: 'A4 标准' },
          { value: 'b5', label: 'B5 便携' },
        ],
      }),
    );
    expect(selectRo).toContain('data-readonly="true"');
    expect(selectRo).toContain('A4 标准');
    expect(selectRo).not.toContain('B5 便携');
    expect(selectRo).not.toContain('role="combobox"');
  });
});
