"""Records the lines of a voiced coach with a voice model on this computer: Qwen3-TTS, which is free (Apache 2.0).

    python scripts/coaches/speak.py example
    python scripts/coaches/speak.py example --sample me.wav --said "What is said in the recording, word for word."

The first makes up a voice from the words under "voice" in coach.json. The second copies the voice in a clean recording of 5 to 12 seconds:
only your own, or one whose owner said yes. The voice stays in the folder of the coach as voice.wav, so later runs need no more than the name.
With --other it is the turn of the coach's second personality, who has a voice of its own in other.wav.

Stop it whenever you like: it goes on where it was. A speech recogniser on this computer writes down every take. One with a wrong word is
thrown away, and so is one that stops in the middle of a sound. A line gets up to five. At the end it says which lines are still without a clip.

Needs ffmpeg, and:  pip install qwen-tts faster-whisper jellyfish pyloudnorm scipy
"""
import argparse
import hashlib
import json
import re
import subprocess
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

import numpy as np

BASE = 'Qwen/Qwen3-TTS-12Hz-1.7B-Base'
DESIGN = 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign'
RATE = 24000
TAKES = 5
SLOW, FAST = 1.4, 5.6  # words in a second: an old professor takes his time, a commentator doesn't
GAP = 1100  # the longest silence inside a line, in ms
LOUD = -17  # LUFS: every coach is as loud as the others
# The model stops after about 20 seconds, and the sample counts. After a longer one, long lines would lose their end.
LONGEST = 12
# What an invented voice reads, to be copied from then on.
SAMPLE = "Good evening. Let's have a look at your game, move by move. Are you ready?"


# ---- lines ------------------------------------------------------------------------------------------

def lines_of(coach, who):
    """Every line of one personality by the name of its file, which is made as in src/core/coach/voiced/pack.ts."""
    texts = []
    for tones in who['lines'].values():
        for lines in tones.values():
            texts += lines if isinstance(lines, list) else [t for style in lines.values() for t in style]
    return {hashlib.sha256(f"{coach['id']}|{t}".encode()).hexdigest()[:12]: t for t in texts}


SPOKEN = [(r"\b(could|should|would|might|must)'ve\b", r'\1 have'), (r"\b(that|it|there|what|who)'ll\b", r'\1 will'), (r'\bgonna\b', 'going to'),
          (r'\bwanna\b', 'want to'), (r'\bok\b', 'okay'), (r'\bpond(s?)\b', r'pawn\1'), (r'\bwind(s?)\b', r'win\1'), (r'\bone\b', 'won'),
          (r'\band(?= [aeiou])', 'an'), (r'\b(two|too)\b', 'to'), (r'\bwhole\b', 'hole'), (r'\b(heir|ere)\b', 'air'), (r'\bour(s?)\b', r'hour\1'),
          (r'\b(buy|bye)\b', 'by'), (r'\bate\b', 'eight'), (r'\bscene\b', 'seen'), (r'\b(cent|scent)\b', 'sent'), (r'\bwould\b', 'wood'),
          (r'\bsource\b', 'sauce'), (r'\baloud\b', 'allowed'), (r"(?<![a-z])'em\b", 'them'), (r'\bmr\b', 'mister'), (r'\bmrs\b', 'missus')]
ONES = ('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen '
        'nineteen').split()
TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split()
NTH = {'one': 'first', 'two': 'second', 'three': 'third', 'five': 'fifth', 'eight': 'eighth', 'nine': 'ninth', 'twelve': 'twelfth'}


def number(n):
    """A number as it is said. A year goes by its two halves."""
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + (f' {ONES[n % 10]}' if n % 10 else '')
    if 1100 <= n < 2000 and n % 100:
        return f'{number(n // 100)} {number(n % 100)}'
    size, name = next((s, w) for s, w in ((10 ** 6, 'million'), (1000, 'thousand'), (100, 'hundred')) if n >= s)
    rest = n % size
    return f'{number(n // size)} {name}' + (f'{" and" if rest < 100 else ""} {number(rest)}' if rest else '')


