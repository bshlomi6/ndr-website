/* =========================================================
   שער סיסמה לאתר בהרצה (pre-launch)

   שימו לב למגבלה: זו חסימה בצד הלקוח בלבד. היא מונעת צפייה
   מגולש מזדמן, אך מי שיודע להסתכל בקוד המקור של הדף יוכל
   לעקוף אותה. אל תסמכו עליה כדי להגן על מידע רגיש.

   הסקריפט נטען באופן סינכרוני ב-<head> כדי להסתיר את התוכן
   עוד לפני הציור הראשון, אחרת הדף מהבהב לרגע לפני החסימה.
========================================================= */
(() => {
  'use strict';

  // גיבוב SHA-256 של הסיסמה. לשינוי הסיסמה: ראו editor/set-password.py
  const HASH = 'd2fd472cddfb2d0eed0ab8179af6a65adb23ec3c71c129a847ea03f8506654a3';
  const KEY = 'ndr-gate-ok';

  // בעבודה מקומית אין טעם לחסום — זה רק היה מפריע לעורך
  const isLocal = ['localhost', '127.0.0.1', '::1', ''].includes(location.hostname);
  if (isLocal) return;

  // מי שכבר הזין סיסמה בלשונית הזו לא יתבקש שוב
  try { if (sessionStorage.getItem(KEY) === '1') return; } catch (e) { /* פרטיות חסומה */ }

  document.documentElement.classList.add('ndr-locked');

  const style = document.createElement('style');
  style.textContent = `
    html.ndr-locked body > *:not(#ndrGate){ display:none !important; }
    html.ndr-locked{ background:#041b33; }
    #ndrGate{
      position:fixed; inset:0; z-index:2147483647;
      display:flex; align-items:center; justify-content:center; padding:24px;
      background:linear-gradient(165deg,#041b33 0%,#003469 60%,#004890 100%);
      font-family:'Heebo',-apple-system,BlinkMacSystemFont,sans-serif;
      direction:rtl;
    }
    #ndrGate .g-card{
      width:100%; max-width:390px; text-align:center;
      background:rgba(255,255,255,.06);
      border:1px solid rgba(255,255,255,.14);
      border-radius:28px; padding:44px 34px;
      backdrop-filter:blur(14px);
      box-shadow:0 30px 60px -12px rgba(0,0,0,.45);
    }
    #ndrGate img{ width:170px; margin:0 auto 26px; filter:brightness(0) invert(1); }
    #ndrGate h1{ color:#fff; font-size:1.25rem; font-weight:800; margin:0 0 8px; }
    #ndrGate p{ color:rgba(255,255,255,.6); font-size:.88rem; margin:0 0 26px; }
    #ndrGate input{
      width:100%; padding:15px 18px; border-radius:100px;
      border:1.5px solid rgba(255,255,255,.2); background:rgba(255,255,255,.08);
      color:#fff; font-size:1rem; text-align:center; margin-bottom:14px;
      font-family:inherit;
    }
    #ndrGate input:focus{ outline:none; border-color:#52c9f0; background:rgba(255,255,255,.14); }
    #ndrGate input::placeholder{ color:rgba(255,255,255,.4); }
    #ndrGate button{
      width:100%; padding:15px; border:none; border-radius:100px; cursor:pointer;
      background:linear-gradient(135deg,#52c9f0,#004890); color:#fff;
      font-size:1rem; font-weight:700; font-family:inherit;
      transition:transform .3s cubic-bezier(.16,.84,.36,1), box-shadow .3s;
      box-shadow:0 14px 30px -8px rgba(0,72,144,.6);
    }
    #ndrGate button:hover{ transform:translateY(-2px); }
    #ndrGate .g-err{
      color:#ff9d9d; font-size:.82rem; font-weight:600;
      min-height:20px; margin:14px 0 0;
    }
    #ndrGate .g-shake{ animation:gShake .4s; }
    @keyframes gShake{
      0%,100%{ transform:translateX(0); }
      25%{ transform:translateX(-9px); }
      75%{ transform:translateX(9px); }
    }
  `;
  document.head.appendChild(style);

  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function build() {
    const gate = document.createElement('div');
    gate.id = 'ndrGate';
    gate.innerHTML = `
      <div class="g-card">
        <img src="assets/images/logo.svg" alt="נ.ד.ר עבודות צנרת">
        <h1>האתר בהרצה</h1>
        <p>הזינו את הסיסמה שקיבלתם כדי לצפות</p>
        <input type="password" id="ndrPass" placeholder="סיסמה" autocomplete="current-password">
        <button type="button" id="ndrGo">כניסה</button>
        <p class="g-err" id="ndrErr"></p>
      </div>`;
    document.body.appendChild(gate);

    const input = gate.querySelector('#ndrPass');
    const err = gate.querySelector('#ndrErr');
    const card = gate.querySelector('.g-card');
    input.focus();

    async function submit() {
      const hash = await sha256(input.value.trim());
      if (hash === HASH) {
        try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ }
        document.documentElement.classList.remove('ndr-locked');
        gate.remove();
        style.remove();
        return;
      }
      err.textContent = 'סיסמה שגויה, נסו שוב';
      card.classList.remove('g-shake');
      void card.offsetWidth;                 // מאלץ הפעלה מחדש של האנימציה
      card.classList.add('g-shake');
      input.select();
    }

    gate.querySelector('#ndrGo').addEventListener('click', submit);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', build, { once: true });
  } else {
    build();
  }
})();
