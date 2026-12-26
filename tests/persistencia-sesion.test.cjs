const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const test = require('node:test');
const babel = require('@babel/core');

const raiz = path.resolve(__dirname, '..');
const rutaCliente = path.join(raiz, 'src/services/supabaseClient.js');

// Imita expo-secure-store: los datos siguen ahí aunque la app se cierre.
function crearSecureStoreFalso() {
  const datos = new Map();
  return {
    datos,
    getItemAsync: async (clave) => datos.get(clave) ?? null,
    setItemAsync: async (clave, valor) => {
      // Reglas reales del módulo: claves con [A-Za-z0-9._-] y valores de texto.
      assert.match(clave, /^[\w.-]+$/);
      assert.equal(typeof valor, 'string');
      datos.set(clave, valor);
    },
    deleteItemAsync: async (clave) => {
      datos.delete(clave);
    },
  };
}

// Ejecuta el supabaseClient.js real como lo haría un arranque nuevo de la app.
function abrirApp(t, secureStore) {
  const { code } = babel.transformSync(fs.readFileSync(rutaCliente, 'utf8'), {
    babelrc: false,
    configFile: false,
    filename: rutaCliente,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });

  const requireReal = Module.createRequire(rutaCliente);
  const oyentes = [];
  const simulados = {
    'react-native-url-polyfill/auto': {},
    'react-native': {
      Platform: { OS: 'android' },
      AppState: { addEventListener: (_evento, oyente) => oyentes.push(oyente) },
    },
    'expo-secure-store': secureStore,
  };

  const modulo = { exports: {} };
  new Function('require', 'module', 'exports', code)(
    (nombre) => simulados[nombre] ?? requireReal(nombre),
    modulo,
    modulo.exports
  );

  const { supabase } = modulo.exports;
  t.after(() => supabase.auth.stopAutoRefresh());
  return { supabase, oyentes };
}

function prepararEntorno(t) {
  const urlPrevia = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const clavePrevia = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://prueba.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'clave-de-prueba';

  const usuario = { id: 'usuario-1', email: 'maestro@comarca.pa' };
  const base64 = (valor) => Buffer.from(JSON.stringify(valor)).toString('base64url');
  const vence = Math.floor(Date.now() / 1000) + 3600;
  const token = `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: usuario.id, exp: vence })}.firma`;

  // Ninguna petición sale a la red.
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).includes('/logout')) return new Response(null, { status: 204 });
    return Response.json({
      access_token: token,
      refresh_token: 'refresco-1',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: vence,
      user: usuario,
    });
  });

  t.after(() => {
    for (const [nombre, valor] of [
      ['EXPO_PUBLIC_SUPABASE_URL', urlPrevia],
      ['EXPO_PUBLIC_SUPABASE_ANON_KEY', clavePrevia],
    ]) {
      if (valor === undefined) delete process.env[nombre];
      else process.env[nombre] = valor;
    }
  });
}

const credenciales = { email: 'maestro@comarca.pa', password: 'solo-para-la-prueba' };

test('la sesión se conserva al cerrar y volver a abrir la app', async (t) => {
  prepararEntorno(t);
  const secureStore = crearSecureStoreFalso();

  const { error } = await abrirApp(t, secureStore).supabase.auth.signInWithPassword(credenciales);
  assert.equal(error, null);

  const { data } = await abrirApp(t, secureStore).supabase.auth.getSession();
  assert.equal(data.session?.user.email, credenciales.email);
});

test('cerrar sesión borra la sesión guardada en el teléfono', async (t) => {
  prepararEntorno(t);
  const secureStore = crearSecureStoreFalso();

  const { supabase } = abrirApp(t, secureStore);
  await supabase.auth.signInWithPassword(credenciales);
  assert.ok(secureStore.datos.size > 0);
  await supabase.auth.signOut();
  assert.equal(secureStore.datos.size, 0);

  const { data } = await abrirApp(t, secureStore).supabase.auth.getSession();
  assert.equal(data.session, null);
});

test('una sesión que no se puede descifrar lleva al ingreso sin bloquear la app', async (t) => {
  prepararEntorno(t);
  const secureStore = crearSecureStoreFalso();
  secureStore.getItemAsync = async () => {
    throw new Error('No se pudo descifrar');
  };

  const { data } = await abrirApp(t, secureStore).supabase.auth.getSession();
  assert.equal(data.session, null);
});

test('la sesión solo se renueva con la app en primer plano', (t) => {
  prepararEntorno(t);
  const { supabase, oyentes } = abrirApp(t, crearSecureStoreFalso());
  const iniciar = t.mock.method(supabase.auth, 'startAutoRefresh', async () => {});
  const detener = t.mock.method(supabase.auth, 'stopAutoRefresh', async () => {});

  assert.equal(oyentes.length, 1);
  oyentes[0]('background');
  assert.equal(detener.mock.callCount(), 1);
  oyentes[0]('active');
  assert.equal(iniciar.mock.callCount(), 1);
});
