import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const HTTPS_GRAPHQL_AUTH_TYPES = ['key', 'token']
export const HTTPS_TLS_VERSIONS = ['1.2', '1.3']

export interface HttpsApiKey {
  name: string
  /** The key itself is never shown. */
  hasKey: boolean
}

export interface HttpsValues {
  port: string
  listenAddresses: string[]
  vrf: string
  allowClientAddresses: string[]
  enableHttpRedirect: boolean
  certificate: string
  caCertificate: string
  dhParams: string
  tlsVersions: string[]
  requestBodySizeLimit: string
  restStrict: boolean
  restDebug: boolean
  /** Whether clients have to show a certificate: '', optional or required. */
  verifyClient: string
  tokenExpiration: string
  tokenSecretLength: string
  oidcIssuer: string
  oidcAudience: string
  oidcJwksUrl: string
  graphql: boolean
  graphqlAuthType: string
  graphqlExpiration: string
  graphqlSecretLength: string
  graphqlCorsAllowOrigins: string[]
  graphqlIntrospection: boolean
}

export interface HttpsConfig extends HttpsValues {
  enabled: boolean
}

const BLANK: HttpsValues = {
  port: '',
  listenAddresses: [],
  vrf: '',
  allowClientAddresses: [],
  enableHttpRedirect: false,
  certificate: '',
  caCertificate: '',
  dhParams: '',
  tlsVersions: [],
  requestBodySizeLimit: '',
  restStrict: false,
  restDebug: false,
  verifyClient: '',
  tokenExpiration: '',
  tokenSecretLength: '',
  oidcIssuer: '',
  oidcAudience: '',
  oidcJwksUrl: '',
  graphql: false,
  graphqlAuthType: '',
  graphqlExpiration: '',
  graphqlSecretLength: '',
  graphqlCorsAllowOrigins: [],
  graphqlIntrospection: false,
}

const PATHS: FieldPaths<HttpsValues> = {
  port: ['port'],
  listenAddresses: ['listen-address'],
  vrf: ['vrf'],
  allowClientAddresses: ['allow-client', 'address'],
  enableHttpRedirect: ['enable-http-redirect'],
  certificate: ['certificates', 'certificate'],
  caCertificate: ['certificates', 'ca-certificate'],
  dhParams: ['certificates', 'dh-params'],
  tlsVersions: ['tls-version'],
  requestBodySizeLimit: ['request-body-size-limit'],
  restStrict: ['api', 'rest', 'strict'],
  restDebug: ['api', 'rest', 'debug'],
  verifyClient: ['certificates', 'verify-client'],
  tokenExpiration: ['api', 'rest', 'authentication', 'expiration'],
  tokenSecretLength: ['api', 'rest', 'authentication', 'secret-length'],
  oidcIssuer: ['api', 'rest', 'authentication', 'oidc', 'issuer'],
  oidcAudience: ['api', 'rest', 'authentication', 'oidc', 'audience'],
  oidcJwksUrl: ['api', 'rest', 'authentication', 'oidc', 'jwks-url'],
  graphql: ['api', 'graphql'],
  graphqlAuthType: ['api', 'graphql', 'authentication', 'type'],
  graphqlExpiration: ['api', 'graphql', 'authentication', 'expiration'],
  graphqlSecretLength: ['api', 'graphql', 'authentication', 'secret-length'],
  graphqlCorsAllowOrigins: ['api', 'graphql', 'cors', 'allow-origin'],
  graphqlIntrospection: ['api', 'graphql', 'introspection'],
}

export const httpsPath = () => ['service', 'https']
export const httpsApiKeyPath = (name: string) => [...httpsPath(), 'api', 'keys', 'id', name]

export function parseHttps(node: unknown): HttpsConfig {
  return { ...readFields(node, BLANK, PATHS), enabled: node !== undefined }
}

export function parseHttpsApiKeys(node: unknown): HttpsApiKey[] {
  return childEntries(child(child(node, 'api'), 'keys'), 'id').map(([name, options]) => ({
    name,
    hasKey: child(options, 'key') !== undefined,
  }))
}

export function httpsToOps(before: HttpsValues, after: HttpsValues): ConfigOp[] {
  const { graphqlAuthType, graphqlExpiration, graphqlSecretLength, graphqlCorsAllowOrigins, graphqlIntrospection } =
    before
  // The options of GraphQL go with its node. Queued on their own, they would
  // bring it back.
  const values = after.graphql
    ? after
    : {
        ...after,
        graphqlAuthType,
        graphqlExpiration,
        graphqlSecretLength,
        graphqlCorsAllowOrigins,
        graphqlIntrospection,
      }
  const rest = ['api', 'rest', 'authentication']
  return fieldOps(httpsPath(), before, values, PATHS, [rest, [...rest, 'oidc']])
}

export function httpsApiKeyToOps(name: string, key: Secret): ConfigOp[] {
  return fieldOps<{ key: Secret }>(httpsApiKeyPath(name), { key: undefined }, { key }, { key: ['key'] })
}
