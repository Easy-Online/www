[CmdletBinding(SupportsShouldProcess=$true)]
param(
  [Parameter(Mandatory=$false)]
  [string]$ClientId = $env:AZURE_CLIENT_ID,

  [Parameter(Mandatory=$false)]
  [string]$SubscriptionId = $env:AZURE_SUBSCRIPTION_ID,

  [Parameter(Mandatory=$false)]
  [string]$CredentialName = "easyfile-www-main-immutable",

  [Parameter(Mandatory=$false)]
  [string]$Subject = "repo:Easy-Online@248540324/www@1168144816:ref:refs/heads/main",

  [Parameter(Mandatory=$false)]
  [string]$Issuer = "https://token.actions.githubusercontent.com",

  [Parameter(Mandatory=$false)]
  [string]$Audience = "api://AzureADTokenExchange"
)

$ErrorActionPreference = "Stop"

function Invoke-AzJson {
  param([Parameter(Mandatory)][string[]]$Arguments,[switch]$AllowFailure)
  $output = & az @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) {
    if ($AllowFailure) { return $null }
    throw "az $($Arguments -join ' ') failed: $($output -join [Environment]::NewLine)"
  }
  $text = ($output -join [Environment]::NewLine).Trim()
  if (-not $text) { return $null }
  try { return $text | ConvertFrom-Json } catch { return $text }
}

if (-not $ClientId) { throw "AZURE_CLIENT_ID / -ClientId is required." }
if ($SubscriptionId) {
  Invoke-AzJson -Arguments @("account","set","--subscription",$SubscriptionId) | Out-Null
}

Write-Host "EasyFile GitHub → Azure federation repair"
Write-Host "Client ID : $ClientId"
Write-Host "Subject   : $Subject"
Write-Host "Issuer    : $Issuer"
Write-Host "Audience  : $Audience"

# First determine whether the configured client ID belongs to an app registration.
$app = Invoke-AzJson -Arguments @("ad","app","show","--id",$ClientId,"-o","json") -AllowFailure
if ($app) {
  $existing = Invoke-AzJson -Arguments @("ad","app","federated-credential","list","--id",$app.id,"-o","json")
  $match = @($existing) | Where-Object { $_.subject -eq $Subject -and $_.issuer -eq $Issuer }

  if ($match) {
    Write-Host "Matching immutable federated credential already exists: $($match[0].name)"
    exit 0
  }

  $payload = @{
    name = $CredentialName
    issuer = $Issuer
    subject = $Subject
    description = "Easy-Online/www main branch immutable GitHub Actions subject"
    audiences = @($Audience)
  } | ConvertTo-Json -Depth 5

  $temp = [System.IO.Path]::GetTempFileName()
  try {
    Set-Content -Path $temp -Value $payload -Encoding utf8
    if ($PSCmdlet.ShouldProcess("Microsoft Entra app $($app.displayName)","Create federated identity credential $CredentialName")) {
      Invoke-AzJson -Arguments @("ad","app","federated-credential","create","--id",$app.id,"--parameters","@$temp","-o","json") | Out-Null
      Write-Host "Created app-registration federated credential '$CredentialName'."
    }
  } finally {
    Remove-Item $temp -Force -ErrorAction SilentlyContinue
  }
  exit 0
}

# Otherwise, resolve a user-assigned managed identity by clientId.
$identities = Invoke-AzJson -Arguments @("identity","list","-o","json")
$identity = @($identities) | Where-Object { $_.clientId -eq $ClientId } | Select-Object -First 1
if (-not $identity) {
  throw "Could not resolve AZURE_CLIENT_ID as either an Entra app registration or a user-assigned managed identity."
}

$existingIdentityCredentials = Invoke-AzJson -Arguments @(
  "identity","federated-credential","list",
  "--identity-name",$identity.name,
  "--resource-group",$identity.resourceGroup,
  "-o","json"
)
$identityMatch = @($existingIdentityCredentials) | Where-Object { $_.subject -eq $Subject -and $_.issuer -eq $Issuer }
if ($identityMatch) {
  Write-Host "Matching immutable federated credential already exists: $($identityMatch[0].name)"
  exit 0
}

if ($PSCmdlet.ShouldProcess("Managed identity $($identity.name)","Create federated identity credential $CredentialName")) {
  Invoke-AzJson -Arguments @(
    "identity","federated-credential","create",
    "--identity-name",$identity.name,
    "--resource-group",$identity.resourceGroup,
    "--name",$CredentialName,
    "--issuer",$Issuer,
    "--subject",$Subject,
    "--audiences",$Audience,
    "-o","json"
  ) | Out-Null
  Write-Host "Created managed-identity federated credential '$CredentialName'."
}
