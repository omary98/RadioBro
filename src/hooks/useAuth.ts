import { useEffect } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import { DEFAULT_ARTICLE_TYPES } from '@/lib/defaultArticleTypes'

export function useAuth() {
  const { user, session, profile, loading, setUser, setSession, setProfile, setLoading, reset } = useAuthStore()

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        fetchProfile(session.user.id)
      } else {
        setLoading(false)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        fetchProfile(session.user.id)
      } else {
        reset()
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchProfile(userId: string) {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      if (data) {
        setProfile(data)
        await seedDefaultArticleTypes(userId)
      }
    } catch {
      // Profile may not exist yet
    } finally {
      setLoading(false)
    }
  }

  async function seedDefaultArticleTypes(userId: string) {
    const { data: existing } = await supabase
      .from('article_types')
      .select('slug')
      .eq('user_id', userId)

    if (existing && existing.length > 0) return

    const toInsert = DEFAULT_ARTICLE_TYPES.map(t => ({
      user_id: userId,
      name: t.name,
      slug: t.slug,
      description: t.description,
      icon: t.icon,
      color: t.color,
      template_sections: t.template_sections,
    }))

    await supabase.from('article_types').insert(toInsert)
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async function signUp(email: string, password: string, fullName?: string) {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    if (error) throw error
  }

  async function signOut() {
    await supabase.auth.signOut()
  }

  return { user, session, profile, loading, signIn, signUp, signOut }
}
