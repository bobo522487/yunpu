const {
  parseIsoDate,
  formatIsoDate,
  clampParts,
  buildYearGrid,
  buildMonthGrid,
  buildDayGrid,
} = require("../../lib/date-grid");

Component({
  options: {
    styleIsolation: "apply-shared",
  },

  properties: {
    visible: {
      type: Boolean,
      value: false,
      observer(visible) {
        if (visible) this._resetFromValue();
      },
    },
    value: {
      type: String,
      value: "",
    },
    title: {
      type: String,
      value: "选择日期",
    },
    minYear: {
      type: Number,
      value: 1900,
    },
    maxYear: {
      type: Number,
      value: 0,
    },
  },

  data: {
    step: "year",
    year: 0,
    month: 0,
    day: 0,
    yearLabel: "年",
    monthLabel: "月",
    dayLabel: "日",
    yearGrid: [],
    monthGrid: [],
    dayGrid: [],
  },

  lifetimes: {
    attached() {
      if (this.data.visible) this._resetFromValue();
    },
  },

  methods: {
    _effectiveMaxYear() {
      return this.data.maxYear > 0
        ? this.data.maxYear
        : new Date().getFullYear();
    },

    _resetFromValue() {
      const parsed = parseIsoDate(this.data.value);
      const today = new Date();
      this._applyParts(
        parsed
          ? { year: parsed.year, month: parsed.month, day: parsed.day }
          : {
              year: today.getFullYear(),
              month: today.getMonth() + 1,
              day: today.getDate(),
            },
        "year",
      );
    },

    _applyParts(parts, step) {
      const clamped = clampParts(parts.year, parts.month, parts.day);
      this.setData({
        step,
        year: clamped.year,
        month: clamped.month,
        day: clamped.day,
        yearLabel: `${clamped.year}年`,
        monthLabel: `${clamped.month}月`,
        dayLabel: `${clamped.day}日`,
        yearGrid: buildYearGrid({
          minYear: this.data.minYear || 1900,
          maxYear: this._effectiveMaxYear(),
          selectedYear: clamped.year,
        }),
        monthGrid: buildMonthGrid(clamped.month),
        dayGrid: buildDayGrid(clamped.year, clamped.month, clamped.day),
      });
    },

    onTapCrumb(e) {
      const step = e.currentTarget.dataset.step;
      if (step !== "year" && step !== "month" && step !== "day") return;
      this.setData({ step });
    },

    onSelectYear(e) {
      const year = Number(e.currentTarget.dataset.value);
      if (!Number.isInteger(year)) return;
      this._applyParts(
        { year, month: this.data.month || 1, day: this.data.day || 1 },
        "month",
      );
    },

    onSelectMonth(e) {
      const month = Number(e.currentTarget.dataset.value);
      if (!Number.isInteger(month)) return;
      this._applyParts(
        { year: this.data.year, month, day: this.data.day || 1 },
        "day",
      );
    },

    onSelectDay(e) {
      const day = Number(e.currentTarget.dataset.value);
      if (!Number.isInteger(day)) return;
      const clamped = clampParts(this.data.year, this.data.month, day);
      this._applyParts(clamped, "day");
      this.triggerEvent("confirm", {
        value: formatIsoDate(clamped.year, clamped.month, clamped.day),
      });
    },

    onCancel() {
      this.triggerEvent("cancel");
    },

    onMaskTap() {
      this.triggerEvent("cancel");
    },

    noop() {},
  },
});
