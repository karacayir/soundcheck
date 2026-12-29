# /// script
# requires-python = "==3.12.*"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "soundfile==0.14.0", "soxr==1.1.0"]
# ///
"""Makes the band's instruments from free recordings: public/samples/*.mp3 and src/features/audio/samples.json.

    pipx run uv run scripts/samples/build.py            all of them
    pipx run uv run scripts/samples/build.py piano      only these

Only needed to change an instrument. The recordings are fetched once, at the versions named below, and
kept outside the project. Of each note it mixes the microphones, cuts the silence, measures loudness and
tuning, and puts all of an instrument into one file. That file begins with a tick, because every browser
adds a different bit of silence when it unpacks an MP3: the app looks for the tick and counts from there.
"""
import io
import json
import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf
import soxr
from scipy.signal import butter, lfilter, sosfilt

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path.home() / ".cache" / "soundcheck-samples"
SR = 44100
QUALITY = 0.2  # of the MP3s: 0 is best, 1 smallest
TICK, FIRST, GAP = 0.05, 0.2, 0.08  # seconds: the tick, the first sound, and the silence between two

SOURCES = {
    "studio": ("sfzinstruments/virtuosity_drums", "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc"),
    "rusty": ("sfzinstruments/karoryfer.big-rusty-drums", "f07ce00df34a46b6b08375be56fe116cf15782bc"),
    "electro": ("freepats/synthesizer-percussion", "39bbabce8e0e10aa259d5d94fca329f668733185"),
    "vcsl": ("sgossner/VCSL", "7f9e4b50cf48d03092cbcb8091c77bc67cd81409"),
    "bass": ("sfzinstruments/karoryfer.black-and-blue-basses", "6e7d674cdb41be7a54dbccb15472401ad01099b9"),
    "bass-yr": ("freepats/electric-bass-YR", "8dcb7ea9116f417273ef8c030d15e7b3aa654301"),
    "bass-synth": ("freepats/lately-bass", "e27530dec05161ec3b661e86f4feb2065e0675aa"),
    "clean": ("freepats/electric-guitar-FSBS-clean", "192cf0d9bf2c4ba6ead8e3524ba3f78818e4fe91"),
    "crunch": ("freepats/electric-guitar-FSBS-dist1", "bbae17f0ad16f5edd7ec22178d181f3e3f6696fa"),
    "heavy": ("freepats/electric-guitar-FSBS-dist2", "21261b8bcb02d1cbf52dc02f1b1636df52d4a947"),
    "stac": ("sfzinstruments/karoryfer.black-and-green-guitars", "b3b3249d37dc977a1a297bd2dc053e6d9b6b805c"),
    "acoustic": ("sfzinstruments/karoryfer.shinyguitar", "57243cca85277dbcc120ce17c6178032f93c80f3"),
    "rhodes": ("sfzinstruments/jlearman.jRhodes3c", "a61459a0cbf9c8f20d269b68693c656ff352de78"),
    "wurli": ("sfzinstruments/GregSullivan.E-Pianos", "8c3e581acda3594b553948ff0222d4f84a698376"),
    "strings": ("freepats/synth-strings-1", "c0ecbfd69cc242703c6342fcb3a7ffe8cd493ec7"),
}

# --------------------------------------------------------------------- drums --

# How loud each piece is next to the others, in dB: what a mixing desk would be set to.
LEVELS = {"kick": 0, "snare": 0, "rim": -5, "clap": -4, "ghost": -2, "hat": -12, "pedal": -14, "open": -11, "ride": -11, "bell": -9,
          "crash": -7, "high": -3, "mid": -3, "low": -2, "shaker": -15, "tambourine": -13, "conga": -7, "tumba": -6, "claves": -11, "cowbell": -10}


def studio(piece, names, mics):
    return [[("studio", f"Samples/{mic}/{piece}/{mic}_{name}.flac", gain) for mic, gain in mics.items()] for name in names]


def rusty(folder, names, mics):
    return [[("rusty", f"Samples/{folder}/{mic}/{name}.flac", gain) for mic, gain in mics.items()] for name in names]


def one(source, *paths):
    return [[(source, path, 1.0)] for path in paths]


