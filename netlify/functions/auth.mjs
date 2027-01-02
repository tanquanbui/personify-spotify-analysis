// Production entry point for every login route; the logic is in ../lib/auth.mjs.
import { createAuthHandler } from '../lib/auth.mjs';

export default createAuthHandler();

// Must be a literal: Netlify reads it statically at build time.
export const config = { path: ['/api/login', '/api/session', '/api/logout', '/callback'] };
