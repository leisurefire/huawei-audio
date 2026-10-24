param([switch]$Run)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$cargo = Get-Command cargo.exe -ErrorAction SilentlyContinue
$cargoPath = if ($cargo) { $cargo.Source } else { $null }
if (-not $cargoPath) {
    $candidate = Join-Path $env:USERPROFILE '.cargo/bin/cargo.exe'
    if (Test-Path -LiteralPath $candidate) { $cargoPath = $candidate }
}
if (-not $cargoPath) { throw 'Cargo was not found. Run the dependency reuse plan before installing a toolchain.' }
$target = Join-Path $repo 'src-tauri/target/composition-demo'
& $cargoPath build --release --locked --offline --manifest-path (Join-Path $PSScriptRoot 'Cargo.toml') --target-dir $target
if ($LASTEXITCODE -ne 0) { throw 'Demo build failed; no dependencies were downloaded.' }
$exe = Join-Path $target 'release/earpan-composition-demo.exe'
Write-Output $exe
if ($Run) {
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
    $data = Join-Path $repo "work/runs/$stamp-composition-demo"
    Start-Process -FilePath $exe -ArgumentList @('--data-dir', "`"$data`"") -WindowStyle Hidden
}
