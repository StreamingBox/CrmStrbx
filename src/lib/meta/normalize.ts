/**
 * México: `521` + 10 dígitos de Meta se convierte en `52` + 10 dígitos.
 * Se usa tanto al guardar la identidad como al preparar un envío, y también
 * al leer CSV en el navegador, sin importar configuración del servidor.
 */
export function normalizeMx(phone: string): string {
  return /^521\d{10}$/.test(phone) ? `52${phone.slice(3)}` : phone;
}
