/* Phone camera bridge client.
   Talks to tools/phone-camera-bridge.js on http://127.0.0.1:8787.
   The bridge is optional: if it is not running, nothing changes in chat. */
(function () {
  const BRIDGE = "http://127.0.0.1:8787";
  const EMPTY = { available: false, adb: false, devices: [], error: "offline", message: "" };

  let state = { ...EMPTY };
  let listeners = [];
  let pollTimer = 0;
  let probing = false;
  let started = false;

  function emit() {
    for (const fn of listeners) {
      try { fn(state); } catch {}
    }
  }
  function setState(next) {
    const merged = { ...EMPTY, ...next };
    const changed = JSON.stringify(merged) !== JSON.stringify(state);
    state = merged;
    if (changed) emit();
  }
  function onlineDevice() {
    return state.devices.find((d) => d.state === "device") || null;
  }
  // The live site is HTTPS and the bridge is loopback: Chrome/Edge may ask for
  // Local Network Access permission the first time. Local development does not
  // need it. We only auto-probe on load when permission is already granted, so
  // first-time visitors get the prompt from a click instead of a blocked call.
  function isLocalPage() {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === "file:";
  }
  function permissionState() {
    if (isLocalPage()) return Promise.resolve("granted");
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve("granted");
    const names = ["local-network-access", "loopback-network", "local-network"];
    return Promise.all(names.map((name) =>
      navigator.permissions.query({ name }).then((res) => res.state).catch(() => "unknown")
    )).then((states) => {
      if (states.includes("granted")) return "granted";
      if (states.includes("prompt")) return "prompt";
      if (states.includes("denied")) return "denied";
      return "granted"; // this browser does not know the LNA permission names
    });
  }
  function schedule() {
    clearTimeout(pollTimer);
    if (!started) return;
    if (!state.available) return; // wait for focus / menu open instead of noisy retries
    pollTimer = setTimeout(() => { probe(); }, 6000);
  }
  function probe() {
    if (probing) return Promise.resolve(state);
    probing = true;
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 1600);
    return fetch(BRIDGE + "/status", {
      headers: { "x-pb-bridge": "1" },
      signal: ctrl.signal,
      cache: "no-store",
      credentials: "omit",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !data.ok) {
          setState({ ...EMPTY, error: "bad_response" });
        } else {
          const devices = Array.isArray(data.devices) ? data.devices : [];
          setState({
            available: devices.some((d) => d.state === "device"),
            adb: !!data.adb,
            devices,
            error: data.error || "",
            message: data.message || "",
          });
        }
      })
      .catch(() => permissionState().then((perm) => {
        // "permission" means the browser blocked the loopback call (LNA), not
        // that the bridge is missing. The click handler will prompt again.
        setState({ ...EMPTY, error: perm === "granted" ? "offline" : "permission" });
      }))
      .finally(() => {
        clearTimeout(timeout);
        probing = false;
        schedule();
      });
  }
  function start() {
    if (started) return;
    started = true;
    permissionState().then((perm) => {
      if (perm === "granted") probe();
      else setState({ ...EMPTY, error: "permission" });
    });
    window.addEventListener("focus", () => {
      if (state.available) return;
      permissionState().then((perm) => { if (perm === "granted") probe(); });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      permissionState().then((perm) => { if (perm === "granted") probe(); });
    });
  }
  function stop() {
    started = false;
    clearTimeout(pollTimer);
    pollTimer = 0;
  }
  function probeNow() {
    // called from a click: the browser can now show the LNA permission prompt
    return probe();
  }

  function base64ToBlob(base64, mime) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || "image/jpeg" });
  }

  async function capture() {
    const device = onlineDevice() || state.devices[0] || null;
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 32000);
    try {
      const res = await fetch(BRIDGE + "/capture", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pb-bridge": "1",
          "x-pb-serial": device ? device.serial : "",
        },
        body: JSON.stringify({ serial: device ? device.serial : "" }),
        signal: ctrl.signal,
        cache: "no-store",
        credentials: "omit",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.data) {
        const err = new Error(data.message || "Phone camera did not return a photo.");
        err.code = data.error || "capture_failed";
        err.needShutter = !!data.needShutter;
        // refresh device state so an "unauthorized" phone updates the UI hint
        probe();
        throw err;
      }
      const blob = base64ToBlob(data.data, data.mime);
      const name = data.name || ("phone-" + Date.now() + ".jpg");
      return new File([blob], name, { type: blob.type || "image/jpeg" });
    } catch (e) {
      if (e && e.name === "AbortError") {
        throw new Error("Phone camera timed out. Keep the camera app open on the phone and try again.");
      }
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  }

  window.PhoneCam = {
    start,
    stop,
    probeNow,
    capture,
    status: () => state,
    onStatus(fn) {
      listeners.push(fn);
      try { fn(state); } catch {}
      return () => { listeners = listeners.filter((f) => f !== fn); };
    },
  };
})();
