# OB1 Desk Screen

| Component | Responsibility |
| --- | --- |
| Guition 4848S040 with ESPHome + LVGL | Native recent-capture list, touch reader, refresh and stale state |
| HTTPS `/open-brain-rest/device-feed` | Authenticate the screen and return a bounded five-capture feed |
| Existing OB1 `thoughts` table | Canonical captures; no schema changes |
| Home Assistant (optional) | Backlight control and device connectivity |

## What it does

A read-only OB1 desk display that connects directly to the existing Supabase REST gateway. It shows three rows per page, opens a capture on touch, polls every minute, and retains the last successful response in RAM during an outage. Reading a capture keeps a stable snapshot even if the background feed changes.

This is a first-device proof of concept. Physical display orientation, touch mapping, and wireless behavior must be verified on the actual board before treating it as a tested appliance.

## Prerequisites

- Guition **ESP32-S3-4848S040**, square 480 × 480, ST7701S panel, GT911 touch, 16 MB flash, 8 MB octal PSRAM. Confirm the printed board/revision before flashing; similarly named 4.3-inch boards use different drivers.
- USB data cable and a Mac/PC. First flashing uses desktop Chrome/Edge or esptool; iOS Safari does not supply Web Serial.
- 2.4 GHz Wi-Fi with internet access, including DNS, HTTPS, and NTP.
- Existing `integrations/open-brain-rest` deployed to your OB1 Supabase project.
- For rebuilding: Python 3.12+, ESPHome **2026.9.0**, and its ESP-IDF/toolchain downloads. The build downloads a pinned DejaVu Sans font, checks its SHA-256, and caches it beside the private settings. Its license is in `fonts/LICENSE.txt`.

## Step-by-step instructions

### 1. Provision one device

Keep the settings directory outside this checkout. No Wi-Fi password is needed at build time; first boot offers local network provisioning.

```bash
python3 integrations/ob1-desk-screen/provision.py \
  --output-dir ../ob1-desk-01-private \
  --feed-url https://YOUR_PROJECT_REF.supabase.co/functions/v1/open-brain-rest/device-feed
```

The script creates `device-settings.json` with private device credentials and prints only the device token's SHA-256 digest. It refuses to overwrite an existing settings file. Enroll the digest in `integrations/open-brain-rest/device-keys.ts`, or set the gateway environment variable `OB1_DEVICE_TOKEN_SHA256`. Raw tokens are never committed. Remove the digest and redeploy to revoke the device. Generate separate credentials and a distinct `--name` for each additional screen.

Deploy the existing REST gateway with `index.ts`, `deno.json`, `device-feed.mjs`, and `device-keys.ts`. Its existing custom-auth configuration (`verify_jwt = false`) remains necessary: the device route validates its own header, while all original dashboard routes still require `MCP_ACCESS_KEY`.

**Done when:** an authenticated GET to `/device-feed` returns `version: 1`; a request without the device header returns 401.

### 2. Build

```bash
python3 -m venv ../ob1-build-env
../ob1-build-env/bin/pip install esphome==2026.9.0
../ob1-build-env/bin/python integrations/ob1-desk-screen/build.py \
  --settings ../ob1-desk-01-private/device-settings.json
```

`build.py` supplies private values through environment variables. Build files and logs stay beside the private settings, outside the checkout. Logs are permission-restricted and terminal errors are redacted. Use `--validate-only` for YAML validation. The build prints the actual binary paths; choose `firmware.factory.bin` for the first USB installation.

**Done when:** ESPHome completes compilation and produces a factory image. Compiling proves the program builds; it does not verify physical hardware operation.

### 3. Flash one screen

