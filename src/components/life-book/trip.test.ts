import { expect, it } from 'vitest';
import { tripAt, routes } from './trip';

it('counts engine hours at idle without dividing by zero', () => {
  const trip = tripAt(routes['Город'], 3);
  expect(trip.km).toBe(0);
  expect(trip.hours).toBeCloseTo(0.05);
  expect(trip.litres).toBeCloseTo(0.06);
  expect(trip.per100).toBeNull();
});
it('integrates partial samples and caps playback at the end of the route', () => {
  expect(tripAt(routes['Город'], 10).km).toBe(2);
  const city = tripAt(routes['Город'], 1000);
  expect(city.km).toBe(15);
  expect(city.minutes).toBe(40);
  expect(tripAt(routes['За городом'], 60).hours).toBe(1);
});
