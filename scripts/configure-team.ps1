$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$targets = @('.env.team.db','.env.team.runtime','.env.team.migrations','.env.team.mail')
foreach ($file in $targets) { if (Test-Path -LiteralPath $file) { throw 'Teammate configuration already exists. Do not overwrite credentials for an initialized database. Ask for an update/rotation procedure.' } }
foreach ($file in @('compose.team.yaml','scripts/db-safety.mjs','prisma/schema.prisma','prisma/migrations/20261016000700_candidate_grading/migration.sql')) {
  if (!(Test-Path -LiteralPath $file)) { throw "Required Step 8 handover file missing: $file" }
}
function New-RandomBytes([int]$count) {
  $bytes = New-Object byte[] $count
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return ,$bytes
}
function New-Password { return ([BitConverter]::ToString((New-RandomBytes 24))).Replace('-','').ToLowerInvariant() }
$app = New-Password
$migrator = New-Password
$owner = New-Password
# Preserve an explicitly transferred original mail key when present. Never display it.
$mailKey = $null
if (Test-Path -LiteralPath '.env.local') {
  $line = Get-Content -LiteralPath '.env.local' | Where-Object { $_ -match '^\s*MAIL_OUTBOX_KEY\s*=' } | Select-Object -Last 1
  if ($line) { $mailKey = ($line -split '=',2)[1].Trim().Trim('"').Trim("'") }
}
if (!$mailKey) { $mailKey = [Convert]::ToBase64String((New-RandomBytes 32)) }
if ($mailKey -notmatch '^[A-Za-z0-9+/]{43}=$') { throw 'Transferred mail key format is invalid. Review privately; do not paste it into chat.' }
@("POSTGRES_PASSWORD=$owner", "TEAM_APP_PASSWORD=$app", "TEAM_MIGRATOR_PASSWORD=$migrator") | Set-Content -LiteralPath '.env.team.db' -Encoding ASCII
@("DATABASE_URL=postgresql://recruitlab_app:${app}@team-db:5432/recruitlab?schema=public", 'APP_ORIGIN=http://127.0.0.1:3003', 'MAIL_PUBLIC_ORIGIN=http://127.0.0.1:3003', "MAIL_OUTBOX_KEY=$mailKey", 'JUDGE0_URL=', 'JUDGE0_AUTH_TOKEN=', 'JUDGE0_PYTHON_ID=71', 'JUDGE0_JAVASCRIPT_ID=63') | Set-Content -LiteralPath '.env.team.runtime' -Encoding ASCII
@("DATABASE_URL=postgresql://recruitlab_migrator:${migrator}@team-db:5432/recruitlab?schema=public", "SHADOW_DATABASE_URL=postgresql://recruitlab_migrator:${migrator}@team-db:5432/recruitlab_shadow?schema=public") | Set-Content -LiteralPath '.env.team.migrations' -Encoding ASCII
if (Test-Path -LiteralPath '.env.mail') {
  $smtpLines = @(Get-Content -LiteralPath '.env.mail' | Where-Object { $_ -match '^\s*SMTP_(USER|APP_PASSWORD)\s*=' })
  if ($smtpLines.Count -ne 2) { throw 'Expected exactly one SMTP_USER and one SMTP_APP_PASSWORD in the private sender file. Review locally; do not display values.' }
  $smtpLines | Set-Content -LiteralPath '.env.team.mail' -Encoding UTF8
  Write-Host 'Only SMTP credentials copied from the privately supplied sender file. No mail was sent.'
} else {
  @('SMTP_USER=','SMTP_APP_PASSWORD=') | Set-Content -LiteralPath '.env.team.mail' -Encoding ASCII
  Write-Host 'Mail credentials are not configured yet. Keep the mail worker OFF until the dedicated sender configuration is supplied privately.'
}
# Init scripts must remain LF even after a Windows ZIP/Git checkout.
foreach ($script in @('.\handover\init-team-db.sh','.\handover\restore-team-db.sh')) {
  $path = (Resolve-Path $script).Path
  $text = [IO.File]::ReadAllText($path).Replace("`r`n", "`n")
  [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding $false))
}
Write-Host 'Private teammate configuration created. Existing local/remote environment files were not modified.'
Write-Host 'No containers started, no database changed, no Judge0 configured, no email sent.'
Write-Host 'Never share .env.team.* in a public repository. Do not rerun this script for an existing database volume.'
Remove-Variable app, migrator, owner, mailKey, line -ErrorAction SilentlyContinue
