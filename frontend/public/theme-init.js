(function () {
  var m = 'system';
  var g = true;
  try {
    var raw = JSON.parse(localStorage.getItem('tm_appearance_v2') || 'null');
    if (raw && typeof raw === 'object') {
      if (raw.mode === 'light' || raw.mode === 'dark' || raw.mode === 'system') m = raw.mode;
      if (typeof raw.glass === 'boolean') g = raw.glass;
    } else {
      var leg = localStorage.getItem('tm_theme');
      if (leg === 'light' || leg === 'dark') m = leg;
    }
  } catch (e) {}
  var dark =
    m === 'dark' ||
    (m === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.setAttribute('data-glass', g ? 'on' : 'off');
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  var mc = document.getElementById('metaThemeColor');
  if (mc) mc.content = dark ? '#000000' : '#f8f8f9';
})();
