# Yathin Robot kit

Build a homemade robot that talks with **Yathin AI**. Say **"Hey Yathin"**, ask anything, and it answers out loud.
It can also drive around, blink a light, set alarms and reminders, run timers, do math and check the weather.
Everything here is free.

| File | What it is |
|---|---|
| `yathin_robot.py` | The robot brain for Raspberry Pi or any computer (Windows, Mac, Linux) |
| `robot_firmware.ino` | Arduino / ESP32 firmware: motors (L298N), LED and HC-SR04 distance sensor, controlled by simple text commands |
| `esp32_yathin.ino` | ESP32 on its own: asks Yathin AI over Wi-Fi and runs the moves it sends back |
| `studio/` | **Yathin Robot Studio**: code your robot with blocks or Python, try it in the simulator, then send it over USB or Wi-Fi. Open it at https://yathinlooops.pages.dev/yathinai/robot/studio/ |

In the zip, each `.ino` sits in a folder with the same name (`robot_firmware/`, `esp32_yathin/`), so the Arduino IDE opens it straight away.

## 1. Get a free API key
Sign in at **https://yathinlooops.pages.dev/yathinai/api/** and click **Create key**. Copy it: you'll only see it once.
(Kids: ask a parent to make the key on their account.) Free keys get 200 requests a day and 20 a minute.

## 2. Install (Raspberry Pi or computer)
```bash
pip install vosk pyttsx3 requests sounddevice
# Raspberry Pi also: sudo apt install espeak-ng libportaudio2      (voice + microphone)
# For an Arduino over USB:  pip install pyserial
export YATHIN_API_KEY=yai_your_key_here        # Windows PowerShell:  $env:YATHIN_API_KEY="yai_..."
export YATHIN_CITY="Dallas"                     # for the weather (optional)
```

## 3. Run it
```bash
python yathin_robot.py --text "hello"     # quick test, no microphone needed
python yathin_robot.py                    # say "Hey Yathin, tell me a joke"
python yathin_robot.py --chat             # type instead of talking
python yathin_robot.py --gpio             # Raspberry Pi pins drive the motors + LED
python yathin_robot.py --serial /dev/ttyUSB0   # an Arduino running robot_firmware.ino drives them (COM3 on Windows)
python yathin_robot.py --serve            # lets Yathin Robot Studio send commands over Wi-Fi (port 8765)
```
The first voice run downloads the small offline English speech model (about 40 MB) to `~/.yathin_robot/`.
Speech recognition and the wake word work offline; only the AI answers need the internet.

### Things to say
* "Hey Yathin, what's a black hole?" (asks Yathin AI)
* "Hey Yathin, drive forward and turn on your light" (the AI replies with `[move:forward 1s] [led:on]` and the robot does it)
* "Set an alarm for 7 AM" · "Remind me to feed the dog at 5 PM" · "Remind me in 20 minutes" · "What are my reminders?" · "Cancel the 7 AM alarm"
* "Set a timer for 5 minutes" · "Start the stopwatch" · "Stop the stopwatch"
* "What is 12 times 7?" · "Convert 10 miles to kilometers" · "100 fahrenheit to celsius"
* "What's the weather tomorrow?" · "Tell me a joke" · "Play a sound" · "Stop"

Alarms and reminders are saved in `~/.yathin_robot/alarms.json`, so they survive a restart, but the script must be
running for them to ring. A reminder about the light (e.g. "remind me to turn on the light at 6 PM") also runs `[led:on]`;
you can put any action tag in an item's `"action"` field in that file.

### Make it yours
Open `yathin_robot.py` and edit the hook functions near the top: `move()`, `turn()`, `stop()`, `led()` and
`distance_cm()`. Change `GPIO_PINS`, `SPEED` and `TURN_SECONDS_PER_90` to match your robot.

## 4. Wiring

### Raspberry Pi + L298N (with `--gpio`)
| L298N | Raspberry Pi (BCM) |
|---|---|
| IN1, IN2 (left motor) | GPIO 17, GPIO 18 |
| IN3, IN4 (right motor) | GPIO 22, GPIO 23 |
| ENA, ENB | leave the jumpers on (full speed) |
| GND | Pi GND **and** battery − |
| 12V / VS | motor battery + (4×AA or 2S Li-ion) |

LED: GPIO 25 → 220 Ω resistor → LED long leg; short leg → GND.
HC-SR04: VCC 5V, GND, TRIG → GPIO 5, ECHO → GPIO 6 **through a 1 kΩ / 2 kΩ voltage divider** (ECHO is 5 V, Pi pins are 3.3 V).
Never power the motors from the Pi's 5 V pin.

### Arduino Uno/Nano + L298N (`robot_firmware.ino`)
| Part | Arduino pin |
|---|---|
| ENA / ENB (remove the jumpers) | D5 / D6 (PWM) |
| IN1, IN2 / IN3, IN4 | D7, D8 / D9, D10 |
| LED (+220 Ω) | D13 |
| HC-SR04 TRIG / ECHO | D11 / D12 |
| Active buzzer (optional) | D4 |
| GND | battery − and L298N GND |

### ESP32 (`robot_firmware.ino` or `esp32_yathin.ino`)
ENA 14, IN1 27, IN2 26, IN3 25, IN4 33, ENB 32, LED 2 (on-board), TRIG 5, ECHO 18 (voltage divider!), buzzer 4 (optional).

### Firmware commands (USB serial, 115200 baud)
`M F 1000` forward 1 s · `M B 1000` back 1 s · `T L 90` / `T R 90` turn · `S` stop · `LED 1` / `LED 0` · `BEEP 200` (buzzer, ms) · `D?` → `D 23` (cm) · `PING`.
Each command answers `OK` when it's done. Tune `MS_PER_90` so a 90° turn really is 90°.
For Wi-Fi on an ESP32, uncomment `#define USE_WIFI`, add your Wi-Fi name and password, and use `http://<esp32-ip>/cmd?c=M%20F%201000`.

## 5. Yathin Robot Studio
Open **https://yathinlooops.pages.dev/yathinai/robot/studio/** in Chrome or Edge (or Prism on Yathin OS) and install it as an app.
* **Simulator**: try programs on a 2D robot, no hardware.
* **USB (Web Serial)**: plug in the Arduino/ESP32 running `robot_firmware.ino` and click Connect.
* **Wi-Fi**: run `python yathin_robot.py --serve` on the Pi (or the ESP32 with `USE_WIFI`) and enter its address.
  Browsers block a secure page from talking to `http://` addresses on your network, so either open the Studio from the robot
  itself at `http://<pi-ip>:8765/` (the script serves it), use `http://localhost:8765` on the same computer, or in Chrome allow
  "Insecure content" for yathinlooops.pages.dev in Site settings.
* **Download Python** saves your program as a `.py` file that runs on the Pi next to `yathin_robot.py`.

## API in one line
```bash
curl https://yathin-ai.yathinlooops.workers.dev/v1/ask -H "Authorization: Bearer $YATHIN_API_KEY" \
  -H "Content-Type: application/json" -d '{"text":"hello","session":"my-robot"}'
```
Full docs: https://yathinlooops.pages.dev/yathinai/api/

Safety: an adult should help with batteries and wiring. Unplug the motors before you upload code.

Yathin AI · Part of Yathin Looops · Created by Yathin Pedamallu
