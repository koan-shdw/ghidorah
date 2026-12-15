"""The local voice that speaks replies: Kokoro, kept loaded while it is in use (Koan 2026-11-15).

The model and its voices are pinned by size and SHA-256 in kokoro-voice.json and are downloaded only on the Voices
window's Install click, like the whisper models. Main sends JSON lines on stdin and reads JSON lines on stdout, the
way dictation does. A voice is one Kokoro voice, or two blended at any point, at a speed. Text arrives already cut
into short pieces so the first sound is quick; each piece goes back as 24 kHz mono 16-bit PCM in base64. The effects
(robot, whisper and the rest) are added by the window that plays the sound.

Japanese (Koan 2026-12-16): the English reader names Japanese characters instead of saying them, so the Japanese runs
of a piece go through misaki's Japanese reader and reach the same voice as ready-made sounds. A runtime folder without
that reader (the voices-japanese feature) speaks as before. Video Dancer's kokoroWorker.ts holds the same code.
"""
import base64
import json
import re
import sys
import threading
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
MODEL = json.loads((SOURCE / 'kokoro-voice.json').read_text(encoding='utf-8'))
RATE = 24000
PIECES, PIECE = 400, 2000    # the most pieces in one request, and the longest piece in characters
GAP = 0.18                   # seconds of quiet where a piece changes language
# A run of Japanese: kana or kanji, with the digits and Japanese marks that sit against them.
KANA_KANJI = '぀-ヿ㐀-䶿一-鿿々〆'
JAPANESE = re.compile('[「『（0-9０-９]*[' + KANA_KANJI + '][' + KANA_KANJI + '0-9０-９　-。「-』！（）？…〜]*')
SAYABLE = re.compile(r'[^\W_]')


def directory(root):
    folder = Path(root).resolve() / 'models' / 'kokoro' / MODEL['release']
    if folder.resolve() != folder:
        raise ValueError('Voice model folders must not be links.')
    return folder


def verified(root):
    from speech_models import _valid
    folder = directory(root)
    for file, spec in MODEL['files'].items():
        if not _valid(folder / file, spec):
            raise ValueError('The voice model is missing or changed. Install it again in Voices.')
    return folder


def install(root):
    from speech_models import fetch
    fetch(directory(root), MODEL['files'], lambda file: MODEL['source'] + file, lambda: directory(root))
    return str(verified(root))


