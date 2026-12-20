/*
  Yathin AI on an ESP32: type a question in the Serial Monitor (115200 baud, "Newline"), the ESP32 asks
  Yathin AI over Wi-Fi (POST /v1/ask) and prints the short answer. If the answer has robot actions
  ([move:forward 1s], [turn:left 90], [stop], [led:on]) it runs them with the same motor/LED pins as robot_firmware.ino.

  Needs: ESP32 board package, library "ArduinoJson" (Library Manager), a free API key from
  https://yathinlooops.pages.dev/yathinai/api/

  Yathin AI · Part of Yathin Looops · Created by Yathin Pedamallu
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>

const char* WIFI_NAME = "your-wifi";
const char* WIFI_PASS = "your-password";
const char* API_KEY   = "yai_your_key_here";
const char* API_URL   = "https://yathin-ai.yathinlooops.workers.dev/v1/ask";

const int PIN_ENA = 14, PIN_IN1 = 27, PIN_IN2 = 26, PIN_IN3 = 25, PIN_IN4 = 33, PIN_ENB = 32, PIN_LED = 2;
const int SPEED = 200, MS_PER_90 = 600;

void motors(int l, int r) {
  digitalWrite(PIN_IN1, l > 0); digitalWrite(PIN_IN2, l < 0);
  digitalWrite(PIN_IN3, r > 0); digitalWrite(PIN_IN4, r < 0);
  analogWrite(PIN_ENA, l ? SPEED : 0); analogWrite(PIN_ENB, r ? SPEED : 0);
}

void runAction(JsonObject a) {
  String act = a["action"] | "";
  if (act == "move") { int d = String(a["dir"] | "forward") == "forward" ? 1 : -1; motors(d, d); delay((int)((a["seconds"] | 1.0) * 1000)); motors(0, 0); }
  else if (act == "turn") { bool left = String(a["dir"] | "left") == "left"; motors(left ? -1 : 1, left ? 1 : -1); delay((int)((a["degrees"] | 90) * MS_PER_90 / 90)); motors(0, 0); }
  else if (act == "stop") motors(0, 0);
  else if (act == "led") digitalWrite(PIN_LED, (a["on"] | false) ? HIGH : LOW);
}

void setup() {
  Serial.begin(115200);
  int outs[] = {PIN_ENA, PIN_IN1, PIN_IN2, PIN_IN3, PIN_IN4, PIN_ENB, PIN_LED};
  for (int p : outs) pinMode(p, OUTPUT);
  motors(0, 0);
  WiFi.begin(WIFI_NAME, WIFI_PASS);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) { delay(300); Serial.print("."); }
  Serial.println("\nReady! Type a question for Yathin AI:");
}

void loop() {
  if (!Serial.available()) return;
  String q = Serial.readStringUntil('\n');
  q.trim();
  if (!q.length()) return;
  Serial.println("You: " + q);

  WiFiClientSecure tls;
  tls.setInsecure();               // skips certificate checks: OK for a hobby robot
  HTTPClient http;
  http.setTimeout(60000);
  http.begin(tls, API_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + API_KEY);

  JsonDocument req;
  req["text"] = q;
  req["session"] = "esp32";       // Yathin AI remembers the last 10 turns of this session
  String body;
  serializeJson(req, body);

  int code = http.POST(body);
  String payload = http.getString();
  http.end();

  JsonDocument res;
  if (deserializeJson(res, payload)) { Serial.println("Couldn't read the reply (code " + String(code) + ")"); return; }
  if (code != 200) { Serial.println("Error " + String(code) + ": " + String(res["error"]["message"] | "unknown")); return; }
  Serial.println("Yathin: " + String(res["reply"] | ""));
  for (JsonObject a : res["actions"].as<JsonArray>()) runAction(a);
}
