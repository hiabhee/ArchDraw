"""Generate the 60-second ArchDrawLive stereo effects stem from video/."""
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

rate = 48000
mix = np.zeros((60 * rate, 2))
rng = np.random.default_rng(42)
tau = 2 * np.pi


def emit(start, wave, db, pan=0):
    i = round(start * rate)
    angle = (1 + np.asarray(pan)) * np.pi / 4
    audio = wave * (10 ** (db / 20) / max(abs(wave).max(), 1e-9))
    mix[i:i+len(wave)] += np.stack((audio*np.cos(angle), audio*np.sin(angle)), axis=1)


def noise(t, low, high):
    return sosfilt(butter(2, [low, high], 'bandpass', fs=rate, output='sos'),
                   rng.normal(size=len(t)))


def key(at, pan, db, heavy=False):
    # Key travel, case resonance and a lighter release.
    t = np.arange(4800) / rate
    pitch = rng.uniform(420, 630) * (.65 if heavy else 1)
    for offset, gain in [(0, db), (.046, db-9)]:
        body = np.sin(tau*pitch*t) + .55*np.sin(tau*pitch*2.62*t)
        tap = body*np.exp(-t*105) + 4*noise(t, 1450, 6500)*np.exp(-t*290)
        emit(at+offset, tap*np.minimum(1, t*1700), gain, pan)


def bell(at, note, db, pan=0, decay=.19):
    t = np.arange(int(6*decay*rate))/rate
    phase = tau * 440 * 2**((note-69)/12) * t
    wave = np.sin(phase) + .26*np.sin(2.01*phase)*np.exp(-t*12)
    wave *= np.exp(-t/decay)*(1-np.exp(-t*230))
    emit(at, wave, db, pan)
    emit(at+.105, wave, db-15, -pan)


def sweep(at, db, direction=1):
    t = np.arange(rate)/rate
    wind = noise(t, 150, 920) + .17*noise(t, 1200, 4500)
    wind *= np.sin(np.pi*t)**5
    emit(at-.55, wind, db, direction*(t-.5)*1.35)
    u = t[:rate//2]
    hit = np.sin(tau*(66*u + 2.6*(1-np.exp(-40*u))))
    emit(at+.04, hit*np.exp(-u*14), db-1)


# Five windows arrive in their screen positions.
for i, pan in enumerate([-.6, 0, .6, -.3, .3]):
    key(.18+i*.34, pan, -24, True)
    for j in range(7):
        key(.48+i*.34+j*.084+rng.uniform(-.016,.016), pan, rng.uniform(-34,-28))
for i, cut in enumerate([7, 13, 24, 29, 51, 55]):
    sweep(cut, -21 if cut in (7,29,55) else -26, (-1)**i)
for i, note in enumerate([69,76,81]):
    bell(7.08+i*.12, note, -28, (i-1)*.26)

# SetupTerminal types 11 characters/s, then accepts choice 1.
for i in range(1,18):
    key(13.18+i/11, rng.uniform(-.16,.16), rng.uniform(-25,-20))
key(14.98, .1, -18, True)
key(17, -.12, -21)
key(17.38, .13, -19, True)
for i, note in enumerate([72,76,79]):
    bell(17.95+i*.47, note, -30, decay=.085)
bell(21.2, 76, -25)
bell(21.37, 81, -26)
for i in range(18):
    key(24.05+i/19, -.42 if i%2 else .42, rng.uniform(-32,-25))

# Routes, permission queue, publication, then the history click.
for at, pan in [(31.95,.15),(33,.65),(33.8,.4)]:
    key(at, pan, -28)
for at, note, pan in [(34,72,-.2),(35,76,.2)]:
    bell(at, note, -25, pan)
    bell(at+.14, note+5, -28, pan)
sweep(40.3,-27)
bell(40.48, 76, -26)
bell(40.65, 81, -26)
key(45,.14,-18)
sweep(45.45,-29)
for i, note in enumerate([57,64,72,76,81]):
    bell(56.65+i*.142, note, -24-i, (i-2)*.17, .41)

mix *= 10 ** (5 / 20)
assert np.abs(mix).max() < 1
wavfile.write("public/launch-sfx.wav",rate,np.round(mix*32767).astype(np.int16))
