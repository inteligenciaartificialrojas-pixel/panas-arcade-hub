<#
  Despliega el Centro Multimedia al MacBook Air y comprueba que responde.

  Uso:
    .\deploy.ps1                              # todos los archivos de la app
    .\deploy.ps1 -Files server.py,mando.html  # solo algunos
    .\deploy.ps1 -Remoto                      # por Tailscale (fuera de casa)
    .\deploy.ps1 -SinReiniciar                # no reinicia el servicio

  Reiniciar el servicio no cierra los juegos abiertos (KillMode=process).
#>
param(
    [string[]]$Files = @('server.py', 'index.html', 'mando.html', 'shooter4p.html', 'bingo.html', 'preguntas.html', 'esquiva.html',
                          'lanza.html', 'karaoke.html', 'bombas.html', 'carreras.html', 'fiesta.html', 'sopa.html', 'tertulia.html', 'trio.html', 'impostor.html', 'pasatiempos.html', 'assets'),
    [switch]$Remoto,
    [switch]$SinReiniciar
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$Key     = Join-Path $env:USERPROFILE '.ssh\macbook_zorin_ed25519'
$MacHost = if ($Remoto) { '100.69.185.95' } else { '192.168.0.183' }
$Dest    = '/home/a3n/.local/share/centro-multimedia/'
$Ssh     = @('-i', $Key, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8')

$Files = @($Files | Where-Object { Test-Path $_ })
if ($Files.Count -eq 0) { throw 'No hay archivos para desplegar.' }

if ($Files -contains 'server.py') {
    python -m py_compile server.py
    if ($LASTEXITCODE -ne 0) { throw 'server.py tiene errores de sintaxis; no se despliega.' }
}

Write-Host "Copiando a ${MacHost}: $($Files -join ', ')" -ForegroundColor Cyan
& scp @Ssh -r @Files "a3n@${MacHost}:$Dest"
if ($LASTEXITCODE -ne 0) { throw 'Fallo la copia (scp).' }

$check = 'curl -fs -m 5 http://127.0.0.1:19870/api/status'
if ($Files -contains 'server.py' -and -not $SinReiniciar) {
    $remote = "systemctl --user restart centro-multimedia.service && sleep 1.5 && systemctl --user is-active centro-multimedia.service && $check"
} else {
    $remote = $check
}
& ssh @Ssh "a3n@$MacHost" $remote
if ($LASTEXITCODE -ne 0) { throw 'El hub no respondio despues del despliegue. Revisa: journalctl --user -u centro-multimedia.service -n 50' }
Write-Host ''
Write-Host 'Despliegue correcto.' -ForegroundColor Green