Connect the board by USB data cable and open [ESPHome Web](https://web.esphome.io/) in desktop Chrome or Edge. Connect to its serial port and install your factory binary. If the port is missing, check the data cable and USB-to-serial driver. If automatic bootloader entry fails, use the board's BOOT/RESET buttons according to its labeling.

The command-line equivalent is:

```bash
python -m esptool --chip esp32s3 --port YOUR_SERIAL_PORT \
  write-flash 0x0 /absolute/path/to/firmware.factory.bin
```

Use this image on the single device whose credentials you provisioned. Firmware contains its read-only feed token and local management key, so keep binaries private alongside the settings.

**Done when:** the display shows “Recent captures” after restart.

### 4. Connect Wi-Fi and verify

Use the serial Wi-Fi setup prompt if offered. Otherwise join **OB1 Screen Setup** using `fallback_password` from the private settings and open `http://192.168.4.1`. Enter your home Wi-Fi details there. After joining Wi-Fi and synchronizing its clock, the device performs its first HTTPS request. Captures should appear without Home Assistant running.

Check these outcomes on the physical device:

1. Capture list appears after a fresh boot.
2. A row opens readable, scrollable text; **Recent** goes back.
3. The arrow buttons navigate five captures across two pages.
4. **Refresh** and the one-minute polling cycle retrieve a newer OB1 capture.
5. Disable the screen's Wi-Fi connection: cached captures remain, and the connection indicator says offline. Restore connectivity and verify recovery.
6. Leave it idle for two minutes: the backlight dims; touch returns it to full brightness.

**Done when:** these checks pass on the screen. Report orientation, touch offset, or flicker before duplicating the build onto more hardware.

### 5. Optional Home Assistant connection

Add the discovered ESPHome device, or connect by hostname `ob1-desk-01.local`. Use `api_encryption_key` from the private settings. HA exposes the backlight. Neither the native API nor Wi-Fi has a forced-disconnect reboot timer, so loss of HA does not reset the capture cache.

OTA requires encryption and reuses the API encryption key. Rebuild/upload using the pinned ESPHome version or a compatible newer uploader.

## Expected outcome

A slate-gray native LVGL interface displaying actual OB1 data through your existing gateway. The device cannot edit, delete, search the full archive, or request restricted captures. No database migration, separate server, MQTT broker, or Home Assistant automation is needed.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| “Device access denied” | Device token digest must be enrolled in the deployed gateway. Do not substitute the dashboard/MCP key. |
| “Waiting for clock” | NTP must succeed before HTTPS starts. Do not disable certificate verification. |
| “Unreadable feed response” | Confirm `version: 1`, a maximum of five items, and the configured 32 KiB response limit. |
| Blank display or wrong colors | Confirm the exact board model, power supply, and Guition driver configuration. |
| Flicker or drift | Test `pclk_frequency: 6MHz` under `display:` and rebuild; assess on the real panel. |
| Wrong orientation | Default follows the current Guition driver. Adjust display rotation/touch transform together after observing actual hardware. |
| Boxes where emoji appear | The v1 font covers Latin text and common punctuation, not every Unicode symbol. The original OB1 text is unchanged. |
| Touch pauses while refreshing | ESPHome's HTTPS action can block briefly; the request timeout is eight seconds. If this is noticeable on hardware, move network work to a nonblocking component. |
| Nothing cached after power loss | Cache is intentionally RAM-only in v1. It repopulates after network/time synchronization. |

Long captures show a bounded preview of up to 2,048 UTF-8 bytes with an explicit truncation notice. Timestamps use Pacific time; the feed retains the original ISO timestamp. The display presents capture content as text, never as executable instructions.

## Verification and continuation

```bash
node --test integrations/open-brain-rest/device-feed.test.mjs
c++ -std=c++17 integrations/ob1-desk-screen/tests/feed_state_test.cpp -o /tmp/ob1-feed-test
/tmp/ob1-feed-test
```

Keep project decisions and hardware observations in OB1; keep implementation and build instructions here in GitHub. The feed contract can be reused by future custom firmware. See the [MCP Tool Audit & Optimization Guide](../../docs/05-tool-audit.md) for the broader OB1 tool surface; this screen adds no MCP tools.

Built on the Open Brain ecosystem from [Nate B. Jones](https://natebjones.com). More practical systems and context are available in [Nate's newsletter](https://substack.com/@natesnewsletter).
