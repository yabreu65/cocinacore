export async function readBillingResponse<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'No se pudo completar la operación.';
    throw new Error(message);
  }
  if (!body || typeof body !== 'object') throw new Error('Respuesta de pago inválida.');
  return body as T;
}
