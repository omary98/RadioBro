import { useEffect, useState } from 'react'
import { Layers, Edit3 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { ArticleType } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils/cn'

export function TemplatesPage() {
  const { user } = useAuthStore()
  const [types, setTypes] = useState<ArticleType[]>([])
  const [selected, setSelected] = useState<ArticleType | null>(null)
  const [loading, setLoading] = useState(true)
  const [editModal, setEditModal] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', description: '', color: '#64748b' })
  const [saving, setSaving] = useState(false)

  useEffect(() => { loadTypes() }, [user])

  async function loadTypes() {
    setLoading(true)
    const { data } = await supabase.from('article_types').select('*').eq('user_id', user!.id).order('name')
    if (data) { setTypes(data); if (!selected && data.length) setSelected(data[0]) }
    setLoading(false)
  }

  function openEdit(type: ArticleType) {
    setEditForm({ name: type.name, description: type.description || '', color: type.color })
    setEditModal(true)
  }

  async function saveEdit() {
    if (!selected) return
    setSaving(true)
    const { error } = await supabase.from('article_types').update({
      name: editForm.name, description: editForm.description, color: editForm.color,
    }).eq('id', selected.id)
    if (error) { toast.error('Save failed'); } else {
      toast.success('Template updated')
      setEditModal(false)
      loadTypes()
    }
    setSaving(false)
  }

  const topLevel = selected?.template_sections?.filter(s => !s.parent_key).sort((a, b) => a.order - b.order) || []
  const getChildren = (key: string) => selected?.template_sections?.filter(s => s.parent_key === key).sort((a, b) => a.order - b.order) || []

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Templates"
        description="View and manage article type templates and their section structures"
      />

      <div className="flex min-h-[calc(100vh-73px)]">
        {/* Type list */}
        <div className="w-64 shrink-0 border-r border-slate-200 bg-white">
          <div className="p-3 space-y-1">
            {loading ? <p className="text-sm text-slate-400 p-2">Loading…</p> : types.map(type => (
              <button
                key={type.id}
                onClick={() => setSelected(type)}
                className={cn(
                  'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm transition-colors',
                  selected?.id === type.id ? 'bg-slate-100 text-slate-900 font-medium' : 'text-slate-600 hover:bg-slate-50'
                )}
              >
                <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: type.color }} />
                <span className="truncate">{type.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Detail */}
        <div className="flex-1 p-6">
          {!selected ? (
            <EmptyState icon={<Layers className="w-6 h-6" />} title="Select a template" />
          ) : (
            <div className="max-w-2xl space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: selected.color }} />
                    <h2 className="text-base font-semibold text-slate-900">{selected.name}</h2>
                  </div>
                  {selected.description && <p className="text-sm text-slate-500 mt-1">{selected.description}</p>}
                </div>
                <Button variant="secondary" size="sm" onClick={() => openEdit(selected)} icon={<Edit3 className="w-3.5 h-3.5" />}>
                  Edit
                </Button>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
                  Template Sections ({selected.template_sections?.length || 0})
                </p>
                <div className="space-y-1">
                  {topLevel.map((section, i) => {
                    const children = getChildren(section.key)
                    return (
                      <div key={section.key}>
                        <div className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-slate-50">
                          <span className="w-5 text-xs text-slate-300 font-mono">{i + 1}</span>
                          <span className="text-sm font-medium text-slate-700">{section.title}</span>
                          <span className="text-[10px] text-slate-300 ml-auto font-mono">{section.key}</span>
                        </div>
                        {children.map((child, j) => (
                          <div key={child.key} className="flex items-center gap-2 py-1 px-2 ml-6 rounded hover:bg-slate-50">
                            <span className="w-5 text-[10px] text-slate-300 font-mono">{i + 1}.{j + 1}</span>
                            <span className="text-xs text-slate-600">{child.title}</span>
                            <span className="text-[10px] text-slate-300 ml-auto font-mono">{child.key}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={editModal}
        onClose={() => setEditModal(false)}
        title="Edit Template"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditModal(false)}>Cancel</Button>
            <Button size="sm" onClick={saveEdit} loading={saving}>Save</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input label="Name" value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} />
          <Textarea label="Description" value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} rows={2} />
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-slate-700">Color</label>
            <input type="color" value={editForm.color} onChange={e => setEditForm(f => ({ ...f, color: e.target.value }))} className="w-8 h-8 rounded border border-slate-200 cursor-pointer" />
          </div>
          <p className="text-xs text-slate-400">
            Template sections are defined in the app and cannot be changed here. Future versions will support section editing.
          </p>
        </div>
      </Modal>
    </div>
  )
}
