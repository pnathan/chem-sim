# Prepare a pycalphad-readable copy of the MatCalc open steel database mc_fe_v2.060.tdb (ODbL 1.0 / DbCL 1.0, Povoden-Karadeniz, TU Wien; https://www.matcalc.at/index.php/databases/open-databases).
# The file is NOT stored in this repository. Comments are stripped, each statement is put on one line, MatCalc-specific commands are removed, and statements that still fail to parse are removed and logged.
import re, sys, warnings
warnings.filterwarnings('ignore')
from pycalphad import Database
src, dst = sys.argv[1], sys.argv[2]
raw = open(src, 'rb').read().decode('latin-1'); t = ''.join(ch if ord(ch) < 128 else ' ' for ch in raw)
t = '\n'.join(l.split('$')[0] for l in t.split('\n'))                       # strip comments (a '$' starts a comment to the end of the line)
stmts = [re.sub(r'\s+', ' ', s).strip() for s in t.split('!')]
keep = []
for s in stmts:
    if not s: continue
    if re.match(r'(REFERENCE_ELEMENT|ADD_COMPOSITION_SET|CREATE_NEW_PHASE|ATTACH_CONTRIBUTION)\b', s): continue      # MatCalc-specific commands
    if re.match(r'PARAMETER\s+HMVA\(', s): continue                                                                     # vacancy-formation parameters (MatCalc)
    s = re.sub(r'\s+REF:.*$', '', s)                                                                                    # reference tags
    s = re.sub(r';\s*(\d+\.\d+)\.\d+', r'; \1', s)                                                                      # malformed temperature limits
    keep.append(s + ' !')
removed = []
for attempt in range(600):
    text = '\n'.join(keep)
    try:
        db = Database(text); break
    except Exception as e:
        m = re.search(r'line:(\d+)', str(e)) or re.search(r'line (\d+)', str(e))
        if not m: print('unparseable error:', str(e)[:200]); sys.exit(1)
        ln = int(m.group(1))
        if not (1 <= ln <= len(keep)): print('line out of range', ln, str(e)[:200]); sys.exit(1)
        removed.append(keep.pop(ln - 1)[:120])
else:
    print('gave up after 600 repairs'); sys.exit(1)
open(dst, 'w').write(text)
print(f'loaded: {len(db.elements)} elements, {len(db.phases)} phases; removed {len(removed)} malformed statements')
for r in removed: print('  removed:', r)
