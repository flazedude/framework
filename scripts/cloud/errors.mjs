// Only intentional messages can cross from the network process into the studio.
export class PublicError extends Error {}
export class InputError extends PublicError {}
export function message(error) {
  if (error instanceof PublicError) return error.message
  if (error?.name === 'TimeoutError') return 'The provider timed out. Check the task before submitting again.'
  if (error?.name === 'AbortError') return 'Request cancelled.'
  return 'The request failed. Check the connection and try again.'
}
export function providerError(provider, status) {
  const reason =
    {
      400: 'Check the prompt, references and model settings.',
      401: 'Check your key or sign in again.',
      402: 'Review your credits and billing.',
      403: 'Check model permissions, plan access and billing.',
      404: 'This model or task is unavailable for your account.',
      407: 'Check your proxy credentials.',
      413: 'Try a smaller reference image.',
      422: 'Check the prompt, duration and reference frames.',
      429: 'You reached a usage or rate limit. Check available credits or try again later.',
    }[status] || 'The service is unavailable. Check your connection and try again later.'
  return new PublicError(provider + ' returned ' + status + '. ' + reason)
}
