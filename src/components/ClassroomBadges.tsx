import { Download, Eye, FlaskConical } from 'lucide-react'
import type { ClassroomView } from '../lib/useClassroom'
import { domainLabels } from '../lib/messages'
import { Badge } from './ui'

export function ClassroomBadges({ view }: { view: ClassroomView }) {
  const { classroom, offlineReady } = view
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge>{domainLabels[classroom.subjectDomain] ?? classroom.subjectDomain}</Badge>
      {classroom.mode === 'demo' && (
        <Badge tone="accent">
          <FlaskConical size={12} aria-hidden /> Lớp mẫu
        </Badge>
      )}
      {classroom.mode !== 'demo' && classroom.readOnly && (
        <Badge tone="warn">
          <Eye size={12} aria-hidden /> Chỉ xem - Lưu tiến độ trên máy
        </Badge>
      )}
      {offlineReady && (
        <Badge tone="good">
          <Download size={12} aria-hidden /> Học được offline
        </Badge>
      )}
    </div>
  )
}
