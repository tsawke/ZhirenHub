[CmdletBinding()]
param(
  [string]$EnvId = "",
  [ValidateSet("prototype", "production")]
  [string]$Mode = "prototype",
  [ValidateSet("ap-shanghai", "ap-guangzhou")]
  [string]$Region = "ap-shanghai",
  [string]$EnvFile = "",
  [string]$FreshmanCsv = "",
  [string]$StartCollection = "",
  [switch]$SkipBuild,
  [switch]$SkipDatabase,
  [switch]$SkipFreshmanImport,
  [switch]$SkipDeploy,
  [switch]$SkipFunctionUpload,
  [switch]$SkipAdminHosting
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
$currentVersion = (Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $repoRoot "VERSION")).Trim()
$escapedCurrentVersion = [regex]::Escape($currentVersion)

if (-not $EnvFile) {
  $EnvFile = if ($Mode -eq "production") { ".env.production" } else { ".env" }
}
$resolvedEnvFile = if ([System.IO.Path]::IsPathRooted($EnvFile)) { $EnvFile } else { Join-Path $repoRoot $EnvFile }
if (-not (Test-Path -LiteralPath $resolvedEnvFile)) {
  throw "Environment file not found: $resolvedEnvFile. Copy the matching .env example and fill local values first."
}

function Write-Step {
  param([string]$Message)
  Write-Host "`n==> $Message" -ForegroundColor Cyan
}

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )

  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    & $FilePath @Arguments
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousPreference
  }

  if ($exitCode -ne 0) {
    throw "Command failed ($exitCode): $FilePath $($Arguments -join ' ')"
  }
}

function Invoke-Captured {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )

  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    $output = & $FilePath @Arguments 2>&1
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousPreference
  }

  return [pscustomobject]@{
    ExitCode = $exitCode
    Output = ($output | Out-String).Trim()
  }
}

function Read-EnvValue {
  param([string]$Name)

  $pattern = '^{0}=(.*)$' -f [regex]::Escape($Name)
  $match = Get-Content -LiteralPath $resolvedEnvFile -Encoding utf8 |
    Where-Object { $_ -match $pattern } |
    Select-Object -Last 1

  if (-not $match) {
    return ""
  }

  $value = (($match -split "=", 2)[1]).Trim()
  return $value.Trim([char]34).Trim([char]39)
}

function Get-AdminIdentityHash {
  param(
    [ValidateSet("CAMPUS_EMAIL", "WECHAT")][string]$Type,
    [string]$Value,
    [string]$Pepper
  )

  if (-not $Value -or -not $Pepper) {
    return ""
  }
  $normalized = $Value.Trim().ToLowerInvariant()
  $payload = "${Type}:${normalized}"
  $hmac = [System.Security.Cryptography.HMACSHA256]::new(
    [System.Text.Encoding]::UTF8.GetBytes($Pepper)
  )
  try {
    $bytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($payload))
    return ([System.BitConverter]::ToString($bytes)).Replace("-", "").ToLowerInvariant()
  } finally {
    $hmac.Dispose()
  }
}

if (-not $EnvId) {
  $EnvId = Read-EnvValue "TARO_APP_CLOUD_ENV_ID"
}

if (-not $EnvId -or $EnvId -match "replace|example|xxxx") {
  throw "A real CloudBase environment ID is required. Set TARO_APP_CLOUD_ENV_ID in .env or pass -EnvId."
}

$dataSource = Read-EnvValue "TARO_APP_DATA_SOURCE"
if ($dataSource -ne "cloudbase") {
  throw "TARO_APP_DATA_SOURCE must be cloudbase in the repository root .env file."
}
$adminApiBaseUrl = Read-EnvValue "VITE_API_BASE_URL"
if ($adminApiBaseUrl) {
  $env:VITE_API_BASE_URL = $adminApiBaseUrl
}
$privacyContactEmail = Read-EnvValue "TARO_APP_PRIVACY_CONTACT_EMAIL"
if ($privacyContactEmail) {
  $env:TARO_APP_PRIVACY_CONTACT_EMAIL = $privacyContactEmail
}

