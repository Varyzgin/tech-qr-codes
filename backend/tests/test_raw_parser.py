import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from app.raw_parser import parse

SCHEMA = json.loads((ROOT / 'frontend/static/component-schema.json').read_text())

def report(os_name, sections):
    return 'INVENTORY-RAW 1\nID: C1\nOS: ' + os_name + '\nCollected: 2026-01-01T00:00:00Z\n' + ''.join(
        f'\n===== BEGIN {name} =====\n{body}\n===== END {name} (exit 0) =====\n' for name, body in sections.items())

class RawParserTests(unittest.TestCase):
    def test_windows_disk_network_and_encoding(self):
        text = report('windows', {'os': 'Caption : РњР°Р№РєСЂРѕСЃРѕС„С‚',
            'disks': 'Model : Disk\nSerialNumber : 123\nSize : 100\nInterfaceType : IDE',
            'physical_disks': 'Model : Disk\nSerialNumber : 123\nBusType : SATA\nMediaType : SSD\nHealthStatus : Healthy',
            'network': 'Name : Wi-Fi\nNetEnabled : False\nNetConnectionStatus : 7\nSpeed : 9223372036854775807'})
        components = parse(text, SCHEMA)['components']
        self.assertEqual(components['operating_system'][0]['name'], 'Майкрософт')
        self.assertEqual([components['storage'][0][k] for k in ('interface', 'media_type', 'health')], ['SATA', 'SSD', 'Healthy'])
        self.assertEqual(components['network'][0]['name'], 'Wi-Fi')

    def test_linux_network_links_without_ip(self):
        text = report('linux', {'network_links': '1: lo: <LOOPBACK> mtu 65536 link/loopback 00:00:00:00:00:00\n2: eth0: <UP> mtu 1500 link/ether aa:bb:cc:dd:ee:ff brd ff:ff:ff:ff:ff:ff\n3: wlan0: <DOWN> mtu 1500 link/ether 12:34:56:78:9a:bc',
            'network': '2: eth0 inet 192.168.1.5/24 scope global eth0', 'network_routes': 'default via 192.168.1.1 dev eth0 metric 100'})
        components = parse(text, SCHEMA)['components']
        self.assertEqual([(x['name'], x['mac_address']) for x in components['network']], [('eth0', 'AA:BB:CC:DD:EE:FF'), ('wlan0', '12:34:56:78:9A:BC')])
        self.assertEqual(components['network'][0]['address'], '192.168.1.5')
        self.assertEqual(components['network'][1]['address'], '')

    def test_model_and_linux_network_status(self):
        text = report('linux', {'dmi_system': 'Manufacturer: Altos\nProduct Name: Altos T420',
            'network_physical': 'eth0\nwlan0', 'network_wireless': 'wlan0',
            'network_links': '2: eth0: <UP,LOWER_UP> mtu 1500 link/ether aa:bb:cc:dd:ee:ff\n3: wlan0: <BROADCAST> mtu 1500 link/ether 12:34:56:78:9a:bc',
            'network': '2: eth0 inet 192.168.1.5/24 scope global eth0'})
        parsed = parse(text, SCHEMA)
        self.assertEqual(parsed['fields']['model'], 'Altos T420')
        self.assertNotIn('manufacturer', parsed['fields'])
        self.assertEqual([(x['connection_type'], x['status']) for x in parsed['components']['network']], [('Ethernet', 'Подключён'), ('Wireless', 'Отключён')])

    def test_linux_cores_audio_and_addresses(self):
        text = report('linux', {'cpu': 'CPU(s): 4', 'dmi_processor': 'Status: Populated, Enabled\nCore Count: 4',
            'network': '2: eth0 inet 192.168.1.5/24 scope global eth0',
            'audio': ' 0 [PCH ]: HDA-Intel - HDA Intel PCH',
            'dmi_memory': 'Size: 8 GB\nManufacturer: Undefined'})
        components = parse(text, SCHEMA)['components']
        self.assertEqual(components['processors'][0]['cores'], '4')
        self.assertEqual(components['network'][0]['address'], '192.168.1.5')
        self.assertEqual(components['network'][0]['subnet_mask'], '255.255.255.0')
        self.assertNotIn('audio', components)
        self.assertNotIn('manufacturer', components['memory_modules'][0])

if __name__ == '__main__':
    unittest.main()
