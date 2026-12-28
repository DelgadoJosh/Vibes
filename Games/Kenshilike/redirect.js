// Kenshilike was renamed Dustborne on 2026-12-28 and its builds moved to Games/Dustborne/.
// Every old page here loads this: it finds the same version in games.json (which knows whether the build is
// on Pages or archived to R2) and goes there, keeping ?query and #hash. Unknown version: the newest build.
(function () {
    var path = location.pathname, cut = path.indexOf("/Games/Kenshilike/");
    var root = cut >= 0 ? path.slice(0, cut + 1) : "/";
    var m = path.match(/\/Versions\/(v[\d.]+)\//), want = m && m[1];
    var tail = location.search + location.hash;
    function go(href) { location.replace((/^https?:/.test(href) ? href : root + href) + tail); }
    fetch(root + "games.json").then(function (r) { return r.json(); }).then(function (d) {
        var g = d.projects.filter(function (p) { return p.folder === "Games/Dustborne"; })[0];
        var v = g && (g.versions.filter(function (x) { return x.version === want; })[0] || g.versions[0]);
        go(v ? v.href : "versions.html#dustborne");
    }).catch(function () { go("versions.html#dustborne"); });
})();
