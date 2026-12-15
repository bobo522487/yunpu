const { ICONS } = require("./icons.generated");

Component({
  options: {
    virtualHost: true,
  },
  properties: {
    name: {
      type: String,
      value: "",
      observer: "_updateMask",
    },
    size: {
      type: Number,
      value: 36,
    },
    unit: {
      type: String,
      value: "rpx",
    },
    color: {
      type: String,
      value: "currentColor",
    },
  },
  data: {
    maskUrl: "",
  },
  lifetimes: {
    attached() {
      this._updateMask(this.data.name);
    },
  },
  methods: {
    _updateMask(name) {
      const uri = Object.prototype.hasOwnProperty.call(ICONS, name)
        ? ICONS[name]
        : "";
      this.setData({ maskUrl: uri ? `url('${uri}')` : "" });
    },
  },
});
