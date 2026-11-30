/* Site tracker for visualtruthmedia.com and ishaaqmhr.com (one script, one Worker).
   Usage (before </body>):
     <script src="https://vtm-track.ishaaqmhr.workers.dev/t.js" defer></script>
     Optional data-slug="leadname" groups a page under a fixed name (lead pages do this).
     Without it the page is named from its path: ih-home, ih-design, vtm-home, vtm-languacreative.
   Tracks: open (+ referring site), every link click with its URL, tab hide/show, leave + dwell seconds.
   If the page has a <video>: play, 25/50/75%, ended. If it has #aiBtn: summary click.
   Optional data-sections="1": each <section id> reached (seen 1.5s+), seconds spent per section, scroll depth 25/50/75/100%.
   Next.js page changes (no reload) count as a new open.
   Own visits: open any page once with ?me=1 and that browser is never counted on that site (?me=0 undoes).
   Fires only on the two live domains, so local previews never count. No cookies, no IP stored. */
(function () {
  var SITES = {
    'visualtruthmedia.com': 'vtm', 'www.visualtruthmedia.com': 'vtm',
    'ishaaqmhr.com': 'ih', 'www.ishaaqmhr.com': 'ih'
  };
  var site = SITES[location.hostname];
  if (!site) return;
  // Only one copy per page, even if the tag is included twice
  if (window.__vtmTrack) return;
  window.__vtmTrack = 1;

  try {
    var flag = new URLSearchParams(location.search).get('me');
    if (flag === '1') { localStorage.setItem('vtm_me', '1'); alert('This browser will no longer be counted on ' + location.hostname + '.'); }
    if (flag === '0') { localStorage.removeItem('vtm_me'); alert('This browser is counted again on ' + location.hostname + '.'); }
    if (localStorage.getItem('vtm_me') === '1') return;
  } catch (e) {}
  if (navigator.webdriver) return;

  var me = document.currentScript;
  var FIXED = (me && me.getAttribute('data-slug')) || '';
  var SECTIONS = !!(me && me.getAttribute('data-sections') === '1');
  if (FIXED && !/^[a-z0-9-]{1,40}$/.test(FIXED)) return;

  function pathSlug() {
    var p = location.pathname.toLowerCase().replace(/index\.html$/, '').replace(/\.html$/, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return (site + '-' + (p || 'home')).slice(0, 40);
  }

  var ENDPOINT = 'https://vtm-track.ishaaqmhr.workers.dev/e';
  var SID = Math.random().toString(36).slice(2, 12);
  var SLUG = FIXED || pathSlug();
  var t0 = Date.now();
  var vid = null;
  var once = {};

  function refHost() {
    try {
      if (!document.referrer) return '';
      var h = new URL(document.referrer).hostname.toLowerCase();
      return SITES[h] === site ? '' : h.slice(0, 80);
    } catch (e) { return ''; }
  }

  function send(ev, extra, secOverride) {
    var payload = { slug: SLUG, sid: SID, event: ev, sec: secOverride != null ? secOverride : Math.round((Date.now() - t0) / 1000), vidSec: vid ? Math.round(vid.currentTime || 0) : 0 };
    if (extra) for (var k in extra) if (extra[k]) payload[k] = String(extra[k]).slice(0, k === 'href' ? 200 : 80);
    var body = JSON.stringify(payload);
    try {
      if (navigator.sendBeacon) { navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' })); return; }
    } catch (e) {}
    fetch(ENDPOINT, { method: 'POST', body: body, keepalive: true }).catch(function () {});
  }
  function first(ev) { if (!once[ev]) { once[ev] = 1; send(ev); } }

  function watchMedia() {
    vid = document.querySelector('video');
    if (vid && !vid.__vtm) {
      vid.__vtm = 1;
      var v = vid;
      v.addEventListener('play', function () { if (v === vid) first('play'); });
      v.addEventListener('timeupdate', function () {
        if (v !== vid || !v.duration) return;
        var p = v.currentTime / v.duration;
        if (p >= 0.25) first('p25');
        if (p >= 0.5) first('p50');
        if (p >= 0.75) first('p75');
      });
      v.addEventListener('ended', function () { if (v === vid) first('ended'); });
    }
    var ai = document.getElementById('aiBtn');
    if (ai && !ai.__vtm) { ai.__vtm = 1; ai.addEventListener('click', function () { first('summary'); }); }
  }


  // Opt-in section tracking (data-sections="1"): which sections were read, for how long, and how far down
  var flushSections = function () {};
  function watchSections() {
    if (!SECTIONS || !('IntersectionObserver' in window)) return;
    var secs = document.querySelectorAll('section[id]');
    if (!secs.length) return;
    var base = location.origin + location.pathname + '#';
    var vis = {}, acc = {}, sent = {}, sentT = {};
    var th = []; for (var i = 0; i <= 20; i++) th.push(i / 20);
    var io = new IntersectionObserver(function (es) {
      var now = Date.now();
      es.forEach(function (e) {
        var id = e.target.id;
        var on = e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= window.innerHeight * 0.4);
        if (on && !vis[id]) {
          vis[id] = now;
          if (!sent[id]) setTimeout(function () { if (vis[id] && !sent[id]) { sent[id] = 1; send('section', { href: base + id }); } }, 1500);
        } else if (!on && vis[id]) {
          acc[id] = (acc[id] || 0) + (now - vis[id]); vis[id] = 0;
        }
      });
    }, { threshold: th });
    Array.prototype.forEach.call(secs, function (s) { io.observe(s); });
    flushSections = function () {
      var now = Date.now();
      for (var id in vis) if (vis[id]) { acc[id] = (acc[id] || 0) + (now - vis[id]); vis[id] = now; }
      for (var k in acc) {
        var secN = Math.round(acc[k] / 1000);
        if (secN >= 2 && secN !== sentT[k]) { sentT[k] = secN; send('stime', { href: base + k }, secN); }
      }
    };
    var ticking = false;
    function depth() {
      ticking = false;
      var doc = document.documentElement;
      var p = (window.scrollY + window.innerHeight) / Math.max(doc.scrollHeight, 1);
      if (p >= 0.25) first('s25');
      if (p >= 0.5) first('s50');
      if (p >= 0.75) first('s75');
      if (p >= 0.98) first('s100');
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; setTimeout(depth, 250); } }, { passive: true });
  }

  // Next.js changes page without a reload: close the old page, open the new one (same visit id)
  var lastPath = location.pathname;
  function onNav() {
    if (FIXED || location.pathname === lastPath) return;
    lastPath = location.pathname;
    send('leave');
    SLUG = pathSlug(); t0 = Date.now(); once = {};
    send('open');
    setTimeout(watchMedia, 800);
  }
  ['pushState', 'replaceState'].forEach(function (m) {
    var orig = history[m];
    history[m] = function () { var r = orig.apply(this, arguments); setTimeout(onNav, 0); return r; };
  });
  window.addEventListener('popstate', function () { setTimeout(onNav, 0); });

  function init() {
    watchMedia();
    send('open', { ref: refHost() });
    watchSections();
    // Every link click (capture phase so it fires before a new tab opens)
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a) send('link', { href: a.href });
    }, true);
    document.addEventListener('visibilitychange', function () { if (document.hidden) flushSections(); send(document.hidden ? 'tab_hide' : 'tab_show'); });
    window.addEventListener('pagehide', function () { flushSections(); send('leave'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
