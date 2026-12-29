# /// script
# requires-python = "==3.12.*"
# dependencies = ["numpy==2.5.5", "librosa==1.0.1", "av==19.1.0", "faster-whisper==1.2.1", "rapidfuzz==4.0.1"]
# ///
"""Listens to the previews of a song and measures how well a written chart and the words fit them.

Reads job.json in each folder given and writes measure.json next to it. It only measures; what the
numbers mean is decided in check.ts. Whatever takes long is kept in the folder, by the audio's hash.

It does not try to name chords out of nowhere, which no program does reliably. It asks how well the
chart that is written explains what is played, and what would explain it better.
"""
import os

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import hashlib
import json
import multiprocessing
import re
import sys
import unicodedata
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from pathlib import Path

import numpy as np

SR = 22050
ENV_FPS = SR / 256
CQT_FPS = SR / 512
MODEL = "large-v3-turbo"

# ------------------------------------------------------------------ chords --

NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
PITCH = {n: i for i, n in enumerate(NAMES)} | {
    "Db": 1, "D#": 3, "Gb": 6, "G#": 8, "A#": 10, "Cb": 11, "B#": 0, "Fb": 4, "E#": 5}
NOTES = {
    "": (0, 4, 7), "m": (0, 3, 7), "7": (0, 4, 7, 10), "m7": (0, 3, 7, 10), "maj7": (0, 4, 7, 11),
    "dim": (0, 3, 6), "dim7": (0, 3, 6, 9), "aug": (0, 4, 8), "sus2": (0, 2, 7), "sus4": (0, 5, 7), "6": (0, 4, 7, 9),
    "m6": (0, 3, 7, 9), "9": (0, 2, 4, 7, 10), "maj9": (0, 2, 4, 7, 11), "add9": (0, 2, 4, 7),
    "m#5": (0, 3, 8), "7sus4": (0, 5, 7, 10), "maj7#5": (0, 4, 8, 11), "m7b5": (0, 3, 6, 10), "5": (0, 7)}
SAME_AS = {"min": "m", "-": "m", "+": "aug", "#5": "aug", "sus": "sus4", "7sus": "7sus4", "M7": "maj7", "min7": "m7"}


def parse(symbol):
    """`F#m7/C#` as (root, quality, bass), or None for N.C."""
    match = re.match(r"^([A-G][#b]?)([^/]*)(?:/([A-G][#b]?))?$", symbol)
    if not match:
        return None
    quality = SAME_AS.get(match[2], match[2])
    if quality not in NOTES:
        quality = "m" if re.match(r"m(?!aj)", quality) else ""
    root = PITCH[match[1]]
    return root, quality, PITCH[match[3]] if match[3] else root


def template(root, quality, bass):
    """What a chord looks like in the twelve pitches: its notes and their overtones, then the bass."""
    high, low = np.zeros(12), np.zeros(12)
    for step in NOTES[quality]:
        for overtone, weight in ((0, 1.0), (7, 0.25), (4, 0.1)):
            high[(root + step + overtone) % 12] += weight * (1 if step in (0, 3, 4, 7) else 0.8)
    low[bass] += 1
    low[(bass + 7) % 12] += 0.25
    high, low = high - high.mean(), low - low.mean()
    return np.concatenate([high / np.linalg.norm(high), 0.6 * low / np.linalg.norm(low)])


VOCABULARY = [(root, quality) for root in range(12) for quality in ("", "m", "7", "m7", "maj7")]
TEMPLATES = np.stack([template(root, quality, root) for root, quality in VOCABULARY])
# A seventh has to earn its place over the plain triad.
PLAIN = np.array([0.03 if quality in ("", "m") else 0 for _, quality in VOCABULARY])


def in_key(key):
    parsed = parse(key or "")
    if not parsed:
        return np.zeros(len(VOCABULARY))
    steps = (0, 2, 3, 5, 7, 8, 10, 11) if parsed[1].startswith("m") and parsed[1] != "maj7" else (0, 2, 4, 5, 7, 9, 11)
    scale = {(parsed[0] + s) % 12 for s in steps}
    return np.array([0.04 if all((r + n) % 12 in scale for n in NOTES[q]) else 0 for r, q in VOCABULARY])


