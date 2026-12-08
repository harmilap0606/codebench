# Run locally in Windows PowerShell from the project root. Never paste credentials into chat.
$ErrorActionPreference = "Stop"
$envPath = Join-Path (Get-Location).Path ".env.local"
if (-not (Test-Path -LiteralPath $envPath)) { throw "Run this script from the existing CodeBench project root with .env.local present." }
$sender = (Read-Host "Dedicated Gmail sender address").Trim().ToLowerInvariant()
if ($sender -notmatch '^[^\s@]+@[^\s@]+\.[^\s@]+$') { throw "Enter a valid sender email address." }
$secure = Read-Host "Google App Password (not your normal password)" -AsSecureString
$plain = ([System.Net.NetworkCredential]::new("", $secure).Password -replace '\s','')
if ($plain -notmatch '^[a-zA-Z0-9]{16}$') { throw "Expected the 16-character Google App Password. No files changed." }
$lines = [System.IO.File]::ReadAllLines($envPath)
$keyLine = @($lines | Where-Object { $_ -match '^\s*MAIL_OUTBOX_KEY\s*=' })
if ($keyLine.Count -gt 1) { throw "Duplicate mail key entries; stop for configuration review." }
if ($keyLine.Count -eq 1) {
    $key = ($keyLine[0] -replace '^\s*MAIL_OUTBOX_KEY\s*=','').Trim().Trim('"').Trim("'")
    if ($key -notmatch '^[A-Za-z0-9+/]{43}=$') { throw "Existing mail key is invalid. Do not rotate it without reviewing queued email." }
} else {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $key = [Convert]::ToBase64String($bytes)
}
$kept = @($lines | Where-Object { $_ -notmatch '^\s*(MAIL_OUTBOX_KEY|MAIL_PUBLIC_ORIGIN)\s*=' })
$utf8 = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllLines($envPath, [string[]]($kept + "MAIL_OUTBOX_KEY=$key" + "MAIL_PUBLIC_ORIGIN=http://127.0.0.1:3001"), $utf8)
[System.IO.File]::WriteAllLines((Join-Path (Get-Location).Path ".env.mail"), [string[]]@("SMTP_USER=$sender", "SMTP_APP_PASSWORD=$plain"), $utf8)
# Preserve existing ignore rules, adding explicit exclusions before dependency-image builds.
foreach ($entry in @(@{Path=".gitignore";Lines=@('.env','.env.*','!.env.example','node_modules/','.next/','.data/','*.dump','*.zip','*.tsbuildinfo')}, @{Path=".dockerignore";Lines=@('.env','.env.*','node_modules','.next','.git','.data','*.dump','*.zip')})) {
    $path = Join-Path (Get-Location).Path $entry.Path
    [string[]]$existing = @()
    if (Test-Path -LiteralPath $path) { $existing = [System.IO.File]::ReadAllLines($path) }
    foreach ($rule in $entry.Lines) { if ($existing -notcontains $rule) { $existing += $rule } }
    [System.IO.File]::WriteAllLines($path, [string[]]$existing, $utf8)
}
Remove-Variable secure, plain, key, keyLine, lines, kept, bytes -ErrorAction SilentlyContinue
Write-Host "Mail configuration saved without displaying credentials. Existing mail key preserved when present. Local-only link origin: http://127.0.0.1:3001."
Write-Host "Do not share .env.local or .env.mail. Recreate the web container after migration so it receives the new email settings."
