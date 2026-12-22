# Install only the verified portable executable. Leave all app profiles untouched.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
$source = Join-Path $root "dist\OptoDeck-Portable-$version.exe"
$folder = Join-Path $env:LOCALAPPDATA 'Programs\OptoDeck'
$dest = Join-Path $folder 'OptoDeck-Portable.exe'
$shortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'OptoDeck.lnk'
if (Get-Process -Name 'OptoDeck*' -ErrorAction SilentlyContinue) {
  throw 'Save your work and exit OptoDeck before installing.'
}
[IO.Directory]::CreateDirectory($folder) | Out-Null
$pending = Join-Path $folder ([IO.Path]::GetRandomFileName())
[IO.File]::Copy($source, $pending, $false)
if ((Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath $pending).Hash) {
  throw 'Portable copy validation failed'
}
if (Test-Path -LiteralPath $dest) {
  [IO.File]::Replace($pending, $dest, "$dest.previous")
} else {
  [IO.File]::Move($pending, $dest)
}
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($shortcut)
$link.TargetPath = $dest
$link.WorkingDirectory = $folder
$link.IconLocation = "$dest,0"
$link.Save()
if ($shell.CreateShortcut($shortcut).TargetPath -ne $dest) { throw 'Shortcut verification failed' }
Write-Output "Installed $dest"