$portableNode = Join-Path $repoRoot ".tools\node-v22.23.0-win-x64"
if (Test-Path -LiteralPath (Join-Path $portableNode "node.exe")) {
  $env:PATH = "$portableNode;$portableNode\node_modules\corepack\shims;$env:PATH"
}

$node = Get-Command node -ErrorAction SilentlyContinue
$npm = Get-Command npm -ErrorAction SilentlyContinue
$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
$corepack = Get-Command corepack -ErrorAction SilentlyContinue
if (-not $node -or -not $npm -or (-not $pnpm -and -not $corepack)) {
  throw "Node.js, npm and pnpm/corepack are required. Install dependencies in the repository first."
}
$pnpmExecutable = if ($pnpm) { $pnpm.Source } else { $corepack.Source }
$pnpmPrefix = if ($pnpm) { @() } else { @("pnpm") }

function Invoke-Pnpm {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  Invoke-Checked $pnpmExecutable @($pnpmPrefix + $Arguments)
}

function Invoke-PnpmCaptured {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  return Invoke-Captured $pnpmExecutable @($pnpmPrefix + $Arguments)
}

if ($Mode -eq "production") {
  Write-Step "Validating production-only configuration"
  Invoke-Checked $node.Source @("scripts/validate-production-config.mjs", "--env=$resolvedEnvFile")
}

$cloudBaseCliVersion = "3.6.2"
$cloudBaseCliRoot = Join-Path $repoRoot ".tools\cloudbase-cli"
$tcbScript = Join-Path $cloudBaseCliRoot "node_modules\@cloudbase\cli\bin\tcb"
$tcbRunner = Join-Path $repoRoot "scripts\run-cloudbase-cli.mjs"
if (-not (Test-Path -LiteralPath $tcbScript)) {
  Write-Step "Installing CloudBase CLI $cloudBaseCliVersion locally"
  Invoke-Checked $npm.Source @(
    "install",
    "--prefix", $cloudBaseCliRoot,
    "@cloudbase/cli@$cloudBaseCliVersion",
    "--no-audit",
    "--no-fund"
  )
}

function Invoke-TcbCaptured {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  $argumentJson = ConvertTo-Json -InputObject @($Arguments) -Compress
  $encodedArguments = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($argumentJson))
  $attempts = 4
  for ($attempt = 1; $attempt -le $attempts; $attempt++) {
    $result = Invoke-Captured $node.Source @($tcbRunner, $tcbScript, $encodedArguments)
    if ($result.ExitCode -eq 0) {
      return $result
    }
    $transient = $result.Output -match "timeout|timed out|ETIMEDOUT|ECONNRESET|socket|TLS|network|请求超时|网络|连接.*(重置|断开)"
    if (-not $transient -or $attempt -eq $attempts) {
      return $result
    }
    $delaySeconds = [Math]::Pow(2, $attempt)
    Write-Warning "CloudBase request failed transiently (attempt $attempt/$attempts). Retrying in $delaySeconds seconds."
    Start-Sleep -Seconds $delaySeconds
  }
}

function Invoke-TcbChecked {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  if ($Arguments[0] -eq "login") {
    $argumentJson = ConvertTo-Json -InputObject @($Arguments) -Compress
    $encodedArguments = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($argumentJson))
    Invoke-Checked $node.Source @($tcbRunner, $tcbScript, $encodedArguments)
    return
  }
  $result = Invoke-TcbCaptured $Arguments
  if ($result.Output) {
    Write-Host $result.Output
  }
  if ($result.ExitCode -ne 0) {
    throw "CloudBase command failed: $($result.Output)"
  }
}