KICK, SNARE, CYMBAL, TOM = {"kickmic": 1, "oh": 0.4}, {"snaremic": 1, "oh": 0.6, "room": 0.15}, {"oh": 1, "mid": 0.3}, {"mid": 1, "oh": 0.7}
R_KICK, R_SNARE, R_CLOSE = {"kick": 1, "oh": 0.5}, {"top": 1, "btm": 0.4, "oh": 0.7}, {"oh": 1, "cl": 0.4}
R_TOM = {"cl": 1, "oh": 0.6}
STRUCK = "Idiophones/Struck Idiophones"

# Per piece its layers, softest first: how hard it is meant to be, the takes, and how long it rings.
KITS = {
    "drums-studio": {
        "kick": [(0.6, studio("kick", ["kick_snon_vl3_rr1", "kick_snon_vl3_rr2"], KICK), 0.45), (1, studio("kick", ["kick_snon_vl4_rr1", "kick_snon_vl4_rr2", "kick_snon_vl4_rr3"], KICK), 0.5)],
        "snare": [(0.3, studio("snare", [f"snare_center_vl{n}" for n in (6, 7, 8, 9)], SNARE), 0.28), (0.7, studio("snare", [f"snare_center_vl{n}" for n in (22, 23, 24)], SNARE), 0.5), (1, studio("snare", [f"snare_center_vl{n}" for n in (31, 32, 33, 34)], SNARE), 0.6)],
        "rim": [(1, studio("snare", [f"snare_crossstick_vl{n}" for n in (12, 13, 14)], SNARE), 0.3)],
        "hat": [(0.5, studio("hh", [f"hh_closed_vl2_rr{n}" for n in (1, 2, 3, 4)], CYMBAL), 0.16), (1, studio("hh", [f"hh_closed_vl4_rr{n}" for n in (1, 2, 3, 4)], CYMBAL), 0.22)],
        "pedal": [(1, studio("hh", ["hh_pedal_vl3_rr1", "hh_pedal_vl3_rr2"], CYMBAL), 0.2)],
        "open": [(1, studio("hh", ["hh_open_vl2_rr1", "hh_open_vl2_rr2"], CYMBAL), 0.9)],
        "ride": [(0.6, studio("ride", ["ride_ride_vl2_rr1", "ride_ride_vl2_rr2", "ride_ride_vl2_rr3"], CYMBAL), 1.3), (1, studio("ride", ["ride_ride_vl3_rr1", "ride_ride_vl3_rr2"], CYMBAL), 1.5)],
        "crash": [(1, studio("crash", ["crash_crash_vl3_rr1", "crash_crash_vl3_rr2"], CYMBAL), 2.6)],
        "high": [(1, studio("htom", ["htom_center_vl12", "htom_center_vl13"], TOM), 0.8)],
        "low": [(1, studio("ltom", ["ltom_center_vl12", "ltom_center_vl13"], TOM), 1.0)],
    },
    "drums-rock": {
        "kick": [(0.6, rusty("kick_24/kick", ["k_vl8_rr1", "k_vl8_rr2"], R_KICK), 0.5), (1, rusty("kick_24/kick", ["k_vl13_rr1", "k_vl13_rr2", "k_vl13_rr3"], R_KICK), 0.6)],
        "snare": [(0.3, rusty("snare_14/center", [f"sn_center_vl3_rr{n}" for n in (1, 2, 3)], R_SNARE), 0.3), (0.7, rusty("snare_14/center", [f"sn_center_vl8_rr{n}" for n in (1, 2, 3)], R_SNARE), 0.6), (1, rusty("snare_14/primshot", [f"sn_prep_rims_vl6_rr{n}" for n in (1, 2, 3, 4)], R_SNARE), 0.7)],
        "rim": [(1, rusty("snare_14/sidestick", [f"sn_ss_vl4_rr{n}" for n in (1, 2, 3)], R_SNARE), 0.3)],
        "hat": [(0.5, rusty("hihat_14/tc", [f"ht_tc_vl4_rr{n}" for n in (1, 2, 3, 4)], R_CLOSE), 0.2), (1, rusty("hihat_14/tc", [f"ht_tc_vl7_rr{n}" for n in (1, 2, 3, 4)], R_CLOSE), 0.26)],
        "pedal": [(1, rusty("hihat_14/chik", ["ht_chik_vl4_rr1", "ht_chik_vl4_rr2"], R_CLOSE), 0.22)],
        "open": [(1, rusty("hihat_14/ho", [f"ht_ho_vl4_rr{n}" for n in (1, 2, 3)], R_CLOSE), 0.9)],
        "ride": [(1, rusty("ride_22/rd", ["rd_vl7_rr1", "rd_vl7_rr2", "rd_vl7_rr3"], R_CLOSE), 1.5)],
        "bell": [(1, rusty("ride_22/bl", ["rd_bl_vl3_rr1", "rd_bl_vl3_rr2"], R_CLOSE), 1.3)],
        "crash": [(1, rusty("crash_17/cr", ["cr_vl4_rr1", "cr_vl4_rr2"], R_CLOSE), 2.8)],
        "high": [(1, rusty("tom_14/center", ["t14_vl5_rr1", "t14_vl5_rr2"], R_TOM), 0.9)],
        "mid": [(1, rusty("tom_15/center", ["t15_vl6_rr1", "t15_vl6_rr2"], R_TOM), 0.9)],
        "low": [(1, rusty("tom_18/center", ["t18_vl7_rr1", "t18_vl7_rr2"], R_TOM), 1.1)],
    },
    "drums-electro": {
        "kick": [(1, one("electro", "samples/Kick06.flac"), 0.5)],
        "snare": [(1, one("electro", "samples/Snare14.flac"), 0.4)],
        "rim": [(1, one("electro", "samples/Claves01.flac"), 0.2)],
        "clap": [(1, one("electro", "samples/Clap01.flac"), 0.5)],
        "hat": [(0.5, one("electro", "samples/ClosedHiHat01-01.flac"), 0.14), (1, one("electro", "samples/ClosedHiHat02-01.flac"), 0.16)],
        "open": [(1, one("electro", "samples/OpenHiHat02-01.flac"), 0.5)],
        "crash": [(1, one("electro", "samples/Cymbal02.flac"), 2.2)],
        "high": [(1, one("electro", "samples/HighTom02-01.flac"), 0.6)],
        "mid": [(1, one("electro", "samples/MidTom02-01.flac"), 0.6)],
        "low": [(1, one("electro", "samples/LowTom02-01.flac"), 0.7)],
    },
    "percussion": {
        "clap": [(1, one("vcsl", *[f"{STRUCK}/Claps/Clap_rr{n}.wav" for n in (1, 2, 3)]), 0.45)],
        "shaker": [(0.5, one("vcsl", *[f"{STRUCK}/Shaker, Small/Mid_ShakerHighFaster_Up_rr{n}.wav" for n in (1, 2)]), 0.16), (1, one("vcsl", *[f"{STRUCK}/Shaker, Small/Mid_ShakerHighFaster_Down_rr{n}.wav" for n in (1, 2)]), 0.18)],
        "tambourine": [(1, one("vcsl", f"{STRUCK}/Tambourine 1/Tamb1_Hit_v1_rr1_Mid.wav", f"{STRUCK}/Tambourine 1/Tamb1_Hit_v2_rr1_Mid.wav"), 0.35)],
        "conga": [(1, one("vcsl", *[f"Membranophones/Struck Membranophones/Conga/Conga_HitN_v3_rr{n}_Sum.wav" for n in (1, 2)]), 0.5)],
        "tumba": [(1, one("vcsl", *[f"Membranophones/Struck Membranophones/Conga/Tumba_HitN_v3_rr{n}_Sum.wav" for n in (1, 2)]), 0.6)],
        "claves": [(1, one("vcsl", f"{STRUCK}/Claves/Claves1_Hit_v3_rr1_Mid.wav"), 0.25)],
        "cowbell": [(1, one("vcsl", f"{STRUCK}/Cowbells/Cowbell1_Normal_v3_rr1_Mid.wav"), 0.4)],
        "click": [(1, one("vcsl", f"{STRUCK}/Woodblock/wood_click_ff.wav"), 0.12)],
    },
}

