$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
docker compose -f compose.migrations.yaml config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Migration configuration invalid.' }
docker compose -f compose.migrations.yaml run --rm --no-deps -T migrate node scripts/db-migrate.mjs check
if ($LASTEXITCODE -ne 0) { throw 'Aiven migrator/shadow check failed. No migration applied. Verify existing Aiven role, shadow DB, CA, allowlist and credentials privately.' }
Write-Host 'Aiven migration and shadow identities verified. No schema changes applied.'
