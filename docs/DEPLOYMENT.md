# Ghost Atlas production releases

Production uses the private repository's CI workflow and the Vercel Hobby project `ghost-atlas`. The public origin is [ghost-atlas-liart.vercel.app](https://ghost-atlas-liart.vercel.app). Each release requires a push to `main` and successful frontend and offline checks.

## Before merge

1. In [Vercel account tokens](https://vercel.com/account/tokens), create a dedicated expiring token scoped to the Hobby team that owns this project. Save it directly as `VERCEL_TOKEN` in [GitHub Actions repository secrets](https://github.com/Asembris/Ghost-Atlas/settings/secrets/actions). Rotate before expiry. Keep the value out of chat, shell arguments, local files and Vercel runtime settings.
2. Configure `VERCEL_ORG_ID` (the owning team ID) and `VERCEL_PROJECT_ID` (the project ID) as [GitHub Actions repository variables](https://github.com/Asembris/Ghost-Atlas/settings/variables/actions). These are [CLI target identifiers](https://vercel.com/docs/cli/global-options), never credentials. Use the IDs from the Vercel team and project settings. Keep the token exclusively in the Actions secret. The frontend job checks the variable fingerprints offline on main and same-repository PRs.
3. Keep the Vercel project root at the repository root. Preserve `git.deploymentEnabled: false` in [vercel.json](../vercel.json). This [disables automatic Git deployments](https://vercel.com/docs/project-configuration/git-configuration) including previews. The GitHub app connection alone cannot authenticate the CI runner. Do not deploy the repository directory by hand.
4. Review changes to the workflow, release scripts, dependencies and configuration before merge. Restrict direct pushes to trusted maintainers. The release step alone receives the token. It checks both SHA-256 fingerprints locally, then reads [the team by ID](https://vercel.com/docs/rest-api/teams/get-a-team) and [the project under that team](https://vercel.com/docs/rest-api/projects/find-a-project-by-id-or-name). It verifies the Hobby plan, both returned IDs, ownership, project name and any Git link. No membership enumeration is required. Recreating or moving the project requires reviewing the pins in `frontend/scripts/target.mjs` and the production origin in `smoke.mjs`.

## Release and verification

- `frontend` checks the locked build in Chrome with production response headers. It copies only the ten allowed public files, including the verified third-party notices, to a fresh `.vercel/output/static` and generates [Build Output API v3](https://vercel.com/docs/build-output-api/configuration) routing metadata. A SHA-256 digest covers sorted paths and file hashes. The Actions artifact expires after one day. PRs rehearse upload, download and digest verification without deploying.
- `verify` independently checks the Python replay, public export and geographic asset. A failure in either job blocks production.
- `deploy` runs only on a push to `main`. Releases serialize without interrupting an active upload. An older rerun skips publication if the branch has advanced. The job downloads by artifact ID, checks the digest and inspects the CLI dry-run manifest. It runs `vercel deploy --prebuilt --prod` from the isolated release folder. No separate Vercel build, server functions, runtime secrets or live inference are involved.
- The smoke check fetches the public alias without credentials or redirects. It compares every byte and MIME type, checks the security headers, revalidation for HTML and notices and one-year immutable caching for hashed assets, and expects a missing path to return 404. Retries allow for alias propagation. A failed smoke check marks CI red **after publication**. It does not undo the release.

To rehearse locally with Node 24, run the following from `frontend` with locked dependencies installed. Choose a fresh staging directory on each run. Create the ignored `.npm-cache` parent first if absent.

```sh
npm run build
npm run browser
node scripts/output.mjs pack ../.npm-cache/rehearsal
node scripts/check-release.mjs ../.npm-cache/rehearsal
```

## Recovery

- On a fingerprint mismatch, check the IDs and target before changing anything. A 403 during a team or project lookup identifies the denied operation. Check the token’s expiry, scope and access to that specific resource. Keep the token scoped to the owning team. Rotate it if necessary, then rerun the failed job on the current `main` push. If the artifact expired, rerun all jobs on that push. Check the production alias before retrying a release that may have completed.
- On a bad release, stop other pending releases. In Vercel open `ghost-atlas` → Deployments, confirm the current and previous production versions, select **Instant Rollback** and verify the restored alias. [Hobby supports the immediately previous production deployment](https://vercel.com/docs/instant-rollback). Check the opening, map recovery and execution explorer. With the previous verified package available, run `node frontend/scripts/smoke.mjs <previous-release-directory>` against the restored version.
- A first deployment has no rollback target. Fix forward through a reviewed PR. For suspected exposure take the affected deployment offline immediately, revoke any affected credential and inspect cached copies. Rollback alone cannot retract downloaded files.
- Revert the faulty change or apply a fix through a PR. Confirm Vercel's rollback state and restore automatic domain assignment when ready. Verify both checks, the next release and its public smoke result.
