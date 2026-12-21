const {
  buildFamilyCoverModel,
  buildBookCoverModel,
} = require("../../lib/family-cover");

Component({
  options: {
    styleIsolation: "isolated",
  },

  properties: {
    project: {
      type: Object,
      value: null,
    },
    book: {
      type: Object,
      value: null,
    },
  },

  data: {
    model: buildFamilyCoverModel(null),
  },

  observers: {
    "project, book"(project, book) {
      this.setData({
        model: book
          ? buildBookCoverModel(book, project)
          : buildFamilyCoverModel(project),
      });
    },
  },
});
