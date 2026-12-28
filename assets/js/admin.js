/* =========================================================
   admin.js - ממשק ניהול התוכן של נ.ד.ר עבודות צנרת
   ---------------------------------------------------------
   העורך טוען את האתר האמיתי בתוך iframe ומאפשר ללחוץ על
   כל טקסט או תמונה ולשנות אותם במקום. השמירה נכתבת ל-Supabase,
   והאתר החי קורא משם דרך ned-content.js.
========================================================= */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://msphqhefocdyksszyklx.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_5gCTkqKW-qF2w3hqDz7FuQ_u60toUT8';
  var SESSION_KEY = 'ned-admin-session';
  var BUCKET = 'site-images';
  var MAX_IMAGE_DIM = 1800;

  var $ = function (id) { return document.getElementById(id); };

  var loginScreen = $('loginScreen');
  var loginForm = $('loginForm');
  var loginBtn = $('loginBtn');
  var loginError = $('loginError');
  var app = $('app');
  var stage = $('stage');
  var stageLoading = $('stageLoading');
  var pagePick = $('pagePick');
  var saveBtn = $('saveBtn');
  var logoutBtn = $('logoutBtn');
  var changesList = $('changesList');
  var changesEmpty = $('changesEmpty');
  var changeCount = $('changeCount');
  var filePicker = $('filePicker');
  var toastEl = $('toast');

  var session = null;
  var changes = new Map();   // key -> {key, kind, el, before, after, label}
  var pendingImageEl = null;

  /* ===================== כלים ===================== */

  function toast(msg, kind) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show ' + (kind || 'ok');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.className = 'toast'; }, 3600);
  }

  function trim(s, n) {
    s = (s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* ===================== התחברות ===================== */

  function loadSession() {
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch (e) { session = null; }
    return session;
  }

  function storeSession(s) {
    session = s;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function clearSession() {
    session = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function authFetch(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + (session && session.access_token)
    }, opts.headers || {});
    return fetch(SUPABASE_URL + path, opts);
  }

  function signIn(email, password) {
    return fetch(SUPABASE_URL + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: password })
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) throw new Error(data.error_description || data.msg || data.message || 'ההתחברות נכשלה');
        return data;
      });
    });
  }

  function refreshSession() {
    if (!session || !session.refresh_token) return Promise.reject(new Error('no session'));
    return fetch(SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    }).then(function (r) {
      if (!r.ok) throw new Error('refresh failed');
      return r.json();
    }).then(function (data) { storeSession(data); return data; });
  }

  // מרענן את הטוקן אם נותרו לו פחות מ-5 דקות
  function ensureFreshToken() {
    if (!session) return Promise.reject(new Error('no session'));
    var expires = (session.expires_at || 0) * 1000;
    if (expires - Date.now() > 5 * 60 * 1000) return Promise.resolve();
    return refreshSession();
  }

  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    loginError.classList.remove('show');
    loginBtn.disabled = true;
    loginBtn.textContent = 'מתחבר...';

    signIn($('email').value.trim(), $('password').value)
      .then(function (data) {
        storeSession(data);
        $('password').value = '';
        openApp();
      })
      .catch(function (err) {
        var msg = /invalid login/i.test(err.message)
          ? 'האימייל או הסיסמה שגויים'
          : err.message;
        loginError.textContent = msg;
        loginError.classList.add('show');
      })
      .finally(function () {
        loginBtn.disabled = false;
        loginBtn.textContent = 'כניסה';
      });
  });

  logoutBtn.addEventListener('click', function () {
    if (changes.size && !confirm('יש שינויים שלא נשמרו. לצאת בכל זאת?')) return;
    clearSession();
    location.reload();
  });

  /* ===================== פתיחת העורך ===================== */

  function openApp() {
    loginScreen.style.display = 'none';
    app.classList.add('show');
    // שער הסיסמה של האתר מזהה את הדגל הזה ולא חוסם את התצוגה בעורך
    try { sessionStorage.setItem('ndr-gate-ok', '1'); } catch (e) {}
    loadPage(pagePick.value);
  }

  function loadPage(file) {
    if (changes.size && !confirm('יש שינויים שלא נשמרו בעמוד הזה. לעבור לעמוד אחר ולאבד אותם?')) {
      pagePick.value = currentFile;
      return;
    }
    currentFile = file;
    changes.clear();
    renderChanges();
    stageLoading.classList.remove('hide');
    stage.src = file + '?ned=' + Date.now();
  }

  var currentFile = 'index.html';
  pagePick.addEventListener('change', function () { loadPage(pagePick.value); });

  stage.addEventListener('load', function () {
    try {
      wireIframe(stage.contentDocument, stage.contentWindow);
      stageLoading.classList.add('hide');
    } catch (err) {
      stageLoading.innerHTML = '<div style="text-align:center;color:#b3261e">לא ניתן לטעון את העמוד<br><small>' + err.message + '</small></div>';
    }
  });

  /* ===================== חיווט העורך לתוך ה-iframe ===================== */

  var EDIT_CSS = [
    // שכבות הגרדיאנט, ה-zoom וה-overlay שפרושות מעל התמונות בולעות את
    // הלחיצה, ואז היא נוחתת על המעטפת במקום על התמונה שמתחתיה. בתוך
    // העורך אף שכבה דקורטיבית לא צריכה לקבל לחיצות - רק מה שאפשר לערוך.
    // html ו-body נשארים בחוץ כדי שהגלילה בתוך המסגרת תמשיך לעבוד
    'body *, body *::before, body *::after{ pointer-events:none !important; }',
    '[data-ned], [data-ned-img]{ pointer-events:auto !important; }',
    // נשארים לחיצים: כרטיס פרויקט (פותח את המודאל), כפתורי סגירה וניווט
    // בתוכו, והתפריט הנפתח - אחרת אי אפשר להגיע לפריטים שבתוכם
    'button, [data-project], .nav-dropdown, .nav-dropdown-trigger, .nav-dropdown-panel{ pointer-events:auto !important; }',

    '[data-ned],[data-ned-img]{ cursor:pointer; transition:outline-color .15s, filter .15s; outline:2px dashed transparent; outline-offset:3px; }',
    '[data-ned]:hover,[data-ned-img]:hover{ outline-color:#52c9f0; }',
    '[data-ned-img]:hover{ filter:brightness(.82); }',
    '[data-ned][contenteditable="true"]{ outline:2px solid #004890; background:rgba(82,201,240,.1); cursor:text; }',
    '[data-ned-changed]{ outline:2px solid #b4690e !important; outline-offset:3px; }',
    '[data-ned-busy]{ opacity:.45; pointer-events:none !important; }'
  ].join('\n');

  // מאתר את האלמנט הנערך שמתחת לנקודת הלחיצה. ה-CSS למעלה פותר את רוב
  // המקרים, וזו רשת ביטחון לכל שכבה שבכל זאת תפסה את הקליק.
  function hitEditable(doc, e) {
    var direct = e.target.closest && e.target.closest('[data-ned-img],[data-ned]');
    if (direct) return direct;

    var stack = doc.elementsFromPoint ? doc.elementsFromPoint(e.clientX, e.clientY) : [];
    for (var i = 0; i < stack.length; i++) {
      var hit = stack[i].closest && stack[i].closest('[data-ned-img],[data-ned]');
      if (hit) return hit;
    }
    // מוצא אחרון: אלמנט נערך יחיד בתוך מה שנלחץ
    var inner = e.target.querySelectorAll
      ? e.target.querySelectorAll('[data-ned-img],[data-ned]') : [];
    return inner.length === 1 ? inner[0] : null;
  }

  function wireIframe(doc, win) {
    if (!win.NED) throw new Error('שכבת התוכן לא נטענה');

    var style = doc.createElement('style');
    style.textContent = EDIT_CSS;
    doc.head.appendChild(style);

    doc.addEventListener('click', function (e) {
      var target = hitEditable(doc, e);
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();

      if (target.hasAttribute('data-ned-img')) pickImage(target);
      else editText(doc, win, target);
    }, true);

    // הצגת שינויים שכבר בוצעו בעמוד (למשל אחרי מעבר הלוך-חזור)
    changes.forEach(function (c) {
      if (c.el && c.el.ownerDocument === doc) c.el.setAttribute('data-ned-changed', '1');
    });
  }

  /* ---------- עריכת טקסט ---------- */

  function editText(doc, win, el) {
    if (el.getAttribute('contenteditable') === 'true') return;

    var NED = win.NED;
    var snapshotHTML = el.innerHTML;
    var before = NED.normalize(NED.ownText(el));

    el.setAttribute('contenteditable', 'true');
    el.focus();

    // ממקם את הסמן בסוף הטקסט במקום לבחור הכל
    var range = doc.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    var sel = win.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);

    function finish(commit) {
      el.removeAttribute('contenteditable');
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKey);

      var after = NED.normalize(NED.ownText(el));
      // משחזרים את המבנה המקורי (אייקונים, קישורים) ומחילים רק את הטקסט
      el.innerHTML = snapshotHTML;
      if (commit && after !== before) {
        NED.setOwnText(el, after);
        recordChange(el, 'text', el.getAttribute('data-ned'), before, after);
      } else {
        NED.setOwnText(el, before);
      }
    }

    function onBlur() { finish(true); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      // Enter מסיים עריכה בכותרות ובפריטי רשימה, Shift+Enter מוסיף שורה בפסקה
      if (e.key === 'Enter' && !e.shiftKey && el.tagName !== 'P') {
        e.preventDefault(); finish(true);
      }
    }

    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKey);
  }

  /* ---------- החלפת תמונה ---------- */

  function pickImage(img) {
    pendingImageEl = img;
    filePicker.value = '';
    filePicker.click();
  }

  filePicker.addEventListener('change', function () {
    var file = filePicker.files && filePicker.files[0];
    if (!file || !pendingImageEl) return;
    var img = pendingImageEl;
    pendingImageEl = null;

    if (!/^image\//.test(file.type)) { toast('אפשר להעלות קבצי תמונה בלבד', 'err'); return; }

    img.setAttribute('data-ned-busy', '1');
    toast('מעלה את התמונה...');

    var before = img.getAttribute('src');

    ensureFreshToken()
      .then(function () { return downscale(file); })
      .then(function (blob) { return uploadImage(blob, img.getAttribute('data-ned-img')); })
      .then(function (url) {
        img.removeAttribute('data-ned-busy');
        img.removeAttribute('srcset');
        img.src = url;
        recordChange(img, 'image', img.getAttribute('data-ned-img'), before, url);
        toast('התמונה הוחלפה. לא לשכוח לשמור');
      })
      .catch(function (err) {
        img.removeAttribute('data-ned-busy');
        toast('העלאת התמונה נכשלה: ' + err.message, 'err');
      });
  });

  // מקטין תמונות גדולות לפני ההעלאה, כדי שהאתר לא ייכבד מצילומי טלפון
  function downscale(file) {
    var loader = window.createImageBitmap
      ? createImageBitmap(file, { imageOrientation: 'from-image' })
      : new Promise(function (res, rej) {
          var im = new Image();
          var url = URL.createObjectURL(file);
          im.onload = function () { URL.revokeObjectURL(url); res(im); };
          im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('הקובץ אינו תמונה תקינה')); };
          im.src = url;
        });

    return loader.then(function (src) {
      var w = src.width, h = src.height;
      var biggest = Math.max(w, h);
      if (biggest > MAX_IMAGE_DIM) {
        var scale = MAX_IMAGE_DIM / biggest;
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(src, 0, 0, w, h);
      if (src.close) src.close();

      return new Promise(function (res, rej) {
        canvas.toBlob(function (b) {
          b ? res(b) : rej(new Error('עיבוד התמונה נכשל'));
        }, 'image/jpeg', 0.86);
      });
    });
  }

  function uploadImage(blob, key) {
    var safe = (key || 'image').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    var path = safe + '-' + Date.now() + '.jpg';

    return authFetch('/storage/v1/object/' + BUCKET + '/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' },
      body: blob
    }).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) { throw new Error(t || ('HTTP ' + r.status)); });
      }
      return SUPABASE_URL + '/storage/v1/object/public/' + BUCKET + '/' + path;
    });
  }

  /* ===================== מעקב שינויים ===================== */

  function recordChange(el, kind, key, before, after) {
    if (!key) return;
    var existing = changes.get(key);
    var origBefore = existing ? existing.before : before;

    if (after === origBefore) {
      changes.delete(key);
      el.removeAttribute('data-ned-changed');
    } else {
      changes.set(key, {
        key: key, kind: kind, el: el,
        before: origBefore, after: after,
        label: sectionLabel(el)
      });
      el.setAttribute('data-ned-changed', '1');
    }
    renderChanges();
  }

  function sectionLabel(el) {
    var sec = el.closest('section[id], header[id], footer[id]');
    var map = {
      home: 'אזור פתיחה', about: 'אודות', services: 'שירותים', values: 'ערכים',
      team: 'הנהלה', clients: 'לקוחות', projects: 'פרויקטים', gallery: 'גלריה',
      contact: 'צור קשר', siteHeader: 'תפריט עליון'
    };
    if (!sec) return 'כללי';
    return map[sec.id] || sec.id;
  }

  function renderChanges() {
    var n = changes.size;
    saveBtn.disabled = n === 0;
    saveBtn.textContent = n ? 'שמירה ופרסום (' + n + ')' : 'שמירה ופרסום';
    changeCount.textContent = n ? '· ' + n : '';

    changesList.querySelectorAll('.change').forEach(function (row) { row.remove(); });
    changesEmpty.style.display = n ? 'none' : 'block';

    changes.forEach(function (c) {
      var row = document.createElement('div');
      row.className = 'change';

      var main = document.createElement('div');
      main.className = 'change-main';

      var kindEl = document.createElement('span');
      kindEl.className = 'change-kind';
      kindEl.textContent = (c.kind === 'image' ? 'תמונה' : 'טקסט') + ' · ' + c.label;

      var textEl = document.createElement('div');
      textEl.className = 'change-text';
      textEl.textContent = c.kind === 'image' ? 'תמונה חדשה הועלתה' : trim(c.after, 90);

      main.appendChild(kindEl);
      main.appendChild(textEl);

      var undo = document.createElement('button');
      undo.className = 'change-undo';
      undo.type = 'button';
      undo.textContent = 'ביטול';
      undo.title = 'ביטול השינוי';
      undo.addEventListener('click', function () { undoChange(c.key); });

      row.appendChild(main);
      row.appendChild(undo);
      changesList.appendChild(row);
    });
  }

  function undoChange(key) {
    var c = changes.get(key);
    if (!c) return;
    var win = stage.contentWindow;

    if (c.kind === 'image') {
      c.el.src = c.before;
    } else if (win && win.NED) {
      win.NED.setOwnText(c.el, c.before);
    }
    c.el.removeAttribute('data-ned-changed');
    changes.delete(key);
    renderChanges();
  }

  /* ===================== שמירה ===================== */

  saveBtn.addEventListener('click', function () {
    if (!changes.size) return;
    var win = stage.contentWindow;

    var upserts = [];
    var deletes = [];

    changes.forEach(function (c) {
      var pristineVal = null;
      if (win && win.NED) {
        var p = win.NED.pristineOf(c.el);
        if (p) pristineVal = c.kind === 'image' ? p.src : p.text;
      }
      // אם הערך חזר בדיוק למה שכתוב בעיצוב המקורי, עדיף למחוק את
      // השורה מהמסד מאשר לשמור עותק מיותר שלה
      if (pristineVal !== null && c.after === pristineVal) {
        deletes.push(c.key);
      } else {
        upserts.push({ key: c.key, value: c.after, kind: c.kind });
      }
    });

    saveBtn.disabled = true;
    saveBtn.textContent = 'שומר...';

    ensureFreshToken()
      .then(function () {
        var jobs = [];
        if (upserts.length) {
          jobs.push(authFetch('/rest/v1/site_content', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal'
            },
            body: JSON.stringify(upserts)
          }).then(checkOk));
        }
        deletes.forEach(function (key) {
          jobs.push(authFetch('/rest/v1/site_content?key=eq.' + encodeURIComponent(key), {
            method: 'DELETE'
          }).then(checkOk));
        });
        return Promise.all(jobs);
      })
      .then(function () {
        changes.forEach(function (c) { c.el.removeAttribute('data-ned-changed'); });
        changes.clear();
        renderChanges();
        // המטמון המקומי של העורך כבר לא תקף
        try { localStorage.removeItem('ned-content:' + currentFile.replace(/\.html$/, '')); } catch (e) {}
        toast('השינויים נשמרו ופורסמו באתר');
      })
      .catch(function (err) {
        toast('השמירה נכשלה: ' + err.message, 'err');
        renderChanges();
      });
  });

  function checkOk(r) {
    if (r.ok) return r;
    return r.text().then(function (t) { throw new Error(t || ('HTTP ' + r.status)); });
  }

  window.addEventListener('beforeunload', function (e) {
    if (changes.size) { e.preventDefault(); e.returnValue = ''; }
  });

  /* ===================== הפעלה ===================== */

  loadSession();
  if (session && session.access_token) {
    refreshSession().then(openApp).catch(function () {
      clearSession();
      loginScreen.style.display = '';
    });
  }
})();
