import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const supabaseUrl = 'https://bagjfgjzjkvxfmzjqsum.supabase.co';
const supabasePublishableKey = 'sb_publishable_OYtvb0FWfuN7uYJGLt4VtQ_S9EH0mZ8';

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,       // mantém a sessão no localStorage
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});