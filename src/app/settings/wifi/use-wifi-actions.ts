"use client";

import { useCallback, useEffect, useState } from "react";
import { Network } from "@/model/network";
import { ApiError, apiRequest, userMessage } from "@/lib/client/api-request";
import { swrKeys } from "@/swr/swr-keys";

/**
 * Owns the WiFi settings page's in-flight state (scanning / testing / saving /
 * status message and the fresh scan result) plus the three async orchestration
 * handlers.
 *
 * The appliance now has a dedicated uplink WiFi adapter separate from the one
 * hosting the players' access point, so scanning, testing and saving no longer
 * take the hotspot down. The client stays connected throughout and reads each
 * outcome directly from the request's own HTTP response — no "fire, wait for the
 * AP to return, then re-read a persisted result" dance is needed. Save persists
 * the chosen network and confirms in place; it does not reboot the box.
 *
 * Extracted from the page component so the page is left as SWR reads +
 * presentation over this hook's returned state/actions.
 */
/** Shown when a scan fails and the box gives no reason. */
const SCAN_FAILED = "Scan failed. Please try again.";

/**
 * The message for a failed WiFi call. An ended admin session or an unreachable
 * box reads the same as on every settings screen. A reason the box gave is
 * shown after `prefix`, so the real cause (an nmcli permission error, say)
 * helps diagnosis; with no reason, `fallback` is shown on its own.
 */
function failureMessage(
  err: unknown,
  prefix: string,
  fallback: string,
): string {
  if (err instanceof ApiError && (err.status === 401 || err.status === 0)) {
    return err.message;
  }
  const reason = userMessage(err);
  return reason === fallback ? `❌ ${fallback}` : `❌ ${prefix}${reason}`;
}

export function useWifiActions() {
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testingSSID, setTestingSSID] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Networks from the most recent scan this session (null until a scan runs).
  const [networks, setNetworks] = useState<Network[] | null>(null);
  // True once a scan has completed at least once (drives the empty state so we
  // don't flash "no networks" before the automatic first scan finishes).
  const [hasScanned, setHasScanned] = useState(false);

  // Scan for nearby networks. With a dedicated uplink adapter the hotspot stays
  // up, so we just await the scan response and read the networks from it. Runs
  // automatically when the screen opens (see the effect below) and again when
  // the director taps Rescan.
  const scan = useCallback(async () => {
    setScanning(true);
    setMessage(null);

    try {
      const result = await apiRequest<{ networks?: Network[] }>(
        swrKeys.wifiScan(),
        { method: "POST", asAdmin: true, errorMessage: SCAN_FAILED },
      );
      const found = result?.networks ?? [];
      setNetworks(found);
      if (found.length === 0) {
        setMessage("No networks found. Try scanning again.");
      }
    } catch (err) {
      setMessage(failureMessage(err, "Scan failed: ", SCAN_FAILED));
    } finally {
      setScanning(false);
      setHasScanned(true);
    }
  }, []);

  // Scan automatically when the screen opens. This is safe now that scanning no
  // longer takes the players' hotspot down, so it needs no confirmation. Deferred
  // to a microtask so the initial render settles before `scan` flips `scanning`
  // on (calling setState synchronously inside an effect triggers a cascading
  // render).
  useEffect(() => {
    queueMicrotask(() => void scan());
  }, [scan]);

  // Test whether the box can associate with the given network. With a dedicated
  // uplink adapter the hotspot stays up during the test, so we read the outcome
  // straight from the test response.
  const test = async (ssid: string, password: string): Promise<boolean> => {
    setTesting(true);
    setTestingSSID(ssid);
    setMessage(null);

    try {
      const result = await apiRequest<{
        connected?: boolean;
        internet?: boolean;
      }>("/api/system/wifi/test", {
        method: "POST",
        asAdmin: true,
        body: { ssid, password },
        errorMessage: "Failed to connect",
      });
      const connected = !!result?.connected;
      if (connected) {
        // Associated (credentials valid) — Save is allowed. Distinguish a full
        // connection from one with no route out to the internet.
        setMessage(
          result?.internet === false
            ? "✅ Connected (no internet access detected)"
            : "✅ Connection successful",
        );
      } else {
        setMessage("❌ Failed to connect");
      }
      return connected;
    } catch (err) {
      // The server's own reason (e.g. a helper/sudo failure) is shown, so a
      // misconfiguration is diagnosable, not masked as a bad password.
      setMessage(failureMessage(err, "", "Failed to connect"));
      return false;
    } finally {
      setTesting(false);
      setTestingSSID(null);
    }
  };

  const save = async (ssid: string, password: string) => {
    setLoading(true);
    setMessage("Saving WiFi settings...");
    try {
      await apiRequest("/api/system/wifi", {
        method: "POST",
        asAdmin: true,
        body: { ssid, password },
        errorMessage: "Failed to save WiFi",
      });
      // The network was already verified by the test, and the save persists the
      // chosen config. No reboot is needed — the box applies it without
      // restarting — so we stay on the page and confirm success in place.
      setMessage("✅ WiFi settings saved");
    } catch (err) {
      // An ended admin session is cleared by apiRequest (so the settings gate
      // asks for the key again), which says so.
      setMessage(userMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return {
    // in-flight state
    loading,
    testing,
    testingSSID,
    scanning,
    message,
    /** This session's fresh scan result (null until a scan has run). */
    networks,
    /** True once the first (automatic) scan has completed. */
    hasScanned,
    // actions
    scan,
    test,
    save,
  };
}