if (-not $SkipDatabase -or -not $SkipDeploy) {
  Write-Step "Checking CloudBase CLI login"
  $loginCheck = Invoke-TcbCaptured @("env", "list", "--json")
  if ($loginCheck.ExitCode -ne 0) {
    Write-Host "A browser authorization is required once. Complete the official CloudBase login prompt." -ForegroundColor Yellow
    Invoke-TcbChecked @("login", "--flow", "device")
    $loginCheck = Invoke-TcbCaptured @("env", "list", "--json")
  }

  if ($loginCheck.ExitCode -ne 0) {
    throw "CloudBase CLI login failed: $($loginCheck.Output)"
  }
  if ($loginCheck.Output -notmatch [regex]::Escape($EnvId)) {
    throw "The logged-in Tencent Cloud account cannot access environment $EnvId. Check the account/environment binding."
  }
}

if (-not $SkipBuild) {
  Write-Step "Running version, admin, mini program, cloud function, and release checks"
  Invoke-Pnpm @("version:check")
  Invoke-Pnpm @("--filter", "@zhiren-hub/miniapp", "test")
  Invoke-Pnpm @("typecheck")
  Invoke-Pnpm @("--filter", "@zhiren-hub/admin", "build")
  Invoke-Pnpm @("build:cloudfunction")
  Invoke-Pnpm @("build:weapp")
  Invoke-Pnpm @("wechat:preflight")
}

function Invoke-TcbApi {
  param(
    [Parameter(Mandatory = $true)][string]$Action,
    [Parameter(Mandatory = $true)][hashtable]$Body
  )

  $json = $Body | ConvertTo-Json -Depth 12 -Compress
  return Invoke-TcbCaptured @(
    "api", "tcb", $Action,
    "--api-version", "2018-06-08",
    "--body", $json,
    "--json",
    "--env-id", $EnvId,
    "--region", $Region
  )
}

function Invoke-TcbNosql {
  param(
    [Parameter(Mandatory = $true)][string]$TableName,
    [Parameter(Mandatory = $true)][ValidateSet("QUERY", "INSERT", "UPDATE", "DELETE", "COMMAND")][string]$CommandType,
    [Parameter(Mandatory = $true)][object]$Command
  )

  $entry = [ordered]@{
    TableName = $TableName
    CommandType = $CommandType
    Command = ($Command | ConvertTo-Json -Depth 24 -Compress)
  }
  $payload = "[" + ($entry | ConvertTo-Json -Depth 24 -Compress) + "]"
  return Invoke-TcbCaptured @(
    "db", "nosql", "execute",
    "--command", $payload,
    "--json",
    "--env-id", $EnvId,
    "--region", $Region
  )
}

function Assert-TcbInvocation {
  param(
    [Parameter(Mandatory = $true)][object]$Result,
    [Parameter(Mandatory = $true)][string]$Label,
    [string]$ExpectedPattern = ""
  )

  if (
    $Result.ExitCode -ne 0 -or
    $Result.Output -notmatch '"InvokeResult"\s*:\s*0' -or
    $Result.Output -match '\\\"error\\\"\s*:' -or
    ($ExpectedPattern -and $Result.Output -notmatch $ExpectedPattern)
  ) {
    throw "${Label} failed: $($Result.Output)"
  }
}

