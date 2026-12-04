import numpy as np, subprocess, sys

SR = 44100
rng = np.random.default_rng(7)
D = "/tmp/claude-0/s/443137515079/scratchpad/poem/"

def load(path):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-f", "f32le",
                          "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)

def save(stereo, path, extra=()):
    data = np.ascontiguousarray(stereo.T.astype(np.float32)).tobytes()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2",
                    "-i", "-", *extra, path], input=data, check=True)

def fftconv(x, h):
    n = len(x) + len(h) - 1
    N = 1 << (n - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(h, N), N)[:n]

def spectral_filter(x, lo=None, hi=None):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 4)
    return np.fft.irfft(X * g, len(x))

def make_ir(seconds, rt60, damp_hz, seed):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    noise = r.standard_normal(n)
    # high frequencies decay faster: blend bright + dark noise with different decays
    dark = spectral_filter(noise, hi=damp_hz)
    env_b = np.exp(-6.9 * t / (rt60 * 0.5))
    env_d = np.exp(-6.9 * t / rt60)
    ir = noise * env_b * 0.35 + dark * env_d
    pre = int(0.025 * SR)               # pre-delay
    ir = np.concatenate([np.zeros(pre), ir])
    ir[:pre + int(0.005 * SR)] *= np.linspace(0, 1, pre + int(0.005 * SR))
    return ir / np.sqrt(np.sum(ir ** 2))

def reverb(x, rt60=2.6, seconds=4.0, damp=5000, seed=1):
    irL, irR = make_ir(seconds, rt60, damp, seed), make_ir(seconds, rt60, damp, seed + 100)
    return np.stack([fftconv(x, irL), fftconv(x, irR)])

# ---------------- voice: stretch the pauses between lines ----------------
v = load(D + "voice_eq.wav")
v /= np.max(np.abs(v)) / 0.9
pauses = [(8.75, 9.18), (11.54, 11.99), (14.47, 14.90), (20.46, 20.89), (37.51, 38.03)]
extra_gap = 0.75
pieces, cuts, last = [], [], 0
for a, b in pauses:
    m = int((a + b) / 2 * SR)
    pieces.append(v[last:m]); pieces.append(np.zeros(int(extra_gap * SR)))
    last = m
pieces.append(v[last:])
voice = np.concatenate(pieces)
# where each line break now sits (for bell accents)
line_breaks, shift = [], 0.0
for a, b in pauses:
    line_breaks.append((a + b) / 2 + shift + extra_gap / 2)
    shift += extra_gap

INTRO, OUTRO = 5.0, 7.5
total = int((INTRO + len(voice) / SR + OUTRO) * SR)
vs = int(INTRO * SR)
dry = np.zeros(total); dry[vs:vs + len(voice)] = voice

# ---------------- voice effects ----------------
# hall reverb
wet = reverb(spectral_filter(dry, lo=180), rt60=2.8, seconds=4.5, damp=4500, seed=3)[:, :total]
# soft stereo ping-pong delay (dotted feel), filtered
def delay(x, sec):
    n = int(sec * SR); y = np.zeros_like(x); y[n:] = x[:-n]; return y
dsrc = spectral_filter(dry, lo=300, hi=3500)
dl = 0.42 * delay(dsrc, 0.375) + 0.18 * delay(dsrc, 1.125) + 0.07 * delay(dsrc, 1.875)
dr = 0.30 * delay(dsrc, 0.75) + 0.12 * delay(dsrc, 1.5)
# reverse-reverb swell into the first word
first = dry[vs:vs + int(1.2 * SR)]
rev = reverb(first[::-1], rt60=2.2, seconds=3.0, seed=9)
swell = rev[:, ::-1]                               # tail now leads into the word
swell_len = swell.shape[1]
swell_start = vs + len(first) - swell_len
sw = np.zeros((2, total))
s0 = max(0, swell_start); sw[:, s0:s0 + swell_len - (s0 - swell_start)] = swell[:, s0 - swell_start:]
sw[:, vs + len(first):] = 0
# slight stereo width for the dry voice (Haas, very subtle)
dryL, dryR = dry, 0.85 * dry + 0.15 * delay(dry, 0.012)
voice_mix = np.stack([dryL, dryR]) + 0.32 * wet + 0.22 * np.stack([dl, dr]) + 0.5 * sw

# ---------------- music bed (ambient, Arabic-flavoured, D) ----------------
def note(m): return 440.0 * 2 ** ((m - 69) / 12)
t = np.arange(total) / SR

def pad_tone(freqs, length):
    tt = np.arange(length) / SR
    out = np.zeros(length)
    for f in freqs:
        for det in (-7, 0, 7):                     # detuned chorus, cents
            ff = f * 2 ** (det / 1200)
            for k in range(1, 9):
                if ff * k > 8000: break
                out += np.sin(2 * np.pi * ff * k * tt + rng.uniform(0, 2 * np.pi)) / k ** 1.6
    return out

