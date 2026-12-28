/* =========================================================
   ned-content.js - שכבת התוכן של האתר
   ---------------------------------------------------------
   ה-HTML הסטטי נשאר מקור האמת וברירת המחדל. הקובץ הזה רק
   מחיל עליו את מה שהלקוח שינה בממשק הניהול.
   אם Supabase לא זמין - האתר פשוט מציג את הטקסט המקורי.

   הקובץ משרת גם את ממשק הניהול: הוא זה שמחשב את המפתחות
   ומסמן אותם על האלמנטים, כך שהעורך והאתר מדברים באותה שפה.
========================================================= */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://msphqhefocdyksszyklx.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_5gCTkqKW-qF2w3hqDz7FuQ_u60toUT8';

  var PAGE = (location.pathname.split('/').pop() || 'index.html')
    .replace(/\.html$/, '') || 'index';

  var CACHE_KEY = 'ned-content:' + PAGE;

  /* ---------- אילו אלמנטים ניתנים לעריכה ---------- */

  // תגיות שנחשבות "טקסט של תוכן". div במכוון לא ברשימה: הוא כמעט תמיד מיכל.
  var TEXT_TAGS = {
    H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, P: 1, LI: 1, A: 1,
    SPAN: 1, STRONG: 1, EM: 1, SMALL: 1, BLOCKQUOTE: 1, FIGCAPTION: 1,
    BUTTON: 1, TD: 1, TH: 1, LABEL: 1, DT: 1, DD: 1
  };

  // תגיות שמותר להן לשבת בתוך אלמנט נערך בלי להפוך אותו למיכל
  var INLINE = {
    A: 1, B: 1, I: 1, EM: 1, STRONG: 1, SPAN: 1, BR: 1, SMALL: 1, U: 1,
    MARK: 1, SUP: 1, SUB: 1, CODE: 1, TIME: 1, SVG: 1, USE: 1, PATH: 1
  };

  // אזורים שלא נוגעים בהם: מסך הסיסמה, הפרילודר, והעורך עצמו
  var SKIP_CLOSEST = '#ndrGate, #preloader, #scrollProgress, [data-ned-skip], .ned-admin-ui';

  function isSkipped(el) {
    return !!(el.closest && el.closest(SKIP_CLOSEST));
  }

  // הטקסט שהאלמנט "מחזיק בעצמו" - בלי טקסט של אלמנטים מקוננים
  function ownText(el) {
    var out = '';
    for (var i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === 3) out += el.childNodes[i].nodeValue;
    }
    return out;
  }

  function normalize(s) {
    return s.replace(/\s+/g, ' ').trim();
  }

  function allChildrenInline(el) {
    for (var i = 0; i < el.children.length; i++) {
      if (!INLINE[el.children[i].tagName.toUpperCase()]) return false;
    }
    return true;
  }

  function isEditableText(el) {
    if (!TEXT_TAGS[el.tagName]) return false;
    if (!normalize(ownText(el))) return false;
    return allChildrenInline(el);
  }

  /* ---------- חישוב המפתח ---------- */

  // המפתח נגזר מהתוכן המקורי ולא ממיקום ב-DOM. המשמעות: אפשר להזיז
  // ולסדר מחדש אלמנטים בלי לאבד עריכות. אם אני משנה את הטקסט המקורי
  // בקוד, המפתח משתנה והעריכה הישנה נושרת - וזו ההתנהגות הרצויה.
  function hash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) {
      h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
  }

  function sectionOf(el) {
    var s = el.closest('section[id], header[id], footer[id], nav[id], [data-ned-section]');
    if (!s) return 'page';
    return s.getAttribute('data-ned-section') || s.id || 'page';
  }

  function srcIdentity(img) {
    var raw = img.getAttribute('src') || '';
    return raw.split('?')[0].split('/').pop();
  }

  /* ---------- סימון המפתחות על ה-DOM ---------- */

  var seen = {};
  // שומר את רווחי ההתחלה/סוף של טקסט מקורי, כדי שהחלפה לא תדביק מילים
  var padding = new WeakMap();
  // הערך שמופיע ב-HTML הסטטי, לפני שהוחלה עליו עריכה. ממשק הניהול
  // משתמש בזה כדי לדעת מתי ערך חזר למקור ואפשר למחוק אותו מהמסד.
  var pristine = new WeakMap();

  function uniq(base) {
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] > 1 ? base + '~' + seen[base] : base;
  }

  function stampText(el) {
    if (el.hasAttribute('data-ned')) return;
    var raw = ownText(el);
    var text = normalize(raw);
    var key = uniq(PAGE + '|' + sectionOf(el) + '|' + el.tagName.toLowerCase() + '|' + hash(text));
    el.setAttribute('data-ned', key);
    padding.set(el, {
      pre: (raw.match(/^\s*/) || [''])[0],
      post: (raw.match(/\s*$/) || [''])[0]
    });
    pristine.set(el, { text: text, html: el.innerHTML });
  }

  function stampImage(el) {
    if (el.hasAttribute('data-ned-img')) return;
    var key = uniq(PAGE + '|' + sectionOf(el) + '|img|' + hash(srcIdentity(el)));
    el.setAttribute('data-ned-img', key);
    pristine.set(el, { src: el.getAttribute('src') || '' });
  }

  // סריקה מלמעלה למטה: ברגע שאלמנט נמצא נערך, לא יורדים לילדים שלו
  function stampTree(root) {
    if (root.nodeType !== 1) return;

    if (root.tagName === 'IMG') {
      // img בלי src הוא משטח תצוגה שה-JS ממלא (המודאל, הלייטבוקס)
      // ולא תמונת תוכן. עריכה שלו הייתה שוברת את הצגת הפרויקטים.
      if (!isSkipped(root) && (root.getAttribute('src') || '').trim()) stampImage(root);
      return;
    }
    if (root.tagName !== 'BODY' && !isSkipped(root) && isEditableText(root)) {
      stampText(root);
      return;
    }
    for (var i = 0; i < root.children.length; i++) stampTree(root.children[i]);
  }

  /* ---------- החלת התוכן ---------- */

  function setOwnText(el, value) {
    var nodes = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === 3) nodes.push(el.childNodes[i]);
    }
    var pad = padding.get(el) || { pre: '', post: '' };
    if (!nodes.length) {
      el.appendChild(document.createTextNode(pad.pre + value + pad.post));
      return;
    }
    nodes[0].nodeValue = pad.pre + value + pad.post;
    for (var j = 1; j < nodes.length; j++) nodes[j].nodeValue = '';
  }

  // התוכן האחרון שהוחל, כדי שאלמנטים שנוספים דינמית יקבלו אותו גם הם
  var latestRows = null;

  function apply(rows) {
    if (rows) latestRows = rows;
    if (!rows || !rows.length) return;
    var byKey = {};
    for (var i = 0; i < rows.length; i++) byKey[rows[i].key] = rows[i];

    var texts = document.querySelectorAll('[data-ned]');
    for (var t = 0; t < texts.length; t++) {
      var row = byKey[texts[t].getAttribute('data-ned')];
      if (row && row.kind === 'text') setOwnText(texts[t], row.value);
    }

    var imgs = document.querySelectorAll('[data-ned-img]');
    for (var m = 0; m < imgs.length; m++) {
      var r = byKey[imgs[m].getAttribute('data-ned-img')];
      if (r && r.kind === 'image' && r.value) {
        imgs[m].src = r.value;
        imgs[m].removeAttribute('srcset');
      }
    }
  }

  /* ---------- טעינה ---------- */

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); }
    catch (e) { return null; }
  }

  function writeCache(rows) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(rows)); } catch (e) {}
  }

  function fetchRows() {
    var url = SUPABASE_URL + '/rest/v1/site_content' +
      '?select=key,value,kind' +
      '&key=like.' + encodeURIComponent(PAGE + '|') + '%25';
    return fetch(url, {
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function start() {
    stampTree(document.body);

    // קודם מהמטמון, כדי שלא תהיה הבהוב של הטקסט הישן בביקור חוזר
    apply(readCache());

    fetchRows().then(function (rows) {
      writeCache(rows);
      apply(rows);
      document.dispatchEvent(new CustomEvent('ned:content-loaded', { detail: rows }));
    }).catch(function () {
      // אין רשת או ש-Supabase למטה: האתר ממשיך עם התוכן המקורי
      document.dispatchEvent(new CustomEvent('ned:content-loaded', { detail: null }));
    });

    // תוכן שנוצר דינמית (למשל גלריית הפרויקטים במודאל) מסומן גם הוא
    new MutationObserver(function (muts) {
      var added = false;
      for (var i = 0; i < muts.length; i++) {
        for (var j = 0; j < muts[i].addedNodes.length; j++) {
          if (muts[i].addedNodes[j].nodeType === 1) {
            stampTree(muts[i].addedNodes[j]);
            added = true;
          }
        }
      }
      if (added) apply(latestRows);
    }).observe(document.body, { childList: true, subtree: true });
  }

  // נחשף לממשק הניהול
  window.NED = {
    PAGE: PAGE,
    SUPABASE_URL: SUPABASE_URL,
    SUPABASE_KEY: SUPABASE_KEY,
    ownText: ownText,
    normalize: normalize,
    setOwnText: setOwnText,
    apply: apply,
    pristineOf: function (el) { return pristine.get(el) || null; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
