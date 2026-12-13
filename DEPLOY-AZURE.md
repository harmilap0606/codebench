# Azure deployment and GitHub CI/CD

This deployment runs the CodeBench web app and Judge0 on the existing Ubuntu VM. GitHub Actions tests changes on `main`, builds commit-tagged container images, and publishes them to the existing Azure Container Registry (ACR). It publishes a release marker only after both images have been built successfully, so a VM starting later cannot combine images from different builds. The workflow never starts the VM. If the VM is running, the workflow deploys the commit; if it is deallocated, deployment is deferred. After the first successful deployment, a VM boot service deploys the latest fully published `main` release the next time the VM starts.

The application database remains the configured external PostgreSQL service. The Judge0 database and Redis run as containers on the VM. The project-runner service remains disabled until its private access and sandbox configuration are separately qualified.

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
```

Confirm that the database maintainer has reviewed and approved any pending migrations before deploying. The deployment checks migration status but does not apply schema changes automatically.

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
