import {
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type DateTimeValue,
  type GenealogyDate,
} from '@yunpu/shared';
import {
  TRADITIONAL_BRANCHES,
  compareDatePoints,
  getLunarYearInfo,
  isValidGregorianDate,
} from './calendar-adapter';
import { MAX_ORIGINAL_TEXT_LENGTH, toCalendarDatePoint } from './date-points';

export interface DateValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function validateTimeValue(
  time: DateTimeValue | null | undefined,
  errors: string[],
): void {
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
  warnings: string[],
): void {
  if (point.calendar === 'gregorian') {
    const parsed = parseGregorianIsoDate(point.date);
    if (!parsed) {
      errors.push(`${labelPrefix}公历日期格式不合法。`);
      return;
    }
    const { year, month, day } = parsed;
    if (!Number.isInteger(year) || year === 0 || year < -3000 || year > 9999) {
      errors.push(`${labelPrefix}公历年份必须是 -3000 至 9999 之间的非零整数。`);
      return;
    }
    if (point.precision === 'year') {
      return;
    }
    if (!Number.isInteger(month) || !month || month < 1 || month > 12) {
      errors.push(`${labelPrefix}请选择 1–12 月。`);
      return;
    }
    if (point.precision === 'month') {
      return;
    }
    if (!Number.isInteger(day) || !day || !isValidGregorianDate(year, month, day)) {
      errors.push(
        year === 1582 && month === 10 && day && day >= 5 && day <= 14
          ? `${labelPrefix}1582年10月5日–14日因历法切换在历史上不存在。`
          : `${labelPrefix}公历 ${year}年${month}月${day ?? ''}日 不是合法日期。`,
      );
    }
    return;
  }

  if (point.calendar === 'lunar') {
    const { year, month, isLeapMonth, day } = point.lunar;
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
        (m) => m.month === month && m.isLeapMonth === Boolean(isLeapMonth),
      );
      if (!matched) {
        errors.push(
          `${labelPrefix}农历 ${year} 年不存在${isLeapMonth ? '闰' : ''}${month}月。`,
        );
        return;
      }
      if (point.precision === 'day') {
        if (!Number.isInteger(day) || !day || day < 1 || day > matched.days) {
          errors.push(
            `${labelPrefix}该农历月只有 ${matched.days} 天，所选日期超出范围。`,
          );
        }
      }
    } else {
      warnings.push(`${labelPrefix}年份超出历法引擎精确校验范围，将按原始结构保存。`);
      if (
        point.precision === 'day' &&
        (!Number.isInteger(day) || !day || day < 1 || day > 30)
      ) {
        errors.push(`${labelPrefix}农历日期必须在 初一 至 三十 之间。`);
      }
    }
  }
}

export function validateGenealogyDate(
  date: GenealogyDate | null | undefined,
): DateValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!date) {
    return { valid: true, errors, warnings };
  }

  if (date.schemaVersion !== 2) {
    errors.push('不支持的日期数据版本。');
  }

  if (date.phrase && date.phrase.length > MAX_ORIGINAL_TEXT_LENGTH) {
    errors.push(`原始记载文本不得超过 ${MAX_ORIGINAL_TEXT_LENGTH} 个字符。`);
  }

  validateTimeValue(date.time, errors);

  if (date.kind === 'phrase') {
    if (!date.phrase?.trim()) {
      errors.push('仅原始记载模式下，请填写原始日期文本。');
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  if (date.kind === 'range') {
    validateCalendarDatePoint(date.start, '开始日期：', errors, warnings);
    if (date.end) {
      validateCalendarDatePoint(date.end, '结束日期：', errors, warnings);
      if (errors.length === 0) {
        const cmp = compareDatePoints(date.start, date.end);
        if (cmp !== null && cmp > 0) {
          errors.push('开始日期不能晚于结束日期。');
        } else if (cmp === null) {
          warnings.push('部分历史区间端点的公历日期尚无法精确对比，将保留用户输入的起止顺序。');
        }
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
