# Certificate print PDF end-to-end audit

Audit date: 2026-08-03 (UTC)

## Conclusion

The confirmed failing boundary is `connect-livereload` 0.6.1. Chrome navigation
requests advertise `text/html` in `Accept`. The middleware therefore patches
`res.write` and `res.end`, converts the PDF `Buffer` to a UTF-8 string, and sends
the re-encoded bytes. The server-side file and controller-level test remain valid
because neither passes through this response patch. A PowerShell/curl request
with the usual `Accept: */*` also bypasses the patch, explaining the earlier
byte-for-byte HTTP result.

This was reproduced without relying on PDF self-validation: the same 854-byte
PDF served through Express and live reload was unchanged with `Accept: */*`, but
became 1,201 bytes with a Chrome navigation `Accept` header. Its SHA-256 changed
from `85cef3b550027db7e11f19a5cfedbf22165a0c5d496ebb9b361bb1f52670625a`
to `368e7a57afa1f1c95f738d7e744e56ccc618741c450fc96726b996eeae57f7d6`.
The corruption starts at byte 11 even though `%PDF-` and `%%EOF` survive.

The application fix excludes `/certificate/:id/print` from live-reload
instrumentation. The controller now emits only `Content-Type`,
`Content-Disposition`, and `Cache-Control: no-store`. A regression test makes an
HTTP request with Chrome's HTML-bearing `Accept` header and asserts exact binary
equality.

## Frozen state

| Item | Recorded value |
| --- | --- |
| Commit before audit | `ab440d680ddbdad88991020e4af3598ca7a68aaa` |
| Branch | `work` |
| Uncommitted changes | none |
| Controller backup | `/tmp/AdminCertificateController.js.audit-backup-ab440d6` |
| Working directory | `/workspace/nyttcedu.com` |
| Node.js / npm | `v20.20.2` / `11.4.2` |
| Express / pdf-lib | `4.22.2` / `1.17.1` |
| Declared start command | `npm start` → `node --trace-deprecation ./bin/www` |
| Port 5001 at audit time | no listener; no Node application process |
| Host OS | Linux audit container; target Windows version unavailable |
| Chrome version | unavailable; no browser installed in audit container |

The target Windows process command line, PID, repository path, Chrome build, HAR,
cookies, extensions, and profile state cannot be observed from this Linux
container. No sensitive cookies were captured. These limitations do not affect
the response-corruption reproduction, but they prevent claiming that the target
Windows browser was manually retested.

## Middleware and route audit

Execution order is: live reload; session; Morgan; JSON parser; URL-encoded
parser; cookie parser; public static files; Passport initialize; Passport
session; flash; flash-locals middleware; frontend routers; admin routers (the
certificate router is mounted after admission); 404 forwarder; error renderer.

Only `connect-livereload` was found to monkey-patch `res.write`, `res.end`, and
`res.writeHead`. It selects requests from `Accept`, not response `Content-Type`.
No compression or Helmet dependency, global security-header middleware, service
worker registration, CacheStorage/fetch handler, response wrapper, or second
print route was found. The sole print route is authenticated and terminates in
`PrintCertificatePdf`; its handler does not call `next()` after sending. An
expired session redirects to `/admin-login` before the controller and cannot
explain the logged active controller plus PDF status 200.

## PDF evidence

The frozen controller output was 1,078 bytes, SHA-256
`9d769cf37e9169f05465753d66e4459d9d685ba6a17c942152b511c52dcd937f`,
started with `%PDF-1.7`, ended with `startxref 871 %%EOF`, contained one
842×595 page, and reloaded with pdf-lib. Controlled `Hello PDF` outputs were:

* default/object-stream form: 854 bytes;
* `useObjectStreams: false`: 1,277 bytes;
* compatible options (`useObjectStreams: false`, `addDefaultPage: false`,
  `objectsPerTick: 20`): 1,277 bytes and identical to the prior variant.

