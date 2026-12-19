import type {
  CalendarDatePoint,
  DateTimeValue,
  GenealogyDate,
} from '@yunpu/shared';
import {
  SIXTY_JIAZI,
  TRADITIONAL_BRANCHES,
  compareDatePoints,
  getLunarYearInfo,
  isValidGregorianDate,
} from './calendar-adapter';
import {
  MAX_ORIGINAL_TEXT_LENGTH,
  toCalendarDatePoint,
} from './date-points';
import { findEraById, findEraByName } from './era-data';

export interface DateValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function validateTimeValue(time: DateTimeValue | null | undefined, errors: string[]): void {
  if (!time) return;
  if (time.type === 'traditional_hour') {
    const exists = TRADITIONAL_BRANCHES.some((b) => b.branch === time.branch);
    if (!exists) errors.push('请选择合法的十二时辰。');
    return;
  }
  if (time.type === 'clock') {
    if (
      !Number.isInteger(time.hour) ||
      time.hour < 0 ||
      time.hour > 23 ||
      !Number.isInteger(time.minute) ||
      time.minute < 0 ||
      time.minute > 59
    ) {
      errors.push('具体时间的小时需在 0–23，分钟需在 0–59 之间。');
    }
    return;
  }
  errors.push('不支持的时间格式。');
}

function validateCalendarDatePoint(
  point: CalendarDatePoint,
  labelPrefix: string,
  errors: string[],
  warnings: string[]
): void {
  if (point.calendar === 'gregorian') {
    const { year, month, day } = point.parts;
    if (!Number.isInteger(year) || year === 0 || year < -3000 || year > 9999) {
      errors.push(`${labelPrefix}公历年份必须是 -3000 至 9999 之间的非零整数。`);
      return;
    }
    if (point.precision === 'year') {
      if (month !== null && month !== undefined) {
        errors.push(`${labelPrefix}仅年份精度下不应包含月份。`);
      }
      return;
    }
    if (!Number.isInteger(month) || !month || month < 1 || month > 12) {
      errors.push(`${labelPrefix}请选择 1–12 月。`);
      return;
    }
    if (point.precision === 'month') {
      if (day !== null && day !== undefined) {
        errors.push(`${labelPrefix}年月精度下不应包含日期。`);
      }
      return;
    }
    if (!Number.isInteger(day) || !day || !isValidGregorianDate(year, month, day)) {
      errors.push(
        year === 1582 && month === 10 && day && day >= 5 && day <= 14
          ? `${labelPrefix}1582年10月5日–14日因历法切换在历史上不存在。`
          : `${labelPrefix}公历 ${year}年${month}月${day ?? ''}日 不是合法日期。`
      );
    }
    return;
  }

  if (point.calendar === 'chinese_lunisolar') {
    const { year, month, isLeapMonth, day } = point.parts;
    if (!Number.isInteger(year) || year === 0 || year < -3000 || year > 9999) {
      errors.push(`${labelPrefix}农历年份必须是合法非零整数。`);
      return;
    }
    if (point.precision === 'year') return;

    if (!Number.isInteger(month) || !month || month < 1 || month > 12) {
      errors.push(`${labelPrefix}请选择合法农历月份。`);
      return;
    }

    const yearInfo = getLunarYearInfo(year);
    if (yearInfo.supported) {
      const matched = yearInfo.months.find(
        (m) => m.month === month && m.isLeapMonth === Boolean(isLeapMonth)
      );
      if (!matched) {
        errors.push(
          `${labelPrefix}农历 ${year} 年不存在${isLeapMonth ? '闰' : ''}${month}月。`
        );
        return;
      }
      if (point.precision === 'day') {
        if (!Number.isInteger(day) || !day || day < 1 || day > matched.days) {
          errors.push(
            `${labelPrefix}该农历月只有 ${matched.days} 天，所选日期超出范围。`
          );
        }
      }
    } else {
      warnings.push(`${labelPrefix}年份超出历法引擎精确校验范围，将按原始结构保存。`);
      if (point.precision === 'day' && (!Number.isInteger(day) || !day || day < 1 || day > 30)) {
        errors.push(`${labelPrefix}农历日期必须在 初一 至 三十 之间。`);
      }
    }
    return;
  }

  if (point.calendar === 'regnal') {
    const { eraId, eraName, yearInEra, month, isLeapMonth, day } = point.parts;
    if (!eraName.trim()) {
      errors.push(`${labelPrefix}请填写或选择年号名称。`);
      return;
    }
    if (!Number.isInteger(yearInEra) || yearInEra < 1 || yearInEra > 200) {
      errors.push(`${labelPrefix}年号年次必须是 1–200 之间的正整数。`);
      return;
    }
    const era = findEraById(eraId) || findEraByName(eraName);
    if (era && yearInEra > era.maxYear) {
      warnings.push(
        `${labelPrefix}「${era.eraName}」史载常规最大年次为 ${era.maxYear} 年，请核实是否为沿用旧号。`
      );
    }
    if (point.precision !== 'year') {
      if (!Number.isInteger(month) || !month || month < 1 || month > 12) {
        errors.push(`${labelPrefix}请选择历史月份（1–12月）。`);
        return;
      }
      if (point.precision === 'day') {
        if (!Number.isInteger(day) || !day || day < 1 || day > 30) {
          errors.push(`${labelPrefix}历史日期必须在 初一 至 三十 之间。`);
        }
      }
      if (era && era.conversionStatus === 'verified' && era.id !== 'minguo') {
        const mappedYear = era.startYear + (yearInEra - 1);
        const yearInfo = getLunarYearInfo(mappedYear);
        if (yearInfo.supported && isLeapMonth && yearInfo.leapMonth !== month) {
          warnings.push(
            `${labelPrefix}${era.eraName}${yearInEra}年按现代推算闰${yearInfo.leapMonth ? `${yearInfo.leapMonth}月` : '无月'}，若原谱确有记录可继续保留原文。`
          );
        }
      }
    }
    return;
  }

  if (point.calendar === 'sexagenary') {
    const { cycleYear, cycleIndex, basis } = point.parts;
    if (!SIXTY_JIAZI.includes(cycleYear)) {
      errors.push(`${labelPrefix}请选择合法的六十甲子干支年份。`);
      return;
    }
    if (SIXTY_JIAZI[cycleIndex] !== cycleYear) {
      errors.push(`${labelPrefix}干支名称与六十甲子编码不一致。`);
      return;
    }
    if (basis !== 'lunar_new_year' && basis !== 'lichun') {
      errors.push(`${labelPrefix}必须明确干支换年依据（春节或立春）。`);
    }
  }
}

