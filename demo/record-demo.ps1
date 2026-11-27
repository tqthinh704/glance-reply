param(
  [string]$SimulatorUrl = 'http://127.0.0.1:9898',
  [string]$BackendUrl = 'http://127.0.0.1:8787',
  [string]$OutputPath = (Join-Path $PSScriptRoot 'glance-reply-demo.mp4')
)

$ErrorActionPreference = 'Stop'

function Get-FfmpegPath {
  $command = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $python = Get-Command python.exe -ErrorAction SilentlyContinue
  if ($python) {
    $path = & $python.Source -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())' 2>$null
    if ($LASTEXITCODE -eq 0 -and $path -and (Test-Path -LiteralPath $path)) { return $path.Trim() }
  }
  throw 'ffmpeg.exe was not found on PATH and imageio-ffmpeg is not installed.'
}

function Send-SimulatorInput([string]$Action) {
  Invoke-RestMethod -Method Post -Uri "$SimulatorUrl/api/input" -ContentType 'application/json' -Body (@{ action = $Action } | ConvertTo-Json -Compress) | Out-Null
  Start-Sleep -Milliseconds 900
}

$simHealth = Invoke-RestMethod -Uri "$SimulatorUrl/api/ping"
if ($simHealth -ne 'pong' -and $simHealth.message -ne 'pong') { throw 'Simulator automation API did not return pong.' }
$backend = Invoke-RestMethod -Uri "$BackendUrl/health"
if (-not $backend.demo) { throw 'Recording is restricted to DEMO mode; TG_BOT_TOKEN must be unset.' }
$inbox = Invoke-RestMethod -Uri "$BackendUrl/api/inbox"
if (@($inbox.messages).Count -lt 2) { throw 'The demo inbox needs at least two sample messages for this walkthrough.' }

$ffmpeg = Get-FfmpegPath
$resolvedOutput = [IO.Path]::GetFullPath($OutputPath)
New-Item -ItemType Directory -Force -Path ([IO.Path]::GetDirectoryName($resolvedOutput)) | Out-Null
$arguments = '-hide_banner -loglevel warning -f gdigrab -framerate 15 -draw_mouse 0 -i "title=Glasses Display" -t 35 -an -c:v libx264 -preset veryfast -crf 27 -pix_fmt yuv420p "' + $resolvedOutput + '"'
$recorder = Start-Process -FilePath $ffmpeg -ArgumentList $arguments -PassThru -WindowStyle Hidden

try {
  Start-Sleep -Seconds 2
  Send-SimulatorInput 'click'       # Inbox -> three drafts + Skip
  Send-SimulatorInput 'down'
  Send-SimulatorInput 'down'
  Send-SimulatorInput 'down'
  Send-SimulatorInput 'click'       # Select Skip; no message is sent
  Send-SimulatorInput 'click'       # Open the next message
  Send-SimulatorInput 'click'       # Select the focused draft
  Send-SimulatorInput 'click'       # Sent -> next message
  Send-SimulatorInput 'down'        # Swipe down: next inbox message
  Send-SimulatorInput 'up'          # Swipe up: public channel digest
  Send-SimulatorInput 'double_click' # Exit from the root view
  Start-Sleep -Seconds 1
}
finally {
  if (-not $recorder.HasExited) { Wait-Process -Id $recorder.Id }
}

if (-not (Test-Path -LiteralPath $resolvedOutput) -or (Get-Item -LiteralPath $resolvedOutput).Length -lt 10000) {
  throw 'The recording is missing or too small to be a usable simulator demo.'
}
Write-Output "Recorded tokenless simulator demo: $resolvedOutput"
