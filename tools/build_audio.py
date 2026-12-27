"""Сборка assets/audio/ из references/audio_for_assets/.

Запуск: python tools/build_audio.py
Источники не меняются. Громкость, обрезка, моно/стерео, частота и петли правятся здесь.

Правила микса:
- SFX: моно, 44.1 кГц, пик -6 дБFS (искра -14), лишние хвосты обрезаны, на конце плавный спад.
- Фоновые петли: стерео, RMS -36/-32/-30 дБ, кроссфейд 2 с, пик не выше -6 дБ.
- Музыка: офис RMS -24 дБ (петля, кроссфейд 2.5 с); песенка RMS -26 дБ без петли (играет один раз).
"""
import math
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

try:
    import imageio_ffmpeg
except ImportError:  # pragma: no cover
    imageio_ffmpeg = None


def write_ogg(data, sr, out_path, quality=5):
    """OGG Vorbis через ffmpeg (libsndfile не тянет длинные файлы)."""
    data = np.ascontiguousarray(data.astype(np.float32))
    tmp_dir = tempfile.mkdtemp(prefix="audio_build_")
    wav = os.path.join(tmp_dir, "in.wav")
    sf.write(wav, data, sr, subtype="FLOAT")
    if imageio_ffmpeg is None:
        raise RuntimeError("Нужен ffmpeg: pip install imageio-ffmpeg")
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-i", wav,
           "-c:a", "libvorbis", "-q:a", str(quality), out_path]
    subprocess.run(cmd, check=True)
    os.remove(wav)
    os.rmdir(tmp_dir)


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "references", "audio_for_assets")
OUT = os.path.join(ROOT, "assets", "audio")

# (источник, результат, пик в дБFS, макс. длительность в с (0 = без ограничения), спад в конце в с)
SFX = [
    ("звук похожий на взаимодействие с бумагой (Короткое).ogg", "sfx-paper.ogg", -6.0, 0.0, 0.03),
    ("Типо перелистывание бумаги.ogg", "sfx-page.ogg", -6.0, 0.0, 0.04),
    ("звуки подписи или штрихи карандашом.ogg", "sfx-pencil.ogg", -6.3, 0.0, 0.06),
    ("штамп.ogg", "sfx-stamp.ogg", -1.0, 0.0, 0.04),
    ("Или штамт или просто закрытие шкавфика.ogg", "sfx-drawer.ogg", -6.0, 0.0, 0.05),
    ("вскрытие конвертика.ogg", "sfx-envelope.ogg", -6.0, 0.0, 0.04),
    ("звук буль и после колокольчик.ogg", "sfx-letter.ogg", -6.0, 0.0, 0.05),
    ("Более ярковыражанное перелиставние бумаги или листа.ogg", "sfx-wrap.ogg", -6.0, 0.0, 0.04),
    ("мягкий но звонкий звук колокольчика.ogg", "sfx-gift.ogg", -6.0, 0.9, 0.35),
    ("колокольчик с долгим хвостом 3.2 сек или два разных тона колокольчика.ogg", "sfx-bell.ogg", -9.0, 1.9, 0.8),
    ("1 колокольчик с довольно долхим хвостом, посла два раза колокольчик с довольно длинным хвовостом.ogg", "sfx-doorbell.ogg", -6.0, 2.6, 0.9),
    ("4 шага (для анимации входа в здание).ogg", "sfx-steps.ogg", -6.0, 0.0, 0.06),
    ("стук в дверь.ogg", "sfx-knock.ogg", -6.0, 0.0, 0.08),
    ("верная сверка или успешное действие.ogg", "sfx-success.ogg", -6.0, 0.0, 0.05),
    ("Нет или звук (неправильного) решения.ogg", "sfx-error.ogg", -6.0, 0.0, 0.04),
    ("Одиночный щелчок-искра.ogg", "sfx-crackle.ogg", -14.0, 0.0, 0.02),
]

# (источник, результат, целевой RMS в дБFS, кроссфейд в секундах (0 = без петли),
#  спад в начале и в конце в секундах — для плавного стыка петли)
LOOPS = [
    ("Звук офиса.ogg", "loop-office.ogg", -39.5, 2.0, 1.0, 1.2),
    ("звуки метели за окном.ogg", "loop-wind.ogg", -32.0, 2.0, 1.0, 1.2),
    # Печь — главный звук финальной комнаты, ей поднят потолок пика.
    ("финальная комната. гул, потрескивание польеня.ogg", "loop-fire.ogg", -31.0, 2.0, 0.0, 0.0, -2.0),
    ("Основа музыки под фон 1-2 день и так же 3.ogg", "music-office.ogg", -25.0, 2.5, 0.0, 0.0),
    ("Короткая новогодня песенка (не на фон скорее всего).ogg", "music-winter.ogg", -31.0, 0.0, 0.0, 0.0),
]

PEAK_CEIL_DB = -6.0
OUT_SR = 44100


def db(x):
    return 20.0 * math.log10(max(float(x), 1e-12))


def load(name, mono):
    data, sr = sf.read(os.path.join(SRC, name), always_2d=True)
    data = data.astype(np.float64)
    if mono:
        data = data.mean(axis=1, keepdims=True)
    return data, sr


