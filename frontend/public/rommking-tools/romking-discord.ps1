<#
RomKing Discord status (Rich Presence) for Windows.

Shows what you play on RomKing in your Discord status, through the Discord app
running on this PC (its official local Rich Presence connection). It never asks
for your Discord login or token, and it only reads your own "now playing" from
RomKing. Uses only what Windows already has: nothing to install.

Run it from PowerShell:

  powershell -ExecutionPolicy Bypass -File romking-discord.ps1 -Server https://romking.example -Token rmm_...

  -Server            your RomKing address
  -Token             a RomKing client token with only the "roms.user.read" scope
  -AppId             the Discord application ID your RomKing admin gave you
  -HideGame          show "Playing on RomKing" instead of the game's name
  -HideAchievements  do not show your RetroAchievements progress

Close the window (or press Ctrl+C) to stop; your Discord status clears.
#>
param(
  [Parameter(Mandatory = $true)][string]$Server,
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$AppId = "",
  [switch]$HideGame,
  [switch]$HideAchievements
)

# Filled in by your RomKing admin when they set this up; -AppId wins.
$DefaultAppId = ""
if (-not $AppId) { $AppId = $DefaultAppId }
if (-not $AppId) { throw "Missing -AppId (ask your RomKing admin for the Discord application ID)." }
$Server = $Server.TrimEnd("/")
$PollSeconds = 15

$script:pipe = $null

function Connect-Discord {
  for ($i = 0; $i -lt 10; $i++) {
    try {
      $p = New-Object System.IO.Pipes.NamedPipeClientStream(".", "discord-ipc-$i", [System.IO.Pipes.PipeDirection]::InOut)
      $p.Connect(500)
      $script:pipe = $p
      Send-Frame 0 @{ v = 1; client_id = $AppId }
      [void](Read-Frame)
      return $true
    } catch {
      $script:pipe = $null
    }
  }
  return $false
}

function Send-Frame([int]$Op, $Payload) {
  $json = ConvertTo-Json $Payload -Depth 8 -Compress
  $body = [System.Text.Encoding]::UTF8.GetBytes($json)
  $head = [BitConverter]::GetBytes([int32]$Op) + [BitConverter]::GetBytes([int32]$body.Length)
  $script:pipe.Write($head, 0, 8)
  $script:pipe.Write($body, 0, $body.Length)
  $script:pipe.Flush()
}

function Read-Exact([int]$Count) {
  $buf = New-Object byte[] $Count
  $got = 0
  while ($got -lt $Count) {
    $n = $script:pipe.Read($buf, $got, $Count - $got)
    if ($n -le 0) { throw "Discord closed the connection" }
    $got += $n
  }
  return ,$buf
}

function Read-Frame {
  $head = Read-Exact 8
  $len = [BitConverter]::ToInt32($head, 4)
  if ($len -gt 0) { [void](Read-Exact $len) }
}

function Set-Activity($Activity) {
  Send-Frame 1 @{
    cmd   = "SET_ACTIVITY"
    args  = @{ pid = $PID; activity = $Activity }
    nonce = [guid]::NewGuid().ToString()
  }
  Read-Frame
}

function Get-Presence {
  $headers = @{ Authorization = "Bearer $Token"; Accept = "application/json" }
  return Invoke-RestMethod -Uri "$Server/api/activity/me/presence" -Headers $headers -TimeoutSec 10
}

function New-Activity($P) {
  if (-not $P.playing) { return $null }
  $details = if ($HideGame) { "Playing on RomKing" } elseif ($P.rom_name) { $P.rom_name } else { "A game" }
  if ($details.Length -gt 128) { $details = $details.Substring(0, 128) }
  $state = if ($HideGame) { "" } else { [string]$P.platform_name }
  if ($P.achievements -and -not $HideAchievements -and -not $HideGame) {
    $trophy = [char]::ConvertFromUtf32(0x1F3C6)
    $dot = [char]0x00B7
    $state = ("$state $dot $trophy $($P.achievements.earned)/$($P.achievements.total)").Trim(" ", $dot)
  }
  $assets = @{ large_text = "RomKing"; large_image = "romking" }
  if ($P.game_icon_url -and -not $HideGame) {
    $assets.large_image = $P.game_icon_url
    $assets.small_image = "romking"
    $assets.small_text = "RomKing"
  }
  $activity = @{ details = $details; assets = $assets }
  if ($state) { $activity.state = $state }
  try {
    $start = [DateTimeOffset]::Parse($P.started_at).ToUnixTimeSeconds()
    $activity.timestamps = @{ start = $start }
  } catch { }
  return $activity
}

Write-Host "RomKing Discord status is running. Close this window to stop."
$last = "unset"
try {
  while ($true) {
    if (-not $script:pipe -and -not (Connect-Discord)) {
      $last = "unset"
      Start-Sleep -Seconds $PollSeconds
      continue
    }
    try {
      $wanted = New-Activity (Get-Presence)
    } catch {
      $code = $_.Exception.Response.StatusCode.value__
      if ($code -eq 401 -or $code -eq 403) {
        throw "RomKing refused the token. Make a new one with the roms.user.read scope."
      }
      Start-Sleep -Seconds $PollSeconds
      continue
    }
    $key = if ($wanted) { ConvertTo-Json $wanted -Depth 8 -Compress } else { "none" }
    if ($key -ne $last) {
      try {
        Set-Activity $wanted
        $last = $key
      } catch {
        if ($script:pipe) { $script:pipe.Dispose() }
        $script:pipe = $null
      }
    }
    Start-Sleep -Seconds $PollSeconds
  }
} finally {
  if ($script:pipe) {
    try { Set-Activity $null } catch { }
    $script:pipe.Dispose()
  }
}
