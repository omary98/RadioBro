import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Save, Plus, Trash2, ChevronDown, ChevronRight,
  Eye, ArrowLeft, X
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type {
  Article, ArticleSection, ArticleBlock, ArticleType, ArticleAlias,
  Tag as TagType, LabelType, VerificationStatus, BlockType
} from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs'
import { generateSlug } from '@/lib/utils/slug'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils/cn'

const LABEL_OPTIONS = [
  { value: '', label: 'No label' },
  { value: 'high_yield', label: 'High Yield' },
  { value: 'pitfall', label: 'Pitfall' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'classic_sign', label: 'Classic Sign' },
  { value: 'differential', label: 'Differential' },
  { value: 'reporting', label: 'Reporting' },
  { value: 'protocol', label: 'Protocol' },
  { value: 'management', label: 'Management' },
  { value: 'pediatric', label: 'Pediatric' },
  { value: 'adult', label: 'Adult' },
  { value: 'anatomy', label: 'Anatomy' },
  { value: 'procedure', label: 'Procedure' },
  { value: 'complication', label: 'Complication' },
  { value: 'mimic', label: 'Mimic' },
]

const VERIFICATION_OPTIONS = [
  { value: 'supported', label: 'Supported' },
  { value: 'needs_review', label: 'Needs Review' },
  { value: 'unsupported', label: 'Unsupported' },
  { value: 'conflict', label: 'Conflict' },
  { value: 'duplicate_candidate', label: 'Duplicate?' },
]

const BLOCK_TYPE_OPTIONS = [
  { value: 'bullet', label: 'Bullet' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'heading', label: 'Heading' },
  { value: 'callout', label: 'Callout' },
  { value: 'checklist', label: 'Checklist item' },
]

