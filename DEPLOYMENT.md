# Publishing Occupied

Production: https://occupied-three.vercel.app

Vercel project: https://vercel.com/supx-s-projects/occupied

The production site was checked without login: page HTTP 200, AI enabled, and a real Gemini negotiation succeeded. GitHub automatic deployments are not connected yet; install the Vercel GitHub app and connect `Suprxtim/Occupied` in the project's Git settings to enable deploy-on-push.

The app requires both the files in `public/` and the functions in `api/`. A static-only host cannot run Gemini negotiation.

## Vercel

1. Sign in: `npx --yes vercel@latest login`.
2. Link the Occupied project: `npx --yes vercel@latest link --yes --project occupied`. Its framework preset must be **Other**; `vercel.json` sets `framework: null` explicitly to prevent browser JavaScript being detected as a Node backend.
3. Upload the Gemini environment variables securely: `node scripts/set-production-env.mjs`. This reads your local `.env`, sends the key through stdin, and marks it as a Vercel secret. It never places the key in source files or command-line arguments.
4. Deploy: `npx --yes vercel@latest deploy --prod --yes`.
5. Test the resulting public URL in a signed-out/private browser. Confirm `/api/status` reports `aiEnabled: true`, then send an original custom negotiation and confirm it returns an AI response. Check any deployment protection settings if judges are asked to sign in.

`.vercelignore` excludes `.env`, Git internals, and local test artifacts. `vercel.json` configures the static output and the negotiation function's runtime budget.

## Connect a domain purchased from Name.com

You can use the generated Vercel URL while setting this up. No domain transfer or separate hosting purchase is required.

1. In your Vercel project, open **Settings → Domains → Add Existing**. Add both `yourdomain.com` and `www.yourdomain.com`. Choose which should be primary and redirect the other to it.
2. Vercel displays the exact DNS records for this project. Use those values rather than an IP or CNAME copied from another project or an older tutorial.
3. At Name.com, open **My Domains → your domain → Manage DNS Records**. If Name.com is your DNS provider, add:

| Type | Host | Answer |
| --- | --- | --- |
| A | Root / blank Host | The root-domain IP shown by Vercel |
| CNAME | `www` | The project-specific CNAME target shown by Vercel |
| TXT, if requested | Exactly as shown | Vercel's ownership-verification value |

4. Replace conflicting website/parking records for these exact hostnames; preserve unrelated email and verification records. Keep the default TTL unless Vercel says otherwise. If your nameservers point elsewhere, make the changes at that DNS provider instead.
5. Return to Vercel and refresh the domain configuration. Wait for valid configuration and certificate issuance, then test the HTTPS URL and a Gemini negotiation. DNS changes may take time to propagate.

Official references: [Vercel custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain), [Name.com A records](https://www.name.com/support/articles/115004893508-adding-an-a-record), [Name.com CNAME records](https://www.name.com/support/articles/115004895548-adding-a-cname-record).