# chord progression: Dm  Bb  Gm  A(hijaz colour)  — loops
chords = [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [43, 55, 58, 62, 67], [45, 52, 57, 61, 64]]
seg = 5.6
pad = np.zeros(total)
n_seg = int(np.ceil(total / SR / seg)) + 1
fade = 2.2
for i in range(n_seg):
    start = i * seg - fade / 2
    length = int((seg + fade) * SR)
    s = int(start * SR)
    tone = pad_tone([note(m) for m in chords[i % 4]], length)
    env = np.ones(length)
    fn = int(fade * SR)
    env[:fn] = np.sin(np.linspace(0, np.pi / 2, fn)) ** 2
    env[-fn:] = np.cos(np.linspace(0, np.pi / 2, fn)) ** 2
    a, b = max(0, s), min(total, s + length)
    if b > a: pad[a:b] += (tone * env)[a - s:b - s]
pad = spectral_filter(pad, lo=60, hi=1400)
# slow filter "breathing" via amplitude LFO
pad *= 0.85 + 0.15 * np.sin(2 * np.pi * t / 9.0)

# sub drone on D
drone = np.sin(2 * np.pi * note(38) * t) + 0.35 * np.sin(2 * np.pi * note(45) * t)
drone = spectral_filter(drone, hi=300)

# soft wind/air texture
air = spectral_filter(rng.standard_normal(total), lo=500, hi=2500)
air *= 0.6 + 0.4 * np.sin(2 * np.pi * t / 7.3 + 1)

# bell / kanun-like plucks
def bell(f, dur=4.0):
    n = int(dur * SR); tt = np.arange(n) / SR
    s = (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 1.2)
         + 0.45 * np.sin(2 * np.pi * f * 2.01 * tt) * np.exp(-tt * 2.5)
         + 0.2 * np.sin(2 * np.pi * f * 3.98 * tt) * np.exp(-tt * 5)
         + 0.1 * np.sin(2 * np.pi * f * 5.43 * tt) * np.exp(-tt * 8))
    s[:40] *= np.linspace(0, 1, 40)
    return s
bells = np.zeros(total)
def put(x, at, g):
    s = int(at * SR); e = min(total, s + len(x))
    if s < total: bells[s:e] += g * x[:e - s]
# intro motif (D hijaz flavour: D Eb F# G A)
for k, (m, at) in enumerate([(74, 0.6), (75, 1.3), (78, 2.0), (79, 2.7), (81, 3.4)]):
    put(bell(note(m)), at, 0.55 - 0.05 * k)
put(bell(note(62), 5), INTRO - 0.05, 0.5)
for i, lb in enumerate(line_breaks):
    put(bell(note([81, 77, 74, 79, 76][i])), INTRO + lb - 0.15, 0.32)
end = INTRO + len(voice) / SR
for m, at in [(74, 0.4), (69, 1.0), (66, 1.6), (62, 2.4)]:
    put(bell(note(m), 5), end + at, 0.45)
bells_st = np.stack([bells, bells]) * 0.6 + 0.6 * reverb(bells, rt60=3.5, seconds=5, seed=21)[:, :total]

# riser / shimmer swell into the voice
rise = spectral_filter(rng.standard_normal(total), lo=3000, hi=9000)
renv = np.zeros(total)
r0, r1 = int((INTRO - 3.0) * SR), vs
renv[r0:r1] = np.linspace(0, 1, r1 - r0) ** 3
renv[r1:r1 + int(0.4 * SR)] = np.linspace(1, 0, int(0.4 * SR))
rise *= renv

def norm(x): return x / (np.max(np.abs(x)) + 1e-9)
music = (0.55 * np.stack([norm(pad), norm(pad)]) +
         0.35 * reverb(norm(pad), rt60=3.0, seconds=4, seed=31)[:, :total] +
         0.30 * np.stack([norm(drone)] * 2) +
         0.05 * np.stack([norm(air), np.roll(norm(air), 3000)]))
music = norm(music) * 0.9

# ducking: lower the music under the voice
venv = np.convolve(np.abs(dry), np.ones(int(0.3 * SR)) / (0.3 * SR), mode="same")
venv = np.clip(venv / (np.percentile(venv[venv > 1e-4], 90) + 1e-9), 0, 1)
venv = np.convolve(venv, np.ones(int(0.25 * SR)) / (0.25 * SR), mode="same")
duck = 1 - 0.55 * venv

# global fades
gfade = np.ones(total)
fi, fo = int(1.5 * SR), int(4.5 * SR)
gfade[:fi] = np.linspace(0, 1, fi) ** 2
gfade[-fo:] = np.linspace(1, 0, fo) ** 1.5

music_level = 0.16
mix = voice_mix + music_level * music * duck + 0.22 * bells_st * duck + 0.035 * np.stack([rise, np.roll(rise, 900)])
mix *= gfade
mix /= np.max(np.abs(mix)) / 0.89

# voice only (effects without music) version too
vo = voice_mix * gfade
vo /= np.max(np.abs(vo)) / 0.89

ln = ["-af", "loudnorm=I=-16:TP=-1.0:LRA=11", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "320k"]
save(mix, sys.argv[1], ln)
save(vo, sys.argv[2], ln)
print("done", total / SR, "sec; line breaks:", [round(x + INTRO, 2) for x in line_breaks])
