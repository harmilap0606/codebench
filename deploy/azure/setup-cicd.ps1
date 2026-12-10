[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-fA-F-]{36}$')]
    [string]$SubscriptionId,

    [string]$ResourceGroup = 'codebench-pilot-indiasouthcentral',
    [string]$VmName = 'codebench-vm',
    [string]$AcrName = 'codebenchacr29405',
    [string]$Repository = 'harmilap0606/codebench',
    [string]$KeyVaultName
)

$ErrorActionPreference = 'Stop'
$azCommand = Get-Command az -ErrorAction SilentlyContinue
$script:AzPath = if ($azCommand) { $azCommand.Source } else { $null }
if ([string]::IsNullOrWhiteSpace($script:AzPath)) {
    $azCandidates = @(
        (Join-Path $env:ProgramFiles 'Microsoft SDKs\Azure\CLI2\wbin\az.cmd'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Azure CLI\wbin\az.cmd')
    )
    $script:AzPath = $azCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if ([string]::IsNullOrWhiteSpace($script:AzPath)) {
    throw 'Azure CLI was not found. Install it or add az.cmd to PATH, then sign in with az login.'
}

function Invoke-AzText {
    param([Parameter(Mandatory = $true)][string[]]$Arguments)

    $result = & $script:AzPath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Azure CLI failed: az $($Arguments[0])"
    }
    $text = ($result -join "`n").Trim()
    if ($text -eq 'None' -or $text -eq 'null') {
        return ''
    }
    return $text
}

function Add-RoleAssignmentIfMissing {
    param(
        [Parameter(Mandatory = $true)][string]$PrincipalId,
        [Parameter(Mandatory = $true)][string]$RoleName,
        [Parameter(Mandatory = $true)][string]$Scope
    )

    $query = "[?principalId=='$PrincipalId' && roleDefinitionName=='$RoleName'].id | [0]"
    $existing = Invoke-AzText @(
        'role', 'assignment', 'list', '--scope', $Scope, '--query', $query, '--output', 'tsv'
    )
    if ([string]::IsNullOrWhiteSpace($existing)) {
        Invoke-AzText @(
            'role', 'assignment', 'create',
            '--assignee-object-id', $PrincipalId,
            '--assignee-principal-type', 'ServicePrincipal',
            '--role', $RoleName,
            '--scope', $Scope,
            '--output', 'none'
        ) | Out-Null
    }
}

if ([string]::IsNullOrWhiteSpace($KeyVaultName)) {
    $KeyVaultName = 'codebench' + $SubscriptionId.Replace('-', '').Substring(0, 12)
}
if ($KeyVaultName -notmatch '^[A-Za-z0-9-]{3,24}$') {
    throw 'Key Vault name must be 3-24 letters, numbers, or hyphens.'
}
if ($Repository -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
    throw 'Repository must use the owner/name format.'
}

Invoke-AzText @('account', 'set', '--subscription', $SubscriptionId) | Out-Null
$activeSubscription = Invoke-AzText @('account', 'show', '--query', 'id', '--output', 'tsv')
if ($activeSubscription -ne $SubscriptionId) {
    throw 'The active Azure subscription does not match the requested subscription.'
}

$vmId = Invoke-AzText @(
    'vm', 'show', '--resource-group', $ResourceGroup, '--name', $VmName,
    '--query', 'id', '--output', 'tsv'
)
$acrId = Invoke-AzText @(
    'acr', 'show', '--name', $AcrName, '--query', 'id', '--output', 'tsv'
)
$acrLoginServer = Invoke-AzText @(
    'acr', 'show', '--name', $AcrName, '--query', 'loginServer', '--output', 'tsv'
)
$location = Invoke-AzText @(
    'vm', 'show', '--resource-group', $ResourceGroup, '--name', $VmName,
    '--query', 'location', '--output', 'tsv'
)

$null = Invoke-AzText @(
    'vm', 'identity', 'assign', '--resource-group', $ResourceGroup, '--name', $VmName,
    '--output', 'none'
)
$vmPrincipalId = Invoke-AzText @(
    'vm', 'show', '--resource-group', $ResourceGroup, '--name', $VmName,
    '--query', 'identity.principalId', '--output', 'tsv'
)
if ([string]::IsNullOrWhiteSpace($vmPrincipalId)) {
    throw 'Could not obtain the VM system-assigned identity.'
}

$vaultEntry = Invoke-AzText @(
    'keyvault', 'list',
    '--query', "[?name=='$KeyVaultName'].{id:id,location:location}",
    '--output', 'json'
)
$vaults = @()
if (-not [string]::IsNullOrWhiteSpace($vaultEntry) -and $vaultEntry.Trim() -ne '[]') {
    $vaults = @($vaultEntry | ConvertFrom-Json)
}
if ($vaults.Count -eq 0) {
    Invoke-AzText @(
        'keyvault', 'create',
        '--name', $KeyVaultName,
        '--resource-group', $ResourceGroup,
        '--location', $location,
        '--sku', 'standard',
        '--enable-rbac-authorization', 'true',
        '--query', 'id',
        '--output', 'tsv'
    ) | Out-Null
} else {
    $expectedVaultResourceGroup = "/resourceGroups/$ResourceGroup/"
    if ($vaults[0].id -notlike "*$expectedVaultResourceGroup*") {
        throw "Existing Key Vault '$KeyVaultName' is outside the expected resource group."
    }
    $rbacEnabled = Invoke-AzText @(
        'keyvault', 'show', '--name', $KeyVaultName,
        '--query', 'properties.enableRbacAuthorization', '--output', 'tsv'
    )
    if ($rbacEnabled -ne 'true') {
        throw "Existing Key Vault '$KeyVaultName' does not use Azure RBAC."
    }
}
$vaultId = Invoke-AzText @(
    'keyvault', 'show', '--name', $KeyVaultName, '--query', 'id', '--output', 'tsv'
)

$roleName = 'CodeBench GitHub VM Deployer ' + $SubscriptionId.Replace('-', '').Substring(0, 8)
$roleQuery = "[?roleName=='$roleName'].{id:id,permissions:permissions}"
$roleOutput = Invoke-AzText @(
    'role', 'definition', 'list', '--name', $roleName, '--query', $roleQuery, '--output', 'json'
)
$roleDefinitions = @()
if (-not [string]::IsNullOrWhiteSpace($roleOutput) -and $roleOutput.Trim() -ne '[]') {
    $roleDefinitions = @($roleOutput | ConvertFrom-Json)
}
if ($roleDefinitions.Count -eq 0) {
    $roleDefinition = @{
        Name = $roleName
        IsCustom = $true
        Description = 'Read one CodeBench VM state and invoke its Run Command; no general VM or subscription administration.'
        Actions = @(
            'Microsoft.Compute/virtualMachines/read',
            'Microsoft.Compute/virtualMachines/instanceView/read',
            'Microsoft.Compute/virtualMachines/runCommand/action'
        )
        NotActions = @()
        DataActions = @()
        NotDataActions = @()
        AssignableScopes = @("/subscriptions/$SubscriptionId")
    } | ConvertTo-Json -Depth 6 -Compress
    $roleFile = [System.IO.Path]::GetTempFileName()
    try {
        [System.IO.File]::WriteAllText($roleFile, $roleDefinition)
        Invoke-AzText @(
            'role', 'definition', 'create', '--role-definition', "@$roleFile",
            '--output', 'none'
        ) | Out-Null
    } finally {
        Remove-Item -LiteralPath $roleFile -Force -ErrorAction SilentlyContinue
    }
} else {
    $actualActions = @($roleDefinitions[0].permissions[0].actions | Sort-Object)
    $expectedActions = @(
        'Microsoft.Compute/virtualMachines/instanceView/read',
        'Microsoft.Compute/virtualMachines/read',
        'Microsoft.Compute/virtualMachines/runCommand/action'
    )
    if (Compare-Object $actualActions $expectedActions) {
        throw "Existing role '$roleName' has unexpected permissions; review it before continuing."
    }
}

$appName = "CodeBench GitHub Actions $Repository"
$appId = Invoke-AzText @(
    'ad', 'app', 'list', '--filter', "displayName eq '$appName'",
    '--query', '[0].appId', '--output', 'tsv'
)
if ([string]::IsNullOrWhiteSpace($appId)) {
    $appId = Invoke-AzText @(
        'ad', 'app', 'create', '--display-name', $appName,
        '--sign-in-audience', 'AzureADMyOrg',
        '--query', 'appId', '--output', 'tsv'
    )
}
$appObjectId = Invoke-AzText @(
    'ad', 'app', 'show', '--id', $appId, '--query', 'id', '--output', 'tsv'
)
$servicePrincipalId = Invoke-AzText @(
    'ad', 'sp', 'list', '--filter', "appId eq '$appId'",
    '--query', '[0].id', '--output', 'tsv'
)
if ([string]::IsNullOrWhiteSpace($servicePrincipalId)) {
    $servicePrincipalId = Invoke-AzText @(
        'ad', 'sp', 'create', '--id', $appId, '--query', 'id', '--output', 'tsv'
    )
}

$federatedOutput = Invoke-AzText @(
    'ad', 'app', 'federated-credential', 'list', '--id', $appObjectId,
    '--query', "[?name=='github-main'] | [0]", '--output', 'json'
)
$federatedCredential = $null
if (-not [string]::IsNullOrWhiteSpace($federatedOutput)) {
    $federatedCredential = $federatedOutput | ConvertFrom-Json
}
$expectedSubject = "repo:$Repository`:ref:refs/heads/main"
if ($null -eq $federatedCredential) {
    $credential = @{
        name = 'github-main'
        issuer = 'https://token.actions.githubusercontent.com'
        subject = $expectedSubject
        description = 'GitHub Actions OIDC for the CodeBench main branch.'
        audiences = @('api://AzureADTokenExchange')
    } | ConvertTo-Json -Compress
    $credentialFile = [System.IO.Path]::GetTempFileName()
    try {
        [System.IO.File]::WriteAllText($credentialFile, $credential)
        Invoke-AzText @(
            'ad', 'app', 'federated-credential', 'create',
            '--id', $appObjectId, '--parameters', $credentialFile, '--output', 'none'
        ) | Out-Null
    } finally {
        Remove-Item -LiteralPath $credentialFile -Force -ErrorAction SilentlyContinue
    }
} elseif (
    $federatedCredential.issuer -ne 'https://token.actions.githubusercontent.com' -or
    $federatedCredential.subject -ne $expectedSubject -or
    $federatedCredential.audiences -notcontains 'api://AzureADTokenExchange'
) {
    throw "Existing GitHub federated credential '$($federatedCredential.name)' does not match the main branch trust."
}

$vmId = $vmId.TrimEnd('/')
Add-RoleAssignmentIfMissing -PrincipalId $vmPrincipalId -RoleName 'AcrPull' -Scope $acrId
Add-RoleAssignmentIfMissing -PrincipalId $vmPrincipalId -RoleName 'Key Vault Secrets User' -Scope $vaultId
Add-RoleAssignmentIfMissing -PrincipalId $servicePrincipalId -RoleName 'AcrPush' -Scope $acrId
Add-RoleAssignmentIfMissing -PrincipalId $servicePrincipalId -RoleName $roleName -Scope $vmId

$tenantId = Invoke-AzText @('account', 'show', '--query', 'tenantId', '--output', 'tsv')
$variables = [ordered]@{
    AZURE_CLIENT_ID = $appId
    AZURE_TENANT_ID = $tenantId
    AZURE_SUBSCRIPTION_ID = $SubscriptionId
    AZURE_ACR_NAME = $AcrName
    AZURE_ACR_LOGIN_SERVER = $acrLoginServer
    AZURE_VM_RESOURCE_GROUP = $ResourceGroup
    AZURE_VM_NAME = $VmName
    AZURE_KEYVAULT_NAME = $KeyVaultName
}

Write-Output ''
Write-Output 'Azure CI/CD resources are configured. No application secrets were created or copied.'
Write-Output 'Add these values as GitHub repository variables (Settings > Secrets and variables > Actions > Variables):'
$variables | ConvertTo-Json -Depth 3
Write-Output 'Also add APP_DOMAIN with the DNS name you control; do not put credentials in repository variables.'
Write-Output "Key Vault: $KeyVaultName"
Write-Output "Federated subject: repo:$Repository`:ref:refs/heads/main"