def nth(n):
    *before, last = number(n).split()
    return ' '.join([*before, NTH.get(last) or (f'{last[:-1]}ieth' if last[-1] == 'y' else f'{last}th')])


def figures(text):
    """The recogniser likes to write 41, 60,000, 1970, 3rd and 99%, where the line has words."""
    text = re.sub(r'(?<=\d),(?=\d{3}\b)', '', text)
    text = re.sub(r'(\d{1,9})(?:st|nd|rd|th)\b', lambda m: nth(int(m[1])), text)
    text = re.sub(r'(?<!\d)\d{1,9}(?!\d)', lambda m: f' {number(int(m[0]))} ', text)
    text = re.sub(r' {2,}', ' ', re.sub(r'\s*%| ?per ?cent\b', ' per cent', text))
    return re.sub(r'\b(a|one) (?=hundred|thousand|million)', '', text)


class Say:
    """Words from other languages, and names: how each one is given to the voice, as "say" in coach.json has it. The recogniser knows only English."""

    def __init__(self, words):
        self.words = {k.lower(): v for k, v in words.items()}
        every = '|'.join(sorted(map(re.escape, self.words), key=len, reverse=True))
        self.find = re.compile(rf"(?<![^\W_])(?:{every or '(?!)'})(?![^\W_])", re.I)

    def aloud(self, text):
        """What the voice reads, and the language it is told. With a foreign word in the line, it finds out by itself."""
        def word(m):
            said = self.words[m[0].lower()]
            return said[0].upper() + said[1:] if m[0][0].isupper() else said

        return self.find.sub(word, text), 'Auto' if self.find.search(text) else 'English'

    def heard(self, text, said):
        """Whether these are the words of the line, with anything at all in the place of a foreign one."""
        parts = [re.escape(sound(p)) for p in self.find.split(text)]
        return re.fullmatch('.{0,20}'.join(parts), sound(said)) is not None


def sound(text):
    """How a line sounds, roughly. Spelling, commas and gaps between words make no difference."""
    import jellyfish
    text = figures(text.lower().replace('’', "'"))
    for written, said in SPOKEN:
        text = re.sub(written, said, text)
    words = re.sub(r"[^a-z' ]+", ' ', text).split()
    return ''.join(jellyfish.metaphone(w.replace("'", '')) for w in words).replace(' ', '')


# ---- sound ------------------------------------------------------------------------------------------

