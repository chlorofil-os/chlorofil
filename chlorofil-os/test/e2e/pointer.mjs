/**
 * The desktop pointer of a headed run (`E2E_HEADED=1`). A headed Chromium window gets the X
 * server's own pointer as well as the mouse Playwright drives: resting over the window it gives the
 * card below it a real `:hover`, and once a second window is open (`E2E_JOBS`) a press makes the X
 * server report it with no button held, which ends the page's pointer capture and so the drag.
 * `parkPointer` moves it to the screen's top left corner, which no window covers (Chromium opens at
 * 10,10 without a window manager), so a headed page sees only Playwright's mouse, as a headless one
 * does. Speaks the X11 protocol itself (setup, WarpPointer, QueryPointer): no tool to install.
 */
import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

const COOKIE = "MIT-MAGIC-COOKIE-1";
const TIMEOUT_MS = 2000;

/** `n` rounded up to the protocol's 4-byte units. */
const padded = (n) => (n + 3) & ~3;

/** The display's cookie from the Xauthority file (`xvfb-run` makes one); empty without an entry. */
function cookieOf(display) {
  const file = process.env.XAUTHORITY || join(homedir(), ".Xauthority");
  if (!existsSync(file)) return Buffer.alloc(0);
  const buf = readFileSync(file);
  let at = 0;
  const field = () => {
    const start = at + 2;
    at = start + buf.readUInt16BE(at);
    return buf.subarray(start, at);
  };
  while (at < buf.length) {
    at += 2;
    const [, number, name, data] = [field(), field(), field(), field()];
    const mine = number.length === 0 || number.toString() === display;
    if (mine && name.toString() === COOKIE) return data;
  }
  return Buffer.alloc(0);
}

/** The connection setup request (little endian, protocol 11.0). */
function setupRequest(cookie) {
  const name = cookie.length ? Buffer.from(COOKIE) : Buffer.alloc(0);
  const request = Buffer.alloc(12 + padded(name.length) + padded(cookie.length));
  request[0] = 0x6c;
  request.writeUInt16LE(11, 2);
  request.writeUInt16LE(name.length, 6);
  request.writeUInt16LE(cookie.length, 8);
  name.copy(request, 12);
  cookie.copy(request, 12 + padded(name.length));
  return request;
}

/** WarpPointer to the root window's 0,0, then QueryPointer, whose reply says where it is. */
function parkRequest(root) {
  const request = Buffer.alloc(32);
  request[0] = 41;
  request.writeUInt16LE(6, 2);
  request.writeUInt32LE(root, 8);
  request[24] = 38;
  request.writeUInt16LE(2, 26);
  request.writeUInt32LE(root, 28);
  return request;
}

/** Sends the requests over `socket`; resolves to the pointer's place after them. */
function park(socket, cookie) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    let asked = false;
    socket.setTimeout(TIMEOUT_MS, () => reject(new Error("the X server did not answer")));
    socket.on("error", reject);
    socket.on("close", () => reject(new Error("the X server closed the connection")));
    socket.on("connect", () => socket.write(setupRequest(cookie)));
    socket.on("data", (data) => {
      buf = Buffer.concat([buf, data]);
      if (!asked) {
        if (buf.length < 8) return;
        const length = 8 + buf.readUInt16LE(6) * 4;
        if (buf.length < length) return;
        if (buf[0] !== 1) return reject(new Error("the X server refused the connection"));
        const screen = 40 + padded(buf.readUInt16LE(24)) + buf[29] * 8;
        socket.write(parkRequest(buf.readUInt32LE(screen)));
        buf = buf.subarray(length);
        asked = true;
      }
      if (buf.length < 32) return;
      if (buf[0] !== 1) return reject(new Error(`X error ${buf[1]}`));
      resolve({ x: buf.readInt16LE(16), y: buf.readInt16LE(18) });
    });
  });
}

/**
 * Parks the pointer of the local X display `DISPLAY` names. Without one (another platform, a
 * remote display) it does nothing; a display that cannot be reached is reported, not thrown, as
 * Chromium's own launch error says more.
 */
export async function parkPointer() {
  const display = /^(?:unix)?:(\d+)/.exec(process.env.DISPLAY ?? "")?.[1];
  if (process.platform !== "linux" || display === undefined) return;
  const socket = createConnection(`/tmp/.X11-unix/X${display}`);
  try {
    const { x, y } = await park(socket, cookieOf(display));
    if (x !== 0 || y !== 0) console.log(`INFO  the desktop pointer stayed at ${x},${y}`);
  } catch (error) {
    console.log(`INFO  could not park the desktop pointer: ${error.message}`);
  } finally {
    socket.destroy();
  }
}
