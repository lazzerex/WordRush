export function createAdminClient(): never {
  throw new Error('Admin client cannot be used on the client side!');
}