if (-not $SkipDatabase) {
  Write-Step "Creating missing CloudBase collections and applying ADMINONLY permissions"
  $manifestPath = Join-Path $repoRoot "cloudbase\collections.manifest.json"
  $manifest = Get-Content -Raw -Encoding utf8 -LiteralPath $manifestPath | ConvertFrom-Json
  $collections = @($manifest.collections)
  if ($StartCollection) {
    $startIndex = [Array]::FindIndex(
      $collections,
      [Predicate[object]]{ param($collection) [string]$collection.name -eq $StartCollection }
    )
    if ($startIndex -lt 0) {
      throw "Start collection not found in manifest: $StartCollection"
    }
    $collections = @($collections[$startIndex..($collections.Count - 1)])
    Write-Host "Resuming database setup from $StartCollection"
  }

  foreach ($collection in $collections) {
    $name = [string]$collection.name
    $describe = Invoke-TcbApi "DescribeTable" @{ EnvId = $EnvId; TableName = $name }

    if ($describe.ExitCode -ne 0) {
      Write-Host "Creating $name"
      $create = Invoke-TcbApi "CreateTable" @{ EnvId = $EnvId; TableName = $name }
      if ($create.ExitCode -ne 0 -and $create.Output -notmatch "already|exist|ResourceInUse") {
        throw "Failed to create collection ${name}: $($create.Output)"
      }
    } else {
      Write-Host "Keeping existing $name"
    }

    $acl = Invoke-TcbApi "ModifyDatabaseACL" @{
      EnvId = $EnvId
      CollectionName = $name
      AclTag = "ADMINONLY"
    }
    if ($acl.ExitCode -ne 0) {
      throw "Failed to set ADMINONLY permission for ${name}: $($acl.Output)"
    }

    $uniqueFields = @()
    if ($collection.PSObject.Properties.Name -contains "uniqueIndexes") {
      $uniqueFields = @($collection.uniqueIndexes)
    }
    $indexDefinitions = @()
    foreach ($fieldValue in @($collection.indexes)) {
      $field = [string]$fieldValue
      if ($uniqueFields -contains $field) {
        continue
      }
      $keys = [ordered]@{}
      $keys[$field] = 1
      $indexDefinitions += [ordered]@{
        key = $keys
        name = "${field}_1"
        background = $true
      }
    }
    foreach ($fieldValue in $uniqueFields) {
      $field = [string]$fieldValue
      $keys = [ordered]@{}
      $keys[$field] = 1
      $indexDefinitions += [ordered]@{
        key = $keys
        name = "${field}_unique"
        unique = $true
        sparse = $true
        background = $true
      }
    }
    if ($collection.PSObject.Properties.Name -contains "compoundIndexes") {
      foreach ($compound in @($collection.compoundIndexes)) {
        $definition = [ordered]@{
          key = $compound.keys
          name = [string]$compound.name
          background = $true
        }
        if ($compound.PSObject.Properties.Name -contains "unique" -and $compound.unique) {
          $definition.unique = $true
          $definition.sparse = $true
        }
        $indexDefinitions += $definition
      }
    }

    if ($indexDefinitions.Count -gt 0) {
      $indexResult = Invoke-TcbNosql $name "COMMAND" ([ordered]@{
        createIndexes = $name
        indexes = $indexDefinitions
      })
      if ($indexResult.ExitCode -ne 0 -and $indexResult.Output -notmatch "already|exist|IndexOptionsConflict") {
        throw "Failed to apply indexes for ${name}: $($indexResult.Output)"
      }
    }
  }

  Write-Step "Synchronizing the built-in release manifest"
  $releaseManifestPath = Join-Path $repoRoot "packages\contracts\src\release-manifest.json"
  $releaseManifest = Get-Content -Raw -Encoding utf8 -LiteralPath $releaseManifestPath | ConvertFrom-Json
  $releaseUpdates = @()
  foreach ($release in $releaseManifest.releases) {
    $releaseUpdates += [ordered]@{
      q = [ordered]@{ version = [string]$release.version }
      u = [ordered]@{ '$set' = $release }
      upsert = $true
      multi = $false
    }
  }
  $releaseResult = Invoke-TcbNosql "zhiren_app_releases" "UPDATE" ([ordered]@{
    update = "zhiren_app_releases"
    updates = $releaseUpdates
  })
  if ($releaseResult.ExitCode -ne 0) {
    throw "Failed to synchronize release manifest: $($releaseResult.Output)"
  }

  Write-Step "Seeding the questionnaire, matching and runtime configurations, feature flags, roles, and dorm areas"
  $env:CURRENT_FRESHMAN_COHORT = Read-EnvValue "CURRENT_FRESHMAN_COHORT"
  if (-not $env:CURRENT_FRESHMAN_COHORT) {
    $env:CURRENT_FRESHMAN_COHORT = "2026"
  }
  $defaultsOutput = Invoke-PnpmCaptured @("exec", "tsx", "scripts/print-cloudbase-defaults.ts")
  if ($defaultsOutput.ExitCode -ne 0) {
    throw "Failed to generate CloudBase defaults: $($defaultsOutput.Output)"
  }
  $defaults = $defaultsOutput.Output | ConvertFrom-Json
  $now = [DateTime]::UtcNow.ToString("o")
  $defaults.questionnaire | Add-Member -NotePropertyName "publishedAt" -NotePropertyValue $now -Force
  $defaults.questionnaire | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now -Force
  $defaults.matching | Add-Member -NotePropertyName "publishedAt" -NotePropertyValue $now -Force
  $defaults.matching | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now -Force
  $defaults.features | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now -Force
  $defaults.runtime | Add-Member -NotePropertyName "createdAt" -NotePropertyValue $now -Force
  $defaults.runtime | Add-Member -NotePropertyName "publishedAt" -NotePropertyValue $now -Force
  $defaults.runtime | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now -Force

  $defaultWrites = @(
    [pscustomobject]@{
      Collection = "zhiren_questionnaire_configs"
      Query = [ordered]@{ version = [string]$defaults.questionnaire.version; cohort = [string]$defaults.questionnaire.cohort }
      Document = $defaults.questionnaire
    },
    [pscustomobject]@{
      Collection = "zhiren_matching_configs"
      Query = [ordered]@{ version = [string]$defaults.matching.version; cohort = [string]$defaults.matching.cohort }
      Document = $defaults.matching
    },
    [pscustomobject]@{
      Collection = "zhiren_system_settings"
      Query = [ordered]@{ key = "feature-flags" }
      Document = $defaults.features
    },
    [pscustomobject]@{
      Collection = "zhiren_system_settings"
      Query = [ordered]@{ key = "runtime-config-1" }
      Document = $defaults.runtime
    }
  )
  foreach ($write in $defaultWrites) {
    $writeResult = Invoke-TcbNosql $write.Collection "UPDATE" ([ordered]@{
      update = $write.Collection
      updates = @([ordered]@{
        q = $write.Query
        u = [ordered]@{ '$set' = $write.Document }
        upsert = $true
        multi = $false
      })
    })
    if ($writeResult.ExitCode -ne 0) {
      throw "Failed to seed $($write.Collection): $($writeResult.Output)"
    }
  }

  foreach ($area in @($defaults.dormAreas)) {
    $area | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now -Force
  }
  $dormBaseUpdates = @($defaults.dormAreas | ForEach-Object {
    $document = [ordered]@{}
    foreach ($property in $_.PSObject.Properties) {
      if ($property.Name -ne "groupLimit") {
        $document[$property.Name] = $property.Value
      }
    }
    [ordered]@{
      q = [ordered]@{ areaId = [string]$_.areaId; cohort = [string]$_.cohort }
      u = [ordered]@{ '$set' = $document }
      upsert = $true
      multi = $false
    }
  })
  $dormResult = Invoke-TcbNosql "zhiren_dorm_areas" "UPDATE" ([ordered]@{
    update = "zhiren_dorm_areas"
    updates = $dormBaseUpdates
  })
  if ($dormResult.ExitCode -ne 0) {
    throw "Failed to seed dorm areas: $($dormResult.Output)"
  }

  $dormLimitResult = Invoke-TcbNosql "zhiren_dorm_areas" "UPDATE" ([ordered]@{
    update = "zhiren_dorm_areas"
    updates = @($defaults.dormAreas | ForEach-Object {
      [ordered]@{
        q = [ordered]@{
          areaId = [string]$_.areaId
          cohort = [string]$_.cohort
          groupLimit = [ordered]@{ '$exists' = $false }
        }
        u = [ordered]@{ '$set' = [ordered]@{ groupLimit = [int]$_.groupLimit } }
        upsert = $false
        multi = $false
      }
    })
  })
  if ($dormLimitResult.ExitCode -ne 0) {
    throw "Failed to seed missing dorm group limits: $($dormLimitResult.Output)"
  }

  $retiredDormResult = Invoke-TcbNosql "zhiren_dorm_areas" "UPDATE" ([ordered]@{
    update = "zhiren_dorm_areas"
    updates = @([ordered]@{
      q = [ordered]@{
        areaId = [ordered]@{ '$in' = @("xinyuan", "chuangyuan") }
        cohort = [string]$defaults.questionnaire.cohort
      }
      u = [ordered]@{ '$set' = [ordered]@{
        enabled = $false
        status = "CLOSED"
        updatedAt = $now
      } }
      multi = $true
    })
  })
  if ($retiredDormResult.ExitCode -ne 0) {
    throw "Failed to retire hidden dorm areas: $($retiredDormResult.Output)"
  }

  foreach ($role in @($defaults.adminRoles)) {
    $role | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now -Force
  }
  $roleResult = Invoke-TcbNosql "zhiren_admin_roles" "UPDATE" ([ordered]@{
    update = "zhiren_admin_roles"
    updates = @($defaults.adminRoles | ForEach-Object {
      [ordered]@{
        q = [ordered]@{ systemRole = [string]$_.systemRole }
        u = [ordered]@{ '$set' = $_ }
        upsert = $true
        multi = $false
      }
    })
  })
  if ($roleResult.ExitCode -ne 0) {
    throw "Failed to seed admin roles: $($roleResult.Output)"
  }
}

