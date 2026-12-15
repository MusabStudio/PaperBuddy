#!/usr/bin/env node
/* PaperBuddy Phone Camera Bridge
   --------------------------------
   Runs on your PC and lets the PaperBuddy chat page use the camera of an
   Android phone connected over USB (USB debugging enabled).

   Why a bridge? Browsers cannot talk to a USB phone over ADB on their own.
   This tiny zero-dependency server listens on 127.0.0.1 and only answers the
   PaperBuddy site.

   Requirements
   - Node.js 18 or newer
   - Android platform-tools (adb) in PATH, or set ANDROID_HOME, or PB_ADB
   - Phone unlocked, USB debugging enabled, "Allow USB debugging" accepted

   Run
     node tools/phone-camera-bridge.js
     (or double-click tools/phone-camera-bridge.cmd on Windows)

   Keep the window open while using the "Phone camera" button in chat.

   Environment variables
     PB_BRIDGE_PORT   port to listen on (default 8787)
     PB_ADB           full path to adb (default: auto-detect)
     PB_ADB_ARGS      extra args for adb, e.g. "-d" if several devices are attached
*/

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const VERSION = "1.0.0";
const PORT = Number(process.env.PB_BRIDGE_PORT || 8787);
const HOST = "127.0.0.1";
const ADB = resolveAdb();
const EXTRA_ARGS = String(process.env.PB_ADB_ARGS || "").trim().split(/\s+/).filter(Boolean);

const ALLOWED_ORIGINS = [
  /^https:\/\/paperbuddy\.zylino\.workers\.dev$/i,
  /^https:\/\/([a-z0-9-]+\.)*zylino\.workers\.dev$/i,
  /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i,
];

const PHOTO_GLOBS = [
  "/sdcard/DCIM/Camera/*.jpg",
  "/sdcard/DCIM/Camera/*.jpeg",
  "/sdcard/DCIM/Camera/*.png",
  "/sdcard/DCIM/Camera/*.webp",
  "/sdcard/DCIM/Camera/*.heic",
  "/sdcard/DCIM/*.jpg",
  "/sdcard/DCIM/*.jpeg",
  "/sdcard/Pictures/*.jpg",
  "/sdcard/Pictures/*.jpeg",
  "/sdcard/Pictures/*.png",
  "/sdcard/Pictures/Camera/*.jpg",
  "/sdcard/Pictures/Camera/*.jpeg",
  "/sdcard/Download/*.jpg",
];

function resolveAdb() {
  if (process.env.PB_ADB) return process.env.PB_ADB;
  const exe = process.platform === "win32" ? "adb.exe" : "adb";
  const candidates = [];
  const home = os.homedir();
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "";
  if (sdk) candidates.push(path.join(sdk, "platform-tools", exe));
  if (process.platform === "win32") {
    candidates.push(path.join(home, "AppData", "Local", "Android", "Sdk", "platform-tools", exe));
    candidates.push(path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk", "platform-tools", exe));
    candidates.push(path.join(home, "platform-tools", exe));
    candidates.push(path.join(home, "scoop", "shims", "adb.exe"));
    candidates.push("C:\\platform-tools\\adb.exe");
    candidates.push("C:\\adb\\adb.exe");
    candidates.push("C:\\Android\\platform-tools\\adb.exe");
  } else {
    candidates.push(path.join(home, "Android", "Sdk", "platform-tools", "adb"));
    candidates.push("/usr/local/bin/adb");
    candidates.push("/usr/bin/adb");
  }
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return "adb"; // resolved from PATH
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runAdb(args, opts = {}) {
  return new Promise((resolve) => {
    const timeout = opts.timeout || 8000;
    const isScript = /\.js$/i.test(ADB);
    const cmd = isScript ? process.execPath : ADB;
    const argv = isScript ? [ADB, ...args] : args;
    let child;
    try {
      child = spawn(cmd, argv, { windowsHide: true });
    } catch (err) {
      return resolve({ ok: false, error: "spawn_failed", message: String(err && err.message || err) });
    }
    const out = [];
    const errOut = [];
    let settled = false;
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish({ ok: false, error: "timeout", message: "adb timed out" });
    }, timeout);
    function finish(result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    }
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => errOut.push(d));
    child.on("error", (e) => {
      if (e && e.code === "ENOENT") {
        finish({ ok: false, error: "adb_not_found", message: "adb was not found on this PC" });
      } else {
        finish({ ok: false, error: "spawn_failed", message: String(e && e.message || e) });
      }
    });
    child.on("close", (code) => {
      finish({
        ok: code === 0,
        code,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(errOut).toString("utf8").trim(),
      });
    });
  });
}