def level(x):
    """Loudness of every 10 ms, in dB."""
    return 20 * np.log10(np.sqrt((x[:len(x) // 240 * 240].reshape(-1, 240) ** 2).mean(1)) + 1e-7)


def edges(x):
    """The first and the last 10 ms of the words. A breath before them goes, a soft f, s or th stays."""
    from scipy.signal import butter, sosfilt
    db, air = level(x), level(sosfilt(butter(4, 2500, 'high', fs=RATE, output='sos'), x))
    db, air, n = db - db.max(), air - air.max(), len(db)
    quiet = np.convolve(db, np.ones(4) / 4, 'valid').min()
    soft = lambda i: db[i] > max(-47, quiet + 5) or (air[i] > -36 and db[i] > max(-52, quiet + 4))

    def outwards(start, step, most):
        i = start
        while 0 <= i + step < n and abs(i - start) < most and soft(i + step):
            i += step
        return i

    loud = np.where((db > -26) & ((np.roll(db, 1) > -26) | (np.roll(db, -1) > -26)))[0]
    first, last = outwards(int(loud[0]), -1, 15), outwards(int(loud[-1]), 1, 28)
    # "Spot on" has a short silence after its s, and "left" has one before its t.
    s = [i for i in range(max(0, first - 22), first) if air[i] > -25]
    if len(s) >= 3:
        first = outwards(min(s), -1, 8)
    s = [i for i in range(last + 1, min(n, last + 26)) if air[i] > -27]
    if len(s) >= 2:
        last = outwards(max(s), 1, 12)
    # A quiet word of its own has a voice in it. A breath is only air.
    word = [i for i in range(first) if db[i] > -34 and air[i] - db[i] < 2]
    if len(word) >= 4:
        first = outwards(min(word), -1, 12)
    word = [i for i in range(last + 1, n) if db[i] > -34]
    if len(word) >= 4:
        last = outwards(max(word), 1, 20)
    return first, last


def sudden(x):
    """Where the voice stops from one moment to the next, and how loud it still was. Nothing if it fades by itself."""
    db = level(x) - level(x).max()
    last = int(np.where(db > -24)[0][-1])
    return None if len(db) > last + 2 and db[last + 2:].max() > -45 else (last, db[last])


def closes(text):
    """Whether the last sound shuts the mouth. A p, t or k may stop at once, a vowel may not."""
    return bool(re.search(r'(p|t|k|b|d|c|x|pe|te|ke|be|de|que|gue|(?<!n)g)$', re.findall(r"[a-z']+", text.lower())[-1]))


def save_clip(x, text, file):
    """Cuts off the silence, sets the loudness, and writes an MP3."""
    import pyloudnorm
    first, last = edges(x)
    stop = sudden(x)
    if stop:
        # It fades over its last sound instead.
        end, long = min(len(x), (stop[0] + 2) * 240), 600 if closes(text) else 1440
        x = x.copy()
        x[end - long:end] *= np.cos(np.linspace(0, np.pi / 2, long)) ** 2
        x[end:] = 0
    x = x[max(0, first * 240 - 480):(last + 1) * 240 + 3360].copy()
    x[:96] *= np.linspace(0, 1, 96)
    x[-2160:] *= np.linspace(1, 0, 2160) ** 2
    x *= 10 ** ((LOUD - pyloudnorm.Meter(RATE, block_size=.25).integrated_loudness(x)) / 20)
    high = np.abs(x) > .7  # soft peaks instead of clipping
    x[high] = np.sign(x[high]) * (.7 + .19 * np.tanh((np.abs(x[high]) - .7) / .19))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame',
                    '-b:a', '48k', str(file)], input=x.astype('<f4').tobytes(), check=True)


# ---- voice ------------------------------------------------------------------------------------------

def load(name, device):
    import torch
    from qwen_tts import Qwen3TTSModel
    return Qwen3TTSModel.from_pretrained(name, device_map=device, dtype=torch.bfloat16 if device.startswith('cuda') else torch.float32)


def invent(name, description, device):
    """A few sentences in a voice that belongs to nobody."""
    waves, rate = load(name, device).generate_voice_design(text=[SAMPLE], instruct=[description], language=['English'])
    assert rate == RATE
    return waves[0]


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument('coach', help='the folder under coaches/, or a path')
    ask.add_argument('--sample', type=Path, help=f'a recording of the voice to copy, 5 to {LONGEST} seconds')
    ask.add_argument('--said', help='what is said in it, word for word')
    ask.add_argument('--other', action='store_true', help='records the second personality of the coach')
    ask.add_argument('--group', type=int, help='lines at a time: 8 with a graphics card, otherwise 2')
    ask.add_argument('--most', type=int, help='stops after so many lines, to try a voice first')
    ask.add_argument('--more', action='store_true', help='gives lines that failed another five takes')
    ask.add_argument('--model', default=BASE)
    ask.add_argument('--device', help='cuda:0, mps or cpu')
    a = ask.parse_args()

    import soundfile
    import torch
    a.device = a.device or ('cuda:0' if torch.cuda.is_available() else 'cpu')
    a.group = a.group or (8 if a.device.startswith('cuda') else 2)
    folder = Path(a.coach) if Path(a.coach, 'coach.json').exists() else Path(__file__).resolve().parents[2] / 'coaches' / a.coach
    coach = json.loads((folder / 'coach.json').read_text('utf-8'))
    if a.other and 'other' not in coach:
        ask.error(f'{coach["name"]} has no second personality')
    who, name = (coach['other'], 'other') if a.other else (coach, 'voice')
    lines = lines_of(coach, who)
    clips, voice, words = folder / 'clips', folder / f'{name}.wav', folder / f'{name}.txt'
    clips.mkdir(exist_ok=True)

    if a.sample:
        if not a.said:
            ask.error('--sample needs --said: what is said in the recording')
        # Whatever a phone or a computer records.
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(a.sample), '-vn', '-ac', '1', '-ar', str(RATE), str(voice)], check=True)
        words.write_text(a.said, 'utf-8')
    elif not voice.exists():
        if coach.get('locked'):
            ask.error('this coach has a lock, so it has the voice of somebody real: give --sample and --said')
        print(f'Making up a voice: {who["voice"]}')
        # In a process of its own, so that there is room for the next model.
        with ProcessPoolExecutor(1, mp_context=get_context('spawn')) as alone:
            soundfile.write(voice, alone.submit(invent, DESIGN, who['voice'], a.device).result(), RATE)
        words.write_text(SAMPLE, 'utf-8')
    seconds = soundfile.info(voice).duration
    if seconds > LONGEST:
        ask.error(f'the voice in {voice} is {seconds:.0f} seconds long, and long lines would lose their end. Delete it and run this again, or give a --sample of 5 to {LONGEST} seconds')

    count = folder / 'takes.json'
    tried = json.loads(count.read_text()) if count.exists() and not a.more else {}
    todo = sorted((i for i in lines if not (clips / f'{i}.mp3').exists() and tried.get(i, 0) < TAKES), key=lambda i: len(lines[i]))[:a.most]
    print(f'{len(lines)} lines, {len(todo)} to record')
    if todo:
        record(a, lines, todo, clips, tried, count, voice, words.read_text('utf-8'), Say(coach.get('say', {})))
    missing = [i for i in lines if not (clips / f'{i}.mp3').exists()]
    for i in missing[:20]:
        print(f'  no clip: {lines[i]}')
    print(f'{len(lines) - len(missing)} of {len(lines)} lines have a clip. Listen to a few, delete the ones you don\'t like, and run this again. Then: npm run coaches')