export function ArticleEditorPage() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const isNew = !slug || slug === 'new'

  const [article, setArticle] = useState<Article | null>(null)
  const [articleTypes, setArticleTypes] = useState<ArticleType[]>([])
  const [sections, setSections] = useState<ArticleSection[]>([])
  const [aliases, setAliases] = useState<ArticleAlias[]>([])
  const [allTags, setAllTags] = useState<TagType[]>([])
  const [articleTags, setArticleTags] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const [tab, setTab] = useState('content')
  const [newSectionTitle, setNewSectionTitle] = useState('')
  const [showSectionInput, setShowSectionInput] = useState(false)

  // Form state for new article
  const [form, setForm] = useState({
    title: '', slug: '', summary: '', article_type_id: '',
    article_type_slug: '', status: 'draft' as Article['status'],
    system: '', region: '',
    pediatric_relevance: false, adult_relevance: true, emergency_relevance: false,
  })

  useEffect(() => {
    loadInit()
  }, [user, slug])

  async function loadInit() {
    setLoading(true)
    try {
      const [typesRes, tagsRes] = await Promise.all([
        supabase.from('article_types').select('*').eq('user_id', user!.id).order('name'),
        supabase.from('tags').select('*').eq('user_id', user!.id).order('name'),
      ])
      if (typesRes.data) setArticleTypes(typesRes.data)
      if (tagsRes.data) setAllTags(tagsRes.data)

      if (!isNew && slug) {
        const { data: a } = await supabase
          .from('articles')
          .select('*')
          .eq('slug', slug)
          .eq('user_id', user!.id)
          .single()

        if (a) {
          setArticle(a)
          setForm({
            title: a.title, slug: a.slug, summary: a.summary || '',
            article_type_id: a.article_type_id || '', article_type_slug: a.article_type_slug || '',
            status: a.status, system: a.system || '', region: a.region || '',
            pediatric_relevance: a.pediatric_relevance, adult_relevance: a.adult_relevance,
            emergency_relevance: a.emergency_relevance,
          })

          const [sectionsRes, aliasesRes, tagLinksRes] = await Promise.all([
            supabase
              .from('article_sections')
              .select('*, article_blocks(*)')
              .eq('article_id', a.id)
              .order('order_index'),
            supabase.from('article_aliases').select('*').eq('article_id', a.id),
            supabase.from('article_tags').select('tag_id').eq('article_id', a.id),
          ])

          if (sectionsRes.data) setSections(sectionsRes.data)
          if (aliasesRes.data) setAliases(aliasesRes.data)
          if (tagLinksRes.data) setArticleTags(tagLinksRes.data.map(t => t.tag_id))
        }
      }
    } finally {
      setLoading(false)
    }
  }

  function handleTypeChange(typeId: string) {
    const type = articleTypes.find(t => t.id === typeId)
    setForm(f => ({
      ...f,
      article_type_id: typeId,
      article_type_slug: type?.slug || '',
    }))
  }

  async function applyTemplate() {
    if (!article) return
    const type = articleTypes.find(t => t.id === form.article_type_id)
    if (!type || !type.template_sections?.length) { toast.error('No template for this type'); return }

    const topLevel = type.template_sections.filter(s => !s.parent_key)
    const subs = type.template_sections.filter(s => s.parent_key)

    const insertedTop: Record<string, string> = {}
    for (const ts of topLevel) {
      const { data } = await supabase.from('article_sections').insert({
        user_id: user!.id, article_id: article.id,
        template_section_key: ts.key, title: ts.title, order_index: ts.order,
      }).select().single()
      if (data) insertedTop[ts.key] = data.id
    }
    for (const ts of subs) {
      const parentId = ts.parent_key ? insertedTop[ts.parent_key] : null
      await supabase.from('article_sections').insert({
        user_id: user!.id, article_id: article.id,
        parent_section_id: parentId,
        template_section_key: ts.key, title: ts.title, order_index: ts.order,
      })
    }

    toast.success('Template applied')
    loadInit()
  }

  async function save() {
    if (!form.title.trim()) { toast.error('Title is required'); return }
    setSaving(true)
    try {
      const articleSlug = form.slug || generateSlug(form.title)
      const payload = {
        title: form.title.trim(),
        slug: articleSlug,
        summary: form.summary || null,
        article_type_id: form.article_type_id || null,
        article_type_slug: form.article_type_slug || null,
        status: form.status,
        system: form.system || null,
        region: form.region || null,
        pediatric_relevance: form.pediatric_relevance,
        adult_relevance: form.adult_relevance,
        emergency_relevance: form.emergency_relevance,
      }

      if (isNew) {
        const { data, error } = await supabase
          .from('articles')
          .insert({ ...payload, user_id: user!.id })
          .select()
          .single()
        if (error) throw error
        toast.success('Article created')
        navigate(`/articles/${data.slug}/edit`, { replace: true })
      } else {
        const { error } = await supabase
          .from('articles')
          .update(payload)
          .eq('id', article!.id)
        if (error) throw error

        // Save tags
        await supabase.from('article_tags').delete().eq('article_id', article!.id)
        if (articleTags.length) {
          await supabase.from('article_tags').insert(
            articleTags.map(tag_id => ({ article_id: article!.id, tag_id }))
          )
        }

        toast.success('Saved')
        loadInit()
      }
    } catch {
      toast.error('Save failed')
    } finally {
      setSaving(false)
    }
  }

  async function addSection() {
    if (!article) return
    const title = newSectionTitle.trim()
    if (!title) return
    const order = sections.length
    const { error } = await supabase.from('article_sections').insert({
      user_id: user!.id, article_id: article.id,
      title, order_index: order,
    })
    if (!error) { loadInit(); setNewSectionTitle(''); setShowSectionInput(false) }
    else toast.error('Failed to add section')
  }

  async function deleteSection(sectionId: string) {
    if (!confirm('Delete this section and all its content?')) return
    await supabase.from('article_sections').delete().eq('id', sectionId)
    setSections(ss => ss.filter(s => s.id !== sectionId))
    toast.success('Section deleted')
  }

  async function addBlock(sectionId: string) {
    const { data } = await supabase.from('article_blocks').insert({
      user_id: user!.id, section_id: sectionId,
      block_type: 'bullet', content: '',
      order_index: sections.find(s => s.id === sectionId)?.article_blocks?.length || 0,
    }).select().single()
    if (data) {
      setSections(ss => ss.map(s =>
        s.id === sectionId
          ? { ...s, article_blocks: [...(s.article_blocks || []), data] }
          : s
      ))
    }
  }

  async function updateBlock(blockId: string, sectionId: string, updates: Partial<ArticleBlock>) {
    setSections(ss => ss.map(s =>
      s.id === sectionId
        ? { ...s, article_blocks: s.article_blocks?.map(b => b.id === blockId ? { ...b, ...updates } : b) }
        : s
    ))
    await supabase.from('article_blocks').update(updates).eq('id', blockId)
  }

  async function deleteBlock(blockId: string, sectionId: string) {
    await supabase.from('article_blocks').delete().eq('id', blockId)
    setSections(ss => ss.map(s =>
      s.id === sectionId
        ? { ...s, article_blocks: s.article_blocks?.filter(b => b.id !== blockId) }
        : s
    ))
  }

  const [newAlias, setNewAlias] = useState('')
  const [newAliasType, setNewAliasType] = useState<'synonym' | 'abbreviation' | 'search_phrase' | 'clinical_presentation'>('synonym')
  const [showAliasInput, setShowAliasInput] = useState(false)

  async function addAlias() {
    if (!article || !newAlias.trim()) return
    const { data } = await supabase.from('article_aliases').insert({
      user_id: user!.id, article_id: article.id,
      alias: newAlias.trim(), alias_type: newAliasType,
    }).select().single()
    if (data) {
      setAliases(as => [...as, data])
      setNewAlias('')
      setShowAliasInput(false)
    }
  }

  async function deleteAlias(id: string) {
    await supabase.from('article_aliases').delete().eq('id', id)
    setAliases(as => as.filter(a => a.id !== id))
  }

  if (loading) return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center">
      <div className="text-slate-400 text-sm">Loading…</div>
    </div>
  )

  const typeOptions = [
    { value: '', label: 'Select article type' },
    ...articleTypes.map(t => ({ value: t.id, label: t.name })),
  ]

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="flex items-center gap-3 px-6 h-14">
          <button onClick={() => navigate(-1)} className="text-slate-400 hover:text-slate-600">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-900">
              {isNew ? 'New Article' : (article?.title || 'Edit Article')}
            </p>
            {!isNew && <p className="text-xs text-slate-400">{article?.article_type_slug}</p>}
          </div>
          <div className="flex gap-2">
            {!isNew && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/articles/${article?.slug}`)}
                icon={<Eye className="w-3.5 h-3.5" />}
              >
                Preview
              </Button>
            )}
            <Button size="sm" onClick={save} loading={saving} icon={<Save className="w-3.5 h-3.5" />}>
              {isNew ? 'Create' : 'Save'}
            </Button>
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="px-6 bg-white border-b-0">
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="meta">Metadata</TabsTrigger>
          <TabsTrigger value="aliases">Aliases</TabsTrigger>
          <TabsTrigger value="tags">Tags</TabsTrigger>
        </TabsList>

        {/* Content tab */}
        <TabsContent value="content" className="p-6 max-w-4xl space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Title *"
              value={form.title}
              onChange={e => {
                const t = e.target.value
                setForm(f => ({ ...f, title: t, slug: isNew ? generateSlug(t) : f.slug }))
              }}
              placeholder="e.g. Pulmonary Embolism"
            />
            <Input
              label="Slug"
              value={form.slug}
              onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}
              placeholder="auto-generated"
              hint="URL identifier — auto-generated from title"
            />
          </div>

          <Textarea
            label="Summary"
            value={form.summary}
            onChange={e => setForm(f => ({ ...f, summary: e.target.value }))}
            placeholder="One-sentence summary shown in search results…"
            rows={2}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Article Type"
              options={typeOptions}
              value={form.article_type_id}
              onChange={e => handleTypeChange(e.target.value)}
            />
            <Select
              label="Status"
              options={[
                { value: 'draft', label: 'Draft' },
                { value: 'review', label: 'In Review' },
                { value: 'published', label: 'Published' },
                { value: 'archived', label: 'Archived' },
              ]}
              value={form.status}
              onChange={e => setForm(f => ({ ...f, status: e.target.value as Article['status'] }))}
            />
          </div>

          {isNew && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-700">
              Save the article first, then you can add sections and blocks.
            </div>
          )}

          {!isNew && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-700">Sections</h3>
                <div className="flex gap-2">
                  {form.article_type_id && (
                    <Button variant="outline" size="sm" onClick={applyTemplate}>
                      Apply Template
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => setShowSectionInput(v => !v)} icon={<Plus className="w-3.5 h-3.5" />}>
                    Add Section
                  </Button>
                </div>
              </div>
              {showSectionInput && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="flex-1 text-sm border border-slate-200 rounded-md px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                    placeholder="Section title (e.g. Imaging, Differentials)"
                    value={newSectionTitle}
                    onChange={e => setNewSectionTitle(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') addSection()
                      if (e.key === 'Escape') { setShowSectionInput(false); setNewSectionTitle('') }
                    }}
                    autoFocus
                  />
                  <Button size="sm" onClick={addSection} disabled={!newSectionTitle.trim()}>Add</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setShowSectionInput(false); setNewSectionTitle('') }}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}

              {sections.length === 0 ? (
                <div className="text-center py-8 bg-white rounded-lg border border-dashed border-slate-200">
                  <p className="text-sm text-slate-400">No sections yet.</p>
                  {form.article_type_id && (
                    <Button variant="secondary" size="sm" className="mt-2" onClick={applyTemplate}>
                      Apply Template
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {sections
                    .filter(s => !s.parent_section_id)
                    .sort((a, b) => a.order_index - b.order_index)
                    .map(section => (
                      <SectionEditor
                        key={section.id}
                        section={section}
                        allSections={sections}
                        isActive={activeSection === section.id}
                        onActivate={() => setActiveSection(id => id === section.id ? null : section.id)}
                        onAddBlock={() => addBlock(section.id)}
                        onDeleteSection={() => deleteSection(section.id)}
                        onUpdateBlock={(blockId, updates) => updateBlock(blockId, section.id, updates)}
                        onDeleteBlock={(blockId) => deleteBlock(blockId, section.id)}
                      />
                    ))}
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* Meta tab */}
        <TabsContent value="meta" className="p-6 max-w-2xl space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="System / Specialty"
              value={form.system}
              onChange={e => setForm(f => ({ ...f, system: e.target.value }))}
              placeholder="e.g. Thoracic, Neuro, GI"
            />
            <Input
              label="Region / Anatomy"
              value={form.region}
              onChange={e => setForm(f => ({ ...f, region: e.target.value }))}
              placeholder="e.g. Chest, Brain, Abdomen"
            />
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Relevance</p>
            <div className="flex flex-wrap gap-4">
              {[
                { key: 'adult_relevance', label: 'Adult' },
                { key: 'pediatric_relevance', label: 'Pediatric' },
                { key: 'emergency_relevance', label: 'Emergency / On-call' },
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form[key as keyof typeof form] as boolean}
                    onChange={e => setForm(f => ({ ...f, [key]: e.target.checked }))}
                    className="w-4 h-4 rounded border-slate-300 text-teal-600"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </TabsContent>

        {/* Aliases tab */}
        <TabsContent value="aliases" className="p-6 max-w-xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-700">Aliases & Synonyms</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Synonyms, abbreviations, and clinical presentations that link to this article in search.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setShowAliasInput(v => !v)} icon={<Plus className="w-3.5 h-3.5" />}>
              Add Alias
            </Button>
          </div>

          {showAliasInput && (
            <div className="flex gap-2 flex-wrap">
              <input
                type="text"
                className="flex-1 min-w-40 text-sm border border-slate-200 rounded-md px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                placeholder="e.g. PE, pulmonary embolism, shortness of breath"
                value={newAlias}
                onChange={e => setNewAlias(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') addAlias()
                  if (e.key === 'Escape') { setShowAliasInput(false); setNewAlias('') }
                }}
                autoFocus
              />
              <select
                value={newAliasType}
                onChange={e => setNewAliasType(e.target.value as typeof newAliasType)}
                className="text-sm border border-slate-200 rounded-md px-2 py-1.5 bg-white"
              >
                <option value="synonym">Synonym</option>
                <option value="abbreviation">Abbreviation</option>
                <option value="search_phrase">Search phrase</option>
                <option value="clinical_presentation">Clinical presentation</option>
              </select>
              <Button size="sm" onClick={addAlias} disabled={!newAlias.trim()}>Add</Button>
              <Button size="sm" variant="ghost" onClick={() => { setShowAliasInput(false); setNewAlias('') }}>
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}

          {aliases.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">No aliases yet. Add synonyms and abbreviations to improve search.</p>
          ) : (
            <div className="space-y-1.5">
              {aliases.map(a => (
                <div key={a.id} className="flex items-center gap-2 p-2 bg-white rounded border border-slate-200">
                  <span className="text-sm text-slate-700 flex-1">{a.alias}</span>
                  <span className="text-xs text-slate-400">{a.alias_type.replace('_', ' ')}</span>
                  <button onClick={() => deleteAlias(a.id)} className="text-slate-300 hover:text-red-400">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tags tab */}
        <TabsContent value="tags" className="p-6 max-w-xl space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-700 mb-1">Tags</h3>
            <p className="text-xs text-slate-400">Select tags to link. Manage tag library in Tags & Aliases.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {allTags.map(tag => {
              const active = articleTags.includes(tag.id)
              return (
                <button
                  key={tag.id}
                  onClick={() => {
                    setArticleTags(ts => active ? ts.filter(id => id !== tag.id) : [...ts, tag.id])
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-400'
                  )}
                >
                  {tag.name}
                </button>
              )
            })}
          </div>
          {allTags.length === 0 && (
            <p className="text-sm text-slate-400">No tags yet. Add them in Tags & Aliases.</p>
          )}
          {!isNew && (
            <Button size="sm" onClick={save} loading={saving}>Save tags</Button>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

interface SectionEditorProps {
  section: ArticleSection
  allSections: ArticleSection[]
  isActive: boolean
  onActivate: () => void
  onAddBlock: () => void
  onDeleteSection: () => void
  onUpdateBlock: (blockId: string, updates: Partial<ArticleBlock>) => void
  onDeleteBlock: (blockId: string) => void
}

function SectionEditor({
  section, allSections, isActive, onActivate, onAddBlock,
  onDeleteSection, onUpdateBlock, onDeleteBlock,
}: SectionEditorProps) {
  const blocks = [...(section.article_blocks || [])].sort((a, b) => a.order_index - b.order_index)
  const children = allSections.filter(s => s.parent_section_id === section.id)

  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
      <button
        onClick={onActivate}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50 transition-colors"
      >
        {isActive ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
        <span className="text-sm font-medium text-slate-700 flex-1">{section.title}</span>
        <span className="text-xs text-slate-400">{blocks.length} block{blocks.length !== 1 ? 's' : ''}</span>
        <button
          onClick={e => { e.stopPropagation(); onDeleteSection() }}
          className="text-slate-300 hover:text-red-400 ml-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </button>

      {isActive && (
        <div className="border-t border-slate-100 p-3 space-y-2">
          {blocks.map(block => (
            <BlockEditor
              key={block.id}
              block={block}
              onUpdate={updates => onUpdateBlock(block.id, updates)}
              onDelete={() => onDeleteBlock(block.id)}
            />
          ))}

          {children.map(child => (
            <div key={child.id} className="ml-4 border-l-2 border-slate-100 pl-3">
              <p className="text-xs font-medium text-slate-500 mb-1.5">{child.title}</p>
              {[...(child.article_blocks || [])].sort((a, b) => a.order_index - b.order_index).map(block => (
                <BlockEditor
                  key={block.id}
                  block={block}
                  onUpdate={updates => onUpdateBlock(block.id, updates)}
                  onDelete={() => onDeleteBlock(block.id)}
                />
              ))}
            </div>
          ))}

          <Button
            variant="ghost"
            size="xs"
            onClick={onAddBlock}
            icon={<Plus className="w-3 h-3" />}
            className="text-slate-400 hover:text-slate-700"
          >
            Add block
          </Button>
        </div>
      )}
    </div>
  )
}

interface BlockEditorProps {
  block: ArticleBlock
  onUpdate: (updates: Partial<ArticleBlock>) => void
  onDelete: () => void
}

function BlockEditor({ block, onUpdate, onDelete }: BlockEditorProps) {
  const [editing, setEditing] = useState(!block.content)

  return (
    <div className={cn(
      'group rounded border bg-slate-50 p-2 space-y-1.5 text-xs',
      block.verification_status === 'unsupported' && 'border-red-200 bg-red-50',
      block.verification_status === 'conflict' && 'border-orange-200 bg-orange-50',
      block.verification_status === 'needs_review' && 'border-amber-100',
      block.verification_status === 'supported' && 'border-green-100',
    )}>
      {editing ? (
        <Textarea
          value={block.content}
          onChange={e => onUpdate({ content: e.target.value })}
          onBlur={() => setEditing(false)}
          rows={2}
          autoFocus
          className="text-sm"
        />
      ) : (
        <button
          onClick={() => setEditing(true)}
          className="w-full text-left text-sm text-slate-700 hover:text-slate-900"
        >
          {block.content || <span className="text-slate-300 italic">Empty block — click to edit</span>}
        </button>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <select
          value={block.block_type}
          onChange={e => onUpdate({ block_type: e.target.value as BlockType })}
          className="text-xs border border-slate-200 rounded px-1.5 py-0.5 bg-white"
        >
          {BLOCK_TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>

        <select
          value={block.label_type || ''}
          onChange={e => onUpdate({ label_type: (e.target.value || null) as LabelType | null })}
          className="text-xs border border-slate-200 rounded px-1.5 py-0.5 bg-white"
        >
          {LABEL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>

        <select
          value={block.verification_status}
          onChange={e => onUpdate({ verification_status: e.target.value as VerificationStatus })}
          className="text-xs border border-slate-200 rounded px-1.5 py-0.5 bg-white"
        >
          {VERIFICATION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>

        <button
          onClick={onDelete}
          className="ml-auto text-slate-300 hover:text-red-400 transition-colors"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  )
}
