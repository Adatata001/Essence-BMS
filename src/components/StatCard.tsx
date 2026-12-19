import type { ReactNode } from 'react'
import { Line, LineChart, ResponsiveContainer } from 'recharts'

interface StatCardProps {
  label: string
  value: string
  hint: string
  icon: ReactNode
  tone?: 'teal' | 'blue' | 'amber' | 'purple' | 'rose'
  spark?: number[]
}

const toneColors = {
  teal: '#0d9488',
  blue: '#2563eb',
  amber: '#d97706',
  purple: '#7c3aed',
  rose: '#e11d48',
}

export function StatCard({ label, value, hint, icon, tone = 'teal', spark }: StatCardProps) {
  const sparkData = (spark ?? []).map((point, index) => ({ index, point }))

  return (
    <div className={`stat-card stat-${tone}`}>
      <div className="stat-card-top">
        <div className="stat-icon">{icon}</div>
        {sparkData.length > 1 && (
          <div className="stat-spark">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sparkData}>
                <Line
                  type="monotone"
                  dataKey="point"
                  stroke={toneColors[tone]}
                  strokeWidth={2.4}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      <p className="stat-label">{label}</p>
      <h3>{value}</h3>
      <p className="stat-hint">{hint}</p>
    </div>
  )
}