def name(sound, bonus):
    """The chord that fits best, and by how much it beats every other root."""
    scores = TEMPLATES @ sound + PLAIN + bonus
    order = np.argsort(scores)[::-1]
    root, quality = VOCABULARY[order[0]]
    rival = next(i for i in order if VOCABULARY[i][0] != root)
    return NAMES[root] + quality, float(scores[order[0]] - scores[rival])


# ------------------------------------------------------------------- audio --


def load(path, rate):
    import av

    with av.open(str(path)) as container:
        resampler = av.AudioResampler(format="flt", layout="mono", rate=rate)
        frames = [f for frame in container.decode(audio=0) for f in resampler.resample(frame)]
        frames += resampler.resample(None)
    return np.concatenate([f.to_ndarray().reshape(-1) for f in frames]).astype(np.float32)


def features(path, cache):
    """Loudness of every semitone, and where notes begin. The slow part, so it is kept."""
    if cache.exists():
        with np.load(cache) as kept:
            return kept["tones"], kept["onsets"]
    import librosa

    y = load(path, SR)
    harmonic, _ = librosa.decompose.hpss(librosa.stft(y, n_fft=2048, hop_length=512), margin=(1.5, 1))
    harmonic = librosa.istft(harmonic, hop_length=512, length=len(y))
    cqt = np.abs(librosa.cqt(harmonic, sr=SR, hop_length=512, fmin=librosa.note_to_hz("C1"), n_bins=252, bins_per_octave=36))
    tones = cqt.reshape(84, 3, -1).max(1).astype(np.float32)
    onsets = librosa.onset.onset_strength(y=y, sr=SR, hop_length=256, aggregate=np.median).astype(np.float32)
    np.savez_compressed(cache, tones=tones, onsets=onsets)
    return tones, onsets


def tempo(onsets, hints):
    """Beats per minute to about 0.1, from how regularly notes begin over up to 16 beats."""
    env = onsets - onsets.mean()
    spectrum = np.abs(np.fft.rfft(env, 2 * len(env))) ** 2
    similar = np.fft.irfft(spectrum)[: len(env)] / np.arange(len(env), 0, -1)
    near = [np.arange(h * 0.85, h * 1.15, 0.05) for h in hints] or [np.arange(60, 180, 0.05)]
    bpm = np.concatenate(near)
    lags = 60 * ENV_FPS / bpm[:, None] * np.arange(1, 17)
    inside = lags < len(similar) - 1
    strength = np.interp(lags, np.arange(len(similar)), similar) * inside
    score = strength.sum(1) / inside.sum(1)
    if not hints:  # nobody said anything: prefer what people tap along to
        score = score * np.exp(-0.5 * (np.log2(bpm / 110) / 0.5) ** 2)
    return float(bpm[score.argmax()])


def divides(onsets, bpm):
    """How regularly notes fall halfway between beats, and on thirds of a beat."""
    env = onsets - onsets.mean()
    spectrum = np.abs(np.fft.rfft(env, 2 * len(env))) ** 2
    similar = np.fft.irfft(spectrum)[: len(env)] / np.arange(len(env), 0, -1)
    lags = np.arange(8)[:, None] + [0.5, 1 / 3, 2 / 3]
    two, *three = np.interp(lags * 60 * ENV_FPS / bpm, np.arange(len(similar)), similar / similar[0]).mean(0)
    return {"2": round(float(two), 2), "3": round(float(np.mean(three)), 2)}


def beats(onsets, bpm):
    """When every beat falls, and the exact tempo. In half a minute nobody drifts far."""
    x = np.arange(len(onsets))
    best = (-np.inf, bpm, 0.0)
    for fine in np.arange(bpm - 0.5, bpm + 0.51, 0.05):
        step = 60 * ENV_FPS / fine
        for first in np.arange(0, step, 1.0):
            strength = np.interp(np.arange(first, len(onsets) - 1, step), x, onsets).mean()
            if strength > best[0]:
                best = (strength, fine, first)
    step = 60 * ENV_FPS / best[1]
    return np.arange(best[2], len(onsets), step) / ENV_FPS, float(best[1])


