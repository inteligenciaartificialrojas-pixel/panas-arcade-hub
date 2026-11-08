$Host.UI.RawUI.WindowTitle = "Autorizar MacBook Air (Zorin OS)"

$bashScript = @'
set -e
mkdir -p ~/.ssh
chmod 700 ~/.ssh
PUB="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJ8PvAZskhLA2Igfrs402DUY2Gris2KhHbE61tW6beYf antigravity-setup"
grep -qF "$PUB" ~/.ssh/authorized_keys 2>/dev/null || echo "$PUB" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
echo "a3n ALL=(ALL) NOPASSWD:ALL" | sudo tee /etc/sudoers.d/99-antigravity-setup >/dev/null
sudo chmod 0440 /etc/sudoers.d/99-antigravity-setup
echo ""
echo "=== CONEXION AUTORIZADA CON EXITO ==="
'@ -replace "`r`n", "`n"

$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($bashScript))

while ($true) {
    Clear-Host
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  Autorizando conexion SSH segura con tu MacBook Air" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Escribe la contrasena de tu Mac DOS veces seguidas:" -ForegroundColor Yellow
    Write-Host "  1) En 'a3n@192.168.0.183 password:'"
    Write-Host "  2) En '[sudo] contrasena para a3n:'"
    Write-Host "(No se ven asteriscos al escribir; escribe y pulsa Enter)" -ForegroundColor Gray
    Write-Host ""

    ssh.exe -t -o StrictHostKeyChecking=accept-new a3n@192.168.0.183 "echo $b64 | base64 -d | bash"
    if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "Listo! Ya puedes volver al chat y avisarme." -ForegroundColor Green
        Start-Sleep -Seconds 2
        break
    } else {
        Write-Host ""
        Write-Host "Se agoto el tiempo o fallo la contrasena." -ForegroundColor Red
        Read-Host "Presiona ENTER para volver a intentarlo"
    }
}
