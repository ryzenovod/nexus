export type Segment = { minutes: number; speed: number; litresPerHour: number };

// Synthetic, piecewise-constant samples. No vehicle identifiers or model specifications.
export const routes: Record<string, Segment[]> = {
  'Город': [
    { minutes: 5, speed: 0, litresPerHour: 1.2 }, { minutes: 10, speed: 24, litresPerHour: 3 },
    { minutes: 5, speed: 0, litresPerHour: 0.9 }, { minutes: 15, speed: 40, litresPerHour: 4 },
    { minutes: 5, speed: 12, litresPerHour: 2 },
  ],
  'За городом': [
    { minutes: 10, speed: 30, litresPerHour: 3 }, { minutes: 35, speed: 84, litresPerHour: 6 },
    { minutes: 10, speed: 66, litresPerHour: 5.4 }, { minutes: 5, speed: 24, litresPerHour: 3 },
  ],
};

export function tripAt(samples: Segment[], minute: number) {
  let minutes = 0, km = 0, litres = 0, speed = 0;
  for (const sample of samples) {
    const n = Math.min(sample.minutes, Math.max(minute - minutes, 0));
    km += sample.speed * n / 60;
    litres += sample.litresPerHour * n / 60;
    minutes += n;
    if (n < sample.minutes) { speed = sample.speed; break; }
  }
  return { minutes, km, litres, speed, hours: minutes / 60, per100: km ? litres * 100 / km : null };
}
