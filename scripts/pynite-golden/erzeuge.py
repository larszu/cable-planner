#!/usr/bin/env python3
"""Erzeugt tests/fixtures/stabwerk-golden.json: Referenzwerte aus PyNite (offline).

Aufruf (einmalig, Ergebnis wird eingecheckt; CI braucht kein Python):
  python3 -m venv .venv-pynite && .venv-pynite/bin/pip install PyNiteFEA
  .venv-pynite/bin/python scripts/pynite-golden/erzeuge.py

Die Faelle sind ebene Modelle in der x-z-Ebene (z oben). Abbildung auf PyNite:
x -> X, z -> Y (oben), Biegung um y -> Iz; Stab-Normalkraft aus den Reaktionen.
Gegenprobe, keine Freigabe: Ergebnisse sind Richtwerte.
"""
import json
import pathlib
from importlib.metadata import version
from Pynite import FEModel3D

E = 70e9
FEST_ALLES = [True] * 6


def stab(i, a, b, **kw):
    d = dict(id=i, von=a, nach=b, e=E, a=1e-3, iy=1e-5, iz=1e-5)
    d.update(kw)
    return d


def kette(i, a, b):
    return dict(id=i, von=a, nach=b, e=2e11, a=3e-5, iy=1e-12, iz=1e-12, nurZug=True)


EBENE = [False, True, False, True, False, True]
FALLS = []

# 1 Einfeldtraeger, Mittellast
FALLS.append(dict(name='einfeldtraeger', modell=dict(
    knoten=[dict(id='a', x=0, y=0, z=0, fest=[True, True, True, True, False, True]),
            dict(id='m', x=2, y=0, z=0, fest=EBENE),
            dict(id='b', x=4, y=0, z=0, fest=[False, True, True, True, False, True])],
    staebe=[stab('1', 'a', 'm'), stab('2', 'm', 'b')],
    lasten=[dict(knoten='m', fz=-1000)])))

# 2 Durchlauftraeger auf drei Auflagern, mehrere Lasten, ungleiche Felder
FALLS.append(dict(name='durchlauf-3-auflager', modell=dict(
    knoten=[dict(id='a', x=0, y=0, z=0, fest=[True, True, True, True, False, True]),
            dict(id='p', x=1.5, y=0, z=0, fest=EBENE),
            dict(id='b', x=4, y=0, z=0, fest=[False, True, True, True, False, True]),
            dict(id='q', x=6, y=0, z=0, fest=EBENE),
            dict(id='c', x=9, y=0, z=0, fest=[False, True, True, True, False, True])],
    staebe=[stab('1', 'a', 'p'), stab('2', 'p', 'b'), stab('3', 'b', 'q'), stab('4', 'q', 'c')],
    lasten=[dict(knoten='p', fz=-2500), dict(knoten='q', fz=-1800), dict(knoten='b', fz=-400)])))

# 3 Traverse an drei Ketten
def an_ketten(lasten, name, xs=(0, 4, 8), h=6.0):
    kn = []
    st = []
    for i, x in enumerate(xs):
        kn.append(dict(id=f't{i}', x=x, y=0, z=0, fest=[i == 0, True, False, True, False, True]))
        kn.append(dict(id=f'd{i}', x=x, y=0, z=h, fest=FEST_ALLES))
        st.append(kette(f'k{i}', f't{i}', f'd{i}'))
    for i in range(len(xs) - 1):
        st.append(stab(f's{i}', f't{i}', f't{i+1}', iy=3e-5, iz=3e-5))
    FALLS.append(dict(name=name, modell=dict(knoten=kn, staebe=st, lasten=lasten)))

an_ketten([dict(knoten='t1', fz=-6000)], 'drei-ketten-mittellast')
# Last weit ausserhalb: linke Kette wuerde Druck bekommen und faellt aus (Hoist slack)
an_ketten([dict(knoten='t2', fz=-9000), dict(knoten='t0', fz=-100)], 'drei-ketten-kette-faellt-aus', xs=(0, 1, 6))


def pynite(modell):
    m = FEModel3D()
    m.add_material('M', E, E / 2.6, 0.3, 2700)
    m.add_material('K', 2e11, 2e11 / 2.6, 0.3, 7800)
    for k in modell['knoten']:
        m.add_node(k['id'], k['x'], k['z'], -k['y'])
    for k in modell['knoten']:
        f = k.get('fest')
        if f:
            ux, uy, uz, rx, ry, rz = f
            # DX=x, DY=z (oben), DZ=-y fest (eben), RX/RY fest, RZ=Biegung um y
            m.def_support(k['id'], ux, uz, True, True, True, ry)
    for s in modell['staebe']:
        zug = bool(s.get('nurZug'))
        m.add_section(s['id'], s['a'], s['iy'], s['iy'], 1e-9 if zug else s['iy'] * 2)
        m.add_member(s['id'], s['von'], s['nach'], 'K' if zug else 'M', s['id'], tension_only=zug)
    for l in modell['lasten']:
        if l.get('fz'):
            m.add_node_load(l['knoten'], 'FY', l['fz'])
    m.analyze(check_statics=False)
    res = dict(reaktionFz={}, uz={})
    for k in modell['knoten']:
        n = m.nodes[k['id']]
        if k.get('fest') and k['fest'][2]:
            res['reaktionFz'][k['id']] = n.RxnFY['Combo 1']
        res['uz'][k['id']] = n.DY['Combo 1']
    return res


def main():
    aus = dict(werkzeug='PyNiteFEA ' + version('PyNiteFEA'), hinweis='Gegenprobe, Richtwert, keine Freigabe', faelle=[])
    for f in FALLS:
        aus['faelle'].append(dict(name=f['name'], modell=f['modell'], pynite=pynite(f['modell'])))
    ziel = pathlib.Path(__file__).resolve().parents[2] / 'tests' / 'fixtures' / 'stabwerk-golden.json'
    ziel.write_text(json.dumps(aus, indent=1) + '\n')
    print('geschrieben', ziel)


if __name__ == '__main__':
    main()