def resample(data, sr):
    if sr == OUT_SR:
        return data, sr
    n_out = int(round(data.shape[0] * OUT_SR / sr))
    x_old = np.linspace(0.0, 1.0, data.shape[0], endpoint=False)
    x_new = np.linspace(0.0, 1.0, n_out, endpoint=False)
    out = np.empty((n_out, data.shape[1]), dtype=np.float64)
    for c in range(data.shape[1]):
        out[:, c] = np.interp(x_new, x_old, data[:, c])
    return out, OUT_SR


def trim_edges(data, sr):
    """Срезает тишину в начале и хвост ниже -40 дБ от пика."""
    peak = float(np.max(np.abs(data)))
    if peak <= 0:
        return data
    mono = np.abs(data).max(axis=1)
    start_thr = peak * 10 ** (-50 / 20.0)
    idx = np.where(mono > start_thr)[0]
    if not len(idx):
        return data
    start = max(0, idx[0] - int(0.004 * sr))
    end_thr = peak * 10 ** (-40 / 20.0)
    tail = np.where(mono > end_thr)[0]
    end = min(len(data), (tail[-1] if len(tail) else idx[-1]) + int(0.02 * sr))
    return data[start:end]


def apply_fades(data, sr, fade_in_sec, fade_out_sec):
    n = data.shape[0]
    fi = min(int(fade_in_sec * sr), n // 2)
    fo = min(int(fade_out_sec * sr), n)
    if fi > 0:
        data[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    if fo > 0:
        data[n - fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    return data


def scale_to_peak(data, peak_db):
    peak = float(np.max(np.abs(data)))
    if peak <= 0:
        return data, 0.0
    gain = 10 ** (peak_db / 20.0) / peak
    return data * gain, gain


def scale_to_rms(data, rms_db, peak_ceil_db=None):
    rms = float(np.sqrt(np.mean(data ** 2)))
    if rms <= 0:
        return data, 0.0
    gain = 10 ** (rms_db / 20.0) / rms
    peak_after = float(np.max(np.abs(data))) * gain
    ceil = 10 ** ((PEAK_CEIL_DB if peak_ceil_db is None else peak_ceil_db) / 20.0)
    if peak_after > ceil:
        gain *= ceil / peak_after
    return data * gain, gain


def loop_crossfade(data, sr, xf_sec):
    x = int(round(xf_sec * sr))
    n = data.shape[0]
    if x * 2 >= n:
        x = n // 4
    if x <= 0:
        return data
    t = np.linspace(0.0, 1.0, x, endpoint=False)
    fade_in = np.sin(t * math.pi / 2.0)[:, None]
    fade_out = np.cos(t * math.pi / 2.0)[:, None]
    out = np.empty((n - x, data.shape[1]), dtype=np.float64)
    out[:x] = data[:x] * fade_in + data[n - x:] * fade_out
    out[x:] = data[x:n - x]
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    missing = []
    for src, dst, peak_db, max_dur, fade_out in SFX:
        if not os.path.exists(os.path.join(SRC, src)):
            missing.append(src)
            continue
        data, sr = load(src, mono=True)
        data, sr = resample(data, sr)
        data = trim_edges(data, sr)
        if max_dur > 0 and data.shape[0] > int(max_dur * sr):
            data = data[:int(max_dur * sr)]
        data = apply_fades(data, sr, 0.003, fade_out)
        data, gain = scale_to_peak(data, peak_db)
        out_path = os.path.join(OUT, dst)
        write_ogg(data, sr, out_path, quality=5)
        total += os.path.getsize(out_path)
        print(f"SFX   {dst:20s} {data.shape[0]/sr:5.2f}s  peak {db(np.max(np.abs(data))):6.1f} dB  gain {db(gain):+5.1f} dB  {os.path.getsize(out_path)/1024:5.1f} KB  <- {src}")
    for entry in LOOPS:
        src, dst, rms_db, xf, fade_in, fade_out = entry[:6]
        peak_ceil = entry[6] if len(entry) > 6 else None
        if not os.path.exists(os.path.join(SRC, src)):
            missing.append(src)
            continue
        data, sr = load(src, mono=False)
        data, sr = resample(data, sr)
        if xf > 0:
            data, gain = scale_to_rms(data, rms_db, peak_ceil)
            data = loop_crossfade(data, sr, xf)
            if fade_in > 0 or fade_out > 0:
                data = apply_fades(data, sr, fade_in, fade_out)
        else:
            # не петля: обрезаем тишину, аккуратно гасим хвост, без кроссфейда
            data = trim_edges(data, sr)
            data = apply_fades(data, sr, 0.02, 0.08)
            data, gain = scale_to_rms(data, rms_db)
        out_path = os.path.join(OUT, dst)
        write_ogg(data, sr, out_path, quality=4)
        total += os.path.getsize(out_path)
        print(f"LOOP  {dst:20s} {data.shape[0]/sr:6.2f}s  rms {db(np.sqrt(np.mean(data**2))):6.1f} dB  peak {db(np.max(np.abs(data))):6.1f} dB  gain {db(gain):+5.1f} dB  {os.path.getsize(out_path)/1024:6.1f} KB  <- {src}")
    print(f"TOTAL {total/1024/1024:.2f} MB")
    if missing:
        print("MISSING:", missing)
        sys.exit(1)


if __name__ == "__main__":
    main()
