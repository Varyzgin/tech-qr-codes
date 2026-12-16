# Run PowerShell as administrator.
$ErrorActionPreference = 'Stop'
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Запустите PowerShell от имени администратора.' }
Get-NetAdapter | Format-Table -Property Name, Status, InterfaceDescription
$iface = Read-Host 'Имя сетевого интерфейса'
$adapter = Get-NetAdapter -Name $iface -ErrorAction Stop
$ip = Read-Host 'Назначенный IP-адрес (192.168.220.x)'
$parsed = $null
if (-not [System.Net.IPAddress]::TryParse($ip, [ref]$parsed) -or $ip -notmatch '^192\.168\.220\.([0-9]{1,3})$' -or [int]$Matches[1] -lt 1 -or [int]$Matches[1] -gt 254) { throw 'Некорректный IP-адрес.' }
$index = $adapter.ifIndex
Set-NetIPInterface -InterfaceIndex $index -AddressFamily IPv4 -Dhcp Disabled
Get-NetIPAddress -InterfaceIndex $index -AddressFamily IPv4 -ErrorAction SilentlyContinue | Remove-NetIPAddress -Confirm:$false
Get-NetRoute -InterfaceIndex $index -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.DestinationPrefix -in @('0.0.0.0/0', '172.16.0.0/16') } | Remove-NetRoute -Confirm:$false
New-NetIPAddress -InterfaceIndex $index -IPAddress $ip -PrefixLength 16 -DefaultGateway '192.168.220.252' | Out-Null
Set-DnsClientServerAddress -InterfaceIndex $index -ServerAddresses '192.168.1.2'
New-NetRoute -InterfaceIndex $index -DestinationPrefix '172.16.0.0/16' -NextHop '192.168.220.1' -PolicyStore PersistentStore | Out-Null
Write-Host 'Настройки применены.'
