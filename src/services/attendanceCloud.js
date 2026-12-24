import { createClient } from "@supabase/supabase-js";

// Nilai publik (anon key dilindungi RLS), sama dengan web app. Installer dibuat
// GitHub Actions tanpa .env, jadi fallback ini yang dipakai kasir.
const FALLBACK_URL = "https://uopfinlwlvichryukvng.supabase.co";
const FALLBACK_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVvcGZpbmx3bHZpY2hyeXVrdm5nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2MTAzNzcsImV4cCI6MjEwNjE4NjM3N30.sJbqNl_uANgX9YVf2Ciat4nGW849X60N84WfAB1Bc2U";

const url = import.meta.env.VITE_SUPABASE_URL || FALLBACK_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || FALLBACK_ANON_KEY;

export const attendanceCloudConfigured = Boolean(url && anonKey);
export const attendanceCloud = attendanceCloudConfigured
  ? createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;
