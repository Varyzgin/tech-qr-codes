# Run PowerShell as administrator.
$ErrorActionPreference = 'Stop'
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Запустите PowerShell от имени администратора.' }
Get-NetAdapter | Format-Table -Property Name, Status, InterfaceDescription
$iface = Read-Host 'Имя сетевого интерфейса'
$adapter = Get-NetAdapter -Name $iface -ErrorAction Stop
$index = $adapter.ifIndex
# Сохраняем текущие DNS-серверы и добавляем сервер для ЭЦП.
$dns = @((Get-DnsClientServerAddress -InterfaceIndex $index -AddressFamily IPv4).ServerAddresses)
if ($dns -notcontains '192.168.1.2') { $dns += '192.168.1.2' }
Set-DnsClientServerAddress -InterfaceIndex $index -ServerAddresses $dns
# Заменяем только маршрут к сети ЭЦП; IP-адрес и основной шлюз не меняем.
Get-NetRoute -InterfaceIndex $index -AddressFamily IPv4 -DestinationPrefix '172.16.0.0/16' -ErrorAction SilentlyContinue | Remove-NetRoute -Confirm:$false
New-NetRoute -InterfaceIndex $index -DestinationPrefix '172.16.0.0/16' -NextHop '192.168.220.1' -PolicyStore PersistentStore | Out-Null
Write-Host 'Настройки применены.'
