# Voiced coaches

A voiced coach talks during a Game Review with recorded clips. Everything about one is data in a folder here, and the app knows none of them by name: a new coach needs no new code.

```
coaches/
  example/
    coach.json     who the coach is, and every line
    picture.webp   the portrait, if there is one. A second personality has another
    clips/         one MP3 for each line
    code.txt       only for a coach with a lock
```

[`example`](example/coach.json) is a draft to copy: a character, and a line for everything that a coach needs words for. It is the only folder here that goes into the repository. The others stay on the computer of whoever makes them, so nobody's voice or code gets out by accident. The app has its own copy of each coach in `public/coaches`.

## Adding one

1. **Make the folder.** Its name is the coach's `id`: small letters, digits and dashes.
2. **Write `coach.json`.** Copy the example and change it. As long as it says `"draft": true`, the app leaves it out.
3. **Give every line a recording.** See [below](#recording-the-lines).
4. **Take out `"draft"` and run `npm run coaches`.** It checks the file, says what is wrong, and puts the coach into `public/coaches`. A line without a recording is left out.

## Recording the lines

[`scripts/coaches/speak.py`](../scripts/coaches/speak.py) does it with a voice model on your own computer. It is free, and nothing is sent anywhere. It needs [ffmpeg](https://ffmpeg.org) and Python 3.10 or newer with these packages:

```bash
pip install qwen-tts faster-whisper jellyfish pyloudnorm scipy
```

Try it on five lines first. The voice is made up from the words under `voice` in `coach.json`, and kept as `voice.wav`. If you don't like it, delete that file and the clips, and run this again:

```bash
python scripts/coaches/speak.py example --most 5
```

Or copy a voice from a clean recording of 5 to 12 seconds. After a longer one, long lines would lose their end. Take only your own, or one whose owner said yes:

```bash
python scripts/coaches/speak.py example --sample me.wav --said "What is said in the recording, word for word." --most 5
```

Then do the rest. This can be stopped at any time, and goes on where it was:

```bash
python scripts/coaches/speak.py example
```

A [second personality](#two-personalities) has a voice of its own. Add `--other` to each of these commands to record it.

A speech recogniser writes down every take, so a line with a wrong word doesn't get through. It knows only English. Words from other languages go into `say`, each with the spelling that the voice reads best. Whether they sound right is for you to hear. Without a graphics card it needs 16 GB of memory and 15 to 20 seconds for a line, so the lines of the example take about a quarter of an hour. A graphics card should be many times faster, but that is not tested.

Recordings from a microphone work too. `npm run coaches -- --list example` prints every line that has none, with the name for its file.

## `coach.json`

| Field | What it is |
|---|---|
| `id`, `name`, `role` | `role` is a few words, such as "Your funny friend" |
| `personality` | How the coach thinks and talks. For whoever writes the lines |
| `voice` | How the coach sounds. A made-up voice is made from these words |
| `picture` | `file`, `viewBox` (the part to show) and `place` (x, y, width, height). `lids` and `mouth` are shapes laid over it, so that the face blinks and talks |
| `glow` | A colour such as `"#c0142c"` that shines around the picture and the words. Most coaches have none |
| `lines` | By situation, and then by tone: `talk`, `rude`, `friendly` and `savage` |
| `other` | A second personality, with its own `name`, `role`, `personality`, `voice`, `picture`, `glow` and `lines` |
| `say` | Foreign words in the lines, and how the voice gets them: `{ "cho za": "чо за" }` |
| `locked` | The files go into the app encrypted, and a code opens them |
| `draft` | Not ready: left out of the app |

```json
"fork.found": {
  "talk": ["Two at once! They can only save one."],
  "friendly": ["Dinner is served, and there is a fork."],
  "savage": { "roast": ["..."], "news": ["..."] }
}
```

- `npm run coaches -- --situations` lists all situations, with the ones that every coach needs. A line may claim no more than its situation says, because that is all the app has proved.
- `talk` is said in every mode, so it never makes fun of the player. `friendly` teases the move. `savage` goes for the player, and only comes up when somebody chose it.
- `rude` is a plain remark with swearing in it. In savage mode it is said more often than `talk`, and it doesn't count as a joke. A coach who doesn't swear needs none.
- Savage lines may be sorted by style. Two of the same style don't follow each other.
- Write the words exactly as they are spoken: the text on the screen and the clip are the same line.
- No two coaches share a line. The check compares them all.
- The more lines a situation has, the later one comes back: a line returns only after its whole group was heard, also across games.

## Two personalities

A coach with `other` has a second side. The reader has a switch for it in the options: **Off**, **On**, or **By itself**. By itself, the first one starts, and the other one takes over after a blunder, a lost lead or a lost game, stays for a few moves, and now and then turns up for no reason at all. In a review, a button calls it, or sends it away.

- Either of them may have to talk through a whole game, so `other` needs plain lines for the same situations as the coach.
- `enter` is what the one who takes over says, whichever of the two it is. `enter.mistake` is the same right after a serious mistake of the player. Only these two may talk about the change.
- They share no lines, just as two coaches don't.

## The lock

The website is public, so a coach with somebody's real voice or face gets `"locked": true`. `npm run coaches` then makes a code, keeps it in `code.txt`, and writes only encrypted files with names that say nothing. Friends type the code once in the options, under "Coach with a code".

- **One code for several coaches.** Copy `code.txt` into the folder of the next one. They share a lock then: one code opens all of them, and whoever typed it before gets the new coach without typing it again.
- The code can't be recovered. Keep `code.txt` safe.
- `npm run coaches:open -- <code>` gets the folders of the locked coaches back out of the app, on another computer.
- `npm run coaches -- --new-code <id>` makes a new code and a new key, for when the old code got around. All coaches who shared the old one get the new one. Whatever somebody has already downloaded stays with them.
