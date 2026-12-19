import type { RecordSource } from '../lib/types'

export function SourceBadge({ source }: { source: RecordSource }) {
  return (
    <span className={`source-badge source-${source}`}>
      {source === 'sheet' ? 'Sheet' : 'Manual'}
    </span>
  )
}
