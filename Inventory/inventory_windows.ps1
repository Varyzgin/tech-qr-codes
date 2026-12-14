param([string]$ComputerId, [string]$Destination)
$ErrorActionPreference = 'Stop'
if (-not $ComputerId) { $ComputerId = Read-Host 'Computer ID' }
$ComputerId = $ComputerId.Trim()
if (-not $ComputerId -or $ComputerId -match '[\\/:*?"<>|\x00-\x1f]' -or $ComputerId -match '[. ]$' -or $ComputerId -match '^(?i:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$') { throw 'Invalid computer ID' }
if (-not $Destination) { $Destination = Read-Host 'Destination folder (Enter for current folder)' }
if (-not $Destination) { $Destination = (Get-Location).Path }
$errors = New-Object System.Collections.ArrayList
function Query($class, $namespace = 'root\cimv2') {
    try { @(Get-CimInstance -Namespace $namespace -ClassName $class -ErrorAction Stop) }
    catch { [void]$errors.Add("${namespace}:${class}: $($_.Exception.Message)"); @() }
}
function Value($value) { if ($null -eq $value -or ($value -is [string] -and [string]::IsNullOrWhiteSpace($value))) { return $null }; return $value }
function Decode($bytes) { if (-not $bytes) { return $null }; $s = -join ($bytes | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }); Value $s }
function Firmware {
    try {
        if (-not ('InventoryFirmwareApi' -as [type])) {
            Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class InventoryFirmwareApi {
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetFirmwareType(out int type);
}
'@
        }
        $type = 0
        if (-not [InventoryFirmwareApi]::GetFirmwareType([ref]$type)) { throw "Windows error $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
        switch ($type) { 1 { 'BIOS' }; 2 { 'UEFI' }; default { $null } }
    } catch { [void]$errors.Add("Firmware: $($_.Exception.Message)"); $null }
}
Write-Host 'Collecting inventory...'
$system = @(Query Win32_ComputerSystem) | Select-Object -First 1
$product = @(Query Win32_ComputerSystemProduct) | Select-Object -First 1
$enclosure = @(Query Win32_SystemEnclosure) | Select-Object -First 1
$bios = @(Query Win32_BIOS) | Select-Object -First 1
$os = @(Query Win32_OperatingSystem) | Select-Object -First 1
$baseboard = @(Query Win32_BaseBoard) | Select-Object -First 1
$cpu = @(Query Win32_Processor)
$ram = @(Query Win32_PhysicalMemory)
$disks = @(Query Win32_DiskDrive)
$physical = @(try { Get-PhysicalDisk -ErrorAction Stop } catch { [void]$errors.Add("Storage health: $($_.Exception.Message)") })
$adapters = @(Query Win32_NetworkAdapter)
$configs = @(Query Win32_NetworkAdapterConfiguration)
$gpus = @(Query Win32_VideoController)
$monitorIds = @(Query WmiMonitorID 'root\wmi')
$connections = @(Query WmiMonitorConnectionParams 'root\wmi')
$devices = @(Query Win32_PnPEntity)
$software = @(); foreach ($path in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')) { $software += @(Get-ItemProperty $path -ErrorAction SilentlyContinue | Where-Object DisplayName | ForEach-Object { [ordered]@{ name=$_.DisplayName; version=Value $_.DisplayVersion; publisher=Value $_.Publisher } }) }
$report = [ordered]@{
 schema_version = '1.0'; collected_at = (Get-Date).ToString('o'); inventory_id = $ComputerId; collection_errors = $errors
 system = [ordered]@{ hostname=Value $system.Name; manufacturer=Value $system.Manufacturer; model=Value $system.Model; version=Value $product.Version; serial_number=Value $product.IdentifyingNumber; uuid=Value $product.UUID; asset_tag=Value $enclosure.SMBIOSAssetTag; chassis_manufacturer=Value $enclosure.Manufacturer; chassis_serial_number=Value $enclosure.SerialNumber; chassis_types=@($enclosure.ChassisTypes); domain=Value $system.Domain; domain_joined=$system.PartOfDomain; current_user=Value $system.UserName }
 bios = [ordered]@{ manufacturer=Value $bios.Manufacturer; version=Value $bios.SMBIOSBIOSVersion; release_date=if($bios.ReleaseDate) { $bios.ReleaseDate.ToString('yyyy-MM-dd') } else { $null }; boot_mode=Firmware }
 motherboard = [ordered]@{ manufacturer=Value $baseboard.Manufacturer; model=Value $baseboard.Product; version=Value $baseboard.Version; serial_number=Value $baseboard.SerialNumber }
 operating_system = [ordered]@{ name=Value $os.Caption; version=Value $os.Version; build=Value $os.BuildNumber; architecture=Value $os.OSArchitecture; installed_at=if($os.InstallDate) { $os.InstallDate.ToString('o') } else { $null } }
 processors = @($cpu | ForEach-Object { [ordered]@{ model=Value $_.Name; manufacturer=Value $_.Manufacturer; cores=$_.NumberOfCores; logical_processors=$_.NumberOfLogicalProcessors; max_speed_mhz=$_.MaxClockSpeed } })
 memory = [ordered]@{ total_bytes=$system.TotalPhysicalMemory; modules=@($ram | ForEach-Object { [ordered]@{ slot=Value $_.DeviceLocator; manufacturer=Value $_.Manufacturer; part_number=Value $_.PartNumber; serial_number=Value $_.SerialNumber; capacity_bytes=$_.Capacity; smbios_type=$_.SMBIOSMemoryType; rated_speed_mts=$_.Speed; configured_speed_mts=$_.ConfiguredClockSpeed } }) }
 storage = @($disks | ForEach-Object { $d=$_; $p=$physical | Where-Object { $d.SerialNumber -and $_.SerialNumber -and $_.SerialNumber.Trim() -eq $d.SerialNumber.Trim() } | Select-Object -First 1; [ordered]@{ model=Value $d.Model; serial_number=Value $d.SerialNumber; capacity_bytes=$d.Size; interface=if($p){Value $p.BusType.ToString()}else{Value $d.InterfaceType}; media_type=if($p){Value $p.MediaType.ToString()}else{$null}; health=if($p){Value $p.HealthStatus.ToString()}else{$null} } })
 graphics = @($gpus | ForEach-Object { [ordered]@{ model=Value $_.Name; driver_version=Value $_.DriverVersion; current_resolution=if($_.CurrentHorizontalResolution -and $_.CurrentVerticalResolution){ "$($_.CurrentHorizontalResolution)x$($_.CurrentVerticalResolution)" }else{$null} } })
 monitors = @($monitorIds | ForEach-Object { $m=$_; $conn=$connections | Where-Object InstanceName -eq $m.InstanceName | Select-Object -First 1; [ordered]@{ manufacturer=Decode $m.ManufacturerName; model=Decode $m.UserFriendlyName; serial_number=Decode $m.SerialNumberID; active=$m.Active; connection_type_code=if($conn){$conn.VideoOutputTechnology}else{$null} } })
 network = @($adapters | Where-Object { $_.PhysicalAdapter -eq $true } | ForEach-Object { $a=$_; $c=$configs | Where-Object Index -eq $a.Index | Select-Object -First 1; [ordered]@{ name=Value $a.Name; mac_address=Value $a.MACAddress; speed_bps=$a.Speed; connected=($a.NetConnectionStatus -eq 2); ip_addresses=if($c){@($c.IPAddress)}else{@()}; subnet_masks=if($c){@($c.IPSubnet)}else{@()} } })
 printers = @(Query Win32_Printer | ForEach-Object { [ordered]@{ name=Value $_.Name; driver=Value $_.DriverName; port=Value $_.PortName; default=$_.Default; shared=$_.Shared } })
 audio = @(Query Win32_SoundDevice | ForEach-Object { [ordered]@{ name=Value $_.Name; manufacturer=Value $_.Manufacturer; status=Value $_.Status } })
 cameras = @($devices | Where-Object { $_.PNPClass -in @('Camera','Image') } | ForEach-Object { [ordered]@{ name=Value $_.Name; device_id=Value $_.PNPDeviceID; status=Value $_.Status } })
 software = $software
}
$target = Join-Path $Destination ($ComputerId + '_' + (Get-Date -Format yyyyMMdd_HHmmss) + '.json')
$temp = Join-Path $env:TEMP ('inventory_' + [guid]::NewGuid().ToString() + '.json')
try {
    $report | ConvertTo-Json -Depth 8 | Out-File -LiteralPath $temp -Encoding utf8
    Copy-Item -LiteralPath $temp -Destination $target -ErrorAction Stop
    Remove-Item -LiteralPath $temp -ErrorAction SilentlyContinue
    Write-Host "Report saved: $target"
} catch { Write-Warning "Could not save report: $($_.Exception.Message). Local copy: $temp"; exit 1 }