# -------------------------------------------------------------------- pitched --

NAMES = {"c": 0, "db": 1, "c#": 1, "d": 2, "eb": 3, "d#": 3, "e": 4, "f": 5, "gb": 6, "f#": 6, "g": 7, "ab": 8, "g#": 8, "a": 9, "bb": 10, "a#": 10, "b": 11}


def notes(source, pattern, names, seconds, c4=60, takes=("",)):
    """names: 'e2 g2 …' as the files call them. c4: which key the files mean by c4.
    takes: what stands for {take} in the pattern. The app plays them in turn, or a fast bass sounds like a machine."""
    out = []
    for name in names.split():
        pitch, octave = re.fullmatch(r"([a-g][#b]?)(-?\d)", name.lower()).groups()
        key = c4 + (int(octave) - 4) * 12 + NAMES[pitch]
        out += [(key, [(source, pattern.format(name, take=take, string=STRINGS.get(name, "")), 1.0)], seconds) for take in takes]
    return out


# The files of the electric guitars also say which string was played.
STRINGS = {"E2": "s1", "A2": "s2", "C3": "s2", "E3": "s3", "G3": "s4", "B3": "s5", "E4": "s6", "G4": "s6", "B4": "s6", "D5": "s6"}


# Per instrument: the notes, and bits per second. The app plays the nearest one faster or slower.
PITCHED = {
    "bass-finger": notes("bass", "Samples/darkblack/reg/darkblack_{}_mf_{take}.wav", "e2 g2 bb2 db3 e3 g3 bb3 db4", 2.4, c4=48, takes=("rr1", "rr2", "rr3")),
    "bass-pick": [(k, [("bass-yr", f"samples/pick/{n}.flac", 1.0)], 2.2) for k, n in ((28, "E"), (31, "G"), (34, "A#"), (37, "C#"), (40, "E2"))],
    "bass-synth": notes("bass-synth", "samples/{}.wav", "C1 F#1 C2 F#2 C3", 1.4),
    "guitar-clean": notes("clean", "samples/bridge/{}_{string}_{take}.flac", "E2 A2 C3 E3 G3 B3 E4 G4 B4 D5", 2.4, takes=("01", "02")),
    "guitar-crunch": notes("crunch", "samples/bridge/{}_{string}_{take}.flac", "E2 A2 C3 E3 G3 B3 E4 G4 B4", 2.4, takes=("01", "02")),
    "guitar-heavy": notes("heavy", "samples/bridge/{}_{string}_{take}.flac", "E2 A2 C3 E3 G3 B3", 2.4, takes=("01", "02")),
    "guitar-muted": notes("stac", "Samples/green/stac/staccato_{}_{take}.wav", "e3 a3 db4 f4 a4 db5 f5", 0.22, c4=48, takes=("rr1", "rr2", "rr3")),
    "guitar-acoustic": notes("acoustic", "Samples/acoustic/{}_vl3_{take}_1.wav", "e2 a2 c3 eb3 gb3 a3 c4 eb4 gb4 a4 c5", 2.6, takes=("rr1", "rr2")),
    "piano": notes("vcsl", "Chordophones/Zithers/Grand Piano, Steinway B/Sus/JHPiano_Sus_Close_{}_vl3_rr1.wav", "C2 E2 G#2 C3 E3 G#3 C4 E4 G#4 C5 E5 G#5 C6", 3.2),
    "rhodes": [(k, [("rhodes", f"jRhodes3c-looped-flac-sfz/As_{k:03d}__{n}-mono.flac", 1.0)], 3.0) for k, n in ((40, "E2_365"), (45, "A2_367"), (50, "D3_369"), (55, "G3_371"), (59, "B3_373"), (62, "D4_375"), (65, "F4_377"), (71, "B4_449"), (76, "E5_451"), (81, "A5_453"))],
    "wurlitzer": notes("wurli", "Wurlitzer EP200/Samples/{}f.flac", "c2 f2 b2 e3 ab3 db4 ab4 db5 g5", 2.4),
    "strings": notes("strings", "samples/{}.flac", "C3 F#3 C4 F#4 C5 F#5", 3.2),
}

