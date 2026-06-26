import { useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import { supabase } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PageHeader } from '@/components/layout/PageHeader'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs'
import toast from 'react-hot-toast'

export function SettingsPage() {
  const { profile } = useAuthStore()
  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [saving, setSaving] = useState(false)
  const [_currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [changingPwd, setChangingPwd] = useState(false)

  async function saveProfile() {
    if (!profile) return
    setSaving(true)
    const { error } = await supabase.from('profiles').update({ full_name: fullName }).eq('id', profile.id)
    if (error) toast.error('Failed to save')
    else toast.success('Profile updated')
    setSaving(false)
  }

  async function changePassword() {
    if (!newPassword || newPassword.length < 8) { toast.error('Password must be at least 8 characters'); return }
    setChangingPwd(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) toast.error(error.message)
    else { toast.success('Password changed'); setCurrentPassword(''); setNewPassword('') }
    setChangingPwd(false)
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader title="Settings" description="Account and application settings" />

      <Tabs defaultValue="profile" className="p-6 max-w-xl">
        <TabsList className="mb-6">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="storage">Storage</TabsTrigger>
          <TabsTrigger value="ai">AI Integration</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">Profile</h3>
          <Input
            label="Full Name"
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            placeholder="Dr. Jane Smith"
          />
          <Input
            label="Email"
            value={profile?.email || ''}
            disabled
            hint="Email cannot be changed here."
          />
          <Button onClick={saveProfile} loading={saving}>Save Profile</Button>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">Change Password</h3>
          <Input
            label="New Password"
            type="password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
          <Button onClick={changePassword} loading={changingPwd}>Change Password</Button>
        </TabsContent>

        <TabsContent value="storage" className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">Supabase Storage</h3>
          <div className="text-sm text-slate-600 space-y-2">
            <p>Required storage buckets:</p>
            <ul className="list-disc pl-5 space-y-1 text-slate-500">
              <li><code className="text-xs bg-slate-100 px-1 rounded">article-images</code> — for article images (public)</li>
              <li><code className="text-xs bg-slate-100 px-1 rounded">source-pdfs</code> — for source PDF uploads (private)</li>
              <li><code className="text-xs bg-slate-100 px-1 rounded">exports</code> — for exported files (private)</li>
            </ul>
            <p className="text-slate-400 text-xs mt-2">
              Create these buckets in your Supabase project under Storage.
              Set <code className="text-xs bg-slate-100 px-1 rounded">article-images</code> to public.
            </p>
          </div>
        </TabsContent>

        <TabsContent value="ai" className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">AI Integration</h3>
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-700">
            The current ingestion workflow uses copy-paste prompts and does not require an API key.
            Use the Ingestion Workspace to generate prompts and paste AI output back into the app.
          </div>
          <p className="text-sm text-slate-500">
            Direct API integration (Claude, GPT-4) can be added in a future version.
            API keys must never be stored in the client — they must be handled via a backend function.
          </p>
        </TabsContent>
      </Tabs>
    </div>
  )
}
