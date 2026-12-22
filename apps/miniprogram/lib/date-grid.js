/**
 * 纯公历网格日期选择器工具（ADR-0153，对齐 Web DatePickerPopover 公历网格）：
 * - 仅处理 `YYYY-MM-DD` 字符串，不涉及农历 / 时辰 / 年号。
 */

function pad2(value) {
  return value < 10 ? `0${value}` : `${value}`;
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isValidDate(year, month, day) {
  if (!Number.isInteger(year) || year < 1) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1) return false;
  return day <= daysInMonth(year, month);
}

function clampParts(year, month, day) {
  const safeMonth = Math.min(12, Math.max(1, Number(month) || 1));
  const maxDay = daysInMonth(year, safeMonth);
  const safeDay = Math.min(maxDay, Math.max(1, Number(day) || 1));
  return { year, month: safeMonth, day: safeDay };
}

function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidDate(year, month, day)) return null;
  return { year, month, day };
}

function formatIsoDate(year, month, day) {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

function buildYearGrid({ minYear, maxYear, selectedYear }) {
  const top = selectedYear && selectedYear > maxYear ? selectedYear : maxYear;
  const bottom =
    selectedYear && selectedYear < minYear ? selectedYear : minYear;
  const list = [];
  for (let year = top; year >= bottom; year -= 1) {
    list.push({
      value: year,
      label: String(year),
      selected: year === selectedYear,
    });
  }
  return list;
}

function buildMonthGrid(selectedMonth) {
  const list = [];
  for (let month = 1; month <= 12; month += 1) {
    list.push({
      value: month,
      label: `${month}月`,
      selected: month === selectedMonth,
    });
  }
  return list;
}

function buildDayGrid(year, month, selectedDay) {
  const total = daysInMonth(year, month);
  const list = [];
  for (let day = 1; day <= total; day += 1) {
    list.push({
      value: day,
      label: `${day}日`,
      selected: day === selectedDay,
    });
  }
  return list;
}

module.exports = {
  daysInMonth,
  parseIsoDate,
  formatIsoDate,
  clampParts,
  buildYearGrid,
  buildMonthGrid,
  buildDayGrid,
};
