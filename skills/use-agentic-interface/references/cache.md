# Reusing public knowledge across visits

Read this when a host keeps public catalogs between conversations or
processes. Live state, permissions and outcomes are never cached here.

## Identity

Key each public catalog by exact origin, `app`, `format`, `appVersion` (a
missing value is its own key), `build` and `revision`. Keep different versions
side by side. A rollback can reuse a matching version. Never guess the current
version from the most recent cache hit. When a live overview reports a
different identity, use its contracts.

## Revalidation

On a new visit, revalidate the stable discovery URL with an HTTP ETag and
`If-None-Match`. A 304 confirms the saved representation. A 200 supplies a new
index to validate. Coalesce concurrent requests. With a verified running
identity, an exact cache hit can skip the network. On a mismatch, use the live
contract before making any change.

Public, content-addressed assets can use ordinary browser caching. Daybook's
preview serves hashed knowledge JSON with
`Cache-Control: public, max-age=2592000, immutable` and revalidates the stable
discovery URL. Mutable URLs are never immutable. See the
[HTTP caching guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching).

## Expiry

The Node helper keeps each version for 30 days after its last successful use.
A successful revalidation or exact lookup renews only that version. Failed
requests and speculative reads never renew it. Expired entries are pruned on
access. Set `AGENTIC_INTERFACE_CACHE_DIR` to an empty string to disable disk
storage. Storage eviction or disabled persistence leaves discovery working.

## Helper usage

In a persistent Node host, import `discover` and `cachedIndex` from
`scripts/discover.mjs`. Call `await discover(url)` on a fresh visit and pass
only the relevant entries to the model. `cachedIndex(url, identity)` reuses a
matching origin and identity without a network request.

## Never cache

Credentials, approvals, records, selection handles, request IDs or command
outcomes. Respect `private` and `no-store`. Discard invalid bytes. On failure,
never treat an old catalog as current and never retry a mutation.