def per_beat(tones, times):
    """Twelve pitches and the bass for each beat, with noise that is equally loud everywhere removed."""
    edges = np.minimum((times * CQT_FPS).astype(int), tones.shape[1])
    keep = [(a, b) for a, b in zip(edges[:-1], edges[1:]) if b > a]
    loud = np.stack([tones[:, a:b].mean(1) for a, b in keep])
    floor = np.stack([np.convolve(np.pad(row, 9, mode="edge"), np.ones(19) / 19, "valid") for row in loud])
    loud = np.sqrt(np.maximum(loud - floor, 0))
    high = np.stack([loud[:, 24 + p : 76 : 12].sum(1) for p in range(12)], 1)
    low = np.stack([loud[:, 4 + (p - 4) % 12 : 28 : 12].sum(1) for p in range(12)], 1)

    def even(x):
        x = x - x.mean(1, keepdims=True)
        return x / (np.linalg.norm(x, axis=1, keepdims=True) + 1e-6)

    return np.concatenate([even(high), even(low)], 1)


def counts(tones, onsets, times, sound):
    """Three or four beats to the bar? The first beat is where chords change and the bass and drums land.
    For each count: how far its best "one" stands out, in standard deviations of the same beats shuffled,
    because a longer bar always finds a lucky "one"."""
    dice = np.random.default_rng(1)
    here = times[: len(sound)]
    change = np.concatenate([[0], np.linalg.norm(np.diff(sound, axis=0), axis=1)])
    accent = np.interp(here * ENV_FPS, np.arange(len(onsets)), onsets)
    low = tones[4:24].sum(0)
    rise = np.maximum(0, np.diff(np.concatenate([[low[0]], low])))
    bass = np.array([rise[int(t * CQT_FPS) : int(t * CQT_FPS) + 6].sum() for t in here])

    def stands_out(x, n):
        x = (x - x.mean()) / (x.std() + 1e-9)
        return max(x[first::n].mean() for first in range(n)) * np.sqrt(len(x) / n)

    out = {}
    for n in (3, 4):
        total = 0
        for x, weight in ((change, 1), (accent, 0.5), (bass, 0.5)):
            chance = [stands_out(dice.permutation(x), n) for _ in range(200)]
            total += weight * (stands_out(x, n) - np.mean(chance)) / np.std(chance)
        out[str(n)] = round(float(total), 1)
    return out


# ------------------------------------------------------------------- chart --

# Cheap jumps would let any chart be cut up until it fits: then every preview agrees with everything.
JUMP, SKIP, REST = 1.0, 2.5, 0.2
# In a chart of the whole song everything already comes in order. Leaving it has to pay off for two bars or
# more, or a wrong chord in a verse would pass for another section.
JUMP_WHOLE = 6.0
# A bar that only has its place in the song: nobody has written its chords yet, so nothing there can be wrong.
OPEN = "?"


def written_bars(sections, per_bar):
    """The chart as it is played: one row per bar, with the chord on every beat."""
    rows = []
    for s, section in enumerate(sections):
        for _ in range(section["repeat"]):
            for b, chords in enumerate(section["bars"]):
                on = [max((c for c in chords if c["at"] <= beat / per_bar + 1e-6), key=lambda c: c["at"], default=None)
                      for beat in range(per_bar)]
                rows.append((s, b, b == 0, b == len(section["bars"]) - 1, [c["symbol"] if c else "N.C." for c in on]))
    return rows