def record(a, lines, todo, clips, tried, count, voice, words, say):
    from faster_whisper import WhisperModel
    ears = WhisperModel('small.en', device='cpu', compute_type='int8')
    model = load(a.model, a.device)
    prompt = model.create_voice_clone_prompt(ref_audio=str(voice), ref_text=words)
    done = 0
    while todo:
        group = todo[:a.group]
        texts, languages = map(list, zip(*(say.aloud(lines[i]) for i in group)))
        waves, _ = model.generate_voice_clone(text=texts, language=languages, voice_clone_prompt=prompt, max_new_tokens=int(max(map(len, texts)) * 1.6) + 45)
        for i, x in zip(group, waves):
            x = np.asarray(x, 'float64')
            tried[i] = tried.get(i, 0) + 1
            why = wrong(x, lines[i], ears, say)
            if not why:
                save_clip(x, lines[i], clips / f'{i}.mp3')
                done += 1
            if not why or tried[i] >= TAKES:
                todo.remove(i)
            print(f'{"  " if why else "+ "}{lines[i][:70]}{f"   ({why})" if why else ""}', flush=True)
        count.write_text(json.dumps(tried))
        # Lines that need another take go to the end.
        todo.sort(key=lambda i: tried.get(i, 0))
        print(f'{done} new clips, {len(todo)} lines to go', flush=True)


def wrong(x, text, ears, say):
    """What is wrong with a take, or nothing."""
    if len(x) < RATE * .4 or np.abs(x).max() < .02:
        return 'silent'
    first, last = edges(x)
    pace = len(text.split()) / max(.1, (last - first + 1) / 100)
    if not SLOW <= pace <= FAST:
        return 'too slow' if pace < SLOW else 'too fast'
    heard = np.where(level(x) > level(x).max() - 38)[0]
    if len(heard) > 1 and np.diff(heard).max() * 10 > GAP:
        return 'a long gap'
    stop = sudden(x)
    if stop and stop[1] > -16 and not closes(text):
        return 'stops too soon'
    import librosa
    said = ' '.join(s.text for s in ears.transcribe(librosa.resample(x.astype('float32'), orig_sr=RATE, target_sr=16000), language='en', beam_size=5)[0]).strip()
    return '' if say.heard(text, said) else f'heard: {said}'


if __name__ == '__main__':
    main()
