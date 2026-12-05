$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
foreach ($file in @('package-lock.json','Dockerfile.team','compose.team.yaml','prisma/migrations/20261016000700_candidate_grading/migration.sql')) { if (!(Test-Path -LiteralPath $file)) { throw "Required file missing: $file" } }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stage = Join-Path ([IO.Path]::GetTempPath()) ('CodeBench-Handover-' + $stamp)
New-Item -ItemType Directory -Path $stage | Out-Null
foreach ($folder in @('app','components','lib','prisma','scripts','tests','handover','docs')) {
  if (Test-Path -LiteralPath $folder) { Copy-Item -LiteralPath $folder -Destination $stage -Recurse }
}
if (Test-Path -LiteralPath 'public') {
  $public = Join-Path $stage 'public'
  New-Item -ItemType Directory -Path $public | Out-Null
  Get-ChildItem -LiteralPath 'public' -Force | Where-Object { $_.Name -ne 'monaco' } | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $public -Recurse }
}
$rootFiles = Get-ChildItem -File -Force | Where-Object { $_.Name -in @('package.json','package-lock.json','tsconfig.json','next.config.ts','next-env.d.ts','.dockerignore','.gitignore') -or $_.Name -like 'Dockerfile*' -or $_.Name -like 'compose*.yaml' -or $_.Name -like 'compose*.yml' -or $_.Extension -eq '.md' }
foreach ($file in $rootFiles) { Copy-Item -LiteralPath $file.FullName -Destination $stage }
# Guard against accidentally nested private files. This is not a full secret scanner.
$private = Get-ChildItem -LiteralPath $stage -Recurse -File -Force | Where-Object { $_.Name -like '.env*' -or $_.Extension -in '.dump','.pem','.key','.vdi','.vmdk','.sav','.log' }
if ($private) { throw 'Potential private file found in the staging folder. Export stopped; review the staging folder locally. Do not paste file contents.' }
$ignore = Join-Path $stage '.gitignore'
Add-Content -LiteralPath $ignore -Value "`n.env*`nnode_modules/`n.next/`n.data/`n*.dump`n*.zip`n"
$out = Join-Path $env:USERPROFILE ('Desktop\CodeBench-Team-Handover-' + $stamp + '.zip')
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $out, [IO.Compression.CompressionLevel]::Optimal, $false)
Write-Host ('Created source-only handover ZIP: ' + $out)
Write-Host ('Staging copy retained for review: ' + $stage)
Write-Host 'No .env files, database backup, VM, node_modules or .next were intentionally included.'
Write-Host 'Before sharing, inspect the archive and review source/Compose/docs for hardcoded credentials and personal data.'
Write-Host 'Transfer authorized credentials and a consented development backup separately through a private channel.'
