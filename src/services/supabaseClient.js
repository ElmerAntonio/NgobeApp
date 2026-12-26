import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import { crearAlmacenSesion } from './almacenSesion';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// En web no existe el almacén cifrado: Supabase usa el del navegador.
const esMovil = Platform.OS !== 'web';

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    // Sin un almacén propio, en el teléfono la sesión solo vive en memoria
    // y se pierde al cerrar la app.
    ...(esMovil ? { storage: crearAlmacenSesion(SecureStore) } : {}),
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// Renovar la sesión solo mientras la app está en primer plano.
if (esMovil) {
  AppState.addEventListener('change', (estado) => {
    if (estado === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
