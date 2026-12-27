/* My Apps Hub: native helpers. Active only inside the Android app (Capacitor); does nothing in a normal browser. */
(function () {
  var C = window.Capacitor;
  if (!(C && C.isNativePlatform && C.isNativePlatform())) return;
  var NP = (C.Plugins && C.Plugins.HabitNative) || (C.registerPlugin && C.registerPlugin('HabitNative'));
  if (!NP) return;
  window.__hubNP = NP; // the Habit & Walk frame must call native through THIS (main frame) object so replies come back
  function say(m, t) { try { toast(m, t || 'ok'); } catch (e) {} }

  // ---- 1. Downloads: save blob/data files to the phone's Downloads folder ----
  var blobs = new Map(), cu = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (o) { var u = cu(o); try { if (o instanceof Blob) blobs.set(u, o); } catch (e) {} return u; };
  function b64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = rej; r.readAsDataURL(blob); }); }
  async function saveHref(href, name) {
    try {
      var blob = blobs.get(href);
      if (!blob) blob = await (await fetch(href)).blob();
      await NP.saveFile({ name: name || 'download', mime: blob.type || 'application/octet-stream', data: await b64(blob) });
    } catch (e) { say('Download failed: ' + (e && e.message || e), 'err'); }
    finally { blobs.delete(href); }
  }
  function grab(a) {
    if (!a || !a.hasAttribute || !a.hasAttribute('download')) return false;
    var h = a.href || ''; if (!/^(blob:|data:)/.test(h)) return false;
    saveHref(h, a.getAttribute('download')); return true;
  }
  var oc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!grab(this)) oc.call(this); };
  var od = EventTarget.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (e) { if (e && e.type === 'click' && grab(this)) return true; return od.call(this, e); };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a'); if (!a) return;
    if (grab(a)) { e.preventDefault(); e.stopPropagation(); return; }
    var h = a.getAttribute('href') || '';
    if (/^https?:/i.test(h) && a.target === '_blank') { e.preventDefault(); NP.openUrl({ url: a.href }).catch(function () {}); }
  }, true);

  // ---- 2. window.open: reports open in an in-app screen; web links open in the browser ----
  var ow = window.open;
  function reportWindow() {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;display:flex;flex-direction:column';
    var bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:8px;padding:8px;background:#0d0d12';
    function mk(t, f, bg) { var b = document.createElement('button'); b.textContent = t; b.style.cssText = 'background:' + bg + ';color:#fff;border:0;border-radius:10px;padding:10px 14px;font:600 14px system-ui'; b.onclick = f; return b; }
    var fr = document.createElement('iframe'); fr.style.cssText = 'flex:1;border:0;width:100%;background:#fff';
    function printNow() {
      var d = fr.contentDocument;
      NP.printHtml({ html: '<!DOCTYPE html>' + d.documentElement.outerHTML, title: d.title || 'Report' }).catch(function () { say('Could not open the print screen', 'err'); });
    }
    bar.appendChild(mk('Close', function () { wrap.remove(); }, '#475569'));
    bar.appendChild(mk('Save as PDF / Print', printNow, '#6366f1'));
    wrap.appendChild(bar); wrap.appendChild(fr); document.body.appendChild(wrap);
    try { fr.contentWindow.print = printNow; } catch (e) {}
    return fr.contentWindow;
  }
  window.open = function (url, target, feat) {
    if (!url || url === 'about:blank') return reportWindow();
    if (/^(https?:|mailto:|tel:|geo:)/i.test(String(url))) { NP.openUrl({ url: String(url) }).catch(function () {}); return null; }
    return ow.apply(window, arguments);
  };

  // ---- 3. Calendar reminders as real phone notifications (work with the app closed) ----
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function syncCal() {
    try {
      var now = Date.now(), items = [], ev = (typeof calEvents !== 'undefined' && calEvents) || [];
      ev.forEach(function (e) {
        if (!e || !e.reminder || !e.date) return;
        var t = new Date(e.date + 'T' + (e.time || '09:00')).getTime() - (parseInt(e.reminder) || 0) * 60000;
        if (t > now && t < now + 120 * 864e5) items.push({ id: hash(String(e.id || (e.title + e.date))), title: '\uD83D\uDCC5 ' + (e.title || 'Event'), body: e.notes || (typeof fmtD === 'function' ? fmtD(e.date) : e.date), at: t });
      });
      items.sort(function (a, b) { return a.at - b.at; });
      NP.syncEventAlarms({ items: items.slice(0, 150) }).catch(function () {});
    } catch (x) {}
  }
  window.checkReminders = syncCal;
  window.reqNotif = async function () {
    try {
      var r = await NP.requestNotifPerm();
      if (r && r.granted) { say('Notifications enabled \u2705', 'ok'); var b = document.getElementById('notifBtn'); if (b) b.textContent = 'Enabled \u2705'; syncCal(); }
      else say('Permission denied. Allow notifications in Android settings.', 'err');
    } catch (e) { say('Notification error: ' + (e && e.message || e), 'err'); }
  };
  setTimeout(function () { NP.requestNotifPerm().catch(function () {}); syncCal(); }, 3000);

  // ---- 4. Home-screen widgets: send a small summary of the hub's data to the phone ----
  function sum(a, k) { return (a || []).reduce(function (t, x) { return t + (Number(x[k]) || 0); }, 0); }
  function dueLabel(x, t) {
    if (!x || !x.dueDate) return '';
    if (x.dueDate < t) return 'Overdue \u00b7 ' + (typeof fmtD === 'function' ? fmtD(x.dueDate) : x.dueDate);
    if (x.dueDate === t) return 'Today';
    if (typeof addDays === 'function' && x.dueDate === addDays(t, 1)) return 'Tomorrow';
    return typeof fmtD === 'function' ? fmtD(x.dueDate) : x.dueDate;
  }
  function snapshot() {
    var s = { upd: Date.now() }, t = (typeof td === 'function') ? td() : new Date().toISOString().slice(0, 10), mo = t.slice(0, 7);
    try {
      if (typeof tHabits !== 'undefined' && typeof tLogs !== 'undefined') {
        s.habits = { total: tHabits.length, done: tHabits.filter(function (h) { return tLogs.some(function (l) { return l.taskId === h.id && l.date === t && l.status === 'done'; }); }).length };
      }
      if (typeof tOT !== 'undefined') {
        var pend = tOT.filter(function (x) { return x.status !== 'done'; }).sort(function (a, b) { return (a.dueDate || '9999').localeCompare(b.dueDate || '9999'); }), f = pend[0];
        s.task = { title: f ? f.name : '', dueLabel: dueLabel(f, t), overdue: !!(f && f.dueDate && f.dueDate < t), open: pend.length };
      }
      if (typeof moodLogs !== 'undefined' && moodLogs.length) {
        var last = moodLogs.filter(function (l) { return l.date === t; })[0] || moodLogs[0], sc = Number(last.mood) || 0;
        s.mood = { score: sc, emoji: (typeof MOOD_E !== 'undefined' && MOOD_E[sc - 1]) || '', label: (typeof MOOD_L !== 'undefined' && MOOD_L[sc - 1]) || '', today: last.date === t,
          week: moodLogs.slice(0, 7).reverse().map(function (l) { return Number(l.mood) || 0; }) };
      }
      var fin = {};
      if (typeof eExp !== 'undefined') { var mm = eExp.filter(function (e) { return (e.date || '').indexOf(mo) === 0; }); fin.month = sum(mm, 'amt'); fin.today = sum(mm.filter(function (e) { return e.date === t; }), 'amt'); }
      if (typeof bTx !== 'undefined') { var bm = bTx.filter(function (e) { return (e.date || '').indexOf(mo) === 0; }); fin.income = sum(bm.filter(function (e) { return e.bType === 'income'; }), 'amt'); fin.expense = sum(bm.filter(function (e) { return e.bType === 'expense'; }), 'amt'); }
      if (typeof savingsGoals !== 'undefined' && savingsGoals.length) {
        var gl = savingsGoals.filter(function (g) { return Number(g.target) > 0 && Number(g.saved) < Number(g.target); })[0] || savingsGoals[0];
        fin.goal = { name: gl.name, pct: Math.min(100, Math.round(100 * (Number(gl.saved) || 0) / (Number(gl.target) || 1))) };
      }
      if (Object.keys(fin).length) s.fin = fin;
    } catch (e) {}
    return s;
  }
  function pushWidgets() { try { NP.setWidgetData({ json: JSON.stringify(snapshot()) }).catch(function () {}); } catch (e) {} }
  setTimeout(pushWidgets, 4000); setInterval(pushWidgets, 30000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) pushWidgets(); });
  // widgets open the matching hub app
  window.__openApp = function (id) { try { if (typeof uid === 'function' && uid() && typeof switchApp === 'function') { var parts = String(id).split(':'); switchApp(parts[0]); if (parts[1]) { window.__pendingGo = parts[1]; var f = document.getElementById('hwFrame'); if (f && f.contentWindow) { try { f.contentWindow.postMessage({ go: parts[1] }, location.origin); } catch (e) {} } } return true; } } catch (e) {} return false; };
  window.__nativeBridge = { saveHref: saveHref, syncCal: syncCal, snapshot: snapshot, pushWidgets: pushWidgets };
})();
