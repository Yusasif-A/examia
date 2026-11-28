import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router";
import { LandingScreen } from "../screens/LandingScreen";
import { ConsentScreen } from "../screens/ConsentScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { ResultScreen } from "../screens/ResultScreen";
import { SavedScreen } from "../screens/SavedScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { useSettings } from "../lib/settings";
import { warmDeviceVoices } from "../voice/tts";
import type { Result } from "../ai/types";

/**
 * Routing.
 *
 * `/` is the landing page — ALWAYS, not only on a first visit.
 *
 * The first build showed it once and then never again, which was wrong twice
 * over. For a student, the app became a bare form with no reminder of what it
 * made or why the badge mattered. For anyone being shown the app — a judge, a
 * teacher, someone being handed a phone — the explanation was unreachable
 * unless they cleared site data, so the first thing they saw was a text box
 * with no context.
 *
 * The cost is one tap for a returning student. That is a price worth paying
 * for the app always being able to explain itself, and the landing page now
 * carries the engine picker so that tap is doing real work.
 */

export function App() {
  const [result, setResult] = useState<Result | null>(null);

  // Chrome's first getVoices() returns an empty list, so the first tap of a
  // Listen button would otherwise be silent. Warming at startup costs nothing.
  useEffect(() => warmDeviceVoices(), []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Entry />} />
        <Route path="/study" element={<HomeScreen onResult={setResult} />} />
        <Route path="/result" element={<ResultScreen result={result} />} />
        <Route path="/saved" element={<SavedScreen onOpen={setResult} />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

/**
 * The landing page, plus the one-time consent step behind it.
 *
 * Consent is shown between the landing page and the app on a first visit only
 * — it is a disclosure, and repeating it every session would train people to
 * tap past it, which is the opposite of informing them.
 */
function Entry() {
  const [settings, update] = useSettings();
  const [showConsent, setShowConsent] = useState(false);
  const navigate = useNavigate();

  function enter() {
    if (settings.consented) {
      navigate("/study");
      return;
    }
    setShowConsent(true);
  }

  if (showConsent) {
    return (
      <ConsentScreen
        onBack={() => setShowConsent(false)}
        onAccept={() => {
          update({ consented: true });
          navigate("/study");
        }}
      />
    );
  }

  return <LandingScreen onStart={enter} revisit={settings.consented} />;
}