The uncompressed-xref variant exposes a valid page tree, MediaBox, Helvetica
Type1 resource, non-empty Flate content stream (declared length 99), xref,
trailer, catalog, and no encryption/security handler. `qpdf`, `pdfinfo`, `mutool`,
Ghostscript, and `pdftotext` were unavailable and were not installed. No alternate
server PDF library is installed.

## Evidence matrix

`N/O` means not observable in this container; it is not treated as a pass.

| Case | Generated | Size / SHA-256 | Signature / EOF | Independent parser | Disk | HTTP | Chrome | Edge | Acrobat | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Disk-generated PDF | yes | 1,078 / `9d769c…937f` | yes / yes | unavailable | N/O | n/a | N/O | N/O | N/O | pdf-lib reload: valid |
| Static known-good public PDF | not added | n/a | n/a | unavailable | N/O | N/O | N/O | N/O | N/O | unnecessary after boundary reproduction; no temporary production asset retained |
| Known-good via controller `sendFile` | not added | n/a | n/a | unavailable | N/O | N/O | N/O | N/O | N/O | no temporary route retained |
| Generated via controller `sendFile` | not added | n/a | n/a | unavailable | N/O | N/O | N/O | N/O | N/O | response method is downstream of corrupting middleware |
| Generated via `res.send(Buffer)` | yes | 854 / `85cef3…625a` source | yes / yes | unavailable | n/a | pass with `*/*`; corrupt with Chrome Accept before fix | reproduced corrupt request semantics | N/O | N/O | 1,201 / `368e7a…f7d6` before fix |
| Pre-middleware isolation | yes | 854 / `85cef3…625a` | yes / yes | unavailable | n/a | pass | browser binary unavailable | N/O | N/O | equivalent request without live-reload patch preserves bytes |
| pdf-lib default | yes | 854 / `85cef3…625a` | yes / yes | unavailable | N/O | pass after fix | manual N/O | N/O | N/O | used for HTTP regression |
| `useObjectStreams:false` | yes | 1,277 / `8ca17d…71c3` | yes / yes | structural inspection only | N/O | not needed | N/O | N/O | N/O | save options do not address transport corruption |
| PowerShell download | target artifact unavailable | n/a | n/a | unavailable | n/a | N/O | n/a | n/a | n/a | curl `Accept: */*` equivalent preserves source bytes |
| Chrome download/HAR | unavailable | expected corrupt pre-fix; target hash N/O | N/O | unavailable | N/O | N/O | N/O | n/a | n/a | exact target HAR still should be retained as acceptance evidence |
| Edge | unavailable | n/a | n/a | unavailable | N/O | N/O | n/a | N/O | n/a | browser absent |
| Acrobat | unavailable | n/a | n/a | unavailable | N/O | N/O | n/a | n/a | N/O | reader absent |
| Firefox | unavailable | n/a | n/a | unavailable | N/O | N/O | N/O | n/a | n/a | browser absent |

## Decision and follow-up

The exact root cause is binary UTF-8 transcoding by global live-reload middleware,
not PDF generation, layout, fonts, coordinates, database mapping, authentication,
cache, service workers, or object streams. The smallest safe change is the route
exclusion plus minimal response headers in `app.js`, `config/live_reload.js`, and
the print controller. Risk is limited to loss of live-reload injection on this
binary route; HTML routes retain live reload. The regression test covers the
previously missing browser-like `Accept` header boundary.

No temporary route or known-good public file was added. Generated audit PDFs are
not retained. Existing verbose controller diagnostics and its disk debug artifact
remain part of the pre-existing minimal route and should be removed only after a
real Windows acceptance run captures matching server/browser SHA-256 values.

**Layout decision: NO-GO.** Do not restore the certificate layout until Chrome on
the target Windows host has been restarted with this commit, the real navigation
response hash matches the server buffer, and the PDF opens in Chrome. Edge and
Acrobat direct-file/HTTP checks should also be recorded. Once those acceptance
checks pass, the transport root cause is confirmed in the target environment and
layout restoration can receive a separate GO decision.