def follow(rows, sound, shift, per_bar, near=None, cost=JUMP):
    """The best way to play the chart along with the recording. Sections may come in any order, and
    may be cut short, but both cost something. Returns (fit per beat, first beat, row of each bar).
    `near` is the row the words point to: it only decides between passages with the same chords."""
    symbols = sorted({c for row in rows for c in row[4]})
    chords = [parse(c) for c in symbols]
    shapes = np.stack([template((c[0] + shift) % 12, c[1], (c[2] + shift) % 12) if c else np.zeros(24) for c in chords])
    scores = sound @ shapes.T
    scores[:, [c is None for c in chords]] = REST  # no chord written: the same as nothing to hear
    at = np.array([[symbols.index(c) for c in row[4]] for row in rows])
    first, last = np.array([row[2] for row in rows]), np.array([row[3] for row in rows])
    n, best = len(rows), (-np.inf, 0, [])
    for lead in range(per_bar):  # which beat is a "one"
        bars = (len(sound) - lead) // per_bar
        if bars < 2:
            continue
        beat = scores[lead : lead + bars * per_bar].reshape(bars, per_bar, -1)
        gain = sum(beat[:, k, at[:, k]] for k in range(per_bar))
        if near is not None:
            gain = gain - 0.02 * np.minimum(np.abs(np.arange(n) - near - np.arange(bars)[:, None]), 8)
        gain = np.concatenate([gain, np.full((bars, 1), REST * per_bar)], 1)  # the last state is "nothing to hear"
        value, back = gain[0].copy(), []
        for b in range(1, bars):
            leave = np.append(np.where(last, value[:n], value[:n] - SKIP), value[n])
            source = int(leave.argmax())
            stay = np.append(np.concatenate([[-np.inf], value[: n - 1]]), value[n])
            jump = np.where(np.append(first, True), leave[source] - cost, -np.inf)
            jumped = jump > stay
            back.append(np.where(jumped, source, np.append(np.arange(n) - 1, n)))
            value = np.where(jumped, jump, stay) + gain[b]
        state = int(value.argmax())
        total, path = value[state] / (bars * per_bar), [state]
        for step in reversed(back):
            path.append(int(step[path[-1]]))
        if total > best[0]:
            best = (float(total), lead, [None if p == n else p for p in reversed(path)])
    return best


def other_key(fits):
    """How many semitones above the chart the recording is, if that is beyond doubt; the rule is keyVerdict's."""
    best = int(np.argmax(fits))
    lead = fits[best] - max(fit for i, fit in enumerate(fits) if i != best)
    return best if lead >= 0.05 and fits[0] <= 0.8 * fits[best] else 0


# Below this no chord fits well, not even the best one: only drums and a voice, or an effect.
CLEAR = 0.55


