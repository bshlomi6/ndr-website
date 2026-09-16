#!/usr/bin/env python3
"""
קובע את סיסמת הכניסה לאתר.

    python3 editor/set-password.py "הסיסמה החדשה"

הסקריפט מחשב SHA-256 וכותב אותו אל assets/js/gate.js.
הסיסמה עצמה לא נשמרת בשום מקום בקוד.

חשוב לדעת: השער הוא חסימה בצד הלקוח בלבד. הוא מונע צפייה
מגולש מזדמן, אך התוכן עצמו נשלח לדפדפן וניתן לחילוץ על ידי
מי שמסתכל בקוד המקור. אל תשתמשו בו כדי להגן על מידע רגיש.
"""

import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
GATE = ROOT / "assets" / "js" / "gate.js"


def main():
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print(__doc__)
        sys.exit(1)

    password = sys.argv[1].strip()
    digest = hashlib.sha256(password.encode("utf-8")).hexdigest()

    src = GATE.read_text(encoding="utf-8")
    new, n = re.subn(r"const HASH = '[0-9a-f]*';",
                     "const HASH = '%s';" % digest, src, count=1)
    if n != 1:
        print("לא נמצאה שורת ה-HASH בקובץ gate.js")
        sys.exit(1)

    GATE.write_text(new, encoding="utf-8")
    print("הסיסמה עודכנה.")
    print("  סיסמה: %s" % password)
    print("  SHA-256: %s" % digest)
    print("\nזכרו לדחוף כדי שהשינוי יחול על האתר החי:")
    print('  git add -A && git commit -m "עדכון סיסמה" && git push')


if __name__ == "__main__":
    main()
