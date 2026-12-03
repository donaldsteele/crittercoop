# Launch checklist: crittercoop.com

Status as of 2026-12-02.

## Done

- [x] Registrar DNS for `crittercoop.com` entered at Namecheap (values checked against GitHub's "Managing a custom domain" docs):
  - `A`: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153
  - `AAAA`: 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153
  - `www`: `CNAME` to `donaldsteele.github.io`
- [x] GitHub account, Settings, Pages: `crittercoop.com` verified (TXT record).
- [x] Repo Pages enabled with `build_type=workflow`.
- [x] Repo Pages custom domain set to `crittercoop.com` (via the API).

## Still to do

- [ ] Registrar: auto-renew on.
- [ ] Repo, Settings, Pages: tick **Enforce HTTPS** once the certificate is issued.

## Verify after the first deploy

- [ ] `dig +short crittercoop.com` returns the four `A` addresses.
- [ ] `curl -sI https://crittercoop.com/` returns `HTTP/2 200`.
- [ ] `curl -sI https://www.crittercoop.com/` returns a 301 to `https://crittercoop.com/`.
- [ ] `curl -sI http://crittercoop.com/` redirects to https.
- [ ] `BASE_URL=https://crittercoop.com npm run e2e -- share` passes.

## Real-device checklist

Record the result next to each line (date, device, OS/browser version, pass/fail).

- [ ] iPhone Safari: Add to Home Screen, open, create a coop, hatch.
- [ ] Android Chrome: Install, open, create a coop, hatch.
- [ ] In-app scan of a QR shown on the other phone's screen, then adopt.
- [ ] iPhone Camera app scanning a QR: the Safari home-screen panel appears, Copy link, paste in the installed app, adopt.
- [ ] Open the installed app once while online, then check Settings says **Ready for offline play**.
- [ ] Airplane mode, reopen: the coop loads.

## Notes

- Workflow-based Pages deploys use the custom domain from the repo's Pages settings. `public/CNAME` is kept as documentation of intent.
