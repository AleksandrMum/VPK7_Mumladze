$ErrorActionPreference = "Stop"

$Key    = "$env:USERPROFILE\.ssh\serv00_deploy"
$Remote = "Mumladze-A13@s7.serv00.com"
$Domain = "order-service.mumladze-a13.serv00.net"
$Dir    = "domains/$Domain/public_nodejs"
$Npm    = "npm22"

$items = @("app.js", "package.json", "package-lock.json", "src", "public") | Where-Object { Test-Path $_ }
$archive = Join-Path $env:TEMP "order-service-deploy.tgz"

tar -czf $archive @items
$sshOpts = @("-i", $Key, "-o", "BatchMode=yes")

scp @sshOpts $archive "${Remote}:~/deploy.tgz"
ssh @sshOpts $Remote "bash -lc 'cd $Dir && tar -xzf ~/deploy.tgz && rm ~/deploy.tgz && $Npm install --omit=dev && devil www restart $Domain'"

Remove-Item $archive
Write-Host "Деплой завершён: https://$Domain/health"