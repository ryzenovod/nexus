import { useState } from 'react';
import { Gauge } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { money, kopeks } from '@/finance/ledger';
import { routes, tripAt } from './trip';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
function fuelPrice(input: string) {
  try {
    const price = kopeks(input);
    return price > 0 && price <= 1000000 ? price : null;
  } catch { return null; }
}

export function TripSimulator() {
  const [route, choose] = useState('Город');
  const [minute, seek] = useState(10);
  const [price, setPrice] = useState('');
  const samples = routes[route];
  const duration = samples.reduce((sum, segment) => sum + segment.minutes, 0);
  const trip = tripAt(samples, minute);
  const cost = fuelPrice(price);
  const metrics = [
    ['Пробег', number.format(trip.km) + ' км'],
    ['Моточасы', number.format(trip.hours) + ' ч'],
    ['Топливо', number.format(trip.litres) + ' л'],
    ['Средний расход', trip.per100 === null ? 'Пока нет пробега' : number.format(trip.per100) + ' л / 100 км'],
  ];
  return <Dialog>
    <DialogTrigger asChild><Button variant="outline" className="mt-5 h-11"><Gauge /> Симулятор поездки</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Симулятор поездки</DialogTitle>
        <DialogDescription>Глава 24. Пример на вымышленных показаниях. Расходы в бюджет не записываются.</DialogDescription>
      </DialogHeader>
      <div role="group" aria-label="Маршрут" className="flex flex-wrap gap-1">
        {Object.keys(routes).map(label => <Button key={label} aria-pressed={route === label}
          variant={route === label ? 'secondary' : 'ghost'} onClick={() => { choose(label); seek(0); }}>{label}</Button>)}
      </div>
      <div className="flex items-end justify-between gap-3 tabular-nums">
        <p className="text-4xl">{trip.speed} <span className="text-base text-zinc-400">км/ч</span></p>
        <span className="text-sm text-zinc-300">{minute} из {duration} мин</span>
      </div>
      <input className="h-9 w-full accent-zinc-200 focus-visible:ring-2 focus-visible:ring-ring" type="range"
        min={0} max={duration} value={minute} aria-label="Минута поездки" onChange={event => seek(Number(event.target.value))} />
      <dl className="grid grid-cols-2 gap-4 border-y border-zinc-800 py-5">
        {metrics.map(([name,value]) => <div key={name}>
          <dt className="text-sm text-zinc-400">{name}</dt><dd className="mt-1 text-lg tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <label className="grid gap-2 text-sm">Цена литра в ₽
        <Input inputMode="decimal" maxLength={9} className="h-11 text-base" value={price} onChange={event => setPrice(event.target.value)} />
      </label>
      {price && (cost ? <output>Стоимость топлива {money(Math.round(cost * trip.litres))}</output>
        : <p role="alert" className="text-sm text-red-300">Укажи цену от 0,01 до 10 000 ₽.</p>)}
    </DialogContent>
  </Dialog>;
}
