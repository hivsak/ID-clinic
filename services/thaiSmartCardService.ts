import { matchThaiAddress } from '../components/ThaiAddressSelector';

export interface ThaiSmartCardData {
  cid: string;
  title: string;
  firstName: string;
  lastName: string;
  dob: string;
  sex: string;
  province: string;
  district: string;
  subdistrict: string;
  address: string;
}

export const DEFAULT_SMARTCARD_BRIDGE_URL = 'http://127.0.0.1:18888/read';
const BRIDGE_URL_STORAGE_KEY = 'id_clinic_smartcard_bridge_url';

export function getSavedSmartCardBridgeUrl(): string {
  try {
    const saved = localStorage.getItem(BRIDGE_URL_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : DEFAULT_SMARTCARD_BRIDGE_URL;
  } catch {
    return DEFAULT_SMARTCARD_BRIDGE_URL;
  }
}

export function saveSmartCardBridgeUrl(url: string): void {
  try {
    const clean = url.trim() || DEFAULT_SMARTCARD_BRIDGE_URL;
    localStorage.setItem(BRIDGE_URL_STORAGE_KEY, clean);
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeTitleAndSex(rawTitle: string, rawGender?: string): { title: string; sex: string } {
  const titleClean = (rawTitle || '').replace(/\s+/g, '').trim();
  const genderClean = (rawGender || '').toLowerCase().trim();

  let sex = '';
  if (genderClean === '1' || genderClean === 'm' || genderClean === 'male' || genderClean === 'ชาย') {
    sex = 'ชาย';
  } else if (genderClean === '2' || genderClean === 'f' || genderClean === 'female' || genderClean === 'หญิง') {
    sex = 'หญิง';
  }

  let title = '';
  if (/^(?:นางสาว|น\.ส\.?|นส\.?)$/.test(titleClean)) {
    title = 'นางสาว';
    if (!sex) sex = 'หญิง';
  } else if (titleClean === 'นาง') {
    title = 'นาง';
    if (!sex) sex = 'หญิง';
  } else if (titleClean === 'นาย') {
    title = 'นาย';
    if (!sex) sex = 'ชาย';
  } else if (/^(?:เด็กชาย|ด\.ช\.?)$/.test(titleClean)) {
    title = 'อื่นๆ';
    if (!sex) sex = 'ชาย';
  } else if (/^(?:เด็กหญิง|ด\.ญ\.?)$/.test(titleClean)) {
    title = 'อื่นๆ';
    if (!sex) sex = 'หญิง';
  } else if (titleClean) {
    title = 'อื่นๆ';
  }

  return { title, sex };
}

function normalizeSmartCardDob(rawDob: string): string {
  const clean = (rawDob || '').trim();
  if (!clean) return '';

  // Already YYYY-MM-DD (check BE vs AD)
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    let year = parseInt(isoMatch[1], 10);
    if (year > 2400) year -= 543;
    return `${year}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // Thai ID chip raw 8 digits YYYYMMDD (BE e.g. 25350515)
  const compactMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactMatch) {
    let year = parseInt(compactMatch[1], 10);
    const month = compactMatch[2];
    const day = compactMatch[3];
    if (year > 2400) year -= 543;
    if (month === '00' || day === '00') return '';
    return `${year}-${month}-${day}`;
  }

  return '';
}

function parseRawSmartCardAddress(rawAddress: string): {
  address: string;
  subdistrict: string;
  district: string;
  province: string;
} {
  // Chip stores address separated by '#' -> houseNo#moo#trok#soi#road##tambon#amphur#province
  if (rawAddress.includes('#')) {
    const parts = rawAddress.split('#').map((p) => p.trim());
    const province = (parts[8] || '').replace(/^(?:จังหวัด|จ\.)\s*/g, '').trim();
    const district = (parts[7] || '').replace(/^(?:อำเภอ|อ\.|เขต)\s*/g, '').trim();
    const subdistrict = (parts[6] || '').replace(/^(?:ตำบล|ต\.|แขวง)\s*/g, '').trim();
    const detailParts = [
      parts[0],
      parts[1] ? (parts[1].startsWith('หมู่') ? parts[1] : `หมู่ที่ ${parts[1].replace(/^ม\.?/, '').trim()}`) : '',
      parts[2] ? (parts[2].startsWith('ตรอก') ? parts[2] : `ตรอก ${parts[2]}`) : '',
      parts[3] ? (parts[3].startsWith('ซอย') ? parts[3] : `ซอย ${parts[3]}`) : '',
      parts[4] ? (parts[4].startsWith('ถนน') ? parts[4] : `ถนน ${parts[4]}`) : '',
    ].filter(Boolean);
    return {
      address: detailParts.join(' '),
      subdistrict,
      district,
      province,
    };
  }

  return {
    address: rawAddress.trim(),
    subdistrict: '',
    district: '',
    province: '',
  };
}

async function normalizeSmartCardPayload(raw: Record<string, unknown>): Promise<ThaiSmartCardData> {
  const source = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as Record<string, unknown>;

  const pickStr = (...keys: string[]): string => {
    for (const k of keys) {
      const val = source[k];
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'number') return String(val);
    }
    return '';
  };

  const cid = pickStr('cid', 'CitizenID', 'CitizenNo', 'pid', 'idNumber').replace(/\D/g, '').slice(0, 13);

  let rawTitle = pickStr('title', 'TitleTH', 'thTitle', 'prefix');
  let firstName = pickStr('firstName', 'FirstNameTH', 'thFirstName', 'fname');
  let lastName = pickStr('lastName', 'LastNameTH', 'thLastName', 'lname');

  const fullNameRaw = pickStr('th_fullname', 'FullNameTH', 'fullNameTH', 'thaiFullName');
  if (fullNameRaw && (!firstName || !lastName)) {
    if (fullNameRaw.includes('#')) {
      const parts = fullNameRaw.split('#').map((p) => p.trim());
      if (!rawTitle) rawTitle = parts[0] || '';
      if (!firstName) firstName = parts[1] || '';
      if (!lastName) lastName = parts[3] || parts[2] || '';
    } else {
      const words = fullNameRaw.split(/\s+/).filter(Boolean);
      if (words.length >= 3) {
        if (!rawTitle) rawTitle = words[0];
        if (!firstName) firstName = words[1];
        if (!lastName) lastName = words.slice(2).join(' ');
      }
    }
  }

  const rawGender = pickStr('sex', 'gender', 'Gender', 'GenderTH');
  const { title, sex } = normalizeTitleAndSex(rawTitle, rawGender);
  const dob = normalizeSmartCardDob(pickStr('dob', 'birthDate', 'BirthDate', 'dateOfBirth'));

  const rawAddress = pickStr('address', 'Address', 'addr');
  const parsedAddr = parseRawSmartCardAddress(rawAddress);

  const provinceRaw = pickStr('province', 'Province') || parsedAddr.province;
  const districtRaw = pickStr('district', 'amphur', 'Amphur') || parsedAddr.district;
  const subdistrictRaw = pickStr('subdistrict', 'tambol', 'Tambol', 'tambon') || parsedAddr.subdistrict;

  const matchedAddr = await matchThaiAddress({
    province: provinceRaw,
    district: districtRaw,
    subdistrict: subdistrictRaw,
  });

  return {
    cid,
    title,
    firstName,
    lastName,
    dob,
    sex,
    province: matchedAddr.province || provinceRaw,
    district: matchedAddr.district || districtRaw,
    subdistrict: matchedAddr.subdistrict || subdistrictRaw,
    address: parsedAddr.address,
  };
}

export async function readFromSmartCardBridge(endpointUrl: string): Promise<ThaiSmartCardData> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(endpointUrl, {
      method: 'GET',
      signal: controller.signal,
    });

    const text = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`รูปแบบข้อมูลจากเครื่องอ่านบัตรไม่ถูกต้อง (HTTP ${response.status})`);
    }

    if (!response.ok) {
      const msg = typeof json.error === 'string' ? json.error : `อ่านบัตรไม่สำเร็จ (HTTP ${response.status})`;
      throw new Error(msg);
    }

    if (typeof json.error === 'string' && json.error) {
      throw new Error(json.error);
    }

    const normalized = await normalizeSmartCardPayload(json);
    if (!normalized.cid && !normalized.firstName) {
      throw new Error('ไม่พบข้อมูลบัตรประชาชน กรุณาตรวจสอบว่าเสียบบัตรแน่นสนิทและชิปหงายขึ้น/เข้าด้านในตามทิศทางเครื่องอ่าน');
    }

    return normalized;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('หมดเวลาเชื่อมต่อกับโปรแกรมอ่านบัตรประชาชน');
    }
    if (err instanceof TypeError) {
      throw new Error(
        'ไม่สามารถเชื่อมต่อตัวกลางเครื่องอ่านบัตรได้ กรุณาดาวน์โหลดและเปิดโปรแกรม ThaiID-SmartCard-Bridge.bat บนเครื่อง Windows ก่อนกดอ่านบัตร'
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

// --- Direct WebUSB CCID Driver (Chrome/Edge when USB interface is not exclusively locked by OS) ---
const THAI_ID_SELECT_APDU = [0x00, 0xa4, 0x04, 0x00, 0x08, 0xa0, 0x00, 0x00, 0x00, 0x54, 0x48, 0x00, 0x01];
const THAI_ID_CID_APDU = [0x80, 0xb0, 0x00, 0x04, 0x02, 0x00, 0x0d];
const THAI_ID_NAME_APDU = [0x80, 0xb0, 0x00, 0x11, 0x02, 0x00, 0x64];
const THAI_ID_DOB_GENDER_APDU = [0x80, 0xb0, 0x00, 0xd9, 0x02, 0x00, 0x09];
const THAI_ID_ADDRESS_APDU = [0x80, 0xb0, 0x15, 0x79, 0x02, 0x00, 0x64];

function buildCcidPacket(messageType: number, seq: number, payload: number[] = [], paramBytes: [number, number, number] = [0, 0, 0]): Uint8Array {
  const len = payload.length;
  const packet = new Uint8Array(10 + len);
  packet[0] = messageType;
  packet[1] = len & 0xff;
  packet[2] = (len >> 8) & 0xff;
  packet[3] = (len >> 16) & 0xff;
  packet[4] = (len >> 24) & 0xff;
  packet[5] = 0x00; // Slot 0
  packet[6] = seq & 0xff;
  packet[7] = paramBytes[0];
  packet[8] = paramBytes[1];
  packet[9] = paramBytes[2];
  for (let i = 0; i < len; i += 1) {
    packet[10 + i] = payload[i];
  }
  return packet;
}

export async function readFromWebUsbSmartCard(): Promise<ThaiSmartCardData> {
  const usb = (navigator as unknown as { usb?: any }).usb;
  if (!usb) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ WebUSB กรุณาใช้ Google Chrome / Microsoft Edge หรือใช้งานผ่านตัวเชื่อมต่อ Local Bridge');
  }

  let device: any;
  try {
    device = await usb.requestDevice({ filters: [{ classCode: 0x0b }] });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      throw new Error('ไม่ได้เลือกเครื่องอ่านบัตร USB');
    }
    throw err;
  }

  try {
    await device.open();
    if (device.configuration === null) {
      await device.selectConfiguration(1);
    }

    let targetIfaceNum = -1;
    let inEndpoint = -1;
    let outEndpoint = -1;

    for (const iface of device.configuration.interfaces) {
      for (const alt of iface.alternates) {
        if (alt.interfaceClass === 0x0b) {
          targetIfaceNum = iface.interfaceNumber;
          for (const ep of alt.endpoints) {
            if (ep.type === 'bulk' && ep.direction === 'in') inEndpoint = ep.endpointNumber;
            if (ep.type === 'bulk' && ep.direction === 'out') outEndpoint = ep.endpointNumber;
          }
          break;
        }
      }
      if (targetIfaceNum >= 0) break;
    }

    if (targetIfaceNum < 0 || inEndpoint < 0 || outEndpoint < 0) {
      throw new Error('ไม่พบช่องทางสื่อสาร CCID บนเครื่องอ่านบัตร USB นี้');
    }

    await device.claimInterface(targetIfaceNum);

    let seq = 1;
    const xfer = async (messageType: number, payload: number[] = [], params: [number, number, number] = [0, 0, 0]): Promise<Uint8Array> => {
      const pkt = buildCcidPacket(messageType, seq++, payload, params);
      await device.transferOut(outEndpoint, pkt);
      const res = await device.transferIn(inEndpoint, 512);
      const view = new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength);
      const dataLen = view[1] | (view[2] << 8) | (view[3] << 16) | (view[4] << 24);
      return view.slice(10, 10 + dataLen);
    };

    // Power on card (auto voltage)
    await xfer(0x62, [], [0x00, 0x00, 0x00]);

    const sendApdu = async (apdu: number[]): Promise<Uint8Array> => {
      const resp = await xfer(0x6f, apdu);
      if (resp.length >= 2) {
        const sw1 = resp[resp.length - 2];
        const sw2 = resp[resp.length - 1];
        if (sw1 === 0x61) {
          const getResp = await xfer(0x6f, [0x00, 0xc0, 0x00, 0x00, sw2]);
          return getResp.slice(0, Math.max(0, getResp.length - 2));
        }
        return resp.slice(0, resp.length - 2);
      }
      return resp;
    };

    const decoder = new TextDecoder('windows-874');
    const decodeBytes = (bytes: Uint8Array) => decoder.decode(bytes).replace(/\0/g, '').trim();

    await sendApdu(THAI_ID_SELECT_APDU);
    const cid = decodeBytes(await sendApdu(THAI_ID_CID_APDU)).replace(/\D/g, '').slice(0, 13);
    const thFullname = decodeBytes(await sendApdu(THAI_ID_NAME_APDU));
    const dobGender = decodeBytes(await sendApdu(THAI_ID_DOB_GENDER_APDU));
    const rawAddress = decodeBytes(await sendApdu(THAI_ID_ADDRESS_APDU));

    return normalizeSmartCardPayload({
      cid,
      th_fullname: thFullname,
      dob: dobGender.slice(0, 8),
      gender: dobGender.slice(8, 9),
      address: rawAddress,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/claim|access denied|unable to claim|security/i.test(msg)) {
      throw new Error(
        'Windows กำลังใช้งานไดรเวอร์เครื่องอ่านบัตรอยู่ จึงไม่สามารถเชื่อมต่อ WebUSB ตรงได้ กรุณากดใช้ปุ่ม "อ่านผ่าน Local Bridge" แทน'
      );
    }
    throw err;
  } finally {
    try {
      if (device?.opened) await device.close();
    } catch {
      // Ignore close errors
    }
  }
}

// --- Self-contained Windows Local Bridge (.bat + PowerShell winscard.dll) ---
const WINDOWS_BRIDGE_SCRIPT = `@echo off
title Thai ID Smart Card Bridge (http://127.0.0.1:18888)
echo ============================================================
echo   Thai ID Smart Card Bridge - ID Clinic
echo   Endpoint: http://127.0.0.1:18888/read
echo   Keep this window open while reading Thai ID cards.
echo ============================================================
powershell -NoProfile -ExecutionPolicy Bypass -Command "& { $f = [IO.File]::ReadAllText('%~f0'); $m = '#PS_START#'; $i = $f.IndexOf($m); if ($i -ge 0) { Invoke-Expression $f.Substring($i + $m.Length) } }"
pause
exit /b
#PS_START#
$ErrorActionPreference = 'Stop'

try {
  Add-Type -AssemblyName System.Text.Encoding.CodePages -ErrorAction SilentlyContinue
  [System.Text.Encoding]::RegisterProvider([System.Text.CodePagesEncodingProvider]::Instance)
} catch {}

$csharp = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class ThaiSmartCardReader {
    [StructLayout(LayoutKind.Sequential)]
    private struct SCARD_IO_REQUEST {
        public uint dwProtocol;
        public uint cbPciLength;
    }

    [DllImport("winscard.dll")]
    private static extern int SCardEstablishContext(uint dwScope, IntPtr pvReserved1, IntPtr pvReserved2, out IntPtr phContext);

    [DllImport("winscard.dll")]
    private static extern int SCardReleaseContext(IntPtr hContext);

    [DllImport("winscard.dll", CharSet = CharSet.Auto)]
    private static extern int SCardListReaders(IntPtr hContext, string mszGroups, byte[] mszReaders, ref uint pcchReaders);

    [DllImport("winscard.dll", CharSet = CharSet.Auto)]
    private static extern int SCardConnect(IntPtr hContext, string szReader, uint dwShareMode, uint dwPreferredProtocols, out IntPtr phCard, out uint pdwActiveProtocol);

    [DllImport("winscard.dll")]
    private static extern int SCardDisconnect(IntPtr hCard, uint dwDisposition);

    [DllImport("winscard.dll")]
    private static extern int SCardTransmit(IntPtr hCard, ref SCARD_IO_REQUEST pioSendPci, byte[] pbSendBuffer, int cbSendLength, IntPtr pioRecvPci, byte[] pbRecvBuffer, ref int pcbRecvLength);

    private static string[] ListReaders(IntPtr hContext) {
        uint size = 0;
        int rc = SCardListReaders(hContext, null, null, ref size);
        if (rc != 0 || size <= 2) return new string[0];
        byte[] buf = new byte[size * 2];
        rc = SCardListReaders(hContext, null, buf, ref size);
        if (rc != 0) return new string[0];
        string raw = Encoding.Unicode.GetString(buf, 0, (int)size * 2);
        List<string> list = new List<string>();
        foreach (string s in raw.Split('\0')) {
            if (!string.IsNullOrWhiteSpace(s)) list.Add(s);
        }
        return list.ToArray();
    }

    private static byte[] Transmit(IntPtr hCard, uint protocol, byte[] cmd) {
        SCARD_IO_REQUEST pci = new SCARD_IO_REQUEST();
        pci.dwProtocol = protocol;
        pci.cbPciLength = (uint)Marshal.SizeOf(typeof(SCARD_IO_REQUEST));
        byte[] recv = new byte[258];
        int recvLen = recv.Length;
        int rc = SCardTransmit(hCard, ref pci, cmd, cmd.Length, IntPtr.Zero, recv, ref recvLen);
        if (rc != 0) throw new Exception("SCardTransmit failed: 0x" + rc.ToString("X"));

        if (recvLen >= 2 && recv[recvLen - 2] == 0x61) {
            byte le = recv[recvLen - 1];
            byte[] getResp = new byte[] { 0x00, 0xC0, 0x00, 0x00, le };
            byte[] recv2 = new byte[258];
            int recv2Len = recv2.Length;
            rc = SCardTransmit(hCard, ref pci, getResp, getResp.Length, IntPtr.Zero, recv2, ref recv2Len);
            if (rc != 0) throw new Exception("GET RESPONSE failed: 0x" + rc.ToString("X"));
            int dataLen = Math.Max(0, recv2Len - 2);
            byte[] outBytes = new byte[dataLen];
            Array.Copy(recv2, 0, outBytes, 0, dataLen);
            return outBytes;
        }

        int finalLen = Math.Max(0, recvLen - 2);
        byte[] result = new byte[finalLen];
        Array.Copy(recv, 0, result, 0, finalLen);
        return result;
    }

    private static string ReadThaiText(IntPtr hCard, uint protocol, byte[] cmd) {
        byte[] data = Transmit(hCard, protocol, cmd);
        Encoding tis620 = Encoding.GetEncoding(874);
        return tis620.GetString(data).Replace("\0", "").Trim();
    }

    public static Dictionary<string, string> ReadCard() {
        IntPtr hContext = IntPtr.Zero;
        int rc = SCardEstablishContext(0, IntPtr.Zero, IntPtr.Zero, out hContext);
        if (rc != 0) throw new Exception("Cannot initialize Windows Smart Card service (0x" + rc.ToString("X") + ")");

        try {
            string[] readers = ListReaders(hContext);
            if (readers.Length == 0) throw new Exception("No USB smart card reader detected");

            IntPtr hCard = IntPtr.Zero;
            uint activeProtocol = 0;
            int lastErr = 0;

            foreach (string reader in readers) {
                rc = SCardConnect(hContext, reader, 2, 3, out hCard, out activeProtocol);
                if (rc == 0) break;
                lastErr = rc;
            }

            if (hCard == IntPtr.Zero) {
                throw new Exception("No Thai ID card inserted in reader (0x" + lastErr.ToString("X") + ")");
            }

            try {
                byte[] selectCmd = new byte[] { 0x00, 0xA4, 0x04, 0x00, 0x08, 0xA0, 0x00, 0x00, 0x00, 0x54, 0x48, 0x00, 0x01 };
                Transmit(hCard, activeProtocol, selectCmd);

                string cid = ReadThaiText(hCard, activeProtocol, new byte[] { 0x80, 0xB0, 0x00, 0x04, 0x02, 0x00, 0x0D });
                string thName = ReadThaiText(hCard, activeProtocol, new byte[] { 0x80, 0xB0, 0x00, 0x11, 0x02, 0x00, 0x64 });
                string dobGender = ReadThaiText(hCard, activeProtocol, new byte[] { 0x80, 0xB0, 0x00, 0xD9, 0x02, 0x00, 0x09 });
                string address = ReadThaiText(hCard, activeProtocol, new byte[] { 0x80, 0xB0, 0x15, 0x79, 0x02, 0x00, 0x64 });

                Dictionary<string, string> res = new Dictionary<string, string>();
                res["cid"] = cid;
                res["th_fullname"] = thName;
                res["dob"] = dobGender.Length >= 8 ? dobGender.Substring(0, 8) : "";
                res["gender"] = dobGender.Length >= 9 ? dobGender.Substring(8, 1) : "";
                res["address"] = address;
                return res;
            } finally {
                SCardDisconnect(hCard, 0);
            }
        } finally {
            SCardReleaseContext(hContext);
        }
    }
}
'@

Add-Type -TypeDefinition $csharp -Language CSharp

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add('http://127.0.0.1:18888/')
$listener.Start()
Write-Host 'Ready! Waiting for card read requests from browser...' -ForegroundColor Green

while ($listener.IsListening) {
  $context = $listener.GetContext()
  $req = $context.Request
  $res = $context.Response

  $res.Headers.Add('Access-Control-Allow-Origin', '*')
  $res.Headers.Add('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  $res.Headers.Add('Access-Control-Allow-Headers', 'Content-Type')
  $res.Headers.Add('Access-Control-Allow-Private-Network', 'true')

  if ($req.HttpMethod -eq 'OPTIONS') {
    $res.StatusCode = 204
    $res.Close()
    continue
  }

  $jsonOut = ''
  try {
    if ($req.Url.AbsolutePath -eq '/health') {
      $res.StatusCode = 200
      $jsonOut = '{"ok":true}'
    } else {
      $card = [ThaiSmartCardReader]::ReadCard()
      $res.StatusCode = 200
      $jsonOut = ($card | ConvertTo-Json -Compress)
    }
  } catch {
    $res.StatusCode = 400
    $errObj = @{ error = $_.Exception.Message }
    $jsonOut = ($errObj | ConvertTo-Json -Compress)
  }

  $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonOut)
  $res.ContentType = 'application/json; charset=utf-8'
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.Close()
}
`;

export function downloadWindowsSmartCardBridgeBat(): void {
  const crlfScript = WINDOWS_BRIDGE_SCRIPT.replace(/\r?\n/g, '\r\n');
  const blob = new Blob([crlfScript], { type: 'application/x-bat;charset=ascii' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ThaiID-SmartCard-Bridge.bat';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
