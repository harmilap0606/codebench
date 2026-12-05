param([switch]$Initialize,[switch]$MaintenanceConfirmed)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function dc {
 & docker compose @args
 if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed. Stop and resolve the preceding error.' }
}
try { $engine=& docker info --format '{{.OSType}}' 2>$null }
catch { throw 'Start Docker Desktop and retry.' }
if ($LASTEXITCODE -ne 0 -or $engine -ne 'linux') { throw 'Start Docker Desktop with its Linux engine, then retry.' }
if (@(Get-ChildItem -Filter 'compose.team.*.yaml' -File).Count -gt 0) {
 throw 'Shared endpoint overlays found. Review them before local default startup.'
}
dc config --quiet
$marker=Join-Path $PSScriptRoot '.local-aiven-initialized.json'
$lockHash=(Get-FileHash -LiteralPath package-lock.json -Algorithm SHA256).Hash
if (-not $Initialize) {
 if (-not (Test-Path -LiteralPath $marker)) { throw 'First use: run .\Start-Project.ps1 -Initialize -MaintenanceConfirmed' }
 $saved=Get-Content -LiteralPath $marker -Raw | ConvertFrom-Json
 if ($saved.LockHash -ne $lockHash) { throw 'Dependencies changed. Plan maintenance and rerun -Initialize -MaintenanceConfirmed.' }
 $names=@(& docker ps -a --format '{{.Names}}')
 if ($LASTEXITCODE -ne 0) { throw 'Could not inspect Docker containers.' }
 foreach ($name in @('recruitlab-development-web-1','recruitlab-development-mail-worker-1')) {
  if ($names -contains $name) {
   # Inspect only the origin entry, including on a stopped container; never dump all env values.
   $template='{{json .Config.Env}}'
   $raw = & docker inspect --format $template $name
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the current origin.' }
$currentOrigin = @()
foreach ($entry in (ConvertFrom-Json -InputObject ($raw -join "`n"))) {
    if ([string]$entry -like 'APP_ORIGIN=*') {
        $currentOrigin += [string]$entry
    }
}
$raw = $null
   if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the current origin.' }
   if ($currentOrigin.Count -ne 1 -or $currentOrigin[0] -cne 'APP_ORIGIN=http://127.0.0.1:3001') {
    throw 'An existing service uses another origin. Use coordinated -Initialize mode before switching.'
   }
  }
 }
}
if ($Initialize) {
 if (-not $MaintenanceConfirmed) { throw 'Initialization changes local/public mode; use -MaintenanceConfirmed after coordinating idle shared queues.' }
 # Image build does not modify packages in existing running dependency volumes.
 dc build web
 $cert=(Resolve-Path -LiteralPath '.certs/aiven-ca.pem').Path
 Get-Content -LiteralPath './Read-Queues.mjs' -Raw |
  docker run --rm -i --env-file .env.aiven `
   --mount "type=bind,source=$cert,target=/run/secrets/aiven-ca.pem,readonly" `
   --entrypoint node recruitlab-development-web:latest '--input-type=module'
 if ($LASTEXITCODE -ne 0) { throw 'Shared queue check failed. Existing services were not stopped.' }
 # Agree no new shared traffic during the preflight and mode switch.
 dc stop web validation-worker grading-worker analysis-worker attempt-worker mail-worker
 $names=@(& docker ps -a --format '{{.Names}}')
 if ($LASTEXITCODE -ne 0) { throw 'Could not list existing containers.' }
 $gateway='false'
 if ($names -contains 'recruitlab-development-funnel-gateway-1') {
  $gateway=& docker inspect --format '{{.State.Running}}' recruitlab-development-funnel-gateway-1
  if ($LASTEXITCODE -ne 0) { throw 'Gateway inspect failed.' }
 }
 if ($gateway -eq 'true') {
  docker stop recruitlab-development-funnel-gateway-1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Gateway stop failed.' }
 }
 dc run --rm --no-deps -T `
  -e 'DATABASE_URL=postgresql://unused:unused@127.0.0.1:5432/unused' `
  -e 'JUDGE0_URL=http://127.0.0.1:9' --entrypoint sh web -lc `
  'npm ci --include=dev && npm run db:generate && npm test'
 # This only reads existing Aiven data/identity. It does NOT apply migrations.
 dc run --rm --no-deps -T --entrypoint node web scripts/db-check.mjs
}
dc up -d --no-deps web
$healthy=$false
for ($i=0;$i -lt 60;$i++) {
 $health=& docker inspect --format '{{.State.Health.Status}}' recruitlab-development-web-1 2>$null
 if ($LASTEXITCODE -eq 0 -and $health -eq 'healthy') { $healthy=$true;break }
 Start-Sleep -Seconds 3
}
if (-not $healthy) { dc logs --tail 30 web;throw 'Web did not become healthy. No new workers started by this step.' }
dc exec -T web node scripts/db-check.mjs
dc exec -T web node scripts/check-aiven-judge.mjs
dc up -d --no-deps validation-worker grading-worker analysis-worker attempt-worker mail-worker
dc ps
if ($Initialize) {
 @{LockHash=$lockHash;Mode='Aiven-local-3001'} | ConvertTo-Json |
  Set-Content -LiteralPath $marker -Encoding UTF8
}
Write-Host 'Open http://127.0.0.1:3001/login'
Write-Host 'Aiven stays remote. Keep the existing Judge0 VM and SSH tunnel online.'
Start-Process 'http://127.0.0.1:3001/login'

# OPTIONAL TAILSCALE / PUBLIC MODE — intentionally commented out.
# Do NOT just enable Funnel on the local-origin web; login/save origins would differ.
# First coordinate idle mail/assessment queues and explicitly switch web/mail to the
# preserved public Compose combinations. Do not run the default local Compose and
# public file combinations at the same time on port 3001.
# $ts = Join-Path $env:ProgramFiles 'Tailscale/tailscale.exe'
# & $ts status
# & $ts funnel --https=443 off
# & $ts funnel --bg --https=443 http://127.0.0.1:3002
# & $ts funnel status
