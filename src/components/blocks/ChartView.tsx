import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { VisualDiagramBlock } from '../../schemas'

/** Heavy: load through React.lazy. */

type ChartSpec = NonNullable<VisualDiagramBlock['chart_spec']>

/** Fixed order, never cycled: a ninth series shares the neutral color. */
const colorAt = (i: number) => (i < 8 ? `var(--chart-${i + 1})` : 'var(--color-muted)')

const tooltip = (
  <Tooltip
    contentStyle={{
      background: 'var(--color-card)',
      border: '1px solid var(--color-line)',
      borderRadius: 8,
      color: 'var(--color-ink)',
    }}
    itemStyle={{ color: 'var(--color-ink)' }}
    cursor={{ fill: 'var(--color-soft)', stroke: 'var(--color-line)' }}
  />
)
const tick = { fill: 'var(--color-muted)', fontSize: 12 }
const inkLabel = (value: unknown) => <span className="text-sm text-ink">{String(value)}</span>

export default function ChartView({ spec, alt }: { spec: ChartSpec; alt: string }) {
  return (
    <>
      <div role="img" aria-label={alt} className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <Chart spec={spec} />
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 text-muted">Xem bảng số liệu</summary>
        <DataTable spec={spec} />
      </details>
    </>
  )
}

function Chart({ spec }: { spec: ChartSpec }) {
  const { chart_type: type, data, x_key: xKey, series } = spec
  // Recharts sorts legends by name unless told not to; keep the order of the series.
  const legend = series.length > 1 && <Legend formatter={inkLabel} itemSorter={null} />
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--color-line)" />
      <XAxis dataKey={xKey} tick={tick} tickLine={false} axisLine={{ stroke: 'var(--color-line)' }} />
      <YAxis tick={tick} tickLine={false} axisLine={false} width="auto" />
    </>
  )
  switch (type) {
    case 'bar':
      return (
        <BarChart data={data} barGap={2}>
          {axes}
          {tooltip}
          {legend}
          {series.map((s, i) => (
            <Bar
              key={s.data_key}
              dataKey={s.data_key}
              name={s.label}
              fill={s.color ?? colorAt(i)}
              radius={[4, 4, 0, 0]}
              maxBarSize={48}
            />
          ))}
        </BarChart>
      )
    case 'line':
      return (
        <LineChart data={data}>
          {axes}
          {tooltip}
          {legend}
          {series.map((s, i) => (
            <Line
              key={s.data_key}
              dataKey={s.data_key}
              name={s.label}
              stroke={s.color ?? colorAt(i)}
              strokeWidth={2}
              dot={{ r: 4 }}
            />
          ))}
        </LineChart>
      )
    case 'radar':
      return (
        <RadarChart data={data}>
          <PolarGrid stroke="var(--color-line)" />
          <PolarAngleAxis dataKey={xKey} tick={tick} />
          <PolarRadiusAxis angle={90} tick={tick} axisLine={false} />
          {tooltip}
          {legend}
          {series.map((s, i) => (
            <Radar
              key={s.data_key}
              dataKey={s.data_key}
              name={s.label}
              stroke={s.color ?? colorAt(i)}
              strokeWidth={2}
              fill={s.color ?? colorAt(i)}
              fillOpacity={0.15}
            />
          ))}
        </RadarChart>
      )
    case 'pie': {
      const value = series[0]?.data_key ?? ''
      return (
        <PieChart>
          {tooltip}
          <Legend formatter={inkLabel} itemSorter={null} />
          <Pie
            data={data.map((row, i) => ({ ...row, fill: colorAt(i) }))}
            dataKey={value}
            nameKey={xKey}
            stroke="var(--color-card)"
            strokeWidth={2}
            label={{ fill: 'var(--color-ink)', fontSize: 12 }}
          />
        </PieChart>
      )
    }
  }
}

function DataTable({ spec: { data, x_key: xKey, series } }: { spec: ChartSpec }) {
  const cell = 'border-b border-line px-3 py-2 text-left'
  return (
    <div className="overflow-x-auto">
      <table className="w-full tabular-nums">
        <thead>
          <tr>
            <th className={cell}>{xKey}</th>
            {series.map((s) => (
              <th key={s.data_key} className={cell}>
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, i) => (
            <tr key={i}>
              <td className={cell}>{row[xKey]}</td>
              {series.map((s) => (
                <td key={s.data_key} className={cell}>
                  {row[s.data_key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
