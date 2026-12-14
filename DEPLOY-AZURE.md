# Azure deployment and GitHub CI/CD

This deployment runs the CodeBench web app and Judge0 on the existing Ubuntu VM. GitHub Actions tests changes on `main`, builds commit-tagged container images, and publishes them to the existing Azure Container Registry (ACR). It publishes a release marker only after both images have been built successfully, so a VM starting later cannot combine images from different builds. The workflow never starts the VM. If the VM is running, the workflow deploys the commit; if it is deallocated, deployment is deferred. After the first successful deployment, a VM boot service deploys the latest fully published `main` release the next time the VM starts.

The application database remains the configured external PostgreSQL service. The Judge0 database and Redis run as containers on the VM. The project-runner service is installed on the VM and is exposed only through a private Docker-network HTTPS proxy. It remains disabled in CodeBench until the pinned image has passed the synthetic grading and PTY qualification.

## 1. Configure Azure identity and permissions

Sign in to Azure CLI and confirm you are using the subscription that owns the CodeBench VM and ACR. Then run this from the repository root in PowerShell:

```powershell
az login
.\deploy\azure\setup-cicd.ps1 -SubscriptionId '<subscription-id>'
```

The setup script adds a system-assigned identity to the VM, creates an RBAC-enabled Key Vault, and configures:

- VM identity: `AcrPull` on the existing ACR and `Key Vault Secrets User` on the new vault.
- GitHub Actions OIDC identity: `AcrPush` on the existing ACR and a custom role scoped to this VM. That role can read VM state and invoke VM Run Command; it cannot start/stop the VM or administer the subscription.
- OIDC trust: only `harmilap0606/codebench` pushes to `main`. No client secret is created.

No application credentials are created or copied by the script. It prints the non-secret values to add as **repository variables** under GitHub **Settings → Secrets and variables → Actions → Variables**:

| Variable | Value |
| --- | --- |
| `AZURE_CLIENT_ID` | Printed by the setup script |
| `AZURE_TENANT_ID` | Printed by the setup script |
| `AZURE_SUBSCRIPTION_ID` | Printed by the setup script |
| `AZURE_ACR_NAME` | Printed by the setup script |
| `AZURE_ACR_LOGIN_SERVER` | Printed by the setup script |
| `AZURE_VM_RESOURCE_GROUP` | Printed by the setup script |
| `AZURE_VM_NAME` | Printed by the setup script |
| `AZURE_KEYVAULT_NAME` | Printed by the setup script |
| `APP_DOMAIN` | The public DNS name you control, without `https://` |

These are identifiers, not credentials. Do not put database passwords, API keys, mail passwords, or certificates in GitHub variables.

## 2. Add production configuration to Key Vault

Prepare the following files locally from the matching `deploy/azure/*.example` templates. Fill them with the production configuration; do not use the development credentials in `judge0/judge0.conf`. Keep the files out of Git and do not paste their contents into chat.

| Key Vault secret | Local file |
| --- | --- |
| `codebench-app-env` | `app.env` |
| `codebench-execution-env` | `execution.env` |
| `codebench-ai-env` | `ai.env` |
| `codebench-mail-env` | `mail.env` |
| `codebench-migrations-env` | `migrations.env` |
| `codebench-judge0-conf` | `judge0.conf` |
| `codebench-aiven-ca` | Your Aiven CA certificate PEM file |
| `codebench-project-runner-ca` | Project runner private CA certificate |
| `codebench-project-runner-cert` | Project runner proxy server certificate |
| `codebench-project-runner-key` | Project runner proxy private key |
| `codebench-project-runner-env` | `project-runner.env` |
| `codebench-project-runner-client-env` | `project-runner-client.env` |

Use the Azure CLI `--file` option to upload each file, so values are not included in the command text. For example:

