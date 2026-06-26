import { useEffect, useState } from 'react'
import { Plus, Tags, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { Tag } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal, ConfirmModal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import toast from 'react-hot-toast'

const TAG_CATEGORIES = ['', 'System', 'Modality', 'Emergency', 'Procedure', 'Anatomy', 'Pathology', 'Sign', 'Other']

export function TagsPage() {
  const { user } = useAuthStore()
  const [tags, setTags] = useState<Tag[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [deleteTag, setDeleteTag] = useState<Tag | null>(null)
  const [form, setForm] = useState({ name: '', category: '', color: '#64748b' })
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState('')

  useEffect(() => { loadTags() }, [user])

  async function loadTags() {
    setLoading(true)
    const { data } = await supabase.from('tags').select('*').eq('user_id', user!.id).order('name')
    if (data) setTags(data)
    setLoading(false)
  }

  async function saveTag() {
    if (!form.name.trim()) { toast.error('Tag name is required'); return }
    setSaving(true)
    const { error } = await supabase.from('tags').insert({
      user_id: user!.id,
      name: form.name.trim(),
      category: form.category || null,
      color: form.color,
    })
    if (error) { toast.error(error.message); } else {
      toast.success('Tag created')
      setShowModal(false)
      setForm({ name: '', category: '', color: '#64748b' })
      loadTags()
    }
    setSaving(false)
  }

  async function handleDelete(tag: Tag) {
    await supabase.from('tags').delete().eq('id', tag.id)
    setTags(ts => ts.filter(t => t.id !== tag.id))
    setDeleteTag(null)
    toast.success('Tag deleted')
  }

  const filtered = filter
    ? tags.filter(t => t.name.toLowerCase().includes(filter.toLowerCase()) || t.category?.toLowerCase().includes(filter.toLowerCase()))
    : tags

  const byCategory = filtered.reduce<Record<string, Tag[]>>((acc, tag) => {
    const cat = tag.category || 'Uncategorized'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(tag)
    return acc
  }, {})

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Tags & Aliases"
        description="Manage article tags for search and categorization"
        actions={
          <Button onClick={() => setShowModal(true)} icon={<Plus className="w-4 h-4" />}>
            New Tag
          </Button>
        }
      />

      <div className="p-6 max-w-3xl space-y-5">
        <Input
          placeholder="Filter tags…"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          trailingIcon={filter ? (
            <button onClick={() => setFilter('')}><X className="w-4 h-4" /></button>
          ) : undefined}
          className="max-w-xs"
        />

        {loading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : tags.length === 0 ? (
          <EmptyState
            icon={<Tags className="w-6 h-6" />}
            title="No tags yet"
            description="Create tags to categorize articles for fast filtering and search."
            action={<Button size="sm" onClick={() => setShowModal(true)}>New Tag</Button>}
          />
        ) : (
          Object.entries(byCategory).sort().map(([category, catTags]) => (
            <div key={category}>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">{category}</p>
              <div className="flex flex-wrap gap-2">
                {catTags.map(tag => (
                  <div
                    key={tag.id}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-sm font-medium border bg-white group"
                    style={{ borderColor: tag.color || '#e2e8f0' }}
                  >
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: tag.color || '#64748b' }} />
                    <span className="text-slate-700">{tag.name}</span>
                    <button
                      onClick={() => setDeleteTag(tag)}
                      className="text-slate-300 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Create Tag"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={saveTag} loading={saving}>Create</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input label="Tag Name *" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Thoracic" />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Category</label>
            <select
              value={form.category}
              onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
              className="w-full h-9 rounded-md border border-slate-300 bg-white pl-3 pr-8 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              {TAG_CATEGORIES.map(c => <option key={c} value={c}>{c || 'No category'}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-slate-700">Color</label>
            <input type="color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} className="w-8 h-8 rounded border border-slate-200 cursor-pointer" />
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={!!deleteTag}
        onClose={() => setDeleteTag(null)}
        onConfirm={() => { if (deleteTag) handleDelete(deleteTag) }}
        title="Delete Tag"
        message={`Delete tag "${deleteTag?.name}"? It will be removed from all articles.`}
        confirmLabel="Delete"
        confirmVariant="danger"
      />
    </div>
  )
}