function adb(serial, args, opts = {}) {
  return runAdb([...EXTRA_ARGS, ...(serial ? ["-s", serial] : []), ...args], opts);
}

async function listDevices() {
  const r = await runAdb(["devices", "-l"], { timeout: 5000 });
  if (!r.ok) {
    return {
      adb: r.error !== "adb_not_found",
      devices: [],
      error: r.error || "adb_error",
      message: r.error === "adb_not_found"
        ? "adb was not found. Install Android platform-tools and keep adb in PATH, or set PB_ADB."
        : (r.message || r.stderr || "adb failed"),
    };
  }
  const devices = [];
  for (const line of r.stdout.toString("utf8").split(/\r?\n/)) {
    if (!line.trim() || /^List of devices/i.test(line) || line.startsWith("*")) continue;
    const m = line.match(/^(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (!m) continue;
    const modelMatch = (m[3] || "").match(/model:(\S+)/);
    devices.push({
      serial: m[1],
      state: m[2],
      model: modelMatch ? modelMatch[1].replace(/_/g, " ") : "",
    });
  }
  return { adb: true, devices };
}

async function newestPhoto(serial) {
  const cmd = "ls -t " + PHOTO_GLOBS.join(" ") + " 2>/dev/null | head -n 1";
  const r = await adb(serial, ["shell", cmd], { timeout: 5000 });
  if (!r.ok) return "";
  const text = r.stdout.toString("utf8").trim();
  if (!text) return "";
  return text.split(/\r?\n/)[0].trim();
}

async function openCamera(serial) {
  // wake the screen (harmless if already awake) then open the camera app
  await adb(serial, ["shell", "input", "keyevent", "224"], { timeout: 3000 });
  const r = await adb(serial, ["shell", "am", "start", "-a", "android.media.action.STILL_IMAGE_CAMERA"], { timeout: 7000 });
  return r.ok;
}

async function pressShutter(serial, mode) {
  if (mode === "key") {
    return adb(serial, ["shell", "input", "keyevent", "27"], { timeout: 4000 });
  }
  if (mode === "volume") {
    return adb(serial, ["shell", "input", "keyevent", "24"], { timeout: 4000 });
  }
  if (mode === "tap") {
    const size = await adb(serial, ["shell", "wm", "size"], { timeout: 4000 });
    const m = size.stdout.toString("utf8").match(/(\d+)x(\d+)/);
    if (!m) return { ok: false };
    const w = Number(m[1]);
    const h = Number(m[2]);
    // shutter button sits near the bottom centre of the camera app on most phones
    const x = Math.round(w / 2);
    const y = Math.round(h - h * 0.085);
    return adb(serial, ["shell", "input", "tap", String(x), String(y)], { timeout: 4000 });
  }
  return { ok: false };
}

async function waitForNewPhoto(serial, before, ms) {
  const deadline = Date.now() + ms;
  let last = before;
  while (Date.now() < deadline) {
    await sleep(220);
    const now = await newestPhoto(serial);
    if (now && now !== last) return now;
  }
  return "";
}

async function pullPhoto(serial, phonePath) {
  const r = await adb(serial, ["exec-out", "cat", phonePath], { timeout: 12000 });
  if (!r.ok || !r.stdout || !r.stdout.length) return null;
  return r.stdout;
}

function mimeFor(phonePath) {
  const ext = String(phonePath || "").toLowerCase().split(".").pop();
  if (ext === "png") return { mime: "image/png", ext: "png" };
  if (ext === "webp") return { mime: "image/webp", ext: "webp" };
  if (ext === "heic" || ext === "heif") return { mime: "image/heic", ext: "heic" };
  return { mime: "image/jpeg", ext: "jpg" };
}

function packPhoto(buffer, phonePath, startedAt) {
  const { mime, ext } = mimeFor(phonePath);
  return {
    ok: true,
    mime,
    ext,
    name: "phone-" + Date.now() + "." + ext,
    bytes: buffer.length,
    ms: Date.now() - startedAt,
    data: buffer.toString("base64"),
  };
}

/* Remembers the last "before" photo per phone. If an automatic shutter attempt
   failed and the user tapped the shutter on the phone, the next request grabs
   that photo immediately instead of reopening the camera. */
const pending = new Map();

async function capture(serialHint, startedAt) {
  const status = await listDevices();
  if (!status.adb) {
    return {
      ok: false,
      error: "adb_not_found",
      message: "adb was not found on this PC. Install Android platform-tools (adb) and run the bridge again.",
    };
  }
  if (status.error) {
    return { ok: false, error: "adb_error", message: status.message || "adb could not list devices." };
  }
  const device = status.devices.find((d) => d.serial === serialHint) || status.devices[0];
  if (!device) {
    return { ok: false, error: "no_device", message: "No phone detected. Connect it by USB and turn on USB debugging." };
  }
  if (device.state !== "device") {
    return {
      ok: false,
      error: "unauthorized",
      message: device.state === "unauthorized"
        ? "Allow USB debugging on your phone (tap Allow on the phone screen), then try again."
        : "Your phone is connected but not ready (" + device.state + "). Reconnect the USB cable and try again.",
    };
  }
  const serial = device.serial;

  const prior = pending.get(serial);
  const before = prior ? prior.before : await newestPhoto(serial);

  // If the user already tapped the shutter on the phone since the last attempt,
  // grab that photo immediately.
  if (prior) {
    const now = await newestPhoto(serial);
    if (now && now !== prior.before) {
      const buffer = await pullPhoto(serial, now);
      if (buffer) {
        pending.set(serial, { before: now, at: Date.now() });
        return packPhoto(buffer, now, startedAt);
      }
    }
  }

  const attempt = async (mode, waitMs) => {
    await pressShutter(serial, mode);
    return waitForNewPhoto(serial, before, waitMs);
  };

  let found = "";
  let opened = false;

  if (prior) {
    // The camera is probably still open: try the fast shutter path first.
    found = await attempt("key", 900);
    if (!found) found = await attempt("tap", 1000);
  }

  if (!found) {
    // First shot, or the camera was closed in the meantime: open it and try.
    opened = await openCamera(serial);
    await sleep(1500);
    found = await attempt("key", 1400);
    if (!found) found = await attempt("tap", 1500);
    if (!found) found = await attempt("volume", 1500);
  }

  // Final chance: keep waiting a few seconds for the user to tap the shutter on
  // the phone while the camera is open. Keeps the first click useful even on
  // phones whose camera app ignores adb key events.
  if (!found) {
    found = await waitForNewPhoto(serial, before, 5000);
  }

  if (!found) {
    pending.set(serial, { before, at: Date.now() });
    return {
      ok: false,
      error: "no_photo",
      needShutter: true,
      message: opened
        ? "Camera is open on your phone. Tap the shutter on the phone, then tap the phone camera button again."
        : "Could not trigger the shutter. Tap the shutter on your phone, then tap the phone camera button again.",
    };
  }

  // Remember where we are so the next shot can reuse the open camera.
  pending.set(serial, { before: found, at: Date.now() });
  const buffer = await pullPhoto(serial, found);
  if (!buffer) {
    return { ok: false, error: "pull_failed", message: "Took the photo but could not copy it from the phone." };
  }
  return packPhoto(buffer, found, startedAt);
}

function originAllowed(origin) {
  if (!origin) return false;
  return ALLOWED_ORIGINS.some((re) => re.test(origin));
}

function sendJson(res, status, headers, payload) {
  res.writeHead(status, headers);
  res.end(JSON.stringify(payload));
}

function readBody(req, limit = 16384) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on("data", (d) => {
      size += d.length;
      if (size <= limit) chunks.push(d);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

const server = http.createServer(async (req, res) => {
  const origin = String(req.headers.origin || "");
  const cors = {
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,x-pb-bridge,x-pb-serial",
    "access-control-max-age": "600",
    "access-control-allow-private-network": "true",
    "vary": "Origin",
  };
  if (origin && originAllowed(origin)) cors["access-control-allow-origin"] = origin;

  if (req.method === "OPTIONS") {
    if (origin && !originAllowed(origin)) {
      res.writeHead(403, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "origin_not_allowed" }));
      return;
    }
    res.writeHead(204, cors);
    res.end();
    return;
  }

  // Only the PaperBuddy site (or local dev) may use the bridge from a browser.
  if (origin && !originAllowed(origin)) {
    sendJson(res, 403, { ...cors, "content-type": "application/json; charset=utf-8" }, { ok: false, error: "origin_not_allowed" });
    return;
  }
  // Non-browser requests must send the bridge header (stops drive-by curl from
  // random pages, while still allowing health checks with the header).
  if (!origin && req.headers["x-pb-bridge"] !== "1") {
    sendJson(res, 403, { ...cors, "content-type": "application/json; charset=utf-8" }, { ok: false, error: "missing_bridge_header" });
    return;
  }

  const headers = {
    ...cors,
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  const url = new URL(req.url, "http://127.0.0.1");

  try {
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/status")) {
      const status = await listDevices();
      sendJson(res, 200, headers, {
        ok: true,
        service: "paperbuddy-phone-camera",
        version: VERSION,
        adb: status.adb,
        error: status.error || "",
        message: status.message || "",
        devices: status.devices || [],
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/open") {
      const body = await readBody(req);
      const status = await listDevices();
      const device = status.devices.find((d) => d.serial === body.serial) || status.devices[0];
      if (!device || device.state !== "device") {
        sendJson(res, 409, headers, { ok: false, error: "no_device", message: "No authorised phone found." });
        return;
      }
      await openCamera(device.serial);
      sendJson(res, 200, headers, { ok: true, serial: device.serial });
      return;
    }

    if (req.method === "POST" && url.pathname === "/capture") {
      const body = await readBody(req);
      const startedAt = Date.now();
      const result = await capture(String(body.serial || ""), startedAt);
      console.log("[" + new Date().toLocaleTimeString() + "] capture " + (result.ok ? "ok " + result.bytes + " bytes in " + result.ms + "ms" : "failed: " + result.error));
      sendJson(res, result.ok ? 200 : 409, headers, result);
      return;
    }

    if (req.method === "POST" && url.pathname === "/latest") {
      const status = await listDevices();
      const device = status.devices.find((d) => d.state === "device");
      if (!device) {
        sendJson(res, 409, headers, { ok: false, error: "no_device", message: "No authorised phone found." });
        return;
      }
      const startedAt = Date.now();
      const photoPath = await newestPhoto(device.serial);
      if (!photoPath) {
        sendJson(res, 404, headers, { ok: false, error: "no_photo", message: "No photo found on the phone." });
        return;
      }
      const buffer = await pullPhoto(device.serial, photoPath);
      if (!buffer) {
        sendJson(res, 500, headers, { ok: false, error: "pull_failed", message: "Could not copy the latest photo." });
        return;
      }
      sendJson(res, 200, headers, packPhoto(buffer, photoPath, startedAt));
      return;
    }

    sendJson(res, 404, headers, { ok: false, error: "not_found" });
  } catch (err) {
    sendJson(res, 500, headers, { ok: false, error: "bridge_error", message: String(err && err.message || err) });
  }
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    console.error("Port " + PORT + " is already in use. Another copy of the bridge may already be running.");
  } else {
    console.error("Bridge error:", err && err.message || err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, async () => {
  console.log("");
  console.log("PaperBuddy Phone Camera Bridge v" + VERSION);
  console.log("Listening on http://" + HOST + ":" + PORT);
  console.log("adb: " + ADB);
  const status = await listDevices();
  if (!status.adb) {
    console.log("Status: adb was not found. Install Android platform-tools and add adb to PATH.");
  } else if (status.error) {
    console.log("Status: adb error - " + (status.message || status.error));
  } else if (!status.devices.length) {
    console.log("Status: no phone detected. Connect your phone by USB and enable USB debugging.");
  } else {
    for (const d of status.devices) {
      console.log("Phone: " + (d.model || "Android") + " (" + d.serial + ") - " + d.state);
    }
    if (status.devices.some((d) => d.state === "device")) {
      console.log("Ready. Open chat on the PaperBuddy site and use the phone camera button.");
    }
  }
  console.log("Keep this window open while you use the phone camera in chat. Press Ctrl+C to stop.");
  console.log("");
});
