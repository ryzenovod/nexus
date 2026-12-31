import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money } from '@/finance/ledger';

export default function MonthlyChart({ months }: { months: { month: string; amount: number }[] }) {
  return <ResponsiveContainer width="100%" height="100%">
    <BarChart data={months}><CartesianGrid strokeDasharray="3 3" stroke="#303036" vertical={false} />
      <XAxis dataKey="month" tick={{ fill: '#a1a1aa', fontSize: 11 }} /><YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} />
      <Tooltip formatter={value => money(Math.round(Number(value ?? 0)))} />
      <Bar name="Расходы" isAnimationActive={false} dataKey="amount" fill="#a1a1aa" radius={[5, 5, 0, 0]} />
    </BarChart>
  </ResponsiveContainer>;
}
