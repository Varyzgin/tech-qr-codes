# Run PowerShell as administrator.
$ErrorActionPreference = 'Stop'
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Запустите PowerShell от имени администратора.' }
Get-NetAdapter | Format-Table -Property Name, Status, InterfaceDescription
$iface = Read-Host 'Имя сетевого интерфейса'
$adapter = Get-NetAdapter -Name $iface -ErrorAction Stop
$index = $adapter.ifIndex
Get-NetRoute -InterfaceIndex $index -AddressFamily IPv4 -PolicyStore PersistentStore -ErrorAction SilentlyContinue | Remove-NetRoute -Confirm:$false
Get-NetRoute -InterfaceIndex $index -AddressFamily IPv4 -PolicyStore ActiveStore -ErrorAction SilentlyContinue | Where-Object { $_.DestinationPrefix -eq '0.0.0.0/0' -or $_.DestinationPrefix -eq '172.16.0.0/16' } | Remove-NetRoute -Confirm:$false
Get-NetIPAddress -InterfaceIndex $index -AddressFamily IPv4 -ErrorAction SilentlyContinue | Remove-NetIPAddress -Confirm:$false
Set-DnsClientServerAddress -InterfaceIndex $index -ResetServerAddresses
Set-NetIPInterface -InterfaceIndex $index -AddressFamily IPv4 -Dhcp Enabled
Get-NetNeighbor -InterfaceIndex $index -AddressFamily IPv4 -ErrorAction SilentlyContinue | Remove-NetNeighbor -Confirm:$false
Write-Host '===== IP и DNS ====='
Get-NetIPConfiguration -InterfaceIndex $index
Write-Host '===== Маршруты ====='
Get-NetRoute -InterfaceIndex $index -AddressFamily IPv4 | Format-Table
