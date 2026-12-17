// Original 16-second ambient loop. Four measured pulses under a suspended chord.
import { spawnSync } from 'node:child_process'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
const rate = 44100,
  seconds = 16,
  n = rate * seconds
const track = new Float32Array(n * 2)
let seed = 737
const noise = () => {
  seed = (48271 * seed) % 2147483647
  return (seed / 2147483647) * 2 - 1
}
const tau = Math.PI * 2
function voice(when, length, hz, level, pan, attack, falloff, vibrato = 0) {
  const phase = noise() * Math.PI
  for (let i = 0; i < rate * length; i++) {
    const t = i / rate
    const j = ((Math.round(when * rate) + i) % n) * 2
    const env = Math.min(1, t / attack) ** 1.25 * Math.min(1, (length - t) / 1.8) * Math.exp(-t * falloff)
    const x = tau * t * hz + phase + vibrato * Math.sin(t * 2)
    const v = (Math.sin(x) + 0.18 * Math.sin(x * 2.001) + 0.045 * Math.sin(x * 3)) * level * env
    track[j] += v * Math.sqrt(1 - pan)
    track[j + 1] += v * Math.sqrt(pan)
  }
}
for (let k = 0; k < 2; k++) {
  const start = k * 8
  const notes = k
    ? [43.65, 87.31, 130.81, 174.61, 220, 261.63, 329.63]
    : [36.71, 73.42, 110, 146.83, 220, 261.63, 329.63]
  notes.forEach((hz, i) => {
    for (let s = -1; s <= 1; s += 2)
      voice(
        start - 0.55 + i * 0.14,
        10.5,
        hz * (1 + s * 0.0016),
        0.11 / (1 + i * 0.37),
        0.5 + s * 0.29,
        1.3 + i * 0.23,
        0.074,
        0.13,
      )
  })
  for (let m = 0; m < 4; m++) {
    voice(start + m * 2, 1.94, notes[1], 0.095, 0.5, 0.1, 1.94)
    voice(start + m * 2 + 0.37, 1.4, notes[2], 0.044, 0.56, 0.08, 2.5)
  }
}
for (const [time, hz] of [
  [0.56, 440],
  [2.1, 659.25],
  [3.42, 587.33],
  [5.35, 880],
  [6.4, 659.25],
  [8.5, 523.25],
  [11.3, 659.25],
  [12.41, 440],
  [14.23, 329.63],
]) {
  for (let echo = 0; echo < 5; echo++)
    voice(time + echo * 0.394, 4.5, hz, 0.049 * 0.58 ** echo, echo % 2 ? 0.19 : 0.68, 0.084, 0.84, 0.13)
}
let air = 0
for (let i = 0; i < n; i++) {
  air = 0.985 * air + 0.015 * noise()
  const wind = air * (0.09 + 0.08 * Math.sin((tau * 2 * i) / n))
  track[2 * i] = Math.tanh(track[2 * i] + wind)
  track[2 * i + 1] = Math.tanh(track[2 * i + 1] + wind)
}
const result = spawnSync(
  ffmpeg.path,
  [
    '-v',
    'error',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '2',
    '-i',
    '-',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '160k',
    '-y',
    'public/film/signal.mp3',
  ],
  { input: Buffer.from(track.buffer) },
)
if (result.status !== 0) throw new Error(result.stderr.toString())
