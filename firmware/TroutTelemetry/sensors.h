// Sensör okuma ve kalibrasyon.
// Kendi test edilmiş okuma/kalibrasyon kodunuz varsa sensorsBegin()/sensorsRead() içine taşıyın;
// telemetri katmanı yalnızca Measurement yapısını kullanır.
#pragma once
#include <Arduino.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Adafruit_ADS1X15.h>
#include "config.h"
#include "settings.h"

struct Measurement {
  float temperatureC = NAN;
  float ph = NAN;
  float tdsPpm = NAN;
  float ecUsCm = NAN;
  const char* tempStatus = "ok";
  const char* phStatus = "ok";
  const char* tdsStatus = "ok";
  const char* ecStatus = "ok";
};

inline OneWire oneWire(PIN_ONEWIRE);
inline DallasTemperature tempSensor(&oneWire);
inline Adafruit_ADS1115 ads;
inline bool adsOk = false;

inline void sensorsBegin() {
  tempSensor.begin();
  tempSensor.setResolution(12);
  tempSensor.setWaitForConversion(true);
  adsOk = ads.begin(0x48, &Wire);
  if (adsOk) ads.setGain(GAIN_ONE);  // ±4.096 V, 0.125 mV/bit
  Serial.printf("DS18B20: %d adet, ADS1115: %s\n", tempSensor.getDeviceCount(), adsOk ? "bulundu" : "BULUNAMADI");
}

/** ADS1115 kanalının ortalama gerilimi (V); hata durumunda NAN. */
inline float adsVolts(uint8_t ch) {
  if (!adsOk) return NAN;
  float sum = 0;
  for (int i = 0; i < ADC_SAMPLES; i++) {
    sum += ads.computeVolts(ads.readADC_SingleEnded(ch));
    delay(2);
  }
  return sum / ADC_SAMPLES;
}

float sensorsPhVoltage() { return adsVolts(ADS_CH_PH); }

inline Measurement sensorsRead() {
  Measurement m;

  // Sıcaklık
  tempSensor.requestTemperatures();
  float t = tempSensor.getTempCByIndex(0);
  if (t == DEVICE_DISCONNECTED_C || t < -5 || t > 45) { m.tempStatus = "disconnected"; }
  else m.temperatureC = t;
  const float tComp = isnan(m.temperatureC) ? 25.0f : m.temperatureC;

  // pH: iki nokta doğrusal kalibrasyon (pH 7.00 ve 4.00 tamponları)
  float vph = adsVolts(ADS_CH_PH);
  if (isnan(vph) || vph < 0.05f || vph > 3.6f) { m.phStatus = "error"; }
  else {
    float slope = (7.0f - 4.0f) / (settings.phV7 - settings.phV4);
    float ph = 7.0f + slope * (vph - settings.phV7);
    if (ph < 0 || ph > 14) m.phStatus = "error"; else m.ph = ph;
  }

  // TDS (DFRobot TDS Meter V1.0 formülü, 25 °C'ye sıcaklık düzeltmesi)
  float vtds = adsVolts(ADS_CH_TDS);
  if (isnan(vtds) || vtds < 0 || vtds > 3.3f) { m.tdsStatus = "error"; }
  else {
    float comp = 1.0f + 0.02f * (tComp - 25.0f);
    float v = vtds / comp;
    float tds = (133.42f * v * v * v - 255.86f * v * v + 857.39f * v) * 0.5f * settings.tdsK;
    m.tdsPpm = max(0.0f, tds);
  }

#if ENABLE_EC
  // EC (DFRobot DFR0300): ham EC (mS/cm) = 1000·V(mV)/820/200·k → µS/cm, 25 °C'ye düzeltme
  float vec = adsVolts(ADS_CH_EC);
  if (isnan(vec) || vec < 0 || vec > 3.4f) { m.ecStatus = "error"; }
  else {
    float msPerCm = (1000.0f * (vec * 1000.0f) / 820.0f / 200.0f) * settings.ecK;
    float ec25 = msPerCm / (1.0f + 0.0185f * (tComp - 25.0f));
    m.ecUsCm = max(0.0f, ec25 * 1000.0f);
  }
#else
  m.ecStatus = nullptr;
#endif
  return m;
}
