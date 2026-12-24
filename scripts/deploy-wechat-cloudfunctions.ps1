param(
  [Parameter(Mandatory = $true)]
  [string]$WechatDevtoolsCli,

  [Parameter(Mandatory = $true)]
  [string]$EnvId,

  [string]$ProjectPath = "$PSScriptRoot\..\apps\miniapp"
)

if (-not (Test-Path -LiteralPath $WechatDevtoolsCli)) {
  throw "WeChat Developer Tools CLI not found: $WechatDevtoolsCli"
}

if (-not (Test-Path -LiteralPath $ProjectPath)) {
  throw "Miniapp project path not found: $ProjectPath"
}

& $WechatDevtoolsCli cloud functions deploy --e $EnvId --n zhirenHubApi --r --project $ProjectPath

if ($LASTEXITCODE -ne 0) {
  throw "Failed to deploy zhirenHubApi to CloudBase environment $EnvId"
}

Write-Host "Uploaded zhirenHubApi to CloudBase environment: $EnvId"
