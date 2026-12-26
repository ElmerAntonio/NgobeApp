// Adaptador entre Supabase Auth y el almacén cifrado del teléfono.
// Recibe el almacén como parámetro para poder probarlo sin un dispositivo.
function crearAlmacenSesion(almacenSeguro) {
  return {
    // Si la sesión guardada no se puede descifrar, se trata como "sin sesión":
    // la persona vuelve a ingresar en lugar de quedarse con la app bloqueada.
    async getItem(clave) {
      try {
        return await almacenSeguro.getItemAsync(clave);
      } catch {
        return null;
      }
    },
    // Los errores al guardar o borrar no se ocultan: Supabase debe enterarse.
    setItem: (clave, valor) => almacenSeguro.setItemAsync(clave, valor),
    removeItem: (clave) => almacenSeguro.deleteItemAsync(clave),
  };
}

module.exports = { crearAlmacenSesion };
