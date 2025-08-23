import 'react-native-url-polyfill/auto'
import { createClient } from '@supabase/supabase-js'

// Pegue esses valores no painel do Supabase
const SUPABASE_URL = "https://lxrsafkstuanwebmdwhe.supabase.co"
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx4cnNhZmtzdHVhbndlYm1kd2hlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTU5MDU2MjEsImV4cCI6MjA3MTQ4MTYyMX0.NQUkXt_QB6hP3hfwWkIBMA5R0oqWHkmF8yc2rtqPj5k"

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});