```powershell
$vault = '<AZURE_KEYVAULT_NAME printed by setup>'
az keyvault secret set --vault-name $vault --name codebench-app-env --file 'C:\secure\codebench\app.env' --output none
az keyvault secret set --vault-name $vault --name codebench-execution-env --file 'C:\secure\codebench\execution.env' --output none
az keyvault secret set --vault-name $vault --name codebench-ai-env --file 'C:\secure\codebench\ai.env' --output none
az keyvault secret set --vault-name $vault --name codebench-mail-env --file 'C:\secure\codebench\mail.env' --output none
az keyvault secret set --vault-name $vault --name codebench-migrations-env --file 'C:\secure\codebench\migrations.env' --output none
az keyvault secret set --vault-name $vault --name codebench-judge0-conf --file 'C:\secure\codebench\judge0.conf' --output none
az keyvault secret set --vault-name $vault --name codebench-aiven-ca --file 'C:\secure\codebench\aiven-ca.pem' --output none
az keyvault secret set --vault-name $vault --name codebench-project-runner-ca --file 'C:\secure\codebench\project-runner-ca.pem' --output none
az keyvault secret set --vault-name $vault --name codebench-project-runner-cert --file 'C:\secure\codebench\project-runner-cert.pem' --output none
az keyvault secret set --vault-name $vault --name codebench-project-runner-key --file 'C:\secure\codebench\project-runner-key.pem' --output none
az keyvault secret set --vault-name $vault --name codebench-project-runner-env --file 'C:\secure\codebench\project-runner.env' --output none
az keyvault secret set --vault-name $vault --name codebench-project-runner-client-env --file 'C:\secure\codebench\project-runner-client.env' --output none
```

Confirm that the database maintainer has reviewed and approved any pending migrations before deploying. The deployment checks migration status but does not apply schema changes automatically.

The project runner uses a private, pinned React/Vite image and a private HTTPS proxy attached only to the application Docker network. The deployment installs the runner service on the VM when it is first missing. The exact image ID is configured in `PROJECT_RUNNER_PROFILE_IMAGES` and `PROJECT_RUNTIME_IMAGE_DIGESTS`; do not enable the profile until `scripts/project-runtime-qualification.mjs` passes through the application container.

For the Azure app, `execution.env` (`codebench-execution-env`) supplies `PROJECT_RUNNER_URL`, `PROJECT_RUNNER_TOKEN`, `PROJECT_RUNTIME_IMAGE_DIGESTS`, and `PROJECT_RUNTIME_VERIFIED_PROFILES`. The separate `project-runner-client.env` (`codebench-project-runner-client-env`) is used for runner qualification and must use the same runner URL, token, and qualified image digest. Keep all existing profile entries when adding `node24-react-vite-v1`; other runtime profiles are not enabled by this procedure. Compose gives only `web`, `validation-worker`, and `grading-worker` the private runner CA for HTTPS; the Judge0 containers are unchanged.

After the runner is installed, dispatch **CodeBench project-runner maintenance** in `qualify` mode. Only after it reports `QUALIFIED`, update `codebench-project-runner-client-env` and `codebench-execution-env` with the exact runner token, endpoint, digest, and verified profile, then dispatch it in `enable` mode. Enable re-qualifies the runner, refreshes the app's execution environment from Key Vault, waits for queued/running validations and grading jobs to drain, and then recreates `web`, `validation-worker`, and `grading-worker`. If work does not drain within ten minutes or a health/configuration check fails, activation stops and restores the previous app execution environment. The grading worker also processes Judge0-backed work, so activation waits for its queue to empty; newly queued work can wait briefly during the restart and resumes afterward. It does not change Judge0 images, settings, or containers.

## 3. First deployment

The VM is intentionally left deallocated to avoid compute charges. Start it only when ready for the first deployment. Once it is running and GitHub variables and Key Vault secrets are in place, run the workflow on `main` from GitHub **Actions → CodeBench CI and Azure deployment → Run workflow**.

The first successful deployment installs the boot-time deployment service. For later pushes to `main`:

- While the VM is running, GitHub Actions deploys that commit after tests and image publishing succeed.
- While the VM is deallocated, GitHub Actions only tests and publishes images. It does not start the VM. The latest `main` release is deployed when the VM is next started.

If a push occurred while the VM was off **before the first successful deployment**, start the VM and run the workflow once; the boot service does not exist until that initial deployment succeeds.

## 4. Public HTTPS

Before sharing the site, point the selected domain's DNS A record to the VM's static public IP and allow inbound TCP ports 80 and 443 in the VM's network security group. Caddy provisions HTTPS after DNS resolves correctly. Keep SSH closed unless a separate, restricted access method is explicitly configured.

The existing public domain must be confirmed before setting `APP_DOMAIN`. DNS and inbound network rules are not changed by the CI/CD setup script.

## Cost and safety notes

- Deallocating the VM avoids its compute charges, but the managed disk and static public IP can still incur charges.
- The workflow uses GitHub OIDC, not a stored Azure client secret.
- Keep ACR, Key Vault, and the previous deployment available until the new site passes its health checks.
- Judge0 requires elevated container privileges in this Compose configuration. Do not treat the gVisor smoke test as complete project-runner qualification; the separate project-runner service remains disabled.
