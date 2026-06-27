import { useEffect, useState, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, BookOpen, Trash2, Edit3, FileText, Upload, Download, File, ChevronDown, ChevronRight, Pencil, Check, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { SourceBook, SourceChunk, SourceDocument } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal, ConfirmModal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { formatDate } from '@/lib/utils/format'
import toast from 'react-hot-toast'

interface BookForm {
  title: string; authors: string; edition: string; year: string
  publisher: string; isbn: string; abbreviation: string; color: string; notes: string
}
const emptyBookForm: BookForm = {
  title: '', authors: '', edition: '', year: '', publisher: '',
  isbn: '', abbreviation: '', color: '#64748b', notes: '',
}

function formatBytes(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function SourcesPage() {
  const { user } = useAuthStore()
  const [searchParams] = useSearchParams()
  const bookIdParam = searchParams.get('book')
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const [books, setBooks] = useState<SourceBook[]>([])
  const [chunks, setChunks] = useState<SourceChunk[]>([])
  const [documents, setDocuments] = useState<SourceDocument[]>([])
  const [docsExpanded, setDocsExpanded] = useState(true)
  const [selectedBook, setSelectedBook] = useState<SourceBook | null>(null)
  const [loading, setLoading] = useState(true)
  const [showBookModal, setShowBookModal] = useState(false)
  const [showChunkModal, setShowChunkModal] = useState(false)
  const [editBook, setEditBook] = useState<SourceBook | null>(null)
  const [deleteBookConfirm, setDeleteBookConfirm] = useState<SourceBook | null>(null)
  const [deleteChunkConfirm, setDeleteChunkConfirm] = useState<string | null>(null)
  const [deleteDocConfirm, setDeleteDocConfirm] = useState<SourceDocument | null>(null)
  const [bookForm, setBookForm] = useState<BookForm>(emptyBookForm)
  const [chunkForm, setChunkForm] = useState({
    chapter: '', section_title: '', subsection_title: '',
    page_start: '', page_end: '', location_label: '', raw_text: '',
  })
  const [savingBook, setSavingBook] = useState(false)
  const [savingChunk, setSavingChunk] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [editingDocNotes, setEditingDocNotes] = useState<Record<string, string>>({})
  const [savingDocNotes, setSavingDocNotes] = useState<string | null>(null)

  useEffect(() => { loadBooks() }, [user])

  useEffect(() => {
    if (bookIdParam && books.length > 0) {
      const book = books.find(b => b.id === bookIdParam)
      if (book) selectBook(book)
    }
  }, [bookIdParam, books])

  async function loadBooks() {
    setLoading(true)
    const { data } = await supabase.from('source_books').select('*').eq('user_id', user!.id).order('title')
    if (data) setBooks(data)
    setLoading(false)
  }

  function selectBook(book: SourceBook) {
    setSelectedBook(book)
    loadChunks(book.id)
    loadDocuments(book.id)
  }

  async function loadChunks(bookId: string) {
    const { data } = await supabase
      .from('source_chunks').select('*').eq('source_book_id', bookId)
      .order('page_start', { ascending: true, nullsFirst: false })
    if (data) setChunks(data)
  }

  async function loadDocuments(bookId: string) {
    const { data } = await supabase
      .from('source_documents').select('*').eq('source_book_id', bookId).eq('user_id', user!.id)
      .order('created_at', { ascending: false })
    if (data) setDocuments(data as SourceDocument[])
  }

  // ── Book CRUD ───────────────────────────────────────────────────────────────

  function openBookModal(book?: SourceBook) {
    if (book) {
      setEditBook(book)
      setBookForm({
        title: book.title, authors: book.authors || '', edition: book.edition || '',
        year: book.year?.toString() || '', publisher: book.publisher || '',
        isbn: book.isbn || '', abbreviation: book.abbreviation || '',
        color: book.color || '#64748b', notes: book.notes || '',
      })
    } else {
      setEditBook(null)
      setBookForm(emptyBookForm)
    }
    setShowBookModal(true)
  }

  async function saveBook() {
    if (!bookForm.title.trim()) { toast.error('Title is required'); return }
    setSavingBook(true)
    const payload = {
      title: bookForm.title.trim(), authors: bookForm.authors || null,
      edition: bookForm.edition || null, year: bookForm.year ? parseInt(bookForm.year) : null,
      publisher: bookForm.publisher || null, isbn: bookForm.isbn || null,
      abbreviation: bookForm.abbreviation || null, color: bookForm.color, notes: bookForm.notes || null,
    }
    try {
      if (editBook) {
        const { error } = await supabase.from('source_books').update(payload).eq('id', editBook.id)
        if (error) throw error
        toast.success('Book updated')
      } else {
        const { error } = await supabase.from('source_books').insert({ ...payload, user_id: user!.id })
        if (error) throw error
        toast.success('Book added')
      }
      setShowBookModal(false)
      loadBooks()
    } catch { toast.error('Save failed') } finally { setSavingBook(false) }
  }

  async function deleteBook(book: SourceBook) {
    await supabase.from('source_books').delete().eq('id', book.id)
    if (selectedBook?.id === book.id) { setSelectedBook(null); setChunks([]); setDocuments([]) }
    loadBooks()
    setDeleteBookConfirm(null)
    toast.success('Book deleted')
  }

  // ── Source Chunk CRUD ────────────────────────────────────────────────────────

  async function saveChunk() {
    if (!selectedBook || !chunkForm.raw_text.trim()) { toast.error('Source text is required'); return }
    setSavingChunk(true)
    const { error } = await supabase.from('source_chunks').insert({
      user_id: user!.id, source_book_id: selectedBook.id,
      chapter: chunkForm.chapter || null, section_title: chunkForm.section_title || null,
      subsection_title: chunkForm.subsection_title || null,
      page_start: chunkForm.page_start ? parseInt(chunkForm.page_start) : null,
      page_end: chunkForm.page_end ? parseInt(chunkForm.page_end) : null,
      location_label: chunkForm.location_label || null, raw_text: chunkForm.raw_text.trim(),
    })
    if (error) { toast.error('Failed to save') } else {
      toast.success('Source chunk saved')
      setChunkForm({ chapter: '', section_title: '', subsection_title: '', page_start: '', page_end: '', location_label: '', raw_text: '' })
      setShowChunkModal(false)
      loadChunks(selectedBook.id)
    }
    setSavingChunk(false)
  }

  async function deleteChunk(id: string) {
    await supabase.from('source_chunks').delete().eq('id', id)
    setChunks(cs => cs.filter(c => c.id !== id))
    setDeleteChunkConfirm(null)
    toast.success('Chunk deleted')
  }

  // ── PDF Document Upload ──────────────────────────────────────────────────────

  async function handleDocumentUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !selectedBook) return
    if (file.type !== 'application/pdf') { toast.error('Only PDF files are supported'); return }
    if (file.size > 52 * 1024 * 1024) { toast.error('File too large (max 50 MB)'); return }
    setUploadingDoc(true)
    try {
      const ext = 'pdf'
      const path = `${user!.id}/${selectedBook.id}/${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage.from('source-pdfs').upload(path, file, {
        contentType: file.type,
        upsert: false,
      })
      if (uploadError) throw uploadError

      const { error: dbError } = await supabase.from('source_documents').insert({
        user_id: user!.id,
        source_book_id: selectedBook.id,
        file_name: file.name,
        original_file_name: file.name,
        storage_path: path,
        mime_type: file.type,
        file_size: file.size,
        document_type: 'pdf',
      })
      if (dbError) throw dbError

      toast.success('PDF uploaded')
      loadDocuments(selectedBook.id)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed'
      toast.error(msg)
    } finally {
      setUploadingDoc(false)
      if (pdfInputRef.current) pdfInputRef.current.value = ''
    }
  }

  async function downloadDocument(doc: SourceDocument) {
    if (!doc.storage_path) return
    const { data, error } = await supabase.storage.from('source-pdfs').createSignedUrl(doc.storage_path, 3600)
    if (error || !data?.signedUrl) { toast.error('Could not generate download link'); return }
    window.open(data.signedUrl, '_blank')
  }

  async function saveDocNotes(doc: SourceDocument) {
    const notes = editingDocNotes[doc.id] ?? doc.notes ?? ''
    setSavingDocNotes(doc.id)
    const { error } = await supabase.from('source_documents').update({ notes }).eq('id', doc.id)
    if (error) { toast.error('Save failed') } else {
      setDocuments(ds => ds.map(d => d.id === doc.id ? { ...d, notes } : d))
      toast.success('Notes saved')
    }
    setSavingDocNotes(null)
    setEditingDocNotes(prev => { const n = { ...prev }; delete n[doc.id]; return n })
  }

  async function deleteDocument(doc: SourceDocument) {
    if (doc.storage_path) {
      await supabase.storage.from('source-pdfs').remove([doc.storage_path])
    }
    await supabase.from('source_documents').delete().eq('id', doc.id)
    setDocuments(ds => ds.filter(d => d.id !== doc.id))
    setDeleteDocConfirm(null)
    toast.success('Document deleted')
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Source Library"
        description="Manage textbooks, PDFs, and source chunks"
        actions={<Button onClick={() => openBookModal()} icon={<Plus className="w-4 h-4" />}>Add Book</Button>}
      />

      <div className="flex min-h-[calc(100vh-73px)]">
        {/* ── Books sidebar ── */}
        <div className="w-72 shrink-0 border-r border-slate-200 bg-white">
          <div className="p-3 space-y-1">
            {loading ? (
              <div className="py-4 text-center text-sm text-slate-400">Loading…</div>
            ) : books.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-5 h-5" />}
                title="No source books"
                description="Add a textbook to get started."
                action={<Button size="sm" onClick={() => openBookModal()}>Add Book</Button>}
              />
            ) : (
              books.map(book => (
                <div
                  key={book.id}
                  onClick={() => selectBook(book)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg cursor-pointer group transition-colors ${
                    selectedBook?.id === book.id ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: book.color || '#64748b' }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700 truncate">{book.title}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {book.abbreviation ? `[${book.abbreviation}]` : ''} {book.edition || ''} {book.year ? `(${book.year})` : ''}
                    </p>
                  </div>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 shrink-0">
                    <button onClick={e => { e.stopPropagation(); openBookModal(book) }} className="text-slate-400 hover:text-slate-700"><Edit3 className="w-3.5 h-3.5" /></button>
                    <button onClick={e => { e.stopPropagation(); setDeleteBookConfirm(book) }} className="text-slate-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ── Right panel ── */}
        <div className="flex-1 p-6 overflow-auto">
          {!selectedBook ? (
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title="Select a book"
              description="Choose a source book to view its PDFs and source chunks."
            />
          ) : (
            <div className="space-y-6 max-w-3xl">
              {/* Book header */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{selectedBook.title}</h2>
                  {selectedBook.authors && <p className="text-sm text-slate-500">{selectedBook.authors}</p>}
                </div>
                <Button variant="secondary" size="sm" onClick={() => setShowChunkModal(true)} icon={<Plus className="w-3.5 h-3.5" />}>
                  Add Source Chunk
                </Button>
              </div>

              {/* ── Documents section ── */}
              <div className="bg-white rounded-lg border border-slate-200">
                <button
                  onClick={() => setDocsExpanded(v => !v)}
                  className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-t-lg transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <File className="w-4 h-4 text-slate-400" />
                    <span>PDF Documents</span>
                    {documents.length > 0 && (
                      <span className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">{documents.length}</span>
                    )}
                  </div>
                  {docsExpanded ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                </button>

                {docsExpanded && (
                  <div className="border-t border-slate-100 divide-y divide-slate-100">
                    {/* Upload row */}
                    <div className="px-4 py-3 flex items-center gap-3">
                      <input ref={pdfInputRef} type="file" accept="application/pdf" onChange={handleDocumentUpload} className="hidden" />
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={uploadingDoc}
                        icon={<Upload className="w-3.5 h-3.5" />}
                        onClick={() => pdfInputRef.current?.click()}
                      >
                        Upload PDF
                      </Button>
                      <p className="text-xs text-slate-400">Private · max 50 MB · PDF only</p>
                    </div>

                    {/* Document list */}
                    {documents.length === 0 ? (
                      <div className="px-4 py-4 text-sm text-slate-400 text-center">No PDFs uploaded for this book yet.</div>
                    ) : (
                      documents.map(doc => {
                        const isEditingNotes = doc.id in editingDocNotes
                        return (
                          <div key={doc.id} className="px-4 py-3 group">
                            <div className="flex items-start gap-3">
                              <File className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-800 truncate">{doc.file_name || 'document.pdf'}</p>
                                <p className="text-xs text-slate-400">
                                  {formatBytes(doc.file_size)} · {formatDate(doc.created_at)}
                                </p>
                                {/* Notes */}
                                {isEditingNotes ? (
                                  <div className="mt-1.5 flex items-center gap-2">
                                    <input
                                      autoFocus
                                      className="flex-1 text-xs border border-slate-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                      value={editingDocNotes[doc.id]}
                                      onChange={e => setEditingDocNotes(prev => ({ ...prev, [doc.id]: e.target.value }))}
                                      onKeyDown={e => { if (e.key === 'Enter') saveDocNotes(doc); if (e.key === 'Escape') setEditingDocNotes(prev => { const n = { ...prev }; delete n[doc.id]; return n }) }}
                                    />
                                    <button onClick={() => saveDocNotes(doc)} disabled={savingDocNotes === doc.id} className="text-teal-600 hover:text-teal-700">
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => setEditingDocNotes(prev => { const n = { ...prev }; delete n[doc.id]; return n })} className="text-slate-400 hover:text-slate-600">
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : doc.notes ? (
                                  <p className="text-xs text-slate-500 mt-0.5 italic">{doc.notes}</p>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 shrink-0">
                                <button
                                  onClick={() => setEditingDocNotes(prev => ({ ...prev, [doc.id]: doc.notes || '' }))}
                                  title="Edit notes"
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => downloadDocument(doc)}
                                  title="Download PDF (1-hour link)"
                                  className="text-slate-400 hover:text-teal-600"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setDeleteDocConfirm(doc)}
                                  title="Delete document"
                                  className="text-slate-400 hover:text-red-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                )}
              </div>

              {/* ── Source Chunks ── */}
              <div>
                <h3 className="text-sm font-medium text-slate-700 mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-slate-400" />
                  Source Chunks
                  {chunks.length > 0 && <span className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">{chunks.length}</span>}
                </h3>

                {chunks.length === 0 ? (
                  <EmptyState
                    icon={<FileText className="w-5 h-5" />}
                    title="No source chunks"
                    description="Paste OCR'd textbook text as source chunks to use in the ingestion workflow."
                    action={<Button size="sm" onClick={() => setShowChunkModal(true)}>Add Chunk</Button>}
                  />
                ) : (
                  <div className="space-y-2">
                    {chunks.map(chunk => (
                      <div key={chunk.id} className="bg-white rounded-lg border border-slate-200 p-3 group">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap gap-2 text-xs text-slate-500 mb-1">
                              {chunk.chapter && <span className="font-medium text-slate-700">{chunk.chapter}</span>}
                              {chunk.section_title && <span>· {chunk.section_title}</span>}
                              {(chunk.page_start || chunk.page_end) && (
                                <span className="text-slate-400">
                                  p.{chunk.page_start}{chunk.page_end && chunk.page_end !== chunk.page_start ? `–${chunk.page_end}` : ''}
                                </span>
                              )}
                              <span className="text-slate-300">{formatDate(chunk.created_at)}</span>
                            </div>
                            <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">{chunk.raw_text}</p>
                          </div>
                          <button
                            onClick={() => setDeleteChunkConfirm(chunk.id)}
                            className="text-slate-300 hover:text-red-400 opacity-0 group-hover:opacity-100 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Book modal ── */}
      <Modal open={showBookModal} onClose={() => setShowBookModal(false)} title={editBook ? 'Edit Source Book' : 'Add Source Book'} size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowBookModal(false)}>Cancel</Button>
            <Button size="sm" onClick={saveBook} loading={savingBook}>Save</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Title *" value={bookForm.title} onChange={e => setBookForm(f => ({ ...f, title: e.target.value }))} className="col-span-2" />
            <Input label="Abbreviation" value={bookForm.abbreviation} onChange={e => setBookForm(f => ({ ...f, abbreviation: e.target.value }))} placeholder="e.g. Grainger" />
            <Input label="Authors" value={bookForm.authors} onChange={e => setBookForm(f => ({ ...f, authors: e.target.value }))} />
            <Input label="Edition" value={bookForm.edition} onChange={e => setBookForm(f => ({ ...f, edition: e.target.value }))} placeholder="e.g. 5th" />
            <Input label="Year" type="number" value={bookForm.year} onChange={e => setBookForm(f => ({ ...f, year: e.target.value }))} placeholder="2024" />
            <Input label="Publisher" value={bookForm.publisher} onChange={e => setBookForm(f => ({ ...f, publisher: e.target.value }))} />
            <Input label="ISBN" value={bookForm.isbn} onChange={e => setBookForm(f => ({ ...f, isbn: e.target.value }))} />
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-slate-700">Color</label>
            <input type="color" value={bookForm.color} onChange={e => setBookForm(f => ({ ...f, color: e.target.value }))} className="w-8 h-8 rounded border border-slate-200 cursor-pointer" />
          </div>
          <Textarea label="Notes" value={bookForm.notes} onChange={e => setBookForm(f => ({ ...f, notes: e.target.value }))} rows={2} />
        </div>
      </Modal>

      {/* ── Chunk modal ── */}
      <Modal open={showChunkModal} onClose={() => setShowChunkModal(false)} title="Add Source Chunk" description="Paste OCR'd or copied text from the textbook." size="xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowChunkModal(false)}>Cancel</Button>
            <Button size="sm" onClick={saveChunk} loading={savingChunk}>Save Chunk</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Chapter" value={chunkForm.chapter} onChange={e => setChunkForm(f => ({ ...f, chapter: e.target.value }))} placeholder="e.g. Chapter 12: Pulmonary Vascular Disease" />
            <Input label="Section Title" value={chunkForm.section_title} onChange={e => setChunkForm(f => ({ ...f, section_title: e.target.value }))} />
            <Input label="Subsection Title" value={chunkForm.subsection_title} onChange={e => setChunkForm(f => ({ ...f, subsection_title: e.target.value }))} />
            <Input label="Location Label" value={chunkForm.location_label} onChange={e => setChunkForm(f => ({ ...f, location_label: e.target.value }))} placeholder="e.g. Box 12.3" />
            <Input label="Page Start" type="number" value={chunkForm.page_start} onChange={e => setChunkForm(f => ({ ...f, page_start: e.target.value }))} />
            <Input label="Page End" type="number" value={chunkForm.page_end} onChange={e => setChunkForm(f => ({ ...f, page_end: e.target.value }))} />
          </div>
          <Textarea label="Source Text *" value={chunkForm.raw_text} onChange={e => setChunkForm(f => ({ ...f, raw_text: e.target.value }))} rows={10}
            placeholder="Paste OCR text or copied text from the textbook here. Be precise — this will be used as the evidence source for all facts extracted from this passage." />
        </div>
      </Modal>

      {/* ── Confirms ── */}
      <ConfirmModal open={!!deleteBookConfirm} onClose={() => setDeleteBookConfirm(null)}
        onConfirm={() => { if (deleteBookConfirm) deleteBook(deleteBookConfirm) }}
        title="Delete Book" message={`Delete "${deleteBookConfirm?.title}"? This will also delete all associated source chunks.`}
        confirmLabel="Delete" confirmVariant="danger" />

      <ConfirmModal open={!!deleteChunkConfirm} onClose={() => setDeleteChunkConfirm(null)}
        onConfirm={() => { if (deleteChunkConfirm) deleteChunk(deleteChunkConfirm) }}
        title="Delete Source Chunk" message="Delete this source chunk? This cannot be undone."
        confirmLabel="Delete" confirmVariant="danger" />

      <ConfirmModal open={!!deleteDocConfirm} onClose={() => setDeleteDocConfirm(null)}
        onConfirm={() => { if (deleteDocConfirm) deleteDocument(deleteDocConfirm) }}
        title="Delete Document"
        message={`Delete "${deleteDocConfirm?.file_name}"? The PDF file will be permanently removed from storage.`}
        confirmLabel="Delete" confirmVariant="danger" />
    </div>
  )
}