# ---------------------------------------------------------------------- sound --


def fetch(source, path):
    repo, version = SOURCES[source]
    kept = CACHE / source / path
    if not kept.exists():
        url = f"https://raw.githubusercontent.com/{repo}/{version}/{urllib.parse.quote(path)}"
        try:
            with urllib.request.urlopen(url, timeout=60) as answer:
                data = answer.read()
        except OSError as error:
            raise SystemExit(f"{source}: {path}: {error}") from error
        kept.parent.mkdir(parents=True, exist_ok=True)
        kept.write_bytes(data)
    return kept


def read(source, path):
    sound, rate = sf.read(fetch(source, path), always_2d=True, dtype="float64")
    return soxr.resample(sound.mean(1), rate, SR) if rate != SR else sound.mean(1)


def mixed(mics):
    """All microphones of one hit. One that is upside down next to the first would thin out the sound."""
    parts = [read(source, path) * gain for source, path, gain in mics]
    total = parts[0]
    for part in parts[1:]:
        n = min(len(total), len(part))
        low = butter(2, 400, fs=SR, output="sos")
        same = (sosfilt(low, total[:n]) * sosfilt(low, part[:n])).sum()
        total = total[:n] + part[:n] * (1 if same >= 0 else -1)
    return total


def cut(sound, seconds):
    """From just before the attack, and faded out at the end. Fingers on a string make a little noise first:
    only what belongs to the note counts, or it would come too late."""
    loud = np.abs(sound)
    start = max(0, int(np.argmax(loud > 0.12 * loud.max())) - int(0.0015 * SR))
    sound = sound[start : start + int(seconds * SR)].copy()
    fade = min(len(sound), int(min(0.4 * seconds, 0.35) * SR))
    sound[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    sound[:20] *= np.linspace(0, 1, 20)
    return sound


def heard(sound, window):
    """How loud it sounds: the loudest stretch, weighted the way ears do (ITU-R BS.1770), in dB."""
    y = lfilter([1.53090959, -2.65116903, 1.16916686], [1, -1.66363794, 0.71259543], sound)
    y = lfilter([1, -2, 1], [1, -1.98916967, 0.98919159], y)
    n = min(len(y), int(window * SR))
    power = np.convolve(y**2, np.ones(n) / n, "valid").max()
    return 10 * np.log10(power + 1e-12)


def tuning(sound, key):
    """Cents above the key it should be. The key is known, so only near it is searched."""
    piece = sound[int(0.08 * SR) : int(0.7 * SR)]
    piece = sosfilt(butter(2, [30, 2500], "band", fs=SR, output="sos"), piece - piece.mean())
    size = 1 << (2 * len(piece) - 1).bit_length()
    same = np.fft.irfft(np.abs(np.fft.rfft(piece, size)) ** 2)[: len(piece)] / np.arange(len(piece), 0, -1)
    period = SR / (440 * 2 ** ((key - 69) / 12))
    # Many periods on, a small error adds up and can be read off exactly.
    best = 0.0
    for periods in (1, 4, 12):
        cents = np.arange(-60, 60.5, 0.5) if periods == 1 else best + np.arange(-60, 60.5, 0.5) / periods
        lags = periods * period * 2 ** (-cents / 1200)
        if lags.max() >= len(same) - 1:
            break
        best = float(cents[np.interp(lags, np.arange(len(same)), same).argmax()])
    octave = max((same[int(period * f)] for f in (0.5, 1 / 3) if period * f > 8), default=0) / same[int(round(period))]
    return best, octave


def pack(name, sounds, quality):
    """One file with a tick in front. Gives the start and length of every sound, in seconds after the tick."""
    parts, places, at = [np.zeros(int(FIRST * SR))], [], int(FIRST * SR)
    parts[0][int(TICK * SR)] = 0.9
    for sound in sounds:
        gap = np.zeros(int(GAP * SR))
        places.append((round(at / SR - TICK, 4), round(len(sound) / SR, 3)))
        parts += [sound, gap]
        at += len(sound) + len(gap)
    whole = np.concatenate(parts)
    file = ROOT / "public" / "samples" / f"{name}.mp3"
    sf.write(file, whole, SR, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="VARIABLE", compression_level=quality)
    return places, file.stat().st_size, len(whole) / SR


def drums(name):
    sounds, where = [], []
    for piece, layers in KITS[name].items():
        for hard, takes, seconds in layers:
            for mics in takes:
                sound = cut(mixed(mics), seconds)
                sound *= 0.89 / np.abs(sound).max()
                sounds.append(sound)
                where.append((piece, hard, LEVELS.get(piece, 0) - heard(sound, 0.05) - 12))
    places, size, length = pack(name, sounds, QUALITY)
    out = {}
    for (piece, hard, gain), place in zip(where, places):
        out.setdefault(piece, []).append([hard, *place, round(10 ** (gain / 20), 3)])
    print(f"{name:16} {len(sounds):3} hits, {length:5.1f} s, {size / 1024:5.0f} KB")
    return out


def pitched(name):
    sounds, where = [], []
    for key, mics, seconds in PITCHED[name]:
        sound = cut(mixed(mics), seconds)
        cents, octave = tuning(sound, key)
        sound *= 0.89 / np.abs(sound).max()
        if abs(cents) > 45 or octave > 1.15:
            print(f"  ! {name} {key}: {cents:+.0f} cents, octave {octave:.2f}: is this the right key?")
        sounds.append(sound)
        where.append((key, round(cents), -18 - heard(sound, 0.3)))
    places, size, length = pack(name, sounds, QUALITY)
    print(f"{name:16} {len(sounds):3} notes, {length:5.1f} s, {size / 1024:5.0f} KB, tuning {min(w[1] for w in where):+d} to {max(w[1] for w in where):+d} cents")
    return [[key, cents, *place, round(10 ** (gain / 20), 3)] for (key, cents, gain), place in zip(where, places)]


def organ():
    """Drawbars are nothing but sine waves, so this one is made here: 888000000 with a little of the third."""
    sounds, where = [], []
    for key in range(48, 85, 6):
        f = 440 * 2 ** ((key - 69) / 12)
        t = np.arange(int(3.2 * SR)) / SR
        turn = 0.0016 * np.sin(2 * np.pi * 6.3 * t) / (2 * np.pi * 6.3)  # the turning speaker
        sound = sum(a * np.sin(2 * np.pi * f * h * (t + turn) + h) for h, a in ((0.5, 0.7), (1.5, 0.45), (1, 1), (2, 0.5), (3, 0.22), (4, 0.12)) if f * h < 9000)
        sound = np.tanh(0.5 * sound * (1 + 0.12 * np.sin(2 * np.pi * 6.3 * t)))
        sound[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))
        sound[-int(0.3 * SR) :] *= np.linspace(1, 0, int(0.3 * SR))
        sound *= 0.8 / np.abs(sound).max()
        sounds.append(sound)
        where.append((key, 0, -18 - heard(sound, 0.3)))
    places, size, length = pack("organ", sounds, QUALITY)
    print(f"{'organ':16} {len(sounds):3} notes, {length:5.1f} s, {size / 1024:5.0f} KB")
    return [[key, cents, *place, round(10 ** (gain / 20), 3)] for (key, cents, gain), place in zip(where, places)]


def main():
    wanted = sys.argv[1:] or [*KITS, *PITCHED, "organ"]
    (ROOT / "public" / "samples").mkdir(parents=True, exist_ok=True)
    needed = [(s, p) for n in wanted if n in KITS for layers in KITS[n].values() for _, takes, _ in layers for mics in takes for s, p, _ in mics]
    needed += [(s, p) for n in wanted if n in PITCHED for _, mics, _ in PITCHED[n] for s, p, _ in mics]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda need: fetch(*need), needed))
    index = ROOT / "src" / "features" / "audio" / "samples.json"
    known = json.loads(index.read_text()) if index.exists() else {"drums": {}, "pitched": {}}
    for name in wanted:
        if name in KITS:
            known["drums"][name] = drums(name)
        else:
            known["pitched"][name] = organ() if name == "organ" else pitched(name)
    index.write_text(json.dumps(known, separators=(",", ":")).replace('"drums-', '\n"drums-').replace('],"', '],\n"') + "\n")


main()
