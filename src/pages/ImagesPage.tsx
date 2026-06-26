import { useEffect, useState, useRef } from 'react'
import { Upload, Image as ImageIcon, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { ArticleImage, SourceBook } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { ConfirmModal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import toast from 'react-hot-toast'

const MODALITIES = ['', 'X-ray', 'CT', 'MRI', 'Ultrasound', 'Nuclear Medicine', 'Angiography', 'Fluoroscopy', 'PET', 'DEXA', 'Mammography', 'Other']

export function ImagesPage() {
  const { user } = useAuthStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [images, setImages] = useState<ArticleImage[]>([])
  const [_books, setBooks] = useState<SourceBook[]>([])
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [deleteImage, setDeleteImage] = useState<ArticleImage | null>(null)
  const [filter, setFilter] = useState('')
  const [modalityFilter, setModalityFilter] = useState('')

  useEffect(() => { loadAll() }, [user])

  async function loadAll() {
    setLoading(true)
    const [imagesRes, booksRes] = await Promise.all([
      supabase.from('article_images').select('*').eq('user_id', user!.id).order('created_at', { ascending: false }),
      supabase.from('source_books').select('*').eq('user_id', user!.id),
    ])
    if (imagesRes.data) {
      setImages(imagesRes.data)
      const urls: Record<string, string> = {}
      imagesRes.data.forEach(img => {
        const { data } = supabase.storage.from('article-images').getPublicUrl(img.storage_path)
        if (data?.publicUrl) urls[img.id] = data.publicUrl
      })
      setImageUrls(urls)
    }
    if (booksRes.data) setBooks(booksRes.data)
    setLoading(false)
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `${user!.id}/${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage.from('article-images').upload(path, file)
      if (uploadError) throw uploadError

      const { error: dbError } = await supabase.from('article_images').insert({
        user_id: user!.id,
        article_id: '00000000-0000-0000-0000-000000000000', // placeholder — must be linked
        storage_path: path,
        file_name: file.name,
        file_size: file.size,
        mime_type: file.type,
        order_index: 0,
      })
      if (dbError) throw dbError
      toast.success('Image uploaded')
      loadAll()
    } catch (e) {
      toast.error('Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleDelete(img: ArticleImage) {
    await supabase.storage.from('article-images').remove([img.storage_path])
    await supabase.from('article_images').delete().eq('id', img.id)
    setImages(imgs => imgs.filter(i => i.id !== img.id))
    setDeleteImage(null)
    toast.success('Image deleted')
  }

  const modalityOptions = [{ value: '', label: 'All modalities' }, ...MODALITIES.filter(m => m).map(m => ({ value: m, label: m }))]

  const filtered = images.filter(img => {
    const matchesFilter = !filter || img.file_name?.toLowerCase().includes(filter.toLowerCase()) || img.caption?.toLowerCase().includes(filter.toLowerCase())
    const matchesModality = !modalityFilter || img.modality === modalityFilter
    return matchesFilter && matchesModality
  })

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Image Manager"
        description="View and manage all uploaded images"
        actions={
          <>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
            <Button onClick={() => fileRef.current?.click()} loading={uploading} icon={<Upload className="w-4 h-4" />}>
              Upload Image
            </Button>
          </>
        }
      />

      <div className="p-6 space-y-4 max-w-6xl">
        <div className="flex gap-3">
          <Input
            placeholder="Search by filename or caption…"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="max-w-xs"
          />
          <Select
            options={modalityOptions}
            value={modalityFilter}
            onChange={e => setModalityFilter(e.target.value)}
            className="w-44"
          />
        </div>

        {loading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ImageIcon className="w-6 h-6" />}
            title="No images"
            description="Upload images from textbooks or other sources. Link them to article sections in the editor."
            action={<Button size="sm" onClick={() => fileRef.current?.click()}>Upload Image</Button>}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {filtered.map(img => (
              <div key={img.id} className="group bg-white rounded-lg border border-slate-200 overflow-hidden hover:shadow-md transition-shadow">
                <div className="aspect-square bg-slate-100 flex items-center justify-center overflow-hidden relative">
                  {imageUrls[img.id] ? (
                    <img src={imageUrls[img.id]} alt={img.caption || ''} className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="w-8 h-8 text-slate-300" />
                  )}
                  <button
                    onClick={() => setDeleteImage(img)}
                    className="absolute top-1 right-1 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="p-2">
                  <p className="text-xs text-slate-700 truncate font-medium">{img.file_name || 'Image'}</p>
                  {img.modality && <p className="text-[10px] text-slate-400">{img.modality}</p>}
                  {img.caption && <p className="text-[10px] text-slate-500 truncate">{img.caption}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!deleteImage}
        onClose={() => setDeleteImage(null)}
        onConfirm={() => { if (deleteImage) handleDelete(deleteImage) }}
        title="Delete Image"
        message="Delete this image? It will be removed from storage and unlinked from articles."
        confirmLabel="Delete"
        confirmVariant="danger"
      />
    </div>
  )
}