def emit(**event):
    sys.stdout.write(json.dumps(event, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def load(folder):
    from kokoro_onnx import Kokoro
    return Kokoro(str(folder / 'kokoro-v1.0.onnx'), str(folder / 'voices-v1.0.bin'))


def english(kokoro):
    """The American and British voices; the app is English only."""
    return sorted(name for name in kokoro.get_voices() if name[:2] in ('af', 'am', 'bf', 'bm'))


def request(message, names):
    """A speak request checked against the voices this model has."""
    pieces, a, b = message.get('pieces'), message.get('a'), message.get('b') or ''
    balance, speed = message.get('balance', 0), message.get('speed', 1)
    if not isinstance(pieces, list) or not 1 <= len(pieces) <= PIECES or any(not isinstance(piece, str) or not piece.strip() or len(piece) > PIECE for piece in pieces):
        raise ValueError('Invalid text to speak.')
    if a not in names or (b and b not in names):
        raise ValueError('Choose a voice from the list.')
    if isinstance(balance, bool) or not isinstance(balance, (int, float)) or not 0 <= balance <= 100:
        raise ValueError('Invalid voice balance.')
    if isinstance(speed, bool) or not isinstance(speed, (int, float)) or not 0.5 <= speed <= 2:
        raise ValueError('Invalid voice speed.')
    return {'pieces': list(pieces), 'a': a, 'b': b if b != a else '', 'balance': float(balance), 'speed': float(speed), 'next': 0}


def style(kokoro, a, b='', balance=0):
    """One voice, or two blended. balance is the second voice's share in percent."""
    first = kokoro.get_voice_style(a)
    if not b or balance <= 0:
        return first
    share = min(100.0, balance) / 100
    return first * (1 - share) + kokoro.get_voice_style(b) * share


def language(a, b='', balance=0):
    """British voices say British sounds; a blend follows the voice with the larger share."""
    return 'en-gb' if (b if b and balance > 50 else a).startswith('b') else 'en-us'


def runs(piece):
    """The piece as (japanese, text) runs in order, without the ones that hold nothing to say."""
    out, at = [], 0
    for match in JAPANESE.finditer(piece):
        out += [(False, piece[at:match.start()]), (True, match.group())]
        at = match.end()
    out.append((False, piece[at:]))
    return [(japanese, text.strip()) for japanese, text in out if SAYABLE.search(text)]


READER = []


def reader():
    """misaki's Japanese reader, loaded at the first Japanese run. None in a runtime folder that has not got it."""
    if not READER:
        try:
            from misaki.cutlet import Cutlet
            READER.append(Cutlet())
        except Exception:
            READER.append(None)
    return READER[0]


def sounds(read, text):
    """Japanese text as Kokoro's sounds; '' when the reader cannot take it."""
    try:
        return read(text)[0]
    except Exception:
        return ''


def speak(kokoro, piece, job):
    import numpy as np
    voice, lang = style(kokoro, job['a'], job['b'], job['balance']), language(job['a'], job['b'], job['balance'])
    read = reader() if JAPANESE.search(piece) else None
    parts = []
    for japanese, text in (runs(piece) if read else [(False, piece)]):
        try:
            if japanese:
                audio, _ = kokoro.create(sounds(read, text), voice=voice, speed=job['speed'], is_phonemes=True)
            else:
                audio, _ = kokoro.create(text, voice=voice, speed=job['speed'], lang=lang)
        except ValueError:
            continue  # a run with nothing sayable in it
        if parts:
            parts.append(np.zeros(int(RATE * GAP), np.float32))
        parts.append(np.asarray(audio, np.float32))
    if not parts:
        raise ValueError('Nothing sayable.')
    return (np.clip(np.concatenate(parts), -1, 1) * 32767).astype('<i2').tobytes()


def run(kokoro, lines=sys.stdin):
    names = set(english(kokoro))
    jobs, wake, closed = {}, threading.Condition(), threading.Event()

    def read():
        for line in lines:
            key = ''
            try:
                message = json.loads(line)
                op, key = message.get('op'), str(message.get('id', ''))
                with wake:
                    if op == 'speak':
                        jobs[key] = request(message, names)
                    elif op == 'cancel':
                        jobs.pop(key, None)
                    wake.notify()
            except Exception as error:
                if key:
                    emit(id=key, type='error', text=str(error)[:300])
        closed.set()
        with wake:
            wake.notify()

    threading.Thread(target=read, daemon=True).start()
    while True:
        with wake:
            if not jobs:
                if closed.is_set():
                    return
                wake.wait(0.25)
                continue
            # One piece at a time, then the next job's turn: two windows speaking both keep moving.
            key = next(iter(jobs))
            job = jobs.pop(key)
            if job['next'] >= len(job['pieces']):
                emit(id=key, type='end')
                continue
            jobs[key] = job
            piece, index = job['pieces'][job['next']], job['next']
            job['next'] += 1
        try:
            try:
                pcm = speak(kokoro, piece, job)
            except ValueError:
                pcm = b''  # a piece with nothing sayable in it (only symbols) is passed over
            with wake:
                if jobs.get(key) is not job:
                    continue  # cancelled while the model ran
            if pcm:
                emit(id=key, type='audio', index=index, rate=RATE, pcm=base64.b64encode(pcm).decode('ascii'))
        except Exception as error:
            with wake:
                jobs.pop(key, None)
            emit(id=key, type='error', text=str(error)[:300])