def clearness(sound, lead, per_bar, bars):
    """For every bar, how well the best chord there is explains each half of it."""
    half = max(1, per_bar // 2)
    starts = lead + np.arange(bars) * per_bar
    return np.array([np.mean([(TEMPLATES @ sound[s + h : s + h + half].mean(0)).max() for h in (0, per_bar - half)]) for s in starts])


def explained(rows, path, sound, lead, per_bar):
    """For every bar, how well the chord written there explains it."""
    out = []
    for i, row in enumerate(path):
        symbols = rows[row][4] if row is not None else [OPEN] * per_bar
        chords = [parse(c) for c in symbols]
        out.append(np.mean([template(*c) @ sound[lead + i * per_bar + k] if c else REST for k, c in enumerate(chords)]))
    return np.array(out)


def compare(rows, path, clear, sound, lead, per_bar, bonus):
    """Every written chord next to what is heard there, averaged over each time it comes round."""
    visits = {}
    for i, row in enumerate(path):
        if row is not None and clear[i]:
            start = lead + i * per_bar
            visits.setdefault((rows[row][0], rows[row][1]), []).append(sound[start : start + per_bar])
    out = []
    for (section, bar), heard in sorted(visits.items()):
        symbols = next(r[4] for r in rows if r[0] == section and r[1] == bar)
        mean, chords, beat = np.mean(heard, 0), [], 0
        while beat < per_bar:
            end = beat
            while end < per_bar and symbols[end] == symbols[beat]:
                end += 1
            written = parse(symbols[beat])
            if written:
                here = mean[beat:end].mean(0)
                best, _ = name(here, bonus)
                rival = parse(best)
                lead_over = float((TEMPLATES @ here + PLAIN + bonus).max() - template(*written) @ here)
                chords.append({"written": symbols[beat], "heard": best, "ahead": round(lead_over, 3),
                               "sameRoot": rival[0] in (written[0], written[2])})
            beat = end
        out.append({"section": section, "bar": bar, "times": len(heard), "chords": chords})
    return out


def loop(sound, per_bar, bonus):
    """The chords of a passage that goes round: finds how long the loop is and averages every pass."""
    half = max(1, per_bar // 2)
    if len(sound) < 4 * per_bar:
        return None
    change = np.concatenate([[0], np.linalg.norm(np.diff(sound, axis=0), axis=1)])
    lead = int(np.argmax([change[p::per_bar].mean() for p in range(per_bar)]))
    bars = (len(sound) - lead) // per_bar
    halves = np.stack([np.stack([sound[s : s + half].mean(0), sound[s + half : s + per_bar].mean(0) if per_bar > 1 else sound[s]])
                       for s in range(lead, lead + bars * per_bar, per_bar)])

    def alike(size):
        pairs = [(halves[i], halves[i + size]) for i in range(bars - size)]
        return float(np.mean([(a * b).sum() / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9) for a, b in pairs]))

    sizes = {size: alike(size) for size in (1, 2, 4, 8) if bars >= size + 2}
    if not sizes:
        return None
    size = max(sizes, key=lambda s: sizes[s] + (0.02 if s == 4 else 0) - (0.05 if s == 1 else 0))
    cells = []
    for i in range(size):
        (a, sure_a), (b, sure_b) = (name(halves[i::size, h].mean(0), bonus) for h in (0, 1))
        whole, sure = name(halves[i::size].mean((0, 1)), bonus)
        if parse(a)[0] == parse(b)[0] or min(sure_a, sure_b) < 0.06:
            cells.append(whole + ("" if sure > 0.12 else "?"))
        else:
            cells.append(f"{a}{'' if sure_a > 0.12 else '?'} {b}{'' if sure_b > 0.12 else '?'}")
    return {"bars": size, "of": bars, "alike": round(sizes[size], 2), "chords": "| " + " | ".join(cells) + " |"}


def read_bars(sound, times, lead, per_bar, bonus):
    """Every bar by itself, for whoever writes the chart: when it starts, and its chord or two."""
    half, out = max(1, per_bar // 2), []
    for start in range(lead, len(sound) - per_bar + 1, per_bar):
        parts = [sound[start : start + half].mean(0), sound[start + half : start + per_bar].mean(0)] if per_bar > 1 else [sound[start]] * 2
        (a, sure_a), (b, sure_b) = (name(part, bonus) for part in parts)
        whole, sure = name(sum(parts) / 2, bonus)
        one = parse(a)[0] == parse(b)[0] or min(sure_a, sure_b) < 0.08
        chords = [(whole, sure)] if one else [(a, sure_a), (b, sure_b)]
        out.append({"at": round(float(times[start]), 2), "chords": " ".join(c + ("" if s > 0.12 else "?") for c, s in chords)})
    return out


# ------------------------------------------------------------------- words --

model = None


def letters(text):
    text = unicodedata.normalize("NFKD", text.replace("I", "ı").replace("İ", "i").lower().replace("ı", "i"))
    return "".join(c for c in text if c.isalnum())


def sung(path, job, cache):
    """What is sung, as (word, second), once for every way of listening that was needed. Slow, so it is kept."""
    if cache.exists():
        return json.loads(cache.read_text())
    global model
    if model is None:
        from faster_whisper import WhisperModel

        model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 1)
    rate = 16000
    sound = load(path, rate)
    seconds = len(sound) / rate

    def hear(start, end):
        parts, _ = model.transcribe(sound[int(start * rate) : int(end * rate)], language=job.get("language"), beam_size=1,
                                    temperature=0.0, condition_on_previous_text=False)
        words = []
        for part in parts:
            said = part.text.split()
            words += [(w, start + part.start + (part.end - part.start) * i / len(said)) for i, w in enumerate(said)]
        return words

    # With music in it the model may give up on half a minute and write a stock phrase, or one line
    # over and over. Another start or shorter pieces wake it up; comparing the words tells which did.
    tries = []
    for way in ([(0, seconds)], [(4, seconds)], [(0, 15), (15, seconds)]):
        tries.append([w for start, end in way for w in hear(start, end)])
        if len(tries[-1]) >= int(seconds) / 2 and len({letters(w) for w, _ in tries[-1]}) > len(tries[-1]) / 4:
            break
    cache.write_text(json.dumps(tries))
    return tries


def match(words, lines):
    """How well a text covers what is sung, 0 to 1. Compared letter by letter: a singer's Turkish
    endings rarely split into the same words."""
    from rapidfuzz import fuzz

    heard = "".join(letters(w) for w, _ in words)
    text = "".join(letters(line["text"]) for line in lines)
    if len(heard) < 15 or len(text) < 15:
        return None
    # Mostly the preview is a piece of the text. A text shorter than that has to account for all of it.
    how = fuzz.partial_ratio if len(heard) <= len(text) else fuzz.ratio
    return round(how(heard, text) / 100, 3)


def tally(words, lines, seconds):
    """For every quarter second the audio could begin at: how many of the letters heard would then be sung
    when they are heard. Every four in a row vote for the beginnings that put them where the text has them."""
    votes, text, where = np.zeros(int(4 * seconds) + 40), [], {}
    timed = [line for line in lines if line["at"] is not None and letters(line["text"])]
    for line, after in zip(timed, timed[1:] + [None]):
        said = letters(line["text"])
        lasts = min(after["at"] - line["at"] if after else 9, 0.15 * len(said))
        text += [(c, line["at"] + lasts * i / len(said)) for i, c in enumerate(said)]
    for i in range(len(text) - 3):
        where.setdefault("".join(c for c, _ in text[i : i + 4]), []).append(text[i][1])
    heard = [(c, at) for w, at in words for c in letters(w)]
    for i in range(len(heard) - 3):
        here = np.zeros(len(votes), bool)  # one vote each, however often a line comes back
        for at in where.get("".join(c for c, _ in heard[i : i + 4]), ()):
            begins = at - heard[i][1]
            here[max(0, int(4 * begins - 5)) : max(0, int(4 * begins + 7))] = True
        votes += here
    return votes, max(1, len(heard) - 3)


def first_best(votes):
    """The same words may be sung again later: the first place that fits as well as any."""
    good = np.flatnonzero(votes >= 0.96 * votes.max())
    return float(good[: int(np.argmax(np.diff(good, append=good[-1] + 9) > 1)) + 1].mean()) / 4


# --------------------------------------------------------------------- job --


def files(folder):
    """The job, and for each preview: where it is, and where what was found out about it is kept."""
    folder = Path(folder)
    job = json.loads((folder / "job.json").read_text())
    kept = folder / ".cache"
    kept.mkdir(exist_ok=True)
    paths = [folder / name for name in job["audio"]]
    stamps = [hashlib.sha1(path.read_bytes()).hexdigest()[:12] for path in paths]
    return job, [(path, kept / f"{s}.npz", kept / f"{s}.{MODEL}.json") for path, s in zip(paths, stamps)]


def prepare(folder):
    for path, cache, _ in files(folder)[1]:
        features(path, cache)


def overlap(audios, index):
    """The earlier preview that shares ten seconds or more with this one, as (its index, how many seconds
    later this one begins, how alike they sound there). Compares the notes: the drums of a dance song
    are the same all the way through."""

    def notes(i):
        tones = np.sqrt(features(*audios[i][:2])[0][12:72])
        tones = tones - tones.mean(0)
        return tones / (np.linalg.norm(tones, axis=0) + 1e-9)

    here, best = notes(index), None
    for i in range(index):
        there = notes(i)
        a, b = there.shape[1], here.shape[1]
        later = np.arange(1 - b, a)
        shared = np.minimum(a, later + b) - np.maximum(0, later)
        product = np.fft.irfft((np.fft.rfft(there, a + b) * np.conj(np.fft.rfft(here, a + b))).sum(0), a + b)
        alike = np.where(shared >= 10 * CQT_FPS, product[later % (a + b)] / shared, 0)
        top = int(alike.argmax())
        if alike[top] > (best[2] if best else 0.6):
            best = (i, float(later[top] / CQT_FPS), float(alike[top]))
    return best


def twin(audios, index):
    """Shops often give away the same 30 seconds; nobody has to listen to them twice."""
    other = overlap(audios, index)
    return other if other and abs(other[1]) <= 4 and other[2] > 0.85 else None


def place(job, audios):
    """For every preview: how well each text covers what is sung, and the second of the song it begins at."""
    out, heard = [], []
    for index, (path, _, cache) in enumerate(audios):
        found, same = {"starts": None}, twin(audios, index)
        if same:
            found["sameAs"] = audios[same[0]][0].name
        source, later = (audios[same[0]][2], same[1]) if same else (cache, 0.0)
        said = []
        if job["words"]:
            # A few words fit anywhere, so they never beat a real passage.
            said = max(sung(path, job, source),
                       key=lambda words: (len(words) >= 12, max((match(words, t["lines"]) or 0 for t in job["texts"]), default=0)))
            fits = [{"id": t["id"], "fit": fit} for t in job["texts"] if (fit := match(said, t["lines"])) is not None]
            found |= {"wordsSung": len(said), "texts": fits}
        said = [(w, at - later) for w, at in said]
        out.append(found)
        heard.append(said)

    # One text for the whole song, the one check.ts picks too: others may be timed to another recording.
    def covers(text):
        return np.mean([next((t["fit"] for t in f.get("texts", []) if t["id"] == text["id"]), 0.0) for f in out])

    timed = [t for t in job["texts"] if any(line["at"] is not None for line in t["lines"])]
    best = max(map(covers, job["texts"]), default=0.0)
    text = next((t for t in timed if covers(t) >= best - 0.02), None)
    if text is None:
        return out
    votes, counted = zip(*(tally(said, text["lines"], job["seconds"]) for said in heard))
    for index, found in enumerate(out):
        if votes[index].max() >= 0.35 * counted[index]:
            found["starts"] = first_best(votes[index])
        other = overlap(audios, index)
        if other:
            # The words may fit more than one chorus; what both previews hold can only be in one place.
            # But an arrangement may repeat itself too: if the words object, it is not the same moment.
            i, later, _ = other
            at = np.arange(len(votes[i]))
            both = votes[i] + np.interp(at + 4 * later, at, votes[index], left=0, right=0)
            if both.max() >= max(0.9 * (votes[i].max() + votes[index].max()), 0.35 * counted[i]):
                out[i]["starts"] = first_best(both)
                found["starts"] = out[i]["starts"] + later
    return out


def listen(folder):
    job, audios = files(folder)
    for i, (path, _, cache) in enumerate(audios if job["words"] else []):
        if twin(audios, i) is None:
            sung(path, job, cache)


def measure(folder):
    folder = Path(folder)
    job, audios = files(folder)
    per_bar, bonus = job["beats"], in_key(job.get("key"))
    rows = written_bars(job["sections"], per_bar)
    if all(parse(c) is None for row in rows for c in row[4]):
        rows = []  # bar counts alone say nothing about the sound
    out = []
    places = place(job, audios)
    for index, (path, cache, _) in enumerate(audios):
        tones, onsets = features(path, cache)
        times, bpm = beats(onsets, tempo(onsets, job["tempos"]))
        sound = per_beat(tones, times)
        found = {"name": path.name, "seconds": round(len(onsets) / ENV_FPS, 1),
                 "bpm": round(bpm, 1), "counts": counts(tones, onsets, times, sound), "divides": divides(onsets, bpm)}

        found |= places[index]
        starts = found["starts"]
        if rows:
            # Only a chart of the whole song has a bar for every second.
            whole = abs(job["seconds"] * bpm / 60 / per_bar - len(rows)) <= 3
            near = starts * bpm / 60 / per_bar if whole and starts is not None else None
            tried = [follow(rows, sound, shift, per_bar, near, JUMP_WHOLE if whole else JUMP) for shift in range(12)]
            # A chart in another key can still be right: from here on, everything is heard in the chart's key.
            shift = other_key([t[0] for t in tried])
            if shift:
                found["shift"] = shift
                sound = np.concatenate([np.roll(part, -shift, 1) for part in (sound[:, :12], sound[:, 12:])], 1)
            fit, lead, path_ = tried[shift]
            ceiling = clearness(sound, lead, per_bar, len(path_))
            # A voice alone can sound like a chord, so bars with none written are not held against the chart.
            written = np.array([row is None or any(parse(c) for c in rows[row][4]) for row in path_])
            # Where no chord can be made out, the chart is neither right nor wrong.
            clear = written & (ceiling >= CLEAR)
            found |= {"clear": [int(clear.sum()), int(written.sum())], "bars": compare(rows, path_, clear, sound, lead, per_bar, bonus)}
            if clear.any():
                there = fit * len(path_) - explained(rows, path_, sound, lead, per_bar)[~clear].sum()
                found |= {"keys": [round(t[0], 3) for t in tried], "fit": round(float(there / ceiling[clear].sum()), 3)}

        # The same passage split where the words change section, so each one's chords can be read alone.
        spans = [{"label": None, "from": 0.0, "to": found["seconds"]}]
        if starts is not None and job.get("form"):
            spans = [{"label": f["label"], "from": max(0.0, f["from"] - starts), "to": min(found["seconds"], f["to"] - starts)}
                     for f in job["form"]]
        # The chart knows where the bars begin if it fits; otherwise the chords do, by when they change.
        known = found.get("fit", 0) >= 0.7
        if not known:
            change = np.concatenate([[0], np.linalg.norm(np.diff(sound, axis=0), axis=1)])
            lead = int(np.argmax([change[p::per_bar].mean() for p in range(per_bar)]))
        found["read"] = read_bars(sound, times, lead, per_bar, bonus)
        if known:
            found["read"] = [{**bar, "row": row} for bar, row in zip(found["read"], path_)]
        found["heard"] = []
        for span in spans:
            inside = (times[: len(sound)] >= span["from"] - 0.1) & (times[: len(sound)] < span["to"] - 0.1)
            read = loop(sound[inside], per_bar, bonus)
            if read:
                found["heard"].append({"label": span["label"], "from": round(span["from"], 1), **read})
        out.append(found)
    (folder / "measure.json").write_text(json.dumps(out, indent=1))
    return folder.name


def each(step, folders, pool):
    """Runs one step for every song. One that fails is reported and left out, never passed over in silence."""
    good = []
    for folder, result in [(f, pool.submit(step, f)) for f in folders]:
        try:
            result.result()
            good.append(folder)
            print(f"{step.__name__} {Path(folder).name}", flush=True)
        except BrokenProcessPool:
            print(f"FAILED {step.__name__} {Path(folder).name}: it was stopped, most likely because memory ran out; "
                  "run it again and it goes on from there", flush=True)
        except Exception as error:
            print(f"FAILED {step.__name__} {Path(folder).name}: {type(error).__name__}: {error}", flush=True)
    return good


if __name__ == "__main__":
    asked = left = sys.argv[1:]
    cores = os.cpu_count() or 1
    # Fresh processes, not copies of this one: a copy made after the speech model ran can wait for ever.
    fresh = multiprocessing.get_context("spawn")
    # The speech model takes 2.6 GB, so there is one, using every core, with nothing running beside it.
    # It grows with every song, so it starts over after four.
    for step, workers, songs in ((prepare, cores, len(asked)), (listen, 1, 4), (measure, cores, len(asked))):
        todo, left = left, []
        for i in range(0, len(todo), songs):
            with ProcessPoolExecutor(min(workers, len(todo)), mp_context=fresh) as pool:
                left += each(step, todo[i : i + songs], pool)
    sys.exit(0 if len(left) == len(asked) else 1)
