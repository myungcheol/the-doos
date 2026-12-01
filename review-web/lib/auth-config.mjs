import {betterAuth} from 'better-auth';

export function authOptions(database, env) {
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) throw new Error('BETTER_AUTH_SECRET must contain at least 32 characters');
  const url = new URL(env.BETTER_AUTH_URL);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
    throw new Error('Authentication requires HTTPS outside localhost');
  }
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error('BETTER_AUTH_URL must be an origin');
  const hours = Number(env.AUTH_SESSION_HOURS || 8);
  if (!Number.isFinite(hours) || hours < 1 || hours > 168) throw new Error('AUTH_SESSION_HOURS must be between 1 and 168');
  return {
    appName:'두릉두씨세보', database, secret:env.BETTER_AUTH_SECRET, baseURL:url.origin,
    trustedOrigins:[url.origin],
    emailAndPassword:{enabled:true, disableSignUp:true, minPasswordLength:12, maxPasswordLength:128},
    user:{modelName:'users', additionalFields:{role:{type:'string', required:true, defaultValue:'member', input:false}}},
    session:{modelName:'sessions', expiresIn:hours * 3600, disableSessionRefresh:true, cookieCache:{enabled:false}},
    account:{modelName:'user_accounts', accountLinking:{enabled:false}},
    verification:{modelName:'verifications'},
    rateLimit:{enabled:true, storage:'database', modelName:'rate_limits', window:60, max:120,
      customRules:{'/sign-in/email':{window:60,max:10}}},
    advanced:{useSecureCookies:url.protocol === 'https:', ipAddress:{ipAddressHeaders:['x-auth-client-ip']}},
  };
}

export function createAuth(database, env) { return betterAuth(authOptions(database, env)); }

// Only a trusted proxy may supply AUTH_PROXY_IP_HEADER, overwriting client input.
// Direct local use shares one rate-limit bucket; forged forwarding headers do
// not bypass it. These headers are used for limiting, never authorization.
export function authRequest(request, env) {
  const headers = new Headers(request.headers);
  headers.set('x-auth-client-ip', env.AUTH_PROXY_IP_HEADER ? request.headers.get(env.AUTH_PROXY_IP_HEADER) || '127.0.0.1' : '127.0.0.1');
  return new Request(request, {headers});
}
