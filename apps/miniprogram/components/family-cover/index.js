const { buildFamilyCoverModel } = require("../../lib/family-cover");

Component({
  options: {
    styleIsolation: "isolated",
  },

  properties: {
    project: {
      type: Object,
      value: null,
    },
  },

  data: {
    model: buildFamilyCoverModel(null),
  },

  observers: {
    project(project) {
      this.setData({
        model: buildFamilyCoverModel(project),
      });
    },
  },
});
