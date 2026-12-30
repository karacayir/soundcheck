#!/usr/bin/env python3
"""Writes src/features/people/places.txt: every city that somebody can live in.

    scripts/places/build.py

From GeoNames (https://www.geonames.org), CC BY 4.0. One line for each city, the
largest first, so that the first one that fits is the one that is most likely
meant:

    name <tab> country <tab> other names, by | <tab> region, if the name is not enough

A city is as exact as a place gets here. Whoever lives in Kadıköy or in Islington
lives in Istanbul or in London, so those are only other names of the city.
"""
import io
import math
import re
import unicodedata
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

SOURCE = 'https://download.geonames.org/export/dump/'
OUT = Path(__file__).parents[2] / 'src/features/people/places.txt'
# Parts of a city, and places where nobody lives any more.
PARTS = {'PPLX'}
GONE = {'PPLQ', 'PPLH', 'PPLW', 'PPLCH'}
# How many people live on a square kilometre of a large city, to tell how far it goes.
CROWD = 5000
SMALLEST = 8000
# What people call it.
CALLED = {('New York City', 'US'): 'New York'}
# Parts of a city that GeoNames does not count people in, where a good many of us live.
ALSO = {
    ('Istanbul', 'TR'): 'Kadıköy|Beşiktaş|Beyoğlu|Moda|Taksim|Cihangir|Galata|Bakırköy|Yeşilköy|Sarıyer|Kartal|Pendik|Tuzla|Eyüpsultan|Levent|Etiler|Nişantaşı|Bebek|Ortaköy|Kağıthane|Gaziosmanpaşa|Avcılar|Çekmeköy|Şile|Silivri|Çatalca|Adalar|Bostancı|Göztepe|Suadiye',
    ('London', 'GB'): 'Hackney|Shoreditch|Dalston|Soho|Camden|Notting Hill|Bethnal Green|Whitechapel|Clapham|Lewisham|Greenwich|Lambeth|Southwark|Haringey|Newham|Tower Hamlets|Ealing|Barnet|Enfield|Hampstead|Kensington|Chelsea|Stratford|Deptford|New Cross',
    # And short ones, that are too short to be taken from the list.
    ('New York', 'US'): 'NYC',
    ('Los Angeles', 'US'): 'LA',
    ('San Francisco', 'US'): 'SF',
    ('Washington', 'US'): 'DC',
}
# Given by an occupier.
NOT = {'Litzmannstadt'}


def fetch(name):
    with urllib.request.urlopen(SOURCE + name) as answer:
        return answer.read()


def plain(text):
    """The same as `plain` in places.ts: no accents, no capitals."""
    text = text.replace('ı', 'i').replace('ø', 'o').replace('Ø', 'O').replace('ł', 'l').replace('Ł', 'L').replace('ß', 'ss')
    return ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c)).lower()


def latin(text):
    return all(ord(c) < 0x250 or 0x1E00 <= ord(c) < 0x1F00 for c in text)


def distance(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a['lat'], a['lon'], b['lat'], b['lon']))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def main():
    table = zipfile.ZipFile(io.BytesIO(fetch('cities5000.zip'))).read('cities5000.txt').decode()
    regions = dict(line.split('\t')[:2] for line in fetch('admin1CodesASCII.txt').decode().splitlines())
    places = []
    for line in table.splitlines():
        f = line.split('\t')
        if f[7] in GONE:
            continue
        places.append({
            'name': CALLED.get((f[1], f[8]), f[1]), 'others': [f[2], *f[3].split(',')], 'lat': float(f[4]), 'lon': float(f[5]), 'kind': f[7],
            'country': f[8], 'region': f[10], 'people': int(f[14] or 0), 'parts': [],
        })
    places.sort(key=lambda p: -p['people'])

    # What a larger city has grown around belongs to it. Only within a region, or
    # Jersey City would be a part of New York.
    cities = []
    large = defaultdict(list)
    for place in places:
        around = large[place['country'], place['region']]
        city = next((c for c in around
                     if place['people'] < c['people'] * 0.35
                     and distance(place, c) < math.sqrt(c['people'] / CROWD / math.pi)), None)
        if city:
            city['parts'].append(place['name'])
        elif place['kind'] not in PARTS and (place['people'] >= SMALLEST or place['kind'] == 'PPLC'):
            cities.append(place)
            if place['people'] >= 200_000:
                around.append(place)

    same = Counter((plain(c['name']), c['country']) for c in cities)
    lines = []
    for city in cities:
        own = plain(city['name'])
        known = set()
        others = []
        # Köln is found by "cologne". What only goes on like the name itself is found by that already.
        also = ALSO.get((city['name'], city['country']), '')
        for other in also.split('|') if also else []:
            known.add(plain(other))
            others.append(other)
        for other in [*city['parts'], *(city['others'] if city['people'] >= 150_000 else [])]:
            word = plain(other)
            if other in NOT or not latin(other) or not 3 <= len(word) <= 24 or word in known:
                continue
            # Names from other alphabets, written down by ear, begin small or are full of signs.
            if other not in city['parts'] and (word.startswith(own) or own.startswith(word) or len(word) > 14 or not re.fullmatch(r'[^\W\d_a-z][^\W\d_]+([ -][^\W\d_]+)*', other) or other.isupper()):
                continue
            known.add(word)
            others.append(other)
        ambiguous = same[plain(city['name']), city['country']] > 1
        region = regions.get(f"{city['country']}.{city['region']}", '') if ambiguous else ''
        lines.append('\t'.join([city['name'], city['country'], '|'.join(others), region]).rstrip('\t'))
    OUT.write_text('\n'.join(lines) + '\n')
    print(f'{len(lines)} cities, {OUT.stat().st_size // 1000} kB')


if __name__ == '__main__':
    main()