export function validateGenealogyDate(date: GenealogyDate | null | undefined): DateValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!date) {
    return { valid: true, errors, warnings };
  }

  if (date.schemaVersion !== 1) {
    errors.push('不支持的日期数据版本。');
  }

  if (date.originalText && date.originalText.length > MAX_ORIGINAL_TEXT_LENGTH) {
    errors.push(`原始记载文本不得超过 ${MAX_ORIGINAL_TEXT_LENGTH} 个字符。`);
  }

  validateTimeValue(date.time, errors);

  if (date.kind === 'phrase') {
    if (!date.originalText?.trim()) {
      errors.push('仅原始记载模式下，请填写原始日期文本。');
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  if (date.kind === 'range') {
    validateCalendarDatePoint(date.start, '开始日期：', errors, warnings);
    validateCalendarDatePoint(date.end, '结束日期：', errors, warnings);
    if (errors.length === 0) {
      const cmp = compareDatePoints(date.start, date.end);
      if (cmp !== null && cmp > 0) {
        errors.push('开始日期不能晚于结束日期。');
      } else if (cmp === null) {
        warnings.push('部分历史区间端点的公历日期尚无法精确对比，将保留用户输入的起止顺序。');
      }
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  if (date.kind === 'date') {
    const point = toCalendarDatePoint(date);
    validateCalendarDatePoint(point, '', errors, warnings);
    return { valid: errors.length === 0, errors, warnings };
  }

  errors.push('未知日期结构类型。');
  return { valid: false, errors, warnings };
}