if ($Mode -eq "production" -and -not $SkipFreshmanImport) {
  if (-not $FreshmanCsv) {
    $FreshmanCsv = "private/freshman-eligibility.csv"
  }
  $resolvedFreshmanCsv = if ([System.IO.Path]::IsPathRooted($FreshmanCsv)) { $FreshmanCsv } else { Join-Path $repoRoot $FreshmanCsv }
  if (-not (Test-Path -LiteralPath $resolvedFreshmanCsv)) {
    throw "Production setup requires a freshman eligibility CSV at $resolvedFreshmanCsv. Use docs/freshman-eligibility.example.csv as the header template."
  }
  Write-Step "Hashing and importing the current freshman eligibility list"
  Invoke-Checked $node.Source @(
    "scripts/import-freshman-eligibility.mjs",
    "--file", $resolvedFreshmanCsv,
    "--env-file", $resolvedEnvFile,
    "--env-id", $EnvId,
    "--region", $Region
  )
}

if (-not $SkipDeploy) {
  $demoAuth = if ($Mode -eq "prototype") { "true" } else { "false" }
  $adminIdentityPepper = Read-EnvValue "ADMIN_IDENTITY_HASH_PEPPER"
  if (-not $adminIdentityPepper) {
    $adminIdentityPepper = Read-EnvValue "CAMPUS_EMAIL_HASH_PEPPER"
  }
  $rootAdminEmailHash = Get-AdminIdentityHash `
    -Type "CAMPUS_EMAIL" `
    -Value (Read-EnvValue "ZHIRENHUB_ROOT_ADMIN_EMAIL") `
    -Pepper $adminIdentityPepper
  $rootAdminWechatHash = Get-AdminIdentityHash `
    -Type "WECHAT" `
    -Value (Read-EnvValue "ZHIRENHUB_ROOT_ADMIN_WECHAT") `
    -Pepper $adminIdentityPepper
  $cloudEnvironment = [ordered]@{
    ZHIRENHUB_ENABLE_DEMO_AUTH = $demoAuth
    CURRENT_FRESHMAN_COHORT = (Read-EnvValue "CURRENT_FRESHMAN_COHORT")
    CAMPUS_EMAIL_HASH_PEPPER = (Read-EnvValue "CAMPUS_EMAIL_HASH_PEPPER")
    FRESHMAN_PHONE_HASH_PEPPER = (Read-EnvValue "FRESHMAN_PHONE_HASH_PEPPER")
    FRESHMAN_ID_CARD_HASH_PEPPER = (Read-EnvValue "FRESHMAN_ID_CARD_HASH_PEPPER")
    ADMIN_IDENTITY_HASH_PEPPER = $adminIdentityPepper
    OTP_HASH_SECRET = (Read-EnvValue "OTP_HASH_SECRET")
    ZHIRENHUB_ROOT_ADMIN_EMAIL_HASH = $rootAdminEmailHash
    ZHIRENHUB_ROOT_ADMIN_WECHAT_HASH = $rootAdminWechatHash
    ZHIRENHUB_TENCENT_SECRET_ID = (Read-EnvValue "ZHIRENHUB_TENCENT_SECRET_ID")
    ZHIRENHUB_TENCENT_SECRET_KEY = (Read-EnvValue "ZHIRENHUB_TENCENT_SECRET_KEY")
    TENCENT_SES_REGION = (Read-EnvValue "TENCENT_SES_REGION")
    TENCENT_SES_FROM = (Read-EnvValue "TENCENT_SES_FROM")
    TENCENT_SES_TEMPLATE_ID = (Read-EnvValue "TENCENT_SES_TEMPLATE_ID")
    TENCENT_SES_SUBJECT = (Read-EnvValue "TENCENT_SES_SUBJECT")
  }
  $localConfigPath = Join-Path $repoRoot ".cloudbaserc.local.json"
  $localConfig = [ordered]@{
    '$schema' = "https://static.cloudbase.net/cli/cloudbaserc.schema.json"
    version = "2.0"
    envId = $EnvId
    region = $Region
    functionRoot = "apps/miniapp/cloudfunctions"
    functions = @(
      [ordered]@{
        name = "zhirenHubApi"
        description = "ZhirenHub WeChat mini program CloudBase API"
        type = "Event"
        runtime = "Nodejs18.15"
        handler = "index.main"
        timeout = 20
        memorySize = 256
        installDependency = $true
        isWaitInstall = $true
        envVariables = $cloudEnvironment
      }
    )
  }
  $localConfigJson = $localConfig | ConvertTo-Json -Depth 12
  $utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($localConfigPath, $localConfigJson, $utf8WithoutBom)

  if (-not $SkipFunctionUpload) {
    Write-Step "Deploying zhirenHubApi to $EnvId ($Mode mode)"
    Invoke-TcbChecked @(
      "fn", "deploy", "zhirenHubApi",
      "--force",
      "--json",
      "--env-id", $EnvId,
      "--region", $Region,
      "--config-file", $localConfigPath
    )
  } else {
    Write-Step "Skipping upload and verifying the existing zhirenHubApi deployment"
  }

  Write-Step "Verifying cloud function deployment"
  $functionDetail = Invoke-TcbCaptured @("fn", "detail", "zhirenHubApi", "--json", "--env-id", $EnvId, "--region", $Region)
  if ($functionDetail.ExitCode -ne 0) {
    throw "Cloud function verification failed: $($functionDetail.Output)"
  }
  Write-Host "Verified zhirenHubApi deployment."

  if ($Mode -eq "prototype") {
    Write-Step "Initializing prototype seed data"
    $seedPayload = '{"method":"GET","path":"/auth/personas"}'
    $seedResult = Invoke-TcbCaptured @(
      "fn", "invoke", "zhirenHubApi",
      "--data", $seedPayload,
      "--json",
      "--env-id", $EnvId,
      "--region", $Region
    )
    Assert-TcbInvocation $seedResult "Prototype seed initialization" "cloud-user-lin"
    Write-Host "Prototype seed initialization succeeded."
  }

  Write-Step "Running read-only CloudBase release smoke test"
  $releasePayload = '{"method":"GET","path":"/app/releases"}'
  $releaseSmoke = Invoke-TcbCaptured @(
    "fn", "invoke", "zhirenHubApi",
    "--data", $releasePayload,
    "--json",
    "--env-id", $EnvId,
    "--region", $Region
  )
  Assert-TcbInvocation $releaseSmoke "CloudBase release smoke test" $escapedCurrentVersion
  Write-Host "Read-only release smoke test succeeded."

  Write-Step "Running read-only CloudBase runtime configuration smoke test"
  $runtimePayload = '{"method":"GET","path":"/app/runtime-config"}'
  $runtimeSmoke = Invoke-TcbCaptured @(
    "fn", "invoke", "zhirenHubApi",
    "--data", $runtimePayload,
    "--json",
    "--env-id", $EnvId,
    "--region", $Region
  )
  Assert-TcbInvocation $runtimeSmoke "CloudBase runtime configuration smoke test" "schemaVersion"
  Write-Host "Read-only runtime configuration smoke test succeeded."

  if ($Mode -eq "prototype") {
    Write-Step "Running prototype lobby and administrator analytics smoke tests"
    $lobbyResult = Invoke-TcbCaptured @(
      "fn", "invoke", "zhirenHubApi",
      "--data", '{"method":"GET","path":"/roommate/lobby","token":"dev:cloud-user-lin"}',
      "--json",
      "--env-id", $EnvId,
      "--region", $Region
    )
    Assert-TcbInvocation $lobbyResult "Prototype roommate lobby smoke test" "candidateId"

    $analyticsResult = Invoke-TcbCaptured @(
      "fn", "invoke", "zhirenHubApi",
      "--data", '{"method":"GET","path":"/admin/analytics","token":"dev:cloud-user-admin"}',
      "--json",
      "--env-id", $EnvId,
      "--region", $Region
    )
    Assert-TcbInvocation $analyticsResult "Prototype administrator analytics smoke test" "verifiedFreshmen"
    Write-Host "Prototype lobby and administrator analytics smoke tests succeeded."

    Write-Step "Running prototype favorite and block lifecycle smoke tests"
    $lifecycleSteps = @(
      [pscustomobject]@{
        Label = "Favorite create"
        Payload = '{"method":"POST","path":"/roommate/favorites/cloud-user-chen","token":"dev:cloud-user-lin"}'
        Expected = "ok"
      },
      [pscustomobject]@{
        Label = "Favorite list"
        Payload = '{"method":"GET","path":"/roommate/favorites","token":"dev:cloud-user-lin"}'
        Expected = "cloud-user-chen"
      },
      [pscustomobject]@{
        Label = "Favorite delete"
        Payload = '{"method":"DELETE","path":"/roommate/favorites/cloud-user-chen","token":"dev:cloud-user-lin"}'
        Expected = "ok"
      },
      [pscustomobject]@{
        Label = "Block create"
        Payload = '{"method":"POST","path":"/roommate/blocks/cloud-user-chen","token":"dev:cloud-user-lin"}'
        Expected = "ok"
      },
      [pscustomobject]@{
        Label = "Block list"
        Payload = '{"method":"GET","path":"/roommate/blocks","token":"dev:cloud-user-lin"}'
        Expected = "cloud-user-chen"
      },
      [pscustomobject]@{
        Label = "Block delete"
        Payload = '{"method":"DELETE","path":"/roommate/blocks/cloud-user-chen","token":"dev:cloud-user-lin"}'
        Expected = "ok"
      }
    )
    foreach ($step in $lifecycleSteps) {
      $stepResult = Invoke-TcbCaptured @(
        "fn", "invoke", "zhirenHubApi",
        "--data", $step.Payload,
        "--json",
        "--env-id", $EnvId,
        "--region", $Region
      )
      Assert-TcbInvocation $stepResult $step.Label $step.Expected
    }
    Write-Host "Prototype favorite and block lifecycle smoke tests succeeded."
  }

  if ($Mode -eq "production" -and -not $SkipAdminHosting) {
    Write-Step "Deploying the administration console to CloudBase static hosting"
    Invoke-TcbChecked @(
      "hosting", "deploy", "apps/admin/dist", "/",
      "--json",
      "--env-id", $EnvId,
      "--concurrency", "2",
      "--retry-count", "3"
    )
    Write-Host "Administration console static hosting deployment succeeded."
  }
}

Write-Host "`nCloudBase setup completed successfully." -ForegroundColor Green
Write-Host "Environment: $EnvId"
Write-Host "Mode: $Mode"
Write-Host "Config: $resolvedEnvFile"
Write-Host "Next: clear the WeChat DevTools cache, compile, and click WeChat identity login."
