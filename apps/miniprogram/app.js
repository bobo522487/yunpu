const { setSystemColorScheme, getSystemColorScheme } = require("./lib/theme");

App({
  onLaunch() {
    setSystemColorScheme(getSystemColorScheme());
  },
  onThemeChange(res) {
    if (res && res.theme) {
      setSystemColorScheme(res.theme);
    }
  },
});
