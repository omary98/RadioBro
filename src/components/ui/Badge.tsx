import { cn } from '@/lib/utils/cn'
import type { ArticleStatus, LabelType, VerificationStatus, DraftFactStatus } from '@/types/database'

interface BadgeProps {
  children: React.ReactNode
  className?: string
  variant?: 'default' | 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'teal' | 'sky' | 'pink' | 'orange' | 'indigo' | 'rose' | 'yellow' | 'purple'
  size?: 'xs' | 'sm'
}

const variantMap: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'bg-slate-100 text-slate-600 border border-slate-200',
  slate: 'bg-slate-100 text-slate-600 border border-slate-200',
  green: 'bg-green-50 text-green-700 border border-green-200',
  amber: 'bg-amber-50 text-amber-700 border border-amber-200',
  red: 'bg-red-50 text-red-700 border border-red-200',
  blue: 'bg-blue-50 text-blue-700 border border-blue-200',
  violet: 'bg-violet-50 text-violet-700 border border-violet-200',
  teal: 'bg-teal-50 text-teal-700 border border-teal-200',
  sky: 'bg-sky-50 text-sky-700 border border-sky-200',
  pink: 'bg-pink-50 text-pink-700 border border-pink-200',
  orange: 'bg-orange-50 text-orange-700 border border-orange-200',
  indigo: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  rose: 'bg-rose-50 text-rose-700 border border-rose-200',
  yellow: 'bg-yellow-50 text-yellow-700 border border-yellow-200',
  purple: 'bg-purple-50 text-purple-700 border border-purple-200',
}

export function Badge({ children, className, variant = 'default', size = 'xs' }: BadgeProps) {
  return (
    <span className={cn(
      'inline-flex items-center font-medium rounded',
      size === 'xs' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5',
      variantMap[variant],
      className,
    )}>
      {children}
    </span>
  )
}

export function StatusBadge({ status }: { status: ArticleStatus }) {
  const map: Record<ArticleStatus, { label: string; variant: BadgeProps['variant'] }> = {
    draft: { label: 'Draft', variant: 'slate' },
    review: { label: 'Review', variant: 'amber' },
    published: { label: 'Published', variant: 'green' },
    archived: { label: 'Archived', variant: 'default' },
  }
  const { label, variant } = map[status]
  return <Badge variant={variant}>{label}</Badge>
}

export function LabelBadge({ label }: { label: LabelType }) {
  const map: Record<LabelType, { text: string; cls: string }> = {
    high_yield: { text: 'High Yield', cls: 'label-high-yield' },
    pitfall: { text: 'Pitfall', cls: 'label-pitfall' },
    emergency: { text: 'Emergency', cls: 'label-emergency' },
    classic_sign: { text: 'Classic Sign', cls: 'label-classic-sign' },
    differential: { text: 'Differential', cls: 'label-differential' },
    reporting: { text: 'Reporting', cls: 'label-reporting' },
    protocol: { text: 'Protocol', cls: 'label-protocol' },
    management: { text: 'Management', cls: 'label-management' },
    pediatric: { text: 'Pediatric', cls: 'label-pediatric' },
    adult: { text: 'Adult', cls: 'label-adult' },
    anatomy: { text: 'Anatomy', cls: 'label-anatomy' },
    procedure: { text: 'Procedure', cls: 'label-procedure' },
    complication: { text: 'Complication', cls: 'label-complication' },
    mimic: { text: 'Mimic', cls: 'label-mimic' },
  }
  const { text, cls } = map[label] || { text: label, cls: 'label-default' }
  return <span className={cls}>{text}</span>
}

export function VerificationBadge({ status }: { status: VerificationStatus | DraftFactStatus }) {
  const map: Record<string, { text: string; cls: string }> = {
    supported: { text: 'Supported', cls: 'status-supported' },
    needs_review: { text: 'Review', cls: 'status-needs-review' },
    unsupported: { text: 'Unsupported', cls: 'status-unsupported' },
    conflict: { text: 'Conflict', cls: 'status-conflict' },
    duplicate_candidate: { text: 'Duplicate?', cls: 'status-duplicate' },
    approved: { text: 'Approved', cls: 'status-supported' },
    rejected: { text: 'Rejected', cls: 'status-unsupported' },
  }
  const { text, cls } = map[status] || { text: status, cls: '' }
  return <span className={cls}>{text}</span>
}
