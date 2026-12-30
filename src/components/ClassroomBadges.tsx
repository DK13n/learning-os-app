import { Download, Eye, Pause } from 'lucide-react'
import { classKind } from '../lib/classKind'
import type { ClassroomView } from '../lib/useClassroom'
import { domainLabels, tagLabel } from '../lib/messages'
import { Badge } from './ui'

export function ClassroomBadges({ view }: { view: ClassroomView }) {
  const { classroom, offlineReady } = view
  const kind = classKind(classroom)
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge>{domainLabels[classroom.subjectDomain] ?? tagLabel(classroom.subjectDomain)}</Badge>
      <Badge tone="accent">
        <kind.Icon size={12} aria-hidden /> {kind.label}
      </Badge>
      {classroom.cloud?.isPaused && (
        <Badge tone="warn">
          <Pause size={12} aria-hidden /> Tạm dừng cập nhật
        </Badge>
      )}
      {Boolean(classroom.cloud?.toReview) && (
        <Badge tone="warn">{classroom.cloud?.toReview} góp ý chờ duyệt</Badge>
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
