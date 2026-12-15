param([string]$ComputerId, [string]$Destination)
$ErrorActionPreference = 'Stop'
$FormatEnumerationLimit = -1
if (-not $ComputerId) { $ComputerId = Read-Host 'Computer ID' }
$ComputerId = $ComputerId.Trim()
if ($ComputerId -notmatch '^[A-Za-z0-9_-]+$') { throw 'Invalid computer ID' }
if (-not $Destination) { $Destination = Read-Host 'Destination folder (Enter for current folder)' }
if (-not $Destination) { $Destination = (Get-Location).Path }
$target = Join-Path $Destination ($ComputerId + '_' + (Get-Date -Format yyyyMMdd_HHmmss) + '.txt')
$temp = Join-Path $env:TEMP ('inventory_' + [guid]::NewGuid().ToString() + '.txt')
$utf8 = New-Object System.Text.UTF8Encoding($false)
$writer = New-Object System.IO.StreamWriter($temp, $false, $utf8)
function Section($name, $script) {
    $writer.WriteLine("`n===== BEGIN $name =====")
    try {
        $output = & $script 2>&1 | Out-String -Width 4096
        $writer.Write($output)
        $writer.WriteLine("`n===== END $name (exit 0) =====")
    } catch {
        $writer.WriteLine($_.ToString())
        $writer.WriteLine("`n===== END $name (exit 1) =====")
    }
}
try {
 $writer.WriteLine('INVENTORY-RAW 1')
 $writer.WriteLine("ID: $ComputerId")
 $writer.WriteLine('OS: windows')
 $writer.WriteLine('Collected: ' + (Get-Date).ToUniversalTime().ToString('o'))
 Section system { Get-CimInstance Win32_ComputerSystem -ErrorAction Stop | Format-List * }
 Section product { Get-CimInstance Win32_ComputerSystemProduct -ErrorAction Stop | Format-List * }
 Section chassis { Get-CimInstance Win32_SystemEnclosure -ErrorAction Stop | Format-List * }
 Section bios { Get-CimInstance Win32_BIOS -ErrorAction Stop | Format-List * }
 Section motherboard { Get-CimInstance Win32_BaseBoard -ErrorAction Stop | Format-List * }
 Section os { Get-CimInstance Win32_OperatingSystem -ErrorAction Stop | Format-List * }
 Section processors { Get-CimInstance Win32_Processor -ErrorAction Stop | Format-List * }
 Section memory { Get-CimInstance Win32_PhysicalMemory -ErrorAction Stop | Format-List * }
 Section disks { Get-CimInstance Win32_DiskDrive -ErrorAction Stop | Format-List * }
 Section physical_disks { Get-PhysicalDisk -ErrorAction Stop | Format-List * }
 Section graphics { Get-CimInstance Win32_VideoController -ErrorAction Stop | Format-List * }
 Section monitors { Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction Stop | Format-List * }
 Section network { Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter = TRUE' -ErrorAction Stop | Format-List * }
 Section network_routes { Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop | ForEach-Object { $i = Get-NetIPInterface -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 -ErrorAction Stop; [pscustomobject]@{ InterfaceIndex = $_.InterfaceIndex; RouteMetric = $_.RouteMetric; InterfaceMetric = $i.InterfaceMetric } } | Format-List * }
 Section network_config { Get-CimInstance Win32_NetworkAdapterConfiguration -ErrorAction Stop | Format-List * }
 Section printers { Get-CimInstance Win32_Printer -ErrorAction Stop | Format-List * }
 Section audio { Get-CimInstance Win32_SoundDevice -ErrorAction Stop | Format-List * }
 Section cameras { Get-CimInstance Win32_PnPEntity -ErrorAction Stop | Where-Object { $_.PNPClass -in @('Camera','Image') } | Format-List * }
 $writer.Close()
 Copy-Item -LiteralPath $temp -Destination $target -ErrorAction Stop
 Remove-Item -LiteralPath $temp -ErrorAction SilentlyContinue
 Write-Host "Report saved: $target"
} catch { $writer.Close(); Write-Warning "Could not save report: $($_.Exception.Message). Local copy: $temp"; exit 1 }
